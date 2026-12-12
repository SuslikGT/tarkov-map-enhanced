'use strict';
// Скачивание иконок предметов из открытого CDN tarkov.dev в assets/items.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const ITEMS = path.join(ROOT, 'data', 'stand-items.json');
const DIR = path.join(ROOT, 'assets', 'items');
const CONCURRENCY = 12;

fs.mkdirSync(DIR, { recursive: true });

const items = JSON.parse(fs.readFileSync(ITEMS, 'utf8')).items;
const ids = Object.keys(items);
let done = 0;
let ok = 0;
let fail = 0;
const failed = [];

async function one(id) {
  const file = path.join(DIR, id + '.webp');
  if (fs.existsSync(file) && fs.statSync(file).size > 200) { ok++; done++; return; }
  const url = 'https://assets.tarkov.dev/' + id + '-icon.webp';
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(String(res.status));
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 100) throw new Error('too small');
      fs.writeFileSync(file, buf);
      ok++;
      break;
    } catch (e) {
      if (attempt === 2) { fail++; failed.push(id + ' ' + e.message); }
      else await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
  }
  done++;
  if (done % 250 === 0) console.log('прогресс', done + '/' + ids.length, 'ok', ok, 'fail', fail);
}

(async () => {
  let i = 0;
  const workers = Array.from({ length: CONCURRENCY }, async () => {
    while (i < ids.length) {
      const id = ids[i++];
      await one(id);
    }
  });
  await Promise.all(workers);
  fs.writeFileSync(path.join(DIR, '_report.json'), JSON.stringify({
    total: ids.length, ok, fail, failed: failed.slice(0, 200), at: new Date().toISOString()
  }, null, 1), 'utf8');
  console.log('ГОТОВО: иконок', ok, 'из', ids.length, '| ошибок', fail);
})();
