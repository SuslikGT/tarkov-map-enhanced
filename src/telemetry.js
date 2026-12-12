'use strict';

// Локальная диагностика: счётчики, ошибки, метрики. Пишется только при
// включённом согласии пользователя, без личных данных и без скриншотов.

const { app, ipcMain, clipboard, shell, screen } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

let settingsRef = null;
let state = { counters: {}, metrics: {}, errors: [], events: [] };
let saveTimer = null;
let filePath = '';

const MAX_EVENTS = 120;
const MAX_ERRORS = 40;

function sanitize(value) {
  let s = String(value == null ? '' : value);
  try {
    const home = app.getPath('home');
    s = s.split(home).join('<home>');
    s = s.split(home.replace(/\\/g, '/')).join('<home>');
  } catch {}
  let user = process.env.USERNAME;
  try { if (!user) user = os.userInfo().username; } catch {}
  if (user) s = s.split(user).join('<user>');
  s = s.replace(/[A-Za-z]:[\\/][^\s"']+/g, '<path>');
  s = s.replace(/\/Users\/[^\s"']+/gi, '<path>');
  s = s.replace(/\b(Bearer\s+)[\w.\-]+/gi, '$1<token>');
  s = s.replace(/\b[A-Fa-f0-9]{32,}\b/g, '<hex>');
  return s.slice(0, 4000);
}

function enabled() {
  return !!(settingsRef && settingsRef.get('diagEnabled') === true);
}

function load() {
  try {
    state = Object.assign(state, JSON.parse(fs.readFileSync(filePath, 'utf8')));
    // старые записи тоже прогоняем через санитизацию
    if (Array.isArray(state.events)) {
      state.events = state.events.map(e => ({ at: e.at, name: e.name, data: sanitize(e.data || '') }));
    }
    if (Array.isArray(state.errors)) {
      state.errors = state.errors.map(e => ({
        at: e.at, source: e.source,
        message: sanitize(e.message || ''),
        stack: sanitize(e.stack || '')
      }));
    }
  } catch {}
}

function save() {
  if (!enabled()) return;
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(state, null, 2), 'utf8');
  } catch {}
}

function schedule() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 800);
}

function record(name, data) {
  if (!enabled()) return;
  state.events.push({
    at: new Date().toISOString(),
    name: String(name).slice(0, 60),
    data: data ? sanitize(JSON.stringify(data)).slice(0, 600) : ''
  });
  if (state.events.length > MAX_EVENTS) state.events.shift();
  schedule();
}

function count(name) {
  if (!enabled()) return;
  state.counters[name] = (state.counters[name] || 0) + 1;
  schedule();
}

function metric(name, value) {
  if (!enabled()) return;
  const v = Number(value);
  if (!Number.isFinite(v)) return;
  const m = state.metrics[name] || (state.metrics[name] = { n: 0, sum: 0, min: v, max: v });
  m.n += 1;
  m.sum += v;
  m.min = Math.min(m.min, v);
  m.max = Math.max(m.max, v);
  schedule();
}

function error(source, err) {
  if (!enabled()) return;
  const e = err && err.stack ? err : new Error(String(err && err.message ? err.message : err));
  state.errors.push({
    at: new Date().toISOString(),
    source: String(source).slice(0, 40),
    message: sanitize(e.message),
    stack: sanitize(e.stack || '').slice(0, 1500)
  });
  if (state.errors.length > MAX_ERRORS) state.errors.shift();
  schedule();
}

function screenInfo() {
  try {
    const d = screen.getPrimaryDisplay();
    return { width: d.size.width, height: d.size.height, scale: d.scaleFactor, displays: screen.getAllDisplays().length };
  } catch { return null; }
}

function report() {
  const s = settingsRef ? settingsRef.all() : {};
  return {
    generatedAt: new Date().toISOString(),
    app: {
      name: app.getName(),
      version: app.getVersion(),
      electron: process.versions.electron,
      locale: app.getLocale()
    },
    system: {
      platform: process.platform,
      arch: process.arch,
      release: os.release(),
      cpus: os.cpus().length,
      memGB: Math.round(os.totalmem() / 1073741824),
      screen: screenInfo()
    },
    settings: {
      scannerEnabled: !!s.scannerEnabled,
      scannerHover: s.scannerHover !== false,
      ttEnabled: !!s.ttEnabled,
      autoUpdate: s.autoUpdate !== false,
      mapQuality: s.mapQuality || 'compact',
      uiScale: s.uiScale || 1
    },
    counters: state.counters,
    metrics: state.metrics,
    errors: state.errors,
    events: state.events
  };
}

function issueUrl(text) {
  const title = 'Диагностика Tarkov Map Enhanced ' + app.getVersion();
  const short = text.length > 1500 ? text.slice(0, 1500) + '\n…' : text;
  const body = 'Отчёт скопирован в буфер обмена целиком — вставьте его сюда (Ctrl+V).\n\n```json\n'
    + short + '\n```';
  return 'https://github.com/SuslikGT/tarkov-map-enhanced/issues/new?title='
    + encodeURIComponent(title) + '&body=' + encodeURIComponent(body);
}

function init(settings) {
  settingsRef = settings;
  filePath = path.join(app.getPath('userData'), 'diagnostics.json');
  load();

  process.on('uncaughtException', (e) => { error('main', e); save(); });
  process.on('unhandledRejection', (e) => { error('main-promise', e); });

  ipcMain.handle('diag:report', () => report());
  ipcMain.handle('diag:save', () => { save(); const text = JSON.stringify(report(), null, 2); return { ok: true, file: filePath, text }; });
  ipcMain.handle('diag:copy', () => { clipboard.writeText(JSON.stringify(report(), null, 2)); return { ok: true }; });
  ipcMain.handle('diag:open-issue', () => {
    const text = JSON.stringify(report(), null, 2);
    clipboard.writeText(text);
    shell.openExternal(issueUrl(text));
    return { ok: true };
  });
  ipcMain.handle('diag:record', (_e, name, data) => { record(name, data); return { ok: true }; });
  ipcMain.handle('diag:count', (_e, name) => { count(name); return { ok: true }; });
}

module.exports = { init, record, count, metric, error, report };
