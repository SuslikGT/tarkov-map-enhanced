'use strict';

// ---------- состояние ----------
const S = {
  maps: null,          // data/maps-full.json
  mapId: 'customs',
  floor: 0,
  floors: [],          // [{id, name}]
  points: [],
  allPoints: null,
  hidden: new Set(),
  lastPoint: null,
  view: { x: 0, y: 0, scale: 1 },
  rot: 0,               // поворот карты: 0..3 по 90°
  follow: true,
  settings: null,
  trailMax: 60,
  icons: {},           // file -> Image
  layersOn: {},        // категории меток
  lastAutoSwitchedName: null,
  mirrorX: true       // отражение меток по горизонтали
};

const FLOOR_RU = {
  'Основной': 'Основной', 'Ground Level': 'Основной',
  '2nd Floor': '2-й этаж', '3rd Floor': '3-й этаж', '4th Floor': '4-й этаж',
  '5th Floor': '5-й этаж', 'Underground': 'Подземелье', 'Garage': 'Гараж',
  'Tunnels': 'Тоннели', 'Bunkers': 'Бункеры', 'Second Level': '2-й уровень',
  'Technical': 'Технический этаж', 'Infirmary': 'Медблок', 'Helipad': 'Вертолётная площадка',
  'Gym/Canteen': 'Спортзал/столовая', 'Accommodation (lower)': 'Жилой отсек (нижний)',
  'Accommodation (mid)': 'Жилой отсек (средний)', 'Accommodation (upper)': 'Жилой отсек (верхний)',
  "Officers' Deck": 'Офицерская палуба', 'Stairs (blocked)': 'Лестница (завалена)',
  'Bridge': 'Мостик', 'Bridge Roof': 'Крыша мостика', 'Control Room': 'Пультовая',
  'Engine Room': 'Машинное отделение', 'Engine Room (upper)': 'Машинное отделение (верх)',
  'Fuel Pumps (lower)': 'Топливные насосы (низ)', 'Fuel Pumps': 'Топливные насосы',
  'Storage/Security': 'Склады/охрана'
};
const floorRu = name => FLOOR_RU[name] || name;

const el = id => document.getElementById(id);

let saveTimer = null;
function scheduleSaveLayers() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    window.api.settingsSet({ layerOn: S.layersOn });
  }, 350);
}

const DEFAULT_LAYERS = {
  containers: true,
  looseLoot: false,
  extracts: true,
  extractsScav: true,
  transits: true,
  spawnPlayers: false,
  spawnBots: false,
  spawnBosses: false,
  // labels, quests, hazarдов показываем — они самые полезные

  hazards: true,
  locks: false,
  switches: false,
  guns: false,
  btr: true,
  quests: true,
  labels: true
};

const LAYER_DEFS = [
  { id: 'containers', ru: 'Контейнеры', icon: 'container_duffle-bag.png' },
  { id: 'looseLoot', ru: 'Свободный лут', icon: 'loose_loot.png' },
  { id: 'extracts', ru: 'Выходы', icon: 'extract_pmc.png' },
  { id: 'extractsScav', ru: 'Выходы диких', icon: 'extract_scav.png' },
  { id: 'transits', ru: 'Транзиты', icon: 'extract_transit.png' },
  { id: 'spawnPlayers', ru: 'Спавны игроков', icon: 'spawn_pmc.png' },
  { id: 'spawnBots', ru: 'Спавны ботов', icon: 'spawn_scav.png' },
  { id: 'spawnBosses', ru: 'Спавны боссов', icon: 'spawn_boss.png' },
  { id: 'hazards', ru: 'Опасные зоны', icon: 'hazard.png' },
  { id: 'locks', ru: 'Замки и ключи', icon: 'lock.png' },
  { id: 'switches', ru: 'Переключатели', icon: 'switch.png' },
  { id: 'guns', ru: 'Стационарное оружие', icon: 'stationarygun.png' },
  { id: 'btr', ru: 'Остановки БТР', icon: 'btr_stop.png' },
  { id: 'quests', ru: 'Задания', icon: 'quest_objective.png' },
  { id: 'labels', ru: 'Названия мест', icon: null }
];

// ---------- проекция ----------
// Оси SVG транспонированы относительно проекции tarkov.dev:
// площадь карты вписывается единым масштабом, затем u = nx, v = 1 - ny.
let PROJ = null;

function makeProjector(p, layerW, layerH) {
  const T = p.transform, rot = p.rotation || 0, B = p.bounds;

  const raw = (px, pz) => {
    let x = px, y = pz;
    if (rot) {
      const o = rot * Math.PI / 180, a = Math.cos(o), n = Math.sin(o);
      x = px * n + pz * a;
      y = px * a - pz * n;
    }
    return [T[0] * x + T[1], -T[2] * y + T[3]];
  };

  const c1 = raw(B[0][0], B[0][1]);
  const c2 = raw(B[1][0], B[1][1]);
  const minX = Math.min(c1[0], c2[0]), maxX = Math.max(c1[0], c2[0]);
  const minY = Math.min(c1[1], c2[1]), maxY = Math.max(c1[1], c2[1]);
  const spanX = maxX - minX, spanY = maxY - minY;

  // tarkov.dev натягивает каждую ось на всё полотно SVG:
  // x = ny * W, y = (1 - nx) * H. Пропорции области и SVG совпадают (<1%),
  // поэтому растяжение не искажает карту.
  // Отражение по горизонтали включается флагом S.mirrorX (кнопка в тулбаре).
  return {
    W: layerW, H: layerH,
    toUV(px, pz) {
      const r = raw(px, pz);
      const nx = (r[0] - minX) / spanX;
      const ny = (r[1] - minY) / spanY;
      const u = S.mirrorX ? 1 - ny : ny;
      return [u, 1 - nx];
    },
    contains(px, pz, pad) {
      const r = raw(px, pz);
      const nx = (r[0] - minX) / spanX;
      const ny = (r[1] - minY) / spanY;
      const q = pad == null ? 0.02 : pad;
      return nx >= -q && nx <= 1 + q && ny >= -q && ny <= 1 + q;
    }
  };
}

function buildProjection(map) {
  const layer = { w: map._w || 1000, h: map._h || 1000 };
  return makeProjector(map.proj, layer.w, layer.h);
}

// какая карта содержит точку: берём ту, где она ближе к центру
// Координаты у карт локальные и области сильно перекрываются, поэтому
// определяем карту по ближайшему объекту: игрок почти всегда рядом с лутом,
// спавном, выходом или опасной зоной своей карты.
function buildMapIndex() {
  S.mapIndex = {};
  for (const id of Object.keys(S.maps)) {
    const m = S.maps[id];
    if (!m.proj) continue;
    const pts = [];
    for (const c of m.containers) pts.push(c.x, c.z);
    for (const s of m.spawns) pts.push(s.x, s.z);
    for (const e of m.extracts) pts.push(e.x, e.z);
    for (const h of m.hazards) pts.push(h.x, h.z);
    if (pts.length < 10) continue;
    S.mapIndex[id] = pts; // плоский массив [x0,z0,x1,z1,...]
  }
}

