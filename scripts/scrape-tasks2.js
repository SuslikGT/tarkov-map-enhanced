const { app, BrowserWindow } = require("electron");
const fs = require("fs");
const path = require("path");
const PROJ = "B:\\SuslikGT Creat Porgram\\Tarkov SusliKGT Program";
const C = path.join(PROJ, "data", ".cache");

// страховка: не зависаем дольше 150 секунд
setTimeout(() => { console.log("TIMEOUT"); process.exit(0); }, 150000);

app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: 1000, height: 800, show: false });
  await w.loadURL("https://tarkov.dev/tasks");
  await new Promise(r => setTimeout(r, 6000));

  for (let i = 0; i < 25; i++) {
    await w.webContents.executeJavaScript(`window.scrollBy(0, 2500)`).catch(() => {});
    await new Promise(r => setTimeout(r, 350));
  }
  await new Promise(r => setTimeout(r, 1500));

  const data = await w.webContents.executeJavaScript(`(() => {
    const rows = [...document.querySelectorAll('a[href*="/task/"]')];
    return rows.map(a => ({ href: a.getAttribute('href'), text: a.textContent.replace(/\\s+/g,' ').trim() }));
  })()`).catch(() => []);

  const uniq = {};
  for (const r of data) {
    const m = /\\/task\\/([a-zA-Z0-9-]+)/.exec(r.href || "");
    if (m && r.text) uniq[m[1]] = r.text;
  }
  console.log("ссылок:", data.length, "| уникальных:", Object.keys(uniq).length);
  fs.writeFileSync(path.join(C, "tasks-page.json"), JSON.stringify(uniq, null, 1));
  console.log("EXAMPLES", JSON.stringify(Object.entries(uniq).slice(0, 5)));
  process.exit(0);
});
