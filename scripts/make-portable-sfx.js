'use strict';
// Сборка портативного EXE одним файлом (7-Zip SFX) из dist/win-unpacked.
// Нужна для автообновления со старых версий: они ожидают именно .exe.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'dist', 'win-unpacked');
const OUT_DIR = path.join(ROOT, 'dist');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const name = `TarkovMapEnhanced-${pkg.version}-portable.exe`;
const out = path.join(OUT_DIR, name);
const archive = path.join(OUT_DIR, 'portable-app.7z');
const config = path.join(OUT_DIR, 'sfx-config.txt');

const sevenZip = [
  path.join(ROOT, 'node_modules', '7zip-bin', 'win', 'x64', '7za.exe'),
  'C:/Program Files/7-Zip/7z.exe'
].find((p) => fs.existsSync(p));
const sfx = [
  'C:/Program Files/7-Zip/7z.sfx',
  'C:/Program Files (x86)/7-Zip/7z.sfx'
].find((p) => fs.existsSync(p));

if (!sevenZip) throw new Error('не найден 7za.exe (7zip-bin или 7-Zip)');
if (!sfx) throw new Error('не найден 7z.sfx (установите 7-Zip)');
if (!fs.existsSync(SRC)) throw new Error('нет dist/win-unpacked — сначала сборка');

fs.writeFileSync(config, [
  ';!@Install@!UTF-8!',
  `Title="Tarkov Map Enhanced ${pkg.version}"`,
  'RunProgram="Tarkov Map Enhanced.exe"',
  ';!@InstallEnd@!',
  ''
].join('\n'), 'utf8');

if (fs.existsSync(archive)) fs.unlinkSync(archive);
execFileSync(sevenZip, ['a', '-t7z', '-mx=5', archive, path.join(SRC, '*'), '-r'], { stdio: 'inherit' });

const write = (src) => new Promise((resolve, reject) => {
  const rs = fs.createReadStream(src);
  const ws = fs.createWriteStream(out, { flags: 'a' });
  rs.on('error', reject);
  ws.on('error', reject);
  ws.on('finish', resolve);
  rs.pipe(ws);
});

(async () => {
  fs.writeFileSync(out, '');
  fs.writeFileSync(out, fs.readFileSync(sfx));
  fs.appendFileSync(out, fs.readFileSync(config));
  await write(archive);
  fs.unlinkSync(archive);
  fs.unlinkSync(config);
  const mb = (fs.statSync(out).size / 1048576).toFixed(1);
  console.log('готово:', out, mb + ' МБ');
})();
