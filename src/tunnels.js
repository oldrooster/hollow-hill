import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeRng, clamp, lerp, smoothstep } from './noise.js';

// Tunnels under the island: 3 to 5 small stone huts, each with stairs going down to a passage, and the
// passages meeting in a round, domed chamber deep underground. Faint lanterns light them.
// `planTunnels` picks the places while the ground is being shaped (the huts sit on levelled pads, and
// the ground has holes under them for the stairs); `createTunnels` builds them and keeps the hero in.
// Positions along a passage are `s`, metres in from its hut's door, and `l`, metres across from the middle.

const HALF = 1.5; // half the width of a passage
const ROOF = 2.92; // height of a passage at its crown
const LANDING = 1.6; // level floor inside a hut's door before the stairs go down
const HUT = 6, WALL = 0.4, HUT_TALL = 3.2, DOOR = 0.75, DOOR_TALL = 2.4, RIDGE = 1.5; // the huts, inside
const STAIR = 0.8; // drop per metre on the stairs
const COVER = 3.3; // the least rock over a passage
const SLOPE = 0.3; // the steepest a passage may climb or fall
const HUB = 7.5, HUB_WALL = 3.2, DOME = 5.8; // the chamber's radius and heights
const PAD = 7.2, PAD_EDGE = 11; // the level ground round a hut
const APRON = 1.8; // paving round a hut, which also hides the edge of the hole in the ground

const local = (h, x, z) => {
  const ox = x - h.dx, oz = z - h.dz;
  return [ox * h.ux + oz * h.uz, ox * h.lx + oz * h.lz];
};
const segmentDistance = (px, pz, ax, az, bx, bz) => {
  const dx = bx - ax, dz = bz - az, t = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
};