function nearestDist(id, x, z) {
  const pts = S.mapIndex[id];
  if (!pts) return Infinity;
  let best = Infinity;
  for (let i = 0; i < pts.length; i += 2) {
    const dx = pts[i] - x, dz = pts[i + 1] - z;
    const d = dx * dx + dz * dz;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

function detectMap(x, z) {
  if (!S.mapIndex) buildMapIndex();
  let best = null, bestD = Infinity;
  for (const id in S.mapIndex) {
    const d = nearestDist(id, x, z);
    if (d < bestD) { bestD = d; best = id; }
  }
  // слишком далеко от любого объекта — доверять нельзя
  if (bestD > 400) return null;
  return best;
}

// ---------- иконки меток ----------
const ICON_FILES = [
  'container_buried-barrel-cache.png', 'container_cash-register.png', 'container_crate.png',
  'container_dead-scav.png', 'container_drawer.png', 'container_duffle-bag.png',
  'container_grenade-box.png', 'container_ground-cache.png', 'container_jacket.png',
  'container_medbag.png', 'container_medcase.png', 'container_pc-block.png',
  'container_plastic-suitcase.png', 'container_safe.png', 'container_toolbox.png',
  'container_weapon-box.png', 'container_wooden-ammo-box.png', 'container_wooden-crate.png',
  'extract_pmc.png', 'extract_scav.png', 'extract_shared.png', 'extract_transit.png',
  'spawn_pmc.png', 'spawn_scav.png', 'spawn_boss.png', 'spawn_sniper_scav.png', 'spawn_rogue.png', 'spawn_black-div.png',
  'hazard.png', 'hazard_mortar.png', 'lock.png', 'key.png', 'switch.png',
  'stationarygun.png', 'btr_stop.png', 'loose_loot.png',
  'quest_objective.png', 'quest_item.png'
];

async function loadIcons() {
  await Promise.all(ICON_FILES.map(async file => {
    const url = await window.api.markerUrl(file);
    if (!url) return;
    await new Promise(res => {
      const img = new Image();
      img.onload = () => { S.icons[file] = img; res(); };
      img.onerror = () => res();
      img.src = url;
    });
  }));
}

function iconFor(name) {
  return S.icons[name] || null;
}

// ---------- загрузка ----------
async function boot() {
  const data = await window.api.loadMapsFull();
  S.maps = data.maps;
  S.containerIcons = (window.CONTAINER_ICONS || {});
  S.quests = data.quests || {};
  S.transitNames = data.transitNames || {};
  const tasksFull = await window.api.loadTasksFull();
  S.tasks = (tasksFull && tasksFull.tasks && tasksFull.tasks.length) ? tasksFull.tasks : (data.tasks || []);
  S.questTree = await window.api.loadQuestTree();
  S.settings = await window.api.settingsAll();
  S.trailMax = S.settings.trailMax || 60;
  if (!S.settings.layerOn) S.settings.layerOn = Object.assign({}, DEFAULT_LAYERS);
  S.layersOn = Object.assign({}, DEFAULT_LAYERS, S.settings.layerOn);

  applySettings(S.settings);
  await loadIcons();

  buildMapSelect();
  await selectMap(S.settings.lastMap && S.maps[S.settings.lastMap] ? S.settings.lastMap : 'customs');

  buildFilters();
  fillTaskTraders();
  window.api.onScreenshots(payload => onScreenshots(payload));
  window.api.onMapsProgress(p => {
    if (!p || !p.total) return;
    const base = Math.max(0, (p.index || 0));
    const part = p.phase === 'progress' ? (p.percent || 0) / 100 : (p.phase === 'done' ? 1 : 0);
    setQualityBar(Math.round((base + part) / p.total * 100));
  });
  updateQualityState();
  startAutoUpdateCheck();
  window.addEventListener('error', e => {
    if (S.settings && S.settings.diagEnabled) {
      window.api.diagRecord('renderer', { message: e.message, stack: e.error && e.error.stack });
    }
  });
  window.addEventListener('unhandledrejection', e => {
    if (S.settings && S.settings.diagEnabled) {
      const r = e.reason || {};
      window.api.diagRecord('renderer-promise', { message: String(r.message || r), stack: r.stack });
    }
  });
  window.api.scannerSetEnabled(!!S.settings.scannerEnabled);
  updateScannerStateFromSettings();
  setTimeout(() => ttSync(false), 5000);
  setInterval(() => ttSync(false), 15 * 60 * 1000);

  if (S.settings.screenshotsDir) {
    el('folderPath').textContent = S.settings.screenshotsDir;
    el('empty').hidden = true;
    if (S.settings.watchOnStart) {
      const snap = await window.api.startWatch(S.settings.screenshotsDir);
      onScreenshots(snap);
    }
  }
}

function applySettings(s) {
  document.documentElement.style.setProperty('--accent', s.playerColor || '#ff2b2b');
  el('setColor').value = s.playerColor || '#ff2b2b';
  el('setWatchOnStart').checked = !!s.watchOnStart;
  if (el('setAutoUpdate')) el('setAutoUpdate').checked = s.autoUpdate !== false;
  if (el('setTtEnabled')) el('setTtEnabled').checked = !!s.ttEnabled;
  if (el('setScannerEnabled')) el('setScannerEnabled').checked = !!s.scannerEnabled;
  if (el('setScannerPriceMode')) el('setScannerPriceMode').value = s.scannerPriceMode === 'pve' ? 'pve' : 'pvp';
  if (el('setScannerBinding')) el('setScannerBinding').value = s.scannerBindingLabel || 'F7';
  if (el('setDiagEnabled')) el('setDiagEnabled').checked = !!s.diagEnabled;
  if (el('setTtToken')) el('setTtToken').value = s.ttToken || '';
  updateTtLevelUI();
  el('setTrailMax').value = s.trailMax || 60;
  if (el('setLooseAll')) el('setLooseAll').checked = !!s.enabledCats?.looseLoot;

  S.rot = (((+s.mapRotation || 0) % 4) + 4) % 4;
  updateRotUI();

  const q = s.mapQuality === 'lazy' || s.mapQuality === 'full' ? s.mapQuality : 'compact';
  document.querySelectorAll('input[name="mapQuality"]').forEach(r => { r.checked = r.value === q; });

  const panelHidden = !!s.panelHidden;
  document.body.classList.toggle('left-hidden', panelHidden);
  const panelBtn = el('btnPanel');
  if (panelBtn) {
    panelBtn.textContent = panelHidden ? '◨' : '◧';
    panelBtn.title = panelHidden ? 'Показать левую панель' : 'Скрыть левую панель';
  }

  const rightHidden = !!s.rightPanelHidden;
  document.body.classList.toggle('right-hidden', rightHidden);
  const rightBtn = el('btnRightPanel');
  if (rightBtn) {
    rightBtn.textContent = rightHidden ? '◧' : '◨';
    rightBtn.title = rightHidden ? 'Показать правую панель' : 'Скрыть правую панель';
  }

  const uiScale = clampScale(s.uiScale);
  if (el('setUiScale')) el('setUiScale').value = String(uiScale);
  if (window.api && window.api.setUiScale) window.api.setUiScale(uiScale);
}

function clampScale(v) {
  const n = Number(v) || 1;
  return Math.min(1.5, Math.max(0.85, n));
}

// ---------- качество карт ----------
function mapQuality() {
  const q = S.settings && S.settings.mapQuality;
  return q === 'lazy' || q === 'full' ? q : 'compact';
}

// ---------- автоуведомление об обновлениях ----------
const UPDATE_NOTIFY_FROM = 2;   // сообщаем, когда вышло два обновления и больше
let autoUpdateTimer = null;

function plural(n, one, few, many) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

function showUpdateBanner(info) {
  const banner = el('updateBanner');
  if (!banner) return;
  const text = el('updateBannerText');
  const download = el('updateBannerDownload');
  const open = el('updateBannerOpen');
  const hide = el('updateBannerHide');

  const setText = value => { if (text) text.textContent = value; };
  setText('Вышла актуальная версия ' + (info.latest || '—'));
  banner.hidden = false;

  if (open) open.onclick = () => { if (info.page) window.api.openExternal(info.page); };
  if (hide) hide.onclick = () => { banner.hidden = true; };

  if (download) {
    download.hidden = !info.downloadUrl;
    download.disabled = false;
    download.textContent = 'Скачать';
    download.onclick = async () => {
      if (!info.downloadUrl) return;
      download.disabled = true;
      download.textContent = 'Скачиваю…';
      setText('Скачиваю версию ' + info.latest);
      const off = window.api.onUpdateProgress(p => {
        const pct = p && p.percent != null ? p.percent : null;
        if (pct != null) {
          setText('Скачиваю версию ' + info.latest + ' — ' + pct + '%');
          download.textContent = pct + '%';
        }
      });
      try {
        const res = await window.api.downloadUpdate(info.downloadUrl);
        if (res && res.ok) {
          setText('Версия ' + info.latest + ' скачана');
          download.textContent = 'Установить';
          download.disabled = false;
          download.onclick = async () => {
            const r = await window.api.installUpdate(res.file);
            if (r && r.message) setText(r.message);
          };
          setText('Версия ' + info.latest + ' скачана. Нажмите «Установить» — программа обновится и перезапустится.');
        } else {
          setText('Не удалось скачать: ' + ((res && res.error) || 'ошибка'));
          download.textContent = 'Повторить';
          download.disabled = false;
        }
      } catch (e) {
        setText('Не удалось скачать: ' + e.message);
        download.textContent = 'Повторить';
        download.disabled = false;
      } finally {
        if (off) off();
      }
    };
  }
}

// Автоустановка: main скачивает установщик и запускает тихую установку.
if (window.api && window.api.onAutoUpdate) {
  window.api.onAutoUpdate(info => {
    const banner = el('updateBanner');
    const text = el('updateBannerText');
    if (!banner || !text) return;
    text.textContent = 'Устанавливается обновление ' + ((info && info.version) || '') + ' — программа перезапустится';
    banner.hidden = false;
    const dl = el('updateBannerDownload');
    if (dl) dl.hidden = true;
    const open = el('updateBannerOpen');
    if (open) open.hidden = true;
    const hide = el('updateBannerHide');
    if (hide) hide.hidden = true;
  });
}

function setTtState(text, cls) {
  const node = el('ttState');
  if (!node) return;
  node.textContent = text || '';
  node.className = 'quality-state' + (cls ? ' ' + cls : '');
}

function updateTtLevelUI() {
  const node = el('ttLevel');
  if (!node) return;
  const st = S.settings || {};
  if (!st.ttEnabled || st.ttLevel == null) { node.hidden = true; node.textContent = ''; return; }
  node.hidden = false;
  node.textContent = ' · ур. ' + st.ttLevel + (st.ttXp != null ? ' · ' + Number(st.ttXp).toLocaleString('ru-RU') + ' XP' : '');
}

async function ttSync(manual) {
  const st = S.settings || {};
  if (!st.ttEnabled) { if (manual) setTtState('Синхронизация выключена', ''); return; }
  if (!st.ttToken) { if (manual) setTtState('Укажите токен TarkovTracker', 'err'); return; }
  if (manual) setTtState('Синхронизация…', 'work');
  let r;
  try { r = await window.api.ttSync(st.ttToken); }
  catch (e) { setTtState('Ошибка: ' + e.message, 'err'); return; }
  if (!r || !r.ok) { setTtState('Ошибка: ' + ((r && r.error) || 'нет связи'), 'err'); return; }
  const tasks = {};
  for (const t of (r.tasks || [])) if (t.complete) tasks[t.id] = true;
  const objs = {};
  for (const o of (r.objectives || [])) if (o.complete) objs[o.id] = true;
  st.ttTasks = tasks;
  st.ttObjectives = objs;
  st.ttLevel = r.level;
  st.ttXp = r.xp;
  st.ttSyncedAt = Date.now();
  window.api.settingsSet({ ttTasks: tasks, ttObjectives: objs, ttLevel: r.level, ttXp: r.xp, ttSyncedAt: st.ttSyncedAt });
  updateTtLevelUI();
  renderCanvas();
  if (typeof renderTasksList === 'function') renderTasksList();
  setTtState('Синхронизировано: заданий ' + Object.keys(tasks).length
    + (Object.keys(objs).length ? ', подзаданий ' + Object.keys(objs).length : '')
    + (r.level != null ? ', уровень ' + r.level : ''), 'ok');
}

function updateScannerStateFromSettings() {
  if (!el('scannerState')) return;
  if (S.settings && S.settings.scannerEnabled) setScannerState('Сканер включён: F8 — вкл/выкл, кнопка — скан', 'ok');
  else setScannerState('Сканер выключен (F8)', '');
}

function setDiagState(text, cls) {
  const node = el('diagState');
  if (!node) return;
  node.textContent = text || '';
  node.className = 'quality-state' + (cls ? ' ' + cls : '');
}

function setScannerState(text, cls) {
  const node = el('scannerState');
  if (!node) return;
  node.textContent = text || '';
  node.className = 'quality-state' + (cls ? ' ' + cls : '');
}

async function scannerTest() {
  let st = null;
  try { st = await window.api.scannerStatus(); } catch {}
  const g = (st && st.game) || {};
  const gameInfo = g.running ? (g.foreground ? 'игра в фокусе' : 'игра запущена, но не в фокусе') : 'игра не запущена';
  if (st && !st.enabled) { try { await window.api.scannerSetEnabled(true); } catch {} }
  setScannerState('Сканирую… (' + gameInfo + ')', 'work');
  const r = await window.api.scannerScan();
  if (!r || !r.ok) { setScannerState('Ошибка: ' + ((r && r.error) || 'нет связи'), 'err'); return; }
  if (!r.matched) { setScannerState('Предмет не распознан. Наведите курсор на предмет в игре.', 'err'); return; }
  setScannerState('Распознано: ' + r.name + (r.price != null ? ' · ' + Number(r.price).toLocaleString('ru-RU') + ' ₽' : '') + '. F9 — сбросить сумму.', 'ok');
}

async function checkAutoUpdates() {
  try {
    const r = await window.api.checkUpdatesAuto();
    if (r && r.ok && r.count >= UPDATE_NOTIFY_FROM) showUpdateBanner(r);
  } catch { /* молча: нет сети — не повод мешать работе */ }
}

function startAutoUpdateCheck() {
  checkAutoUpdates();
  if (autoUpdateTimer) clearInterval(autoUpdateTimer);
  autoUpdateTimer = setInterval(checkAutoUpdates, 6 * 60 * 60 * 1000);
}

function pngName(svgFile) {
  if (!svgFile) return null;
  return String(svgFile).replace(/\.svg$/i, '.png');
}

function allRasterFiles() {
  return Object.values(S.maps || {})
    .map(m => (m && m.svgFile ? pngName(m.svgFile) : null))
    .filter(Boolean);
}

function setQualityBar(percent) {
  const bar = el('qualityBar');
  const fill = el('qualityBarFill');
  if (!bar || !fill) return;
  if (percent == null || percent <= 0) { bar.hidden = true; fill.style.width = '0%'; return; }
  bar.hidden = false;
  fill.style.width = Math.max(0, Math.min(100, percent)) + '%';
}

async function updateQualityState() {
  const state = el('qualityState');
  if (!state) return null;
  const files = allRasterFiles();
  const st = await window.api.mapsStatus(files);
  S.mapsDirectory = st.dir || '';
  S.mapsDownloaded = {};
  for (const f of (st.files || [])) S.mapsDownloaded[f.file] = f.downloaded;
  const done = (st.files || []).filter(f => f.downloaded).length;
  const q = mapQuality();
  const cur = S.maps[S.mapId] && pngName(S.maps[S.mapId].svgFile);
  const curDone = cur && S.mapsDownloaded[cur];

  state.classList.remove('ok', 'err', 'work');
  if (q === 'compact') {
    state.textContent = 'Карты из программы. В максимальном качестве скачано: ' + done + ' из ' + files.length + '.';
  } else if (q === 'lazy') {
    state.textContent = (curDone ? 'Текущая карта уже в максимальном качестве. ' : 'Текущая карта догрузится при открытии. ')
      + 'Скачано ' + done + ' из ' + files.length + '.';
  } else {
    state.textContent = done === files.length
      ? 'Все карты в максимальном качестве (' + files.length + ').'
      : 'Скачано ' + done + ' из ' + files.length + '.';
  }
  if (S.mapsDirectory) state.title = 'Папка карт: ' + S.mapsDirectory;
  return st;
}

async function downloadMaps(files) {
  const list = (files || []).filter(Boolean);
  if (!list.length) return { ok: true, results: [] };
  const state = el('qualityState');

  // всегда сначала проверяем, что уже лежит на диске, и качаем только недостающее
  const st = await window.api.mapsStatus(list);
  const present = new Set((st.files || []).filter(f => f.downloaded).map(f => f.file));
  const missing = list.filter(f => !present.has(f));
  const skipped = list.filter(f => present.has(f)).map(f => ({ file: f, ok: true, skipped: true }));

  if (!missing.length) {
    await updateQualityState();
    if (state) {
      state.className = 'quality-state ok';
      state.textContent = 'Все карты уже на месте (' + list.length + ' из ' + list.length + '), скачивать нечего.';
    }
    return { ok: true, results: skipped };
  }

  if (state) {
    state.className = 'quality-state work';
    state.textContent = 'Проверил: не хватает ' + missing.length + ' из ' + list.length + '. Скачиваю…';
  }
  setQualityBar(1);
  let res;
  try {
    res = await window.api.mapsDownload(missing);
  } catch (e) {
    if (state) { state.className = 'quality-state err'; state.textContent = 'Ошибка загрузки: ' + e.message; }
    setQualityBar(0);
    return { ok: false, results: skipped };
  }
  setQualityBar(0);
  const results = skipped.concat(res.results || []);
  await updateQualityState();
  const failed = results.filter(r => !r.ok);
  const downloadedNow = results.filter(r => r.ok && !r.skipped).length;
  if (state) {
    if (failed.length) {
      state.className = 'quality-state err';
      state.textContent = 'Не удалось скачать ' + failed.length + ' из ' + missing.length + ': '
        + failed.map(f => f.file).join(', ') + (failed[0].error ? ' (' + failed[0].error + ')' : '');
    } else {
      state.className = 'quality-state ok';
      state.textContent = 'Готово: скачано ' + downloadedNow
        + (skipped.length ? ', уже было ' + skipped.length : '') + '.';
    }
  }
  return { ok: !failed.length, results };
}

async function ensureMapQuality(id) {
  const map = S.maps[id];
  if (!map || !map.svgFile) return false;
  if (mapQuality() === 'compact') return false;
  const png = pngName(map.svgFile);
  const st = await window.api.mapsStatus([png]);
  if (st.files && st.files[0] && st.files[0].downloaded) return false;
  const res = await downloadMaps([png]);
  const ok = !!(res.results && res.results[0] && res.results[0].ok);
  if (ok) await selectMap(id, { noFetch: true });
  return ok;
}

// ---------- растровая карта 8K ----------
async function applyRaster(map, W, H) {
  const old = el('mapRaster');
  if (old) old.remove();
  updateRasterVisibility();
  // Растровая картинка из источника — растянутая плоская схема, на зуме мылит.
  // Базой всегда служит векторный SVG, поэтому PNG не подставляем.
  return;
}

// PNG содержит только основной этаж, поэтому на верхних этажах показываем схему
function updateRasterVisibility() {
  const img = el('mapRaster');
  const layer = el('mapLayer');
  if (!layer) return;
  // Векторный SVG всегда сверху: он резкий на любом зуме, а растровая
  // картинка лишь подложка. Иначе при увеличении видна пиксельная каша.
  const m = S.maps[S.mapId];
  const mainLayer = (m && m.svgLayer) || 'Ground_Level';
  const svg = layer.querySelector('svg');
  const mainGroup = svg && svg.querySelector('#' + CSS.escape(mainLayer));
  if (mainGroup) mainGroup.style.display = '';
  layer.style.visibility = 'visible';
  if (img) img.style.display = 'block';
}

// ---------- карта ----------
function buildMapSelect() {
  const sel = el('mapSelect');
  sel.innerHTML = '';
  for (const id of Object.keys(S.maps)) {
    const m = S.maps[id];
    if (!m.svgFile) continue;
    const o = document.createElement('option');
    o.value = id;
    o.textContent = m.name;
    sel.appendChild(o);
  }
  sel.onchange = () => selectMap(sel.value);
}

async function selectMap(id, opts) {
  const map = S.maps[id];
  if (!map || !map.svgFile) return;
  S.mapId = id;
  el('mapSelect').value = id;

  const svgText = await window.api.readSvg(map.svgFile);
  if (!svgText) { console.error('no svg', map.svgFile); return; }

  const layer = el('mapLayer');
  layer.innerHTML = svgText;

  const svg = layer.querySelector('svg');
  const vb = (svg.getAttribute('viewBox') || '').split(/\s+/).map(Number);
  const W = vb[2] || svg.clientWidth || 1000;
  const H = vb[3] || svg.clientHeight || 1000;
  map._w = W; map._h = H;

  svg.setAttribute('width', W);
  svg.setAttribute('height', H);
  Object.assign(svg.style, {
    position: 'absolute', left: '0', top: '0',
    width: W + 'px', height: H + 'px'
  });

  el('world').style.width = W + 'px';
  el('world').style.height = H + 'px';
  S.dpr = Math.min(2.5, window.devicePixelRatio || 1);
  resizeOverlay();

  PROJ = buildProjection(map);

  buildFloorZones(map);
  buildFloorPicker(map);
  buildFilters();
  window.api.settingsSet({ lastMap: id });
  fitView();
  refilterPoints();
  applyRaster(map, W, H);
  if (!(opts && opts.noFetch)) ensureMapQuality(id);
}

// этажи = группы внутри одного SVG, как на tarkov.dev
function buildFloorZones(map) {
  const out = {};
  const heights = {};
  const main = map.svgLayer || 'Ground_Level';
  for (const e of (map.layersExtents || [])) {
    if (!e.layer || e.layer === main) continue;
    if (e.height && e.height.length === 2) {
      (heights[e.layer] || (heights[e.layer] = [])).push([+e.height[0], +e.height[1]]);
    }
    const zones = (e.zones || []).map(z => ({
      minx: Math.min(z.a[0], z.b[0]), maxx: Math.max(z.a[0], z.b[0]),
      minz: Math.min(z.a[1], z.b[1]), maxz: Math.max(z.a[1], z.b[1])
    }));
    if (!zones.length) continue;
    (out[e.layer] || (out[e.layer] = [])).push({ height: e.height, zones });
  }
  S.floorZones = out;
  S.floorHeights = heights;
}

// на каком слое лежит точка: по высоте + горизонтальной зоне
function layerOf(x, y, z) {
  if (!S.floorZones) return null;
  for (const layer in S.floorZones) {
    for (const block of S.floorZones[layer]) {
      if (y < block.height[0] || y > block.height[1]) continue;
      for (const zn of block.zones) {
        if (x >= zn.minx && x <= zn.maxx && z >= zn.minz && z <= zn.maxz) return layer;
      }
    }
  }
  return null;
}

function layersAt(x, z) {
  const out = new Set();
  if (!S.floorZones) return out;
  for (const layer in S.floorZones) {
    for (const block of S.floorZones[layer]) {
      for (const zn of block.zones) {
        if (x >= zn.minx && x <= zn.maxx && z >= zn.minz && z <= zn.maxz) out.add(layer);
      }
    }
  }
  return out;
}

// Слой точки: только по зонам этажей. Высота лишь разводит перекрывающиеся
// зоны. Объекты вне зон верхних этажей всегда остаются на основной карте.
function layerForPoint(x, y, z) {
  if (!S.floorZones) return null;
  let best = null, bestD = Infinity;
  for (const layer in S.floorZones) {
    for (const block of S.floorZones[layer]) {
      const inZone = block.zones.some(zn => x >= zn.minx && x <= zn.maxx && z >= zn.minz && z <= zn.maxz);
      if (!inZone) continue;
      let d = 0;
      if (y != null && block.height && block.height.length === 2) {
        d = y < block.height[0] ? block.height[0] - y : y > block.height[1] ? y - block.height[1] : 0;
      }
      if (d < bestD) { bestD = d; best = layer; }
    }
  }
  return best;
}

function buildFloorPicker(map) {
  const list = el('floorList');
  list.innerHTML = '';

  const mainLayer = map.svgLayer || 'Ground_Level';
  const svg = el('mapLayer').querySelector('svg');
  const ids = [mainLayer];
  for (const l of (map.layers || [])) {
    if (l.svgLayer && l.svgLayer !== mainLayer && svg.querySelector('#' + CSS.escape(l.svgLayer))) ids.push(l.svgLayer);
  }

  // Все этажи объединены в один слой: планы и метки видны одновременно.
  S.floors = [{ id: mainLayer, name: 'Все этажи', ids }];
  S.floor = 0;

  const b = document.createElement('button');
  b.className = 'floor-btn active';
  b.textContent = 'Все этажи';
  b.title = 'Все этажи';
  b.onclick = () => setFloor(0);
  list.appendChild(b);

  el('floorWrap').hidden = true;
  setFloor(0);
}

function setFloor(i) {
  S.floor = i;
  const svg = el('mapLayer').querySelector('svg');
  if (!svg) return;

  const activeIds = (S.floors[i] && (S.floors[i].ids || [S.floors[i].id])) || [];
  document.querySelectorAll('#floorList .floor-btn').forEach((b, idx) => {
    b.classList.toggle('active', idx === i);
  });

  // на сайте показывается выбранный этаж, остальные скрыты
  const m = S.maps[S.mapId];
  const mainLayer = (m && m.svgLayer) || 'Ground_Level';
  const mainGroup = svg.querySelector('#' + CSS.escape(mainLayer));
  for (const l of ((m && m.layers) || [])) {
    if (!l.svgLayer) continue;
    const g = svg.querySelector('#' + CSS.escape(l.svgLayer));
    if (g) g.style.display = activeIds.includes(l.svgLayer) ? '' : 'none';
  }
  if (mainGroup) mainGroup.style.display = activeIds.includes(mainLayer) ? '' : 'none';
  updateRasterVisibility();
  // этаж должен перерисоваться сразу, не дожидаясь очереди кадров
  drawQueued = false;
  renderCanvas();
}

// ---------- легенда / фильтры ----------
function countLayer(id) {
  const m = S.maps[S.mapId];
  if (!m) return 0;
  switch (id) {
    case 'containers': return m.containers.length;
    case 'looseLoot': return m.looseLoot.length;
    case 'extracts': return m.extracts.filter(e => e.faction !== 'scav').length;
    case 'extractsScav': return m.extracts.filter(e => e.faction === 'scav').length;
    case 'transits': return m.transits.length;
    case 'spawnPlayers': return m.spawns.filter(s => s.cats.includes('player')).length;
    case 'spawnBots': return m.spawns.filter(s => s.cats.includes('bot') || s.cats.includes('botpmc')).length;
    case 'spawnBosses': return m.spawns.filter(s => s.cats.includes('boss')).length;
    case 'hazards': return m.hazards.length;
    case 'locks': return m.locks.length;
    case 'switches': return m.switches.length;
    case 'guns': return m.stationaryWeapons.length;
    case 'btr': return m.btrStops.length;
    case 'quests': return Object.keys((S.quests && S.quests[S.mapId]) || {}).length;
    case 'labels': return m.labels.length;
    default: return 0;
  }
}

function buildFilters() {
  const box = el('filters');
  box.innerHTML = '';

  const t = document.createElement('div');
  t.className = 'filter-group-title';
  t.textContent = 'Метки карты';
  box.appendChild(t);

  for (const def of LAYER_DEFS) {
    const count = countLayer(def.id);
    const label = document.createElement('label');
    label.className = 'filter-item';

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = !!S.layersOn[def.id];
    input.dataset.cat = def.id;
    input.onchange = () => {
      S.layersOn[def.id] = input.checked;
      renderCanvas();
      scheduleSaveLayers();
    };

    const check = document.createElement('span');
    check.className = 'check';

    const ico = document.createElement('span');
    ico.className = 'filter-icon';
    if (def.icon && S.icons[def.icon]) {
      const img = document.createElement('img');
      img.src = S.icons[def.icon].src;
      ico.appendChild(img);
    }

    const txt = document.createElement('span');
    txt.className = 'filter-label';
    txt.textContent = def.ru;

    const cnt = document.createElement('span');
    cnt.className = 'filter-count';
    cnt.textContent = count;

    label.appendChild(input);
    label.appendChild(check);
    label.appendChild(ico);
    label.appendChild(txt);
    label.appendChild(cnt);
    box.appendChild(label);
  }

  // все типы контейнеров на этой карте, склеенные по названию и иконке
  const map = S.maps[S.mapId];
  if (map) {
    const seen = {};
    for (const c of map.containers) seen[c.t] = (seen[c.t] || 0) + 1;

    const groups = {};
    for (const tid in seen) {
      const meta = S.containerIcons[tid];
      if (!meta) continue;
      const key = meta.icon + '|' + meta.ru;
      const g = groups[key] || (groups[key] = { ids: [], ru: meta.ru, icon: meta.icon, n: 0 });
      g.ids.push(tid);
      g.n += seen[tid];
    }

    const list = Object.values(groups).sort((a, b) => b.n - a.n);
    if (list.length) {
      const t2 = document.createElement('div');
      t2.className = 'filter-group-title';
      t2.textContent = 'Типы контейнеров';
      box.appendChild(t2);

      for (const g of list) {
        const on = S.layersOn['c_' + g.ids[0]] !== false;
        const label = document.createElement('label');
        label.className = 'filter-item';
        label.dataset.tids = g.ids.join(',');

        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = on;
        input.onchange = () => {
          for (const tid of g.ids) S.layersOn['c_' + tid] = input.checked;
          renderCanvas();
          scheduleSaveLayers();
        };

        const check = document.createElement('span');
        check.className = 'check';

        const ico = document.createElement('span');
        ico.className = 'filter-icon';
        const img = iconFor(g.icon + '.png');
        if (img) { const im = document.createElement('img'); im.src = img.src; ico.appendChild(im); }

        const txt = document.createElement('span');
        txt.className = 'filter-label';
        txt.textContent = g.ru;

        const cnt = document.createElement('span');
        cnt.className = 'filter-count';
        cnt.textContent = g.n;

        label.appendChild(input);
        label.appendChild(check);
        label.appendChild(ico);
        label.appendChild(txt);
        label.appendChild(cnt);
        box.appendChild(label);
      }
    }
  }

  box.parentElement.querySelectorAll('[data-bulk]').forEach(b => {
    b.onclick = () => bulkToggle(b.dataset.bulk);
  });
}

function bulkToggle(mode) {
  const on = mode === 'all';
  document.querySelectorAll('#filters label.filter-item').forEach(label => {
    const inp = label.querySelector('input[type=checkbox]');
    if (!inp) return;
    inp.checked = on;
    if (label.dataset.tids) {
      for (const tid of label.dataset.tids.split(',')) S.layersOn['c_' + tid] = on;
    } else if (inp.dataset.cat) {
      S.layersOn[inp.dataset.cat] = on;
    }
  });
  window.api.settingsSet({ layerOn: S.layersOn });
  draw();
}

// ---------- вьюпорт ----------
function viewportSize() {
  const v = el('viewport');
  return { w: v.clientWidth, h: v.clientHeight };
}

function fitView() {
  if (!PROJ) return;
  const { w, h } = viewportSize();
  const pad = 40;
  const swap = ((S.rot || 0) % 2) === 1;
  const mw = swap ? PROJ.H : PROJ.W;
  const mh = swap ? PROJ.W : PROJ.H;
  const s = Math.min((w - pad * 2) / mw, (h - pad * 2) / mh);
  S.view.scale = s;
  S.view.x = w / 2;
  S.view.y = h / 2;
  applyView();
}

function applyView() {
  const world = el('world');
  if (!world) return;
  const s = S.view.scale;
  if (PROJ) {
    const ang = (S.rot || 0) * 90;
    world.style.transform =
      `translate(${S.view.x}px, ${S.view.y}px) scale(${s}) rotate(${ang}deg) translate(${-PROJ.W / 2}px, ${-PROJ.H / 2}px)`;
  } else {
    world.style.transform = `translate(${S.view.x}px, ${S.view.y}px) scale(${s})`;
  }
  // метки живут в экранных координатах — перерисовываем их под новый масштаб
  renderCanvas();
}

function rotPoint(ux, uy) {
  const ang = (S.rot || 0) * Math.PI / 2;
  const c = Math.cos(ang), sn = Math.sin(ang);
  const dx = ux * PROJ.W - PROJ.W / 2;
  const dy = uy * PROJ.H - PROJ.H / 2;
  return [dx * c - dy * sn, dx * sn + dy * c];
}

function centerOn(uvx, uvy) {
  const { w, h } = viewportSize();
  const [rx, ry] = rotPoint(uvx, uvy);
  S.view.x = w / 2 - rx * S.view.scale;
  S.view.y = h / 2 - ry * S.view.scale;
  applyView();
}

function updateRotUI() {
  const deg = ((S.rot || 0) % 4) * 90;
  for (const id of ['zRot', 'zRotL']) {
    const b = el(id);
    if (!b) continue;
    b.textContent = id === 'zRot' ? '⟳' : '⟲';
    b.title = (id === 'zRot'
      ? 'Повернуть карту на 90° по часовой (R)'
      : 'Повернуть карту на 90° против часовой (Shift+R)') + (deg ? ' · сейчас ' + deg + '°' : '');
    b.setAttribute('aria-pressed', S.rot ? 'true' : 'false');
  }
}

function rotateBy(step) {
  if (!PROJ) return;
  const { w, h } = viewportSize();
  // точка мира под центром экрана до поворота
  const ang = (S.rot || 0) * Math.PI / 2;
  const c = Math.cos(ang), sn = Math.sin(ang);
  const sx = (w / 2 - S.view.x) / S.view.scale;
  const sy = (h / 2 - S.view.y) / S.view.scale;
  const dx = sx * c + sy * sn;
  const dy = -sx * sn + sy * c;
  const u = (dx + PROJ.W / 2) / PROJ.W;
  const v = (dy + PROJ.H / 2) / PROJ.H;
  S.rot = (((S.rot || 0) + (step || 1)) % 4 + 4) % 4;
  updateRotUI();
  window.api.settingsSet({ mapRotation: S.rot });
  centerOn(u, v);
}

function zoomBy(factor, cx, cy) {
  const { w, h } = viewportSize();
  if (cx == null) { cx = w / 2; cy = h / 2; }
  const old = S.view.scale;
  const next = Math.max(0.05, Math.min(16, old * factor));
  const k = next / old;
  S.view.x = cx - (cx - S.view.x) * k;
  S.view.y = cy - (cy - S.view.y) * k;
  S.view.scale = next;
  applyView();
}

// ---------- скриншоты ----------
function onScreenshots(snap) {
  if (!snap) return;
  const all = snap.points || [];

  for (const p of all) {
    if (p.mapId === undefined) p.mapId = detectMap(p.x, p.z);
  }
  S.allPoints = all;

  // карта выбирается вручную; точки НЕ отсеиваются по угаданной карте —
  // координаты у карт локальные, поэтому автоопределение давало ложные "чужие" карты
  S.points = all.filter(p => !S.hidden.has(p.name));
  S.lastPoint = S.points.length ? S.points[S.points.length - 1] : null;

  const pill = el('statusPill');
  pill.classList.remove('on', 'err');
  if (snap.error) { pill.classList.add('err'); el('statusText').textContent = snap.error; }
  else if (snap.active) { pill.classList.add('on'); el('statusText').textContent = 'Слежу за папкой'; }
  else el('statusText').textContent = 'Слежение выключено';

  updateHud();
  updateHistory();

  if (S.follow && S.lastPoint) centerOnPoint(S.lastPoint);
  draw();
}

function refilterPoints() {
  if (!S.allPoints) { draw(); return; }
  S.points = S.allPoints.filter(p => !S.hidden.has(p.name));
  S.lastPoint = S.points.length ? S.points[S.points.length - 1] : null;
  updateHud();
  updateHistory();
  draw();
}

function centerOnPoint(p) {
  const [u, v] = PROJ.toUV(p.x, p.z);
  centerOn(u, v);
}

function updateHud() {
  const p = S.lastPoint;
  el('hudX').textContent = p ? p.x.toFixed(1) : '—';
  el('hudZ').textContent = p ? p.z.toFixed(1) : '—';
  el('hudY').textContent = p && p.y != null ? p.y.toFixed(1) : '—';
  el('hudCount').textContent = S.points.length;
  el('hudTime').textContent = p ? fmtTime(p.mtime || p.time) : '—';
  el('trailCount').textContent = S.points.length;
  el('trailDist').textContent = Math.round(trailDistance(currentRaidPoints())) + ' м';
}

function currentRaidPoints() {
  if (!S.points.length) return [];
  const raid = S.points[S.points.length - 1].raid;
  return S.points.filter(p => p.raid === raid);
}

function trailDistance(points) {
  let d = 0;
  for (let i = 1; i < points.length; i++) {
    d += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
  }
  return d;
}

function updateHistory() {
  const box = el('history');
  box.innerHTML = '';
  const list = S.points.slice(-14).reverse();
  for (const p of list) {
    const row = document.createElement('button');
    row.className = 'hist-item' + (p === S.lastPoint ? ' active' : '');
    row.innerHTML = '<span class="h-time">' + fmtTime(p.mtime || p.time) + '</span>' +
      '<span class="h-coord">' + p.x.toFixed(0) + ', ' + p.z.toFixed(0) + '</span>';
    row.onclick = () => {
      highlighted = p;
      centerOnPoint(p);
      draw();
    };
    box.appendChild(row);
  }
}

let highlighted = null;
function fmtTime(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

// ---------- отрисовка ----------
let drawQueued = false;
function draw() {
  if (drawQueued) return;
  drawQueued = true;
  requestAnimationFrame(() => {
    drawQueued = false;
    renderCanvas();
  });
}

function drawIcon(ctx, name, x, y, px) {
  const img = iconFor(name);
  if (!img) {
    // пока иконка не загрузилась — маленькая точка
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1.5, px * 0.2), 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.drawImage(img, x - px / 2, y - px / 2, px, px);
}

function drawPolyline(ctx, points, color, alpha, scale) {
  if (!points || points.length < 2) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = Math.max(1, 1.6 / scale);
  ctx.setLineDash([5 / scale, 4 / scale]);
  ctx.beginPath();
  for (let i = 1; i < points.length; i++) {
    const [u0, v0] = PROJ.toUV(points[i - 1][0], points[i - 1][1]);
    const [u1, v1] = PROJ.toUV(points[i][0], points[i][1]);
    ctx.moveTo(u0 * PROJ.W, v0 * PROJ.H);
    ctx.lineTo(u1 * PROJ.W, v1 * PROJ.H);
  }
  ctx.stroke();
  ctx.restore();
}

function fillOutline(ctx, outline, color, alpha) {
  if (!outline || outline.length < 3) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  outline.forEach((p, i) => {
    const [u, v] = PROJ.toUV(p[0], p[1]);
    const x = u * PROJ.W, y = v * PROJ.H;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  });
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function overlayDpr() {
  // значки и подписи всегда рисуем в двойном разрешении, иначе на зуме мыло
  const dev = window.devicePixelRatio || 1;
  return Math.min(2.5, Math.max(2, dev));
}

function resizeOverlay() {
  const cv = el('overlay');
  const vp = el('viewport');
  if (!cv || !vp) return;
  const dpr = overlayDpr();
  S.dpr = dpr;
  const w = Math.max(1, vp.clientWidth), h = Math.max(1, vp.clientHeight);
  cv.width = Math.round(w * dpr);
  cv.height = Math.round(h * dpr);
}

// камера: игровые координаты -> пиксели экрана
function camera() {
  const s = S.view.scale, ox = S.view.x, oy = S.view.y, W = PROJ.W, H = PROJ.H;
  const ang = (S.rot || 0) * Math.PI / 2;
  const c = Math.cos(ang), sn = Math.sin(ang);
  return (x, z) => {
    const [u, v] = PROJ.toUV(x, z);
    const dx = u * W - W / 2, dy = v * H - H / 2;
    return [ox + s * (dx * c - dy * sn), oy + s * (dx * sn + dy * c)];
  };
}

function escOutline(ctx, outline, color, alpha, cam) {
  if (!outline || outline.length < 3) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  outline.forEach((p, i) => {
    const [x, y] = cam(p[0], p[1]);
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  });
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function escLine(ctx, pts, color, alpha, dash) {
  if (!pts || pts.length < 2) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = 1.5;
  if (dash) ctx.setLineDash(dash);
  ctx.beginPath();
  for (let i = 1; i < pts.length; i++) {
    ctx.moveTo(pts[i - 1][0], pts[i - 1][1]);
    ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.stroke();
  ctx.restore();
}

function renderCanvas() {
  const cv = el('overlay');
  const vp = el('viewport');
  if (!cv || !vp || !PROJ) return;

  const dpr = overlayDpr();
  const vw = Math.max(1, vp.clientWidth), vh = Math.max(1, vp.clientHeight);
  if (cv.width !== Math.round(vw * dpr) || cv.height !== Math.round(vh * dpr)) {
    resizeOverlay();
  }

  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, vw, vh);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';


  const map = S.maps[S.mapId];
  if (!map) return;

  const cam = camera();
  const accent = S.settings.playerColor || '#ff2b2b';
  const L = S.layersOn;

  // все этажи объединены в один слой — показываем все метки
  const activeIds = null;
  const baseLayer = map.svgLayer || 'Ground_Level';
  // Слой точки: только явно верхние/подземные точки, иначе основной этаж.
  // Высота в данных — рельеф/пол, поэтому берём её с запасом: на верхний этаж
  // относим только точки, реально поднятые над его полом, а подземные — только
  // заметно ниже нуля. Иначе наземные метки ошибочно уезжают на этаж.
  const pointLayer = (x, y, z) => {
    if (!S.floorZones || y == null) return null;
    for (const layer in S.floorZones) {
      const under = /underground|bunker|tunnel|cellar|garage|technical|basement/i.test(layer);
      for (const b of S.floorZones[layer]) {
        if (!b.zones.some(q => x >= q.minx && x <= q.maxx && z >= q.minz && z <= q.maxz)) continue;
        if (!b.height || b.height.length !== 2) continue;
        const h0 = b.height[0], h1 = b.height[1];
        if (under) {
          if (y <= Math.min(h1, -2.5)) return layer;
        } else if (y >= h0 + 0.4 && y <= h1) {
          return layer;
        }
      }
    }
    return null;
  };
  // на основном этаже — только точки без верхнего слоя; на верхнем — только его точки
  const onFloor = (x, z, y) => {
    return true;
  };

  // Размер значка постоянный на экране, как на tarkov.dev: карта
  // приближается, а иконки не растягиваются и не мылятся.
  const iconPx = 24;
  const smallPx = 18;

  S.hits = [];
  const hit = (x, y, label, icon, meta) => {
    if (x < -50 || y < -50 || x > vw + 50 || y > vh + 50) return;
    S.hits.push(Object.assign({ x, y, r: iconPx * 0.6, label, icon }, meta || {}));
  };
  const visible = (x, y) => x > -60 && y > -60 && x < vw + 60 && y < vh + 60;

  // контейнеры
  if (L.containers) {
    for (const c of map.containers) {
      const meta = S.containerIcons[c.t] || { icon: 'container_crate', ru: 'Контейнер' };
      if (!meta) continue;
      if (S.layersOn['c_' + c.t] === false) continue;
      if (S.itemFocus && S.itemFocus.kind === 'container' && S.itemFocus.exact && c.t !== S.itemFocus.id) continue;
      if (!onFloor(c.x, c.z, c.y)) continue;
      const [x, y] = cam(c.x, c.z);
      if (!visible(x, y)) continue;
      // Иначе 1000+ иконок на карте сливаются в нечитаемую кашу.
      if (S.view.scale < 1.8) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, 2.6, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 176, 59, .9)';
        ctx.fill();
        ctx.restore();
        hit(x, y, meta.ru, meta.icon + '.png');
        continue;
      }
      drawIcon(ctx, meta.icon + '.png', x, y, iconPx);
      hit(x, y, meta.ru, meta.icon + '.png');
    }
  }

  // свободный лут (в режиме поиска предмета рисуем только сам предмет)
  if (L.looseLoot && !(S.itemFocus && S.itemFocus.kind === 'loose')) {
    for (const c of map.looseLoot) {
      if (S.itemFocus && S.itemFocus.kind === 'loose' && !(c.items || []).includes(S.itemFocus.id)) continue;
      if (!S.itemFocus && S.view.scale < 1.5) continue;
      if (!onFloor(c.x, c.z, c.y)) continue;
      const [x, y] = cam(c.x, c.z);
      if (!visible(x, y)) continue;
      drawIcon(ctx, 'loose_loot.png', x, y, smallPx * 0.85);
      hit(x, y, 'Лут на земле', 'loose_loot.png');
    }
  }

  // опасные зоны
  if (L.hazards) {
    for (const h of map.hazards) {
      if (!onFloor(h.x, h.z, h.y)) continue;
      const col = h.type === 'sniper' ? '#ff7a2f' : '#e63927';
      escOutline(ctx, h.outline, col, 0.16, cam);
      if (h.outline) {
        const ring = h.outline.concat([h.outline[0]]).map(p => cam(p[0], p[1]));
        escLine(ctx, ring, col, 0.5, [5, 4]);
      }
      const [x, y] = cam(h.x, h.z);
      if (!visible(x, y)) continue;
      drawIcon(ctx, 'hazard.png', x, y, smallPx);
      hit(x, y, h.type === 'sniper' ? 'Снайперская зона' : 'Минное поле', 'hazard.png');
    }
  }

  // транзиты
  if (L.transits) {
    for (const t of map.transits) {
      if (!onFloor(t.x, t.z, t.y)) continue;
      escOutline(ctx, t.outline, '#7a5cff', 0.18, cam);
      const [x, y] = cam(t.x, t.z);
      if (!visible(x, y)) continue;
      drawIcon(ctx, 'extract_transit.png', x, y, iconPx);
      const trName = (S.transitNames && S.transitNames[t.map]) || 'другая карта';
      hit(x, y, 'Переход → ' + trName, 'extract_transit.png', { transitTo: t.map });
    }
  }

  // выходы: ЧВК и дикие включаются независимо
  if (L.extracts || L.extractsScav) {
    for (const e of map.extracts) {
      const isScav = e.faction === 'scav';
      if (isScav ? !L.extractsScav : !L.extracts) continue;
      if (!onFloor(e.x, e.z, e.y)) continue;
      escOutline(ctx, e.outline, e.faction === 'pmc' ? '#4aa8ff' : e.faction === 'scav' ? '#d9a94a' : '#7ad07a', 0.14, cam);
      const [x, y] = cam(e.x, e.z);
      if (!visible(x, y)) continue;
      const file = e.faction === 'pmc' ? 'extract_pmc.png' : e.faction === 'scav' ? 'extract_scav.png' : 'extract_shared.png';
      drawIcon(ctx, file, x, y, iconPx);
      const exTitle = (window.exitName ? window.exitName(e.name, e.faction) : e.name);
      const facRu = e.faction === 'scav' ? 'дикий' : e.faction === 'pmc' ? 'ЧВК' : 'общий';
      hit(x, y, 'Выход · ' + exTitle + ' (' + facRu + ')', file);
    }
  }

  // спавны
  const spawnSel = [];
  if (L.spawnPlayers) spawnSel.push('player');
  if (L.spawnBots) spawnSel.push('bot', 'botpmc');
  if (L.spawnBosses) spawnSel.push('boss');
  if (spawnSel.length) {
    for (const s of map.spawns) {
      const cats = s.cats || [];
      const isPlayer = cats.includes('player');
      const isBot = cats.includes('bot') || cats.includes('botpmc') || cats.includes('sniper');
      const isBoss = cats.includes('boss');
      const dots = [];

      if (L.spawnPlayers && isPlayer) {
        dots.push({ file: 'spawn_pmc.png', label: 'Спавн игрока' });
      }
      if (L.spawnBots && isBot) {
        let file = 'spawn_scav.png';
        let label = 'Спавн дикого';
        if (cats.includes('sniper')) { file = 'spawn_sniper_scav.png'; label = 'Спавн снайпера-дикого'; }
        else if (cats.includes('botpmc')) { file = 'spawn_rogue.png'; label = 'Спавн рейдера'; }
        dots.push({ file, label });
      }
      if (!dots.length) continue;
      if (!onFloor(s.x, s.z, s.y)) continue;

      const [x, y] = cam(s.x, s.z);
      if (!visible(x, y)) continue;

      // если типы совпали в одной точке — разводим их, чтобы не перекрывались
      const n = dots.length;
      for (let i = 0; i < n; i++) {
        const off = n === 1 ? 0 : (i - (n - 1) / 2) * (smallPx * 0.9);
        drawIcon(ctx, dots[i].file, x + off, y, smallPx);
        hit(x + off, y, dots[i].label, dots[i].file);
      }
    }
  }

  // спавны боссов с именами
  // одно место = одна метка с конкретным боссом (bossCells)
  const bossCells = map.bossCells || [];
  if (L.spawnBosses && bossCells.length) {
    ctx.save();
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (const c of bossCells) {
      if (!onFloor(c.x, c.z, c.y)) continue;
      const [x, y] = cam(c.x, c.z);
      if (!visible(x, y)) continue;
      drawIcon(ctx, 'spawn_boss.png', x, y, iconPx);
      // на карте только имя босса, которого ждать в этом месте
      const lx = x + iconPx * 0.62, ly = y - iconPx * 0.55;
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(5,8,10,.92)';
      ctx.strokeText(c.name, lx, ly);
      ctx.fillStyle = '#ffb4a8';
      ctx.fillText(c.name, lx, ly);
      // шанс и прочие возможные боссы — только в подсказке
      let tip = 'Босс: ' + c.name;
      if (c.zone) tip += ' · ' + c.zone;
      if (c.chance != null) tip += ' · шанс ' + c.chance + '%';
      if (c.also && c.also.length) tip += ' · также: ' + c.also.join(', ');
      hit(x, y, tip, 'spawn_boss.png');
    }
    ctx.restore();
  }

  // Если точных мест с именами нет — показываем точки спавна боссов из данных,
  // иначе слой «Спавны боссов» был пустым на всех картах.
  if (L.spawnBosses && !bossCells.length && (map.bosses || []).length) {
    const seen = new Set();
    for (const b of map.bosses) {
      const chance = Math.round((b.chance || 0) * 100);
      for (const pt of (b.points || [])) {
        if (!onFloor(pt[0], pt[1], 0)) continue;
        const k = Math.round(pt[0]) + '|' + Math.round(pt[1]);
        if (seen.has(k)) continue;
        seen.add(k);
        const [x, y] = cam(pt[0], pt[1]);
        if (!visible(x, y)) continue;
        drawIcon(ctx, 'spawn_boss.png', x, y, smallPx);
        hit(x, y, 'Спавн босса' + (chance ? ' · шанс ' + chance + '%' : ''), 'spawn_boss.png');
      }
    }
  }

  // замки
  if (L.locks) {
    for (const l of map.locks) {
      if (!onFloor(l.x, l.z, l.y)) continue;
      const [x, y] = cam(l.x, l.z);
      if (!visible(x, y)) continue;
      drawIcon(ctx, l.key ? 'key.png' : 'lock.png', x, y, smallPx);
      hit(x, y, l.key ? ('Замок · нужен ключ: ' + (l.keyName || 'неизвестный ключ')) : 'Заперто', l.key ? 'key.png' : 'lock.png', { lockKey: l.key || null });
    }
  }

  // переключатели
  if (L.switches) {
    for (const s of map.switches) {
      if (!onFloor(s.x, s.z, s.y)) continue;
      const [x, y] = cam(s.x, s.z);
      if (!visible(x, y)) continue;
      drawIcon(ctx, 'switch.png', x, y, smallPx);
      const swPlace = s.place ? (window.labelRu ? window.labelRu(s.place) : s.place) : (map.id === 'labyrinth' ? 'Лабиринт' : '');
      hit(x, y, switchTitle(s) + (swPlace ? ' · ' + swPlace : ''), 'switch.png', { switchId: s.id });
    }
  }

  // стационарное оружие
  if (L.guns) {
    for (const g of map.stationaryWeapons) {
      if (!onFloor(g.x, g.z, g.y)) continue;
      const [x, y] = cam(g.x, g.z);
      if (!visible(x, y)) continue;
      drawIcon(ctx, 'stationarygun.png', x, y, smallPx);
      hit(x, y, GUN_RU[g.id] || 'Стационарное оружие', 'stationarygun.png');
    }
  }

  // остановки БТР
  if (L.btr) {
    for (const b of map.btrStops) {
      if (!onFloor(b.x, b.z, b.y)) continue;
      const [x, y] = cam(b.x, b.z);
      if (!visible(x, y)) continue;
      drawIcon(ctx, 'btr_stop.png', x, y, smallPx);
      hit(x, y, 'Остановка БТР', 'btr_stop.png');
    }
  }

  // задания
  if (L.quests) {
    const q = (S.quests && S.quests[S.mapId]) || {};
    for (const oid in q) {
      const obj = q[oid];
      if (typeof isTaskDone === 'function' && isTaskDone(obj.id)) continue;
      for (const pt of obj.points) {
        if (!onFloor(pt.x, pt.z, pt.y)) continue;
        if (pt.outline && pt.outline.length > 2) {
          escOutline(ctx, pt.outline, '#f2c94c', 0.12, cam);
          const ring = pt.outline.concat([pt.outline[0]]).map(p => cam(p[0], p[1]));
          escLine(ctx, ring, '#f2c94c', 0.45, [4, 4]);
        }
        const [x, y] = cam(pt.x, pt.z);
        if (!visible(x, y)) continue;
        drawIcon(ctx, 'quest_objective.png', x, y, iconPx * 0.95);
        hit(x, y, 'Задание: ' + (obj.name || 'Задание') + (obj.trader ? ' · ' + obj.trader : '') + (obj.level ? ' · LL' + obj.level : ''), 'quest_objective.png', { taskId: obj.id, questName: obj.name, trader: obj.trader, level: obj.level });
      }
    }
  }

  // Точки предмета: яркие метки поверх слоёв, без фильтра по этажу
  if (S.itemFocus) {
    const fpts = S.itemFocus.kind === 'loose'
      ? map.looseLoot.filter((c) => (c.items || []).includes(S.itemFocus.id))
      : map.containers.filter((c) => c.t === S.itemFocus.id);
    for (const pt of fpts) {
      if (!onFloor(pt.x, pt.z, pt.y)) continue;
      const [px, py] = cam(pt.x, pt.z);
      if (!visible(px, py)) continue;
      const icon = itemIconFor(S.itemFocus.id);
      ctx.save();
      ctx.beginPath();
      ctx.arc(px, py, 13, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 59, 48, .18)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#ff3b30';
      ctx.stroke();
      if (icon) {
        ctx.beginPath();
        ctx.arc(px, py, 11, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(10, 12, 16, .78)';
        ctx.fill();
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(icon, px - 10, py - 10, 20, 20);
      } else {
        ctx.beginPath();
        ctx.arc(px, py, 3.2, 0, Math.PI * 2);
        ctx.fillStyle = '#ffe6e3';
        ctx.fill();
      }
      ctx.restore();
      hit(px, py, (S.itemFocus.name || 'Предмет') + ' · высота ' + pt.y, 'loose_loot.png');
    }
  }

  // названия мест — постоянный размер, без мыла
  if (L.labels) {
    const fs2 = Math.min(15, Math.max(11, 12.5 * Math.pow(S.view.scale, 0.08)));
    ctx.save();
    ctx.font = '600 ' + fs2.toFixed(1) + 'px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const lb of map.labels) {
      if (!onFloor(lb.x, lb.z, null)) continue;
      const [x, y] = cam(lb.x, lb.z);
      if (!visible(x, y)) continue;
      const title = (window.labelRu ? window.labelRu(lb.text) : lb.text);
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(5,8,10,.9)';
      ctx.strokeText(title, x, y);
      ctx.fillStyle = 'rgba(228,240,250,.94)';
      ctx.fillText(title, x, y);
      // подпись участвует в подсказках и попадает под фильтр
      S.hits.push({ x, y, r: Math.max(14, title.length * fs2 * 0.28), label: 'Место: ' + title, icon: null });
    }
    ctx.restore();
  }

  // тропа и точки
  if (S.points.length) {
    const pts = S.points.slice(-S.trailMax);
    const coords = pts.map(p => cam(p.x, p.z));

    if (coords.length > 1) {
      const segs = [];
      for (let i = 1; i < coords.length; i++) {
        if (pts[i].raid === pts[i - 1].raid) segs.push([coords[i - 1], coords[i]]);
      }
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 1.8;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      for (const [a, b] of segs) { ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
      ctx.stroke();
      ctx.restore();
    }

    for (let i = 0; i < coords.length; i++) {
      const isLast = i === coords.length - 1;
      const age = (coords.length - 1 - i) / Math.max(1, coords.length);
      const alpha = isLast ? 1 : Math.max(0.12, 0.62 * (1 - age));
      const r = isLast ? 6 : 3.5;
      const [x, y] = coords[i];
      ctx.globalAlpha = alpha;
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    const last = coords[coords.length - 1];
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(last[0], last[1], 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(last[0], last[1], 2.4, 0, Math.PI * 2);
    ctx.fill();

    if (S.lastPoint) drawHeading(ctx, last[0], last[1], S.lastPoint.yaw, accent);

    if (highlighted) {
      const [hx, hy] = cam(highlighted.x, highlighted.z);
      ctx.strokeStyle = '#fff';
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(hx, hy, 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }
}

function drawHeading(ctx, x, y, yawWorld, color) {
  if (yawWorld == null) return;
  // кватернион даёт вектор взгляда в осях игры; на карте он смотрит
  // в противоположную сторону, поэтому разворачиваем на 180°
  const fx = -Math.sin(yawWorld), fz = -Math.cos(yawWorld);
  const p = S.lastPoint;
  const eps = 0.05;
  const [u0, v0] = PROJ.toUV(p.x, p.z);
  const [u1, v1] = PROJ.toUV(p.x + fx * eps, p.z + fz * eps);
  const s = S.view.scale, W = PROJ.W, H = PROJ.H;
  let dx = (u1 - u0) * W * s, dy = (v1 - v0) * H * s;
  const len = Math.hypot(dx, dy) || 1;
  dx /= len; dy /= len;

  const Lp = 22;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2.2;
  ctx.globalAlpha = 0.95;

  const ex = x + dx * Lp, ey = y + dy * Lp;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(ex, ey);
  ctx.stroke();

  const ang = Math.atan2(dy, dx);
  const hs = 7;
  ctx.beginPath();
  ctx.moveTo(ex, ey);
  ctx.lineTo(ex - hs * Math.cos(ang - 0.45), ey - hs * Math.sin(ang - 0.45));
  ctx.lineTo(ex - hs * Math.cos(ang + 0.45), ey - hs * Math.sin(ang + 0.45));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

const GUN_RU = {
  '5cdeb229d7f00c000e7ce174': 'НСВ «Утёс» — крупнокалиберный пулемёт',
  '5d52cc5ba4b9367408500062': 'АГС-30 — автоматический гранатомёт'
};

// человеческое описание переключателя: что он делает (место добавляется в рендере)
function switchTitle(sw) {
  const raw = String(sw.name || '');
  const n = raw.toLowerCase();
  const close = String(sw.type || '').toLowerCase() === 'close';

  const rules = [
    [/exfil_console_trigger|exfil_console/, 'Пульт запуска эвакуации'],
    [/exfil_power/, 'Питание эвакуации'],
    [/start_exfiltration/, 'Запуск эвакуации: открывает выход'],
    [/exfil_reserve_electric|exfil_.*switcher/, 'Рубильник выхода: подаёт питание'],
    [/alarm_kiba/, 'Пульт сигнализации Kiba'],
    [/alarm_console/, 'Пульт сигнализации'],
    [/disable_alarm/, 'Отключение сигнализации'],
    [/call_button/, 'Кнопка вызова лифта'],
    [/floor_button/, 'Кнопка этажа'],
    [/gatesbutton|gates_button/, 'Кнопка ворот'],
    [/d2_lever/, 'Рычаг Д-2: открывает бункер'],
    [/buffer_trigger.*outer/, 'Внешний рубильник шлюза'],
    [/buffer_trigger.*inner/, 'Внутренний рубильник шлюза'],
    [/water_plane|pump_button/, 'Насос: откачивает воду'],
    [/gaz_cutter/, 'Газовый резак'],
    [/disable_traps|toggle_trap/, 'Отключение ловушек'],
    [/set_valve|valve/, 'Вентиль'],
    [/reserve_electric|electric_switcher|switcher|lever/, close ? 'Рубильник питания: отключает' : 'Рубильник питания: подаёт питание'],
    [/interactive_button/, 'Кнопка механизма'],
    [/power/, 'Рубильник питания'],
    [/urinal/, 'Скрытый рычаг в туалете']
  ];
  for (const [re, label] of rules) if (re.test(n)) return label;

  const clean = raw.replace(/^switch_?/i, '').replace(/_/g, ' ').trim();
  return 'Переключатель' + (clean ? ': ' + clean : '');
}

// ---------- подпись по клику на значок ----------
function pickHit(mx, my) {
  if (!S.hits || !S.hits.length) return null;
  let best = null, bestD = Infinity;
  for (const h of S.hits) {
    const d = Math.hypot(h.x - mx, h.y - my);
    if (d <= h.r + 4 && d < bestD) { bestD = d; best = h; }
  }
  return best;
}

function showTip(item, mx, my, rect) {
  const tip = el('mapTip');
  if (!tip) return;
  tip.innerHTML = '';
  if (item.icon) {
    const img = S.icons[item.icon];
    if (img) {
      const im = document.createElement('img');
      im.src = img.src;
      tip.appendChild(im);
    }
  }
  const span = document.createElement('span');
  span.textContent = item.label;
  tip.appendChild(span);

  const vw = rect.width, vh = rect.height;
  tip.hidden = false;
  const tw = tip.offsetWidth, th = tip.offsetHeight;
  const x = Math.min(Math.max(mx, tw / 2 + 8), vw - tw / 2 - 8);
  const y = Math.max(my, th + 14);
  tip.style.left = x + 'px';
  tip.style.top = y + 'px';
}

function hideTip() {
  const tip = el('mapTip');
  if (tip) tip.hidden = true;
}

// ---------- события ----------
// ---------- версия и обновления ----------
async function setupAbout() {
  try {
    const info = await window.api.appVersion();
    const v = (info && (info.displayVersion || info.version)) || '1.0.0';
    const inTop = el('appVersion');
    if (inTop) inTop.textContent = 'v' + v;
    const inAbout = el('aboutVersion');
    if (inAbout) inAbout.textContent = v;
  } catch {}

  const btn = el('btnCheckUpdate');
  const state = el('updateState');
  if (!btn || !state) return;

  const setState = (text, cls) => {
    state.textContent = text;
    state.className = 'update-state' + (cls ? ' ' + cls : '');
  };

  btn.onclick = async () => {
    btn.disabled = true;
    setState('Проверяю GitHub...', 'work');
    const r = await window.api.checkUpdate();
    btn.disabled = false;

    if (!r || !r.ok) {
      setState('Не удалось проверить: ' + ((r && r.error) || 'нет связи'), 'err');
      return;
    }
    if (!r.newer) {
      setState('Установлена последняя версия (' + r.current + ')', 'ok');
      return;
    }

    setState('Доступна версия ' + r.latest + ' — скачиваю...', 'work');
    btn.disabled = true;

    const off = window.api.onUpdateProgress(p => {
      setState('Скачивание ' + p.percent + '%', 'work');
    });

    const dl = await window.api.downloadUpdate(r.url);
    if (off) off();
    btn.disabled = false;

    if (!dl || !dl.ok) {
      setState('Ошибка скачивания: ' + ((dl && dl.error) || 'неизвестно'), 'err');
      return;
    }
    setState('Загружено. Запускаю установщик...', 'ok');
    await window.api.installUpdate(dl.file);
  };
}

// ---------- задания ----------
const TRADER_ORDER = ['Прапор','Терапевт','Скучник','Лыжник','Миротворец','Механик','Барахольщик','Барахольщик-2','Егерь','Смотритель','Реф','Водитель БТР','Таран','Радиостанция','Мистер Керман','Воевода','Выживший'];
let tasksRendered = false;

function completedTasks() {
  return (S.settings && S.settings.completedTasks) || {};
}

function isTaskDone(id) {
  if (!id) return false;
  if (completedTasks()[id]) return true;
  return !!(S.settings && S.settings.ttTasks && S.settings.ttTasks[id]);
}

function saveCompleted(patch) {
  S.settings.completedTasks = Object.assign({}, completedTasks(), patch);
  window.api.settingsSet({ completedTasks: S.settings.completedTasks });
}

function taskTitle(t) {
  return (t && (t.nameRu || t.name)) || 'Без названия';
}

// ключ задания: id из каталога, а для узлов дерева без id — по slug
function questKey(t) {
  if (!t) return '';
  return t.id || ('q:' + (t.slug || t.code || ''));
}

function questItems() {
  return (S.settings && S.settings.questItems) || {};
}

function questItemChecked(key, index) {
  const rec = questItems()[key];
  return !!(rec && rec[index]);
}

function setQuestItem(key, index, value) {
  const all = Object.assign({}, questItems());
  const rec = Object.assign({}, all[key] || {});
  if (value) rec[index] = true; else delete rec[index];
  all[key] = rec;
  S.settings.questItems = all;
  window.api.settingsSet({ questItems: all });
}

function openTaskById(taskId, hitInfo) {
  const list = S.tasks || [];
  const t = list.find(x => x && (x.taskId === taskId || x.id === taskId));
  if (t) return openTaskDetails(t);
  const info = hitInfo || {};
  return openTaskDetails({
    name: info.questName || 'Задание',
    trader: info.trader || '',
    objectives: [],
    description: ''
  });
}

function openTaskDetails(t) {
  const modal = el('taskDetailsModal');
  if (!modal) return;
  el('tdName').textContent = taskTitle(t);
  const parts = [];
  if (t.trader) parts.push(t.trader);
  if (t.level != null) parts.push('LL' + Math.min(4, Math.max(1, Math.floor((t.level || 0) / 5) + 1)));
  if (t.code) parts.push(t.code);
  el('tdMeta').textContent = parts.join(' · ');

  el('tdDesc').textContent = t.description
    || 'Описание не найдено. Откройте вики по кнопке ниже.';

  const obj = el('tdObjectives');
  obj.innerHTML = '';
  const key = questKey(t);
  const goals = (t.objectives || []).filter(x => x && !/Показать еще|Свернуть/i.test(x));
  if (!goals.length) {
    const li = document.createElement('li');
    li.className = 'td-empty';
    li.textContent = 'Цели не найдены — смотрите вики.';
    obj.appendChild(li);
  } else {
    goals.forEach((g, idx) => {
      const li = document.createElement('li');
      // предметные цели можно отмечать галочкой «есть»
      const isItem = /Найти в рейде предмет|Передать предмет|Найти предмет|Найти в рейде:|Спрятать предмет/i.test(g);
      if (isItem) {
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.className = 'td-item-cb';
        cb.checked = questItemChecked(key, idx);
        cb.onchange = () => setQuestItem(key, idx, cb.checked);
        li.appendChild(cb);
      }
      li.appendChild(document.createTextNode(g));
      obj.appendChild(li);
    });
  }

  const rw = el('tdRewards');
  rw.innerHTML = '';
  if (!(t.rewards || []).length) {
    const li = document.createElement('li');
    li.className = 'td-empty';
    li.textContent = 'Награда не найдена.';
    rw.appendChild(li);
  } else {
    for (const r of t.rewards) {
      const li = document.createElement('li');
      li.textContent = r;
      rw.appendChild(li);
    }
  }

  // прохождение с источника
  const guideBlock = el('tdGuideBlock');
  const guideBox = el('tdGuide');
  if (guideBox) guideBox.innerHTML = '';
  const guide = (t.guide || []).filter(Boolean);
  if (guideBlock) guideBlock.hidden = !guide.length;
  if (guideBox) {
    for (const text of guide) {
      const p = document.createElement('p');
      p.textContent = text;
      guideBox.appendChild(p);
    }
  }

  // скриншоты мест
  const shotsBlock = el('tdShotsBlock');
  const shots = el('tdShots');
  if (shots) shots.innerHTML = '';
  const images = (t.images || []).slice(0, 6);
  if (shotsBlock) shotsBlock.hidden = !images.length;
  if (shots) {
    for (const url of images) {
      const img = document.createElement('img');
      img.className = 'td-shot';
      img.alt = '';
      img.loading = 'lazy';
      img.onclick = () => {
        const viewer = el('shotViewer');
        const vimg = el('shotViewerImg');
        if (!viewer || !vimg || !img.src) return;
        vimg.src = img.src;
        viewer.hidden = false;
      };
      shots.appendChild(img);
      window.api.questImage(url).then(data => {
        if (data) img.src = data;
        else img.remove();
      }).catch(() => img.remove());
    }
  }

  const done = el('tdDone');
  done.checked = !!completedTasks()[questKey(t)];
  done.onchange = () => {
    saveCompleted({ [questKey(t)]: done.checked });
    renderTasksList();
    renderCanvas();
  };

  const wiki = el('tdWiki');
  wiki.hidden = !t.wiki;
  wiki.onclick = () => { if (t.wiki) window.api.openExternal(t.wiki); };

  modal.hidden = false;
}

function renderTasksList() {
  const box = el('tasksList');
  const sum = el('tasksSummary');
  if (!box) return;

  const q = (el('taskSearch').value || '').trim().toLowerCase();
  const trader = el('taskTrader').value;
  const lvl = el('taskLevel').value;
  const sortBy = el('taskSort') ? el('taskSort').value : 'trader';
  const hideDone = el('taskHideDone').checked;
  const done = completedTasks();

  const lvlBand = (ll) => Math.min(4, Math.max(1, Math.floor((ll || 0) / 5) + 1));

  let list = (S.tasks || []).slice();
  if (q) list = list.filter(t =>
    (taskTitle(t) || '').toLowerCase().includes(q)
    || (t.name || '').toLowerCase().includes(q)
    || (t.code || '').toLowerCase().includes(q));
  if (trader) list = list.filter(t => t.trader === trader);
  if (lvl) list = list.filter(t => lvlBand(t.level) === Number(lvl));
  if (hideDone) list = list.filter(t => !done[t.id]);

  if (sortBy === 'level') {
    list.sort((a, b) => (a.level - b.level) || taskTitle(a).localeCompare(taskTitle(b), 'ru'));
  } else if (sortBy === 'name') {
    list.sort((a, b) => taskTitle(a).localeCompare(taskTitle(b), 'ru'));
  } else if (sortBy === 'status') {
    list.sort((a, b) => (done[a.id] ? 1 : 0) - (done[b.id] ? 1 : 0)
      || (a.level - b.level) || taskTitle(a).localeCompare(taskTitle(b), 'ru'));
  } else {
    list.sort((a, b) => (a.trader || '').localeCompare(b.trader || '', 'ru')
      || (a.level - b.level) || taskTitle(a).localeCompare(taskTitle(b), 'ru'));
  }

  const total = (S.tasks || []).length;
  const finished = Object.keys(done).filter(k => done[k]).length;
  sum.textContent = 'Всего заданий: ' + total + ' · выполнено: ' + finished + ' · показано: ' + list.length;

  box.innerHTML = '';
  const frag = document.createDocumentFragment();
  for (const t of list) {
    const row = document.createElement('div');
    row.className = 'task-row' + (done[t.id] ? ' done' : '');
    row.onclick = (e) => { if (e.target !== cb) openTaskDetails(t); };

    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = !!done[t.id];
    cb.onclick = e => e.stopPropagation();
    cb.onchange = () => {
      saveCompleted({ [t.id]: cb.checked });
      row.classList.toggle('done', cb.checked);
      renderCanvas();
      const f = Object.keys(completedTasks()).filter(k => completedTasks()[k]).length;
      sum.textContent = 'Всего заданий: ' + total + ' · выполнено: ' + f + ' · показано: ' + list.length;
      if (el('taskHideDone').checked && cb.checked) row.remove();
    };

    const nm = document.createElement('span');
    nm.className = 'task-name';
    nm.textContent = taskTitle(t);
    nm.title = t.name || '';
    if (!t.nameRu) nm.classList.add('no-ru');

    const code = document.createElement('span');
    code.className = 'task-code';
    code.textContent = t.code || '';

    const meta = document.createElement('span');
    meta.className = 'task-meta';
    meta.textContent = (t.trader || '—') + ' · LL' + lvlBand(t.level);

    row.appendChild(cb);
    row.appendChild(nm);
    row.appendChild(code);
    row.appendChild(meta);
    frag.appendChild(row);
  }
  box.appendChild(frag);
}

function fillTaskTraders() {
  const sel = el('taskTrader');
  if (!sel) return;
  if (!(S.tasks || []).length) return;
  if (sel.dataset.filled === '1') return;
  const set = new Set((S.tasks || []).map(t => t.trader).filter(Boolean));
  const sorted = [...set].sort((a, b) => a.localeCompare(b, 'ru'));
  for (const name of sorted) {
    const o = document.createElement('option');
    o.value = name;
    o.textContent = name;
    sel.appendChild(o);
  }
  sel.dataset.filled = '1';
}

// ---------- древо заданий ----------
function traderNameBySlug(slug) {
  const list = (S.questTree && S.questTree.traders) || [];
  const t = list.find(x => x.slug === slug);
  return t ? t.name : (slug || '—');
}

function renderTreeNode(slug, depth, seen, query, hideDone) {
  const wrap = document.createElement('div');
  const node = S.questTree && S.questTree.nodes ? S.questTree.nodes[slug] : null;
  if (!node || seen.has(slug) || depth > 25) return wrap;
  seen.add(slug);

  const done = !!completedTasks()[questKey(node)];
  if (!hideDone || !done) {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'tree-node'
      + (done ? ' done' : '')
      + (query && !(node.name || '').toLowerCase().includes(query) ? ' dim' : '');
    item.style.marginLeft = Math.min(depth, 10) * 14 + 'px';
    item.onclick = () => openTaskDetails(Object.assign({}, node, { trader: traderNameBySlug(node.trader) }));

    const mark = document.createElement('span');
    mark.className = 'tree-mark';
    mark.textContent = done ? '✓' : '•';

    const name = document.createElement('span');
    name.className = 'tree-name';
    name.textContent = node.name || node.slug;

    item.append(mark, name);
    if (node.goals) {
      const g = document.createElement('span');
      g.className = 'tree-goals';
      g.textContent = node.goals;
      item.appendChild(g);
    }
    wrap.appendChild(item);
  }

  for (const child of (node.children || [])) {
    wrap.appendChild(renderTreeNode(child, depth + 1, seen, query, hideDone));
  }
  return wrap;
}

function renderQuestTree() {
  const box = el('treeBody');
  if (!box) return;
  if (!S.questTree || !S.questTree.traders) {
    box.innerHTML = '<div class="td-empty">Древо не загружено</div>';
    return;
  }
  const query = (el('treeSearch').value || '').trim().toLowerCase();
  const hideDone = el('treeHideDone').checked;
  resetTreeThumbs();
  box.innerHTML = '';

  for (const tr of S.questTree.traders) {
    const col = document.createElement('div');
    col.className = 'tree-trader';

    const head = document.createElement('div');
    head.className = 'tree-trader-head';
    head.textContent = tr.name;
    const cnt = document.createElement('span');
    cnt.className = 'tree-trader-count';
    cnt.textContent = tr.count;
    head.appendChild(cnt);
    col.appendChild(head);

    const seen = new Set();
    for (const root of tr.roots) col.appendChild(renderTreeNode(root, 0, seen, query, hideDone));
    box.appendChild(col);
  }
}

function setupTree() {
  const btn = el('btnTree');
  const modal = el('treeModal');
  if (!btn || !modal) return;
  btn.onclick = () => { modal.hidden = false; renderQuestTree2(); };
  const close = el('btnCloseTree');
  if (close) close.onclick = () => { modal.hidden = true; };
  if (el('treeSearch')) el('treeSearch').oninput = renderQuestTree2;
  if (el('treeHideDone')) el('treeHideDone').onchange = renderQuestTree2;
  if (el('treeZoomIn')) el('treeZoomIn').onclick = () => setTreeZoom(1.2);
  if (el('treeZoomOut')) el('treeZoomOut').onclick = () => setTreeZoom(1 / 1.2);
  if (el('treeFit')) el('treeFit').onclick = () => fitTree();

  // колесо мыши приближает граф, сохраняя точку под курсором
  const body = el('treeBody');
  if (body) {
    let wheelRaf = 0;
    let wheelPending = null;
    body.addEventListener('wheel', e => {
      const canvas = el('treeCanvas');
      if (!canvas) return;
      e.preventDefault();
      const rect = body.getBoundingClientRect();
      const old = parseFloat(canvas.dataset.scale || '1');
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      if (!wheelPending) {
        wheelPending = { mx: e.clientX - rect.left, my: e.clientY - rect.top, next: old };
      }
      wheelPending.next = Math.max(0.35, Math.min(2, wheelPending.next * factor));
      if (wheelRaf) return;
      wheelRaf = requestAnimationFrame(() => {
        wheelRaf = 0;
        const target = wheelPending.next;
        const from = parseFloat(canvas.dataset.scale || '1');
        const { mx, my } = wheelPending;
        wheelPending = null;
        if (Math.abs(target - from) < 0.001) return;
        canvas.dataset.scale = String(target);
        canvas.style.zoom = target;
        body.scrollLeft = (body.scrollLeft + mx) * (target / from) - mx;
        body.scrollTop = (body.scrollTop + my) * (target / from) - my;
        applyTreeDetail();
      });
    }, { passive: false });


    // перетаскивание древа левой кнопкой по пустому месту
    let pan = null;
    body.addEventListener('mousedown', e => {
      if (e.button !== 0) return;
      if (e.target.closest('.tree-card')) return;
      pan = { x: e.clientX, y: e.clientY, sl: body.scrollLeft, st: body.scrollTop };
      body.classList.add('panning');
      e.preventDefault();
    });
    window.addEventListener('mousemove', e => {
      if (!pan) return;
      body.scrollLeft = pan.sl - (e.clientX - pan.x);
      body.scrollTop = pan.st - (e.clientY - pan.y);
    });
    window.addEventListener('mouseup', () => {
      if (!pan) return;
      pan = null;
      body.classList.remove('panning');
    });
  }

  window.addEventListener('resize', () => {
    if (!modal.hidden) fitTree();
  });
}

// ---------- древо заданий (граф) ----------
const TREE = { col: 54, row: 34, nodeW: 46, nodeH: 26 };
const TREE_COLORS = {
  prapor: '#c8a75a', therapist: '#6fb0c9', skier: '#8fbf7a', peacemaker: '#c98f6f',
  mechanic: '#9a8fd0', ragman: '#c97fa8', jaeger: '#8fb59a', lightkeeper: '#d0b28f',
  ref: '#b8b8b8', fence: '#a0a0a0', btr_driver: '#7fa0b5', storyteller: '#b58f6f'
};

function treeColor(slug) { return TREE_COLORS[slug] || '#8a8a8a'; }

// раскладка торговца считается без DOM — нужно для ленивой отрисовки
function treeLayout(tr) {
  const all = (S.questTree && S.questTree.nodes) || {};
  const members = Object.values(all).filter(n => n.trader === tr.slug);
  const inSection = new Set(members.map(n => n.slug));

  const kids = new Map();
  for (const n of members) {
    const p = n.parent && inSection.has(n.parent) ? n.parent : null;
    if (!kids.has(p)) kids.set(p, []);
    kids.get(p).push(n.slug);
  }
  const roots = kids.get(null) || [];

  const pos = new Map();
  let leaf = 0;
  const placed = new Set();

  function place(slug, depth) {
    if (placed.has(slug)) return null;
    placed.add(slug);
    const children = (kids.get(slug) || []).filter(c => !placed.has(c));
    let x;
    if (!children.length) {
      x = leaf++;
    } else {
      const xs = children.map(c => place(c, depth + 1)).filter(v => v != null);
      x = xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : leaf++;
    }
    pos.set(slug, { x, y: depth });
    return x;
  }
  for (const r of roots) place(r, 0);

  const maxDepth = Math.max(0, ...members.map(n => { const q = pos.get(n.slug); return q ? q.y : 0; }));
  const cols = Math.max(1, leaf);
  return { members, pos, width: cols * TREE.col, height: (maxDepth + 1) * TREE.row };
}

function buildTraderGraph(tr, query, hideDone) {
  const section = document.createElement('div');
  section.className = 'tree-section';

  const head = document.createElement('div');
  head.className = 'tree-section-head';
  head.style.borderColor = treeColor(tr.slug);
  const sectionName = document.createElement('span');
  sectionName.className = 'tree-section-name';
  sectionName.textContent = tr.name;
  const sectionCount = document.createElement('span');
  sectionCount.className = 'tree-section-count';
  sectionCount.textContent = tr.count;
  head.append(sectionName, sectionCount);
  section.appendChild(head);

  const graph = document.createElement('div');
  graph.className = 'tree-graph';
  const layout = treeLayout(tr);
  graph.style.width = layout.width + 'px';
  graph.style.height = layout.height + 'px';
  section.appendChild(graph);

  section._render = () => renderTraderContent(section, tr, layout, query, hideDone);
  return section;
}

// карточки и связи создаются, только когда секция попала в поле зрения
function renderTraderContent(section, tr, layout, query, hideDone) {
  if (section.dataset.rendered === '1') return;
  section.dataset.rendered = '1';

  const graph = section.querySelector('.tree-graph');
  if (!graph) return;

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'tree-links');
  svg.setAttribute('width', layout.width);
  svg.setAttribute('height', layout.height);
  graph.appendChild(svg);

  const doneMap = completedTasks();

  for (const n of layout.members) {
    const q = layout.pos.get(n.slug);
    if (!q) continue;
    const done = !!doneMap[questKey(n)];
    if (hideDone && done) continue;

    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'tree-card'
      + (done ? ' done' : '')
      + (query && !(n.name || '').toLowerCase().includes(query) ? ' dim' : '');
    card.style.left = (q.x * TREE.col) + 'px';
    card.style.top = (q.y * TREE.row) + 'px';
    card.title = n.name || n.slug;
    card.onclick = () => openTaskDetails(Object.assign({}, n, { trader: tr.name }));

    const thumb = document.createElement('img');
    thumb.className = 'tree-card-thumb';
    thumb.alt = '';
    if (n.images && n.images.length) thumb.dataset.src = n.images[0];
    else thumb.classList.add('empty');

    card.appendChild(thumb);
    graph.appendChild(card);
  }

  for (const n of layout.members) {
    if (!n.parent) continue;
    const q = layout.pos.get(n.slug);
    const pp = layout.pos.get(n.parent);
    if (!q || !pp) continue;
    if (hideDone && doneMap[questKey(n)]) continue;

    const x1 = pp.x * TREE.col + TREE.nodeW / 2;
    const y1 = pp.y * TREE.row + TREE.nodeH;
    const x2 = q.x * TREE.col + TREE.nodeW / 2;
    const y2 = q.y * TREE.row;
    const midY = (y1 + y2) / 2;

    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M' + x1 + ',' + y1 + ' V' + midY + ' H' + x2 + ' V' + y2);
    path.setAttribute('class', 'tree-link');
    svg.appendChild(path);
  }

  loadTreeThumbs(graph);
  applyTreeDetail();
}

let treeThumbObserver = null;
let treeThumbQueue = [];
let treeThumbActive = 0;

function treeThumbPump() {
  while (treeThumbActive < 4 && treeThumbQueue.length) {
    const img = treeThumbQueue.shift();
    treeThumbActive++;
    window.api.questImage(img.dataset.src)
      .then(data => { if (data) img.src = data; })
      .catch(() => {})
      .finally(() => { treeThumbActive--; treeThumbPump(); });
  }
}

function resetTreeThumbs() {
  if (treeThumbObserver) treeThumbObserver.disconnect();
  treeThumbObserver = null;
  treeThumbQueue = [];
}

// превью грузятся только когда карточка попала в поле зрения
function loadTreeThumbs(root) {
  if (!treeThumbObserver) {
    treeThumbObserver = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const img = entry.target;
        treeThumbObserver.unobserve(img);
        if (img.dataset.src && !img.src) treeThumbQueue.push(img);
      }
      treeThumbPump();
    }, { root: el('treeBody'), rootMargin: '400px' });
  }
  root.querySelectorAll('img.tree-card-thumb[data-src]').forEach(img => {
    if (img.dataset.obs === '1') return;
    img.dataset.obs = '1';
    treeThumbObserver.observe(img);
  });
}

let treeSectionObserver = null;

// секции достраиваются только когда попадают в поле зрения — иначе 580 карточек тормозят зум
function observeTreeSections(canvas) {
  if (treeSectionObserver) treeSectionObserver.disconnect();
  const root = el('treeBody');
  treeSectionObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const section = entry.target;
      treeSectionObserver.unobserve(section);
      if (typeof section._render === 'function') section._render();
    }
  }, { root, rootMargin: '400px' });
  canvas.querySelectorAll('.tree-section').forEach(section => treeSectionObserver.observe(section));
}

function renderQuestTree2() {
  const box = el('treeBody');
  if (!box) return;
  if (!S.questTree || !S.questTree.traders) {
    box.innerHTML = '<div class="td-empty">Древо не загружено</div>';
    return;
  }
  const query = (el('treeSearch').value || '').trim().toLowerCase();
  const hideDone = el('treeHideDone').checked;
  box.innerHTML = '';

  const canvas = document.createElement('div');
  canvas.className = 'tree-canvas';
  canvas.id = 'treeCanvas';
  box.appendChild(canvas);

  for (const tr of S.questTree.traders) canvas.appendChild(buildTraderGraph(tr, query, hideDone));
  observeTreeSections(canvas);
  fitTree();
}

function applyTreeDetail() {
  const canvas = el('treeCanvas');
  if (!canvas) return;
  const scale = parseFloat(canvas.dataset.scale || '1') || 1;
  // при сильном отдалении превью не рисуем — это главная причина тормозов
  canvas.classList.toggle('low-detail', scale < 0.5);
  canvas.classList.toggle('tiny', scale < 0.38);
}

function fitTree() {
  const box = el('treeBody');
  const canvas = el('treeCanvas');
  if (!box || !canvas) return;
  const width = canvas.scrollWidth || 1;
  const avail = Math.max(320, box.clientWidth - 24);
  const scale = Math.max(0.6, Math.min(1, avail / width));
  canvas.dataset.scale = String(scale);
  canvas.style.zoom = scale;
  applyTreeDetail();
}

function setTreeZoom(factor) {
  const canvas = el('treeCanvas');
  if (!canvas) return;
  const cur = parseFloat(canvas.dataset.scale || '1');
  const next = Math.max(0.45, Math.min(1.6, cur * factor));
  canvas.dataset.scale = String(next);
  canvas.style.zoom = next;
  applyTreeDetail();
}

function setupTasksUI() {
  const btn = el('btnTasks');
  const modal = el('tasksModal');
  if (!btn || !modal) return;

  // торговцы в фильтр (заполняются после загрузки заданий)
  fillTaskTraders();

  btn.onclick = () => {
    modal.hidden = false;
    if (!tasksRendered) { tasksRendered = true; }
    renderTasksList();
  };
  el('btnCloseTasks').onclick = () => { modal.hidden = true; };
  el('taskSearch').oninput = renderTasksList;
  el('taskTrader').onchange = renderTasksList;
  el('taskLevel').onchange = renderTasksList;
  el('taskHideDone').onchange = renderTasksList;
  if (el('taskSort')) el('taskSort').onchange = renderTasksList;
  if (el('btnCloseTaskDetails')) {
    el('btnCloseTaskDetails').onclick = () => { el('taskDetailsModal').hidden = true; };
  }

  const viewer = el('shotViewer');
  if (viewer) {
    viewer.onclick = () => {
      viewer.hidden = true;
      const vimg = el('shotViewerImg');
      if (vimg) vimg.src = '';
    };
  }
  window.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const v = el('shotViewer');
    if (v && !v.hidden) {
      v.hidden = true;
      const vimg = el('shotViewerImg');
      if (vimg) vimg.src = '';
    }
  });
}

