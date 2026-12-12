const { app, BrowserWindow, ipcMain, dialog, shell, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const https = require('https');
const { compareVersions, countNewer } = require('./updates');

// Имя приложения задаёт каталог настроек. Без него Electron кладёт данные
// в общий профиль "Electron" и настройки не находятся при повторном запуске.
app.setName('tarkov-map-enhanced');

const settings = require('./settings');
const watcher = require('./screenshot-watcher');
const stand = require('./stand');
stand.register();
const scanner = require('./scanner');
const telemetry = require('./telemetry');

let win = null;

// Установленная (NSIS) копия: рядом с exe лежит деинсталлятор.
const IS_INSTALLED = fs.existsSync(path.join(path.dirname(process.execPath), 'Uninstall Tarkov Map Enhanced.exe'));

// Выбор файла обновления: установленной версии — установщик, портативной — архив.
function pickUpdateAsset(assets) {
  const list = assets || [];
  const installer = list.find(a => /-x64\.exe$/i.test(a.name))
    || list.find(a => /\.exe$/i.test(a.name) && !/portable/i.test(a.name));
  const zip = list.find(a => /portable.*\.zip$/i.test(a.name))
    || list.find(a => /\.zip$/i.test(a.name));
  const anyExe = list.find(a => /\.exe$/i.test(a.name));
  // обновления ставим из архива: тихая подмена app.asar, без установщика
  return zip || anyExe || installer;
}

// Ищем папку со скриншотами Tarkov. Сохранённый путь мог испортиться
// (перекодировка кириллицы, переезд OneDrive), поэтому проверяем кандидатов.
function findScreenshotsDir() {
  const cands = [];
  const saved = settings.get('screenshotsDir');
  if (saved) cands.push(saved);

  const docs = app.getPath('documents');
  cands.push(path.join(docs, 'Escape from Tarkov', 'Screenshots'));

  // Documents может лежать внутри OneDrive
  const home = app.getPath('home');
  cands.push(path.join(home, 'OneDrive', 'Документы', 'Escape from Tarkov', 'Screenshots'));
  cands.push(path.join(home, 'OneDrive', 'Documents', 'Escape from Tarkov', 'Screenshots'));
  cands.push(path.join(home, 'Documents', 'Escape from Tarkov', 'Screenshots'));

  // Пустая папка — тоже папка: игрок может сделать скриншот позже.
  // Поэтому существующий каталог годится, а непустой имеет приоритет.
  let empty = '';
  for (const dir of cands) {
    try {
      if (!dir || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) continue;
      const has = fs.readdirSync(dir).some(f => /\.(png|jpe?g)$/i.test(f));
      if (has) return dir;
      if (!empty) empty = dir;
    } catch { continue; }
  }
  return empty;
}

function createWindow() {
  const wa = screen.getPrimaryDisplay().workAreaSize;
  const width = Math.min(1480, Math.max(880, wa.width - 40));
  const height = Math.min(940, Math.max(540, wa.height - 60));
  win = new BrowserWindow({
    width,
    height,
    minWidth: Math.min(860, wa.width),
    minHeight: Math.min(540, wa.height),
    backgroundColor: '#0d0f12',
    title: 'Tarkov Map Enhanced',
    icon: path.join(__dirname, '..', 'build', 'icon.ico'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  const logFile = path.join(app.getPath('userData'), 'app.log');
  const logLine = (tag, msg) => {
    try { fs.appendFileSync(logFile, `[${new Date().toISOString()}] ${tag}: ${msg}\n`); } catch {}
  };

  win.webContents.on('console-message', (_e, level, message, line, source) => {
    logLine('console', `${message} (${source}:${line})`);
  });
  win.webContents.on('render-process-gone', (_e, details) => {
    logLine('gone', JSON.stringify(details));
  });
  win.webContents.on('did-fail-load', (_e, code, desc) => {
    logLine('fail-load', `${code} ${desc}`);
  });

  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  watcher.init(settings);
  scheduleAutoUpdate();
  watcher.onUpdate(payload => {
    if (win && !win.isDestroyed()) win.webContents.send('screenshots:update', payload);
  });
  if (settings.get('watchOnStart')) {
    const dir = findScreenshotsDir();
    if (dir) {
      if (dir !== settings.get('screenshotsDir')) settings.setMany({ screenshotsDir: dir });
      logLine('screenshots', 'watch ' + dir);
      watcher.start(dir);
    } else {
      logLine('screenshots', 'folder not found');
    }
  }

  win.webContents.on('did-finish-load', () => {
    win.webContents.setZoomFactor(clampUiScale(settings.get('uiScale')));
    win.webContents.send('screenshots:update', watcher.snapshot());
  });
}

function clampUiScale(v) {
  const n = Number(v) || 1;
  return Math.min(1.5, Math.max(0.85, n));
}

app.whenReady().then(() => {
  createWindow();
  telemetry.init(settings);
  scanner.init(settings, win, telemetry);
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  watcher.stop();
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => watcher.stop());

ipcMain.handle('data:mapsFull', () => {
  const p = path.join(__dirname, '..', 'data', 'maps-full.json');
  return JSON.parse(fs.readFileSync(p, 'utf8'));
});

ipcMain.handle('data:tasksFull', () => {
  const p = path.join(__dirname, '..', 'data', 'tasks-full.json');
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, 'utf8'));
});

ipcMain.handle('data:questTree', () => {
  const p = path.join(__dirname, '..', 'data', 'quest-tree.json');
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, 'utf8'));
});

ipcMain.handle('assets:marker', (_e, file) => {
  const safe = path.basename(String(file || ''));
  const p = path.join(__dirname, '..', 'assets', 'markers', safe);
  if (!fs.existsSync(p)) return null;
  return 'data:image/png;base64,' + fs.readFileSync(p).toString('base64');
});

ipcMain.handle('data:game', () => {
  const p = path.join(__dirname, '..', 'data', 'game-data.json');
  return JSON.parse(fs.readFileSync(p, 'utf8'));
});

ipcMain.handle('settings:get', (_e, key) => settings.get(key));
ipcMain.handle('settings:all', () => settings.all());
ipcMain.handle('settings:set', (_e, patch) => settings.setMany(patch));

ipcMain.handle('app:setUiScale', (_e, scale) => {
  const v = clampUiScale(scale);
  if (win && !win.isDestroyed()) win.webContents.setZoomFactor(v);
  return v;
});

ipcMain.handle('dialog:pickFolder', async () => {
  const res = await dialog.showOpenDialog(win, {
    title: 'Папка со скриншотами Tarkov',
    properties: ['openDirectory']
  });
  if (res.canceled || !res.filePaths.length) return null;
  return res.filePaths[0];
});

ipcMain.handle('screenshots:start', (_e, dir) => {
  watcher.start(dir);
  return watcher.snapshot();
});
ipcMain.handle('screenshots:stop', () => { watcher.stop(); return watcher.snapshot(); });
ipcMain.handle('screenshots:rescan', (_e, dir) => {
  watcher.rescan(dir);
  return watcher.snapshot();
});

ipcMain.handle('screenshots:deleteAll', async (_e, dir) => {
  const target = dir || settings.get('screenshotsDir');
  if (!target || !fs.existsSync(target)) return { ok: false, error: 'Папка не найдена' };
  const res = await dialog.showMessageBox(win, {
    type: 'warning',
    buttons: ['Отмена', 'Удалить все'],
    defaultId: 0,
    cancelId: 0,
    title: 'Удаление скриншотов',
    message: 'Удалить все скриншоты из папки?',
    detail: target + '\n\nФайлы будут удалены с диска без возможности восстановления.'
  });
  if (res.response !== 1) return { ok: false, canceled: true };
  let removed = 0;
  try {
    for (const name of fs.readdirSync(target)) {
      if (!/\.(png|jpe?g)$/i.test(name)) continue;
      try { fs.unlinkSync(path.join(target, name)); removed++; } catch {}
    }
  } catch (e) {
    return { ok: false, error: e.message, removed };
  }
  watcher.rescan(target);
  logLine('screenshots', 'deleted ' + removed);
  return { ok: true, removed };
});

const APP_INFO = require(path.join(__dirname, '..', 'package.json'));

// Запрос JSON к API GitHub
function githubJson(apiPath) {
  return new Promise((resolve, reject) => {
    const req = https.get({
      hostname: 'api.github.com',
      path: apiPath,
      headers: { 'User-Agent': 'TarkovMapEnhanced', Accept: 'application/vnd.github+json' }
    }, r => {
      const bufs = [];
      r.on('data', c => bufs.push(c));
      r.on('end', () => {
        if (r.statusCode !== 200) return reject(new Error('GitHub вернул ' + r.statusCode));
        try { resolve(JSON.parse(Buffer.concat(bufs).toString())); }
        catch (e) { reject(new Error('Некорректный ответ GitHub')); }
      });
    });
    req.on('error', reject);
    req.setTimeout(12000, () => { req.destroy(new Error('Таймаут')); });
  });
}

// Версия приложения: 4-я часть (номер фикса) хранится отдельно, потому что
// electron-builder принимает только SemVer из трёх чисел.
function displayVersion() {
  const base = APP_INFO.version || '1.0.0';
  const fix = parseInt(APP_INFO.fixVersion, 10) || 0;
  return fix ? `${base}.${String(fix).padStart(2, '0')}` : base;
}

ipcMain.handle('app:version', () => ({
  version: APP_INFO.version || '1.0.0',
  displayVersion: displayVersion(),
  name: APP_INFO.productName || 'Tarkov Map Enhanced',
  author: (APP_INFO.author && APP_INFO.author.name) || 'SuslikGT',
  license: APP_INFO.license || 'MIT'
}));

// Дополнительно: прогресс из TarkovTracker (по желанию, нужен токен пользователя).
ipcMain.handle('tt:sync', async (_e, token) => {
  const t = String(token || '').trim();
  if (!t) return { ok: false, error: 'Не указан токен TarkovTracker' };
  try {
    const data = await new Promise((resolve, reject) => {
      const req = https.get('https://tarkovtracker.io/api/v2/progress', {
        headers: {
          Authorization: 'Bearer ' + t,
          Accept: 'application/json',
          'User-Agent': 'TarkovMapEnhanced'
        },
        timeout: 20000
      }, r => {
        if (r.statusCode === 401 || r.statusCode === 403) {
          r.resume();
          return reject(new Error('Токен не принят (' + r.statusCode + ')'));
        }
        if (r.statusCode !== 200) {
          r.resume();
          return reject(new Error('HTTP ' + r.statusCode));
        }
        let body = '';
        r.setEncoding('utf8');
        r.on('data', c => { body += c; });
        r.on('end', () => {
          try { resolve(JSON.parse(body)); } catch { reject(new Error('Ответ трекера не JSON')); }
        });
      });
      req.on('timeout', () => req.destroy(new Error('Таймаут соединения с TarkovTracker')));
      req.on('error', reject);
    });

    const tasksSrc = data.tasksProgress || data.tasks || (data.progress && data.progress.tasks) || [];
    const objsSrc = data.taskObjectivesProgress || data.objectives || (data.progress && data.progress.objectives) || [];
    const bool = v => v === true || v === 1 || v === 'true';
    const tasks = (Array.isArray(tasksSrc) ? tasksSrc : []).map(x => ({
      id: x && (x.id || x.taskId),
      complete: bool(x && (x.complete != null ? x.complete : x.completed != null ? x.completed : x.isComplete))
    })).filter(x => x.id);
    const objectives = (Array.isArray(objsSrc) ? objsSrc : []).map(x => ({
      id: x && (x.id || x.objectiveId),
      complete: bool(x && (x.complete != null ? x.complete : x.completed))
    })).filter(x => x.id);
    const level = data.playerLevel != null ? data.playerLevel
      : (data.level != null ? data.level : (data.profile && data.profile.level != null ? data.profile.level : null));
    const xp = data.xp != null ? data.xp
      : (data.playerXP != null ? data.playerXP : (data.profile && data.profile.xp != null ? data.profile.xp : null));
    return { ok: true, tasks, objectives, level, xp, keys: Object.keys(data).slice(0, 15) };
  } catch (e) {
    return { ok: false, error: e.message };
  }
});

ipcMain.handle('app:checkUpdate', async () => {
  const OWNER = 'SuslikGT';
  const REPO = 'tarkov-map-enhanced';
  const current = displayVersion();
  try {
    const data = await new Promise((resolve, reject) => {
      const req = https.get({
        hostname: 'api.github.com',
        path: `/repos/${OWNER}/${REPO}/releases/latest`,
        headers: { 'User-Agent': 'TarkovMapEnhanced', Accept: 'application/vnd.github+json' }
      }, r => {
        const bufs = [];
        r.on('data', c => bufs.push(c));
        r.on('end', () => {
          if (r.statusCode !== 200) return reject(new Error('GitHub вернул ' + r.statusCode));
          try { resolve(JSON.parse(Buffer.concat(bufs).toString())); }
          catch (e) { reject(new Error('Некорректный ответ GitHub')); }
        });
      });
      req.on('error', reject);
      req.setTimeout(12000, () => { req.destroy(new Error('Таймаут')); });
    });

    const latest = String(data.tag_name || '').replace(/^v/, '');
    const newer = compareVersions(latest, current) > 0;
    const asset = pickUpdateAsset(data.assets);

    return {
      ok: true,
      current,
      latest,
      newer,
      url: asset ? asset.browser_download_url : data.html_url,
      page: data.html_url,
      notes: data.body || '',
      size: asset ? asset.size : 0
    };
  } catch (e) {
    return { ok: false, current, error: e.message };
  }
});

// Автопроверка: сколько обновлений вышло после текущей версии
ipcMain.handle('app:checkUpdatesAuto', async () => {
  const current = displayVersion();
  try {
    const releases = await githubJson('/repos/SuslikGT/tarkov-map-enhanced/releases?per_page=30');
    const info = countNewer(releases, current);
    const rel = info.release;
    // установщик предпочтительнее portable
    const asset = rel ? pickUpdateAsset(rel.assets) : null;
    return {
      ok: true,
      current,
      count: info.count,
      latest: info.latest,
      page: rel ? rel.html_url : null,
      downloadUrl: asset ? asset.browser_download_url : null,
      size: asset ? asset.size : 0,
      notes: rel ? (rel.body || '') : ''
    };
  } catch (e) {
    return { ok: false, current, count: 0, error: e.message };
  }
});

ipcMain.handle('app:downloadUpdate', async (_e, url) => {
  try {
    if (!/^https:\/\/(github\.com|objects\.githubusercontent\.com)\//.test(String(url || ''))) {
      return { ok: false, error: 'Недопустимый адрес обновления' };
    }
    const dir = path.join(app.getPath('downloads'), 'TarkovMapEnhanced');
    fs.mkdirSync(dir, { recursive: true });
    const ext = /\.zip(\?|$)/i.test(String(url)) ? '.zip' : '.exe';
    const file = path.join(dir, 'TarkovMapEnhanced-' + Date.now() + ext);

    const total = await new Promise((resolve, reject) => {
      const follow = (u, depth = 0) => {
        const req = https.get(u, {
          headers: { 'User-Agent': 'TarkovMapEnhanced', Accept: '*/*' }
        }, r => {
          if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location && depth < 5) {
            r.resume();
            return follow(new URL(r.headers.location, u).href, depth + 1);
          }
          if (r.statusCode !== 200) return reject(new Error('Скачивание: ' + r.statusCode));
          const len = Number(r.headers['content-length'] || 0);
          const ws = fs.createWriteStream(file);
          let got = 0;
          r.on('data', c => {
            got += c.length;
            if (win && !win.isDestroyed() && len) {
              win.webContents.send('update:progress', { got, total: len, percent: Math.round(got / len * 100) });
            }
          });
          r.pipe(ws);
          ws.on('finish', () => resolve(len || got));
          ws.on('error', reject);
        });
        req.on('error', reject);
      };
      follow(url);
    });

    return { ok: true, file, total };
  } catch (e) {
    return { ok: false, error: e.message };
  }
});

