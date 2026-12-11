// Собирает задания: русские названия, описания, прохождение, скриншоты
// В список попадают только задания, для которых есть данные в источниках.
const fs = require("fs");

const norm = s => String(s || "").toLowerCase().replace(/[’'`]/g, "").replace(/[^a-zа-я0-9]+/gi, " ").trim();
const wikiKey = u => String(u || "").toLowerCase().replace(/^https?:\/\/[^/]+\/wiki\//, "").replace(/[_-]+/g, " ").replace(/[^a-z0-9 ]/g, "").trim();

const oursRaw = JSON.parse(fs.readFileSync("data/tasks.json", "utf8"));
const ourList = oursRaw.tasks || oursRaw;
const tracker = JSON.parse(fs.readFileSync("data/.cache/tracker-quests.json", "utf8"));
const trList = Array.isArray(tracker) ? tracker : (tracker.tasks || tracker.quests || []);
const help = JSON.parse(fs.readFileSync("data/.cache/help-quests2.json", "utf8"));

const trById = new Map(), trByWiki = new Map(), trByTitle = new Map();
for (const t of trList) {
  if (t.gameId) trById.set(String(t.gameId), t);
  if (t.wiki) trByWiki.set(wikiKey(t.wiki), t);
  if (t.title) trByTitle.set(norm(t.title), t);
}

const helpByName = new Map();
for (const h of Object.values(help)) {
  if (h.name) helpByName.set(norm(h.name), h);
}

function cleanObjective(text) {
  return String(text || "")
    .replace(/^Цели квеста\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

// мусорные абзацы из блока прохождения
function cleanGuide(list) {
  return (list || [])
    .map(x => String(x || "").trim())
    .filter(x => x && !/Информация устарела|Напишите нам в Telegram|проверим!$/i.test(x));
}

const out = [];
let dropped = 0;

for (const t of ourList) {
  let tr = trById.get(String(t.id));
  if (!tr && t.wiki) tr = trByWiki.get(wikiKey(t.wiki));
  if (!tr) tr = trByTitle.get(norm(t.name));

  const nameRu = (tr && tr.locales && tr.locales.ru) || null;
  const h = nameRu ? helpByName.get(norm(nameRu)) : null;

  const guide = h ? cleanGuide(h.guide) : [];
  const objectives = h && h.objectives ? h.objectives.map(cleanObjective).filter(Boolean) : [];
  const images = h && h.images ? h.images.slice(0, 6) : [];
  const description = h && h.description ? h.description : null;

  // «левые» задания: нет ни названия, ни описания, ни целей, ни прохождения
  if (!nameRu && !description && !objectives.length && !guide.length) {
    dropped++;
    continue;
  }

  out.push({
    id: t.id,
    code: t.code,
    name: t.name,
    nameRu,
    trader: t.trader,
    traderNorm: t.traderNorm,
    level: t.level,
    kappa: !!t.kappa,
    lightkeeper: !!t.lightkeeper,
    wiki: t.wiki,
    slug: h ? h.slug : null,
    description,
    guide,
    objectives,
    rewards: h && h.rewards ? h.rewards : [],
    images
  });
}

// сортировка по торговцу и уровню для стабильного списка
out.sort((a, b) => (a.trader || "").localeCompare(b.trader || "", "ru")
  || (a.level - b.level)
  || (a.nameRu || a.name).localeCompare(b.nameRu || b.name, "ru"));

fs.writeFileSync("data/tasks-full.json", JSON.stringify({ generatedAt: new Date().toISOString(), tasks: out }, null, 1), "utf8");

const withGuide = out.filter(x => x.guide.length).length;
const withImages = out.filter(x => x.images.length).length;
const withObj = out.filter(x => x.objectives.length).length;

console.log("оставлено заданий:", out.length, "| убрано пустых:", dropped);
console.log("с русским названием:", out.filter(x => x.nameRu).length);
console.log("с прохождением:", withGuide, "| с целями:", withObj, "| со скриншотами:", withImages);
console.log("пример:", JSON.stringify(out.find(x => x.nameRu && x.images.length), null, 1).slice(0, 700));