function setupCollapse() {
  for (const id of ['filtersHead', 'folderHead']) {
    const head = el(id);
    if (!head) continue;
    const section = head.closest('.panel-section');
    if (!section) continue;
    const key = 'collapsed_' + id;
    const apply = (collapsed) => {
      section.classList.toggle('collapsed', collapsed);
      head.classList.toggle('collapsed', collapsed);
      head.setAttribute('aria-expanded', String(!collapsed));
      if (S.settings) {
        S.settings[key] = collapsed;
        window.api.settingsSet({ [key]: collapsed });
      }
    };
    if (S.settings && S.settings[key]) apply(true);
    const toggle = () => apply(!section.classList.contains('collapsed'));
    head.onclick = (e) => {
      if (e.target.closest('.toggles-mini')) return;
      toggle();
    };
    head.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); }
    };
  }
}

function bindUI() {
  el('btnPick').onclick = pickFolder;
  el('btnPick2').onclick = pickFolder;
  el('btnOpenFolder').onclick = () => {
    const p = S.settings && S.settings.screenshotsDir;
    if (p) window.api.openPath(p);
  };
  el('btnToggleWatch').onclick = toggleWatch;

  el('zIn').onclick = () => zoomBy(1.35);
  el('zOut').onclick = () => zoomBy(1 / 1.35);
  el('zFit').onclick = () => { fitView(); };
  if (el('zRot')) el('zRot').onclick = () => rotateBy(1);
  if (el('zRotL')) el('zRotL').onclick = () => rotateBy(-1);
  el('zFollow').onclick = () => {
    S.follow = !S.follow;
    el('zFollow').setAttribute('aria-pressed', String(S.follow));
    if (S.follow && S.lastPoint) centerOnPoint(S.lastPoint);
  };

  el('btnClearTrail').onclick = () => {
    for (const p of S.points) S.hidden.add(p.name);
    refilterPoints();
  };

  el('btnDeleteAll').onclick = async () => {
    const dir = S.settings && S.settings.screenshotsDir;
    const res = await window.api.deleteAll(dir);
    if (!res || !res.ok) {
      if (res && res.canceled) return;
      el('statusText').textContent = res && res.error ? res.error : 'Не удалось удалить скриншоты';
      el('statusPill').classList.add('err');
      return;
    }
    S.hidden = new Set();
    S.allPoints = [];
    refilterPoints();
    el('statusText').textContent = 'Удалено скриншотов: ' + res.removed;
  };

  el('btnSettings').onclick = () => { el('settingsModal').hidden = false; };

  if (el('btnPanel')) {
    el('btnPanel').onclick = () => {
      const hidden = !document.body.classList.contains('left-hidden');
      document.body.classList.toggle('left-hidden', hidden);
      S.settings.panelHidden = hidden;
      window.api.settingsSet({ panelHidden: hidden });
      const btn = el('btnPanel');
      btn.textContent = hidden ? '◨' : '◧';
      btn.title = hidden ? 'Показать левую панель' : 'Скрыть левую панель';
      resizeOverlay();
      draw();
    };
  }
  el('btnCloseSettings').onclick = () => { el('settingsModal').hidden = true; };

  if (el('btnRightPanel')) {
    el('btnRightPanel').onclick = () => {
      const hidden = !document.body.classList.contains('right-hidden');
      document.body.classList.toggle('right-hidden', hidden);
      S.settings.rightPanelHidden = hidden;
      window.api.settingsSet({ rightPanelHidden: hidden });
      const btn = el('btnRightPanel');
      btn.textContent = hidden ? '◧' : '◨';
      btn.title = hidden ? 'Показать правую панель' : 'Скрыть правую панель';
      resizeOverlay();
      draw();
    };
  }

  if (el('setUiScale')) {
    el('setUiScale').onchange = e => {
      const v = clampScale(e.target.value);
      S.settings.uiScale = v;
      window.api.settingsSet({ uiScale: v });
      window.api.setUiScale(v);
      resizeOverlay();
      draw();
    };
  }

  if (el('btnReportBug')) {
    el('btnReportBug').onclick = () =>
      window.api.openExternal('https://github.com/SuslikGT/tarkov-map-enhanced/issues/new/choose');
  }
  if (el('btnFeedback')) {
    el('btnFeedback').onclick = () =>
      window.api.openExternal('https://github.com/SuslikGT/tarkov-map-enhanced/discussions');
  }
  el('setColor').oninput = e => {
    S.settings.playerColor = e.target.value;
    document.documentElement.style.setProperty('--accent', e.target.value);
    window.api.settingsSet({ playerColor: e.target.value });
    draw();
  };
  el('setWatchOnStart').onchange = e => {
    S.settings.watchOnStart = e.target.checked;
    window.api.settingsSet({ watchOnStart: e.target.checked });
  };
  if (el('setAutoUpdate')) el('setAutoUpdate').onchange = e => {
    S.settings.autoUpdate = e.target.checked;
    window.api.settingsSet({ autoUpdate: e.target.checked });
  };
  if (el('setScannerEnabled')) el('setScannerEnabled').onchange = async e => {
    S.settings.scannerEnabled = e.target.checked;
    window.api.settingsSet({ scannerEnabled: e.target.checked });
    await window.api.scannerSetEnabled(e.target.checked);
    setScannerState(e.target.checked ? 'Сканер включён: F8 — вкл/выкл, кнопка — скан' : 'Сканер выключен (F8)', e.target.checked ? 'ok' : '');
  };
  if (el('setScannerPriceMode')) el('setScannerPriceMode').onchange = e => {
    S.settings.scannerPriceMode = e.target.value === 'pve' ? 'pve' : 'pvp';
    window.api.settingsSet({ scannerPriceMode: S.settings.scannerPriceMode });
  };
  if (el('btnScannerBind')) el('btnScannerBind').onclick = async () => {
    const input = el('setScannerBinding');
    setScannerState('Нажмите клавишу или кнопку мыши…', 'work');
    const res = await window.api.scannerCaptureBinding();
    if (res && res.ok) {
      S.settings.scannerBinding = res.binding;
      S.settings.scannerBindingLabel = res.label;
      input.value = res.label;
      setScannerState('Кнопка сканирования: ' + res.label, 'ok');
    } else {
      input.value = (S.settings && S.settings.scannerBindingLabel) || 'F7';
      setScannerState('Не удалось записать: ' + ((res && res.error) || 'таймаут'), 'err');
    }
  };
  if (el('btnScannerTest')) el('btnScannerTest').onclick = scannerTest;

  if (el('setDiagEnabled')) el('setDiagEnabled').onchange = e => {
    S.settings.diagEnabled = e.target.checked;
    window.api.settingsSet({ diagEnabled: e.target.checked });
    setDiagState(e.target.checked ? 'Диагностика включена' : 'Диагностика выключена', e.target.checked ? 'ok' : '');
  };
  if (el('btnDiagSave')) el('btnDiagSave').onclick = async () => {
    const res = await window.api.diagSave();
    if (!res || !res.ok) { setDiagState('Не удалось сохранить отчёт', 'err'); return; }
    setDiagState('Отчёт сохранён: ' + res.file, 'ok');
    window.api.openPath(res.file);
  };
  if (el('btnDiagCopy')) el('btnDiagCopy').onclick = async () => {
    await window.api.diagCopy();
    setDiagState('Отчёт скопирован в буфер обмена', 'ok');
  };
  if (el('btnDiagSend')) el('btnDiagSend').onclick = async () => {
    await window.api.diagOpenIssue();
    setDiagState('Отчёт скопирован. Вставьте его на странице GitHub (Ctrl+V).', 'ok');
  };
  if (el('setTtEnabled')) el('setTtEnabled').onchange = e => {
    S.settings.ttEnabled = e.target.checked;
    window.api.settingsSet({ ttEnabled: e.target.checked });
    updateTtLevelUI();
    if (e.target.checked) ttSync(true);
    else setTtState('Синхронизация выключена', '');
  };
  if (el('setTtToken')) el('setTtToken').onchange = e => {
    S.settings.ttToken = e.target.value.trim();
    window.api.settingsSet({ ttToken: S.settings.ttToken });
  };
  if (el('btnTtSync')) el('btnTtSync').onclick = () => ttSync(true);
  if (el('btnTtOpen')) el('btnTtOpen').onclick = () => window.api.openExternal('https://tarkovtracker.io/');
  el('setTrailMax').onchange = e => {
    const v = Math.max(5, Math.min(500, +e.target.value || 60));
    S.trailMax = v;
    window.api.settingsSet({ trailMax: v });
    draw();
  };
  if (el('setLooseAll')) {
    el('setLooseAll').onchange = e => {
      S.layersOn.looseLoot = e.target.checked;
      const inp = document.querySelector('#filters input[data-cat="looseLoot"]');
      if (inp) inp.checked = e.target.checked;
      window.api.settingsSet({ layerOn: S.layersOn });
      draw();
    };
  }

  document.querySelectorAll('input[name="mapQuality"]').forEach(r => {
    r.onchange = async e => {
      if (!e.target.checked) return;
      const v = e.target.value;
      S.settings.mapQuality = v;
      window.api.settingsSet({ mapQuality: v });
      await updateQualityState();
      if (v === 'lazy') await ensureMapQuality(S.mapId);
      else if (v === 'full') await downloadMaps(allRasterFiles());
      // режим мог смениться без скачивания — перерисовываем открытую карту
      await selectMap(S.mapId, { noFetch: true });
    };
  });
  if (el('btnMapDownload')) {
    el('btnMapDownload').onclick = async () => {
      await downloadMaps(allRasterFiles());
      await selectMap(S.mapId, { noFetch: true });
    };
  }
  if (el('btnMapFolder')) {
    el('btnMapFolder').onclick = async () => {
      const dir = await window.api.mapsDir();
      window.api.openPath(dir);
    };
  }

  const vp = el('viewport');
  let drag = null;

  vp.addEventListener('mousedown', e => {
    if (e.button !== 0) return;
    if (e.target.closest('.zoom-controls,.hud,.empty')) return;
    drag = { x: e.clientX, y: e.clientY, vx: S.view.x, vy: S.view.y, moved: false };
    vp.classList.add('dragging');
    hideTip();
  });

  window.addEventListener('mousemove', e => {
    if (!drag) return;
    if (Math.abs(e.clientX - drag.x) > 3 || Math.abs(e.clientY - drag.y) > 3) drag.moved = true;
    S.view.x = drag.vx + (e.clientX - drag.x);
    S.view.y = drag.vy + (e.clientY - drag.y);
    applyView();
  });

  window.addEventListener('mouseup', () => {
    if (!drag) return;
    drag = null;
    vp.classList.remove('dragging');
  });

  // наведение: подпись всплывает над значком, как title в браузере
  let hoverTimer = null, hoverKey = null;
  const onHover = e => {
    if (drag) return;
    const rect = vp.getBoundingClientRect();
    const mx = e.clientX - rect.left, my = e.clientY - rect.top;
    const found = pickHit(mx, my);
    const key = found ? (found.label + '|' + Math.round(found.x) + '|' + Math.round(found.y)) : null;
    if (key === hoverKey) return;
    hoverKey = key;
    if (hoverTimer) { clearTimeout(hoverTimer); hoverTimer = null; }
    if (!found) { hideTip(); vp.style.cursor = 'grab'; return; }
    vp.style.cursor = 'pointer';
    hoverTimer = setTimeout(() => showTip(found, mx, my, rect), 120);
  };
  vp.addEventListener('mousemove', onHover);
  vp.addEventListener('mouseleave', () => { hoverKey = null; hideTip(); });

  vp.addEventListener('click', e => {
    if (drag && drag.moved) return;
    if (e.target.closest('.zoom-controls,.hud,.empty')) return;
    const rect = vp.getBoundingClientRect();
    const mx = e.clientX - rect.left, my = e.clientY - rect.top;
    const found = pickHit(mx, my);
    if (!found) { hideTip(); return; }
    if (found.taskId) { openTaskById(found.taskId, found); return; }
    showTip(found, mx, my, rect);
  });

  vp.addEventListener('wheel', e => {
    hideTip();
    e.preventDefault();
    const rect = vp.getBoundingClientRect();
    const cx = e.clientX - rect.left, cy = e.clientY - rect.top;
    const f = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    zoomBy(f, cx, cy);
  }, { passive: false });

  window.addEventListener('resize', () => { applyView(); draw(); });

  // поворот карты: R — по часовой, Shift+R — против
  window.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    if (e.key === 'r' || e.key === 'R' || e.key === 'к' || e.key === 'К') {
      rotateBy(e.shiftKey ? -1 : 1);
      e.preventDefault();
    }
  });
}

