'use strict';

// Сканер цен: снимок области у курсора, OCR, поиск предмета по названию,
// оверлей с ценой и суммой найденных предметов.
// F8 — включить/выключить оверлей, F9 — сбросить сумму.
// Память игры не читается, только пиксели экрана.

const { app, BrowserWindow, screen, desktopCapturer, globalShortcut, ipcMain, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');

let settingsRef = null;
let telemetryRef = null;
let mainWindow = null;
let overlay = null;
let overlayReady = false;
let busyWin = null;
let workerPromise = null;
let busy = false;
let enabled = false;
let overlayOn = false;
let total = 0;
let count = 0;
let lastMatch = null;
let lastText = '';
let lastScanAt = 0;
let lastDetected = null;
let lastCountPos = null;
let lastHash = null;
let hideTimer = null;

let hoverTimer = null;
let hoverLast = null;
let hoverStillSince = 0;
let lastAutoAt = 0;

// состояние игры обновляется в фоне, в горячем пути только читается кэш
const gameCache = { at: 0, running: false, refreshing: false };
const fgCache = { at: 0, value: false, refreshing: false };
let gameTimer = null;

const LANGS = [
  ['rus', path.join(__dirname, '..', 'node_modules', '@tesseract.js-data', 'rus', '4.0.0', 'rus.traineddata.gz')],
  ['eng', path.join(__dirname, '..', 'node_modules', '@tesseract.js-data', 'eng', '4.0.0', 'eng.traineddata.gz')]
];

let itemIndex = null;
let tokenIndex = null;

const FOLD = {
  'а': 'a', 'е': 'e', 'о': 'o', 'р': 'p', 'с': 'c', 'х': 'x',
  'у': 'y', 'к': 'k', 'м': 'm', 'т': 't', 'в': 'b', 'н': 'h'
};

// OCR путает латиницу с похожими кириллическими буквами; сводим их к одному виду
// одинаково для текста и названий предметов.
function norm(s) {
  return String(s || '').toLowerCase().replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9]+/g, ' ')
    .replace(/[аеорсхукмтвн]/g, ch => FOLD[ch])
    .trim();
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
      tokenSet: new Set(tokens(it.n)),
      grams: bigrams(it.n)
    };
  }
  tokenIndex = new Map();
  for (const id in itemIndex) {
    for (const t of itemIndex[id].tokens) {
      let arr = tokenIndex.get(t);
      if (!arr) tokenIndex.set(t, arr = []);
      if (arr.length < 150) arr.push(id);
    }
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
    }).then(async (w) => {
      try { await w.setParameters({ tessedit_pageseg_mode: '6' }); } catch {}
      return w;
    }).catch(err => { workerPromise = null; throw err; });
  }
  return workerPromise;
}

function refreshGameState() {
  if (gameCache.refreshing) return;
  gameCache.refreshing = true;
  execFile('tasklist', ['/FI', 'IMAGENAME eq EscapeFromTarkov.exe', '/FO', 'CSV', '/NH'], {
    windowsHide: true,
    timeout: 3000
  }, (err, stdout) => {
    gameCache.refreshing = false;
    gameCache.at = Date.now();
    gameCache.running = !err && /EscapeFromTarkov\.exe/i.test(stdout || '');
    if (gameCache.running) refreshForeground();
  });
}

function refreshForeground() {
  if (fgCache.refreshing) return;
  fgCache.refreshing = true;
  const ps = [
    "Add-Type -Namespace W -Name U -MemberDefinition '[DllImport(\"user32.dll\")] public static extern IntPtr GetForegroundWindow(); [DllImport(\"user32.dll\")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);';",
    '$h=[W.U]::GetForegroundWindow();',
    '$p=0;',
    '[W.U]::GetWindowThreadProcessId($h,[ref]$p) | Out-Null;',
    '$g=(Get-Process EscapeFromTarkov -ErrorAction SilentlyContinue | Select-Object -First 1);',
    "if($g -and $g.Id -eq $p){'1'}else{'0'}"
  ].join(' ');
  execFile('powershell', ['-NoProfile', '-Command', ps], { windowsHide: true, timeout: 4000 }, (err, stdout) => {
    fgCache.refreshing = false;
    fgCache.at = Date.now();
    fgCache.value = !err && String(stdout || '').trim() === '1';
  });
}

