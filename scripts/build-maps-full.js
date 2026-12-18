// Сборка полного датасета карт по образцу tarkov.dev: все метки, иконки, легенда, слои.
// Источники: json.tarkov.dev (CC BY-NC-SA, tarkov.dev), конфиг проекций и иконки — the-hideout/tarkov-dev (MIT).
const fs = require("fs");
const path = require("path");
const https = require("https");

const ROOT = path.resolve(__dirname, "..");
const DATA = path.join(ROOT, "data");
const CACHE = path.join(DATA, ".cache");

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

function req(url) {
  return new Promise((res, rej) => {
    const u = new URL(url);
    const r = https.request({
      hostname: u.hostname,
      path: u.pathname + u.search,
      headers: { "User-Agent": UA, Accept: "*/*" }
    }, resp => {
      const d = [];
      resp.on("data", c => d.push(c));
      resp.on("end", () => res({ status: resp.statusCode, buf: Buffer.concat(d) }));
    });
    r.on("error", rej);
    r.end();
  });
}

async function cached(file, url) {
  const p = path.join(CACHE, file);
  if (fs.existsSync(p) && fs.statSync(p).size > 500) return fs.readFileSync(p, "utf8");
  const r = await req(url);
  if (r.status !== 200) throw new Error(url + " -> " + r.status);
  fs.writeFileSync(p, r.buf);
  return r.buf.toString();
}

// наши SVG: ключ приложения -> normalizedName tarkov.dev -> имя файла-основы
const MAPS = [
  { id: "customs", norm: "customs", ru: "Таможня", svg: "Customs.svg" },
  { id: "factory", norm: "factory", ru: "Завод", svg: "Factory.svg" },
  { id: "groundzero", norm: "ground-zero", ru: "Эпицентр", svg: "GroundZero.svg" },
  { id: "interchange", norm: "interchange", ru: "Развязка", svg: "Interchange.svg" },
  { id: "lab", norm: "the-lab", ru: "Лаборатория", svg: "Labs.svg" },
  { id: "lighthouse", norm: "lighthouse", ru: "Маяк", svg: "Lighthouse.svg" },
  { id: "reserve", norm: "reserve", ru: "Резерв", svg: "Reserve.svg" },
  { id: "shoreline", norm: "shoreline", ru: "Берег", svg: "Shoreline.svg" },
  { id: "streets", norm: "streets-of-tarkov", ru: "Улицы Таркова", svg: "StreetsOfTarkov.svg" },
  { id: "terminal", norm: "terminal", ru: "Терминал", svg: "Terminal.svg" },
  { id: "woods", norm: "woods", ru: "Лес", svg: "Woods.svg" },
  { id: "icebreaker", norm: "icebreaker", ru: "Ледокол", svg: null },
  { id: "labyrinth", norm: "the-labyrinth", ru: "Лабиринт", svg: null }
];

// ---- иконки меток: файлы из tarkov-dev public/maps/interactive ----
const MARKER_FILES = {
  container_duffle: "container_duffle-bag.png",
  container_weaponbox: "container_weapon-box.png",
  container_ammobox: "container_wooden-ammo-box.png",
  container_toolbox: "container_toolbox.png",
  container_jacket: "container_jacket.png",
  container_drawer: "container_drawer.png",
  container_safe: "container_safe.png",
  container_cash: "container_cash-register.png",
  container_pc: "container_pc-block.png",
  container_medbag: "container_medbag.png",
  container_medcase: "container_medcase.png",
  container_grenade: "container_grenade-box.png",
  container_crate: "container_wooden-crate.png",
  container_suitcase: "container_plastic-suitcase.png",
  container_cache: "container_ground-cache.png",
  container_barrel: "container_buried-barrel-cache.png",
  container_deadscav: "container_dead-scav.png",
  loose: "loose_loot.png",
  extract_pmc: "extract_pmc.png",
  extract_scav: "extract_scav.png",
  extract_shared: "extract_shared.png",
  extract_transit: "extract_transit.png",
  spawn_pmc: "spawn_pmc.png",
  spawn_scav: "spawn_scav.png",
  spawn_boss: "spawn_boss.png",
  spawn_sniper: "spawn_sniper_scav.png",
  hazard: "hazard.png",
  hazard_mortar: "hazard_mortar.png",
  lock: "lock.png",
  key: "key.png",
  switch: "switch.png",
  stationarygun: "stationarygun.png",
  btrstop: "btr_stop.png"
};