async function pickFolder() {
  const dir = await window.api.pickFolder();
  if (!dir) return;
  S.settings.screenshotsDir = dir;
  el('folderPath').textContent = dir;
  const snap = await window.api.startWatch(dir);
  window.api.settingsSet({ screenshotsDir: dir, watchOnStart: true });
  onScreenshots(snap);
}

async function toggleWatch() {
  const dir = S.settings.screenshotsDir;
  if (!dir) { pickFolder(); return; }
  const btn = el('btnToggleWatch');
  if (btn.textContent === 'Стоп') {
    const snap = await window.api.stopWatch();
    onScreenshots(snap);
  } else {
    const snap = await window.api.startWatch(dir);
    onScreenshots(snap);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  bindUI();
  setupCollapse();
  setupTasksUI();
  setupTree();
  setupAbout();
  boot().catch(e => {
    console.error(e);
    const pill = el('statusPill');
    if (pill) pill.classList.add('err');
    const st = el('statusText');
    if (st) st.textContent = 'Ошибка: ' + e.message;
  });
});

// Связка с «Информационным стендом»: переход к карте по её ключу.
window.selectMapById = (id) => { try { return selectMap(id); } catch (e) { console.error(e); } };

// «Показать на карте» из карточки предмета: оставляем только те слои,
// где предмет реально может появиться, и фильтруем точки по предмету.
function itemFocusBar() {
  let bar = document.getElementById('itemFocusBar');
  if (bar) return bar;
  bar = document.createElement('div');
  bar.id = 'itemFocusBar';
  bar.className = 'focus-bar';
  const filters = document.getElementById('filters');
  if (filters && filters.parentElement) filters.parentElement.insertBefore(bar, filters);
  return bar;
}

