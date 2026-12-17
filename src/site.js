import { clamp, lerp, smoothstep } from './noise.js';

// Finds a spot for the beach house on any island, levels it, and routes a trail to it.
// Uses no random numbers, so adding the house leaves the rest of each world as it was.

const COS = [1, 0, -1, 0], SIN = [0, 1, 0, -1];

// The house is drawn in its own metres with +x facing the sea. `turn` is quarter turns.
export function placement(x, z, turn, y = 0) {
  const c = COS[turn], s = SIN[turn];
  return {
    x, y, z, turn,
    toWorld: (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c],
    toLocal: (wx, wz) => [(wx - x) * c - (wz - z) * s, (wx - x) * s + (wz - z) * c],
  };
}

const PAD = [-7, -6, 6.6, 6.8]; // level ground: x0, z0, x1, z1
const outside = ([x0, z0, x1, z1], x, z) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
export const padDistance = (place, x, z) => outside(PAD, ...place.toLocal(x, z));

export function findSite(heightAt) {
  let best = null, bestScore = Infinity;
  for (let x = -185; x <= 185; x += 5)
    for (let z = -185; z <= 185; z += 5) {
      const r = Math.hypot(x, z), h = heightAt(x, z);
      if (r < 75 || h < 1.2 || h > 12) continue;
      for (let turn = 0; turn < 4; turn++) {
        const p = placement(x, z, turn);
        const shore = (side) => {
          for (let t = 6; t < 46; t += 2) if (heightAt(...p.toWorld(t, side)) < -0.2) return t;
          return 60;
        };
        const ahead = shore(0);
        if (ahead > 40) continue;
        let score = Math.abs(ahead - 20) * 0.35 + (shore(-9) + shore(9)) * 0.06 + Math.abs(h - 3.4) * 0.6 + r * 0.012;
        for (const t of [10, 20, 35, 50]) for (const side of [-14, 0, 14]) // open water, not a narrow inlet
          if (heightAt(...p.toWorld(ahead + t, side)) > 0) score += 2.5;
        let low = h, high = h;
        for (const lx of [-8, 0, 7]) for (const lz of [-7, 0, 7]) {
          const g = heightAt(...p.toWorld(lx, lz));
          low = Math.min(low, g);
          high = Math.max(high, g);
        }
        score += (high - low) * 0.7 + (low < 0.8 ? 6 : 0);
        if (score < bestScore) {
          bestScore = score;
          best = placement(x, z, turn, clamp((low + high + h) / 3, 2.4, 6.5));
          best.shore = ahead;
        }
      }
    }
  return best ?? placement(120, 0, 0, 3); // every island has a shore, but never leave the house out
}

// Flat under the house, easing into the natural ground, and nothing higher than the deck in front.
export function levelled(place, x, z, h) {
  const [lx, lz] = place.toLocal(x, z), d = outside(PAD, lx, lz);
  if (lx > 4 && lx < 60) {
    const cap = place.y - Math.max(0, lx - 6.6) * 0.09, inView = 1 - smoothstep(10 + lx * 0.3, 18 + lx * 0.5, Math.abs(lz));
    if (h > cap) h = lerp(h, cap, inView);
  }
  return lerp(place.y, h, smoothstep(0.8, 11, d));
}

