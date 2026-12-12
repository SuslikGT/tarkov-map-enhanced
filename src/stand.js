'use strict';
// Данные «Информационного стенда»: предметы, крафты, бартеры, использования.
// Цены подтягиваются из открытых дампов tarkov.dev отдельно (PVP и PVE).

const { app, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

const DATA = path.join(__dirname, '..', 'data');
const ICON_DIR = path.join(__dirname, '..', 'assets', 'items');
const PRICE_TTL = 10 * 60 * 1000;
const SOURCE = 'https://json.tarkov.dev';

let bundle = null;
const iconCache = new Map();
let prices = null;
let pricesAt = 0;
let inflight = null;

function readJson(name) {
  const p = path.join(DATA, name);
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (e) {
    console.error('[stand] ' + name + ': ' + e.message);
    return null;
  }
}

function loadBundle() {
  if (bundle) return bundle;
  const items = readJson('stand-items.json');
  if (!items) return null;
  bundle = {
    meta: items.meta,
    traders: items.traders || {},
    stations: items.stations || {},
    items: items.items || {},
    crafts: readJson('stand-crafts.json') || { list: [] },
    barters: readJson('stand-barters.json') || { list: [] },
    find: readJson('stand-find.json') || { containers: {}, mapNames: {} },
    use: readJson('stand-use.json') || { tasks: {}, taskNames: {}, crafts: {}, barters: {}, hideout: {} }
  };
  return bundle;
}

function cachePath() {
  return path.join(app.getPath('userData'), 'stand-prices.json');
}

function loadCachedPrices() {
  try {
    const j = JSON.parse(fs.readFileSync(cachePath(), 'utf8'));
    if (j && j.pvp) {
      prices = j;
      pricesAt = j.at || 0;
    }
  } catch {}
}

async function fetchPrices(force) {
  if (!force && prices && Date.now() - pricesAt < PRICE_TTL) return prices;
  if (inflight) return inflight;

  inflight = (async () => {
    const b = loadBundle();
    const ids = b ? Object.keys(b.items) : [];
    const asked = new Set(ids);
    const grab = async (mode) => {
      const res = await fetch(SOURCE + '/' + mode + '/items', { headers: { 'Accept-Encoding': 'gzip' } });
      if (!res.ok) throw new Error(mode + ' HTTP ' + res.status);
      const j = await res.json();
      return (j.data && j.data.items) || {};
    };
    const [pvp, pve] = await Promise.all([grab('regular'), grab('pve')]);
    const out = { at: Date.now(), source: SOURCE, pvp: {}, pve: {} };
    for (const id of Object.keys(pvp)) {
      if (asked.size && !asked.has(id)) continue;
      const it = pvp[id];
      out.pvp[id] = [
        it.avg24hPrice == null ? null : Math.round(it.avg24hPrice),
        it.lastLowPrice == null ? null : Math.round(it.lastLowPrice),
        it.high24hPrice == null ? null : Math.round(it.high24hPrice),
        it.changeLast48hPercent == null ? null : Math.round(it.changeLast48hPercent * 10) / 10,
        it.lastOfferCount == null ? null : it.lastOfferCount,
        it.basePrice == null ? null : Math.round(it.basePrice)
      ];
      const p = pve[id];
      if (p) {
        out.pve[id] = [
          p.avg24hPrice == null ? null : Math.round(p.avg24hPrice),
          p.lastLowPrice == null ? null : Math.round(p.lastLowPrice),
          p.changeLast48hPercent == null ? null : Math.round(p.changeLast48hPercent * 10) / 10
        ];
      }
    }
    prices = out;
    pricesAt = out.at;
    try {
      fs.mkdirSync(path.dirname(cachePath()), { recursive: true });
      fs.writeFileSync(cachePath(), JSON.stringify(out), 'utf8');
    } catch {}
    return out;
  })();

  try {
    return await inflight;
  } finally {
    inflight = null;
  }
}

function register() {
  try {
    loadCachedPrices();
  } catch {}

  // Цены обновляются автоматически, без участия пользователя: сразу после
  // запуска и далее раз в 10 минут. Свежие данные ложатся в кэш и отдаются
  // окну при открытии «Информационной».
  const AUTO_MS = 10 * 60 * 1000;
  const autoTick = () => {
    fetchPrices(true).catch((e) => console.error('[stand] авто-обновление цен:', e.message));
  };
  setTimeout(autoTick, 8000);
  setInterval(autoTick, AUTO_MS);

  ipcMain.handle('stand:load', () => {
    const b = loadBundle();
    if (!b) return { error: 'нет данных стенда' };
    return {
      meta: b.meta,
      traders: b.traders,
      stations: b.stations,
      items: b.items,
      crafts: b.crafts.list || [],
      craftStations: b.crafts.stations || {},
      barters: b.barters.list || [],
      barterTraders: b.barters.traders || {},
      containers: b.find.containers || {},
      containerNames: b.find.containerNames || {},
      loose: b.find.loose || {},
      mapNames: b.find.mapNames || {},
      mapIds: b.find.mapIds || {},
      extraNames: b.find.extraNames || {},
      tasks: b.use.tasks || {},
      taskNames: b.use.taskNames || {},
      craftUse: b.use.crafts || {},
      barterUse: b.use.barters || {},
      hideoutUse: b.use.hideout || {},
      prices: prices ? { at: prices.at, pvp: prices.pvp, pve: prices.pve } : null
    };
  });

  ipcMain.handle('stand:prices', async (_e, force) => {
    try {
      const p = await fetchPrices(!!force);
      return { at: p.at, pvp: p.pvp, pve: p.pve };
    } catch (e) {
      if (prices) return { at: prices.at, pvp: prices.pvp, pve: prices.pve, stale: true, error: e.message };
      return { error: e.message };
    }
  });

  ipcMain.handle('stand:icon', (_e, id) => {
    const safe = path.basename(String(id || ''));
    if (!/^[a-f0-9]{24}$/.test(safe)) return null;
    if (iconCache.has(safe)) return iconCache.get(safe);
    const p = path.join(ICON_DIR, safe + '.webp');
    if (!fs.existsSync(p)) {
      iconCache.set(safe, null);
      return null;
    }
    const url = 'data:image/webp;base64,' + fs.readFileSync(p).toString('base64');
    iconCache.set(safe, url);
    return url;
  });
}

module.exports = { register };