function resetItemFocus() {
  S.itemFocus = null;
  S.layersOn = Object.assign({}, DEFAULT_LAYERS);
  const bar = document.getElementById('itemFocusBar');
  if (bar) bar.remove();
  buildFilters();
  renderCanvas();
  scheduleSaveLayers();
}

function applyItemFocus(itemId, kind, name) {
  const map = S.maps[S.mapId];
  const on = {};
  for (const def of LAYER_DEFS) on[def.id] = false;
  let exact = false;
  if (kind === 'loose') {
    on.looseLoot = false;
    for (const c of (map && map.containers) || []) on['c_' + c.t] = false;
  } else {
    on.containers = true;
    if (map) {
      for (const c of map.containers || []) if (c.t === itemId) exact = true;
      if (exact) for (const c of map.containers || []) on['c_' + c.t] = c.t === itemId;
    }
  }
  S.layersOn = on;
  S.itemFocus = { id: itemId, kind, name: name || '', exact };
  buildFilters();
  renderCanvas();

  const pts = itemPointsOnMap(itemId, kind);
  fitPoints(pts);

  const bar = itemFocusBar();
  bar.innerHTML = '';
  const txt = document.createElement('div');
  txt.className = 'focus-bar-text';
  txt.textContent = (kind === 'loose' ? 'Свободный лут: ' : 'Контейнеры: ') + (name || itemId);
  const sub = document.createElement('div');
  sub.className = 'focus-bar-sub';
  sub.textContent = kind === 'loose'
    ? 'Точных точек на этой карте: ' + pts.length
    : (exact ? 'Точных точек на этой карте: ' + pts.length : 'Точных точек по предмету источник не даёт — показаны контейнеры: ' + pts.length);
  const btn = document.createElement('button');
  btn.className = 'btn ghost small';
  btn.textContent = 'Сбросить фильтр';
  btn.onclick = resetItemFocus;
  bar.appendChild(txt);
  bar.appendChild(sub);
  bar.appendChild(btn);
}

