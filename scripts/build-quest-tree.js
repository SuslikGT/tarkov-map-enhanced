// Строит дерево заданий по торговцам из данных tarkov.help
const fs = require("fs");

const help = JSON.parse(fs.readFileSync("data/.cache/help-quests2.json", "utf8"));
const traderMap = JSON.parse(fs.readFileSync("data/.cache/quest-trader-map.json", "utf8"));
const tasksFull = JSON.parse(fs.readFileSync("data/tasks-full.json", "utf8"));
const fullList = tasksFull.tasks || [];

const TRADER_NAMES = {
  prapor: "Прапор", therapist: "Терапевт", fence: "Скупщик", skier: "Лыжник",
  peacemaker: "Миротворец", mechanic: "Механик", ragman: "Барахольщик", jaeger: "Егерь",
  lightkeeper: "Смотритель", ref: "Реф", btr_driver: "Водитель БТР", storyteller: "Сюжет"
};
const TRADER_ORDER = ["prapor", "therapist", "skier", "peacemaker", "mechanic", "ragman",
  "jaeger", "lightkeeper", "ref", "fence", "btr_driver", "storyteller"];

// id из полного списка заданий по slug
const idBySlug = new Map();
for (const t of fullList) if (t.slug) idBySlug.set(t.slug, t.id);

const nodes = {};
for (const q of Object.values(help)) {
  if (!q.slug) continue;
  nodes[q.slug] = {
    slug: q.slug,
    name: q.name,
    id: idBySlug.get(q.slug) || null,
    trader: traderMap[q.slug] || null,
    parent: q.previous || null,
    children: [],
    goals: (q.objectives || []).length,
    description: q.description || null,
    guide: q.guide || [],
    objectives: q.objectives || [],
    rewards: q.rewards || [],
    images: (q.images || []).slice(0, 4)
  };
}

// дети по previous
for (const n of Object.values(nodes)) {
  if (n.parent && nodes[n.parent]) nodes[n.parent].children.push(n.slug);
  else n.parent = null;
}

const traders = [];
for (const slug of TRADER_ORDER) {
  const list = Object.values(nodes).filter(n => n.trader === slug);
  if (!list.length) continue;
  const roots = list.filter(n => !n.parent).map(n => n.slug);
  // если у торговца нет корня (все в цепи чужого корня) — берём минимальные по глубине
  if (!roots.length) {
    for (const n of list) {
      let depth = 0, cur = n;
      while (cur && cur.parent && nodes[cur.parent] && depth < 50) { cur = nodes[cur.parent]; depth++; }
      n._depth = depth;
    }
    const min = Math.min(...list.map(n => n._depth));
    roots.push(...list.filter(n => n._depth === min).map(n => n.slug));
  }
  traders.push({ slug, name: TRADER_NAMES[slug] || slug, roots, count: list.length });
}

const out = {
  generatedAt: new Date().toISOString(),
  nodes,
  traders
};
fs.writeFileSync("data/quest-tree.json", JSON.stringify(out), "utf8");

const totalNodes = Object.keys(nodes).length;
console.log("узлов:", totalNodes);
console.log("торговцев:", traders.length);
for (const t of traders) console.log(" ", t.name, "—", t.count, "заданий, корней:", t.roots.length);
console.log("с id из списка:", Object.values(nodes).filter(n => n.id).length);
