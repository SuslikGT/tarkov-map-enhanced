const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const DEFAULTS = {
  screenshotsDir: '',
  watchOnStart: true,
  autoUpdate: true,
  scannerEnabled: false,
  scannerPriceMode: 'pvp',
  scannerHover: false,
  scannerHotkey: 'F7',
  scannerBinding: 'key:118',
  scannerBindingLabel: 'F7',
  diagEnabled: false,
  ttEnabled: false,
  ttToken: '',
  ttTasks: {},
  ttObjectives: {},
  ttLevel: null,
  ttXp: null,
  ttSyncedAt: 0,
  lastMap: 'customs',
  playerColor: '#ff2b2b',
  showLooseLoot: false,
  enabledCats: {
    duffle: true, weaponBox: true, ammoBox: true, stash: true, deadScav: true,
    pc: true, safe: true, cashRegister: false, jacket: false, drawer: false,
    toolbox: false, medbag: false, medcase: false, grenadeBox: false,
    techCrate: false, rationCrate: false, medCrate: false, woodenCrate: false,
    suitcase: false, looseLoot: false
  },
  layerOn: {},
  showExtracts: true,
  showSpawns: false,
  showBosses: true,
  trailMax: 60,
  uiScale: 1,
  panelHidden: false,
  rightPanelHidden: false,
  window: { width: 1480, height: 940 }
};

let cache = null;
let filePath = null;

function pathTo() {
  if (!filePath) filePath = path.join(app.getPath('userData'), 'settings.json');
  return filePath;
}

function load() {
  let disk = null;
  try {
    disk = JSON.parse(fs.readFileSync(pathTo(), 'utf8'));
  } catch {
    disk = null;
  }
  const base = disk || JSON.parse(JSON.stringify(DEFAULTS));
  cache = Object.assign({}, DEFAULTS, base);
  cache.enabledCats = Object.assign({}, DEFAULTS.enabledCats, base.enabledCats || {});

  // Миграция слоёв: «Показать на карте» раньше сохранял выключенные слои
  // (containers:false и все типы c_*:false, плюс ключ "undefined") — из-за
  // этого контейнеры полностью исчезали с карты при следующем запуске.
  if (cache.layerOn && typeof cache.layerOn === 'object') {
    const lo = Object.assign({}, cache.layerOn);
    let dirty = false;
    if ('undefined' in lo) { delete lo['undefined']; dirty = true; }
    const hasCFalse = Object.keys(lo).some((k) => k.startsWith('c_') && lo[k] === false);
    if (lo.containers === false || hasCFalse) {
      for (const k of Object.keys(lo)) if (k.startsWith('c_')) delete lo[k];
      lo.containers = true;
      dirty = true;
    }
    cache.layerOn = lo;
    if (dirty) save();
  }
  return cache;
}

function save() {
  try {
    fs.mkdirSync(path.dirname(pathTo()), { recursive: true });
    fs.writeFileSync(pathTo(), JSON.stringify(cache, null, 2), 'utf8');
  } catch (e) {
    console.error('settings save failed:', e.message);
  }
}

function get(key) {
  const s = load();
  return key ? s[key] : s;
}

function all() { return load(); }

function setMany(patch) {
  const s = load();
  for (const k in patch) {
    if (k === 'enabledCats') s.enabledCats = Object.assign({}, s.enabledCats, patch.enabledCats);
    else s[k] = patch[k];
  }
  save();
  return s;
}

module.exports = { get, all, setMany, DEFAULTS };
