'use strict';

// Сканер цен: снимок области у курсора, OCR, поиск предмета по названию,
// оверлей с ценой и накопительной суммой. Работает только по пикселям
// экрана и не читает память игры.

const { app, BrowserWindow, screen, desktopCapturer, globalShortcut, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

let settingsRef = null;
let overlay = null;
let overlayReady = false;
let workerPromise = null;
let busy = false;
let enabled = false;
let total = 0;
let count = 0;
let hideTimer = null;

const LANGS = [
  ['rus', path.join(__dirname, '..', 'node_modules', '@tesseract.js-data', 'rus', '4.0.0', 'rus.traineddata.gz')],
  ['eng', path.join(__dirname, '..', 'node_modules', '@tesseract.js-data', 'eng', '4.0.0', 'eng.traineddata.gz')]
];

let itemIndex = null;

function norm(s) {
  return String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/g, ' ').trim();
}

function tokens(s) {
  return norm(s).split(' ').filter(t => t.length >= 2);
}

function loadItems() {
  if (itemIndex) return itemIndex;
  const file = path.join(__dirname, '..', 'data', 'stand-items.json');
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const src = raw.items || {};
  itemIndex = {};
  for (const id in src) {
    const it = src[id];
    if (!it || !it.n) continue;
    itemIndex[id] = {
      id,
      name: it.n,
      short: it.s || '',
      pv: it.pv != null ? it.pv : null,
      pe: it.pe != null ? it.pe : null,
      sz: it.sz || '',
      w: it.w != null ? it.w : null,
      tokens: tokens(it.n)
    };
  }
  return itemIndex;
}

function langPath() {
  const dir = path.join(app.getPath('userData'), 'tessdata');
  fs.mkdirSync(dir, { recursive: true });
  for (const [lang, src] of LANGS) {
    const dst = path.join(dir, lang + '.traineddata.gz');
    if (!fs.existsSync(dst)) fs.copyFileSync(src, dst);
  }
  return dir;
}

async function getWorker() {
  if (!workerPromise) {
    const { createWorker } = require('tesseract.js');
    workerPromise = createWorker(['rus', 'eng'], 1, {
      langPath: langPath(),
      cachePath: path.join(app.getPath('userData'), 'tessdata')
    }).catch(err => { workerPromise = null; throw err; });
  }
  return workerPromise;
}

function ensureOverlay() {
  if (overlay && !overlay.isDestroyed()) return overlay;
  overlay = new BrowserWindow({
    width: 380,
    height: 170,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    resizable: false,
    movable: false,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'scanner-overlay-preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  overlay.setIgnoreMouseEvents(true);
  overlay.setAlwaysOnTop(true, 'screen-saver');
  overlay.webContents.on('did-finish-load', () => { overlayReady = true; });
  overlay.loadFile(path.join(__dirname, 'scanner-overlay.html'));
  return overlay;
}

function showOverlay(payload, sticky) {
  const win = ensureOverlay();
  const send = () => { try { win.webContents.send('scanner:show', payload); } catch {} };
  if (overlayReady && !win.webContents.isLoading()) send();
  else win.webContents.once('did-finish-load', send);

  const cur = screen.getCursorScreenPoint();
  const disp = screen.getDisplayNearestPoint(cur);
  const wa = disp.workArea;
  const [ww, wh] = win.getSize();
  let x = Math.round(cur.x + 24);
  let y = Math.round(cur.y + 24);
  if (x + ww > wa.x + wa.width) x = wa.x + wa.width - ww - 8;
  if (y + wh > wa.y + wa.height) y = wa.y + wa.height - wh - 8;
  win.setPosition(x, y, false);
  if (!win.isVisible()) win.showInactive();
  clearTimeout(hideTimer);
  if (!sticky) hideTimer = setTimeout(() => { if (overlay && !overlay.isDestroyed()) overlay.hide(); }, 8000);
}

function hideOverlay() {
  clearTimeout(hideTimer);
  if (overlay && !overlay.isDestroyed()) overlay.hide();
}

async function captureAroundCursor() {
  const cur = screen.getCursorScreenPoint();
  const disp = screen.getDisplayNearestPoint(cur);
  const scale = disp.scaleFactor || 1;
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: {
      width: Math.max(640, Math.round(disp.size.width * scale)),
      height: Math.max(480, Math.round(disp.size.height * scale))
    }
  });
  const src = sources.find(s => String(s.display_id) === String(disp.id)) || sources[0];
  if (!src || !src.thumbnail || src.thumbnail.isEmpty()) throw new Error('Не удалось снять экран');
  const img = src.thumbnail;
  const size = img.getSize();
  const cw = Math.min(1100, size.width);
  const ch = Math.min(520, size.height);
  const px = Math.round((cur.x - disp.bounds.x) * (size.width / disp.size.width));
  const py = Math.round((cur.y - disp.bounds.y) * (size.height / disp.size.height));
  const x = Math.max(0, Math.min(size.width - cw, px - Math.round(cw / 2)));
  const y = Math.max(0, Math.min(size.height - ch, py - Math.round(ch / 2)));
  return img.crop({ x, y, width: cw, height: ch });
}

