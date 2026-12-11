// Поднимает версию по SemVer и сразу собирает установщик.
// Использование: npm run version:bump [patch|minor|major]
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const PKG = path.join(ROOT, "package.json");
const mode = process.argv[2] || "patch";

const pkg = JSON.parse(fs.readFileSync(PKG, "utf8"));
const [major, minor, patch] = String(pkg.version || "1.0.0").split(".").map(n => parseInt(n, 10) || 0);

let next;
if (mode === "major") next = `${major + 1}.0.0`;
else if (mode === "minor") next = `${major}.${minor + 1}.0`;
else next = `${major}.${minor}.${patch + 1}`;

pkg.version = next;
fs.writeFileSync(PKG, JSON.stringify(pkg, null, 2) + "\n", "utf8");

// версия в интерфейсе берётся из package.json, отдельно менять не нужно
console.log(`${pkg.version} (было ${major}.${minor}.${patch})`);