// `g`: the ground so far, as { natural, heightAt, routes (trails, as lists of [x, z]), pathDistance,
// site, padDistance, tree }.
export function planTunnels(seed, g) {
  const rng = makeRng(`tunnels ${seed}`);
  const want = 3 + Math.floor(rng() * 3);
  const nearRoute = (x, z, d) => g.routes.some((route) => route.some((p, i) => i > 0 && segmentDistance(x, z, ...route[i - 1], ...p) < d));
  const level = (x, z) => {
    let lo = Infinity, hi = -Infinity;
    for (let a = 0; a < 8; a++) for (const r of [0, 4, 7.5]) {
      const h = g.natural(x + Math.cos(a * 0.785) * r, z + Math.sin(a * 0.785) * r);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
    return hi - lo < 2.4 && lo > 2.2;
  };
  const fits = (x, z) => {
    const r = Math.hypot(x, z);
    return r > 34 && r < 160 && Math.hypot(x - g.tree.x, z - g.tree.z) > 48 && g.padDistance(g.site, x, z) > 20
      && g.pathDistance(x, z) > 12 && !nearRoute(x, z, 12) && level(x, z);
  };

  const padOf = (huts) => (x, z, h) => {
    for (const hut of huts) {
      const d = Math.hypot(x - hut.x, z - hut.z);
      if (d < PAD_EDGE) h = lerp(hut.y, h, smoothstep(PAD, PAD_EDGE, d));
    }
    return h;
  };
  // Lays out a passage from a hut to the chamber and works out its floor; null if it can't be dug.
  const dig = (hut, hub, surface) => {
    const S = Math.hypot(hub.x - hut.dx, hub.z - hut.dz) - HUB + 0.8; // it runs a little into the chamber
    const n = Math.ceil(S), ds = S / n, low = new Float32Array(n + 1);
    for (let i = 0; i <= n; i++) {
      const s = i * ds, x = hut.dx + hut.ux * s, z = hut.dz + hut.uz * s;
      let top = Infinity;
      for (const o of [-2.2, 0, 2.2]) top = Math.min(top, surface(x + hut.lx * o, z + hut.lz * o));
      low[i] = top - ROOF - COVER;
    }
    const smooth = low.map((_, i) => Math.min(...low.slice(Math.max(0, i - 2), i + 3)));
    for (let i = 1; i <= n; i++) smooth[i] = Math.min(smooth[i], smooth[i - 1] + SLOPE * ds);
    for (let i = n - 1; i >= 0; i--) smooth[i] = Math.min(smooth[i], smooth[i + 1] + SLOPE * ds);
    return { S, n, ds, low: smooth };
  };
  const finish = (hut, hubY, surface) => {
    const { S, n, ds, low } = hut.dug;
    const f = new Float32Array(n + 1);
    for (let i = 0; i <= n; i++) {
      const s = i * ds, stair = s <= LANDING ? hut.y : hut.y - STAIR * (s - LANDING);
      f[i] = Math.max(Math.min(low[i], hubY + SLOPE * Math.max(0, S - 0.8 - s)), stair);
    }
    // The stairs must reach the chamber's floor in time, and every passage must stay under the ground.
    if (Math.abs(f[n] - hubY) > 0.05) return false;
    for (let i = 0; i <= n; i++) {
      const s = i * ds;
      if (s < HUT + 0.05 || s > S - 1.5) continue;
      for (const o of [-1.7, 0, 1.7])
        if (f[i] + ROOF > surface(hut.dx + hut.ux * s + hut.lx * o, hut.dz + hut.uz * s + hut.lz * o) - 0.5) return false;
    }
    Object.assign(hut, { S, n, ds, f });
    return true;
  };

  for (let attempt = 0; attempt < 12; attempt++) {
    // Entrances spread about the island
    const spots = [];
    for (let i = 0; i < 500 && spots.length < want; i++) {
      const a = rng() * Math.PI * 2, r = 34 + rng() * 126, x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (spots.every((p) => Math.hypot(p.x - x, p.z - z) > 60) && fits(x, z)) spots.push({ x, z });
    }
    if (spots.length < 3) continue;
    // The chamber lies between them, well away from the great tree's roots.
    const hub = { x: spots.reduce((t, p) => t + p.x, 0) / spots.length, z: spots.reduce((t, p) => t + p.z, 0) / spots.length };
    const away = Math.hypot(hub.x - g.tree.x, hub.z - g.tree.z);
    if (away < 40) {
      const k = 40 / (away || 1);
      hub.x = g.tree.x + (hub.x - g.tree.x) * k;
      hub.z = g.tree.z + (hub.z - g.tree.z) * k;
    }
    let huts = spots.map(({ x, z }) => {
      const d = Math.hypot(hub.x - x, hub.z - z) || 1, ux = (hub.x - x) / d, uz = (hub.z - z) / d;
      let y = 0;
      for (let a = 0; a < 8; a++) y += g.heightAt(x + Math.cos(a * 0.785) * 4, z + Math.sin(a * 0.785) * 4) / 8;
      return { x, z, y, ux, uz, lx: uz, lz: -ux, dx: x - ux * HUT / 2, dz: z - uz * HUT / 2 };
    });
    // Passages too near each other, or passing under the great tree, are left out.
    huts = huts.filter((h, i) => segmentDistance(g.tree.x, g.tree.z, h.x, h.z, hub.x, hub.z) > 32
      && huts.every((o, j) => j >= i || Math.abs(Math.atan2(Math.sin(Math.atan2(h.uz, h.ux) - Math.atan2(o.uz, o.ux)), Math.cos(Math.atan2(h.uz, h.ux) - Math.atan2(o.uz, o.ux)))) > 0.5));
    for (let round = 0; round < 3 && huts.length >= 3; round++) {
      const surface = (x, z) => padOf(huts)(x, z, g.heightAt(x, z));
      let hubY = Infinity;
      for (let a = 0; a < 12; a++) for (const r of [0, HUB * 0.5, HUB + 1.5]) hubY = Math.min(hubY, surface(hub.x + Math.cos(a * 0.52) * r, hub.z + Math.sin(a * 0.52) * r) - DOME - 2.6);
      for (const h of huts) {
        h.dug = dig(h, hub, surface);
        hubY = Math.min(hubY, h.dug.low[h.dug.n]);
      }
      const kept = huts.filter((h) => h.dug.S > (h.y - hubY) / STAIR + 6 && finish(h, hubY, surface));
      if (kept.length === huts.length) {
        hub.y = hubY;
        const padded = padOf(huts);
        return {
          huts, hub, padded,
          near: (x, z, r) => huts.some((h) => Math.hypot(x - h.x, z - h.z) < r),
          // Inside the ground's hole under a hut: the paving and walls hide its edges.
          hole: (x, z) => huts.some((h) => {
            if (Math.hypot(x - h.x, z - h.z) > 8) return false;
            const [s, l] = local(h, x, z);
            return Math.abs(l) < HALF + 1.2 && s > -1.2 && s < HUT + 1.2;
          }),
        };
      }
      huts = kept;
    }
  }
  return null; // no room for tunnels on this island
}

// --- Building them ---
export function createTunnels(plan, terrain, colliders) {
  const group = new THREE.Group();
  if (!plan) return { group, huts: group, contains: () => false, depth: () => 0, near: () => false, centre: null, routes: [], floorUnder: (x, z) => terrain.heightAt(x, z), update() {} };
  const { huts, hub } = plan;
  const floorOf = (h, s) => {
    if (s <= 0) return h.f[0];
    if (s >= h.S) return hub.y;
    const i = s / h.ds, k = Math.floor(i);
    return lerp(h.f[k], h.f[Math.min(k + 1, h.n)], i - k);
  };
  const roofOf = (h, s) => (s < HUT ? h.y + HUT_TALL : floorOf(h, s) + ROOF);
  const hubRoof = (r) => hub.y + HUB_WALL + (DOME - HUB_WALL) * Math.sqrt(Math.max(0, 1 - (r / HUB) ** 2));
  const at = (h, s, l, y) => new THREE.Vector3(h.dx + h.ux * s + h.lx * l, y, h.dz + h.uz * s + h.lz * l);

  // Everything is within this box; most questions are answered by it alone.
  const xs = [hub.x, ...huts.map((h) => h.x)], zs = [hub.z, ...huts.map((h) => h.z)];
  const box = [Math.min(...xs) - 12, Math.max(...xs) + 12, Math.min(...zs) - 12, Math.max(...zs) + 12];
  const top = Math.max(...huts.map((h) => h.y)) + HUT_TALL + RIDGE + 0.5;
  const nearby = (x, z) => x > box[0] && x < box[1] && z > box[2] && z < box[3];

  // The floor under a point that is in a passage, the chamber or a hut, with `below` and `above` metres
  // of leeway under the floor and over the roof; null elsewhere.
  const floorIn = (x, y, z, below, above) => {
    if (!nearby(x, z) || y > top) return null;
    const r = Math.hypot(x - hub.x, z - hub.z);
    if (r < HUB && y > hub.y - below && y < hubRoof(r) + above) return hub.y;
    for (const h of huts) {
      const [s, l] = local(h, x, z);
      if (s < 0 || s > h.S || Math.abs(l) > HALF) continue;
      const f = floorOf(h, s);
      if (y > f - below && y < roofOf(h, s) + above) return f;
    }
    return null;
  };
  const open = (x, y, z) => floorIn(x, y, z, 0.05, 0) !== null;
  terrain.below.floor = (x, z, y) => floorIn(x, y, z, 1.2, 0.4);
  terrain.below.open = open;
  const underground = (p) => p.y < terrain.heightAt(p.x, p.z) - 0.4;

  // The huts' walls as rectangles in a hut's own (l, s), with the heights they stand between. The side
  // and front walls reach down past the stairs; the back wall stops over the passage's mouth.
  const wallsOf = (h) => [
    [-HALF - WALL, -HALF, -WALL, HUT + WALL, h.y - 9, h.y + HUT_TALL],
    [HALF, HALF + WALL, -WALL, HUT + WALL, h.y - 9, h.y + HUT_TALL],
    [-HALF - WALL, HALF + WALL, HUT, HUT + WALL, h.y - 0.62, h.y + HUT_TALL],
    [-HALF - WALL, -DOOR, -WALL, 0, h.y - 9, h.y + HUT_TALL],
    [DOOR, HALF + WALL, -WALL, 0, h.y - 9, h.y + HUT_TALL],
  ];
  for (const h of huts) h.walls = wallsOf(h);
  const pushOut = (h, p, radius, height) => {
    let [s, l] = local(h, p.x, p.z);
    if (s < -2 || s > HUT + 2 || Math.abs(l) > HALF + 2) return;
    for (const [l0, l1, s0, s1, y0, y1] of h.walls) {
      if (p.y + 0.42 >= y1 || p.y + height <= y0) continue;
      const nl = clamp(l, l0, l1), ns = clamp(s, s0, s1), dl = l - nl, dsv = s - ns, d = Math.hypot(dl, dsv);
      if (d >= radius) continue;
      if (d > 1e-5) { l = nl + (dl / d) * radius; s = ns + (dsv / d) * radius; }
      else {
        const out = [l - l0, l1 - l, s - s0, s1 - s], i = out.indexOf(Math.min(...out));
        if (i === 0) l = l0 - radius; else if (i === 1) l = l1 + radius; else if (i === 2) s = s0 - radius; else s = s1 + radius;
      }
    }
    p.x = h.dx + h.ux * s + h.lx * l;
    p.z = h.dz + h.uz * s + h.lz * l;
  };
  const solid = (x, y, z) => huts.some((h) => {
    const [s, l] = local(h, x, z);
    if (s < -WALL - 0.4 || s > HUT + WALL + 0.4 || Math.abs(l) > HALF + WALL + 0.4) return false;
    if (y > h.y + HUT_TALL && y < h.y + HUT_TALL + RIDGE + 0.2) return true; // under the roof
    return h.walls.some(([l0, l1, s0, s1, y0, y1]) => l > l0 && l < l1 && s > s0 && s < s1 && y > y0 && y < y1);
  });

  colliders.addShape({
    resolve(p, radius, height) {
      if (!nearby(p.x, p.z)) return;
      for (const h of huts) pushOut(h, p, radius, height);
      if (!underground(p)) return;
      // Down below, stay within the passages and the chamber.
      let best = null, most = Infinity;
      const r = Math.hypot(p.x - hub.x, p.z - hub.z), room = HUB - radius;
      if (p.y > hub.y - 0.8 && p.y < hub.y + DOME) {
        if (r <= room) return;
        best = [hub.x + ((p.x - hub.x) * room) / r, hub.z + ((p.z - hub.z) * room) / r];
        most = r - room;
      }
      for (const h of huts) {
        const [s, l] = local(h, p.x, p.z), sc = clamp(s, 0, h.S), f = floorOf(h, sc);
        if (p.y < f - 0.8 || p.y > roofOf(h, sc)) continue;
        const lc = clamp(l, -(HALF - radius), HALF - radius);
        if (sc === s && lc === l) return;
        const d = Math.hypot(s - sc, l - lc);
        if (d < most) { most = d; best = [h.dx + h.ux * sc + h.lx * lc, h.dz + h.uz * sc + h.lz * lc]; }
      }
      if (best) [p.x, p.z] = best;
    },
    ground: () => -Infinity, // floors come through terrain.floorAt
    ceiling(p) {
      if (!nearby(p.x, p.z)) return Infinity;
      const r = Math.hypot(p.x - hub.x, p.z - hub.z);
      if (r < HUB && p.y > hub.y - 0.8 && p.y < hub.y + DOME) return hubRoof(r);
      for (const h of huts) {
        const [s, l] = local(h, p.x, p.z);
        if (s < 0 || s > h.S || Math.abs(l) > HALF) continue;
        const f = floorOf(h, s);
        if (p.y > f - 0.8 && p.y < roofOf(h, s)) return roofOf(h, s);
      }
      return Infinity;
    },
    // The view stops at rock, the huts' walls and their roofs.
    camera(o, d, best) {
      if (!nearby(o.x, o.z)) return best;
      const inside = open(o.x, o.y, o.z);
      if (!inside && !huts.some((h) => Math.hypot(o.x - h.x, o.z - h.z) < 14)) return best;
      for (let t = 0.25; t < best; t += 0.15) {
        const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
        if (solid(x, y, z) || (y < terrain.heightAt(x, z) - 0.05 && !open(x, y, z))) return Math.max(0.3, t - 0.2);
      }
      return best;
    },
  });

  // --- Lamps ---
  const lamps = []; // { p, power, wall (direction to the wall it hangs on), baked }
  for (const h of huts) {
    for (let s = HUT + 5, side = 1; s < h.S - 3; s += 14, side = -side)
      lamps.push({ p: at(h, s, side * 1.36, floorOf(h, s) + 2.05), power: 1, wall: [h.lx * side, h.lz * side], baked: true });
    lamps.push({ p: at(h, -WALL - 0.14, 1.15, h.y + 2.3), power: 1, wall: [-h.ux, -h.uz], baked: false }); // by the door
  }
  const gaps = huts.map((h) => Math.atan2(-h.uz, -h.ux)); // where each passage enters the chamber, seen from its middle
  const inGap = (a, w) => gaps.some((g) => Math.abs(Math.atan2(Math.sin(a - g), Math.cos(a - g))) < w);
  for (let i = 0, k = 0; i < 12 && k < 5; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.2;
    if (inGap(a, 0.42)) continue;
    k++;
    lamps.push({ p: new THREE.Vector3(hub.x + Math.cos(a) * (HUB - 0.14), hub.y + 2.2, hub.z + Math.sin(a) * (HUB - 0.14)), power: 1, wall: [Math.cos(a), Math.sin(a)], baked: true });
    i += 1;
  }
  // A fire basket hung from the top of the dome, leaving the floor below clear for what lairs there
  const brazier = new THREE.Vector3(hub.x, hub.y + DOME - 1.45, hub.z);

  // --- Shapes ---
  const C = (hex) => new THREE.Color(hex);
  const STONE = C('#8b8277'), FLOOR = C('#6f675d'), STEP = C('#7d7469'), HUTWALL = C('#a39a8b'), FRAME = C('#7b7368'), SLATE = C('#4b4f58'), PAVE = C('#8e877a');
  const pieces = [], hutPieces = [];
  const tint = (g, color, vary = 0.08) => {
    g = g.index ? g.toNonIndexed() : g;
    for (const a of ['uv', 'uv1', 'uv2']) g.deleteAttribute(a);
    const n = g.attributes.position.count, c = new Float32Array(n * 3), p = g.attributes.position;
    for (let i = 0; i < n; i++) {
      const k = 1 + vary * Math.sin(p.getX(i) * 1.7 + p.getZ(i) * 2.3 + p.getY(i) * 3.1);
      c[i * 3] = color.r * k; c[i * 3 + 1] = color.g * k; c[i * 3 + 2] = color.b * k;
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    if (!g.attributes.normal) g.computeVertexNormals();
    return g;
  };
  const surface = (points, columns, rows, color) => { // a grid of points into a skin
    const g = new THREE.BufferGeometry(), index = [];
    g.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap((v) => [v.x, v.y, v.z]), 3));
    for (let i = 0; i < rows - 1; i++)
      for (let j = 0; j < columns - 1; j++) {
        const a = i * columns + j, b = a + 1, c = a + columns, d = c + 1;
        index.push(a, c, b, b, c, d);
      }
    g.setIndex(index);
    g.computeVertexNormals();
    return tint(g, color);
  };
  // A box in a hut's own (l, s, y)
  const frame = (h) => new THREE.Matrix4().makeBasis(new THREE.Vector3(h.lx, 0, h.lz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(h.ux, 0, h.uz)).setPosition(h.dx, 0, h.dz);
  const block = (list, h, l0, l1, s0, s1, y0, y1, color) => list.push(tint(new THREE.BoxGeometry(l1 - l0, y1 - y0, s1 - s0).translate((l0 + l1) / 2, (y0 + y1) / 2, (s0 + s1) / 2).applyMatrix4(frame(h)), color));

  const PROFILE = [[1.5, -0.5], [1.5, 0], [1.58, 0.9], [1.52, 1.9], [1.25, 2.45], [0.7, 2.8], [0, ROOF], [-0.7, 2.8], [-1.25, 2.45], [-1.52, 1.9], [-1.58, 0.9], [-1.5, 0], [-1.5, -0.5]]; // its sides reach a little under the floor, so no crack shows where floors meet
  for (const h of huts) {
    // The passage, from the back of the hut to inside the chamber
    const n = Math.ceil(h.S - HUT), rings = [], floor = [];
    for (let i = 0; i <= n; i++) {
      const s = lerp(HUT, h.S, i / n), f = floorOf(h, s);
      for (const [l, y] of PROFILE) rings.push(at(h, s, l, f + y));
      floor.push(at(h, s, -HALF, f), at(h, s, HALF, f));
    }
    pieces.push(surface(rings, PROFILE.length, n + 1, STONE), surface(floor, 2, n + 1, FLOOR));
    // Its mouth: stone above the arch up to the hut's floor, under the back wall
    const mouth = [];
    for (const [l, y] of PROFILE) mouth.push(at(h, HUT, l, floorOf(h, HUT) + y), at(h, HUT, l, h.y + 0.02));
    pieces.push(surface(mouth, 2, PROFILE.length, STONE));
    // A collar where it meets the chamber, closing the gap between its arch and the opening in the wall
    {
      // Just inside the chamber's wall; its outer edge reaches round behind the wall either side.
      const s = h.S - 0.75, f = floorOf(h, s), collar = [], W = 2.3, TOP = ROOF + 0.3;
      for (const [l, y] of PROFILE) {
        const k = Math.min(W / Math.max(Math.abs(l), 1e-3), (TOP - 1) / Math.max(y - 1, 1e-3));
        collar.push(at(h, s, l, f + y), at(h, s, y < 1 ? Math.sign(l) * W : l * k, f + (y < 1 ? y : 1 + (y - 1) * k)));
      }
      pieces.push(surface(collar, 2, PROFILE.length, STONE));
      block(pieces, h, -W, W, s - 0.08, s + 0.08, Math.min(f, hub.y) - 0.6, Math.max(f, hub.y) + 0.01, STONE); // a sill under it
    }
    // Stairs, from the landing down until the floor levels out. Inside the hut there is no passage floor
    // yet, so every tread is laid there even where the way down pauses on a flat stretch.
    for (let s = LANDING; s < h.S - 1; s += 0.25) {
      const a = floorOf(h, s), b = floorOf(h, s + 0.25);
      if (a - b < 0.1 && s >= HUT) break;
      block(pieces, h, -HALF, HALF, s, s + 0.25, Math.min(a, b) - 0.35, Math.max((a + b) / 2, Math.min(a, b) + 0.02), STEP);
    }
    // The stairwell's sides inside the hut, and the landing by the door
    const sides = [[], []];
    for (let i = 0; i <= 12; i++) {
      const s = lerp(LANDING, HUT, i / 12), f = floorOf(h, s) - 0.4;
      sides[0].push(at(h, s, -HALF, f), at(h, s, -HALF, h.y + 0.02));
      sides[1].push(at(h, s, HALF, h.y + 0.02), at(h, s, HALF, f));
    }
    pieces.push(surface(sides[0], 2, 13, STONE), surface(sides[1], 2, 13, STONE));
    block(pieces, h, -HALF, HALF, LANDING - 0.02, LANDING, floorOf(h, LANDING + 0.1) - 0.3, h.y, STEP);

    // The hut: walls, a door, a pitched slate roof, a floor and paving round it
    block(hutPieces, h, -HALF, HALF, -WALL, LANDING, h.y - 0.3, h.y + 0.03, PAVE);
    block(hutPieces, h, -HALF - WALL - APRON, HALF + WALL + APRON, -WALL - APRON, -WALL, h.y - 0.6, h.y + 0.03, PAVE);
    block(hutPieces, h, -HALF - WALL - APRON, HALF + WALL + APRON, HUT + WALL, HUT + WALL + APRON, h.y - 0.6, h.y + 0.03, PAVE);
    for (const k of [-1, 1]) block(hutPieces, h, k < 0 ? -HALF - WALL - APRON : HALF + WALL, k < 0 ? -HALF - WALL : HALF + WALL + APRON, -WALL, HUT + WALL, h.y - 0.6, h.y + 0.03, PAVE);
    for (const [l0, l1, s0, s1, y0, y1] of h.walls) block(hutPieces, h, l0, l1, s0, s1, Math.max(y0, h.y - (s0 >= HUT ? 0.05 : 0.3)), y1, HUTWALL);
    block(hutPieces, h, -DOOR, DOOR, -WALL, 0, h.y + DOOR_TALL, h.y + HUT_TALL, HUTWALL); // over the door
    block(hutPieces, h, -DOOR - 0.12, DOOR + 0.12, -WALL - 0.06, -WALL + 0.02, h.y + DOOR_TALL, h.y + DOOR_TALL + 0.28, FRAME); // lintel
    for (const k of [-1, 1]) block(hutPieces, h, k * DOOR - 0.12 * (k < 0 ? 1 : 0), k * DOOR + 0.12 * (k > 0 ? 1 : 0), -WALL - 0.06, -WALL + 0.02, h.y, h.y + DOOR_TALL, FRAME); // jambs
    const span = HALF + WALL + 0.35, slant = Math.hypot(span, RIDGE), pitch = Math.atan2(RIDGE, span);
    for (const k of [-1, 1]) {
      const g = new THREE.BoxGeometry(slant, 0.16, HUT + 2 * WALL + 0.6).translate(0, 0.08, 0).rotateZ(-k * pitch).translate(k * span / 2, h.y + HUT_TALL + RIDGE / 2, HUT / 2);
      hutPieces.push(tint(g.applyMatrix4(frame(h)), SLATE, 0.04));
    }
    for (const s of [-WALL, HUT + WALL]) { // gables
      const shape = new THREE.Shape([new THREE.Vector2(-HALF - WALL, 0), new THREE.Vector2(HALF + WALL, 0), new THREE.Vector2(0, RIDGE)]);
      const g = new THREE.ExtrudeGeometry(shape, { depth: WALL, bevelEnabled: false }).translate(0, h.y + HUT_TALL, s < 0 ? -WALL : HUT);
      hutPieces.push(tint(g.applyMatrix4(frame(h)), HUTWALL));
    }
  }
  // The chamber: a paved floor, a wall with an opening for each passage, a low dome, and a brazier
  {
    const floor = new THREE.CircleGeometry(HUB + 0.5, 40).rotateX(-Math.PI / 2).translate(hub.x, hub.y, hub.z);
    pieces.push(tint(floor, FLOOR));
    const sides = 56;
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2, a1 = ((i + 1) / sides) * Math.PI * 2, mid = (a0 + a1) / 2;
      const from = inGap(mid, Math.asin(1.62 / HUB)) ? ROOF : -0.4;
      const quad = [a0, a1].flatMap((a) => [new THREE.Vector3(hub.x + Math.cos(a) * HUB, hub.y + from, hub.z + Math.sin(a) * HUB), new THREE.Vector3(hub.x + Math.cos(a) * HUB, hub.y + HUB_WALL + 0.25, hub.z + Math.sin(a) * HUB)]);
      pieces.push(surface(quad, 2, 2, STONE));
    }
    const dome = new THREE.SphereGeometry(HUB + 0.04, 56, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, (DOME - HUB_WALL) / HUB, 1).translate(hub.x, hub.y + HUB_WALL, hub.z);
    pieces.push(tint(dome, STONE));
    pieces.push(tint(new THREE.CylinderGeometry(0.62, 0.38, 0.4, 12, 1, true).translate(hub.x, brazier.y - 0.12, hub.z), FRAME, 0.02));
    for (let i = 0; i < 3; i++) { // its chains
      const a = (i / 3) * Math.PI * 2, x = hub.x + Math.cos(a) * 0.55, z = hub.z + Math.sin(a) * 0.55, top = hub.y + DOME;
      pieces.push(tint(new THREE.CylinderGeometry(0.025, 0.025, top - brazier.y, 4).translate(x, (top + brazier.y) / 2, z), FRAME, 0.02));
    }
    for (let i = 0; i < 6; i++) { // pillars round the wall, between the openings
      const a = (i / 6) * Math.PI * 2 + 0.5;
      if (inGap(a, 0.38)) continue;
      pieces.push(tint(new THREE.CylinderGeometry(0.28, 0.34, HUB_WALL, 10).translate(hub.x + Math.cos(a) * (HUB - 0.3), hub.y + HUB_WALL / 2, hub.z + Math.sin(a) * (HUB - 0.3)), FRAME));
    }
  }

  // Lamplight is baked into the stone: each vertex is lit by the lanterns near it.
  const bake = (g, lit) => {
    const p = g.attributes.position, glow = new Float32Array(p.count), v = new THREE.Vector3();
    if (lit) for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      let sum = 0.01;
      for (const lamp of lamps) {
        if (!lamp.baked) continue;
        const d = v.distanceTo(lamp.p);
        if (d < 6) sum += lamp.power * (1 - d / 6) ** 2;
      }
      const b = v.distanceTo(brazier);
      if (b < 9) sum += 1.4 * (1 - b / 9) ** 2;
      glow[i] = Math.min(sum, 1.5);
    }
    return g.setAttribute('lamp', new THREE.BufferAttribute(glow, 1));
  };
  const uniforms = { uLampColor: { value: new THREE.Color(1, 0.56, 0.24).multiplyScalar(1.2) }, uFlicker: { value: 1 } };
  const stone = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  stone.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float lamp; varying float vLamp; varying vec3 vStone; varying vec3 vStoneNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLamp = lamp; vStone = (modelMatrix * vec4(position, 1.)).xyz; vStoneNormal = normalize(mat3(modelMatrix) * normal);');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uLampColor; uniform float uFlicker; varying float vLamp; varying vec3 vStone; varying vec3 vStoneNormal;
        float stoneHash(vec2 p){ p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        { // flagstones underfoot and overhead, courses of blocks on the walls
          vec3 n = normalize(vStoneNormal);
          vec2 uv;
          if (abs(n.y) > .6) uv = vStone.xz / .9;
          else {
            vec2 along = normalize(vec2(-n.z, n.x) + 1e-5);
            uv = vec2(dot(vStone.xz, along) / .8, vStone.y / .42);
            uv.x += mod(floor(uv.y), 2.) * .5;
          }
          vec2 cell = floor(uv), f = fract(uv);
          float mortar = smoothstep(0., .07, min(min(f.x, 1. - f.x) * .8, min(f.y, 1. - f.y)));
          diffuseColor.rgb *= (.8 + .32 * stoneHash(cell)) * mix(.5, 1., mortar);
        }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uLampColor * vLamp * uFlicker;');
  };
  const below = new THREE.Mesh(mergeGeometries(pieces.map((g) => bake(g, true))), stone);
  below.receiveShadow = true;
  const above = new THREE.Mesh(mergeGeometries(hutPieces.map((g) => bake(g, false))), stone);
  above.castShadow = above.receiveShadow = true;
  group.add(below, above);

  // Lanterns: iron cages on brackets with a glowing flame inside, and a soft halo round each
  const cage = mergeGeometries([
    new THREE.ConeGeometry(0.12, 0.09, 4).rotateY(Math.PI / 4).translate(0, 0.15, 0),
    new THREE.CylinderGeometry(0.09, 0.09, 0.03, 4).rotateY(Math.PI / 4).translate(0, -0.1, 0),
    ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, z]) => new THREE.BoxGeometry(0.014, 0.22, 0.014).translate(x * 0.065, 0.02, z * 0.065)),
    new THREE.BoxGeometry(0.025, 0.025, 0.22).translate(0, 0.2, -0.11), // bracket to the wall (-z)
  ].map((g) => g.toNonIndexed()));
  const hung = lamps.length;
  const cages = new THREE.InstancedMesh(cage, new THREE.MeshLambertMaterial({ color: '#2b2724' }), hung);
  const flames = new THREE.InstancedMesh(new THREE.SphereGeometry(0.055, 8, 6).scale(1, 1.4, 1), new THREE.MeshBasicMaterial({ color: '#ffb35c' }), hung + 1);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  lamps.forEach((lamp, i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-lamp.wall[0], -lamp.wall[1]));
    cages.setMatrixAt(i, m.compose(lamp.p, q, one));
    flames.setMatrixAt(i, m.compose(lamp.p, q, one));
  });
  flames.setMatrixAt(hung, m.compose(brazier.clone().setY(brazier.y + 0.15), q.identity(), new THREE.Vector3(2.4, 3.6, 2.4)));
  const halo = document.createElement('canvas');
  halo.width = halo.height = 64;
  const ctx = halo.getContext('2d'), grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,190,110,0.9)');
  grad.addColorStop(0.35, 'rgba(255,140,60,0.25)');
  grad.addColorStop(1, 'rgba(255,120,40,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const glowPoints = new THREE.Points(
    new THREE.BufferGeometry().setFromPoints([...lamps.map((l) => l.p), brazier, brazier.clone().setY(brazier.y + 0.3)]),
    new THREE.PointsMaterial({ map: new THREE.CanvasTexture(halo), size: 1.5, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: '#ffffff' }));
  for (const o of [cages, flames, glowPoints]) o.frustumCulled = false;
  group.add(cages, flames, glowPoints);

  const inHut = (p) => huts.some((h) => {
    const [s, l] = local(h, p.x, p.z);
    return s > 0 && s < HUT && Math.abs(l) < HALF && p.y > h.y - 9 && p.y < h.y + HUT_TALL;
  });
  return {
    group,
    huts: above, // for arrows to strike
    plan,
    // Inside a hut or down in the tunnels
    contains: (p) => nearby(p.x, p.z) && (inHut(p) || (open(p.x, p.y + 0.5, p.z) && underground(p))),
    // How far into the gloom a point is, from 0 at the surface to 1 a couple of metres down
    depth: (p) => (nearby(p.x, p.z) && open(p.x, p.y, p.z) ? clamp((terrain.heightAt(p.x, p.z) - p.y - 0.3) / 1.6, 0, 1) : 0),
    near: (x, z, r) => plan.near(x, z, r),
    centre: new THREE.Vector3(hub.x, hub.y, hub.z),
    radius: HUB,
    // The way out from the chamber along each passage: points down its middle, up the stairs and out of the door.
    routes: huts.map((h) => {
      const way = [];
      for (let s = h.S - 0.8; s > LANDING; s -= 1.5) way.push(at(h, s, 0, floorOf(h, s)));
      way.push(at(h, LANDING - 0.6, 0, h.y), at(h, -2.2, 0, h.y), at(h, -6, 0, h.y));
      return way;
    }),
    // The floor of the chamber or passage over or under a spot, whatever the height; else the ground.
    floorUnder(x, z) {
      if (Math.hypot(x - hub.x, z - hub.z) < HUB) return hub.y;
      for (const h of huts) {
        const [s, l] = local(h, x, z);
        if (s >= 0 && s <= h.S && Math.abs(l) <= HALF) return floorOf(h, s);
      }
      return terrain.heightAt(x, z);
    },
    update(time) {
      const flicker = 0.9 + 0.06 * Math.sin(time * 7.3) + 0.04 * Math.sin(time * 13.1 + 1.3);
      uniforms.uFlicker.value = flicker;
      glowPoints.material.opacity = flicker;
    },
  };
}
