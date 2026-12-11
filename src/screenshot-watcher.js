// Слежение за папкой скриншотов Tarkov.
// Парсит координаты из имён файлов, отдаёт обновления в рендерер.
const fs = require('fs');
const path = require('path');
const { parseScreenshotName } = require('./filename-parser');

const SCREENSHOT_EXT = /\.(png|jpg|jpeg)$/i;
const MAX_POINTS = 2000;
const EMPTY_DIR_ERROR = 'В папке нет скриншотов Tarkov с координатами в имени';

let watcher = null;
let watchDir = null;
let settingsRef = null;
let onUpdateCb = null;
let debounceTimer = null;

const state = {
  dir: null,
  active: false,
  error: null,
  points: [],
  lastName: null,
  scanning: false
};

function init(settings) {
  settingsRef = settings;
}

function onUpdate(cb) { onUpdateCb = cb; }

function emit() {
  if (onUpdateCb) {
    try { onUpdateCb(snapshot()); } catch (e) { console.error('emit failed', e.message); }
  }
}

function snapshot() {
  return {
    dir: state.dir,
    active: state.active,
    error: state.error,
    scanning: state.scanning,
    lastName: state.lastName,
    points: state.points.slice()
  };
}

function sortPoints() {
  state.points.sort((a, b) => (a.mtime - b.mtime) || (a.name.localeCompare(b.name)));
  if (state.points.length > MAX_POINTS) state.points = state.points.slice(-MAX_POINTS);
  assignRaids();
}

// Разделение точек на рейды: новая группа, если сменилось внутриигровое время
// (оно в минутах и сбрасывается при новом рейде), прошло много реального времени
// или точка слишком далеко от предыдущей.
const RAID_GAP_MS = 5 * 60 * 1000;
const RAID_MAX_JUMP_M = 1500;

function assignRaids() {
  let raid = 0;
  let prev = null;
  for (const p of state.points) {
    if (prev) {
      const dt = p.mtime - prev.mtime;
      // новый рейд — только если время рейда хорошо упало,
      // или прошло очень много реального времени
      const clockReset = p.raidClock + 5 < prev.raidClock;
      const jump = Math.hypot(p.x - prev.x, p.z - prev.z) > RAID_MAX_JUMP_M;
      if (dt > 15 * 60 * 1000 || clockReset || jump) raid++;
    }
    p.raid = raid;
    prev = p;
  }
}

function readDir(dir) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (e) {
    state.error = 'Нет доступа к папке: ' + e.message;
    return [];
  }
  const pts = [];
  for (const ent of entries) {
    if (!ent.isFile() || !SCREENSHOT_EXT.test(ent.name)) continue;
    const parsed = parseScreenshotName(ent.name);
    if (!parsed) continue;
    const full = path.join(dir, ent.name);
    try {
      const st = fs.statSync(full);
      parsed.mtime = st.mtimeMs;
      parsed.size = st.size;
    } catch { continue; }
    pts.push(parsed);
  }
  return pts;
}

function mergePoint(pt) {
  const i = state.points.findIndex(p => p.name === pt.name);
  if (i === -1) state.points.push(pt);
  else state.points[i] = pt;
  sortPoints();
  state.lastName = state.points.length ? state.points[state.points.length - 1].name : null;
  // появились координаты — сообщение о пустой папке больше не актуально
  if (state.points.length && state.error === EMPTY_DIR_ERROR) state.error = null;
}

function scheduleUpdate() {
  if (debounceTimer) return;
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    emit();
  }, 120);
}

function scanFull(dir) {
  state.scanning = true;
  state.dir = dir;
  const pts = readDir(dir);
  state.points = pts;
  sortPoints();
  state.scanning = false;
  state.error = pts.length ? null : (state.error || null);
  if (!pts.length && !state.error) {
    state.error = EMPTY_DIR_ERROR;
  }
  state.lastName = state.points.length ? state.points[state.points.length - 1].name : null;
  emit();
}

function start(dir) {
  stop();
  if (!dir) {
    state.error = 'Папка не выбрана';
    state.active = false;
    emit();
    return;
  }
  if (!fs.existsSync(dir)) {
    state.error = 'Папка не существует: ' + dir;
    state.active = false;
    state.dir = dir;
    emit();
    return;
  }
  watchDir = dir;
  state.dir = dir;
  state.error = null;
  scanFull(dir);

  try {
    watcher = fs.watch(dir, { persistent: true }, (eventType, filename) => {
      if (!filename || !SCREENSHOT_EXT.test(filename)) return;
      const full = path.join(dir, filename);
      if (!fs.existsSync(full)) return;
      const parsed = parseScreenshotName(filename);
      if (!parsed) return;
      try {
        const st = fs.statSync(full);
        parsed.mtime = st.mtimeMs;
        parsed.size = st.size;
      } catch { return; }
      // файл может ещё дописываться — ждём стабильный размер
      const prev = state.points.find(p => p.name === parsed.name);
      if (prev && prev.size === parsed.size) return;
      mergePoint(parsed);
      scheduleUpdate();
    });
    watcher.on('error', e => {
      state.error = 'Ошибка слежения: ' + e.message;
      state.active = false;
      emit();
    });
    state.active = true;
  } catch (e) {
    state.error = 'Не удалось следить за папкой: ' + e.message;
    state.active = false;
  }
  emit();
}

function stop() {
  if (watcher) {
    try { watcher.close(); } catch {}
    watcher = null;
  }
  state.active = false;
  watchDir = null;
}

function rescan(dir) {
  const d = dir || state.dir;
  if (d) scanFull(d);
}

module.exports = { init, onUpdate, start, stop, rescan, snapshot };
