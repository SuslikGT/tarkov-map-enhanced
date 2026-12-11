// Поднимает версию приложения.
// Использование: npm run version:bump [fix|patch|minor|major]
//   fix   — добавка к текущей версии: 1.0.6 + 05 -> 1.0.6.06 (исправления багов)
//   patch — новая полноценная версия: 1.0.6 -> 1.0.7
// Четырёхчастная версия хранится как version + fixVersion: сборщик требует SemVer из трёх чисел.
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const PKG = path.join(ROOT, "package.json");
const mode = process.argv[2] || "fix";

const pkg = JSON.parse(fs.readFileSync(PKG, "utf8"));
const [major, minor, patch] = String(pkg.version || "1.0.0").split(".").map(n => parseInt(n, 10) || 0);
const fix = parseInt(pkg.fixVersion, 10) || 0;
const was = fix ? `${major}.${minor}.${patch}.${String(fix).padStart(2, "0")}` : `${major}.${minor}.${patch}`;

if (mode === "major") { pkg.version = `${major + 1}.0.0`; pkg.fixVersion = 0; }
else if (mode === "minor") { pkg.version = `${major}.${minor + 1}.0`; pkg.fixVersion = 0; }
else if (mode === "patch") { pkg.version = `${major}.${minor}.${patch + 1}`; pkg.fixVersion = 0; }
else { pkg.version = `${major}.${minor}.${patch}`; pkg.fixVersion = fix + 1; }

fs.writeFileSync(PKG, JSON.stringify(pkg, null, 2) + "\n", "utf8");

const now = pkg.fixVersion ? `${pkg.version}.${String(pkg.fixVersion).padStart(2, "0")}` : pkg.version;
console.log(`${now} (было ${was})`);
