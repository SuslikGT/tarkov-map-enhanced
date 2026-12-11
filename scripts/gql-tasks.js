const { app, net } = require("electron");
const fs = require("fs");
const path = require("path");
const PROJ = "B:\\SuslikGT Creat Porgram\\Tarkov SusliKGT Program";
const CACHE = path.join(PROJ, "data", ".cache");

function post(url, body) {
  return new Promise((resolve) => {
    const data = JSON.stringify(body);
    const req = net.request({
      method: "POST",
      url,
      headers: {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(data),
        "Referer": "https://tarkov.dev/",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
        "Accept": "application/json"
      }
    });
    const chunks = [];
    req.on("response", r => {
      r.on("data", c => chunks.push(c));
      r.on("end", () => resolve({ status: r.statusCode, body: Buffer.concat(chunks).toString() }));
    });
    req.on("error", e => resolve({ status: 0, body: e.message }));
    req.write(data);
    req.end();
  });
}

app.whenReady().then(async () => {
  const q = `{ tasks(lang: ru) { id name minPlayerLevel trader { name } } }`;
  const r = await post("https://api.tarkov.dev/graphql", { query: q });
  console.log("STATUS", r.status, r.body.slice(0, 400));
  if (r.status === 200) {
    try {
      const j = JSON.parse(r.body);
      const list = j.data && j.data.tasks;
      if (list) {
        console.log("задач:", list.length);
        list.slice(0, 5).forEach(t => console.log(" ", t.name, "|", t.trader && t.trader.name, "| ll:", t.minPlayerLevel));
      } else console.log("нет data.tasks:", JSON.stringify(j).slice(0, 300));
    } catch (e) { console.log("parse err", e.message); }
  }
  process.exit(0);
});
