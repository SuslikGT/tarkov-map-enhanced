'use strict';
// Сборка данных для вкладки «Информационный стенд».
// Источник: открытые дампы tarkov.dev (json.tarkov.dev) — предметы, цены PVP/PVE,
// крафты, бартеры, торговцы, убежище, задания, карты.
// Результат: data/stand-items.json, stand-crafts.json, stand-barters.json,
//            stand-find.json, stand-use.json

const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '..', 'data');
const CACHE = path.join(OUT, '.cache', 'stand');
const mapsMetaPath = path.join(OUT, 'game-data.json');

const BASE = 'https://json.tarkov.dev';

function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
}

async function getJson(url, cacheName) {
  const file = path.join(CACHE, cacheName + '.json');
  if (fs.existsSync(file)) {
    const st = fs.statSync(file);
    if (Date.now() - st.mtimeMs < 6 * 3600 * 1000) {
      try {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
      } catch {}
    }
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(url + ' -> ' + res.status);
  const text = await res.text();
  ensureDir(CACHE);
  fs.writeFileSync(file, text, 'utf8');
  return JSON.parse(text);
}

const data = (j) => (j && j.data) || {};

// 0 в дампах tarkov.dev означает «нет цены», а не нулевую стоимость:
// иначе карточки показывали 0 ₽, а крафты считали завышенную прибыль.
function money(v) {
  const n = num(v);
  return n && n > 0 ? n : null;
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function pickRu(map, id, field) {
  const v = map[id + ' ' + field];
  return typeof v === 'string' && v ? v : null;
}

async function main() {
  ensureDir(OUT);
  ensureDir(CACHE);

  const [itemsJ, itemsRuJ, pveJ, craftsJ, bartersJ, tradersJ, tradersRuJ, hideoutJ, hideoutRuJ, tasksJ, tasksRuJ, mapsJ] = await Promise.all([
    getJson(BASE + '/regular/items', 'items'),
    getJson(BASE + '/regular/items_ru', 'items_ru'),
    getJson(BASE + '/pve/items', 'items_pve'),
    getJson(BASE + '/regular/crafts', 'crafts'),
    getJson(BASE + '/regular/barters', 'barters'),
    getJson(BASE + '/regular/traders', 'traders'),
    getJson(BASE + '/regular/traders_ru', 'traders_ru'),
    getJson(BASE + '/regular/hideout', 'hideout'),
    getJson(BASE + '/regular/hideout_ru', 'hideout_ru'),
    getJson(BASE + '/regular/tasks', 'tasks'),
    getJson(BASE + '/regular/tasks_ru', 'tasks_ru'),
    getJson(BASE + '/regular/maps', 'maps')
  ]);

  const ruItems = data(itemsRuJ);        // "<id> Name" -> "…"
  const itemsPvp = data(itemsJ).items || {};
  const itemsPve = data(pveJ).items || {};
  const crafts = data(craftsJ) || [];
  const barters = data(bartersJ) || [];
  const traders = data(tradersJ) || {};
  const tradersRu = data(tradersRuJ) || {};
  const hideout = data(hideoutJ) || {};
  const hideoutRu = data(hideoutRuJ) || {};
  const tasks = data(tasksJ).tasks || {};
  const tasksRu = data(tasksRuJ) || {};
  const maps = data(mapsJ).maps || {};

  // --- торговцы ---
  const traderNames = {};
  for (const id of Object.keys(traders)) {
    const raw = traders[id].name || '';
    traderNames[id] = tradersRu[id + ' Nickname'] || raw;
  }

  // --- убежище (станции крафта + требования предметов) ---
  const stationNames = {};
  const hideoutUse = {}; // itemId -> [[stationId, count]]
  for (const id of Object.keys(hideout)) {
    const st = hideout[id];
    const nameId = st.name || '';
    stationNames[id] = hideoutRu[nameId] || st.normalizedName || nameId;
    for (const lvl of st.levels || []) {
      for (const req of lvl.itemRequirements || []) {
        const itemId = req.item || req.itemId;
        const count = num(req.count) || 1;
        if (!itemId) continue;
        (hideoutUse[itemId] = hideoutUse[itemId] || []).push([id, count]);
      }
    }
  }

  // --- названия категорий из items_ru (если есть) ---
  const catName = (cat) => {
    if (!cat) return null;
    const id = cat.id || cat;
    const raw = (cat && cat.name) || '';
    return pickRu(ruItems, id, 'Name') || raw || null;
  };

  // --- предметы ---
  const items = {};
  let withRu = 0;
  for (const id of Object.keys(itemsPvp)) {
    const it = itemsPvp[id];
    const pve = itemsPve[id] || {};
    const name = pickRu(ruItems, id, 'Name');
    if (name) withRu++;
    const desc = pickRu(ruItems, id, 'Description');
    const short = pickRu(ruItems, id, 'ShortName');
    const cats = (it.categories || []).map(catName).filter(Boolean);
    const entry = {
      n: name || (it.name || '').replace(/\s+Name$/, '') || id,
      s: short || (it.shortName || '').replace(/\s+ShortName$/, '') || '',
      d: desc || '',
      c: cats.slice(0, 4),
      t: it.types || [],
      w: num(it.weight),
      sz: (num(it.width) && num(it.height)) ? it.width + 'x' + it.height : null,
      base: money(it.basePrice),
      pv: money(it.avg24hPrice),
      pvlo: money(it.lastLowPrice),
      pvhi: money(it.high24hPrice),
      chg: num(it.changeLast48hPercent),
      of: num(it.lastOfferCount),
      pe: money(pve.avg24hPrice),
      pelo: money(pve.lastLowPrice),
      wk: it.wikiLink || null,
      sc: num(it.stackMaxSize) || null
    };
    const sell = (it.sellToTrader || []).map((s) => [s.trader, s.priceRUB != null ? s.priceRUB : s.price]).filter((x) => x[0] && x[1] != null);
    if (sell.length) entry.sell = sell.sort((a, b) => b[1] - a[1]);
    const buy = (it.buyFromTrader || []).map((s) => [s.trader, s.priceRUB != null ? s.priceRUB : s.price, s.minTraderLevel || 0]).filter((x) => x[0] && x[1] != null);
    if (buy.length) entry.buy = buy.sort((a, b) => a[1] - b[1]);
    items[id] = entry;
  }

  // --- крафты ---
  const craftList = [];
  const craftUse = {}; // itemId -> [[craftId, role]]
  for (const c of crafts) {
    const ing = (c.requiredItems || []).filter((r) => r.item).map((r) => [r.item, num(r.count) || 1]);
    const prod = c.productItem && c.productItem.item ? [c.productItem.item, num(c.productItem.count) || 1] : null;
    if (!prod) continue;
    craftList.push([c.id, c.station || null, num(c.level) || 0, num(c.duration) || 0, ing, prod, c.taskUnlock || null]);
    for (const [iid] of ing) (craftUse[iid] = craftUse[iid] || []).push([c.id, 'ing']);
    (craftUse[prod[0]] = craftUse[prod[0]] || []).push([c.id, 'out']);
  }

  // --- бартеры ---
  const barterList = [];
  const barterUse = {};
  for (const b of barters) {
    const need = (b.requiredItems || []).filter((r) => r.item).map((r) => [r.item, num(r.count) || 1]);
    const offer = b.offeredItem && b.offeredItem.item ? [b.offeredItem.item, num(b.offeredItem.count) || 1] : null;
    if (!offer || !need.length) continue;
    barterList.push([b.id, b.trader || null, num(b.minTraderLevel) || 0, num(b.buyLimit) || 0, need, offer, b.taskUnlock || null]);
    for (const [iid] of need) (barterUse[iid] = barterUse[iid] || []).push([b.id, 'need']);
    (barterUse[offer[0]] = barterUse[offer[0]] || []).push([b.id, 'get']);
  }

  // --- задания, где требуется предмет ---
  // В источнике objective.items — СПИСОК допустимых предметов: сдать/найти можно
  // любой из них в количестве objective.count. Поэтому храним ещё длину списка,
  // тип цели и признак необязательности, чтобы в интерфейсе не врать про количество.
  const taskUse = {}; // itemId -> [[taskId, count, alternatives, optional, type]]
  for (const tid of Object.keys(tasks)) {
    const t = tasks[tid];
    for (const o of t.objectives || []) {
      const list = o.items || [];
      if (!list.length) continue;
      // Категорийные цели («продать любые предметы торговцу», «найти любой
      // из сотни предметов») не относятся к конкретной позиции: привязка
      // давала ложь вида «Навести мосты требует 50 бутылок самогона».
      if (o.type === 'sellItem' || list.length > 12) continue;
      const count = num(o.count) || 1;
      const type = o.type || '';
      const optional = o.optional ? 1 : 0;
      for (const iid of list) {
        (taskUse[iid] = taskUse[iid] || []).push([tid, count, list.length, optional, type]);
      }
    }
  }
  const taskNames = {};
  for (const tid of Object.keys(tasks)) {
    const t = tasks[tid];
    taskNames[tid] = tasksRu[tid + ' name'] || (t.name || '').replace(/\s+name$/, '') || tid;
  }

  // --- где найти: контейнеры по картам ---
  const EXTRA_MAP_NAMES = {
    'night-factory': 'Завод (ночь)',
    'ground-zero-21': 'Грунт-Зеро (21+)',
    'the-lab-dark': 'Лаборатория (тёмная)',
    'ground-zero-tutorial': 'Грунт-Зеро (обучение)'
  };
  const mapNames = {};
  const mapIds = {};
  try {
    const gd = JSON.parse(fs.readFileSync(mapsMetaPath, 'utf8'));
    for (const [id, m] of Object.entries(gd.maps || {})) {
      mapNames[m.normalizedName || id] = m.name;
      mapIds[m.normalizedName || id] = id;
    }
    // Карты-варианты показываются на базовой карте (ночь → Завод и т. д.).
    for (const [k, v] of Object.entries({
      'night-factory': 'factory',
      'ground-zero-21': 'groundzero',
      'ground-zero-tutorial': 'groundzero',
      'the-lab-dark': 'lab'
    })) mapIds[k] = v;
  } catch {}

  const containerMaps = {}; // containerItemId -> {mapKey: count}
  const looseMaps = {};     // itemId -> {mapKey: count} — свободный лут на картах
  for (const mid of Object.keys(maps)) {
    const m = maps[mid];
    const name = m.normalizedName || m.id;
    for (const lc of m.lootContainers || []) {
      const cid = lc.lootContainer;
      if (!cid) continue;
      const rec = (containerMaps[cid] = containerMaps[cid] || {});
      rec[name] = (rec[name] || 0) + 1;
    }
    for (const point of m.lootLoose || []) {
      for (const iid of point.items || []) {
        const rec = (looseMaps[iid] = looseMaps[iid] || {});
        rec[name] = (rec[name] || 0) + 1;
      }
    }
  }

  // названия типов контейнеров (сам контейнер — предмет в общем каталоге)
  const containerNames = {};
  const containerIds = new Set(Object.keys(containerMaps));
  for (const cid of containerIds) {
    containerNames[cid] = (items[cid] && items[cid].n) || 'Контейнер';
  }

  const meta = {
    generatedAt: new Date().toISOString(),
    source: 'https://json.tarkov.dev (regular + pve)',
    counts: {
      items: Object.keys(items).length,
      ru: withRu,
      crafts: craftList.length,
      barters: barterList.length,
      tasks: Object.keys(tasks).length,
      containers: Object.keys(containerMaps).length
    }
  };

  fs.writeFileSync(path.join(OUT, 'stand-items.json'), JSON.stringify({
    meta, traders: traderNames, stations: stationNames, items
  }), 'utf8');

  fs.writeFileSync(path.join(OUT, 'stand-crafts.json'), JSON.stringify({
    meta: { generatedAt: meta.generatedAt },
    stations: stationNames, list: craftList
  }), 'utf8');

  fs.writeFileSync(path.join(OUT, 'stand-barters.json'), JSON.stringify({
    meta: { generatedAt: meta.generatedAt },
    traders: traderNames, list: barterList
  }), 'utf8');

  fs.writeFileSync(path.join(OUT, 'stand-find.json'), JSON.stringify({
    meta: { generatedAt: meta.generatedAt },
    containers: containerMaps, containerNames, loose: looseMaps, mapNames, mapIds, extraNames: EXTRA_MAP_NAMES
  }), 'utf8');

  fs.writeFileSync(path.join(OUT, 'stand-use.json'), JSON.stringify({
    meta: { generatedAt: meta.generatedAt },
    tasks: taskUse, taskNames,
    crafts: craftUse, barters: barterUse, hideout: hideoutUse
  }), 'utf8');

  const size = (f) => (fs.statSync(path.join(OUT, f)).size / 1048576).toFixed(2) + ' МБ';
  console.log('предметы:', meta.counts.items, '(RU:', withRu + ')');
  console.log('крафты:', meta.counts.crafts, '| бартеры:', meta.counts.barters, '| задания:', meta.counts.tasks, '| контейнеры:', meta.counts.containers);
  console.log('stand-items.json', size('stand-items.json'));
  console.log('stand-crafts.json', size('stand-crafts.json'));
  console.log('stand-barters.json', size('stand-barters.json'));
  console.log('stand-find.json', size('stand-find.json'));
  console.log('stand-use.json', size('stand-use.json'));
}

main().catch((e) => {
  console.error('ОШИБКА:', e.message);
  process.exit(1);
});