function gameRunning() {
  if (Date.now() - gameCache.at > 5000) refreshGameState();
  return gameCache.running;
}

function gameForeground() {
  if (Date.now() - fgCache.at > 5000 && gameCache.running) refreshForeground();
  return fgCache.value;
}

function ensureOverlay() {
  if (overlay && !overlay.isDestroyed()) return overlay;
  overlay = new BrowserWindow({
    width: 380,
    height: 150,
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

function ensureBusy() {
  if (busyWin && !busyWin.isDestroyed()) return busyWin;
  busyWin = new BrowserWindow({
    width: 30,
    height: 30,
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
  busyWin.setIgnoreMouseEvents(true);
  busyWin.setAlwaysOnTop(true, 'screen-saver');
  busyWin.loadFile(path.join(__dirname, 'scanner-busy.html'));
  return busyWin;
}

function showBusy() {
  const w = ensureBusy();
  const cur = screen.getCursorScreenPoint();
  w.setPosition(cur.x + 18, cur.y + 18, false);
  if (!w.isVisible()) w.showInactive();
}

function hideBusy() {
  if (busyWin && !busyWin.isDestroyed()) busyWin.hide();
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

function imageHash(img) {
  const bmp = img.toBitmap();
  let h = 0;
  for (let i = 0; i < bmp.length; i += 4 * 97) {
    h = (h * 31 + bmp[i] + bmp[i + 1] * 3 + bmp[i + 2] * 7) | 0;
  }
  return h;
}

function isBlack(img) {
  const bmp = img.toBitmap();
  let lit = 0;
  for (let i = 0; i < bmp.length; i += 4 * 131) {
    if (bmp[i] + bmp[i + 1] + bmp[i + 2] > 24) lit++;
  }
  return lit < 3;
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
  const cw = Math.min(820, size.width);
  const ch = Math.min(300, size.height);
  const px = Math.round((cur.x - disp.bounds.x) * (size.width / disp.size.width));
  const py = Math.round((cur.y - disp.bounds.y) * (size.height / disp.size.height));
  const x = Math.max(0, Math.min(size.width - cw, px - Math.round(cw / 2)));
  const y = Math.max(0, Math.min(size.height - ch, py - Math.round(ch / 2)));
  const cropped = img.crop({ x, y, width: cw, height: ch });
  if (isBlack(cropped)) throw new Error('Экран пуст: захват недоступен (сессия заблокирована?)');
  return cropped;
}

function otsu(gray) {
  const hist = new Uint32Array(256);
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
  const total = gray.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, thr = 128;
  for (let i = 0; i < 256; i++) {
    wB += hist[i];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += i * hist[i];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) { best = between; thr = i; }
  }
  return thr;
}

// Увеличение + серый + бинаризация: мелкий текст тултипа читается заметно лучше.
function preprocess(img) {
  const scaled = img;
  const bmp = scaled.toBitmap();
  const n = bmp.length / 4;
  const gray = new Uint8Array(n);
  for (let i = 0, j = 0; i < bmp.length; i += 4, j++) {
    gray[j] = (bmp[i] * 0.11 + bmp[i + 1] * 0.59 + bmp[i + 2] * 0.30) | 0;
  }
  const thr = otsu(gray);
  for (let i = 0, j = 0; i < bmp.length; i += 4, j++) {
    const v = gray[j] > thr ? 255 : 0;
    bmp[i] = bmp[i + 1] = bmp[i + 2] = v;
    bmp[i + 3] = 255;
  }
  return nativeImage.createFromBitmap(bmp, scaled.getSize());
}

async function recognizeImage(img, psm) {
  const worker = await getWorker();
  try { await worker.setParameters({ tessedit_pageseg_mode: psm || '6' }); } catch {}
  const pre = preprocess(img);
  try {
    const res = await Promise.race([
      worker.recognize(pre.toPNG()),
      new Promise((_, rej) => setTimeout(() => rej(new Error('OCR не ответил за 5 с')), 5000))
    ]);
    return res.data.text || '';
  } catch (e) {
    try { await worker.terminate(); } catch {}
    workerPromise = null;
    throw e;
  }
}

async function recognize(img) {
  return recognizeImage(img, '6');
}

function matchText(text) {
  const all = loadItems();
  if (!tokenIndex) return null;
  const lines = String(text || '').split(/\r?\n/).map(l => l.trim()).filter(l => l.length >= 4);
  const data = [];
  for (const line of lines) {
    const grams = bigrams(line);
    if (grams.size < 3) continue;
    const tk = new Set(tokens(line));
    if (!tk.size) continue;
    const meaning = new Set(Array.from(tk).filter(t => t.length >= 3 && !/^\d+$/.test(t)));
    data.push({ norm: norm(line), grams, tokens: tk, meaning });
  }
  if (!data.length) return null;

  const cand = new Set();
  for (const d of data) {
    for (const t of d.tokens) {
      const arr = tokenIndex.get(t);
      if (arr) for (const id of arr) cand.add(id);
    }
  }
  const ids = cand.size ? cand : new Set(Object.keys(all));

  let best = null;
  let bestScore = 0;
  let bestName = '';
  let secondScore = 0;
  for (const id of ids) {
    const it = all[id];
    const nm = norm(it.name);
    for (const d of data) {
      const sim = dice(d.grams, it.grams);
      let lineCover = 0;
      if (d.meaning.size) {
        let lhit = 0;
        for (const t of d.meaning) if (it.tokenSet.has(t)) lhit++;
        lineCover = lhit / d.meaning.size;
      } else {
        let hit = 0;
        for (const t of d.tokens) if (it.tokenSet.has(t)) hit++;
        lineCover = d.tokens.size ? hit / d.tokens.size : 0;
      }
      let score = 0.45 * sim + 0.55 * lineCover;
      if (nm === d.norm) score = 1;
      const better = score > bestScore + 0.02
        || (best && Math.abs(score - bestScore) <= 0.02 && it.tokens.length > best.tokens.length);
      if (better) {
        if (bestName && bestName !== nm) secondScore = Math.max(secondScore, bestScore);
        bestScore = Math.max(bestScore, score);
        best = it;
        bestName = nm;
      } else if (score > secondScore && nm !== bestName) {
        secondScore = score;
      }
    }
  }
  if (!best) return null;
  if (bestScore < 0.66) return null;
  // при уверенном совпадении близкий второй кандидат не должен мешать:
  // у предметов бывают почти одинаковые названия.
  if (bestScore < 0.9 && bestScore - secondScore < 0.05) return null;
  return best;
}

function priceOf(item) {
  const mode = (settingsRef && settingsRef.get('scannerPriceMode')) === 'pve' ? 'pe' : 'pv';
  const v = item[mode];
  return v != null ? v : null;
}

function scanStatus() {
  return {
    enabled,
    overlayOn,
    busy,
    total,
    count,
    lastMatch,
    game: { running: gameRunning(), foreground: gameForeground() },
    hover: hoverTimer != null,
    lastText: String(lastText || '').replace(/\s+/g, ' ').slice(0, 120),
    lastScanAt
  };
}

async function scan(opts) {
  const startedAt = Date.now();
  const silent = !!(opts && opts.silent);
  if (!enabled) return { ok: false, error: 'Сканер выключен' };
  if (!overlayOn) return { ok: false, error: 'Оверлей выключен (F8)' };
  if (busy) return { ok: false, error: 'Сканирование уже идёт' };
  busy = true;
  try {
    if (!silent) showOverlay({ state: 'scan' }, true);
    showBusy();
    const img = await captureAroundCursor();
    const hash = imageHash(img);
    if (hash === lastHash && lastMatch && Date.now() - lastMatch.at < 3000) {
      showOverlay({
        state: 'item',
        name: lastMatch.name,
        short: lastMatch.short,
        price: lastMatch.price,
        total,
        count,
        size: lastMatch.size,
        weight: lastMatch.weight
      });
      return { ok: true, matched: true, cached: true, name: lastMatch.name, price: lastMatch.price, total, count };
    }
    lastHash = hash;
    let text = await recognize(img);
    let item = matchText(text);
    if (!item) {
      try {
        const text2 = await recognizeImage(img, '4');
        if (text2) {
          text = text + '\n' + text2;
          item = matchText(text);
        }
      } catch { /* второй проход не удался — не критично */ }
    }
    lastText = text;
    lastScanAt = Date.now();
    if (!item) {
      if (!silent) showOverlay({ state: 'none' });
      lastMatch = null;
      return { ok: true, matched: false, chars: text.length };
    }
    const price = priceOf(item);
    const cur = screen.getCursorScreenPoint();
    const now = Date.now();
    if (price != null) accumulate(price, cur.x, cur.y);
    lastMatch = { name: item.name, short: item.short, price, at: now, size: item.sz, weight: item.w };
    if (telemetryRef) { telemetryRef.count("scan"); telemetryRef.metric("scanMs", Date.now() - startedAt); }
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
    hideBusy();
  }
}

function accumulate(price, x, y) {
  // пока курсор на том же месте — повторно не считаем
  if (lastCountPos && Math.hypot(x - lastCountPos.x, y - lastCountPos.y) < 16) return false;
  total += price;
  count += 1;
  lastCountPos = { x, y };
  return true;
}

function clearSum() {
  total = 0;
  count = 0;
  lastDetected = null;
  lastCountPos = null;
  showOverlay({ state: 'cleared' });
}

function pointInWindow(p, win) {
  if (!win || win.isDestroyed() || !win.isVisible()) return false;
  const b = win.getBounds();
  return p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height;
}

function hoverTick() {
  if (!enabled || !overlayOn || busy) return;
  if (!settingsRef || settingsRef.get('scannerHover') === false) return;
  if (!gameRunning() || !gameForeground()) return;
  const p = screen.getCursorScreenPoint();
  const now = Date.now();
  if (!hoverLast || Math.hypot(p.x - hoverLast.x, p.y - hoverLast.y) > 3) {
    hoverLast = p;
    hoverStillSince = now;
    return;
  }
  if (now - hoverStillSince < 250) return;
  if (now - lastAutoAt < 450) return;
  if (mainWindow && mainWindow.isFocused() && pointInWindow(p, mainWindow)) return;
  lastAutoAt = now;
  scan({ silent: true });
}

function startHover() {
  if (hoverTimer) return;
  hoverLast = null;
  hoverStillSince = 0;
  hoverTimer = setInterval(hoverTick, 200);
}

function stopHover() {
  if (hoverTimer) { clearInterval(hoverTimer); hoverTimer = null; }
}

function toggleOverlay() {
  overlayOn = !overlayOn;
  if (overlayOn) {
    ensureOverlay();
    getWorker().catch(() => {});
    refreshGameState();
  } else {
    hideOverlay();
    hideBusy();
  }
  return { overlayOn };
}

function setEnabled(value) {
  enabled = !!value;
  globalShortcut.unregisterAll();
  if (enabled) {
    overlayOn = false;
    try { globalShortcut.register('F8', () => { toggleOverlay(); }); } catch {}
    try { globalShortcut.register('F9', () => { clearSum(); }); } catch {}
    ensureOverlay();
    getWorker().catch(() => {});
    refreshGameState();
    startHover();
    if (!gameTimer) gameTimer = setInterval(refreshGameState, 5000);
  } else {
    stopHover();
    hideOverlay();
    hideBusy();
    overlayOn = false;
    if (gameTimer) { clearInterval(gameTimer); gameTimer = null; }
  }
  return { enabled, overlayOn };
}

function init(settings, win, telemetry) {
  settingsRef = settings;
  telemetryRef = telemetry || null;
  mainWindow = win || null;
  ipcMain.handle('scanner:set-enabled', (_e, value) => setEnabled(value));
  ipcMain.handle('scanner:toggle', () => toggleOverlay());
  ipcMain.handle('scanner:scan', () => scan({}));
  ipcMain.handle('scanner:clear', () => { clearSum(); return scanStatus(); });
  ipcMain.handle('scanner:status', () => scanStatus());
  setEnabled(settings.get('scannerEnabled') === true);
}

module.exports = { init, scan, clearSum, setEnabled, scanStatus };
