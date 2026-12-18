import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeRng, clamp, lerp, smoothstep } from './noise.js';
import { packLayers, wrapSurface } from './textures.js';
import { STEP_UP } from './colliders.js';
import { SEASON, WINTER } from './season.js';

// The great tree: up to ten times as tall as the mansion, with a staircase winding up the trunk to an
// elven house. Its size, branches, lanterns and mushrooms come from the world's seed, so each tree
// differs: the trunk and stairs grow from 30% to 100% of the full height. The stairs, platform and house
// stay the same size for her, and the crown always rises well clear of the house.
// Heights are measured from the foot of the tree. Positions use a distance from the trunk's centre
// and `t`, the angle walked round the trunk since the first step.

const TAU = Math.PI * 2, T = 3 * TAU; // the stairs go three times round
// Set by `sizeTree` for each world: the platform height, the steps up to it (each about 20 cm), how
// much of the full crown there is, and the height of the top.
let P = 76, STEPS = 380, RISE = P / STEPS, STEP = T / STEPS, CROWN = 1, HEIGHT = 130;
const sizeTree = (k) => {
  P = 76 * k;
  STEPS = Math.round(380 * k);
  RISE = P / STEPS;
  STEP = T / STEPS;
  CROWN = Math.max(30, 54 * k) / 54;
  HEIGHT = P + 54 * CROWN;
};
const LANDING = 0.2, T_END = T + LANDING; // the landing lies level with the platform, outside its gate
const PLATFORM = 13.6, HOUSE = 9.5, WALL = 4, WIDE = 2.5;
const PANELS = 20, DOOR = Math.round((T + 0.6) / (TAU / PANELS)) * (TAU / PANELS), DOOR_HALF = 0.85 / HOUSE;
const RAIL_FROM = STEP;
const RAIL = 0.9; // feet higher than this clear the railings, so only a jump goes over

const trunkAt = (y) => {
  if (y > P) return lerp(4.7, 1.1, clamp((y - P - 14 * CROWN) / (38 * CROWN), 0, 1) ** 0.8);
  return 4.7 + 3.3 * (1 - Math.max(y, 0) / P) ** 1.3 + 4.2 * Math.exp(-Math.max(y, 0) / 3.2);
};
const topAt = (t) => (t >= T ? P : RISE * (Math.floor(t / STEP) + 1));
// The stairs hug the trunk, then swing out over the last turn to meet the platform's edge.
const innerAt = (t) => lerp(trunkAt((t / T) * P) + 0.45, PLATFORM, smoothstep(T - TAU, T, t));
const ceilingAt = (r) => lerp(6.2, WALL, clamp((r - 4.7) / (HOUSE - 4.7), 0, 1));

