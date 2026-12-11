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
        Accept: "*/*"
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
  // tarkov.dev держит переводы заданий в своём репозитории отдельным файлом
  const candidates = [
    ["tasks-ru-gen.json", "https://raw.githubusercontent.com/the-hideout/tarkov-dev/main/src/data/tasks_ru.json"],
    ["loc-ru.json", "https://raw.githubusercontent.com/the-hideout/tarkov-dev/main/src/translations/ru/tasks.json"]
  ];
  for (const [name, url] of candidates) {
    const r = await get(url);
    console.log(name, "->", r.status, r.body.length);
    if (r.status === 200) fs.writeFileSync(path.join(C, name), r.body);
  }

  // заглянем в сам дамп задач: может, там есть поле с переводом
  const T = JSON.parse(fs.readFileSync(path.join(C, "tdev-tasks-ru.json"), "utf8"));
  const t = Object.values(T.data.tasks)[0];
  console.log("поля задачи:", Object.keys(t).join(", "));
  process.exit(0);
});
