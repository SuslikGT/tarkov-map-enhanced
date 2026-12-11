const { app, BrowserWindow } = require("electron");
const fs = require("fs");
const path = require("path");
const PROJ = "B:\\SuslikGT Creat Porgram\\Tarkov SusliKGT Program";
const C = path.join(PROJ, "data", ".cache");

app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: 1000, height: 800, show: false });
  await w.loadURL("https://tarkov.dev/tasks");
  await new Promise(r => setTimeout(r, 10000));

  // Скроллим, чтобы подгрузились все задания
  for (let i = 0; i < 30; i++) {
    await w.webContents.executeJavaScript(`window.scrollBy(0, 3000)`);
    await new Promise(r => setTimeout(r, 400));
  }

  const data = await w.webContents.executeJavaScript(`(() => {
    const rows = [...document.querySelectorAll('a[href*="/task/"]')];
    return rows.map(a => ({ href: a.getAttribute('href'), text: a.textContent.replace(/\\s+/g,' ').trim() }));
  })()`);

  console.log("найдено ссылок:", data.length);
  console.log(JSON.stringify(data.slice(0, 8), null, 1));

  const uniq = {};
  for (const r of data) {
    const m = /\\/task\\/([a-z0-9-]+)/.exec(r.href || "");
    if (m) uniq[m[1]] = r.text;
  }
  console.log("уникальных задач:", Object.keys(uniq).length);
  fs.writeFileSync(path.join(C, "tasks-page.json"), JSON.stringify(uniq, null, 1));
  process.exit(0);
});
