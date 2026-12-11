const { app, BrowserWindow } = require("electron");
const fs = require("fs");
const path = require("path");
const PROJ = "B:\\SuslikGT Creat Porgram\\Tarkov SusliKGT Program";
const CACHE = path.join(PROJ, "data", ".cache");

app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: 800, height: 600, show: false });
  await w.loadURL("https://tarkov.dev/tasks");
  await new Promise(r => setTimeout(r, 6000));

  const r = await w.webContents.executeJavaScript(`(async () => {
    // ищем в загруженных ресурсах файлы переводов задач
    const entries = performance.getEntriesByType('resource').map(e => e.name);
    const loc = entries.filter(n => /\\.json/.test(n) && /(ru|task|locale|i18n)/i.test(n));
    return { total: entries.length, loc: loc.slice(0, 20) };
  })()`).catch(e => ({ err: e.message }));
  console.log("RES " + JSON.stringify(r));

  const tr = await w.webContents.executeJavaScript(`(async () => {
    // пробуем прямые адреса переводов задач
    const urls = [
      'https://raw.githubusercontent.com/the-hideout/tarkov-dev/main/src/translations/ru/tasks.json',
      'https://raw.githubusercontent.com/the-hideout/tarkov-dev/main/src/translations/en/tasks.json'
    ];
    const out = [];
    for (const u of urls) {
      try { const r = await fetch(u); out.push(u.split('/').pop() + ' ' + r.status + ' ' + (r.ok ? (await r.text()).length : '')); }
      catch (e) { out.push(u + ' ERR'); }
    }
    return out;
  })()`).catch(e => [e.message]);
  console.log("TR " + JSON.stringify(tr));
  process.exit(0);
});
