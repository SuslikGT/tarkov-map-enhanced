// Сборка полного датасета заданий: названия, торговцы, уровни лояльности, зоны на картах.
const fs = require("fs");
const path = require("path");
const PROJ = "B:\\SuslikGT Creat Porgram\\Tarkov SusliKGT Program";
const C = path.join(PROJ, "data", ".cache");

const T = JSON.parse(fs.readFileSync(path.join(C, "tdev-tasks-ru.json"), "utf8")).data.tasks;
const TR = JSON.parse(fs.readFileSync(path.join(C, "tdev-traders.json"), "utf8")).data;
const mapsFull = JSON.parse(fs.readFileSync(path.join(PROJ, "data", "maps-full.json"), "utf8"));
const apiMaps = JSON.parse(fs.readFileSync(path.join(C, "tdev-maps-full.json"), "utf8")).data.maps;

// id карты tarkov.dev -> наш ключ
const byApiId = {};
for (const m of Object.values(apiMaps)) {
  const ours = Object.entries(mapsFull.maps).find(([, v]) => v.normalizedName === m.normalizedName);
  if (ours) byApiId[m.id] = ours[0];
}

const TRADER_RU = {
  prapor: "Прапор", therapist: "Терапевт", fence: "Барахольщик", skier: "Лыжник",
  peacekeeper: "Миротворец", mechanic: "Механик", ragman: "Барахольщик-2", jaeger: "Егерь",
  lightkeeper: "Смотритель", ref: "Реф", "btr-driver": "Водитель БТР",
  taran: "Таран", "radio-station": "Радиостанция", "mr-kerman": "Мистер Керман",
  voevoda: "Воевода", survivor: "Выживший"
};

const NAMED = {
  "first-in-line": "Первый в очереди", "shooting-cans": "Стрельба по баночкам",
  "burning-rubber": "По коням", "saving-the-mole": "Спасение крота",
  "aid-stations": "Перевалочные пункты", "health-care-privacy-part-2": "Врачебная тайна. Часть 2",
  "population-census": "Перепись населения", "all-is-revealed": "Всё раскрыто"
};

function traderInfo(id) {
  const t = TR[id];
  if (!t) return { id, name: "Неизвестный торговец", norm: "" };
  const norm = t.normalizedName || "";
  return { id, name: TRADER_RU[norm] || t.name || norm || "Торговец", norm };
}

function niceName(norm, raw) {
  if (NAMED[norm]) return NAMED[norm];
  if (raw && !/^[a-f0-9]{20,}\s+name$/i.test(raw)) return raw;
  // fallback: normalizedName -> читаемый вид
  return String(norm || "").split("-").map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

const out = [];
const questsByMap = {};

for (const t of Object.values(T)) {
  const trader = traderInfo(t.trader);
  const name = niceName(t.normalizedName, t.name);
  const task = {
    id: t.id,
    code: t.normalizedName,
    name,
    trader: trader.name,
    traderNorm: trader.norm,
    level: t.minPlayerLevel || 0,
    kappa: !!t.kappaRequired,
    lightkeeper: !!t.lightkeeperRequired,
    wiki: t.wikiLink || null,
    objectives: []
  };

  for (const o of (t.objectives || [])) {
    for (const z of (o.zones || [])) {
      const mapKey = byApiId[z.map];
      if (!mapKey) continue;
      const pt = {
        type: o.type || "visit",
        x: Math.round(z.position.x * 100) / 100,
        y: Math.round((z.position.y || 0) * 100) / 100,
        z: Math.round(z.position.z * 100) / 100,
        outline: (z.outline || []).map(p => [Math.round(p.x * 100) / 100, Math.round(p.z * 100) / 100])
      };
      task.objectives.push({ map: mapKey, ...pt });

      const bucket = questsByMap[mapKey] || (questsByMap[mapKey] = []);
      const existing = bucket.find(q => q.id === t.id);
      if (existing) existing.points.push(pt);
      else bucket.push({ id: t.id, code: t.normalizedName, name, trader: trader.name, level: task.level, points: [pt] });
    }
  }
  out.push(task);
}

out.sort((a, b) => (a.level - b.level) || a.trader.localeCompare(b.trader) || a.name.localeCompare(b.name));

mapsFull.quests = questsByMap;
mapsFull.tasks = out;

fs.writeFileSync(path.join(PROJ, "data", "maps-full.json"), JSON.stringify(mapsFull));
fs.writeFileSync(path.join(PROJ, "data", "tasks.json"), JSON.stringify(out, null, 0));

console.log("задач:", out.length);
console.log("с зонами на картах:", out.filter(t => t.objectives.length).length);
console.log("карт с заданиями:", Object.keys(questsByMap).length);
const levels = {};
out.forEach(t => { levels[t.level] = (levels[t.level] || 0) + 1; });
console.log("уровни:", Object.keys(levels).slice(0, 12).join(", "));
console.log("примеры:", out.slice(0, 5).map(t => `${t.name} (${t.trader}, LL${t.level})`).join(" | "));
