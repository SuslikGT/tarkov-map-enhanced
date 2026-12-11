// Разбор страницы задания tarkov.help
function decode(s) {
  return String(s || "")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function section(html, name) {
  const start = html.indexOf('data-section="' + name + '"');
  if (start < 0) return "";
  const next = html.indexOf('data-section=', start + 20);
  return html.slice(start, next > 0 ? next : Math.min(html.length, start + 20000));
}

function parseQuestHtml(html, slug) {
  const out = {
    slug, name: null, description: null, guide: [], objectives: [], rewards: [],
    images: [], trader: null, traderName: null, previous: null, next: null, level: null
  };

  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "";
  out.name = decode(title.replace(/\s*\|\s*Тарков\s*$/i, "")) || null;

  const desc = html.match(/<meta name="description" content="([^"]*)"/i);
  if (desc) out.description = decode(desc[1]);

  const tr = html.match(/href="\/ru\/trader\/([a-z-]+)\/quests"[^>]*>([^<]+)</i);
  if (tr) { out.trader = tr[1]; out.traderName = decode(tr[2]); }

  // прохождение: «Как выполнить квест?»
  const guideBlock = section(html, "guide");
  if (guideBlock) {
    const paras = [...guideBlock.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)];
    for (const p of paras) {
      const txt = decode(p[1]);
      if (txt && txt.length > 2 && !/^Как выполнить квест\??$/i.test(txt)) out.guide.push(txt);
    }
    if (!out.guide.length) {
      const txt = decode((guideBlock.match(/QuestGuide_content[^>]*>([\s\S]*?)<\/div>/) || [])[1] || "");
      if (txt) out.guide.push(txt);
    }
  }

  // цели
  const objBlock = section(html, "objectives");
  if (objBlock) {
    const goals = [...objBlock.matchAll(/QuestObjectives_goal[^>]*>([\s\S]*?)<\/div>/g)];
    for (const g of goals) {
      const txt = decode(g[1]);
      if (txt) out.objectives.push(txt);
    }
  }

  // награды
  const rwBlock = section(html, "rewards");
  if (rwBlock) {
    const rows = [...rwBlock.matchAll(/QuestRewards_rewardString[^>]*>([\s\S]*?)<\/div>/g)];
    for (const row of rows) {
      const txt = decode(row[1]);
      if (txt) out.rewards.push(txt);
    }
  }

  // скриншоты: только картинки с CDN, без иконок и логотипов
  const imgs = [...html.matchAll(/<img[^>]+src="([^"]+)"/g)].map(m => m[1]);
  const seen = new Set();
  for (const src of imgs) {
    if (!/cdn\.tarkov\.help\//.test(src)) continue;
    if (/\/icons?\/|\/logo\/|\.svg(\?|$)/i.test(src)) continue;
    if (/features\//.test(src)) continue;
    if (seen.has(src)) continue;
    seen.add(src);
    out.images.push(src);
  }

  const prev = html.match(/data-variant="previous"[^>]*href="\/ru\/quest\/([^"]+)"/i);
  if (prev) out.previous = prev[1];
  const next = html.match(/data-variant="next"[^>]*href="\/ru\/quest\/([^"]+)"/i);
  if (next) out.next = next[1];

  const lvl = html.match(/Уровень\s*(?:игрока)?\s*[:\-]?\s*(\d{1,2})/i);
  if (lvl) out.level = parseInt(lvl[1], 10);

  return out;
}

module.exports = { parseQuestHtml, decode };
