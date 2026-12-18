// Static collision: upright cylinders (trees, rocks) in a grid, axis-aligned boxes (houses), and
// shapes that work out their own answers (the great tree).

const CELL = 8;
const key = (x, z) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
export const STEP_UP = 0.42;

export function createColliders() {
  const cylinders = new Map();
  const boxes = [], shapes = [];

  return {
    boxes,
    // `bottom`, if given, is how far down it reaches: the tunnels pass beneath trees and rocks.
    addCylinder(x, z, r, top, bottom = -Infinity) {
      const k = key(x, z);
      if (!cylinders.has(k)) cylinders.set(k, []);
      cylinders.get(k).push({ x, z, r, top, bottom });
    },
    addShape: (shape) => shapes.push(shape),
    // `camera: false` marks things the camera may pass through, such as furniture.
    addBox(x0, y0, z0, x1, y1, z1, camera = true) {
      boxes.push({ x0, y0, z0, x1, y1, z1, camera });
    },

    // Pushes an upright body out of anything it overlaps.
    resolve(p, radius, height) {
      for (const s of shapes) s.resolve(p, radius, height);
      for (let dx = -1; dx <= 1; dx++)
        for (let dz = -1; dz <= 1; dz++)
          for (const c of cylinders.get(key(p.x + dx * CELL, p.z + dz * CELL)) ?? []) {
            const ox = p.x - c.x, oz = p.z - c.z, d = Math.hypot(ox, oz) || 1e-4, r = c.r + radius;
            if (d < r && p.y + STEP_UP < c.top && p.y + height > c.bottom) {
              p.x = c.x + (ox / d) * r;
              p.z = c.z + (oz / d) * r;
            }
          }
      for (const b of boxes) {
        if (p.y + STEP_UP >= b.y1 || p.y + height <= b.y0) continue;
        const nx = Math.max(b.x0, Math.min(p.x, b.x1)), nz = Math.max(b.z0, Math.min(p.z, b.z1));
        const ox = p.x - nx, oz = p.z - nz, d = Math.hypot(ox, oz);
        if (d >= radius) continue;
        if (d > 1e-5) {
          p.x = nx + (ox / d) * radius;
          p.z = nz + (oz / d) * radius;
        } else {
          const out = [p.x - b.x0, b.x1 - p.x, p.z - b.z0, b.z1 - p.z];
          const i = out.indexOf(Math.min(...out));
          if (i === 0) p.x = b.x0 - radius;
          else if (i === 1) p.x = b.x1 + radius;
          else if (i === 2) p.z = b.z0 - radius;
          else p.z = b.z1 + radius;
        }
      }
    },

    // Highest standable surface under the body, starting from the terrain height.
    groundUnder(p, radius, terrainY) {
      let y = terrainY;
      const r = radius * 0.6, limit = p.y + STEP_UP;
      for (const b of boxes)
        if (b.y1 > y && b.y1 <= limit && p.x > b.x0 - r && p.x < b.x1 + r && p.z > b.z0 - r && p.z < b.z1 + r) y = b.y1;
      for (let dx = -1; dx <= 1; dx++)
        for (let dz = -1; dz <= 1; dz++)
          for (const c of cylinders.get(key(p.x + dx * CELL, p.z + dz * CELL)) ?? [])
            if (c.top > y && c.top <= limit && Math.hypot(p.x - c.x, p.z - c.z) < c.r) y = c.top;
      for (const s of shapes) y = Math.max(y, s.ground(p, limit));
      return y;
    },

    // Lowest ceiling above the head, so jumping indoors bumps rather than tunnels.
    ceilingOver(p, radius, height) {
      let y = Infinity;
      for (const b of boxes)
        if (b.y0 >= p.y + height - 0.3 && b.y0 < y && p.x > b.x0 - radius && p.x < b.x1 + radius && p.z > b.z0 - radius && p.z < b.z1 + radius)
          y = b.y0;
      for (const s of shapes) y = Math.min(y, s.ceiling(p));
      return y;
    },

    // Distance along a ray before it meets a wall, up to `max`.
    castCamera(o, d, max, pad) {
      let best = max;
      for (const b of boxes) {
        if (!b.camera) continue;
        let t0 = -Infinity, t1 = Infinity;
        for (const a of ['x', 'y', 'z']) {
          const lo = b[a + '0'] - pad, hi = b[a + '1'] + pad;
          if (Math.abs(d[a]) < 1e-7) {
            if (o[a] < lo || o[a] > hi) t0 = Infinity;
            continue;
          }
          const u = (lo - o[a]) / d[a], v = (hi - o[a]) / d[a];
          t0 = Math.max(t0, Math.min(u, v));
          t1 = Math.min(t1, Math.max(u, v));
        }
        if (t0 > 0 && t0 <= t1 && t0 < best) best = t0;
      }
      for (const s of shapes) best = s.camera(o, d, best);
      return best;
    },
  };
}
