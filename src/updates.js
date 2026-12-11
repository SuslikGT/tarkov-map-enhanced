// Сравнение версий приложения и подсчёт новых релизов на GitHub.
// Версия может быть из трёх чисел или из четырёх: 1.0.6 и 1.0.6.07.

function parseVersion(value) {
  return String(value || "")
    .replace(/^v/i, "")
    .split(".")
    .map(n => parseInt(n, 10) || 0);
}

function compareVersions(a, b) {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const x = pa[i] || 0;
    const y = pb[i] || 0;
    if (x > y) return 1;
    if (x < y) return -1;
  }
  return 0;
}

// Карты живут в отдельных релизах maps-v1, maps-v2 — их не считаем обновлениями программы
function isAppTag(tag) {
  return /^v?\d+\.\d+/.test(String(tag || ""));
}

function normTag(tag) {
  return String(tag || "").replace(/^v/i, "");
}

// Возвращает, сколько релизов новее текущей версии и самый новый из них
function countNewer(releases, current) {
  const list = (Array.isArray(releases) ? releases : [])
    .filter(r => r && !r.draft && !r.prerelease && isAppTag(r.tag_name));
  const newer = list.filter(r => compareVersions(normTag(r.tag_name), current) > 0);
  newer.sort((a, b) => compareVersions(normTag(b.tag_name), normTag(a.tag_name)));
  return {
    count: newer.length,
    latest: newer.length ? normTag(newer[0].tag_name) : null,
    release: newer[0] || null
  };
}

module.exports = { parseVersion, compareVersions, isAppTag, normTag, countNewer };
