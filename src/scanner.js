'use strict';

// Сканер цен: снимок области у курсора, OCR, поиск предмета по названию,
// оверлей с ценой и накопительной суммой.
// Режимы: F8 — добавить предмет к сумме, F9 — сбросить;
// при включённом «сканировать при наведении» цена показывается сама,
// когда курсор замирает над предметом. Память игры не читается.

const { app, BrowserWindow, screen, desktopCapturer, globalShortcut, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

let settingsRef = null;
let mainWindow = null;
let overlay = null;
let overlayReady = false;
let workerPromise = null;
let busy = false;
let enabled = false;
let total = 0;
let count = 0;
let lastMatch = null;
let lastText = '';
let lastScanAt = 0;
let hideTimer = null;

let hoverTimer = null;
let hoverLast = null;
let hoverStillSince = 0;
let lastAutoAt = 0;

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

function bigrams(s) {
  const out = new Set();
  const t = norm(s);
  for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2));
  return out;
}

function dice(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return (2 * inter) / (a.size + b.size);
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
      tokens: tokens(it.n),
      grams: bigrams(it.n)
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
  if (!sticky) hideTimer = setTimeout(() => { if (overlay && !overlay.isDestroyed()) overlay.hide(); }, 6000);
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
  const cropped = img.crop({ x, y, width: cw, height: ch });

  // Заблокированная/невидимая сессия отдаёт полностью чёрный кадр.
  try {
    const bmp = cropped.toBitmap();
    let lit = 0;
    for (let i = 0; i < bmp.length; i += 4 * 131) {
      if (bmp[i] + bmp[i + 1] + bmp[i + 2] > 24) lit++;
    }
    if (lit < 3) throw new Error('Экран пуст: захват недоступен (сессия заблокирована?)');
  } catch (e) {
    if (/Экран пуст/.test(e.message)) throw e;
  }
  // мелкий текст тултипа распознаётся заметно лучше после увеличения
  const cs = cropped.getSize();
  return cropped.resize({ width: Math.round(cs.width * 2), height: Math.round(cs.height * 2), quality: 'best' });
}

async function recognize(img) {
  const worker = await getWorker();
  const { data } = await worker.recognize(img.toPNG());
  return data.text || '';
}

// Сопоставление строк OCR с названиями предметов: похожесть биграмм + покрытие
// слов. Нужен явный отрыв от второго кандидата, иначе лучше не показывать
// ничего, чем чужой предмет.
function matchText(text) {
  const all = loadItems();
  const lines = String(text || '').split(/\r?\n/).map(l => l.trim()).filter(l => l.length >= 4);
  let best = null;
  let bestScore = 0;
  let secondScore = 0;
  for (const line of lines) {
    const lg = bigrams(line);
    if (lg.size < 3) continue;
    const lt = new Set(tokens(line));
    if (!lt.size) continue;
    for (const id in all) {
      const it = all[id];
      let hit = 0;
      for (const t of it.tokens) if (lt.has(t)) hit++;
      const cover = it.tokens.length ? hit / it.tokens.length : 0;
      const sim = dice(lg, it.grams);
      let score = 0.55 * sim + 0.45 * cover;
      if (it.short && norm(line).includes(norm(it.short))) score = Math.min(1, score + 0.06);
      if (score > bestScore) {
        secondScore = bestScore;
        bestScore = score;
        best = it;
      } else if (score > secondScore) {
        secondScore = score;
      }
    }
  }
  if (!best) return null;
  if (bestScore < 0.68) return null;
  if (bestScore - secondScore < 0.04) return null;
  return best;
}

function priceOf(item) {
  const mode = (settingsRef && settingsRef.get('scannerPriceMode')) === 'pve' ? 'pe' : 'pv';
  const v = item[mode];
  return v != null ? v : null;
}

function scanStatus() {
  return { enabled, busy, total, count, lastMatch, hover: hoverTimer != null, lastText: String(lastText || '').replace(/\s+/g, ' ').slice(0, 160), lastScanAt };
}

async function scan(opts) {
  const silent = !!(opts && opts.silent);
  const accumulate = !!(opts && opts.accumulate);
  if (!enabled) return { ok: false, error: 'Сканер выключен' };
  if (busy) return { ok: false, error: 'Сканирование уже идёт' };
  busy = true;
  try {
    if (!silent) showOverlay({ state: 'scan' }, true);
    const img = await captureAroundCursor();
    const text = await recognize(img);
    lastText = text;
    lastScanAt = Date.now();
    const item = matchText(text);
    if (!item) {
      if (!silent) showOverlay({ state: 'none' });
      return { ok: true, matched: false, chars: text.length };
    }
    const price = priceOf(item);
    if (accumulate && price != null) { total += price; count += 1; }
    lastMatch = { name: item.name, price, at: Date.now() };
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
    if (!silent) showOverlay({ state: 'error', message: e.message });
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

function pointInWindow(p, win) {
  if (!win || win.isDestroyed() || !win.isVisible()) return false;
  const b = win.getBounds();
  return p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height;
}

function hoverTick() {
  if (!enabled || busy) return;
  if (!settingsRef || settingsRef.get('scannerHover') === false) return;
  const p = screen.getCursorScreenPoint();
  const now = Date.now();
  if (!hoverLast || Math.hypot(p.x - hoverLast.x, p.y - hoverLast.y) > 3) {
    hoverLast = p;
    hoverStillSince = now;
    return;
  }
  if (now - hoverStillSince < 650) return;
  if (now - lastAutoAt < 1400) return;
  // Пропускаем только когда курсор над нашим активным окном; если окно
  // просто развёрнуто на фоне, сканирование работает.
  if (mainWindow && mainWindow.isFocused() && pointInWindow(p, mainWindow)) return;
  lastAutoAt = now;
  scan({ silent: true, accumulate: false });
}

function startHover() {
  if (hoverTimer) return;
  hoverLast = null;
  hoverStillSince = 0;
  hoverTimer = setInterval(hoverTick, 400);
}

function stopHover() {
  if (hoverTimer) { clearInterval(hoverTimer); hoverTimer = null; }
}

function setEnabled(value) {
  enabled = !!value;
  globalShortcut.unregisterAll();
  if (enabled) {
    try { globalShortcut.register('F8', () => { scan({ accumulate: true }); }); } catch {}
    try { globalShortcut.register('F9', () => { clearSum(); }); } catch {}
    ensureOverlay();
    getWorker().catch(() => {});
    startHover();
  } else {
    stopHover();
    hideOverlay();
  }
  return { enabled };
}

function init(settings, win) {
  settingsRef = settings;
  mainWindow = win || null;
  ipcMain.handle('scanner:set-enabled', (_e, value) => setEnabled(value));
  ipcMain.handle('scanner:scan', () => scan({}));
  ipcMain.handle('scanner:clear', () => { clearSum(); return scanStatus(); });
  ipcMain.handle('scanner:status', () => scanStatus());
  setEnabled(settings.get('scannerEnabled') === true);
}

module.exports = { init, scan, clearSum, setEnabled, scanStatus };