ipcMain.handle('app:installUpdate', async (_e, file) => {
  if (!file || !fs.existsSync(file)) return { ok: false, error: 'Файл не найден' };
  try {
    if (/\.zip$/i.test(file)) {
      const asar = extractFromZip(file, 'resources/app.asar');
      if (!asar || asar.length < 20 * 1024 * 1024) return { ok: false, error: 'В архиве нет resources/app.asar' };
      if (win && !win.isDestroyed()) win.webContents.send('update:auto', { version: 'manual' });
      scheduleAsarInstall(asar, 'manual-' + Date.now());
      return { ok: true, kind: 'zip', message: 'Обновление установится после закрытия программы' };
    }
    if (/\.exe$/i.test(file) && IS_INSTALLED) {
      // Установщик нельзя запускать, пока работает приложение: NSIS решит,
      // что программа открыта, и покажет ошибку. Ждём завершения процесса.
      const { spawn } = require('child_process');
      const q = s => "'" + String(s).replace(/'/g, "''") + "'";
      const ps = path.join(app.getPath('temp'), 'tme-install-update.ps1');
      const bat = path.join(app.getPath('temp'), 'tme-install-update.cmd');
      fs.writeFileSync(ps, [
        '$ErrorActionPreference = "SilentlyContinue"',
        'Wait-Process -Id ' + process.pid,
        'Start-Sleep -Milliseconds 900',
        'Start-Process -FilePath ' + q(file)
      ].join('\r\n'), 'utf8');
      fs.writeFileSync(bat, 'powershell -NoProfile -ExecutionPolicy Bypass -File "' + ps + '"', 'utf8');
      spawn('cmd.exe', ['/c', bat], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
      setTimeout(() => app.quit(), 200);
      return { ok: true, kind: 'installer', message: 'Установщик запустится после закрытия программы' };
    }
    shell.showItemInFolder(file);
    return { ok: true, kind: 'file', message: 'Файл скачан в папку загрузок' };
  } catch (e) {
    return { ok: false, error: e.message };
  }
});


// ---------- автоматическое обновление ----------
function downloadToFile(url, file) {
  return new Promise((resolve, reject) => {
    const follow = (u, depth = 0) => {
      const req = https.get(u, {
        headers: { 'User-Agent': 'TarkovMapEnhanced', Accept: '*/*' }
      }, r => {
        if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location && depth < 5) {
          r.resume();
          return follow(new URL(r.headers.location, u).href, depth + 1);
        }
        if (r.statusCode !== 200) return reject(new Error('Скачивание: ' + r.statusCode));
        const ws = fs.createWriteStream(file);
        let got = 0;
        const len = Number(r.headers['content-length'] || 0);
        r.on('data', c => {
          got += c.length;
          if (win && !win.isDestroyed() && len) {
            win.webContents.send('update:progress', { got, total: len, percent: Math.round(got / len * 100) });
          }
        });
        r.pipe(ws);
        ws.on('finish', () => resolve(len || got));
        ws.on('error', reject);
      });
      req.on('error', reject);
    };
    follow(url);
  });
}


// ---------- автообновление: достаём app.asar из ZIP ----------
const zlib = require('zlib');

function scheduleAsarInstall(asarBuffer, label) {
  const dir = path.join(app.getPath('userData'), 'updates');
  fs.mkdirSync(dir, { recursive: true });
  const asarNew = path.join(dir, 'app-' + String(label).replace(/[^\w.-]/g, '_') + '.asar');
  fs.writeFileSync(asarNew, asarBuffer);
  const dest = path.join(path.dirname(process.execPath), 'resources', 'app.asar');
  const log = path.join(dir, 'selfupdate.log');
  const q = s => "'" + String(s).replace(/'/g, "''") + "'";
  const ps = path.join(app.getPath('temp'), 'tme-selfupdate.ps1');
  const bat = path.join(app.getPath('temp'), 'tme-selfupdate.cmd');
  fs.writeFileSync(ps, [
    '$ErrorActionPreference = "SilentlyContinue"',
    'Wait-Process -Id ' + process.pid,
    'Start-Sleep -Milliseconds 900',
    '$ok = $false',
    'for ($i = 0; $i -lt 90; $i++) {',
    '  try { Copy-Item -LiteralPath ' + q(asarNew) + ' -Destination ' + q(dest) + ' -Force -ErrorAction Stop; $ok = $true; break }',
    '  catch { Start-Sleep -Seconds 1 }',
    '}',
    'Add-Content -LiteralPath ' + q(log) + ' -Value ((Get-Date).ToString("s") + " updated=" + $ok)',
    'Start-Process -FilePath ' + q(process.execPath)
  ].join('\r\n'), 'utf8');
  fs.writeFileSync(bat, 'powershell -NoProfile -ExecutionPolicy Bypass -File "' + ps + '"', 'utf8');
  const { spawn } = require('child_process');
  spawn('cmd.exe', ['/c', bat], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  setTimeout(() => app.quit(), 400);
}

function extractFromZip(zipPath, suffix) {
  const fd = fs.openSync(zipPath, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    const tailLen = Math.min(size, 70000);
    const tail = Buffer.alloc(tailLen);
    fs.readSync(fd, tail, 0, tailLen, size - tailLen);
    let eocd = -1;
    for (let i = tailLen - 22; i >= 0; i--) {
      if (tail.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('ZIP повреждён (нет EOCD)');
    const cdSize = tail.readUInt32LE(eocd + 12);
    const cdOffset = tail.readUInt32LE(eocd + 16);
    const cd = Buffer.alloc(cdSize);
    fs.readSync(fd, cd, 0, cdSize, cdOffset);
    let p2 = 0;
    while (p2 + 46 <= cd.length) {
      if (cd.readUInt32LE(p2) !== 0x02014b50) break;
      const method = cd.readUInt16LE(p2 + 10);
      const compSize = cd.readUInt32LE(p2 + 20);
      const nameLen = cd.readUInt16LE(p2 + 28);
      const extraLen = cd.readUInt16LE(p2 + 30);
      const commentLen = cd.readUInt16LE(p2 + 32);
      const localOffset = cd.readUInt32LE(p2 + 42);
      const name = cd.slice(p2 + 46, p2 + 46 + nameLen).toString('utf8');
      if (name.toLowerCase().endsWith(suffix.toLowerCase())) {
        const lh = Buffer.alloc(30);
        fs.readSync(fd, lh, 0, 30, localOffset);
        const lNameLen = lh.readUInt16LE(26);
        const lExtraLen = lh.readUInt16LE(28);
        const dataStart = localOffset + 30 + lNameLen + lExtraLen;
        const data = Buffer.alloc(compSize);
        fs.readSync(fd, data, 0, compSize, dataStart);
        return method === 0 ? data : zlib.inflateRawSync(data);
      }
      p2 += 46 + nameLen + extraLen + commentLen;
    }
    throw new Error('в архиве нет ' + suffix);
  } finally {
    fs.closeSync(fd);
  }
}

async function autoUpdateTick() {
  if (settings.get('autoUpdate') === false) return;
  const data = await githubJson('/repos/SuslikGT/tarkov-map-enhanced/releases/latest');
  const latest = String(data.tag_name || '').replace(/^v/, '');
  if (compareVersions(latest, displayVersion()) <= 0) return;

  // Для тихой установки нужен именно архив с resources/app.asar.
  const zipAsset = (data.assets || []).find(a => /\.zip$/i.test(a.name));
  if (!zipAsset) return;

  const dir = path.join(app.getPath('userData'), 'updates');
  fs.mkdirSync(dir, { recursive: true });
  const zipFile = path.join(dir, zipAsset.name);
  await downloadToFile(zipAsset.browser_download_url, zipFile);

  const asar = extractFromZip(zipFile, 'resources/app.asar');
  if (!asar || asar.length < 20 * 1024 * 1024) throw new Error('app.asar в архиве слишком мал');
  if (win && !win.isDestroyed()) win.webContents.send('update:auto', { version: latest });
  await new Promise(r => setTimeout(r, 1000));
  scheduleAsarInstall(asar, latest);

}

function scheduleAutoUpdate() {
  if (!IS_INSTALLED) return;
  setTimeout(() => autoUpdateTick().catch(() => {}), 20000);
  setInterval(() => autoUpdateTick().catch(() => {}), 6 * 3600 * 1000);
}

ipcMain.handle('shell:openPath', (_e, p) => shell.openPath(p));

ipcMain.handle('shell:openExternal', (_e, url) => {
  const allowed = /^https:\/\/(github\.com|objects\.githubusercontent\.com|escapefromtarkov\.fandom\.com|tarkovtracker\.io)\//;
  if (!allowed.test(String(url || ''))) return false;
  shell.openExternal(String(url));
  return true;
});

// ---------- качество карт ----------
const MAPS_OWNER = 'SuslikGT';
const MAPS_REPO = 'tarkov-map-enhanced';
const MAPS_TAG = 'maps-v1';

function mapsDir() {
  const d = path.join(app.getPath('userData'), 'maps');
  fs.mkdirSync(d, { recursive: true });
  return d;
}

function localMapPath(file) {
  const safe = path.basename(String(file || ''));
  if (!safe || !/\.(svg|png)$/i.test(safe)) return null;
  const p = path.join(mapsDir(), safe);
  return fs.existsSync(p) ? p : null;
}

// SVG-оригиналы и растровые карты 8K лежат в разных релизах
function tagFor(file) {
  return /\.png$/i.test(String(file || '')) ? 'maps-v2' : 'maps-v1';
}

function fetchToFile(url, dest, onProgress) {
  return new Promise((resolve, reject) => {
    const follow = (u, depth) => {
      const req = https.get(u, {
        headers: { 'User-Agent': 'TarkovMapEnhanced', Accept: '*/*' }
      }, r => {
        if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location && depth < 6) {
          r.resume();
          return follow(new URL(r.headers.location, u).href, depth + 1);
        }
        if (r.statusCode !== 200) { r.resume(); return reject(new Error('HTTP ' + r.statusCode)); }
        const len = Number(r.headers['content-length'] || 0);
        const tmp = dest + '.part';
        const ws = fs.createWriteStream(tmp);
        let got = 0;
        r.on('data', c => {
          got += c.length;
          if (onProgress) onProgress(got, len);
        });
        r.pipe(ws);
        ws.on('finish', () => ws.close(() => {
          try { fs.renameSync(tmp, dest); } catch (e) { return reject(e); }
          resolve(got);
        }));
        ws.on('error', reject);
      });
      req.on('error', reject);
      req.setTimeout(60000, () => req.destroy(new Error('Таймаут')));
    };
    follow(url, 0);
  });
}

ipcMain.handle('maps:dir', () => mapsDir());

ipcMain.handle('maps:status', (_e, files) => {
  const list = Array.isArray(files) ? files : [];
  return {
    dir: mapsDir(),
    tag: MAPS_TAG,
    files: list.map(f => ({ file: path.basename(String(f)), downloaded: !!localMapPath(f) }))
  };
});

ipcMain.handle('maps:download', async (_e, files) => {
  const list = (Array.isArray(files) ? files : [])
    .map(f => path.basename(String(f || '')))
    .filter(f => /\.(svg|png)$/i.test(f));
  const results = [];
  for (let i = 0; i < list.length; i++) {
    const file = list[i];
    const send = payload => {
      if (win && !win.isDestroyed()) win.webContents.send('maps:progress', payload);
    };
    if (localMapPath(file)) { results.push({ file, ok: true, skipped: true }); continue; }
    const url = `https://github.com/${MAPS_OWNER}/${MAPS_REPO}/releases/download/${tagFor(file)}/${encodeURIComponent(file)}`;
    const dest = path.join(mapsDir(), file);
    send({ file, index: i, total: list.length, phase: 'start' });
    try {
      await fetchToFile(url, dest, (got, total) => {
        send({ file, index: i, total: list.length, phase: 'progress', got, bytes: total, percent: total ? Math.round(got / total * 100) : 0 });
      });
      const buf = fs.readFileSync(dest);
      const isPng = /\.png$/i.test(file);
      const valid = isPng
        ? buf.length > 8 && buf[0] === 0x89 && buf.toString('latin1', 1, 4) === 'PNG'
        : /<svg/i.test(buf.toString('utf8', 0, 300));
      if (!valid) {
        fs.unlinkSync(dest);
        throw new Error('файл повреждён');
      }
      results.push({ file, ok: true });
      send({ file, index: i, total: list.length, phase: 'done' });
    } catch (err) {
      try { if (fs.existsSync(dest)) fs.unlinkSync(dest); } catch {}
      results.push({ file, ok: false, error: err.message });
      send({ file, index: i, total: list.length, phase: 'error', error: err.message });
    }
  }
  return { ok: results.every(r => r.ok), results };
});

// Растровая карта 8K отдаётся в интерфейс как data URL
ipcMain.handle('maps:raster', (_e, file) => {
  const p = localMapPath(String(file || ''));
  if (!p || !/\.png$/i.test(p)) return null;
  return 'data:image/png;base64,' + fs.readFileSync(p).toString('base64');
});

// Скриншоты заданий: скачиваем с CDN источника и кэшируем рядом с настройками
ipcMain.handle('quest:image', async (_e, url) => {
  const u = String(url || '');
  if (!/^https:\/\/cdn\.tarkov\.help\//.test(u)) return null;
  const dir = path.join(app.getPath('userData'), 'quest-images');
  try { fs.mkdirSync(dir, { recursive: true }); } catch { return null; }
  const ext = (u.match(/\.(webp|png|jpe?g)(\?|$)/i) || [])[1] || 'jpg';
  const name = require('crypto').createHash('sha1').update(u).digest('hex') + '.' + ext.toLowerCase();
  const file = path.join(dir, name);
  try {
    if (!fs.existsSync(file)) await fetchToFile(u, file, null);
    const buf = fs.readFileSync(file);
    if (!buf.length || buf.length > 12 * 1024 * 1024) return null;
    const mime = ext.toLowerCase() === 'png' ? 'image/png'
      : ext.toLowerCase() === 'webp' ? 'image/webp' : 'image/jpeg';
    return 'data:' + mime + ';base64,' + buf.toString('base64');
  } catch {
    try { if (fs.existsSync(file)) fs.unlinkSync(file); } catch {}
    return null;
  }
});

ipcMain.handle('map:readSvg', (_e, file) => {
  const safe = path.basename(String(file || ''));
  // Скачанная качественная карта важнее встроенной сжатой
  const local = localMapPath(safe);
  const p = local || path.join(__dirname, '..', 'assets', 'maps', safe);
  if (!fs.existsSync(p)) return null;
  return fs.readFileSync(p, 'utf8');
});
