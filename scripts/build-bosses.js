// Пересборка спавнов боссов: одно место = одна метка с конкретным боссом.
// Проблема была в том, что несколько боссов делят одну зону и получают
// одинаковые точки — на карте они ложились друг на друга.
const fs = require("fs");
const path = require("path");
const PROJ = "B:\\SuslikGT Creat Porgram\\Tarkov SusliKGT Program";
const C = path.join(PROJ, "data", ".cache");

const full = JSON.parse(fs.readFileSync(path.join(C, "tdev-maps-full.json"), "utf8"));
const maps = Object.values(full.data.maps);
const mapsFull = JSON.parse(fs.readFileSync(path.join(PROJ, "data", "maps-full.json"), "utf8"));

const BOSS_RU = {
  bossTagilla: "Тагилла", bossBully: "Решала", bossKnight: "Рыцарь",
  bossPartisan: "Партизан", sectantPriest: "Жрец сектантов", bossKojaniy: "Колян",
  bossZryachiy: "Зрячий", exUsecFree: "Отступники USEC", bossSanitar: "Санитар",
  Sentry: "Часовой", bossGluhar: "Глухарь", PmcBot: "Рейдеры",
  bossKilla: "Килла", bossBoar: "Кабан", bossKolontay: "Колонтай",
  blackDivision: "Чёрный дивизион", vsRFSniper: "Снайпер ВС РФ", vsRF: "ВС РФ",
  bossTagillaAgro: "Тагилла (агрессивный)", ExUsec: "Отступники USEC",
  bossBullyBlackDiv: "Решала (Чёрный дивизион)", pmcBotBlackDiv: "Рейдеры (Чёрный дивизион)",
  bossWedge: "Клин", bossWedgeLab: "Клин (лаборатория)"
};

const ZONE_RU = {
  ZoneDormitory: "Общежития", ZoneGasStation: "Заправка", ZoneScavBase: "База диких",
  ZoneChalet: "Шале", ZoneIsland: "Остров", ZoneRocks: "Скалы",
  ZoneHealthResort: "Курорт", ZoneMall: "ТЦ", ZoneParking: "Парковка",
  ZoneCenterBot: "Центр", ZoneOLI: "OLI", ZoneIDEA: "IDEA", ZoneGoshan: "Гошан",
  ZoneTagilla: "Завод", ZoneSniper: "Снайперская", ZoneTunnel: "Тоннель",
  ZoneVillage: "Деревня"
};

const byNorm = {};
for (const m of maps) byNorm[m.normalizedName] = m;

const r2 = n => Math.round(n * 100) / 100;

for (const id in mapsFull.maps) {
  const ours = mapsFull.maps[id];
  const src = byNorm[ours.normalizedName];
  if (!src) { ours.bossCells = []; ours.bossSpawns = []; continue; }

  // ключ точки -> кандидаты
  const cells = {};

  for (const b of (src.bosses || [])) {
    const mob = b.mob || "unknown";
    const bossName = BOSS_RU[mob] || mob;
    const bossChance = Math.round((b.spawnChance || 0) * 100);

    for (const loc of (b.spawnLocations || [])) {
      const positions = loc.positions || [];
      if (!positions.length) continue;

      const zoneName = ZONE_RU[loc.name] || loc.name;
      const zoneChance = Math.round((loc.chance || 1) * 100);
      // шанс босса в этой зоне = шанс спавна босса × шанс выбрать эту зону
      const chance = bossChance < 100 ? Math.round(bossChance * zoneChance / 100) : bossChance;

      for (const p of positions) {
        const key = `${r2(p.x)}|${r2(p.z)}`;
        const cell = cells[key] || (cells[key] = { x: r2(p.x), y: r2(p.y || 0), z: r2(p.z), list: [] });
        cell.list.push({ name: bossName, zone: zoneName, chance });
      }
    }
  }

  // на каждом месте оставляем одного — с наибольшим шансом.
  // остальных пишем в также возможных, но точку на карте не дублируем
  const out = [];
  for (const key in cells) {
    const c = cells[key];
    c.list.sort((a, b) => b.chance - a.chance);
    const main = c.list[0];
    out.push({
      x: c.x, y: c.y, z: c.z,
      name: main.name,
      zone: main.zone,
      chance: main.chance,
      also: c.list.slice(1).map(x => x.name)
    });
  }

  ours.bossCells = out;
  ours.bossSpawns = Object.entries(
    out.reduce((acc, c) => {
      const e = acc[c.name] || (acc[c.name] = { name: c.name, chance: c.chance, zones: new Set(), points: 0 });
      e.points++;
      if (c.zone) e.zones.add(c.zone);
      return acc;
    }, {})
  ).map(([, v]) => ({ name: v.name, chance: v.chance, zones: [...v.zones], points: v.points }));
}

fs.writeFileSync(path.join(PROJ, "data", "maps-full.json"), JSON.stringify(mapsFull));

let total = 0;
for (const id in mapsFull.maps) total += (mapsFull.maps[id].bossCells || []).length;
console.log("уникальных мест спавна:", total);
for (const id of ["customs", "interchange", "lighthouse", "woods"]) {
  const list = mapsFull.maps[id].bossCells || [];
  console.log("\n" + id + ": мест " + list.length);
  list.slice(0, 5).forEach(c => console.log("  ", c.x + "," + c.z, "->", c.name, "(" + c.zone + ", " + c.chance + "%)", c.also.length ? "+" + c.also.join("/") : ""));
}
