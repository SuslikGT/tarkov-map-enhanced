const { app, BrowserWindow } = require("electron");
const fs = require("fs");
const path = require("path");
const PROJ = "B:\\SuslikGT Creat Porgram\\Tarkov SusliKGT Program";
const CACHE = path.join(PROJ, "data", ".cache");

app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: 800, height: 600, show: false });
  await w.loadURL("https://tarkov.dev/");
  await new Promise(r => setTimeout(r, 3000));

  const r = await w.webContents.executeJavaScript(`(async () => {
    const out = {};
    for (const [k, p] of [['mobs','mobs'],['items','items'],['lang','lang/en']]) {
      try {
        const res = await fetch('https://json.tarkov.dev/' + p);
        out[k] = res.status + ' ' + (await res.text()).length;
      } catch (e) { out[k] = 'ERR ' + e.message; }
    }
    return out;
  })()`).catch(e => ({ err: e.message }));
  console.log("PROBE " + JSON.stringify(r));
  process.exit(0);
});