function round(n, d) {
  const k = Math.pow(10, d == null ? 2 : d);
  return Math.round(n * k) / k;
}

function firstContainerWord(normName) {
  return String(normName || "").toLowerCase();
}

(async () => {
  const cfgRaw = await cached("tdev-maps-config.json",
    "https://raw.githubusercontent.com/the-hideout/tarkov-dev/main/src/data/maps.json");
  const cfg = JSON.parse(cfgRaw);
  const projByNorm = {};
  for (const g of cfg) for (const m of g.maps || []) {
    if (m.projection !== "interactive") continue;
    projByNorm[g.normalizedName] = m;
  }

  const fullRaw = await cached("tdev-maps-full.json", "https://json.tarkov.dev/regular/maps");
  const tasksRaw = await cached("tdev-tasks.json", "https://json.tarkov.dev/regular/tasks");
  const tasksRuRaw = await cached("tdev-tasks-ru2.json", "https://json.tarkov.dev/regular/tasks_ru");
  const tradersRuRaw = await cached("tdev-traders-ru.json", "https://json.tarkov.dev/regular/traders_ru");
  const tasks = JSON.parse(tasksRaw).data.tasks || {};
  const tasksRu = JSON.parse(tasksRuRaw).data || {};
  const tradersRu = JSON.parse(tradersRuRaw).data || {};
  const itemsRuRaw = await cached("tdev-items-ru.json", "https://json.tarkov.dev/regular/items_ru");
  const itemsRu = JSON.parse(itemsRuRaw).data || {};
  const apiMaps = Object.values(JSON.parse(fullRaw).data.maps);
  const apiByNorm = {};
  for (const m of apiMaps) apiByNorm[m.normalizedName] = m;

  const out = { generatedAt: new Date().toISOString(), source: "tarkov.dev", maps: {}, quests: {}, transitNames: {} };
  const idToNorm = {};
  const normToRu = {};
  for (const m of apiMaps) idToNorm[m.id] = m.normalizedName;
  const normToId = {};
  for (const spec of MAPS) { normToRu[spec.norm] = spec.ru; normToId[spec.norm] = spec.id; }
  // Варианты карт (ночь, 21+, тёмная Лаборатория) — в переходах показываем базовую карту.
  const VARIANT_RU = {
    "night-factory": "Завод", "ground-zero-21": "Эпицентр",
    "ground-zero-tutorial": "Эпицентр", "the-lab-dark": "Лаборатория"
  };

  for (const spec of MAPS) {
    const proj = projByNorm[spec.norm];
    const api = apiByNorm[spec.norm];
    if (!proj || !api) {
      console.log("ПРОПУСК", spec.id, "| proj:", !!proj, "| api:", !!api);
      continue;
    }
    if (!spec.svg) {
      console.log("нет SVG", spec.id, "- данные есть, карта пока не нужна");
    }

    const entry = {
      id: spec.id,
      name: spec.ru,
      normalizedName: spec.norm,
      svgFile: spec.svg,
      svgLayer: proj.svgLayer || "Ground_Level",
      raidDuration: api.raidDuration,
      players: api.players,
      minLevel: api.minPlayerLevel,
      maxLevel: api.maxPlayerLevel,
      proj: {
        transform: proj.transform,
        rotation: proj.coordinateRotation || 0,
        bounds: proj.bounds
      },
      labels: (proj.labels || []).map(l => ({
        x: l.position[0], z: l.position[1], text: l.text,
        size: l.size || null, rotation: l.rotation ? Number(l.rotation) : 0
      })),
      layers: (proj.layers || []).map(l => ({ name: l.name, svgLayer: l.svgLayer || null })),
      layersExtents: [],
      containers: [],
      looseLoot: [],
      extracts: [],
      transits: [],
      spawns: [],
      bosses: [],
      hazards: [],
      locks: [],
      switches: [],
      stationaryWeapons: [],
      btrStops: []
    };

    // этажи и их зоны (для правильного выбора слоя по высоте)
    for (const l of (proj.layers || [])) {
      for (const ex of (l.extents || [])) {
        entry.layersExtents.push({
          layer: l.svgLayer || l.name,
          height: ex.height,
          zones: (ex.bounds || []).map(b => ({ a: b[0], b: b[1], name: b[2] || null }))
        });
      }
    }

    for (const c of api.lootContainers || []) {
      entry.containers.push({ t: c.lootContainer, x: round(c.position.x), y: round(c.position.y, 1), z: round(c.position.z) });
    }
    for (const c of api.lootLoose || []) {
      entry.looseLoot.push({ x: round(c.position.x), y: round(c.position.y, 1), z: round(c.position.z), items: c.items || [] });
    }
    for (const e of api.extracts || []) {
      entry.extracts.push({
        id: e.id, name: e.name, faction: e.faction || "shared",
        x: round(e.position.x), y: round(e.position.y, 1), z: round(e.position.z),
        outline: (e.outline || []).map(p => [round(p.x), round(p.z)]),
        top: e.top != null ? round(e.top, 1) : null,
        bottom: e.bottom != null ? round(e.bottom, 1) : null,
        switches: (e.switches || []).map(x => (x && x.id) || x).filter(Boolean),
        switch: e.switch ? ((e.switch && e.switch.id) || e.switch) : null
      });
    }
    for (const t of api.transits || []) {
      const targetNorm = idToNorm[t.map] || null;
      if (targetNorm) out.transitNames[t.map] = normToRu[targetNorm] || VARIANT_RU[targetNorm] || targetNorm;
      entry.transits.push({
        id: t.id, map: t.map, x: round(t.position.x), y: round(t.position.y, 1), z: round(t.position.z),
        outline: (t.outline || []).map(p => [round(p.x), round(p.z)])
      });
    }
    for (const s of api.spawns || []) {
      entry.spawns.push({
        x: round(s.position.x), y: round(s.position.y, 1), z: round(s.position.z),
        cats: s.categories || [], sides: s.sides || []
      });
    }
    for (const b of api.bosses || []) {
      const pts = [];
      for (const loc of (b.spawnLocations || [])) {
        for (const p of (loc.positions || [])) pts.push([round(p.x), round(p.z)]);
      }
      entry.bosses.push({ chance: b.spawnChance, points: pts });
    }
    for (const h of api.hazards || []) {
      entry.hazards.push({
        type: h.hazardType, name: h.name,
        x: round(h.position.x), y: round(h.position.y, 1), z: round(h.position.z),
        outline: (h.outline || []).map(p => [round(p.x), round(p.z)])
      });
    }
    for (const l of api.locks || []) {
      entry.locks.push({
        type: l.lockType, key: l.key, needsPower: !!l.needsPower,
        keyName: l.key ? (itemsRu[l.key + ' Name'] || null) : null,
        x: round(l.position.x), y: round(l.position.y, 1), z: round(l.position.z)
      });
    }
    for (const s of api.switches || []) {
      const labels = entry.labels || [];
      let best = null, bestD = Infinity;
      for (const lb of labels) {
        const d = Math.hypot((lb.x || 0) - s.position.x, (lb.z || 0) - s.position.z);
        if (d < bestD) { bestD = d; best = lb; }
      }
      entry.switches.push({
        id: s.id, name: s.name, type: s.switchType,
        place: best ? best.text : null,
        x: round(s.position.x), y: round(s.position.y, 1), z: round(s.position.z)
      });
    }
    for (const s of api.stationaryWeapons || []) {
      entry.stationaryWeapons.push({ id: s.stationaryWeapon, x: round(s.position.x), y: round(s.position.y, 1), z: round(s.position.z) });
    }
    for (const b of api.btrStops || []) {
      entry.btrStops.push({ name: b.name || null, x: round(b.x), y: round(b.y, 1), z: round(b.z) });
    }

    out.maps[spec.id] = entry;
    console.log(spec.id, "| метки:", entry.containers.length + entry.extracts.length + entry.spawns.length +
      " | лут:", entry.containers.length, "| выходы:", entry.extracts.length, "| спавны:", entry.spawns.length,
      "| опасности:", entry.hazards.length, "| замки:", entry.locks.length, "| подписи:", entry.labels.length);
  }

  // Карты-варианты используют ту же проекцию и геометрию (ночь на Заводе,
  // обучалка и 21+ на Эпицентре, тёмная Лаборатория). Их точки добавляем в
  // базовую карту, иначе сотни точек лута просто теряются.
  const VARIANTS = [
    { norm: 'night-factory', into: 'factory' },
    { norm: 'ground-zero-21', into: 'groundzero' },
    { norm: 'ground-zero-tutorial', into: 'groundzero' },
    { norm: 'the-lab-dark', into: 'lab' }
  ];
  const sig = (o) => JSON.stringify(o);
  for (const v of VARIANTS) {
    const api = apiByNorm[v.norm];
    const entry = out.maps[v.into];
    if (!api || !entry) { console.log('вариант', v.norm, ': нет данных, пропуск'); continue; }
    const seen = new Set(entry.containers.map(sig));
    let added = 0;
    for (const c of api.lootLoose || []) {
      entry.looseLoot.push({ x: round(c.position.x), y: round(c.position.y, 1), z: round(c.position.z), items: c.items || [] });
      added++;
    }
    for (const c of api.lootContainers || []) {
      const item = { t: c.lootContainer, x: round(c.position.x), y: round(c.position.y, 1), z: round(c.position.z) };
      if (seen.has(sig(item))) continue;
      seen.add(sig(item));
      entry.containers.push(item);
      added++;
    }
    const pushUnique = (arr, keyFn, obj) => {
      const set = new Set(arr.map(keyFn));
      if (set.has(keyFn(obj))) return false;
      arr.push(obj);
      return true;
    };
    for (const e of api.extracts || []) {
      const obj = { id: e.id, name: e.name, faction: e.faction || 'shared', x: round(e.position.x), y: round(e.position.y, 1), z: round(e.position.z), outline: (e.outline || []).map(p2 => [round(p2.x), round(p2.z)]), top: e.top != null ? round(e.top, 1) : null, bottom: e.bottom != null ? round(e.bottom, 1) : null };
      if (pushUnique(entry.extracts, (o) => o.id + '|' + o.x + '|' + o.z, obj)) added++;
    }
    for (const s2 of api.spawns || []) {
      const obj = { x: round(s2.position.x), y: round(s2.position.y, 1), z: round(s2.position.z), cats: s2.categories || [], sides: s2.sides || [] };
      if (pushUnique(entry.spawns, (o) => o.x + '|' + o.z + '|' + (o.cats || []).join(','), obj)) added++;
    }
    for (const h of api.hazards || []) {
      const obj = { type: h.hazardType, name: h.name, x: round(h.position.x), y: round(h.position.y, 1), z: round(h.position.z), outline: (h.outline || []).map(p2 => [round(p2.x), round(p2.z)]) };
      if (pushUnique(entry.hazards, (o) => o.type + '|' + o.x + '|' + o.z, obj)) added++;
    }
    console.log('вариант', v.norm, '→', v.into, ':', added, 'точек');
  }

  // Зоны заданий: карточки целей с координатами по картам
  for (const tid of Object.keys(tasks)) {
    const t = tasks[tid];
    const tName = tasksRu[tid + ' name'] || t.normalizedName || tid;
    const trader = t.trader ? (tradersRu[t.trader + ' Nickname'] || '') : '';
    for (const o of t.objectives || []) {
      const zones = o.zones || [];
      for (const z of zones) {
        const norm = idToNorm[z.map];
        if (!norm) continue;
        const appId = normToId[norm] || norm;
        const bucket = (out.quests[appId] = out.quests[appId] || {});
        const rec = (bucket[o.id] = bucket[o.id] || {
          id: tid, name: tName, trader, level: t.minPlayerLevel || 0, type: o.type || '', points: []
        });
        rec.points.push({
          x: round(z.position.x), y: round(z.position.y, 1), z: round(z.position.z),
          outline: (z.outline || []).map(pt => [round(pt.x), round(pt.z)])
        });
      }
    }
  }
  console.log('заданий с зонами на картах:', Object.keys(out.quests).length, 'карт');

  // иконки: проверяем, что файлы на месте
  const markerDir = path.join(ROOT, "assets", "markers");
  const missing = [];
  for (const k in MARKER_FILES) {
    if (!fs.existsSync(path.join(markerDir, MARKER_FILES[k]))) missing.push(MARKER_FILES[k]);
  }
  out.markerIcons = MARKER_FILES;
  console.log("\nиконок:", Object.keys(MARKER_FILES).length, "| нет файлов:", missing.length, missing.join(", "));

  fs.writeFileSync(path.join(DATA, "maps-full.json"), JSON.stringify(out));
  console.log("записано data/maps-full.json:", (fs.statSync(path.join(DATA, "maps-full.json")).size / 1024).toFixed(0), "КБ");
})();
