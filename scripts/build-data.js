// Сборка офлайн-датасета: карты (SVG), проекции, точки лута, выходы, спавны.
// Источники: json.tarkov.dev (CC BY-NC-SA, проект tarkov.dev), tarkov-dev (MIT) для проекций,
// SVG-карты the-hideout/tarkov-dev-svg-maps (CC BY-NC-SA 4.0).
// Запуск: node scripts/build-data.js
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DATA = path.join(ROOT, 'data');
const CACHE = path.join(DATA, '.cache');
const ASSETS_MAPS = path.join(ROOT, 'assets', 'maps');

const MAPS_API = 'https://json.tarkov.dev/regular/maps';
const CONFIG_API = 'https://raw.githubusercontent.com/the-hideout/tarkov-dev/main/src/data/maps.json';

// наши карты: id в приложении -> normalizedName в tarkov.dev
const MAPS = [
  { id: 'customs', norm: 'customs', ru: 'Таможня' },
  { id: 'factory', norm: 'factory', ru: 'Завод' },
  { id: 'groundzero', norm: 'ground-zero', ru: 'Грунт-Зеро' },
  { id: 'interchange', norm: 'interchange', ru: 'Развязка' },
  { id: 'lab', norm: 'the-lab', ru: 'Лаборатория' },
  { id: 'lighthouse', norm: 'lighthouse', ru: 'Маяк' },
  { id: 'reserve', norm: 'reserve', ru: 'Резерв' },
  { id: 'shoreline', norm: 'shoreline', ru: 'Берег' },
  { id: 'streets', norm: 'streets-of-tarkov', ru: 'Улицы Таркова' },
  { id: 'terminal', norm: 'terminal', ru: 'Терминал' },
  { id: 'woods', norm: 'woods', ru: 'Лес' },
  { id: 'icebreaker', norm: 'icebreaker', ru: 'Ледокол' },
  { id: 'labyrinth', norm: 'the-labyrinth', ru: 'Лабиринт' }
];

// нормализация категорий контейнеров в понятные русские фильтры
const CATEGORIES = {
  duffle: { ru: 'Спортивная сумка', keys: ['duffle-bag'] },
  weaponBox: { ru: 'Оружейный ящик', keys: ['weapon-box'] },
  ammoBox: { ru: 'Ящик с патронами', keys: ['wooden-ammo-box'] },
  stash: { ru: 'Тайник', keys: ['ground-cache', 'buried-barrel-cache', 'shturmans-stash', 'cache'] },
  deadScav: { ru: 'Труп дикого', keys: ['dead-scav'] },
  pc: { ru: 'Компьютер', keys: ['pc-block'] },
  safe: { ru: 'Сейф', keys: ['safe', 'bank-safe'] },
  cashRegister: { ru: 'Касса', keys: ['cash-register', 'bank-cash-register'] },
  jacket: { ru: 'Куртка', keys: ['jacket'] },
  drawer: { ru: 'Ящик комода', keys: ['drawer'] },
  toolbox: { ru: 'Ящик с инструментами', keys: ['toolbox'] },
  medbag: { ru: 'Медсумка', keys: ['medbag'] },
  medcase: { ru: 'Медкейс', keys: ['medcase'] },
  grenadeBox: { ru: 'Ящик с гранатами', keys: ['grenade-box'] },
  techCrate: { ru: 'Технический ящик', keys: ['technical-supply-crate'] },
  rationCrate: { ru: 'Ящик с провизией', keys: ['ration-supply-crate'] },
  medCrate: { ru: 'Медицинский ящик', keys: ['medical-supply-crate'] },
  woodenCrate: { ru: 'Деревянный ящик', keys: ['wooden-crate'] },
  suitcase: { ru: 'Чемодан', keys: ['plastic-suitcase'] },
  looseLoot: { ru: 'Свободный лут', keys: [] }
};

function normKey(s) {
  return String(s || '').toLowerCase();
}

function categoryOf(normalizedName) {
  const n = normKey(normalizedName);
  for (const [cid, def] of Object.entries(CATEGORIES)) {
    if (def.keys.some(k => n === k || n.includes(k))) return cid;
  }
  if (n.includes('body')) return 'deadScav';
  return 'other';
}

async function getJSON(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'MultiTool-TarkovMap' } });
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return JSON.parse((await res.text()).replace(/^\uFEFF/, ''));
}

