const { app, BrowserWindow } = require("electron");
const fs = require("fs");
const path = require("path");
const PROJ = "B:\\SuslikGT Creat Porgram\\Tarkov SusliKGT Program";
const CACHE = path.join(PROJ, "data", ".cache");

app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: 800, height: 600, show: false });
  await w.loadURL("https://tarkov.dev/");
  await new Promise(r => setTimeout(r, 3000));

  const fetchJson = async (p) => {
    const res = await w.webContents.executeJavaScript(`(async () => {
      const r = await fetch('https://json.tarkov.dev/regular/${p}');
      if (!r.ok) return { err: r.status };
      return { data: await r.text() };
    })()`).catch(e => ({ err: e.message }));
    return res;
  };

  for (const [name, p] of [["tdev-mobs.json", "mobs"], ["tdev-traders.json", "traders"], ["tdev-tasks-ru.json", "tasks?lang=ru"]]) {
    const r = await fetchJson(p);
    if (r && r.data) {
      fs.writeFileSync(path.join(CACHE, name), r.data);
      console.log(name, "OK", r.data.length);
    } else {
      console.log(name, "FAIL", JSON.stringify(r).slice(0, 120));
    }
  }
  process.exit(0);
});
