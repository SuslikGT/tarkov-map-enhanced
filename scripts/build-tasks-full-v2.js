// Каталог заданий: полный список tarkov.help с описанием, прохождением и скриншотами.
// id и уровень подтягиваются из прежнего каталога по slug, если задание там было.
const fs = require("fs");

const help = JSON.parse(fs.readFileSync("data/.cache/help-quests2.json", "utf8"));
const traderMap = JSON.parse(fs.readFileSync("data/.cache/quest-trader-map.json", "utf8"));
const old = JSON.parse(fs.readFileSync("data/tasks-full.json", "utf8")).tasks || [];

const TRADER_NAMES = {
  prapor: "Прапор", therapist: "Терапевт", fence: "Скупщик", skier: "Лыжник",
  peacemaker: "Миротворец", mechanic: "Механик", ragman: "Барахольщик", jaeger: "Егерь",
  lightkeeper: "Смотритель", ref: "Реф", btr_driver: "Водитель БТР", storyteller: "Сюжет"
};

const bySlug = new Map();
for (const t of old) if (t.slug) bySlug.set(t.slug, t);

function cleanObjective(text) {
  return String(text || "").replace(/^Цели квеста\s*/i, "").replace(/\s+/g, " ").trim();
}

const out = [];
for (const h of Object.values(help)) {
  if (!h.slug) continue;
  const o = bySlug.get(h.slug) || {};
  const traderSlug = traderMap[h.slug] || o.traderNorm || null;
  const description = h.description
    || (h.guide && h.guide.length ? h.guide[0] : null)
    || null;

  out.push({
    id: o.id || null,
    code: o.code || null,
    name: h.name,
    nameRu: h.name,
    trader: TRADER_NAMES[traderSlug] || o.trader || "—",
    traderNorm: traderSlug,
    level: typeof o.level === "number" ? o.level : 0,
    kappa: !!o.kappa,
    lightkeeper: !!o.lightkeeper,
    wiki: o.wiki || null,
    slug: h.slug,
    description,
    guide: (h.guide || []).filter(x => !/Информация устарела|Напишите нам в Telegram/i.test(x)),
    objectives: (h.objectives || []).map(cleanObjective).filter(Boolean),
    rewards: h.rewards || [],
    images: (h.images || []).slice(0, 6)
  });
}

out.sort((a, b) => (a.trader || "").localeCompare(b.trader || "", "ru")
  || (a.level - b.level)
  || (a.nameRu || "").localeCompare(b.nameRu || "", "ru"));

fs.writeFileSync("data/tasks-full.json", JSON.stringify({ generatedAt: new Date().toISOString(), tasks: out }, null, 1), "utf8");

console.log("заданий:", out.length);
console.log("с описанием:", out.filter(x => x.description).length);
console.log("с прохождением:", out.filter(x => x.guide.length).length);
console.log("с целями:", out.filter(x => x.objectives.length).length);
console.log("со скриншотами:", out.filter(x => x.images.length).length);
console.log("с id из каталога:", out.filter(x => x.id).length);