const ITEM_ICON_CACHE = new Map();

// Иконка конкретного предмета для точек на карте (assets/items/*.webp).
function itemIconFor(id) {
  if (ITEM_ICON_CACHE.has(id)) return ITEM_ICON_CACHE.get(id);
  ITEM_ICON_CACHE.set(id, null);
  try {
    window.api.standIcon(id).then((url) => {
      if (!url) return;
      const img = new Image();
      img.onload = () => { ITEM_ICON_CACHE.set(id, img); renderCanvas(); };
      img.src = url;
    });
  } catch {}
  return null;
}

function itemPointsOnMap(itemId, kind) {
  const m = S.maps[S.mapId];
  if (!m) return [];
  if (kind === 'loose') return (m.looseLoot || []).filter((c) => (c.items || []).includes(itemId));
  return (m.containers || []).filter((c) => c.t === itemId);
}

// Подводим камеру к точкам предмета, чтобы они были видны сразу.
function fitPoints(pts) {
  if (!pts.length || !PROJ) return;
  const { w, h } = viewportSize();
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const pt of pts) {
    const [u, v] = PROJ.toUV(pt.x, pt.z);
    const [rx, ry] = rotPoint(u, v);
    if (rx < minX) minX = rx;
    if (rx > maxX) maxX = rx;
    if (ry < minY) minY = ry;
    if (ry > maxY) maxY = ry;
  }
  const pad = 120;
  const spanX = Math.max(30, maxX - minX);
  const spanY = Math.max(30, maxY - minY);
  const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanY);
  S.view.scale = Math.max(0.05, Math.min(16, scale));
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  S.view.x = w / 2 - cx * S.view.scale;
  S.view.y = h / 2 - cy * S.view.scale;
  applyView();
}

window.showItemOnMap = async (mapId, itemId, kind, name) => {
  try {
    await selectMap(mapId);
    applyItemFocus(itemId, kind, name);
  } catch (e) {
    console.error('showItemOnMap', e);
  }
};

// Для проверок: состояние фокуса и число подходящих точек.
window.mapFocusDebug = () => {
  const m = S.maps[S.mapId];
  const f = S.itemFocus;
  let matching = 0;
  if (m && f) {
    if (f.kind === 'loose') matching = (m.looseLoot || []).filter((c) => (c.items || []).includes(f.id)).length;
    else matching = (m.containers || []).filter((c) => !f.exact || c.t === f.id).length;
  }
  return { focus: f, map: S.mapId, layers: S.layersOn, matching, iconReady: !!(f && ITEM_ICON_CACHE.get(f.id)) };
};

// Проверочный помощник: экранные координаты метки задания.
window.mapQuestHit = () => {
  const h = (S.hits || []).find(x => x.taskId);
  if (!h) return null;
  const vp = el('viewport');
  const rect = vp.getBoundingClientRect();
  return { clientX: rect.left + h.x, clientY: rect.top + h.y, taskId: h.taskId, label: h.label };
};
