// Разбор имени файла скриншота Tarkov:
// 2026-12-06[17-13]_-145.61, 24.17, 311.19_0.00000, 0.97540, 0.00000, 0.22046_16.61 (0).png
// поля: дата[время] _ x, y, z _ quat x, y, z, w _ внутриигровое время (индекс)
const RE = /^(\d{4})-(\d{2})-(\d{2})\[(\d{2})-(\d{2})\]_(-?[\d.]+),\s*(-?[\d.]+),\s*(-?[\d.]+)_(-?[\d.]+),\s*(-?[\d.]+),\s*(-?[\d.]+),\s*(-?[\d.]+)_(-?[\d.]+)/;

function parseScreenshotName(name) {
  const m = RE.exec(name);
  if (!m) return null;
  const [, y, mo, d, h, mi, x, py, z, qx, qy, qz, qw, t] = m;
  const quat = { x: +qx, y: +qy, z: +qz, w: +qw };
  return {
    name,
    takenAt: new Date(+y, +mo - 1, +d, +h, +mi).getTime(),
    x: +x, y: +py, z: +z,           // игровые координаты (y — высота)
    quat,
    yaw: yawFromQuat(quat),
    raidClock: +t,                   // внутриигровые минуты рейда
    size: 0,
    mtime: 0
  };
}

// Направление взгляда на карте: берём вектор forward (0,0,-1) в мире,
// повёрнутый кватернионом, и проецируем на плоскость XZ.
function yawFromQuat(q) {
  const { x, y, z, w } = q;
  // forward = q * (0,0,-1) * q^-1
  const fx = -2 * (x * z + w * y);
  const fz = -(1 - 2 * (x * x + y * y));
  return Math.atan2(fx, fz); // радианы, 0 — на +Z
}

module.exports = { parseScreenshotName, yawFromQuat };
