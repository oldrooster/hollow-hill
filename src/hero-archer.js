import * as THREE from 'three';
import { makeRng, clamp, lerp } from './noise.js';
import { WINTER } from './season.js';
import { createPose, ease } from './pose.js';
import { arrowMesh } from './arrows.js';

// The archer, modelled from a drawing: long golden hair, freckles, a hooded green tunic with crossed
// straps, bracers, cuffed boots, a dagger, a quiver of arrows and a recurve bow in her left hand.
// Her left is +x. Sizes are metres from the joint each part hangs on.

const SKIN = '#f0bb98', LIP = '#c27266', BLUSH = '#e8957c', FRECKLE = '#c08058', BROW = '#84602f';
const GREEN = '#64854f', FOREST = '#527343', LINING = WINTER ? '#e9e2d2' : '#3d5833';
const LEATHER = '#7c573a', DARK = '#543a27', TROUSER = '#5c4b3c', BOOT = '#7f5c40', CUFF = '#8e6a4b', SOLE = '#33241a';
const GOLD = ['#d2a05c', '#c5924e', '#ddb06e', '#b58243'];
const STEEL = '#c5cacf', BOW = '#7a4d2b', FEATHER = '#8d8680', SHAFT = '#a98a5f', STRING = '#d9d2c0';
const WHITE = '#f7f3ec', IRIS = '#6f93a8', BLACK = '#17130f', GLINT = '#ffffff';
const HAND = WINTER ? LEATHER : SKIN;

const madeOf = {
  [GREEN]: 1, [FOREST]: 1, [LINING]: 1, [TROUSER]: 1, [FEATHER]: 1,
  [LEATHER]: 2, [DARK]: 2, [BOOT]: 2, [CUFF]: 2, [SOLE]: 2,
  ...Object.fromEntries(GOLD.map((c) => [c, 5])), [BROW]: 5, [BOW]: 3, [SHAFT]: 3,
  [STEEL]: 4, [WHITE]: 4, [IRIS]: 4, [BLACK]: 4, [GLINT]: 4,
};

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;

// Reads a table of [height, half width, half depth, sideways, forward] rows at any height.
const profile = (rows, y) => {
  let i = 0;
  while (i < rows.length - 2 && y > rows[i + 1][0]) i++;
  const a = rows[i], b = rows[i + 1], k = clamp((y - a[0]) / (b[0] - a[0]), 0, 1);
  return [1, 2, 3, 4].map((n) => lerp(a[n] ?? 0, b[n] ?? 0, k));
};

const TORSO = [[-0.03, 0.146, 0.112], [0.05, 0.138, 0.108], [0.13, 0.146, 0.112], [0.24, 0.164, 0.122], [0.33, 0.17, 0.12], [0.4, 0.15, 0.106], [0.45, 0.1, 0.085], [0.5, 0.06, 0.06]];
const MANTLE = [[0.285, 0.232, 0.158], [0.33, 0.226, 0.152], [0.38, 0.2, 0.136], [0.43, 0.15, 0.115], [0.475, 0.1, 0.095], [0.505, 0.083, 0.088, 0, 0.004]];
const FACE = [
  [0.036, 0.012, 0.012, 0, 0.062], [0.042, 0.034, 0.032, 0, 0.055], [0.058, 0.056, 0.058, 0, 0.04], [0.085, 0.078, 0.084, 0, 0.022], [0.12, 0.093, 0.103, 0, 0.009],
  [0.16, 0.101, 0.114, 0, 0.001], [0.2, 0.104, 0.119, 0, -0.005], [0.245, 0.101, 0.117, 0, -0.009], [0.285, 0.084, 0.1, 0, -0.012], [0.312, 0.05, 0.062, 0, -0.013], [0.322, 0.005, 0.005, 0, -0.013],
];
const hill = (d, width) => Math.exp(-((d / width) ** 2));
// How far the features stand out from the egg shape of the head: nose, eye sockets, lips and chin
const sculpt = (x, y) => {
  const m = Math.abs(x), nose = y > 0.137 ? clamp(1 - (y - 0.137) / 0.062, 0, 1) ** 1.25 : hill(y - 0.137, 0.0085);
  return 0.0185 * hill(x, 0.0075 + 0.005 * nose) * nose + 0.006 * hill(m - 0.0115, 0.006) * hill(y - 0.1325, 0.007)
    - 0.0065 * hill(m - 0.041, 0.023) * hill(y - 0.174, 0.016) + 0.0035 * hill(x, 0.026) * hill(y - 0.085, 0.013) + 0.004 * hill(x, 0.024) * hill(y - 0.053, 0.013);
};
const faceZ = (x, y) => {
  const [rx, rz, , dz] = profile(FACE, y);
  return dz + rz * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2)) + sculpt(x, y);
};

