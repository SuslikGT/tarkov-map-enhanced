'use strict';
// Пересборка наград заданий из открытого источника tarkov.dev.
// В data/tasks-full.json награды когда-то были спарсены со страниц и разошлись
// с игрой (например, «Навести мосты»: 140 000 ₽ вместо 126 000 ₽ + предмет).
// Здесь награды берутся из finishRewards/startRewards и experience.

const fs = require('fs');
const path = require('path');

const DATA = path.join(__dirname, '..', 'data');
const BASE = 'https://json.tarkov.dev/regular';
const CACHE = path.join(DATA, '.cache', 'stand');

const CURRENCY = {
  '5449016a4bdc2d6f028b456f': '₽',
  '5696686a4bdc2da3298b456a': '$',
  '569668774bdc2da2298b4568': '€',
  '5d235b4d86f7742e017bc88a': 'GP'
};

async function get(name) {
  const file = path.join(CACHE, name + '.json');
  if (fs.existsSync(file)) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')).data; } catch {}
  }
  const res = await fetch(BASE + '/' + name);
  if (!res.ok) throw new Error(name + ' HTTP ' + res.status);
  const text = await res.text();
  fs.mkdirSync(CACHE, { recursive: true });
  fs.writeFileSync(file, text, 'utf8');
  return JSON.parse(text).data;
}

const money = (n) => Math.round(n).toLocaleString('ru-RU') + ' ₽';

function rewardLines(task, items, itemRu, traderRu, kind) {
  const r = (kind === 'start' ? task.startRewards : task.finishRewards) || {};
  const out = [];
  if (kind === 'finish' && task.experience) out.push('EXP: +' + Number(task.experience).toLocaleString('ru-RU') + ' опыта');
  for (const s of r.traderStanding || []) {
    const name = traderRu[s.trader + ' Nickname'] || s.trader;
    out.push('REP: ' + (s.standing > 0 ? '+' : '') + String(s.standing).replace('.', ',') + ' репутации ' + name);
  }
  for (const it of r.items || []) {
    const id = it.item;
    const count = it.count || 1;
    if (CURRENCY[id]) {
      out.push(count.toLocaleString('ru-RU') + ' ' + CURRENCY[id]);
      continue;
    }
    const nm = itemRu[id + ' Name'] || (items[id] && items[id].name) || id;
    out.push(count + '× ' + nm);
  }
  for (const sk of r.skillLevelReward || []) {
    out.push('Навык: +' + sk.level + ' ' + (sk.name || sk.skill || ''));
  }
  for (const a of r.achievement || []) out.push('Достижение');
  return out;
}

(async () => {
  const [tasksD, tasksRu, itemsD, itemsRuD, tradersRuD] = await Promise.all([
    get('tasks'), get('tasks_ru'), get('items'), get('items_ru'), get('traders_ru')
  ]);
  const tasks = tasksD.tasks || {};
  const items = itemsD.items || {};

  const bySlug = {};
  for (const id of Object.keys(tasks)) {
    const t = tasks[id];
    if (t.normalizedName) bySlug[t.normalizedName] = id;
  }

  // Основное сопоставление — по русскому названию задания: слаг в каталоге
  // tarkov.help и normalizedName в tarkov.dev не совпадают.
  const norm = (v) => String(v || '')
    .replace(/[\u00AB\u00BB\u201C\u201D\u201E"']/g, '')
    .replace(/[\u00A0\u200B\u200E\u200F\u202F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

  const ruById = {};
  for (const k of Object.keys(tasksRu)) {
    const m = k.match(/^([a-f0-9]{24}) name$/);
    if (m) ruById[m[1]] = tasksRu[k];
  }
  const byName = {};
  for (const id of Object.keys(ruById)) byName[norm(ruById[id])] = id;

  const file = path.join(DATA, 'tasks-full.json');
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  let matched = 0, changed = 0, unmatched = [];

  for (const t of doc.tasks || []) {
    let id = byName[norm(t.name)] || null;
    if (!id && t.slug) id = bySlug[t.slug] || null;
    if (!id || !tasks[id]) { unmatched.push(t.name); continue; }
    matched++;
    const src = tasks[id];
    const finish = rewardLines(src, items, itemsRuD, tradersRuD, 'finish');
    if (finish.length && JSON.stringify(finish) !== JSON.stringify(t.rewards)) {
      t.rewards = finish;
      changed++;
    }
    t.taskId = id;
    if (!t.level && src.minPlayerLevel) t.level = src.minPlayerLevel;
  }

  fs.writeFileSync(file, JSON.stringify(doc, null, 1), 'utf8');
  console.log('заданий:', (doc.tasks || []).length, '| сопоставлено:', matched, '| награды обновлены:', changed, '| без пары:', unmatched.length);
  if (unmatched.length) console.log('примеры без пары:', unmatched.slice(0, 5).join(' | '));
  const sample = (doc.tasks || []).find((x) => x.name === 'Навести мосты');
  console.log('Навести мосты:', JSON.stringify(sample && sample.rewards));
})().catch((e) => { console.error('ОШИБКА:', e.message); process.exit(1); });