async function recognize(img) {
  const worker = await getWorker();
  const { data } = await worker.recognize(img.toPNG());
  return data.text || '';
}

function matchText(text) {
  const all = loadItems();
  const lines = String(text || '').split(/\r?\n/).map(l => l.trim()).filter(l => l.length >= 3);
  let best = null;
  let bestScore = 0;
  for (const line of lines) {
    const lt = new Set(tokens(line));
    if (!lt.size) continue;
    const normLine = norm(line);
    for (const id in all) {
      const it = all[id];
      if (!it.tokens.length) continue;
      let hit = 0;
      for (const t of it.tokens) if (lt.has(t)) hit++;
      let score = hit / it.tokens.length;
      if (it.short && normLine.includes(norm(it.short))) score = Math.min(1, score + 0.2);
      if (score > bestScore) { bestScore = score; best = it; }
    }
  }
  return bestScore >= 0.6 ? best : null;
}

function priceOf(item) {
  const mode = (settingsRef && settingsRef.get('scannerPriceMode')) === 'pve' ? 'pe' : 'pv';
  const v = item[mode];
  return v != null ? v : null;
}

function scanStatus() {
  return { enabled, busy, total, count };
}

async function scan() {
  if (!enabled) return { ok: false, error: 'Сканер выключен' };
  if (busy) return { ok: false, error: 'Сканирование уже идёт' };
  busy = true;
  try {
    showOverlay({ state: 'scan' }, true);
    const img = await captureAroundCursor();
    const text = await recognize(img);
    const item = matchText(text);
    if (!item) {
      showOverlay({ state: 'none' });
      return { ok: true, matched: false, chars: text.length };
    }
    const price = priceOf(item);
    if (price != null) { total += price; count += 1; }
    showOverlay({
      state: 'item',
      name: item.name,
      short: item.short,
      price,
      total,
      count,
      size: item.sz,
      weight: item.w
    });
    return { ok: true, matched: true, name: item.name, price, total, count, chars: text.length };
  } catch (e) {
    showOverlay({ state: 'error', message: e.message });
    return { ok: false, error: e.message };
  } finally {
    busy = false;
  }
}

function clearSum() {
  total = 0;
  count = 0;
  showOverlay({ state: 'cleared' });
}

function setEnabled(value) {
  enabled = !!value;
  globalShortcut.unregisterAll();
  if (enabled) {
    try { globalShortcut.register('F8', () => { scan(); }); } catch {}
    try { globalShortcut.register('F9', () => { clearSum(); }); } catch {}
    ensureOverlay();
  } else {
    hideOverlay();
  }
  return { enabled };
}

function init(settings) {
  settingsRef = settings;
  ipcMain.handle('scanner:set-enabled', (_e, value) => setEnabled(value));
  ipcMain.handle('scanner:scan', () => scan());
  ipcMain.handle('scanner:clear', () => { clearSum(); return scanStatus(); });
  ipcMain.handle('scanner:status', () => scanStatus());
  setEnabled(settings.get('scannerEnabled') === true);
}

module.exports = { init, scan, clearSum, setEnabled, scanStatus };
