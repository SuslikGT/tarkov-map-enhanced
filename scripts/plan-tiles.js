const { app, BrowserWindow, session } = require("electron");
const fs = require("fs");
const path = require("path");

const ROOT = "B:\\SuslikGT Creat Porgram\\Tarkov SusliKGT Program";
const OUT = path.join(ROOT, "assets", "tiles");

app.whenReady().then(async () => {
  session.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: ["https://assets.tarkov.dev/*"] },
    (d, cb) => {
      d.requestHeaders["Referer"] = "https://tarkov.dev/";
      cb({ requestHeaders: d.requestHeaders });
    }
  );

  const w = new BrowserWindow({ width: 800, height: 600, show: false });
  await w.loadURL("about:blank");

  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, "data", ".cache", "tdev-maps-config.json"), "utf8"));
  const mapsFull = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "maps-full.json"), "utf8"));

  const jobs = [];
  for (const g of cfg) {
    const m = g.maps.find(x => x.projection === "interactive");
    if (!m || !m.tilePath) continue;
    const ours = Object.entries(mapsFull.maps).find(([, v]) => v.normalizedName === g.normalizedName);
    if (!ours) continue;
    const id = ours[0];
    const layers = [{ name: "main", tile: m.tilePath }];
    for (const l of (m.layers || [])) {
      if (l.tilePath) layers.push({ name: l.svgLayer || l.name, tile: l.tilePath });
    }
    jobs.push({ id, norm: g.normalizedName, minZoom: m.minZoom || 2, maxZoom: m.maxZoom || 6, layers });
  }

  console.log("PLAN " + JSON.stringify(jobs.map(j => ({ id: j.id, z: j.minZoom + "-" + j.maxZoom, layers: j.layers.length }))));
  fs.writeFileSync(path.join(OUT, "..", "tiles-plan.json"), JSON.stringify(jobs, null, 1));
  process.exit(0);
});
