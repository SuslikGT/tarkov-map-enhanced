const { app, net } = require("electron");
const fs = require("fs");
const path = require("path");
const C = "B:\\SuslikGT Creat Porgram\\Tarkov SusliKGT Program\\data\\.cache\\";

function get(url) {
  return new Promise((resolve) => {
    const req = net.request({
      method: "GET", url,
      headers: {
        Referer: "https://tarkov.dev/",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
        Accept: "application/json"
      }
    });
    const chunks = [];
    req.on("response", r => {
      r.on("data", c => chunks.push(c));
      r.on("end", () => resolve({ status: r.statusCode, body: Buffer.concat(chunks).toString() }));
    });
    req.on("error", e => resolve({ status: 0, body: e.message }));
    req.end();
  });
}

app.whenReady().then(async () => {
  const urls = [
    ["lc1.json", "https://json.tarkov.dev/regular/lootContainers"],
    ["lc2.json", "https://json.tarkov.dev/regular/loot-containers"],
    ["lc3.json", "https://json.tarkov.dev/regular/containers"],
    ["lc4.json", "https://json.tarkov.dev/regular/loot"]
  ];
  for (const [name, url] of urls) {
    const r = await get(url);
    console.log(name, "->", r.status, r.body.length, r.body.slice(0, 120).replace(/\n/g, " "));
    if (r.status === 200 && r.body.length > 500) fs.writeFileSync(path.join(C, name), r.body);
  }
  process.exit(0);
});