export const archer = {
  madeOf,
  dyed: { garment: 'cloak', color: GREEN, usual: 'Green' },
  // The shoulder cape and lining are darker shades of the chosen colour.
  dye(color, usual) {
    const shade = (k) => new THREE.Color(color).multiplyScalar(k);
    if (usual) return { [GREEN]: GREEN, [FOREST]: FOREST, [LINING]: LINING };
    return { [GREEN]: color, [FOREST]: shade(0.7), [LINING]: WINTER ? LINING : shade(0.4) };
  },
  build({ root, bone, tinted, ball, tube, block, few }) {
    const rng = makeRng('archer');
    const between = (a, b) => a + rng() * (b - a);

    // --- Shapes ---
    const grid = (points, across, closed, flip) => {
      const g = new THREE.BufferGeometry(), index = [], wide = closed ? across : across - 1;
      for (let i = 0; i < points.length / across - 1; i++)
        for (let j = 0; j < wide; j++) {
          const a = i * across + j, b = i * across + ((j + 1) % across), c = a + across, d = b + across;
          index.push(...(flip ? [a, d, b, a, c, d] : [a, b, d, a, d, c]));
        }
      g.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap((p) => [p.x, p.y, p.z]), 3));
      g.setIndex(index);
      g.computeVertexNormals();
      return g;
    };
    // Smooth solid through a table of rows, as used by `profile`
    const loft = (rows, color, round = 22, sides = few(round, 7)) => tinted(grid(rows.flatMap(([y, rx, rz, dx = 0, dz = 0]) =>
      Array.from({ length: sides }, (_, j) => V(dx + Math.sin((j / sides) * TAU) * rx, y, dz + Math.cos((j / sides) * TAU) * rz))), sides, true), color);
    // Open cloth, seen from both sides, covering the angles from..to (0 is the front)
    const cloth = (rows, from, to, color, inside, round = 22, wave = () => 0) => {
      const sides = few(round, 8);
      const points = rows.flatMap(([y, rx, rz, dx = 0, dz = 0]) => Array.from({ length: sides }, (_, j) => {
        const a = lerp(from, to, j / (sides - 1)), k = 1 + wave(a, y);
        return V(dx + Math.sin(a) * rx * k, y, dz + Math.cos(a) * rz * k);
      }));
      return [tinted(grid(points, sides, false), color), tinted(grid(points, sides, false, true), inside)];
    };
    // Follows a path: `w` across it and `h` along `out`, the direction facing away from the body
    const sweep = (path, w, h, color, { out = (p) => V(p.x, 0, p.z), steps: long = 14, sides: round = 8, loop = false, strands = false } = {}) => {
      const steps = few(long, 4), sides = few(round / 2, 2) * 2;
      const curve = new THREE.CatmullRomCurve3(path, loop), points = [];
      for (let i = 0; i <= steps; i++) {
        const s = i / steps, p = curve.getPoint(s), along = curve.getTangent(s);
        const n = out(p).addScaledVector(along, -out(p).dot(along)).normalize(), b = along.clone().cross(n);
        const end = !loop && (i === 0 || i === steps) ? 0.02 : 1;
        for (let j = 0; j < sides; j++) {
          const a = (j / sides) * TAU, ridge = strands ? 1 + (j % 2 ? 0.05 : -0.16) : 1;
          points.push(p.clone().addScaledVector(b, Math.cos(a) * (typeof w === 'function' ? w(s) : w) * end).addScaledVector(n, Math.sin(a) * (typeof h === 'function' ? h(s) : h) * end * ridge));
        }
      }
      const g = grid(points, sides, true, true);
      if (!strands) return tinted(g, color);
      // Light and dark bands run the length of the lock, like strands catching the sun.
      const bands = Array.from({ length: sides }, (_, j) => (j % 2 ? 1.1 : 0.74) + between(-0.08, 0.08)), order = [...g.index.array];
      const t = tinted(g, color), c = t.attributes.color;
      order.forEach((v, i) => c.setXYZ(i, ...[c.getX(i), c.getY(i), c.getZ(i)].map((q) => q * bands[v % sides])));
      return t;
    };
    const moved = (parts, matrix) => parts.flat().map((g) => g.applyMatrix4(matrix));
    const placing = (x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z);
    const buckle = (w, h, matrix) => moved([
      block(w, 0.006, 0.008, STEEL, 0, h / 2, 0), block(w, 0.006, 0.008, STEEL, 0, -h / 2, 0),
      block(0.006, h, 0.008, STEEL, w / 2, 0, 0), block(0.006, h, 0.008, STEEL, -w / 2, 0, 0), block(w * 0.7, 0.004, 0.006, STEEL, w * 0.1, 0, 0.004)], matrix);

    // A point just outside her clothes at a height and an angle from the front
    const onChest = (a, y, gap = 0) => {
      const [tx, tz] = profile(TORSO, y), m = y > 0.285 ? profile(MANTLE, y) : [0, 0];
      return V(Math.sin(a) * (Math.max(tx, m[0]) + gap), y, Math.cos(a) * (Math.max(tz, m[1]) + gap));
    };

    // --- Body ---
    const hips = bone(root, 0, 0.9, 0, [
      loft([[-0.13, 0.04, 0.04], [-0.1, 0.12, 0.1], [-0.03, 0.152, 0.118], [0.04, 0.146, 0.112], [0.07, 0.13, 0.1]], TROUSER),
      loft([[-0.11, 0.163, 0.13], [-0.03, 0.156, 0.122], [0.05, 0.146, 0.112]], FOREST),
      // Belt, its long end, and the dagger at her right hip
      loft([[0.012, 0.152, 0.118], [0.015, 0.16, 0.127], [0.056, 0.157, 0.124], [0.06, 0.149, 0.115]], LEATHER, 28),
      ...buckle(0.06, 0.056, placing(0, 0.036, 0.13)),
      sweep([V(0.05, 0.035, 0.126), V(0.078, 0.02, 0.13), V(0.085, -0.04, 0.142), V(0.087, -0.1, 0.152)], 0.014, 0.004, LEATHER),
      ...moved([
        tinted(new THREE.ConeGeometry(0.017, 0.15, 4).rotateY(Math.PI / 4).scale(1, 1, 0.35).rotateX(Math.PI).translate(0, -0.09, 0), STEEL),
        block(0.07, 0.011, 0.014, STEEL, 0, -0.01, 0), tube(0.008, 0.009, 0.07, DARK, 0, 0.03, 0), ball(0.014, STEEL, 0, 0.07, 0),
      ], placing(-0.088, 0.012, 0.14, -0.12, -0.5, 0.2)),
    ]);
    // The tunic's skirt is split front and back; each half follows its own leg.
    const folds = (a, y) => Math.sin(a * 7) * 0.022 * clamp(-y * 4, 0, 1);
    const skirts = [1, -1].map((s) => {
      const rows = [[-0.33, 0.232, 0.196], [-0.322, 0.236, 0.2], [-0.22, 0.208, 0.172], [-0.1, 0.176, 0.142], [0.0, 0.156, 0.122], [0.03, 0.15, 0.116]];
      return bone(hips, 0, 0, 0, cloth(rows, s > 0 ? 0.09 : -Math.PI - 0.12, s > 0 ? Math.PI + 0.12 : -0.09, GREEN, LINING, 26, folds));
    });

    const strap = (lean) => sweep(Array.from({ length: 18 }, (_, i) => {
      const a = (i / 18) * TAU;
      return onChest(a, 0.265 + 0.19 * Math.sin(a) * lean, 0.007);
    }), 0.016, 0.005, LEATHER, { steps: 60, sides: 6, loop: true });
    const onStrap = (lean, a) => {
      const p = onChest(a, 0.265 + 0.19 * Math.sin(a) * lean, 0.013);
      return placing(p.x, p.y, p.z, 0, a, lean * 0.85);
    };
    const quiver = placing(-0.1, 0.33, -0.2, 0.08, 0, 0.36);
    const arrows = Array.from({ length: 9 }, (_, i) => {
      const a = i * 2.4, r = i ? 0.012 + (i % 3) * 0.012 : 0, high = between(0.29, 0.37);
      return moved([
        tinted(new THREE.CylinderGeometry(0.0035, 0.0035, high, 5).translate(0, high / 2, 0), SHAFT),
        ...[0, 1, 2].map((k) => tinted(new THREE.BoxGeometry(0.02, 0.075, 0.0025).translate(0.011, high - 0.055, 0).rotateY(k * 2.094 + a), FEATHER)),
        tinted(new THREE.CylinderGeometry(0.005, 0.005, 0.014, 5).translate(0, high, 0), DARK),
      ], quiver.clone().multiply(placing(Math.cos(a) * r, 0, Math.sin(a) * r, Math.sin(a) * 0.1, 0, -Math.cos(a) * 0.1)));
    }).flat();

    const torso = bone(hips, 0, 0.06, 0, [
      loft(TORSO, GREEN, 28),
      // Hooded shoulder cape, with the hood lying folded behind her neck
      ...cloth(MANTLE, 0.07, TAU - 0.07, FOREST, LINING, 40, (a, y) => Math.sin(a * 9) * 0.018 * clamp((0.4 - y) * 8, 0, 1)),
      ball(0.1, FOREST, 0, 0.455, -0.115, 1.25, 0.62, 0.72), ball(0.085, GREEN, 0, 0.495, -0.1, 1.3, 0.5, 0.72),
      tinted(new THREE.TorusGeometry(0.086, 0.02, 8, 26, Math.PI * 1.62).rotateZ(-Math.PI * 0.31 + Math.PI).rotateX(Math.PI / 2 + 0.22).translate(0, 0.505, -0.008), GREEN),
      loft([[0.4, 0.06, 0.092], [0.5, 0.05, 0.055, 0, 0.008]], '#b9a98c'), // undershirt
      strap(1), strap(-1),
      ...[[1, 0.02], [1, -0.62], [-1, -0.66], [-1, 0.6]].flatMap(([lean, a]) => buckle(0.036, 0.04, onStrap(lean, a))),
      // Laced fastenings down the front
      ...[0.42, 0.175, 0.105].flatMap((y) => {
        const p = onChest(0, y, 0.009);
        return [
          tinted(new THREE.CapsuleGeometry(0.006, 0.05, 3, 6).rotateZ(Math.PI / 2).translate(0, y, p.z + 0.002), LEATHER),
          ...[-1, 1].map((s) => tinted(new THREE.TorusGeometry(0.009, 0.0028, 5, 10).translate(s * 0.034, y, p.z - 0.002), STEEL)),
        ];
      }),
      ...[-1, 1].map((s) => sweep([V(s * 0.012, 0.4, 0.14), V(0, 0.385, 0.146), V(-s * 0.014, 0.365, 0.15)], 0.003, 0.003, DARK, { steps: 5, sides: 5 })),
      ...moved([
        loft([[-0.23, 0.001, 0.001], [-0.225, 0.04, 0.036], [0.0, 0.05, 0.044], [0.135, 0.055, 0.048]], LEATHER, 16),
        loft([[0.1, 0.056, 0.049], [0.102, 0.061, 0.054], [0.16, 0.062, 0.055], [0.163, 0.05, 0.043], [0.14, 0.005, 0.005]], DARK, 16),
        loft([[-0.12, 0.046, 0.041], [-0.118, 0.051, 0.046], [-0.085, 0.052, 0.047], [-0.083, 0.047, 0.042]], DARK, 16),
      ], quiver),
      ...arrows,
    ]);

    // --- Head ---
    const features = [-1, 1].flatMap((s) => {
      const x = s * 0.041, y = 0.172, z = faceZ(x, y), turn = s * 0.3;
      const eye = moved([
        ball(0.02, WHITE, 0, 0, -0.0045, 1.12, 0.68, 0.5), ball(0.0132, IRIS, -s * 0.001, 0.0002, 0.0004, 1, 1, 0.5),
        ball(0.0068, BLACK, -s * 0.001, 0.0002, 0.0048, 1, 1, 0.42), ball(0.0027, GLINT, 0.0035, 0.0045, 0.0072),
        tinted(new THREE.TorusGeometry(0.0215, 0.0021, 5, 14, Math.PI * 0.86).rotateZ(Math.PI * 0.07).scale(1.08, 0.64, 1).translate(0, 0, 0.0025), '#5d4020'),
        ball(0.0225, SKIN, 0, 0.0025, -0.0075, 1.1, 0.72, 0.55),
      ], placing(x, y, z, 0, turn));
      const brow = sweep([V(s * 0.019, 0.2075, faceZ(0.019, 0.207) + 0.001), V(s * 0.042, 0.2135, faceZ(0.042, 0.213) + 0.0015), V(s * 0.066, 0.205, faceZ(0.066, 0.205) + 0.001)],
        (k) => 0.0042 * (1 - k * 0.55), 0.0028, BROW, { out: () => V(0, 0, 1), steps: 8, sides: 6 });
      const freckles = Array.from({ length: 17 }, () => {
        const fx = s * between(0.006, 0.079), fy = 0.139 + between(-0.018, 0.018) - Math.abs(fx) * 0.05, r = between(0.0012, 0.0023);
        return tinted(new THREE.CircleGeometry(r, 6).rotateY(Math.asin(clamp(fx / 0.1, -1, 1))).translate(fx, fy, faceZ(fx, fy) + 0.0012), FRECKLE);
      });
      const ear = ball(0.026, SKIN, s * 0.104, 0.155, -0.012, 0.4, 1.1, 0.75);
      return [...eye, brow, ...freckles, ear];
    });
    const face = () => {
      const across = few(76), rows = few(64), points = [], skin = new THREE.Color(SKIN), blush = new THREE.Color(BLUSH), roots = new THREE.Color(GOLD[1]);
      for (let i = 0; i <= rows; i++) {
        const y = lerp(FACE[0][0], FACE.at(-1)[0], i / rows), [rx, rz, , dz] = profile(FACE, y);
        for (let j = 0; j < across; j++) {
          const b = (j / across) * TAU, a = b - 0.68 * Math.sin(b); // packed closer together at the front
          const x = Math.sin(a) * rx;
          points.push(V(x, y, dz + Math.cos(a) * rz + (Math.cos(a) > 0 ? sculpt(x, y) * Math.min(1, Math.cos(a) * 3) : 0)));
        }
      }
      const g = tinted(grid(points, across, true), SKIN), p = g.attributes.position, c = g.attributes.color, mix = new THREE.Color();
      for (let i = 0; i < p.count; i++) {
        const rosy = p.getZ(i) > 0 ? hill(Math.abs(p.getX(i)) - 0.056, 0.022) * hill(p.getY(i) - 0.123, 0.018) * 0.6 + hill(p.getX(i), 0.012) * hill(p.getY(i) - 0.136, 0.01) * 0.3 : 0;
        mix.copy(skin).lerp(blush, rosy);
        // The scalp is hair-coloured above a soft hairline that dips at the temples.
        const above = p.getY(i) - (0.272 - 16 * p.getX(i) ** 2);
        mix.lerp(roots, p.getZ(i) < 0 ? 1 : clamp(above / 0.008, 0, 1)).toArray(c.array, i * 3);
      }
      return g;
    };
    const smile = [-0.031, -0.018, 0, 0.018, 0.031].map((x) => V(x, 0.0865 + (x / 0.031) ** 2 * 0.0065, faceZ(x, 0.087) - 0.0002));

    const shade = () => GOLD[Math.floor(rng() ** 1.4 * 4)];
    const around = (p) => V(p.x, 0.02, p.z + 0.01);
    const lock = (path, width, thick = 0.011) => sweep(path, (s) => width * Math.sin(Math.PI * clamp(0.16 + s * 0.84, 0, 1)) ** 0.55, (s) => thick * (1 - s * 0.6), shade(), { out: around, steps: 12, sides: 14, strands: true });
    const crown = [-1, 1].flatMap((s) => Array.from({ length: 9 }, (_, i) => {
      // From the parting, over the side of the head, down to the nape
      const k = i / 8, a = s * lerp(0.82, Math.PI - 0.05, k), r = 0.121 + between(-0.002, 0.004);
      const z0 = lerp(0.07, -0.075, k), top = 0.337 - Math.abs(z0 + 0.01) * 0.22;
      const side = (y, m = 1) => V(Math.sin(a) * r * m, y, Math.cos(a) * r * 1.06 * m - 0.012);
      const brow = lerp(a, s * 1.1, 0.25);
      return lock([V(s * 0.003, top, z0), V(Math.sin(brow) * 0.07, lerp(0.29, 0.302, k), lerp(0.095, -0.085, k)), side(0.225, 0.985), side(0.14, 1.02), side(0.05, 0.98)], 0.03, 0.013);
    }));
    const head = bone(torso, 0, 0.517, 0, [
      loft([[-0.09, 0.054, 0.05], [0.0, 0.045, 0.045], [0.08, 0.047, 0.05, 0, -0.004]], SKIN),
      face(),
      ...features,
      sweep(smile, (k) => 0.0035 * Math.sin(Math.PI * (0.1 + 0.8 * k)), 0.0028, LIP, { out: () => V(0, 0, 1), steps: 10, sides: 6 }),
      ball(0.012, LIP, 0, 0.0795, faceZ(0, 0.08) - 0.0025, 1.25, 0.4, 0.35),
      ball(0.1, GOLD[3], 0, 0.21, -0.03, 1.1, 1.16, 1.02),
      ball(0.09, GOLD[3], 0, 0.1, -0.055, 1.1, 1.1, 0.75),
      ...crown,
    ]);
    // Loose lengths that swing: over her left shoulder, down her back, and behind her right shoulder
    const hang = (n, x, path) => Array.from({ length: n }, (_, i) => {
      const k = n > 1 ? i / (n - 1) : 0.5, curl = between(-0.014, 0.014), long = between(0.86, 1.1);
      return lock(path(k).map(([px, py, pz], j, all) => V(px - x + (j === all.length - 2 ? curl : j === all.length - 1 ? -curl : 0), (py - 0.12) * (j > 1 ? long : 1), pz)), between(0.021, 0.029), 0.0115);
    });
    const hair = [
      bone(head, 0.1, 0.12, 0, hang(8, 0.1, (k) => [
        [lerp(0.098, 0.1, k), 0.15, lerp(0.045, -0.065, k)], [lerp(0.112, 0.118, k), 0.05, lerp(0.06, -0.05, k)], [lerp(0.118, 0.15, k), -0.04, lerp(0.105, 0.0, k)],
        [lerp(0.112, 0.195, k), -0.14, lerp(0.158, 0.09, k)], [lerp(0.105, 0.205, k), -0.25, lerp(0.178, 0.135, k)], [lerp(0.125, 0.2, k), -0.36, lerp(0.168, 0.15, k)]])),
      bone(head, 0, 0.12, -0.08, hang(11, 0, (k) => {
        const x = lerp(-0.095, 0.1, k), back = -0.015 - 0.05 * Math.sin(Math.PI * k);
        return [[x, 0.16, back], [x * 1.08, 0.05, back - 0.012], [x * 1.15, -0.03, back - 0.04], [x * 1.25, -0.13, back - 0.075], [x * 1.25, -0.24, back - 0.09], [x * 1.1, -0.34, back - 0.085]];
      })),
      bone(head, -0.1, 0.12, 0, hang(5, -0.1, (k) => [
        [-0.1, 0.15, lerp(0.02, -0.06, k)], [lerp(-0.117, -0.11, k), 0.05, lerp(0.01, -0.07, k)], [lerp(-0.128, -0.12, k), -0.03, lerp(-0.02, -0.1, k)],
        [lerp(-0.15, -0.13, k), -0.1, lerp(-0.075, -0.15, k)], [lerp(-0.15, -0.12, k), -0.2, lerp(-0.14, -0.175, k)]])),
    ];

    // --- Arms ---
    const arm = (s) => {
      const upper = bone(torso, s * 0.186, 0.395, 0, [
        ball(0.06, GREEN, 0, 0, 0),
        loft([[-0.295, 0.03, 0.03], [-0.285, 0.052, 0.054], [-0.25, 0.06, 0.062], [-0.2, 0.054, 0.056], [-0.1, 0.053, 0.056], [0, 0.058, 0.06]], GREEN, 18),
      ]);
      const straps = [-0.085, -0.15].flatMap((y) => {
        const r = profile([[-0.2, 0.036, 0.036], [-0.05, 0.047, 0.048]], y)[0] + 0.003;
        return [loft([[y - 0.011, r - 0.004, r - 0.004], [y - 0.009, r, r], [y + 0.009, r, r], [y + 0.011, r - 0.004, r - 0.004]], DARK, 16),
          ...buckle(0.02, 0.024, placing(s * 0.02, y, r * 0.92 + 0.002, 0, s * 0.45))];
      });
      const fist = s > 0; // her left hand is closed round the bow
      const fingers = Array.from({ length: 4 }, (_, i) => fist
        ? tinted(new THREE.TorusGeometry(0.019, 0.0085, 6, 10, Math.PI * 1.35).rotateZ(-0.5).translate(0.012, -0.262, 0.03 - i * 0.0165), HAND)
        : sweep([V(-0.004, -0.27, 0.026 - i * 0.0155), V(-0.002, -0.3, 0.029 - i * 0.0165), V(0.01, -0.326 + Math.abs(i - 1.4) * 0.005, 0.027 - i * 0.0155)], 0.0078, 0.0078, HAND, { out: () => V(1, 0, 0), steps: 6, sides: 6 }));
      const lower = bone(upper, 0, -0.27, 0, [
        ball(0.05, GREEN, 0, 0, 0),
        loft([[-0.055, 0.04, 0.042], [-0.045, 0.054, 0.056], [0, 0.05, 0.052]], GREEN, 18), // sleeve gathered into the bracer
        loft([[-0.205, 0.03, 0.03], [-0.2, 0.039, 0.039], [-0.188, 0.037, 0.037], [-0.06, 0.047, 0.048], [-0.046, 0.051, 0.052], [-0.042, 0.044, 0.045]], LEATHER, 18),
        loft([[-0.222, 0.026, 0.028], [-0.215, 0.033, 0.035], [-0.2, 0.033, 0.035]], FOREST, 16),
        ...straps,
        ball(0.031, HAND, 0, -0.25, 0.004, 0.62, 1.15, 1.05),
        ...fingers,
        sweep([V(-s * 0.004, -0.236, 0.026), V(-s * 0.012, -0.256, 0.042), V(-s * 0.008, -0.278, 0.046)], 0.0088, 0.0088, HAND, { out: () => V(1, 0, 0), steps: 6, sides: 6 }),
      ]);
      return { upper, lower };
    };

    // --- Legs ---
    const leg = (s) => {
      const upper = bone(hips, s * 0.086, -0.05, 0, [
        loft([[-0.45, 0.04, 0.04], [-0.43, 0.064, 0.066], [-0.37, 0.07, 0.074], [-0.26, 0.068, 0.074], [-0.1, 0.078, 0.086], [0.0, 0.08, 0.09], [0.04, 0.06, 0.07]], TROUSER, 18),
      ]);
      const foot = loft([[-0.074, 0.001, 0.001, 0, 0.02], [-0.068, 0.034, 0.04, 0, 0.014], [-0.02, 0.043, 0.055, 0, 0], [0.04, 0.046, 0.046, 0, 0.008], [0.1, 0.05, 0.034, 0, 0.018], [0.15, 0.043, 0.025, 0, 0.025], [0.178, 0.022, 0.015, 0, 0.032], [0.184, 0.004, 0.004, 0, 0.034]], BOOT, 18)
        .applyMatrix4(new THREE.Matrix4().makeRotationX(Math.PI / 2)).translate(s * 0.004, -0.39, 0);
      const sole = loft([[-0.45, 0.044, 0.126, 0, 0.052], [-0.449, 0.048, 0.132, 0, 0.052], [-0.432, 0.049, 0.133, 0, 0.052], [-0.43, 0.04, 0.12, 0, 0.052]], SOLE, 20);
      const lower = bone(upper, 0, -0.4, 0, [
        loft([[-0.12, 0.058, 0.06], [-0.07, 0.07, 0.073], [0.0, 0.064, 0.068], [0.03, 0.05, 0.054]], TROUSER, 18), // trousers bagging over the cuff
        loft([[-0.41, 0.04, 0.044], [-0.37, 0.044, 0.05], [-0.3, 0.047, 0.051], [-0.2, 0.058, 0.061], [-0.1, 0.062, 0.065]], BOOT, 18),
        ...cloth([[-0.168, 0.082, 0.085], [-0.16, 0.084, 0.087], [-0.1, 0.077, 0.08], [-0.082, 0.072, 0.075], [-0.08, 0.06, 0.062]], s * 0.5 + 0.09, s * 0.5 + TAU - 0.09, CUFF, DARK, 24),
        loft([[-0.372, 0.047, 0.053], [-0.37, 0.051, 0.057], [-0.348, 0.05, 0.056], [-0.346, 0.046, 0.051]], CUFF, 16),
        foot, sole,
      ]);
      return { upper, lower };
    };
    const armL = arm(1), armR = arm(-1), legL = leg(1), legR = leg(-1);

    // --- Bow: gripped at its middle, pointing ahead, with the string on the outside ---
    const side = V(0.86, 0.51, 0), half = 0.64;
    const limb = (k) => { // k runs from -1 to 1, tip to tip
      const m = Math.abs(k), away = m < 0.82 ? 0.15 * (1 - (m / 0.82) ** 1.9) : ((m - 0.82) / 0.18) ** 1.4 * 0.05;
      return side.clone().multiplyScalar(0.15 - away).setZ(k * half * (1 - 0.03 * m));
    };
    const spine = Array.from({ length: 25 }, (_, i) => limb(i / 12 - 1));
    const held = placing(0, 0, 0, -0.42, 0.1); // how the bow sits in her hand
    const bow = bone(armL.lower, 0.014, -0.262, 0.004, moved([
      sweep(spine, (k) => lerp(0.013, 0.0065, Math.abs(k * 2 - 1)), (k) => lerp(0.012, 0.006, Math.abs(k * 2 - 1)), BOW, { out: () => side.clone(), steps: 48 }),
      sweep([limb(-0.13), limb(0), limb(0.13)], 0.0155, 0.0155, DARK, { out: () => side.clone(), steps: 8 }),
      ...[-0.2, 0.2, -0.9, 0.9].map((k) => sweep([limb(k - 0.02), limb(k), limb(k + 0.02)], 0.0125 - Math.abs(k) * 0.004, 0.0125 - Math.abs(k) * 0.004, DARK, { out: () => side.clone(), steps: 4 })),
    ], held));
    // Drawing the string bends the tips back and in.
    const flex = (p, k) => p.addScaledVector(side, 0.13 * k * k).add(V(0, 0, -Math.sign(k) * 0.07 * k * k));
    {
      const { geometry } = bow.children[0], p = geometry.attributes.position, back = held.clone().invert(), bent = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        const at = V(0, 0, 0).fromBufferAttribute(p, i), k = clamp(at.clone().applyMatrix4(back).z / half, -1, 1);
        flex(V(0, 0, 0), k).applyMatrix4(held).toArray(bent, i * 3);
      }
      geometry.morphAttributes.position = [new THREE.BufferAttribute(bent, 3)];
      geometry.morphTargetsRelative = true;
      bow.children[0].updateMorphTargets();
    }
    // The string is two straight halves that meet where the arrow sits.
    const halves = [-1, 1].map(() => bone(bow, 0, 0, 0, [tinted(new THREE.CylinderGeometry(0.0021, 0.0021, 1, 4).translate(0, 0.5, 0), STRING)]));
    const GRIP_TO_STRING = limb(0.9).dot(side), nockUp = 0.045;
    const down = V(0, 1, 0), tip = V(0, 0, 0), meet = V(0, 0, 0);
    const setString = (pull) => {
      bow.children[0].morphTargetInfluences[0] = clamp(pull / 0.45, 0, 1.1);
      meet.copy(side).multiplyScalar(GRIP_TO_STRING + pull).setZ(nockUp).applyMatrix4(held);
      halves.forEach((h, i) => {
        const k = i ? 0.9 : -0.9;
        tip.copy(limb(k)).addScaledVector(flex(V(0, 0, 0), k), clamp(pull / 0.45, 0, 1.1)).applyMatrix4(held);
        h.position.copy(tip);
        tip.subVectors(meet, tip);
        h.scale.y = tip.length();
        h.quaternion.setFromUnitVectors(down, tip.normalize());
      });
    };
    setString(0);

    const action = shooting({ root, hips, torso, head, armL, armR, bow, hair, setString, GRIP_TO_STRING, meet,
      quiver: V(0, 0.47, 0).applyMatrix4(quiver), quiverDown: V(0, -1, 0).transformDirection(quiver), stringSide: side.clone().transformDirection(held), limbUp: V(0, 0, 1).transformDirection(held) });

    return {
      hips, torso, head, armL, armR, legL, legR, action,
      update({ t, phase, walk, run, air, ground, rising, squash }) {
        skirts.forEach((skirt, i) => {
          const swing = (i ? legR : legL).upper.rotation.x;
          skirt.rotation.x = swing * 0.62;
          skirt.rotation.z = (i ? -1 : 1) * (Math.abs(swing) * 0.1 + air * 0.08);
        });
        bow.rotation.set(0, 0, 0);
        // Keep the bow steady while the arm swings, so it never digs into the ground.
        bow.rotation.x = -(armL.upper.rotation.x + armL.lower.rotation.x + torso.rotation.x) * 0.88 - run * 0.1;
        // Hair hangs straight whatever the body does, then bounces, trails behind and stirs in the wind.
        const upright = -(torso.rotation.x + head.rotation.x), bounce = Math.abs(Math.cos(phase)) * (0.05 * walk + 0.09 * run);
        const fly = air * (0.2 - rising * 0.3) + run * 0.2 * ground;
        hair[0].rotation.x = upright - bounce - air * 0.16 + squash * 0.1;
        hair[0].rotation.z = Math.sin(phase) * 0.06 * walk * ground + 0.03 + Math.sin(t * 1.5) * 0.02 + fly * 0.35;
        hair[1].rotation.x = upright + bounce + fly + Math.sin(t * 1.3) * 0.015 + 0.02;
        hair[1].rotation.z = Math.sin(phase - 0.4) * 0.07 * walk * ground + Math.sin(t * 1.1) * 0.015;
        hair[2].rotation.x = upright + bounce + fly * 0.8 + Math.sin(t * 1.7) * 0.015;
        hair[2].rotation.z = Math.sin(phase - 0.2) * 0.05 * walk * ground - 0.02 - fly * 0.2;
      },
    };
  },
};