// The great tree stands behind the mansion as seen from the start, off to one side and well clear
// of the beach house. `facing` is the direction of its first step; `spin` is which way the stairs wind.
export const TREE_PAD = 19;
export function findTreeSite(heightAt, house) {
  let best = { x: 60, z: -75 }, bestScore = Infinity;
  for (let x = -120; x <= 120; x += 5)
    for (let z = -130; z <= 60; z += 5) {
      const r = Math.hypot(x, z), h = heightAt(x, z);
      if (r < 68 || r > 130 || h < 2.5 || Math.hypot(x - house.x, z - house.z) < 72) continue;
      const [lx, lz] = house.toLocal(x, z);
      let low = h, high = h;
      for (let i = 0; i < 16; i++) {
        const a = (i / 8) * Math.PI, d = i < 8 ? 14 : 26, g = heightAt(x + Math.cos(a) * d, z + Math.sin(a) * d);
        low = Math.min(low, g);
        high = Math.max(high, g);
      }
      const aside = Math.abs(Math.atan2(x, 46 - z));
      const score = (high - low) * 0.55 + (low < 1.2 ? 12 : 0) + Math.abs(aside - 0.42) * 14 + Math.abs(r - 100) * 0.12 + (lx > 0 && Math.abs(lz) < 45 ? 20 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = { x, z };
      }
    }
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += heightAt(best.x + Math.cos(i) * 14, best.z + Math.sin(i) * 14);
  best.y = clamp(sum / 12, 2.6, 18);
  best.facing = Math.atan2(20 - best.z, -best.x);
  best.spin = Math.abs(Math.round(best.x + best.z)) % 2 ? 1 : -1;
  return best;
}
export const flattenedForTree = (tree, x, z, h) => lerp(tree.y, h, smoothstep(TREE_PAD, TREE_PAD + 22, Math.hypot(x - tree.x, z - tree.z)));

// Cheapest walking route over a 5 m grid, steering round water, steep slopes and the mansion.
export function findTrail(heightAt, from, goalAt, place, tree) {
  const STEP = 5, n = 81, half = 200, at = (i) => [(i % n) * STEP - half, Math.floor(i / n) * STEP - half];
  const index = (x, z) => Math.round((z + half) / STEP) * n + Math.round((x + half) / STEP);
  const start = index(...from), goal = index(...goalAt);
  const cost = new Float64Array(n * n).fill(Infinity), prev = new Int32Array(n * n).fill(-1);
  const heap = [[0, start]];
  cost[start] = 0;
  const swap = (a, b) => ([heap[a], heap[b]] = [heap[b], heap[a]]);
  while (heap.length) {
    const [c, i] = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      for (let k = 0; ;) {
        let m = k;
        for (const q of [2 * k + 1, 2 * k + 2]) if (q < heap.length && heap[q][0] < heap[m][0]) m = q;
        if (m === k) break;
        swap(k, m);
        k = m;
      }
    }
    if (i === goal) break;
    if (c > cost[i]) continue;
    const [x, z] = at(i), h = heightAt(x, z);
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const cx = (i % n) + dx, cz = Math.floor(i / n) + dz;
        if ((!dx && !dz) || cx < 0 || cz < 0 || cx >= n || cz >= n) continue;
        const j = cz * n + cx, [nx, nz] = at(j), run = Math.hypot(dx, dz) * STEP, nh = heightAt(nx, nz);
        const steep = Math.abs(nh - h) / run;
        let weight = 1 + steep * steep * 25;
        if (nh < 1) weight += 40;
        if (Math.hypot(nx, nz) < 17) weight += 60;
        if (padDistance(place, nx, nz) < 1 && j !== goal) weight += 8;
        if (Math.hypot(nx - tree.x, nz - tree.z) < TREE_PAD && j !== goal) weight += 5;
        const total = c + run * weight;
        if (total >= cost[j]) continue;
        cost[j] = total;
        prev[j] = i;
        heap.push([total, j]);
        for (let k = heap.length - 1; k && heap[(k - 1) >> 1][0] > heap[k][0]; k = (k - 1) >> 1) swap(k, (k - 1) >> 1);
      }
  }
  let points = [goalAt];
  for (let i = prev[goal]; i >= 0 && i !== start; i = prev[i]) points.push(at(i));
  points.push(from);
  for (let pass = 0; pass < 3; pass++) { // round off the corners
    const next = [points[0]];
    for (let i = 0; i < points.length - 1; i++) {
      const [a, b] = [points[i], points[i + 1]];
      next.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    next.push(points.at(-1));
    points = next;
  }
  return points.reverse(); // mansion first
}
