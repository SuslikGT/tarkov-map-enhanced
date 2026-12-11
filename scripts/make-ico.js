const { app, BrowserWindow } = require("electron");
const fs = require("fs");
const path = require("path");

const ROOT = "B:\\SuslikGT Creat Porgram\\Tarkov SusliKGT Program";
const BUILD = path.join(ROOT, "build");

// Формируем .ico вручную: PNG-кадры разных размеров в одном контейнере ICO
function buildIco(pngs) {
  // pngs: [{size, buf}]
  const count = pngs.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);      // reserved
  header.writeUInt16LE(1, 2);      // type = icon
  header.writeUInt16LE(count, 4);  // count

  const entries = [];
  let offset = 6 + count * 16;
  const blobs = [];

  for (const p of pngs) {
    const e = Buffer.alloc(16);
    e.writeUInt8(p.size >= 256 ? 0 : p.size, 0); // width
    e.writeUInt8(p.size >= 256 ? 0 : p.size, 1); // height
    e.writeUInt8(0, 2);   // colors
    e.writeUInt8(0, 3);   // reserved
    e.writeUInt16LE(1, 4);   // planes
    e.writeUInt16LE(32, 6);  // bpp
    e.writeUInt32LE(p.buf.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += p.buf.length;
    entries.push(e);
    blobs.push(p.buf);
  }

  return Buffer.concat([header, ...entries, ...blobs]);
}

app.whenReady().then(async () => {
  const pngPath = path.join(BUILD, "icon.png");
  const srcB64 = fs.readFileSync(pngPath).toString("base64");

  const w = new BrowserWindow({ width: 800, height: 800, show: false });
  await w.loadURL("about:blank");

  const sizes = [16, 24, 32, 48, 64, 128, 256];
  const out = await w.webContents.executeJavaScript(`(async () => {
    const img = new Image();
    await new Promise(r => { img.onload = r; img.src = 'data:image/png;base64,${srcB64}'; });
    const res = {};
    for (const s of ${JSON.stringify(sizes)}) {
      const c = document.createElement('canvas');
      c.width = s; c.height = s;
      const cx = c.getContext('2d');
      cx.imageSmoothingQuality = 'high';
      cx.drawImage(img, 0, 0, s, s);
      res[s] = c.toDataURL('image/png').split(',')[1];
    }
    return res;
  })()`);

  const pngs = sizes.map(s => ({ size: s, buf: Buffer.from(out[s], "base64") }));
  const ico = buildIco(pngs);
  fs.writeFileSync(path.join(BUILD, "icon.ico"), ico);
  console.log("ICO:", ico.length, "байт, размеры:", sizes.join(","));
  process.exit(0);
});