async function main() {
  fs.mkdirSync(CACHE, { recursive: true });

  console.log('Скачиваю данные карт...');
  const api = await getJSON(MAPS_API);
  console.log('Скачиваю конфиг проекций...');
  const cfgRaw = await getJSON(CONFIG_API);
  fs.writeFileSync(path.join(CACHE, 'maps.json'), JSON.stringify(api));
  fs.writeFileSync(path.join(CACHE, 'tdev-maps.json'), JSON.stringify(cfgRaw));

  const apiMaps = api.data.maps;
  const containerTypes = api.data.lootContainers || {};
  const byNorm = {};
  for (const id in apiMaps) byNorm[apiMaps[id].normalizedName] = apiMaps[id];

  const cfgList = Array.isArray(cfgRaw) ? cfgRaw : Object.values(cfgRaw.maps || cfgRaw);
  const cfgByNorm = {};
  for (const g of cfgList) if (g && g.normalizedName) cfgByNorm[g.normalizedName] = g;

  const layers = JSON.parse(fs.readFileSync(path.join(DATA, 'map-layers.json'), 'utf8'));
  const layerDims = {};
  for (const m of layers) layerDims[m.id] = m.layers;

  const out = { generatedAt: new Date().toISOString(), maps: {} };

  for (const m of MAPS) {
    const data = byNorm[m.norm];
    const group = cfgByNorm[m.norm];
    const inter = group && group.maps ? group.maps.find(x => x.projection === 'interactive') : null;
    if (!data || !inter) { console.warn('skip', m.id); continue; }

    // SVG-файлы (если нарезка есть) и их размеры
    const svgLayers = (layerDims[m.id] || []).map((l, i) => ({
      index: i, name: l.name, file: l.file, w: l.w, h: l.h
    }));

    const proj = {
      transform: inter.transform,
      rotation: inter.coordinateRotation || 0,
      bounds: inter.bounds,
      heightRange: inter.heightRange || null,
      svgLayer: inter.svgLayer,
      // перечень этажей конфига (доступные в SVG)
      configLayers: (inter.layers || []).map(l => ({ name: l.name, svgLayer: l.svgLayer }))
    };

    const cats = {};
    const containers = [];
    for (const c of (data.lootContainers || [])) {
      const typeId = typeof c.lootContainer === 'string' ? c.lootContainer : (c.lootContainer && c.lootContainer.id);
      const type = containerTypes[typeId] || {};
      const cid = categoryOf(type.normalizedName || type.name || typeId);
      if (cid === 'other') continue;
      if (!c.position) continue;
      cats[cid] = (cats[cid] || 0) + 1;
      containers.push([cid, rnd(c.position.x), rnd(c.position.y), rnd(c.position.z)]);
    }
    for (const l of (data.lootLoose || [])) {
      cats.looseLoot = (cats.looseLoot || 0) + 1;
      containers.push(['looseLoot', rnd(l.position.x), rnd(l.position.y), rnd(l.position.z)]);
    }

    const extracts = (data.extracts || []).map(e => ({
      id: e.id, name: e.name, faction: e.faction,
      x: rnd(e.position.x), y: rnd(e.position.y), z: rnd(e.position.z)
    }));

    const spawns = (data.spawns || []).map(s => ({
      x: rnd(s.position.x), y: rnd(s.position.y), z: rnd(s.position.z),
      cat: (s.categories || [])[0] || 'player'
    }));

    const bosses = (data.bosses || []).map(b => {
      const pts = [];
      for (const loc of (b.spawnLocations || [])) {
        for (const p of (loc.positions || [])) {
          if (p && p.x != null) pts.push({ x: rnd(p.x), y: rnd(p.y), z: rnd(p.z) });
        }
      }
      return { name: b.name, chance: b.spawnChance, points: pts };
    }).filter(b => b.points.length);

    out.maps[m.id] = {
      id: m.id, name: m.ru, normalizedName: m.norm,
      raidDuration: data.raidDuration, players: data.players,
      minLevel: data.minPlayerLevel, maxLevel: data.maxPlayerLevel,
      svgLayers, proj,
      containerCats: cats,
      containers, extracts, spawns, bosses
    };
    console.log(`  ${m.id}: контейнеров ${containers.length}, выходов ${extracts.length}, спавнов ${spawns.length}`);
  }

  out.categories = CATEGORIES;
  const outPath = path.join(DATA, 'game-data.json');
  fs.writeFileSync(outPath, JSON.stringify(out));
  console.log('Записано:', outPath, (fs.statSync(outPath).size / 1024 / 1024).toFixed(2), 'МБ');
}

function rnd(v) { return Math.round(Number(v || 0) * 100) / 100; }

main().catch(e => { console.error('Ошибка:', e.message); process.exit(1); });
