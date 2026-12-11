const { app, BrowserWindow } = require("electron");
const fs = require("fs");
const path = require("path");

const ROOT = "B:\\SuslikGT Creat Porgram\\Tarkov SusliKGT Program";
const BUILD = path.join(ROOT, "build");

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1b2430"/>
      <stop offset="1" stop-color="#0a0d11"/>
    </linearGradient>
    <linearGradient id="ac" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ff6250"/>
      <stop offset="1" stop-color="#c92012"/>
    </linearGradient>
  </defs>
  <rect x="16" y="16" width="480" height="480" rx="96" fill="url(#bg)" stroke="#2b3746" stroke-width="6"/>
  <path d="M96 340 L200 150 L272 268 L318 196 L416 340 Z" fill="none" stroke="#3aa6ff" stroke-width="16"
        stroke-linejoin="round" stroke-linecap="round" opacity="0.85"/>
  <circle cx="256" cy="256" r="52" fill="url(#ac)"/>
  <circle cx="256" cy="256" r="52" fill="none" stroke="#fff" stroke-width="8"/>
  <circle cx="256" cy="256" r="14" fill="#fff"/>
  <path d="M256 172 L268 214 L256 204 L244 214 Z" fill="url(#ac)"/>
</svg>`;

app.whenReady().then(async () => {
  const w = new BrowserWindow({
    width: 600, height: 600, show: false,
    webPreferences: { offscreen: true }
  });

  const html = `<!doctype html><html><body style="margin:0;background:transparent">
    <div id="wrap" style="width:512px;height:512px">${SVG}</div></body></html>`;
  await w.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));
  await new Promise(r => setTimeout(r, 800));

  const dataUrl = await w.webContents.executeJavaScript(`(() => {
    const svg = document.querySelector('svg');
    const s = new XMLSerializer().serializeToString(svg);
    const img = new Image();
    return new Promise(async res => {
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = 512; c.height = 512;
        const cx = c.getContext('2d');
        cx.drawImage(img, 0, 0, 512, 512);
        res(c.toDataURL('image/png'));
      };
      img.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(s)));
    });
  })()`);

  if (!dataUrl || !dataUrl.startsWith("data:image/png")) {
    console.log("FAIL", dataUrl);
    process.exit(1);
  }

  const buf = Buffer.from(dataUrl.split(",")[1], "base64");
  fs.writeFileSync(path.join(BUILD, "icon.png"), buf);
  console.log("PNG 512x512:", buf.length, "байт");
  process.exit(0);
});