// --- Shooting ---
// Seconds from the start: hand to the quiver, arrow to the string, full draw, loose, and back to rest
// Seconds into a shot; all 1.5 times quicker than her first, slower draw
const QUICK = 1.5, FETCH = 0.2 / QUICK, NOCK = 0.42 / QUICK, DRAWN = 0.76 / QUICK, LOOSE = 0.86 / QUICK, LOWER = 1.04 / QUICK, DONE = 1.34 / QUICK;
const RIGHT = V(1, 0, 0), UP = V(0, 1, 0), FORWARD = V(0, 0, 1);

function shooting({ root, hips, torso, head, armL, armR, bow, hair, setString, GRIP_TO_STRING, meet, quiver, quiverDown, stringSide, limbUp }) {
  const pose = createPose({ hips, torso });
  const arrow = arrowMesh();
  arrow.visible = false;
  root.add(arrow);
  const aim = V(0, 0, 0), up = V(0, 0, 0), anchor = V(0, 0, 0), grip = V(0, 0, 0), shoulder = V(0, 0, 0), target = V(0, 0, 0), nock = V(0, 0, 0), pole = V(0, 0, 0), hand = V(0, 0, 0);
  const q = new THREE.Quaternion(), tilt = new THREE.Quaternion(), turn = new THREE.Quaternion(), m = new THREE.Matrix4();
  // The bow's own axes, to be lined up with the aim: string towards her, limbs upright
  const own = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(stringSide, limbUp, stringSide.clone().cross(limbUp))).invert();
  let time = 0, waited = 0, onLoose = null, rise = 0;

  const action = {
    busy: false, hold: false, aim: null,
    get aiming() { return action.busy && time < LOWER; },
    begin(aimed, loose, hold) {
      if (action.busy) return false;
      Object.assign(action, { busy: true, hold, aim: { ...aimed } });
      time = waited = 0;
      rise = aimed.rise;
      onLoose = loose;
      return true;
    },
    update(dt, { walk }) {
      if (!action.busy) return;
      const before = time;
      time += dt;
      if (action.hold && time >= LOOSE && (waited += dt) < 0.5) time = LOOSE - 0.001; // wait for word, but not for ever
      if (time >= DONE) {
        action.busy = false;
        arrow.visible = false;
        setString(0);
        return;
      }
      rise += (action.aim.rise - rise) * Math.min(1, dt * 18);
      const w = ease(time / (0.2 / QUICK)) * (1 - ease((time - LOWER) / (DONE - LOWER)));
      const loosed = time >= LOOSE, toString = ease((time - FETCH) / (NOCK - FETCH));
      const draw = loosed ? 0 : ease((time - NOCK) / (DRAWN - NOCK));
      aim.set(0, Math.sin(rise), Math.cos(rise));
      up.set(0, Math.cos(rise), -Math.sin(rise));

      // Side-on to the target, leaning back for a high shot, with her eyes on it
      q.setFromAxisAngle(UP, -0.5 * (1 - walk * 0.8));
      hips.quaternion.slerp(q, w);
      tilt.setFromAxisAngle(RIGHT, -rise * 0.45);
      const open = loosed ? 1 : draw; // she turns and pushes the bow out as she draws
      turn.setFromAxisAngle(UP, -0.7 - 0.58 * open);
      q.copy(hips.quaternion).invert().multiply(tilt).multiply(turn);
      torso.quaternion.slerp(q, w);
      turn.copy(hips.quaternion).multiply(torso.quaternion).invert();
      tilt.setFromAxisAngle(RIGHT, -rise * 0.75);
      head.quaternion.slerp(turn.multiply(tilt), w);
      for (const h of hair) h.rotation.x += w * rise * 0.75;
      pose.refresh();

      // The string is drawn to the corner of her jaw, and the bow is pushed out along the aim from there.
      anchor.set(-0.072, 0.05, 0.085).applyQuaternion(tilt).add(hand.copy(head.position).applyMatrix4(pose.body));
      grip.copy(anchor).addScaledVector(up, -0.045);
      shoulder.copy(armL.upper.position).applyMatrix4(pose.body);
      target.subVectors(grip, shoulder);
      const b = target.dot(aim), c = target.lengthSq() - 0.52 ** 2;
      const full = -b + Math.sqrt(Math.max(0, b * b - c)), reach = full * (0.62 + 0.38 * open);
      grip.addScaledVector(aim, reach);
      pose.reach(armL, grip, pole.set(0.6, -0.8, 0), up, 0.262, w);

      // Turn the bow in her hand so that it stands upright to the aim.
      pose.forearm(armL, m);
      q.setFromRotationMatrix(new THREE.Matrix4().makeBasis(aim.clone().negate(), up, aim.clone().negate().cross(up))).multiply(own);
      q.premultiply(turn.setFromRotationMatrix(m).invert());
      bow.quaternion.slerp(q, w);
      // A quick tremble runs through the string after the shot.
      const twang = loosed ? Math.sin((time - LOOSE) * 130) * 0.02 * Math.exp(-(time - LOOSE) * 16) : 0;
      setString(draw * Math.max(0, reach - GRIP_TO_STRING) + twang);
      bow.updateMatrix();
      nock.copy(meet).applyMatrix4(bow.matrix).applyMatrix4(m);

      // Her right hand goes over the shoulder for an arrow, sets it on the string and draws.
      if (loosed) target.copy(anchor).addScaledVector(aim, -0.12 * ease((time - LOOSE) / 0.1));
      else {
        target.copy(quiver).applyMatrix4(pose.body).lerp(nock, toString);
        target.x -= Math.sin(Math.PI * toString) * 0.2; // round her head, not through it
        target.y += Math.sin(Math.PI * toString) * 0.08;
      }
      pole.copy(aim).negate().addScaledVector(up, 0.15).addScaledVector(RIGHT, -0.5);
      pose.reach(armR, target, pole, up, 0.3, w);

      arrow.visible = !loosed && time > FETCH * 0.85;
      if (arrow.visible) {
        pose.hand(armR, 0.3, hand);
        arrow.position.copy(hand).lerp(nock, ease((toString - 0.6) / 0.4));
        pole.copy(quiverDown).transformDirection(pose.body).lerp(aim, ease(toString * 1.15)).normalize();
        arrow.quaternion.setFromUnitVectors(FORWARD, pole);
      }
      if (loosed && before < LOOSE) {
        root.updateMatrixWorld();
        onLoose?.(root.localToWorld(hand.copy(anchor)), action.aim);
      }
    },
  };
  return action;
}
