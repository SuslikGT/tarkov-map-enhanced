const { app, net } = require("electron");
const fs = require("fs");
const path = require("path");

const ROOT = "B:\\SuslikGT Creat Porgram\\Tarkov SusliKGT Program";
const OUT = path.join(ROOT, "assets", "tiles");
const MAX_Z = Number(process.env.MAXZ || 6);

function get(url) {
  return new Promise((resolve) => {
    const req = net.request({
      method: "GET",
      url,
      headers: {
        Referer: "https://tarkov.dev/",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
        Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8"
      }
    });
    const chunks = [];
    req.on("response", r => {
      r.on("data", c => chunks.push(c));
      r.on("end", () => resolve({ status: r.statusCode, type: r.headers["content-type"], buf: Buffer.concat(chunks) }));
    });
    req.on("error", () => resolve({ status: 0, buf: Buffer.alloc(0) }));
    req.end();
  });
}

function isBlank(buf) {
  // пустые тайлы tarkov.dev весят ~200-400 байт
  return buf.length < 420;
}

app.whenReady().then(async () => {
  const plan = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "tiles-plan.json"), "utf8"));
  fs.mkdirSync(OUT, { recursive: true });

  const manifest = {};
  let totalSaved = 0, totalBytes = 0, totalTried = 0;

  for (const p of plan) {
    const zmax = Math.min(p.maxZoom, MAX_Z);
    manifest[p.id] = { minZoom: p.minZoom, maxZoom: zmax, layers: {} };

    for (const layer of p.layers) {
      manifest[p.id].layers[layer.name] = { z: {} };
      for (let z = p.minZoom; z <= zmax; z++) {
        const n = Math.pow(2, z);
        const dir = path.join(OUT, p.id, layer.name, String(z));
        fs.mkdirSync(dir, { recursive: true });

        const bounds = { minX: Infinity, maxX: -1, minY: Infinity, maxY: -1 };
        const CONC = 32;
        const coords = [];
        for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) coords.push([x, y]);

        for (let i = 0; i < coords.length; i += CONC) {
          const batch = coords.slice(i, i + CONC);
          const res = await Promise.all(batch.map(async ([x, y]) => {
            const url = layer.tile.replace("{z}", z).replace("{x}", x).replace("{y}", y);
            const r = await get(url);
            totalTried++;
            if (r.status !== 200 || !r.buf.length || isBlank(r.buf)) return null;
            fs.writeFileSync(path.join(dir, `${x}_${y}.png`), r.buf);
            totalSaved++; totalBytes += r.buf.length;
            bounds.minX = Math.min(bounds.minX, x); bounds.maxX = Math.max(bounds.maxX, x);
            bounds.minY = Math.min(bounds.minY, y); bounds.maxY = Math.max(bounds.maxY, y);
            return 1;
          }));
        }

        if (bounds.maxX >= 0) {
          manifest[p.id].layers[layer.name].z[z] = bounds;
          console.log(`${p.id}/${layer.name}/z${z}: тайлов ${totalSaved} (${(totalBytes / 1048576).toFixed(1)} МБ)`);
        } else {
          console.log(`${p.id}/${layer.name}/z${z}: пусто`);
        }
      }
    }
  }

  fs.writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify(manifest));
  console.log("ИТОГО:", totalSaved, "тайлов,", (totalBytes / 1048576).toFixed(1), "МБ, проверено", totalTried);
  process.exit(0);
});
