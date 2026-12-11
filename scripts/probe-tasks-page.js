const { app, BrowserWindow } = require("electron");
const fs = require("fs");
const path = require("path");
const PROJ = "B:\\SuslikGT Creat Porgram\\Tarkov SusliKGT Program";
const C = path.join(PROJ, "data", ".cache");

// Ищем переводы задач у локализатора tarkov.dev (проект ведёт переводы в crowdin → json)
app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: 900, height: 700, show: false });
  await w.loadURL("https://tarkov.dev/tasks");
  await new Promise(r => setTimeout(r, 8000));

  const res = await w.webContents.executeJavaScript(`(async () => {
    const out = {};
    // 1) что реально грузит страница задач
    const names = performance.getEntriesByType('resource').map(e => e.name);
    out.jsonish = names.filter(n => /\\.json/i.test(n)).slice(0, 25);
    out.apiCalls = names.filter(n => /api\\.|graphql/.test(n)).slice(0, 10);
    // 2) есть ли русские названия в DOM
    const h1 = document.querySelector('h1');
    out.title = h1 ? h1.textContent.trim() : null;
    const rows = [...document.querySelectorAll('a[href*="/task/"]')].slice(0, 6).map(a => a.textContent.trim());
    out.taskLinks = rows;
    // 3) пробуем graphql прямо со страницы
    try {
      const r = await fetch('https://api.tarkov.dev/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: '{ tasks(lang: ru) { id name minPlayerLevel trader { name } } }' })
      });
      const t = await r.text();
      out.gql = r.status + ' ' + t.slice(0, 200);
    } catch (e) { out.gql = 'ERR ' + e.message; }
    return out;
  })()`).catch(e => ({ err: e.message }));

  console.log("RES " + JSON.stringify(res, null, 1).slice(0, 2000));
  process.exit(0);
});