export function createGreatTree(site, terrain, images, colliders, seed) {
  sizeTree(0.3 + 0.7 * makeRng(`great tree size ${seed}`)());
  const rng = makeRng(`great tree ${seed}`);
  const spin = site.spin; // 1 or -1: which way round the stairs climb
  const angle = (t) => site.facing + spin * t;
  const at = (r, t, y) => new THREE.Vector3(Math.cos(angle(t)) * r, y, Math.sin(angle(t)) * r);
  const turnOf = (x, z) => ((spin * (Math.atan2(z, x) - site.facing)) % TAU + TAU) % TAU;
  const pick = (list) => list[Math.floor(rng() * list.length)];
  const between = (a, b) => a + rng() * (b - a);

  const group = new THREE.Group();
  group.position.set(site.x, site.y, site.z);

  // --- Building helpers: everything lands in one solid mesh and one glowing mesh ---
  const solids = [], glows = [], lanterns = [], sparks = [];
  const BARK = 1, WOOD = 0, PLAIN = 2;
  const tint = new THREE.Color();
  const finish = (geometry, color, kind, list, matrix) => {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.deleteAttribute('uv');
    if (matrix) g.applyMatrix4(matrix);
    const n = g.attributes.position.count;
    if (!g.attributes.color) {
      const a = new Float32Array(n * 3);
      tint.set(color);
      for (let i = 0; i < n; i++) tint.toArray(a, i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    }
    g.setAttribute('kind', new THREE.BufferAttribute(new Float32Array(n).fill(kind), 1));
    list.push(g);
  };
  const solid = (g, color, kind = PLAIN, matrix) => finish(g, color, kind, solids, matrix);
  const glow = (g, color, matrix) => finish(g, color, PLAIN, glows, matrix);
  const mesh = (points, index) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap((p) => [p.x, p.y, p.z]), 3));
    g.setIndex(index);
    return g;
  };
  // Rings of points joined into a skin. `color(i, j)` optionally shades each one.
  const skin = (rings, closed, smooth, color, kind, shade) => {
    const n = rings[0].length, index = [];
    for (let i = 0; i < rings.length - 1; i++)
      for (let j = 0; j < (closed ? n : n - 1); j++) {
        const a = i * n + j, b = i * n + ((j + 1) % n), c = a + n, d = b + n;
        index.push(a, c, b, b, c, d);
      }
    let g = mesh(rings.flat(), index);
    if (shade) g.setAttribute('color', new THREE.Float32BufferAttribute(rings.flatMap((r, i) => r.flatMap((_, j) => shade(i, j).toArray())), 3));
    if (!smooth) g = g.toNonIndexed();
    g.computeVertexNormals();
    solid(g, color, kind);
  };
  const up = new THREE.Vector3(0, 1, 0);
  const tube = (path, radius, sides, color, kind, shade) => {
    const side = new THREE.Vector3(), other = new THREE.Vector3(), along = new THREE.Vector3();
    const rings = path.map((p, i) => {
      along.copy(path[Math.min(i + 1, path.length - 1)]).sub(path[Math.max(i - 1, 0)]).normalize();
      if (!i) side.crossVectors(along, Math.abs(along.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : up).normalize();
      else side.addScaledVector(along, -side.dot(along)).normalize();
      other.crossVectors(along, side);
      const r = typeof radius === 'function' ? radius(i / (path.length - 1)) : radius;
      return Array.from({ length: sides }, (_, j) => p.clone()
        .addScaledVector(side, Math.cos((j / sides) * TAU) * r).addScaledVector(other, Math.sin((j / sides) * TAU) * r));
    });
    skin(rings, true, sides > 5, color, kind, shade);
  };
  const lathe = (profile, color, kind, segments = 60, shade) =>
    skin(profile.map(([r, y]) => Array.from({ length: segments }, (_, j) => at(r, (j / segments) * TAU, y))), true, false, color, kind, shade);
  // A local frame standing at (r, t, y) with +z pointing away from the trunk.
  const frame = (r, t, y, turn = 0) => {
    const p = at(r, t, y);
    return new THREE.Matrix4().makeRotationY(Math.PI / 2 - angle(t) + turn).setPosition(p.x, p.y, p.z);
  };
  const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const spark = (p, color, size, drift = 0) => sparks.push({ p, color, size, drift, seed: rng() });

  const GOLD = '#ffc766', TEAL = '#52ffe0', VIOLET = '#b48bff', ROSE = '#ff8fd0', LEAFY = '#b6ff7a';
  const PALE = '#cdb892', DARK = '#6b4a34', BRASS = '#c9a24e';
  const lantern = (p, color, size = 1, reach = 1) => {
    glow(new THREE.OctahedronGeometry(0.2 * size, 1).scale(0.85, 1.25, 0.85), color, new THREE.Matrix4().setPosition(p));
    for (const s of [1, -1]) solid(new THREE.ConeGeometry(0.2 * size, 0.2 * size, 6).rotateX(s < 0 ? Math.PI : 0).translate(0, s * 0.3 * size, 0), BRASS, PLAIN, new THREE.Matrix4().setPosition(p));
    lanterns.push({ p, color: new THREE.Color(color), power: reach });
    spark(p.clone(), color, 1.5 * size);
  };

  // --- Trunk and roots ---
  const barkLow = new THREE.Color('#5b4636'), barkHigh = new THREE.Color('#8a7158'), moss = new THREE.Color(WINTER ? '#c9d6e4' : '#5f7f3c');
  const waves = Array.from({ length: 4 }, (_, i) => [5 + i * 4 + Math.floor(rng() * 3), between(0, TAU), between(-0.06, 0.06)]);
  const ridge = (a, y) => waves.reduce((sum, [n, phase, twist], i) => sum + Math.sin(a * n + phase + y * twist) / (i + 1.4), 0) / 2;
  {
    const sides = 72, levels = [-3, 0, 0.8, 1.7, 2.8, 4.2, 6, 8];
    for (let y = 11; y <= HEIGHT - 8; y += 3) levels.push(y);
    const rings = levels.map((y) => Array.from({ length: sides }, (_, j) => {
      const a = (j / sides) * TAU, r = trunkAt(y);
      const k = r + ridge(a, y) * (0.3 + 0.5 * Math.exp(-Math.max(y, 0) / 4)) * Math.min(1, r / 5);
      return new THREE.Vector3(Math.cos(a) * k, y, Math.sin(a) * k);
    }));
    skin(rings, true, true, null, BARK, (i, j) => {
      const a = (j / sides) * TAU, y = levels[i], c = barkLow.clone().lerp(barkHigh, clamp(ridge(a, y) * 0.6 + 0.4, 0, 1));
      return c.lerp(moss, clamp(0.75 - y / 16 + ridge(a + 2, y) * 0.4, 0, 0.8));
    });
  }
  for (let i = 0, n = 6 + Math.floor(rng() * 3); i < n; i++) {
    // Roots fan out everywhere but the foot of the stairs.
    let t = lerp(2.2, TAU - 0.75, (i + 0.2 + rng() * 0.6) / n);
    const long = between(9, 17), thick = between(1.3, 2.1), path = [];
    let x = at(8.5, t, 0);
    for (let k = 0; k <= 12; k++) {
      const s = k / 12, r = thick * (1 - s) ** 0.8 + 0.12;
      const ground = terrain.heightAt(x.x + site.x, x.z + site.z) - site.y;
      path.push(new THREE.Vector3(x.x, ground + lerp(2.6, -0.1, Math.min(1, s * 1.7) ** 0.7) * (thick / 2) - s * 0.15, x.z));
      if (k > 2) {
        const top = path[k].y + r * 0.9;
        colliders.addCylinder(x.x + site.x, x.z + site.z, r, site.y + top);
      }
      t += between(-0.05, 0.05);
      const next = at(8.5 + long * ((k + 1) / 12), t, 0);
      x = x.clone().lerp(next, 0.85);
    }
    tube(path, (s) => thick * (1 - s) ** 0.8 + 0.12, 9, null, BARK, () => barkLow.clone().lerp(moss, between(0.1, 0.6)));
  }

  // --- Staircase ---
  const woods = ['#a67c50', '#b58a5b', '#97704a', '#ad8153'];
  for (let i = 0; i < STEPS; i++) {
    const t0 = i * STEP, t1 = t0 + STEP * 1.12, y = (i + 1) * RISE, low = y - 0.16;
    const a = innerAt(t0), b = innerAt(t1), c = [];
    for (const h of [low, y]) c.push(at(a, t0, h), at(a + WIDE, t0, h), at(b + WIDE, t1, h), at(b, t1, h));
    const g = mesh(c, [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 5, 1, 0, 4, 5, 1, 6, 2, 1, 5, 6, 2, 7, 3, 2, 6, 7, 3, 4, 0, 3, 7, 4]).toNonIndexed();
    g.computeVertexNormals();
    solid(g, pick(woods), WOOD);
    if (i % 5 === 2) { // curved brackets growing from the bark
      const r = trunkAt(y) - 0.4, out = a + WIDE - 0.1, drop = 1 + (out - r) * 0.35;
      tube([0, 0.35, 0.7, 1].map((s) => at(lerp(r, out, s), t0, low - 0.1 - drop * (1 - s) ** 2)), (s) => lerp(0.26, 0.1, s), 6, DARK, BARK);
    }
  }
  {
    const slab = (r0, r1, t0, t1, y, color) => {
      const n = 6, rings = [[r0, y], [r1, y], [r1, y - 0.3], [r0, y - 0.3], [r0, y]].map(([r, h]) =>
        Array.from({ length: n + 1 }, (_, j) => at(r, lerp(t0, t1, j / n), h)));
      skin(rings, false, false, color, WOOD);
    };
    slab(PLATFORM - 0.05, PLATFORM + WIDE, T, T_END, P + 0.008, '#b58a5b');
  }
  // Handrails: a pale rail on curling posts, with a thread of tiny lights
  const rail = (radius, t0, t1, height, gap, lights) => {
    const n = Math.max(2, Math.ceil((t1 - t0) / 0.07)), path = [];
    for (let i = 0; i <= n; i++) path.push(at(radius(lerp(t0, t1, i / n)), lerp(t0, t1, i / n), height(lerp(t0, t1, i / n)) + 1.05));
    tube(path, 0.055, 5, PALE, WOOD);
    tube(path.map((p) => p.clone().setY(p.y - 0.5)), 0.03, 4, PALE, PLAIN);
    for (let i = 0, posts = Math.max(1, Math.round((t1 - t0) / gap)); i <= posts; i++) {
      const t = lerp(t0, t1, i / posts), p = at(radius(t), t, height(t));
      solid(new THREE.CylinderGeometry(0.045, 0.06, 1.2, 5).translate(0, 0.5, 0), PALE, PLAIN, new THREE.Matrix4().setPosition(p));
      if (lights) spark(p.clone().setY(p.y + 1.16), i % 4 ? GOLD : TEAL, 0.34);
    }
  };
  const slope = (t) => Math.min(P, (t / T) * P + RISE * 0.5);
  rail((t) => innerAt(t) + WIDE - 0.08, RAIL_FROM, T_END, slope, 0.15, true);
  const opens = T - TAU * 0.93; // the inner rail begins where the stairs leave the trunk
  rail((t) => innerAt(t) + 0.08, opens, T, slope, 0.15, false);
  rail(() => PLATFORM - 0.1, T_END, T + TAU, () => P, 0.12, true);
  tube([PLATFORM, PLATFORM + WIDE].map((r) => at(r, T_END, P + 1.05)), 0.055, 5, PALE, WOOD);

  for (let t = 0.12; t < T; t += 0.75) { // lanterns on hooked poles up the stairs
    const r = innerAt(t) + WIDE + 0.05, y = slope(t);
    tube([at(r, t, y - 0.2), at(r, t, y + 2.3), at(r - 0.12, t, y + 2.65), at(r - 0.45, t, y + 2.7), at(r - 0.6, t, y + 2.5)], 0.045, 5, DARK, PLAIN);
    lantern(at(r - 0.6, t, y + 2.18), GOLD, 1.05);
  }

  // --- Platform ---
  lathe([[4.5, P], [PLATFORM, P], [PLATFORM, P - 0.45], [12.6, P - 0.6], [9.8, P - 1.7], [7.2, P - 4.2], [5.2, P - 8.5]], null, WOOD, 80,
    (i, j) => new THREE.Color(i > 2 ? '#7d5c40' : ['#a67c50', '#9b7349', '#b0865a', '#a27a52'][j % 4]));
  for (let i = 0; i < 10; i++) {
    const t = (i / 10) * TAU;
    tube([0, 0.3, 0.6, 1].map((s) => at(lerp(4.6, 12.9, s ** 1.2), t, P - 0.7 - 10.5 * (1 - s) ** 1.9)), (s) => lerp(0.75, 0.22, s), 7, DARK, BARK);
  }

  // --- The elven house ---
  const arch = (w, h, lift = 0) => { // pointed arch
    const s = new THREE.Shape();
    s.moveTo(-w / 2, lift);
    s.lineTo(w / 2, lift);
    s.lineTo(w / 2, lift + h * 0.55);
    s.quadraticCurveTo(w / 2, lift + h * 0.84, 0, lift + h);
    s.quadraticCurveTo(-w / 2, lift + h * 0.84, -w / 2, lift + h * 0.55);
    return s;
  };
  const trim = (w, h, lift, r, t, y, color) => { // raised edge round an arch
    const p = arch(w, h, lift).getPoints(8), m = frame(r, t, y);
    tube((lift ? [...p, p[0]] : [...p.slice(1), p[0]]).map((q) => new THREE.Vector3(q.x, q.y, 0).applyMatrix4(m)), 0.07, 5, color, PLAIN);
  };
  const ringOfPanels = (radius, height, y, count, openings) => {
    const w = 2 * radius * Math.tan(Math.PI / count);
    for (let i = 0; i < count; i++) {
      const t = (i / count) * TAU, hole = openings(i, t);
      const isDoor = hole?.door, sides = [[w / 2, 0], [w / 2, height], [-w / 2, height]].map((p) => new THREE.Vector2(...p));
      let s = new THREE.Shape([new THREE.Vector2(-w / 2, 0), ...sides]);
      if (isDoor) { // the doorway reaches the floor, so it is cut into the outline itself
        const p = arch(hole.w, hole.h).getPoints(8).slice(1).reverse(); // left side, over the top, right side
        s = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(-hole.w / 2, 0), ...p, ...sides]);
      } else if (hole) s.holes.push(arch(hole.w, hole.h, hole.lift));
      solid(new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: false }).translate(0, 0, -0.08), '#e6dcc2', PLAIN, frame(radius, t, y));
      if (hole) for (const r of [radius + 0.1, radius - 0.1]) trim(hole.w, hole.h, hole.lift ?? 0, r, t, y, isDoor ? BRASS : DARK);
      if (hole && !isDoor) {
        glow(new THREE.ShapeGeometry(arch(hole.w, hole.h, hole.lift)), pick(['#ffbd52', '#ffb042', '#ffc868']), frame(radius, t, y));
        for (const r of [radius + 0.03, radius - 0.03]) {
          solid(box(0.05, hole.h, 0.03, 0, hole.lift + hole.h / 2, 0), DARK, PLAIN, frame(r, t, y));
          solid(box(hole.w, 0.05, 0.03, 0, hole.lift + hole.h * 0.5, 0), DARK, PLAIN, frame(r, t, y));
        }
        if (i % 2 === 0) lanterns.push({ p: at(radius + 0.7, t, y + hole.lift + hole.h / 2), color: new THREE.Color(GOLD), power: 0.8 });
      }
      const corner = t + Math.PI / count, rc = radius / Math.cos(Math.PI / count);
      tube([0, 0.5, 0.85, 1].map((s) => at(rc + 0.14 + s ** 5 * 0.5, corner, y + height * s)), (s) => lerp(0.16, 0.1, s), 6, DARK, WOOD);
    }
  };
  const doorPanel = Math.round((DOOR % TAU) / (TAU / PANELS)) % PANELS;
  ringOfPanels(HOUSE, WALL, P, PANELS, (i) => (i === doorPanel ? { door: true, w: 1.7, h: 3.1 } : i % 2 !== doorPanel % 2 ? { w: 1.35, h: 2.3, lift: 0.85 } : null));
  ringOfPanels(6.7, 2.6, P + 7.2, 14, (i) => (i % 2 ? { w: 1, h: 1.7, lift: 0.4 } : null));
  const tiles = WINTER ? ['#dfe8f2', '#cfdcea', '#e8eef5'] : ['#2f6f73', '#3b8482', '#27606a', '#4a9488'];
  // Swooping roofs with upturned eaves
  const roof = (r0, r1, y0, y1, points) => {
    const n = 12, seg = 60, rows = [];
    for (let i = 0; i <= n; i++) {
      const s = i / n, r = lerp(r0, r1, s), y = lerp(y0, y1, s ** 1.7) + 0.55 * (1 - s) ** 6;
      rows.push(Array.from({ length: seg }, (_, j) => at(r + (1 - s) ** 4 * 0.5 * Math.cos((j / seg) * TAU * points), (j / seg) * TAU, y)));
    }
    // Each course of tiles stands a little proud of the one above, and is staggered by half a tile.
    const spots = [], shades = [], on = (i, s) => {
      const k = Math.floor(s), row = rows[i];
      return row[((k % seg) + seg) % seg].clone().lerp(row[(((k + 1) % seg) + seg) % seg], s - k);
    };
    for (let i = 0; i < n; i++) for (let j = 0; j < seg; j++) {
      const o = (i % 2) / 2, a = on(i, j + o), b = on(i, j + 1 + o), c = on(i + 1, j + 1 + o), d = on(i + 1, j + o);
      const grow = 1 + 0.1 / Math.hypot(a.x, a.z);
      const a2 = a.clone().multiply(new THREE.Vector3(grow, 1, grow)).setY(a.y + 0.1), b2 = b.clone().multiply(new THREE.Vector3(grow, 1, grow)).setY(b.y + 0.1);
      const shade = new THREE.Color(pick(tiles)).multiplyScalar(between(0.85, 1.1)).toArray(), dark = shade.map((v) => v * 0.45);
      for (const p of [a2, d, b2, b2, d, c, a, a2, b, b, a2, b2]) spots.push(p.x, p.y, p.z);
      for (let k = 0; k < 6; k++) shades.push(...shade);
      for (let k = 0; k < 6; k++) shades.push(...dark);
    }
    const skinned = new THREE.BufferGeometry();
    skinned.setAttribute('position', new THREE.Float32BufferAttribute(spots, 3));
    skinned.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3));
    skinned.computeVertexNormals();
    solid(skinned, null, PLAIN);
    tube([...rows[0], rows[0][0]], 0.1, 5, BRASS, PLAIN);
    for (let j = 0; j < points; j++) {
      const tip = rows[0][Math.round((j / points) * seg) % seg];
      lantern(tip.clone().add(new THREE.Vector3(0, -0.75, 0)), j % 2 ? TEAL : GOLD, 0.9, 0.8);
      solid(new THREE.CylinderGeometry(0.012, 0.012, 0.5, 4), DARK, PLAIN, new THREE.Matrix4().setPosition(tip.x, tip.y - 0.22, tip.z));
    }
  };
  roof(11.6, 6.6, P + 3.75, P + 7.5, 10);
  roof(8.3, 4.3, P + 9.6, P + 15.2, 7);
  lathe([[HOUSE, WALL + P], [4.5, ceilingAt(4.7) + P]], '#c9b48e', WOOD, 40);
  for (let i = 0; i < 4; i++) { // slim turrets sprouting from the lower roof
    const t = (i / 4) * TAU + between(0.2, 0.9), high = between(2.4, 4), y = P + 5.2;
    const p = at(8.4, t, 0), m = new THREE.Matrix4().setPosition(p.x, 0, p.z);
    solid(new THREE.CylinderGeometry(0.75, 0.55, high, 9).translate(0, y + high / 2, 0), '#e6dcc2', PLAIN, m);
    solid(new THREE.ConeGeometry(1.15, 3.2, 9).translate(0, y + high + 1.6, 0), tiles[i % 3], WOOD, m);
    glow(new THREE.ShapeGeometry(arch(0.5, 1.1, high - 1.5)), GOLD, frame(9.17, t, y));
    glow(new THREE.OctahedronGeometry(0.14).translate(0, y + high + 3.3, 0), TEAL, m);
    spark(p.clone().setY(y + high + 3.3), TEAL, 1.3);
  }

  // --- Inside the house ---
  const furniture = []; // round things to bump into: x, z, r, top
  const block = (r, t, size, top) => { const p = at(r, t, 0); furniture.push({ x: p.x, z: p.z, r: size, top: P + top }); };
  const spot = (k) => DOOR + (k / 8) * TAU;
  lathe([[5.4, P + 0.012], [8.5, P + 0.012]], null, PLAIN, 60, (i, j) => new THREE.Color(j % 6 < 3 ? '#41657a' : '#39586e'));
  { // bed beneath a window
    const m = frame(7.7, spot(2), P, Math.PI / 2);
    solid(box(1.7, 0.4, 2.6, 0, 0.2, 0), DARK, WOOD, m);
    solid(box(1.56, 0.24, 2.4, 0, 0.5, 0), '#f0e8d8', PLAIN, m);
    solid(box(1.62, 0.2, 1.7, 0, 0.56, 0.36), '#5b4a8c', PLAIN, m);
    solid(new THREE.SphereGeometry(1, 12, 8).scale(0.5, 0.14, 0.26).translate(0, 0.7, -0.85), '#f7f3ea', PLAIN, m);
    solid(new THREE.ExtrudeGeometry(arch(1.7, 1.7), { depth: 0.1, bevelEnabled: false }).translate(0, 0, -1.4), DARK, WOOD, m);
    for (const s of [-0.85, 0, 0.85]) block(7.7, spot(2) + s / 7.7, 0.85, 0.7);
  }
  { // toadstool table with a crystal ball, and little toadstool seats
    const m = frame(7, spot(5), P);
    solid(new THREE.CylinderGeometry(0.16, 0.3, 0.75, 9).translate(0, 0.37, 0), '#e9dfc8', PLAIN, m);
    solid(new THREE.CylinderGeometry(0.8, 0.86, 0.1, 20).translate(0, 0.79, 0), '#a67c50', WOOD, m);
    glow(new THREE.IcosahedronGeometry(0.2, 2).translate(0, 1.08, 0), '#9fdcff', m);
    solid(new THREE.CylinderGeometry(0.12, 0.2, 0.08, 10).translate(0, 0.88, 0), BRASS, PLAIN, m);
    spark(at(7, spot(5), P + 1.08), '#8fd0ff', 1.6);
    block(7, spot(5), 0.82, 0.84);
    for (const [r, d] of [[7, 0.2], [7, -0.2], [8.35, 0]]) {
      const q = frame(r, spot(5) + d, P);
      solid(new THREE.CylinderGeometry(0.12, 0.17, 0.4, 8).translate(0, 0.2, 0), '#e9dfc8', PLAIN, q);
      solid(new THREE.SphereGeometry(0.33, 12, 6, 0, TAU, 0, Math.PI / 2).scale(1, 0.55, 1).translate(0, 0.36, 0), '#b5403a', PLAIN, q);
      block(r, spot(5) + d, 0.3, 0.52);
    }
  }
  for (const k of [3.35, 4]) { // bookshelves against the wall
    const m = frame(8.95, spot(k), P);
    solid(box(1.8, 2.4, 0.08, 0, 1.2, 0.2), DARK, WOOD, m);
    for (const x of [-0.9, 0.9]) solid(box(0.08, 2.4, 0.42, x, 1.2, 0), DARK, WOOD, m);
    for (const y of [0.05, 0.62, 1.19, 1.76, 2.37]) {
      solid(box(1.72, 0.06, 0.4, 0, y, 0), DARK, WOOD, m);
      if (y < 2) for (let x = -0.8; x < 0.78;) {
        const w = between(0.05, 0.11), h = between(0.28, 0.44);
        if (rng() > 0.15) solid(box(w - 0.008, h, 0.26, x + w / 2, y + 0.03 + h / 2, -0.02), pick(['#7a3b4c', '#3f6b5c', '#c79a45', '#4c5b91', '#8a6d9e', '#d8cba8']), PLAIN, m);
        x += w;
      }
    }
    for (const s of [-0.6, 0, 0.6]) block(8.95, spot(k) + s / 8.95, 0.42, 2.4);
  }
  { // crystals glowing in place of a fire, against the trunk
    const t = spot(6.6), m = frame(4.95, t, P);
    for (let i = 0; i < 9; i++) {
      const h = between(0.4, 1.5);
      glow(new THREE.ConeGeometry(between(0.09, 0.2), h, 5).translate(0, h / 2, 0).rotateX(between(-0.1, 0.45)).rotateZ(between(-0.4, 0.4)).translate(between(-0.6, 0.6), 0, between(0, 0.3)), pick([TEAL, VIOLET, '#7fd8ff']), m);
    }
    solid(new THREE.CylinderGeometry(1, 1.1, 0.16, 12).translate(0, 0.08, 0), '#8f8a80', PLAIN, m);
    spark(at(5.2, t, P + 0.8), TEAL, 3);
    lanterns.push({ p: at(5.6, t, P + 1), color: new THREE.Color(TEAL), power: 1 });
    block(4.95, t, 1.15, 1.5);
  }
  for (let k = 0; k < 8; k++) {
    const p = at(7.2, spot(k + 0.5), P + 3.1);
    solid(new THREE.CylinderGeometry(0.012, 0.012, 1.7, 4).translate(0, 1.1, 0), DARK, PLAIN, new THREE.Matrix4().setPosition(p));
    lantern(p, k % 2 ? GOLD : ROSE, 0.9);
  }

  // --- Branches and leaves ---
  const clumps = [], hang = []; // leaf clusters, and places to hang things from
  const leafAt = (p, size) => {
    const r = Math.hypot(p.x, p.z);
    // Keep leaves off the stairs, the platform and the house roofs.
    if (p.y - size < P + 17 && r - size < (p.y > P - 22 ? PLATFORM + WIDE + 2.5 : 12.5)) return;
    if (p.y + size * 0.8 > HEIGHT) p.y = HEIGHT - size * 0.8;
    clumps.push({ p, size });
  };
  const grow = (from, dir, long, thick, depth, lift) => {
    const path = [from.clone()], d = dir.clone(), n = depth ? 7 : 4;
    const bend = new THREE.Vector3(between(-1, 1), 0, between(-1, 1)).multiplyScalar(0.16);
    for (let i = 1; i <= n; i++) {
      d.add(bend).add(new THREE.Vector3(between(-0.12, 0.12), lift + between(-0.1, 0.1), between(-0.12, 0.12))).normalize();
      path.push(path[i - 1].clone().addScaledVector(d, long / n));
    }
    tube(path, (s) => thick * lerp(1, 0.28, s), depth > 1 ? 10 : depth ? 7 : 4, null, BARK, (i) => barkLow.clone().lerp(barkHigh, 0.35 + (i % 2) * 0.12));
    const end = path[n];
    leafAt(end.clone(), between(4.4, 6.4));
    if (depth < 2) leafAt(path[n - 2].clone().add(new THREE.Vector3(between(-2, 2), between(0, 2), between(-2, 2))), between(3.8, 5.6));
    if (depth === 1) leafAt(path[n - 4].clone().add(new THREE.Vector3(between(-3, 3), between(1, 3.5), between(-3, 3))), between(3.6, 5));
    if (depth < 2 && rng() < 0.5) hang.push(path[n - 1].clone());
    if (!depth) return;
    const kids = depth > 1 ? 4 + Math.floor(rng() * 2) : 2 + Math.floor(rng() * 2);
    for (let i = 0; i < kids; i++) {
      const s = lerp(0.38, 0.95, (i + rng() * 0.7) / kids), k = Math.floor(s * n), p = path[k].clone().lerp(path[Math.min(n, k + 1)], s * n - k);
      const way = new THREE.Vector3().subVectors(path[Math.min(n, k + 1)], path[Math.max(0, k - 1)]).normalize();
      const out = new THREE.Vector3().crossVectors(way, up).normalize().multiplyScalar((i % 2 ? 1 : -1) * between(0.6, 1.2));
      grow(p, way.add(out).add(new THREE.Vector3(0, between(-0.05, 0.6), 0)).normalize(), long * between(0.42, 0.62), thick * lerp(0.62, 0.35, s), depth - 1, 0.02);
    }
  };
  const boughs = 11 + Math.floor(rng() * 4);
  let heading = rng() * TAU;
  for (let i = 0; i < boughs; i++) {
    const s = i / (boughs - 1), y = lerp(P + 18 * CROWN, HEIGHT - 19 * CROWN, s) + between(-1, 1);
    heading += 2.4 + between(-0.45, 0.45);
    const dir = new THREE.Vector3(Math.cos(heading), lerp(0.22, 1.1, s) + between(-0.08, 0.15), Math.sin(heading)).normalize();
    grow(dir.clone().setY(0).normalize().multiplyScalar(trunkAt(y) * 0.5).setY(y), dir, lerp(34, 15, s) * CROWN * between(0.85, 1.12), lerp(2, 0.9, s) * lerp(0.75, 1, CROWN), 2, lerp(-0.015, 0.03, s));
  }
  for (let i = 0; i < 18; i++) { // fill the heart of the crown
    const a = rng() * TAU, r = between(4, 16 * CROWN);
    leafAt(new THREE.Vector3(Math.cos(a) * r, between(HEIGHT - 24 * CROWN, HEIGHT - 6 * CROWN), Math.sin(a) * r), between(5, 7) * lerp(0.8, 1, CROWN));
  }
  leafAt(new THREE.Vector3(0, HEIGHT, 0), 5);
  const lowBoughs = 3 + Math.floor(rng() * 3);
  for (let i = 0; i < lowBoughs; i++) { // a few lower boughs, each passing midway between two turns of the stairs
    const t = ((i + rng() * 0.7) / lowBoughs) * TAU, y = (t / T) * P + P / 6 + (i % 2) * (t < 3.5 ? P / 3 : 0);
    const dir = at(1, t, 0.3).normalize();
    grow(at(trunkAt(y) * 0.6, t, y), dir, between(19, 25) * lerp(0.55, 1, (P / 76 - 0.3) / 0.7), between(0.9, 1.25), 1, 0);
  }

  const palette = {
    spring: ['#f3a8c6', '#fbd3e2', '#e986b4', '#c9a5f0', '#b9dc8a'],
    summer: ['#2f8a5a', '#4fae62', '#1f7460', '#79c46a', '#3c9c86'],
    autumn: ['#e08a2c', '#f0b63f', '#c9502c', '#e9c95a', '#b03a4a'],
    winter: ['#b9d6ea', '#dcebf5', '#93bfe0', '#c5c8f0', '#eef5fa'],
  }[SEASON].map((c) => new THREE.Color(c));
  const uTime = { value: 0 }, uLamps = { value: 0 }, uHeight = { value: 700 };
  const glowAt = (p, out) => { // lantern light soaked into a point once, so it costs nothing while playing
    for (const l of lanterns) {
      const d2 = p.distanceToSquared(l.p);
      if (d2 < 170) {
        const k = (l.power * 1.7) / (0.7 + d2 * 0.55) * (1 - d2 / 170);
        out.r += l.color.r * k; out.g += l.color.g * k; out.b += l.color.b * k;
      }
    }
    return out;
  };

  // --- Things that hang from the branches ---
  for (const p of hang) {
    const r = Math.hypot(p.x, p.z), clear = r > PLATFORM + WIDE + 3 || p.y > P + 30;
    if (!clear) continue;
    const drop = Math.min(between(2.5, 10), p.y - 8), color = pick([GOLD, TEAL, VIOLET, ROSE, LEAFY]);
    const n = Math.ceil(drop / 0.8);
    for (let i = 1; i < n; i++) spark(new THREE.Vector3(p.x, p.y - i * 0.8, p.z), color, 0.36);
    solid(new THREE.CylinderGeometry(0.025, 0.025, drop, 3).translate(0, -drop / 2, 0), '#57703c', PLAIN, new THREE.Matrix4().setPosition(p));
    lantern(p.clone().setY(p.y - drop - 0.6), color, between(1.8, 2.8), 2.2);
  }
  const pods = hang.filter((p) => { const r = Math.hypot(p.x, p.z); return r > 20 && p.y > 24; }).sort(() => rng() - 0.5).slice(0, 5);
  for (const p of pods) { // tiny lantern cottages
    const q = p.clone().setY(p.y - between(6, 9)), m = new THREE.Matrix4().makeRotationY(rng() * TAU).setPosition(q.x, q.y, q.z);
    solid(new THREE.SphereGeometry(1.5, 12, 9).scale(1, 1.15, 1), '#b58a5b', WOOD, m);
    solid(new THREE.ConeGeometry(2.1, 2.6, 10).translate(0, 1.95, 0), pick(tiles), WOOD, m);
    solid(new THREE.CylinderGeometry(0.06, 0.06, p.y - q.y - 3, 4).translate(0, 3 + (p.y - q.y - 3) / 2, 0), DARK, PLAIN, m);
    for (let i = 0; i < 4; i++) glow(new THREE.CircleGeometry(0.5, 14).translate(0, 0.05, 1.5).rotateY((i / 4) * TAU), GOLD, m);
    lanterns.push({ p: q, color: new THREE.Color(GOLD), power: 3 });
    spark(q.clone(), GOLD, 5);
  }

  // --- Mushrooms round the roots, and shelves of fungus up the trunk ---
  const mushroom = (p, h, color) => {
    const m = new THREE.Matrix4().makeRotationY(rng() * TAU).setPosition(p.x, p.y, p.z);
    solid(new THREE.CylinderGeometry(h * 0.09, h * 0.15, h, 7).translate(0, h / 2, 0), '#d9d2e6', PLAIN, m);
    glow(new THREE.SphereGeometry(h * 0.48, 12, 6, 0, TAU, 0, Math.PI / 2).scale(1, 0.75, 1).translate(0, h * 0.86, 0), color, m);
    if (h > 0.5) {
      spark(new THREE.Vector3(p.x, p.y + h, p.z), color, h * 2.2);
      lanterns.push({ p: new THREE.Vector3(p.x, p.y + h * 1.2, p.z), color: new THREE.Color(color), power: h * 0.5 });
    }
  };
  for (let i = 0; i < 26; i++) {
    const t = between(0.5, TAU - 0.5), r = between(16.5, 27), color = pick([TEAL, TEAL, VIOLET, ROSE, '#6fb8ff']);
    for (let k = 0, n = 2 + Math.floor(rng() * 4); k < n; k++) {
      const p = at(r + between(-1.3, 1.3), t + between(-0.07, 0.07), 0), wx = p.x + site.x, wz = p.z + site.z;
      if (terrain.trailDistance(wx, wz) < 2.5) continue;
      p.y = terrain.heightAt(wx, wz) - site.y - 0.05;
      const h = k ? between(0.2, 0.6) : between(0.7, 1.7);
      mushroom(p, h, color);
      if (h > 0.6) colliders.addCylinder(wx, wz, h * 0.2, site.y + p.y + h);
    }
  }
  for (let i = 0; i < 22; i++) {
    const t = rng() * TAU, y = (t / T) * P + (P / 3) * Math.floor(rng() * 2.6) + between(5, 16);
    if (y > P - 12) continue;
    for (let k = 0; k < 3; k++) {
      const s = between(0.5, 1.1);
      glow(new THREE.SphereGeometry(s, 12, 4, 0, TAU, 0, Math.PI / 2).scale(1, 0.28, 1), pick([TEAL, '#6fb8ff', VIOLET]), frame(trunkAt(y) + 0.1, t + between(-0.12, 0.12), y + k * 0.8));
    }
    lanterns.push({ p: at(trunkAt(y) + 1.2, t, y + 1), color: new THREE.Color(TEAL), power: 0.9 });
  }
  // A ribbon of light coiling up the trunk the opposite way to the stairs
  for (let i = 0; i < 420; i++) {
    const s = i / 420, y = s * (P - 9) + 1.5, t = -s * TAU * 4.5;
    spark(at(trunkAt(y) + 0.75, t, y), i % 9 ? (i % 2 ? '#7dffe9' : '#9ad8ff') : ROSE, 0.42);
  }
  for (let i = 0; i < 330; i++) { // fireflies low down, then round the platform and through the crown
    const high = i % 3, a = rng() * TAU, r = high === 2 ? between(8, 36) : between(13, 26);
    const y = high === 0 ? between(0.8, 14) : high === 1 ? between(P - 16, P + 14) : between(P + 10, HEIGHT);
    spark(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r), pick([GOLD, LEAFY, TEAL, VIOLET]), between(0.3, 0.6), between(1, 3));
  }
  for (let i = 0; i < 160; i++) { // motes rising round the trunk; a negative drift marks them
    const a = rng() * TAU, r = between(11, 20);
    spark(new THREE.Vector3(Math.cos(a) * r, rng() * HEIGHT, Math.sin(a) * r), pick([TEAL, '#ffffff', GOLD]), between(0.25, 0.5), -between(0.6, 1.6));
  }

  // --- Meshes ---
  const body = mergeGeometries(solids), v = new THREE.Vector3(), c = new THREE.Color();
  {
    const p = body.attributes.position, soaked = new Float32Array(p.count * 3), seen = new Map();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const key = `${v.x.toFixed(1)},${v.y.toFixed(1)},${v.z.toFixed(1)}`;
      if (!seen.has(key)) seen.set(key, glowAt(v, c.setRGB(0, 0, 0)).toArray());
      soaked.set(seen.get(key), i * 3);
    }
    body.setAttribute('soak', new THREE.BufferAttribute(soaked, 3));
  }
  const addSoak = (s) => {
    Object.assign(s.uniforms, { uTime, uLamps });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 soak; varying vec3 vSoak; uniform float uTime;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSoak = soak;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSoak; uniform float uLamps;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vSoak * (.12 + .88 * uLamps);');
  };
  const bodyMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const grain = packLayers(images, ['wood'], 512, 2.2);
  bodyMaterial.onBeforeCompile = (s) => {
    wrapSurface(s, grain, 'tile = vKind > .5 ? 4.5 : 1.7; amount = vKind > 1.5 ? 0. : vKind > .5 ? 1.3 : .9;', { attribute: 'kind' });
    addSoak(s);
  };
  const bodyMesh = new THREE.Mesh(body, bodyMaterial);
  bodyMesh.castShadow = bodyMesh.receiveShadow = true;
  const glowMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  group.add(bodyMesh, new THREE.Mesh(mergeGeometries(glows), glowMaterial));

  let setLeaves;
  { // One leaf cluster, drawn many times: a dark heart with a shell of loose leaves
    const points = [], normals = [], colors = [], n = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Vector3();
    const push = (p, m, shade) => { points.push(p.x, p.y, p.z); normals.push(m.x, m.y, m.z); colors.push(shade, shade, shade); };
    const heart = new THREE.IcosahedronGeometry(0.74, 1).attributes.position;
    for (let i = 0; i < heart.count; i++) { q.fromBufferAttribute(heart, i); push(q, n.copy(q).normalize(), 0.5 + q.y * 0.2); }
    for (let i = 0; i < 95; i++) {
      const k = (i * 37) % 95, y = 1 - (2 * (k + 0.5)) / 95, w = Math.sqrt(1 - y * y), f = k * 2.39996; // shuffled, so drawing only the first few still covers the cluster
      n.set(Math.cos(f) * w, y, Math.sin(f) * w);
      const o = n.clone().multiplyScalar(between(0.68, 0.98)).multiply(new THREE.Vector3(1, 0.8, 1));
      a.set(rng() - 0.5, rng() - 0.6, rng() - 0.5).cross(n).normalize().addScaledVector(n, 0.35).multiplyScalar(between(0.2, 0.32));
      b.crossVectors(a, n).normalize().multiplyScalar(between(0.09, 0.14));
      const shade = between(0.75, 1.15) + y * 0.15, tip = o.clone().add(a), back = o.clone().sub(a);
      for (const p of [back, o.clone().add(b), tip, back, tip, o.clone().sub(b)]) push(p, n, shade);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const soak = new Float32Array(clumps.length * 3);
    const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    material.onBeforeCompile = (s) => {
      addSoak(s);
      s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed += position * .035 * sin(uTime * 1.3 + instanceMatrix[3].x + position.y * 4.) + vec3(.03, .02, .03) * sin(uTime * .8 + instanceMatrix[3].z);`);
      // Leaves are lit by which side of the cluster they are on, whichever way each one faces.
      s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * (.1 + vec3(.02, .1, .12) * uLamps);');
    };
    const leaves = new THREE.InstancedMesh(g, material, clumps.length), m = new THREE.Matrix4(), turn = new THREE.Quaternion();
    clumps.forEach(({ p, size }, i) => {
      m.compose(p, turn.setFromAxisAngle(up, rng() * TAU), v.set(size, size * between(0.72, 0.95), size));
      leaves.setMatrixAt(i, m);
      leaves.setColorAt(i, c.copy(pick(palette)).lerp(pick(palette), rng() * 0.6).multiplyScalar(between(0.85, 1.12)));
      glowAt(p.clone().setY(p.y - size * 0.6), c.setRGB(0, 0, 0)).toArray(soak, i * 3);
    });
    g.setAttribute('soak', new THREE.InstancedBufferAttribute(soak, 3));
    leaves.computeBoundingSphere();
    leaves.castShadow = leaves.receiveShadow = true;
    // Shadows need only the heart of each cluster, and slower devices draw fewer loose leaves.
    let shown = points.length / 3;
    leaves.onBeforeShadow = () => g.setDrawRange(0, heart.count);
    leaves.onAfterShadow = () => g.setDrawRange(0, shown);
    setLeaves = (share) => g.setDrawRange(0, shown = heart.count + Math.round(95 * share) * 6);
    group.add(leaves);
  }

  { // Every point of light in a single draw
    const g = new THREE.BufferGeometry(), n = sparks.length;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), info = new Float32Array(n * 3);
    sparks.forEach((s, i) => { s.p.toArray(pos, i * 3); c.set(s.color).toArray(col, i * 3); info.set([s.size, s.drift, s.seed], i * 3); });
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('info', new THREE.BufferAttribute(info, 3));
    const points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { uTime, uLamps, uHeight },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec3 color, info; uniform float uTime, uLamps, uHeight; varying vec3 vColor; varying float vPower;
        void main(){
          vec3 p = position; float r = info.z * 6.2832, t = uTime, show = 1.;
          if (info.y > 0.) p += info.y * vec3(sin(t * .31 + r), .6 * sin(t * .47 + r * 3.), cos(t * .37 + r * 2.));
          if (info.y < 0.) {
            float h = mod(p.y - t * info.y, ${HEIGHT.toFixed(1)}), a = t * .12 + r;
            p = vec3(p.x * cos(a) - p.z * sin(a), h, p.x * sin(a) + p.z * cos(a));
            show = smoothstep(0., 6., h) * (1. - smoothstep(${(HEIGHT * 0.62).toFixed(1)}, ${(HEIGHT * 0.85).toFixed(1)}, h));
          }
          vec4 mv = modelViewMatrix * vec4(p, 1.);
          gl_Position = projectionMatrix * mv;
          float px = projectionMatrix[1][1] * uHeight * .5 * info.x / max(-mv.z, .3);
          float pulse = info.y == 0. ? .86 + .14 * sin(t * 1.7 + r) : .25 + .75 * pow(.5 + .5 * sin(t * 1.1 + r * 5.), 2.);
          // Distant lights shrink to specks, so hold them at two pixels and dim them instead.
          vPower = pulse * show * mix(.3, 1., uLamps) * clamp(px / 2., .25, 1.) * smoothstep(.3, 1.5, -mv.z);
          gl_PointSize = clamp(px, 2., 190.);
          vColor = color;
        }`,
      fragmentShader: `varying vec3 vColor; varying float vPower;
        void main(){
          float d = length(gl_PointCoord - .5) * 2.;
          if (d > 1.) discard;
          float halo = pow(1. - d, 2.6) * .55, heart = smoothstep(.3, .02, d);
          gl_FragColor = vec4((vColor * halo + mix(vColor, vec3(1.), .6) * heart) * vPower, 1.);
          #include <colorspace_fragment>
        }`,
    }));
    points.frustumCulled = false;
    points.renderOrder = 15;
    group.add(points);
  }
  // A faint aura round the crown after dark, so the tree can be found from anywhere
  const aura = new THREE.Sprite(new THREE.SpriteMaterial({
    map: (() => {
      const k = document.createElement('canvas');
      k.width = k.height = 128;
      const x = k.getContext('2d'), gradient = x.createRadialGradient(64, 64, 0, 64, 64, 64);
      for (const [s, o] of [[0, 0.5], [0.35, 0.24], [0.7, 0.06], [1, 0]]) gradient.addColorStop(s, `rgba(120,255,232,${o})`);
      x.fillStyle = gradient;
      x.fillRect(0, 0, 128, 128);
      return new THREE.CanvasTexture(k);
    })(),
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true,
  }));
  aura.position.y = P + 12;
  aura.scale.setScalar(150);
  aura.renderOrder = 13;
  group.add(aura);

  // A will-o'-the-wisp that keeps the hero company, carrying a real light with it
  const wisp = new THREE.Vector3();
  const wispMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.07, 1), new THREE.MeshBasicMaterial({ color: '#d8fff6' }));
  group.add(wispMesh);

  // --- What the hero can walk on and bump into ---
  const local = (p) => {
    const x = p.x - site.x, z = p.z - site.z;
    return { x, z, y: p.y - site.y, r: Math.hypot(x, z), t: turnOf(x, z) };
  };
  const inGap = (t, a, b) => { // is t between a and b, going round?
    const d = ((t - a) % TAU + TAU) % TAU;
    return d <= b - a;
  };
  const REACH = PLATFORM + WIDE + 1;
  colliders.addShape({
    resolve(p, radius, height) {
      const q = local(p);
      if (q.r > REACH || q.r < 1e-4 || q.y > P + 22) return;
      let { r, t, y } = q;
      const bark = trunkAt(y) + 0.3 + radius;
      if (r < bark) r = bark;
      // Thin round wall with one opening; the ends of the opening are solid too
      const ring = (at0, half, a, b) => {
        const reach = radius + half;
        if (Math.abs(r - at0) >= reach) return;
        if (!inGap(t, a, b)) { r = r > at0 ? at0 + reach : at0 - reach; return; }
        for (const e of [a, b]) {
          const ex = Math.cos(t - e) * r - at0, ez = Math.sin(t - e) * r, d = Math.hypot(ex, ez);
          if (d >= reach || d < 1e-5) continue;
          const nx = at0 + (ex / d) * reach, nz = (ez / d) * reach;
          r = Math.hypot(nx, nz);
          t = e + Math.atan2(nz, nx);
        }
      };
      for (let s = q.t; s <= T_END; s += TAU) {
        const top = topAt(s), a = innerAt(s), b = a + WIDE;
        if (top > y + STEP_UP && top - 0.3 < y + height && s < TAU) { // the closed-in space under the lowest steps
          if (r > b + radius) continue;
          const open = ((height + 0.3) / P) * T, round = (open - s) * r, out = b + radius - r;
          if (round >= 0 && round < out) t = q.t + (open - s) + 0.002;
          else r = b + radius;
        } else if (s > RAIL_FROM && y > top - 0.5 && y < top + RAIL && r > a - 0.02) {
          if (r > b) { r = Math.max(r, b + radius); continue; }
          r = Math.min(r, b - 0.1 - radius);
          if (s < T) r = Math.max(r, Math.min(a + 0.1 + radius, b - 0.1 - radius));
          else if (r > PLATFORM) t = Math.min(t, q.t + (T_END - s) - (radius + 0.06) / r);
        }
      }
      if (y > P - STEP_UP && y < P + 3.5) {
        if (y < P + RAIL) ring(PLATFORM - 0.1, 0.08, T, T_END);
        ring(HOUSE, 0.14, DOOR - DOOR_HALF, DOOR + DOOR_HALF);
      }
      if (r !== q.r || t !== q.t) {
        p.x = site.x + Math.cos(angle(t)) * r;
        p.z = site.z + Math.sin(angle(t)) * r;
      }
      if (y > P - 1) for (const f of furniture) {
        const ox = p.x - site.x - f.x, oz = p.z - site.z - f.z, d = Math.hypot(ox, oz) || 1e-4;
        if (d < f.r + radius && y + STEP_UP < f.top) {
          p.x = site.x + f.x + (ox / d) * (f.r + radius);
          p.z = site.z + f.z + (oz / d) * (f.r + radius);
        }
      }
    },
    ground(p, limit) {
      const { x, z, r, t } = local(p);
      if (r > REACH) return -Infinity;
      let best = -Infinity;
      const offer = (y) => { if (y + site.y <= limit && y > best) best = y; };
      for (let s = t; s <= T_END; s += TAU) if (r > innerAt(s) - 0.2 && r < innerAt(s) + WIDE + 0.2) offer(topAt(s));
      if (r < PLATFORM + 0.05) {
        offer(P);
        for (const f of furniture) if (Math.hypot(x - f.x, z - f.z) < f.r) offer(f.top);
      }
      return best + site.y;
    },
    ceiling(p) {
      const { r, y } = local(p);
      if (r < PLATFORM && y < P - 1) return site.y + P - 0.45; // underside of the platform
      return r < HOUSE && y > P - 1 && y < P + 5 ? site.y + P + ceilingAt(r) - 0.1 : Infinity;
    },
    camera(o, d, max) {
      const q = local(o);
      if (q.r > REACH + max + 2) return max;
      const within = (s) => s.r < HOUSE && s.y > P && s.y < P + ceilingAt(s.r);
      const home = within(q), above = q.y > P, v = { x: 0, y: 0, z: 0 };
      for (let k = 0.2; k < max; k += 0.12) {
        v.x = o.x + d.x * k; v.y = o.y + d.y * k; v.z = o.z + d.z * k;
        const s = local(v);
        let hit = s.r < trunkAt(s.y) + 0.65 && s.y < P + 22;
        if (s.r < PLATFORM + 0.2) hit ||= above ? s.y < P + 0.25 : s.y > P - 0.8;
        const doorway = inGap(s.t, DOOR - DOOR_HALF * 0.75, DOOR + DOOR_HALF * 0.75) && s.y < P + 2.4;
        if (s.y > P - 1 && !doorway) {
          if (home) hit ||= s.r > HOUSE - 0.35 || s.y > P + ceilingAt(s.r) - 0.3 || furniture.some((f) => f.top > P + 1.3 && s.y < f.top + 0.1 && Math.hypot(s.x - f.x, s.z - f.z) < f.r + 0.15);
          else hit ||= s.r < HOUSE + 0.35 && s.y < P + 9;
        }
        if (!home && s.r < 12.2) hit ||= s.y > P + 3.4 && s.y < P + 4.6 + (12.2 - s.r) * 0.6; // eaves
        for (let a = s.t; !hit && a <= T_END; a += TAU)
          hit = s.r > innerAt(a) - 0.1 && s.r < innerAt(a) + WIDE + 0.1 && Math.abs(s.y - topAt(a) + 0.05) < 0.28;
        if (hit) return Math.max(0.3, k - 0.12);
      }
      return max;
    },
  });

  const contains = (p) => {
    const { r, y } = local(p);
    return r < HOUSE && y > P - 0.4 && y < P + 5;
  };
  const light = { position: new THREE.Vector3(), color: new THREE.Color(), intensity: 0, distance: 20 };
  let placed = false;
  return {
    group, contains, light,
    height: HEIGHT,
    foot: at(24, 0, 0).add(group.position),
    shelter: new THREE.Vector4(site.x, site.z, HOUSE + 1.6, site.y + P), // keeps snow out of the house
    // True on the stairs themselves; lets the view swing round the trunk as the hero climbs.
    onStairs(p) {
      const { r, t, y } = local(p);
      for (let s = t; s <= T; s += TAU) if (r > innerAt(s) - 0.1 && r < innerAt(s) + WIDE + 0.1 && Math.abs(y - topAt(s)) < 1.5) return true;
      return false;
    },
    turnBetween(x0, z0, x1, z1) {
      const d = Math.atan2(z1 - site.z, x1 - site.x) - Math.atan2(z0 - site.z, x0 - site.x);
      return Math.atan2(Math.sin(d), Math.cos(d));
    },
    setHeight: (pixels) => (uHeight.value = pixels),
    setLeaves,
    update(t, lamps, player, dt) {
      uTime.value = t;
      uLamps.value = lamps;
      glowMaterial.color.setScalar(0.85 + lamps * 0.35);
      aura.material.opacity = lamps * 0.5;
      const q = local(player), near = q.r < 48;
      wispMesh.visible = near;
      if (!near) { placed = false; return null; }
      const home = contains(player);
      // It floats a little ahead, up the stairs or round the room.
      const ahead = at(clamp(q.r + (home ? 0 : 0.5), 5.8, 40), q.t + 2.6 / Math.max(q.r, 6), q.y + (home ? 2.3 : 2.1) + Math.sin(t * 1.4) * 0.2);
      if (placed) wisp.lerp(ahead, 1 - Math.exp(-dt * 2.2));
      else wisp.copy(ahead);
      placed = true;
      wispMesh.position.copy(wisp);
      wispMesh.scale.setScalar(1 + Math.sin(t * 5) * 0.15);
      light.position.copy(wisp).add(group.position);
      light.color.set(home ? '#ffc98a' : '#8ff5de');
      light.intensity = home ? 16 : 2 + lamps * 17;
      light.distance = home ? 16 : 18;
      return light;
    },
  };
}
