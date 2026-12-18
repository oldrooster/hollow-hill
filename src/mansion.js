import * as THREE from 'three';
import { createKit } from './kit.js';
import { SITE_HEIGHT } from './terrain.js';
import { makeRng } from './noise.js';
import { reliefMaps } from './textures.js';
import { WINTER, SNOW } from './season.js';

// The mansion is centred on the origin with its front door facing +z.
// All heights below are measured from the ground floor.
export const FLOOR = SITE_HEIGHT + 0.6;
const W = 9, D = 6; // half width, half depth
const H1 = 3.4, H2 = 6.5; // ceiling of ground floor, top of upper walls
const EAVE = 0.7;

const U = H1 + 0.1, U_TOP = 6.4; // upstairs floor and ceiling
// Stairwell: the opening in the upstairs floor. Stairs climb towards the back of the hall.
const WELL = { x0: -2.92, x1: -1.4, z0: -4.07, z1: 1.2 };
const STAIR = { from: 0.35, tread: 0.34, rise: 0.25, count: 13, edge: -1.47 };

export const isInside = (p) =>
  Math.abs(p.x) < W && Math.abs(p.z) < D && p.y > FLOOR - 0.5 && p.y < FLOOR + U_TOP ||
  Math.abs(p.x) < 2.9 && p.z >= D && p.z < D + 0.8 && p.y > FLOOR + U - 0.1 && p.y < FLOOR + U_TOP; // window seat

// --- Textures drawn in code ---------------------------------------------------

function canvasTexture(size, draw, metres) {
  return fromCanvas(drawn(size, draw), metres);
}

function drawn(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  return c;
}

function fromCanvas(c, metres) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.setScalar(1 / metres);
  t.anisotropy = 8;
  return t;
}

// Colour, bump and shine maps that share one scale
function surface(size, draw, metres, relief) {
  const c = drawn(size, draw), maps = reliefMaps(c, relief);
  for (const t of Object.values(maps)) t.repeat.setScalar(1 / metres);
  return { map: fromCanvas(c, metres), ...maps };
}

// Lays a slice of a material image over a rectangle. Hard light leaves mid-grey areas unchanged.
// The slice is as wide as the whole tile, so it still wraps round left to right.
function overlay(ctx, image, x, y, w, h, u, v, wide, squeeze = 1, strength = 1) {
  if (!image) return;
  const k = image.width / wide, sh = Math.min(image.height, h * k * squeeze);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.globalCompositeOperation = 'hard-light';
  ctx.globalAlpha = strength;
  const left = -u * wide;
  for (let at = left; at < x + w; at += wide) ctx.drawImage(image, 0, v * (image.height - sh), image.width, sh, at, y, wide, h);
  ctx.restore();
}

const shadeOf = (v) => `rgb(${v * 255},${v * 250},${v * 242})`;

// Grey-scale planks; each surface supplies its own wood colour as a tint.
function planks(ctx, s, rows, rng, { lap = false, joints = true, grain, strength = 0.6 } = {}) {
  const pick = makeRng(`grain${rows}`); // separate from rng, which also shapes the landscape
  const h = s / rows;
  for (let r = 0; r < rows; r++) {
    const base = 0.8 + rng() * 0.16;
    ctx.fillStyle = shadeOf(base);
    ctx.fillRect(0, r * h, s, h);
    overlay(ctx, grain, 0, r * h, s, h, pick(), pick(), s, 1.6, strength);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, r * h, s, h);
    ctx.clip();
    for (let i = 0; i < 16; i++) {
      const y = r * h + rng() * h, sway = rng() * h * 0.12;
      ctx.strokeStyle = `rgba(50,28,10,${(0.05 + rng() * 0.13) * (grain ? 0.25 : 1)})`;
      ctx.lineWidth = 0.6 + rng() * 1.6;
      ctx.beginPath();
      for (let x = 0; x <= s; x += s / 32) ctx.lineTo(x, y + Math.sin((x / s) * Math.PI * 2 * (1 + (i % 2))) * sway);
      ctx.stroke();
    }
    ctx.restore();
    if (joints) {
      ctx.fillStyle = 'rgba(30,16,6,.6)';
      ctx.fillRect(((r * 0.37 + 0.1) % 1) * s, r * h, 2, h);
    }
    if (lap) {
      const g = ctx.createLinearGradient(0, r * h, 0, (r + 1) * h);
      g.addColorStop(0, 'rgba(20,10,4,.55)');
      g.addColorStop(0.16, 'rgba(20,10,4,0)');
      g.addColorStop(0.9, 'rgba(255,240,215,.14)');
      g.addColorStop(1, 'rgba(20,10,4,.35)');
      ctx.fillStyle = g;
      ctx.fillRect(0, r * h, s, h);
    } else {
      ctx.fillStyle = 'rgba(25,12,4,.6)';
      ctx.fillRect(0, r * h, s, 2);
    }
  }
}

function shingles(ctx, s, rng, slate) {
  const rows = 8, cols = 8, h = s / rows, w = s / cols;
  for (let r = 0; r < rows; r++)
    for (let c = -1; c <= cols; c++) {
      const x = (c + (r % 2) * 0.5) * w;
      // Edge tiles repeat on both sides, so keep their tone equal.
      ctx.fillStyle = shadeOf(c < 0 || c >= cols - 1 ? 0.82 : 0.7 + rng() * 0.28);
      ctx.fillRect(x, r * h, w - 2, h);
      const cut = makeRng(`slate${r},${(c + cols) % cols}`); // the same slate on both sides of the seam
      overlay(ctx, slate, x, r * h, w - 2, h, (s - x) / s + cut(), cut(), s);
      const g = ctx.createLinearGradient(0, r * h, 0, (r + 1) * h);
      g.addColorStop(0, 'rgba(10,8,8,.6)');
      g.addColorStop(0.35, 'rgba(10,8,8,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x, r * h, w, h);
    }
}

function stones(ctx, s, rng, face) {
  const pick = makeRng('stones');
  ctx.fillStyle = '#8d867b';
  ctx.fillRect(0, 0, s, s);
  const rows = 6, h = s / rows;
  for (let r = 0; r < rows; r++) {
    const cuts = [0, 0.22 + rng() * 0.08, 0.5 + rng() * 0.08, 0.76 + rng() * 0.08, 1];
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = shadeOf(0.66 + rng() * 0.3);
      ctx.beginPath();
      ctx.roundRect(cuts[i] * s + 3, r * h + 3, (cuts[i + 1] - cuts[i]) * s - 6, h - 6, 12);
      ctx.fill();
      ctx.save();
      ctx.clip();
      overlay(ctx, face, cuts[i] * s + 3, r * h + 3, (cuts[i + 1] - cuts[i]) * s - 6, h - 6, pick(), pick(), s, 1, 0.7);
      ctx.restore();
    }
  }
}

function wallpaper(ctx, s) {
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, s, s);
  ctx.fillStyle = 'rgba(90,60,30,.09)';
  for (let i = 0; i < 4; i++) ctx.fillRect((i * s) / 4, 0, s / 8, s);
  ctx.fillStyle = 'rgba(90,60,30,.2)';
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) {
      const x = ((i + 0.25) * s) / 4, y = ((j + (i % 2) / 2 + 0.25) * s) / 4;
      ctx.beginPath();
      ctx.ellipse(x, y, s / 70, s / 34, 0, 0, 7);
      ctx.ellipse(x, y, s / 34, s / 70, 0, 0, 7);
      ctx.fill();
    }
}

function rugTexture(ctx, s) {
  const bands = [['#5f1f22', 0], ['#c9a15a', 0.05], ['#7c2a2b', 0.08], ['#23384a', 0.17], ['#c9a15a', 0.2], ['#8a3230', 0.22]];
  for (const [c, i] of bands) {
    ctx.fillStyle = c;
    ctx.fillRect(i * s, i * s, s * (1 - 2 * i), s * (1 - 2 * i));
  }
  ctx.save();
  ctx.translate(s / 2, s / 2);
  for (const [c, r] of [['#c9a15a', 0.24], ['#23384a', 0.21], ['#c9a15a', 0.1], ['#5f1f22', 0.08]]) {
    ctx.fillStyle = c;
    ctx.beginPath();
    for (let a = 0; a < 16; a++) {
      const q = (a / 16) * Math.PI * 2, rr = r * s * (a % 2 ? 0.72 : 1);
      ctx.lineTo(Math.cos(q) * rr, Math.sin(q) * rr);
    }
    ctx.fill();
  }
  ctx.restore();
}

function painting(ctx, s, rng) {
  const g = ctx.createLinearGradient(0, 0, 0, s);
  g.addColorStop(0, '#6e8fae');
  g.addColorStop(0.55, '#f0cf9c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  ['#8fa3a0', '#6d8a63', '#4b6b3c', '#34502c'].forEach((c, i) => {
    const a = rng() * 6, b = rng() * 6;
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(0, s);
    for (let x = 0; x <= s; x += 4)
      ctx.lineTo(x, s * (0.5 + i * 0.12) + Math.sin((x / s) * 5 + a) * s * 0.05 + Math.sin((x / s) * 11 + b) * s * 0.02);
    ctx.lineTo(s, s);
    ctx.fill();
  });
  ctx.fillStyle = '#fff1c9';
  ctx.beginPath();
  ctx.arc(s * (0.3 + rng() * 0.4), s * 0.3, s * 0.05, 0, 7);
  ctx.fill();
}

// --- Builder --------------------------------------------------------------------

export function createMansion(rng, colliders, images) {
  const group = new THREE.Group();
  group.position.y = FLOOR;

  // Rooms get far less skylight than outdoors, so cut ambient light on interior surfaces.
  // Upstairs, each room has one lamp worked out here in the shader. Only these materials pay for it,
  // where real lights would slow down every surface in the world.
  const uLamp = { value: 1 };
  // The beach house shares these materials; its four room lamps are filled in once it is built.
  const uCabin = { value: [0, 1, 2, 3].map(() => new THREE.Vector3(0, -1000, 0)) };
  const indoor = (mat) => {
    mat.onBeforeCompile = (s) => {
      s.uniforms.uLamp = uLamp;
      s.uniforms.uCabin = uCabin;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vHouse;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHouse = (modelMatrix * vec4(position, 1.)).xyz;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vHouse; uniform float uLamp; uniform vec3 uCabin[4];')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          reflectedLight.indirectDiffuse *= .62;
          bool cabin = distance(vHouse, uCabin[0]) < 14.;
          if (cabin || (vHouse.y > ${(FLOOR + H1 + 0.04).toFixed(2)} && length(vHouse.xz) < 14.)) {
            vec3 lamp = vHouse.x < -3. ? vec3(-6., 0., 0.) : vHouse.x < 3. ? vec3(.8, 0., 1.6) : vHouse.z > -.5 ? vec3(6., 0., 2.7) : vec3(6., 0., -3.2);
            lamp.y = ${(FLOOR + 5.7).toFixed(2)};
            if (cabin) {
              lamp = uCabin[0];
              for (int i = 1; i < 4; i++) if (distance(vHouse, uCabin[i]) < distance(vHouse, lamp)) lamp = uCabin[i];
            }
            vec3 toLamp = lamp - vHouse; float far = length(toLamp);
            float facing = max(dot(inverseTransformDirection(normal, viewMatrix), toLamp / far), 0.);
            vec3 glow = vec3(1., .64, .34) * uLamp / (.8 + far * far * .42);
            reflectedLight.indirectDiffuse += diffuseColor.rgb * (glow * 2.6 * facing + vec3(1., .64, .34) * uLamp * .1);
            float shine = 1. - material.roughness; // the lamp's reflection in polished surfaces
            vec3 halfway = normalize(mat3(viewMatrix) * (toLamp / far) + geometryViewDir);
            reflectedLight.directSpecular += glow * shine * shine * 1.6 * step(.001, facing) * pow(max(dot(normal, halfway), 0.), mix(6., 120., shine));
          }`);
    };
    mat.customProgramCacheKey = () => 'indoor';
    return mat;
  };
  const solidMat = (maps, roughness, normalScale = 1) => new THREE.MeshStandardMaterial({
    ...maps, vertexColors: true, roughness: maps.roughnessMap ? 1 : roughness, normalScale: new THREE.Vector2(normalScale, normalScale),
  });
  const { wood: grain, rock: face, cloth } = images;
  // Drawing order matters: these share the random stream that later places the trees.
  const tex = {
    siding: surface(1024, (c, s) => planks(c, s, 8, rng, { lap: true, grain }), 2, { bump: 2.4 }),
    boards: surface(1024, (c, s) => planks(c, s, 10, rng, { grain }), 2, { bump: 1.8, gloss: [0.34, 0.85] }),
    wood: surface(512, (c, s) => planks(c, s, 2, rng, { joints: false, grain }), 1, { bump: 1.4, gloss: [0.42, 0.85] }),
    roof: surface(1024, (c, s) => shingles(c, s, rng, face), 2.4, { bump: 2.6 }),
    stone: surface(1024, (c, s) => stones(c, s, rng, face), 2, { bump: 3 }),
    paper: { map: canvasTexture(256, wallpaper, 1.2) },
  };
  const weave = cloth ? reliefMaps(cloth, { bump: 2.2 }) : {};
  if (cloth) {
    weave.map = new THREE.Texture(cloth); // detail only, so left as raw values and doubled below
    weave.map.wrapS = weave.map.wrapT = THREE.RepeatWrapping;
    weave.map.anisotropy = 4;
    weave.map.needsUpdate = true;
    for (const t of Object.values(weave)) t.repeat.setScalar(1 / 0.3);
  }
  const fabric = solidMat(weave, 0.95);
  if (cloth) fabric.color.setScalar(2);
  // Painted wood: faint grain only. A stream of its own keeps the landscape unchanged.
  const painted = surface(512, (c, s) => planks(c, s, 2, makeRng('paint'), { joints: false, grain, strength: 0.16 }), 1, { bump: 1.4 });
  const mats = {
    siding: solidMat(tex.siding, 0.72),
    roof: solidMat(tex.roof, 0.7),
    stone: solidMat(tex.stone, 0.88),
    snow: new THREE.MeshLambertMaterial({ vertexColors: true }),
    deck: solidMat({ map: tex.boards.map, normalMap: tex.boards.normalMap }, 0.75),
    trim: solidMat(painted, 0.5, 0.6),
    floor: indoor(solidMat(tex.boards, 1)),
    paper: indoor(solidMat(tex.paper, 0.92)),
    wood: indoor(solidMat(tex.wood, 1)),
    hearth: indoor(solidMat(tex.stone, 0.88)),
    plain: indoor(solidMat({}, 0.8)),
    cloth: indoor(fabric),
    shiny: indoor(solidMat({}, 0.22)),
    metal: solidMat({}, 0.38),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
    glass: new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.2, depthWrite: false, roughness: 0.08 }),
  };
  const kit = createKit(mats, colliders, (x0, y0, z0, x1, y1, z1) => [x0, y0 + FLOOR, z0, x1, y1 + FLOOR, z1]);
  const { add, box, blocker, cyl, wall } = kit;

  const SIDING = '#b07a48', TRIM = '#efe2c6', DARK = '#85593a', ROOF = '#6d4a42', FLOORING = '#a8713f', OAK = '#a9743f';

  // --- Shell ---
  const win = (c, half = 0.9) => [c - half, c + half, 0.9, 2.6];
  const front = [win(-6, 1.2), [-1.1, 1.1, 0, 2.7], win(6, 1.2)];
  const back = [win(-6), win(0, 1.1), win(6)];
  const left = [win(-3.9, 0.75), win(3.9, 0.75)];
  const right = [win(-3.4), win(3)];
  const T = 0.16, I = 0.1; // thickness of outer siding and inner lining
  const PAPER = '#e9d9b5';
  const shell = (y0, y1, f, b, l, r, lining = f) => {
    const o = { solid: true };
    wall('x', 'siding', SIDING, -W - T, W + T, D, D + T, y0, y1, f, o);
    wall('x', 'siding', SIDING, -W - T, W + T, -D - T, -D, y0, y1, b, o);
    wall('z', 'siding', SIDING, -D, D, -W - T, -W, y0, y1, l, o);
    wall('z', 'siding', SIDING, -D, D, W, W + T, y0, y1, r, o);
    wall('x', 'paper', PAPER, -W, W, D - I, D, y0, y1, lining, o);
    wall('x', 'paper', PAPER, -W, W, -D, -D + I, y0, y1, b, o);
    wall('z', 'paper', PAPER, -D + I, D - I, -W, -W + I, y0, y1, l, o);
    wall('z', 'paper', PAPER, -D + I, D - I, W - I, W, y0, y1, r, o);
  };
  const upper = (...at) => at.map((c) => [c - 0.55, c + 0.55, 4.2, 5.8]);
  const upFront = upper(-7, -4.6, 4.6, 7), upBack = upper(-6, -2, 2, 6), upSide = upper(-3.6, 3.6);
  shell(0, H1, front, back, left, right);
  shell(H1, H2, [...upFront, [-2.84, 2.84, U, U_TOP]], upBack, upSide, upSide, [...upFront, [-2.74, 2.74, U - 0.01, U_TOP + 0.01]]);

  box('stone', '#a89f92', -W - 0.3, -1.6, -D - 0.3, W + 0.3, -0.12, D + 0.3, { solid: true });
  box('floor', FLOORING, -W, -0.12, -D, W, 0, D, { solid: true });
  box('deck', TRIM, -W - 0.24, -0.12, D, W + 0.24, 0, D + 0.24, { solid: true });
  // Pale ceiling below and floorboards above, both with a gap for the stairs
  for (const [color, y0, y1] of [['#f3ead6', H1 - 0.06, H1 + 0.02], [FLOORING, H1 + 0.02, U]]) {
    box('floor', color, -W, y0, -D, WELL.x0 - 0.005, y1, D, { solid: true });
    box('floor', color, WELL.x1, y0, -D, W, y1, D, { solid: true });
    box('floor', color, WELL.x0, y0, -D, WELL.x1, y1, WELL.z0, { solid: true });
    box('floor', color, WELL.x0, y0, WELL.z1, WELL.x1, y1, D, { solid: true });
  }
  box('floor', '#f3ead6', -W, U_TOP, -D, W, H2 - 0.02, D, { solid: true });
  for (let z = -4.5; z <= 4.5; z += 3) {
    const beam = (x0, x1) => box('wood', DARK, x0, H1 - 0.26, z - 0.1, x1, H1 - 0.06, z + 0.1);
    if (z > WELL.z0 && z < WELL.z1) { beam(-W + I, -3); beam(WELL.x1, W - I); }
    else beam(-W + I, W - I);
  }
  for (const x of [-W - T, W + T]) for (const z of [-D - T, D + T])
    box('trim', TRIM, x - 0.14, -0.12, z - 0.14, x + 0.14, H2 - 0.02, z + 0.14, { upright: true });
  box('trim', TRIM, -W - 0.2, H1 + 0.1, -D - T - 0.06, W + 0.2, H1 + 0.36, -D - T + 0.06);
  for (const [a, b] of [[-W - 0.2, -2.95], [2.95, W + 0.2]]) // stops either side of the bay
    box('trim', TRIM, a, H1 + 0.1, D + T - 0.06, b, H1 + 0.36, D + T + 0.06);
  for (const x of [-W - T, W + T]) box('trim', TRIM, x - 0.06, H1 + 0.1, -D - 0.2, x + 0.06, H1 + 0.36, D + 0.2);

  // Window frames. `lit` windows are sham: warm panes in front of solid siding.
  const windowAt = (axis, c, a, b, lo, hi, lit, out) => {
    const put = (mat, col, a0, a1, y0, y1, d0, d1) => {
      const p = c + Math.min(d0 * out, d1 * out), q = c + Math.max(d0 * out, d1 * out);
      if (axis === 'x') box(mat, col, a0, y0, p, a1, y1, q);
      else box(mat, col, p, y0, a0, q, y1, a1);
    };
    // Frames lap this far over the opening. Flush with the cut wall edge, the two would flicker.
    const f = 0.12, lap = 0.02, mid = (a + b) / 2;
    const d0 = lit ? 0 : -0.3, d1 = 0.08;
    put('trim', TRIM, a - f, b + f, hi - lap, hi + f, d0, d1);
    put('trim', TRIM, a - f - 0.06, b + f + 0.06, lo - f - 0.015, lo + lap, d0, d1 + 0.08);
    put('trim', TRIM, a - f, a + lap, lo, hi, d0, d1);
    put('trim', TRIM, b - lap, b + f, lo, hi, d0, d1);
    if (WINTER) put('snow', SNOW, a - f, b + f, lo + lap, lo + lap + 0.06, d1 + 0.005, d1 + 0.07);
    const g0 = lit ? 0.01 : -0.14, g1 = lit ? 0.05 : -0.1;
    put('trim', TRIM, mid - 0.03, mid + 0.03, lo, hi, g0, g1 + 0.02);
    for (const k of [1 / 3, 2 / 3]) put('trim', TRIM, a, b, lo + (hi - lo) * k - 0.02, lo + (hi - lo) * k + 0.02, g0, g1 + 0.02);
    if (lit) put('glow', '#f0b45c', a, b, lo, hi, 0, 0.03);
    else {
      put('glass', '#bfe0ea', a, b, lo, hi, -0.13, -0.11);
      const p = c - 0.28 * out, q = c + 0.1 * out; // the glass stops the hero
      if (axis === 'x') blocker(a, lo, Math.min(p, q), b, hi, Math.max(p, q), true);
      else blocker(Math.min(p, q), lo, a, Math.max(p, q), hi, b, true);
    }
  };
  for (const [a, b, lo, hi] of front) if (lo) windowAt('x', D + T, a, b, lo, hi, false, 1);
  for (const [a, b, lo, hi] of back) windowAt('x', -D - T, a, b, lo, hi, false, -1);
  for (const [a, b, lo, hi] of left) windowAt('z', -W - T, a, b, lo, hi, false, -1);
  for (const [a, b, lo, hi] of right) windowAt('z', W + T, a, b, lo, hi, false, 1);
  for (const [a, b, lo, hi] of upFront) windowAt('x', D + T, a, b, lo, hi, false, 1);
  for (const [a, b, lo, hi] of upBack) windowAt('x', -D - T, a, b, lo, hi, false, -1);
  for (const s of [-1, 1]) for (const [a, b, lo, hi] of upSide) windowAt('z', s * (W + T), a, b, lo, hi, false, s);

  // --- Roofs: sloping slabs plus filled gable ends ---
  // A gable runs along an axis: spans +-half across, from eaveY up to ridgeY.
  const ice = makeRng('icicles');
  const gable = (axis, half, eaveY, ridgeY, from, to, gableFrom, gableTo) => {
    const rise = ridgeY - eaveY, angle = Math.atan2(rise, half), bare = Math.hypot(half, rise);
    const spin = new THREE.Matrix4();
    if (axis === 'z') spin.makeRotationY(-Math.PI / 2);
    for (const s of [-1, 1]) {
      const matrix = spin.clone().multiply(new THREE.Matrix4().makeRotationX(s * angle).setPosition(0, ridgeY, 0));
      // Measured from the ridge: along it, up off the slope, and down the slope.
      const lay = (mat, color, a, b, y0, y1, len) =>
        add(mat, new THREE.BoxGeometry(b - a, y1 - y0, len).translate((a + b) / 2, (y0 + y1) / 2, (s * len) / 2), color, { matrix });
      // Eaves overhang only outside. Where a roof runs over rooms it stops at the wall line.
      const runs = axis === 'z' ? [[from, D + T, 0], [D + T, to, EAVE]]
        : s > 0 ? [[from, -3, EAVE], [-3, 3, 0], [3, to, EAVE]] : [[from, to, EAVE]];
      for (const [a, b, over] of runs) {
        const len = bare + over;
        lay('roof', ROOF, a, b, 0, 0.2, len);
        if (!WINTER) continue;
        lay('snow', SNOW, a === from ? a + 0.06 : a, b === to ? b - 0.06 : b, 0.19, 0.39, over ? len - 0.04 : len);
        if (!over) continue;
        // Icicles of mixed length along the lower edge
        for (let x = a + 0.15; x < b - 0.15; x += 0.1 + ice() * 0.3) {
          const size = 0.08 + ice() ** 2 * 0.5;
          const spike = new THREE.ConeGeometry(0.018 + size * 0.04, size, 5).rotateX(Math.PI)
            .translate(x, ridgeY - Math.sin(angle) * len + 0.02 - size / 2, s * (Math.cos(angle) * len - 0.03));
          add('snow', spike, '#cfe2f2', { matrix: spin });
        }
      }
      // Pale bargeboards along the exposed sloping edges
      for (const e of axis === 'z' ? [to] : [from, to]) lay('trim', TRIM, e - 0.05, e + 0.05, -0.11, 0.23, bare + EAVE + 0.01);
    }
    const tri = new THREE.Shape([new THREE.Vector2(-half, eaveY), new THREE.Vector2(half, eaveY), new THREE.Vector2(0, ridgeY)]);
    const ends = new THREE.ExtrudeGeometry(tri, { depth: gableTo - gableFrom, bevelEnabled: false });
    // Built facing z; turn it so its ends face along the ridge.
    const turn = new THREE.Matrix4();
    if (axis === 'x') turn.makeRotationY(Math.PI / 2).setPosition(gableFrom, 0, 0);
    else turn.makeTranslation(0, 0, gableFrom);
    add('siding', ends, SIDING, { matrix: turn });
  };
  gable('x', D + T, H2, 10.6, -W - 0.8, W + 0.8, -W - T, W + T);
  // Front bay: projects slightly, with its own gable and a round window
  const bay = [-1.5, 1.5].map((x) => [x - 0.65, x + 0.65, 4.2, 5.9]), solid = { solid: true };
  wall('x', 'siding', SIDING, -3, 3, D + 0.74, D + 0.9, U, H2, bay, solid);
  wall('x', 'paper', PAPER, -2.84, 2.84, D + 0.64, D + 0.74, U, H2, bay, solid);
  for (const s of [-1, 1]) {
    box('siding', SIDING, Math.min(s * 2.84, s * 3), U, D + T, Math.max(s * 2.84, s * 3), H2, D + 0.74, solid);
    box('paper', PAPER, Math.min(s * 2.72, s * 2.84), U, D - 0.04, Math.max(s * 2.72, s * 2.84), H2 - 0.01, D + 0.64, solid);
  }
  box('siding', SIDING, -3, H1 - 0.04, D + T, 3, U, D + 0.9, solid);
  box('floor', '#f3ead6', -2.72, U_TOP - 0.02, D, 2.72, H2 - 0.02, D + 0.64, solid);
  // The window seat also hides the top of the porch roof, which runs in under the bay.
  box('wood', OAK, -2.72, U, D - 0.04, 2.72, U + 0.47, D + 0.64, solid);
  box('plain', '#a34a44', -2.68, U + 0.47, D - 0.02, 2.68, U + 0.55, D + 0.6, { solid: 'low' });
  for (const [x, c] of [[-2.35, '#d9b45c'], [0, '#5d8a76'], [2.35, '#d9b45c']]) box('plain', c, x - 0.22, U + 0.55, D + 0.4, x + 0.22, U + 0.92, D + 0.55);
  for (const x of [-3, 3]) box('trim', TRIM, x - 0.13, H1 + 0.08, D + 0.78, x + 0.13, H2 - 0.02, D + 1.0, { upright: true });
  for (const x of [-1.5, 1.5]) windowAt('x', D + 0.9, x - 0.65, x + 0.65, 4.2, 5.9, false, 1);
  gable('z', 3.1, H2, 9.5, 0, D + 1.6, 0.5, D + 0.9);
  add('trim', new THREE.TorusGeometry(0.55, 0.1, 8, 24).translate(0, 7.5, D + 0.95), TRIM);
  add('glow', new THREE.CircleGeometry(0.52, 24).translate(0, 7.5, D + 0.94), '#f0b45c');
  for (const r of [0, Math.PI / 2])
    add('trim', new THREE.BoxGeometry(1.06, 0.05, 0.05).rotateZ(r).translate(0, 7.5, D + 0.97), TRIM);

  // Chimney on the left gable
  box('stone', '#b0a595', -W - 1, -1.7, -0.95, -W - T, 7.5, 0.95, { solid: true });
  box('stone', '#b0a595', -W - 0.9, 7.5, -0.65, -W - 0.05, 12, 0.65);
  box('stone', '#8f867a', -W - 1, 12, -0.75, -W + 0.05, 12.25, 0.75);

  if (WINTER) box('snow', SNOW, -W - 0.97, 12.25, -0.72, -W + 0.02, 12.38, 0.72);

  // --- Porch ---
  const PZ = 8.9, PX = 4.6;
  box('stone', '#a89f92', -PX, -1.6, D + 0.3, PX, -0.14, PZ, { solid: true });
  box('deck', '#b98a5a', -PX - 0.08, -0.14, D + 0.24, PX + 0.08, 0, PZ + 0.08, { solid: true });
  box('deck', '#b98a5a', -1.7, -1.4, PZ, 1.7, -0.2, PZ + 0.45, { solid: true });
  box('deck', '#b98a5a', -1.9, -1.4, PZ + 0.45, 1.9, -0.4, PZ + 0.9, { solid: true });
  for (const x of [-PX + 0.2, -1.7, 1.7, PX - 0.2]) {
    box('trim', TRIM, x - 0.11, 0, PZ - 0.31, x + 0.11, 3, PZ - 0.09, { solid: 'low', upright: true });
    box('trim', TRIM, x - 0.17, 0, PZ - 0.37, x + 0.17, 0.3, PZ - 0.03);
    box('trim', TRIM, x - 0.17, 2.82, PZ - 0.37, x + 0.17, 3, PZ - 0.03);
  }
  const railing = (axis, a, b, c) => {
    const put = (a0, a1, y0, y1, t) =>
      axis === 'x' ? box('trim', TRIM, a0, y0, c - t, a1, y1, c + t) : box('trim', TRIM, c - t, y0, a0, c + t, y1, a1);
    put(a, b, 0.86, 0.95, 0.06);
    put(a, b, 0.12, 0.19, 0.04);
    if (WINTER) {
      const p = c - 0.05, q = c + 0.05;
      if (axis === 'x') box('snow', SNOW, a + 0.01, 0.95, p, b - 0.01, 1.01, q);
      else box('snow', SNOW, p, 0.95, a + 0.01, q, 1.01, b - 0.01);
    }
    const n = Math.round((b - a) / 0.24);
    for (let i = 1; i < n; i++) put(a + ((b - a) * i) / n - 0.022, a + ((b - a) * i) / n + 0.022, 0.19, 0.86, 0.022);
    if (axis === 'x') blocker(a, 0, c - 0.06, b, 0.95, c + 0.06);
    else blocker(c - 0.06, 0, a, c + 0.06, 0.95, b);
  };
  railing('x', -PX + 0.3, -1.8, PZ - 0.2);
  railing('x', 1.8, PX - 0.3, PZ - 0.2);
  railing('z', D + T, PZ - 0.3, -PX + 0.2);
  railing('z', D + T, PZ - 0.3, PX - 0.2);
  box('trim', TRIM, -PX, 3, D + T, PX, 3.2, PZ, { solid: true });
  const porchRoof = new THREE.BoxGeometry(PX * 2 + 0.7, 0.14, 3.35);
  add('roof', porchRoof, ROOF, { matrix: new THREE.Matrix4().makeRotationX(0.17).setPosition(0, 3.45, 7.72) });
  if (WINTER) {
    add('snow', new THREE.BoxGeometry(PX * 2 + 0.6, 0.15, 3.3).translate(0, 0.14, 0), SNOW,
      { matrix: new THREE.Matrix4().makeRotationX(0.17).setPosition(0, 3.45, 7.72) });
    for (let x = -PX - 0.25; x < PX + 0.25; x += 0.1 + ice() * 0.28) {
      const size = 0.07 + ice() ** 2 * 0.38;
      add('snow', new THREE.ConeGeometry(0.016 + size * 0.04, size, 5).rotateX(Math.PI).translate(x, 3.11 - size / 2, 9.34), '#cfe2f2');
    }
  }
  // Porch bench and lanterns
  box('trim', DARK, 2.3, 0.4, 6.35, 4, 0.47, 6.85, { solid: 'low' });
  box('trim', DARK, 2.3, 0.47, 6.3, 4, 0.95, 6.36);
  for (const x of [2.35, 3.88]) box('trim', DARK, x, 0, 6.38, x + 0.08, 0.4, 6.82);
  for (const x of [-1.65, 1.65]) {
    box('trim', '#2b2622', x - 0.1, 1.85, D + T, x + 0.1, 2.25, D + T + 0.2);
    box('glow', '#ffd08a', x - 0.07, 1.9, D + T + 0.03, x + 0.07, 2.18, D + T + 0.23);
  }

  // --- Front door: two leaves on hinges, standing open inside the hall until someone shuts them ---
  const HINGE_Z = D - 0.13, leaves = [];
  for (const s of [-1, 1]) {
    box('trim', TRIM, s < 0 ? -1.22 : 1.08, 0, D - 0.12, s < 0 ? -1.08 : 1.22, 2.68, D + T + 0.06, { upright: true });
    // Each leaf is built standing open, running back into the hall from its hinge.
    const leaf = createKit(mats, { addBox() {} }, (...a) => a);
    leaf.box('wood', '#8a3f2a', -0.04, 0.03, -1.07, 0.04, 2.64, 0, { upright: true });
    for (const [y0, y1] of [[0.3, 1.15], [1.35, 2.35]]) leaf.box('wood', '#6f3020', -0.055, y0, -0.89, 0.055, y1, -0.19, { upright: true });
    for (const side of [-1, 1]) leaf.cyl('plain', '#d8b04c', side * 0.09, 1.2, 1.28, -0.97, 0.04);
    const pivot = new THREE.Group();
    pivot.position.set(s * 1.12, 0, HINGE_Z);
    leaf.merge(pivot);
    group.add(pivot);
    leaves.push({ s, pivot });
  }
  box('trim', TRIM, -1.22, 2.68, D - 0.12, 1.22, 2.84, D + T + 0.08);
  // Open, each leaf stops anyone walking through it; shut, the pair fill the doorway.
  const leafBoxes = leaves.map(({ s }) => ({ x0: s * 1.12 - 0.04, y0: FLOOR, z0: D - 1.2, x1: s * 1.12 + 0.04, y1: FLOOR + 2.64, z1: HINGE_Z, camera: true }));
  const shutBox = { x0: -1.12, y0: FLOOR, z0: HINGE_Z - 0.08, x1: 1.12, y1: FLOOR + 2.64, z1: HINGE_Z + 0.06, camera: true };
  colliders.boxes.push(...leafBoxes);
  const door = { open: true, swing: 0, at: new THREE.Vector3(0, FLOOR, D) }; // swing: 0 open, 1 shut
  const setDoor = (open) => {
    if (open === door.open) return;
    door.open = open;
    for (const b of open ? [shutBox] : leafBoxes) colliders.boxes.splice(colliders.boxes.indexOf(b), 1);
    colliders.boxes.push(...(open ? leafBoxes : [shutBox]));
  };

  // --- Inner walls and doorways ---
  const P = 0.08;
  const inner = (axis, color, a0, a1, c, doors, y = 0, top = H1) => {
    wall(axis, 'paper', color, a0, a1, c - P, c + P, y, top, doors.map((d) => [d - 0.75, d + 0.75, y, y + 2.4]), { solid: true });
    for (const d of doors) {
      const put = (a, b, y0, y1) => axis === 'x'
        ? box('wood', OAK, a, y + y0, c - P - 0.04, b, y + y1, c + P + 0.04, { upright: y1 > 2.45 ? false : true })
        : box('wood', OAK, c - P - 0.04, y + y0, a, c + P + 0.04, y + y1, b, { upright: y1 > 2.45 ? false : true });
      put(d - 0.87, d - 0.74, 0, 2.38);
      put(d + 0.74, d + 0.87, 0, 2.38);
      put(d - 0.92, d + 0.92, 2.38, 2.56);
    }
  };
  inner('z', '#b9c4a4', -D + I, D - I, -3, [1.4]);
  inner('z', '#dcb98e', -D + I, D - I, 3, [2.6, -3.4]);
  inner('x', '#a9b7b8', 3 + P, W - I, -0.5, []);

  // Oak panelling to waist height, broken at the doors
  const panel = (axis, a, b, c, s) => {
    const put = (y0, y1, t, a, b) => axis === 'x'
      ? box('wood', OAK, a, y0, Math.min(c, c + s * t), b, y1, Math.max(c, c + s * t), { upright: y1 - y0 > 0.3 })
      : box('wood', OAK, Math.min(c, c + s * t), y0, a, Math.max(c, c + s * t), y1, b, { upright: y1 - y0 > 0.3 });
    put(0, 0.8, 0.03, a + 0.006, b - 0.006); // set in slightly from the ends of its rails
    put(0.78, 0.84, 0.06, a, b);
    put(0, 0.14, 0.05, a, b);
  };
  const e = D - I, w = W - I;
  for (const [s, c] of [[1, -3 + P], [-1, -3 - P]]) { panel('z', -e, 0.53, c, s); panel('z', 2.27, e, c, s); }
  for (const [s, c] of [[1, 3 + P], [-1, 3 - P]]) { panel('z', -e, -4.27, c, s); panel('z', -2.53, 1.73, c, s); panel('z', 3.47, e, c, s); }
  panel('x', -3 + P, 3 - P, -e, 1); panel('x', -w, -3 - P, -e, 1); panel('x', 3 + P, w, -e, 1);
  panel('x', -w, -3 - P, e, -1); panel('x', 3 + P, w, e, -1);
  panel('x', -3 + P, -1.25, e, -1); panel('x', 1.25, 3 - P, e, -1);
  panel('x', 3 + P, w, -0.5 + P, 1); panel('x', 3 + P, w, -0.5 - P, -1);
  panel('z', -e, e, w, -1); panel('z', -e, -1.2, -w, 1); panel('z', 1.2, e, -w, 1);

  // --- Furniture ---
  const pile = weave.normalMap?.clone();
  pile?.repeat.setScalar(9);
  const rugMat = indoor(new THREE.MeshStandardMaterial({ map: canvasTexture(512, rugTexture, 1), normalMap: pile ?? null, roughness: 0.95 }));
  const rug = (x, z, sx, sz) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz).rotateX(-Math.PI / 2), rugMat);
    m.position.set(x, 0.015 + kit.lift, z);
    m.receiveShadow = true;
    group.add(m);
  };
  const picture = (axis, x, y, z, sx, sy, s) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(sx, sy),
      indoor(new THREE.MeshStandardMaterial({ map: canvasTexture(256, (c, n) => painting(c, n, rng), 1), roughness: 0.6 })));
    m.position.set(x, y + kit.lift, z);
    m.rotation.y = axis === 'x' ? (s > 0 ? 0 : Math.PI) : (s * Math.PI) / 2;
    m.translateZ(0.05);
    group.add(m);
    const f = 0.07, d = 0.04;
    if (axis === 'x') box('wood', '#c19a4b', x - sx / 2 - f, y - sy / 2 - f, z - d, x + sx / 2 + f, y + sy / 2 + f, z + d);
    else box('wood', '#c19a4b', x - d, y - sy / 2 - f, z - sx / 2 - f, x + d, y + sy / 2 + f, z + sx / 2 + f);
  };
  const table = (x0, z0, x1, z1, h, color = OAK) => {
    box('wood', color, x0, h - 0.07, z0, x1, h, z1);
    for (const x of [x0 + 0.08, x1 - 0.16]) for (const z of [z0 + 0.08, z1 - 0.16])
      box('wood', color, x, 0, z, x + 0.08, h - 0.07, z + 0.08, { upright: true });
    blocker(x0, 0, z0, x1, h, z1);
  };
  const chair = (x, z, dx, dz, seat = '#7b2f2c') => {
    const r = 0.23;
    box('wood', DARK, x - r, 0.4, z - r, x + r, 0.45, z + r);
    box('plain', seat, x - r + 0.03, 0.45, z - r + 0.03, x + r - 0.03, 0.5, z + r - 0.03);
    for (const a of [-r, r - 0.05]) for (const b of [-r, r - 0.05]) box('wood', DARK, x + a, 0, z + b, x + a + 0.05, 0.4, z + b + 0.05);
    if (dx) box('wood', DARK, x + dx * r - 0.025, 0.45, z - r, x + dx * r + 0.025, 1.08, z + r, { upright: true });
    else box('wood', DARK, x - r, 0.45, z + dz * r - 0.025, x + r, 1.08, z + dz * r + 0.025, { upright: true });
    blocker(x - r, 0, z - r, x + r, 0.9, z + r);
  };
  const bookcase = (axis, a0, a1, c, s, h = 2.3) => {
    const deep = 0.34;
    const put = (mat, col, a, b, y0, y1, d0, d1) => {
      const p = c + Math.min(s * d0, s * d1), q = c + Math.max(s * d0, s * d1);
      if (axis === 'x') box(mat, col, a, y0, p, b, y1, q);
      else box(mat, col, p, y0, a, q, y1, b);
    };
    put('wood', DARK, a0, a1, 0, h, 0, 0.04);
    for (const a of [a0, a1 - 0.05]) put('wood', DARK, a, a + 0.05, 0, h, 0, deep);
    const shelves = Math.floor(h / 0.42);
    const covers = ['#7b2f2c', '#2f4a5c', '#3f5a36', '#b08a3e', '#5b3a5e', '#8c5a34', '#d0c19b'];
    for (let i = 0; i <= shelves; i++) {
      const y = 0.06 + (i * (h - 0.1)) / shelves;
      put('wood', DARK, a0, a1, y - 0.04, y, 0, deep);
      if (i === shelves) break;
      for (let a = a0 + 0.07; a < a1 - 0.13; ) {
        const t = 0.035 + rng() * 0.045;
        if (rng() > 0.1) put('plain', covers[Math.floor(rng() * covers.length)], a, a + t - 0.004, y, y + 0.2 + rng() * 0.12, 0.06, 0.22 + rng() * 0.07);
        a += t;
      }
    }
    const p = Math.min(c, c + s * deep), q = Math.max(c, c + s * deep);
    if (axis === 'x') blocker(a0, 0, p, a1, h, q); else blocker(p, 0, a0, q, h, a1);
  };
  const plant = (x, z) => {
    cyl('plain', '#b0623c', x, 0, 0.42, z, 0.16, 0.22);
    for (let i = 0; i < 9; i++) {
      const leaf = new THREE.ConeGeometry(0.07, 0.85, 4).translate(0, 0.42, 0).rotateZ(0.3 + (i % 3) * 0.22).rotateY(i * 2.4).translate(x, 0.4, z);
      add('plain', leaf, i % 2 ? '#4c7a3a' : '#3b6630');
    }
    blocker(x - 0.2, 0, z - 0.2, x + 0.2, 1, z + 0.2);
  };
  const chandelier = (x, z) => {
    cyl('plain', '#3a2f26', x, 2.55, H1 - 0.06, z, 0.02);
    add('plain', new THREE.TorusGeometry(0.48, 0.03, 6, 20).rotateX(Math.PI / 2).translate(x, 2.55, z), '#3a2f26');
    for (const r of [0, Math.PI / 2]) add('plain', new THREE.BoxGeometry(0.96, 0.03, 0.03).rotateY(r).translate(x, 2.55, z), '#3a2f26');
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, cx = x + Math.cos(a) * 0.48, cz = z + Math.sin(a) * 0.48;
      cyl('plain', '#efe6cf', cx, 2.57, 2.7, cz, 0.022, 0.022, 6);
      add('glow', new THREE.ConeGeometry(0.02, 0.08, 6).translate(cx, 2.75, cz), '#ffd58a');
    }
  };

  // Hall
  rug(0, 0.6, 2, 6.4);
  chandelier(0, 0.5);
  table(-0.9, -5.75, 0.9, -5.3, 0.85);
  cyl('plain', '#3d6c86', 0, 0.85, 1.15, -5.52, 0.07, 0.11);
  for (let i = 0; i < 7; i++)
    add('plain', new THREE.IcosahedronGeometry(0.065, 0).translate(Math.cos(i * 0.9) * 0.1 * (i ? 1 : 0), 1.22 + (i % 3) * 0.06, -5.52 + Math.sin(i * 0.9) * 0.1), i % 2 ? '#e2553d' : '#f3e3c0');
  plant(-2.4, -5.3); plant(2.4, -5.3); plant(-2.4, 5.3);
  picture('z', -3 + P, 2.6, -1.1, 1.3, 0.9, 1); // above the stairs
  picture('z', 3 - P, 1.95, 0, 1.3, 0.95, -1);
  // Grandfather clock
  box('wood', DARK, 2.45, 0, 4.5, 2.88, 2.1, 5, { solid: 'low', upright: true });
  box('wood', DARK, 2.4, 2.1, 4.45, 2.9, 2.2, 5.05);
  add('plain', new THREE.CircleGeometry(0.17, 20).rotateY(-Math.PI / 2).translate(2.44, 1.8, 4.75), '#f3ead0');
  box('plain', '#222222', 2.425, 1.8, 4.74, 2.435, 1.93, 4.76);
  box('plain', '#222222', 2.425, 1.79, 4.75, 2.435, 1.81, 4.85);
  box('plain', '#d8b04c', 2.43, 0.6, 4.65, 2.445, 1.4, 4.85);

  // Parlour (left): fireplace, sofa, armchairs, books
  rug(-5.9, 0, 3.2, 4);
  box('hearth', '#b5aa9a', -w, 0, -1.2, -w + 0.55, 1.3, -0.65, { solid: 'low' });
  box('hearth', '#b5aa9a', -w, 0, 0.65, -w + 0.55, 1.3, 1.2, { solid: 'low' });
  box('hearth', '#b5aa9a', -w, 1.0, -0.65, -w + 0.55, 1.3, 0.65);
  box('hearth', '#b5aa9a', -w, 1.3, -0.95, -w + 0.4, H1 - 0.06, 0.95);
  box('wood', OAK, -w, 1.3, -1.35, -w + 0.68, 1.4, 1.35);
  box('plain', '#17110d', -w, 0, -0.65, -w + 0.03, 1, 0.65);
  box('hearth', '#7c746a', -w, 0, -1.1, -w + 1, 0.05, 1.1);
  blocker(-w, 0, -0.7, -w + 0.5, 1, 0.7);
  for (const [z, r] of [[-0.14, 0.12], [0.14, -0.12], [0, 0.2]])
    add('plain', new THREE.CylinderGeometry(0.07, 0.08, 0.75, 7).rotateX(Math.PI / 2).rotateY(r).translate(-w + 0.28 + z * 0.4, z ? 0.13 : 0.25, 0), '#3a2417');
  const sofa = (x0, z0, x1, z1, side, color) => {
    box('plain', color, x0, 0.12, z0, x1, 0.46, z1);
    if (side === 'x') box('plain', color, x1 - 0.24, 0.46, z0, x1, 0.98, z1);
    else box('plain', color, x0, 0.46, side > 0 ? z1 - 0.22 : z0, x1, 0.98, side > 0 ? z1 : z0 + 0.22);
    if (side === 'x') for (const z of [z0, z1 - 0.2]) box('plain', color, x0, 0.46, z, x1, 0.7, z + 0.2);
    else for (const x of [x0, x1 - 0.18]) box('plain', color, x, 0.46, z0, x + 0.18, 0.7, z1);
    blocker(x0, 0, z0, x1, 0.9, z1);
  };
  sofa(-5, -1.1, -4.05, 1.1, 'x', '#5d8a76');
  for (const z of [-0.6, 0.15]) box('plain', '#73a18b', -5.02, 0.46, z - 0.27 + 0.02, -4.28, 0.56, z + 0.46);
  sofa(-7.2, 2.1, -6.2, 2.95, 1, '#b5624a');
  sofa(-7.2, -2.95, -6.2, -2.1, -1, '#b5624a');
  table(-6.75, -0.5, -5.85, 0.5, 0.42);
  box('plain', '#2f4a5c', -6.45, 0.42, -0.2, -6.15, 0.46, 0.02);
  bookcase('x', -4.95, -3.2, -e + 0.05, 1);
  bookcase('z', -5.2, -2.4, -3 - P - 0.05, -1);
  picture('z', -w + 0.4, 2.15, 0, 1.3, 0.9, 1);

  // Dining room (front right)
  rug(6, 2.7, 3.9, 3.3);
  chandelier(6, 2.7);
  table(4.9, 2.1, 7.1, 3.3, 0.76);
  for (const x of [5.35, 6, 6.65]) { chair(x, 1.75, 0, -1); chair(x, 3.65, 0, 1); }
  chair(7.5, 2.7, 1, 0);
  for (const x of [5.35, 6, 6.65]) for (const z of [2.36, 3.04]) cyl('plain', '#f3eee0', x, 0.76, 0.775, z, 0.1, 0.12, 14);
  cyl('plain', '#b98d3e', 6, 0.76, 0.86, 2.7, 0.1, 0.17, 12);
  for (let i = 0; i < 5; i++) add('plain', new THREE.IcosahedronGeometry(0.06, 1).translate(6 + Math.cos(i * 1.26) * 0.08, 0.9, 2.7 + Math.sin(i * 1.26) * 0.08), i % 2 ? '#c8402f' : '#8fae3c');
  box('wood', DARK, 4.6, 0, -0.36, 7.4, 0.95, 0.1, { solid: 'low' });
  for (const x of [5.1, 6, 6.9]) box('wood', OAK, x - 0.38, 0.12, 0.1, x + 0.38, 0.85, 0.125, { upright: true });
  picture('x', 6, 2, -0.5 + P, 1.7, 1, 1);
  plant(8.4, 5.3);

  // Study (back right)
  rug(6.2, -3.3, 2.8, 2.8);
  table(5.5, -4.4, 7.3, -3.5, 0.78, DARK);
  chair(6.4, -4.75, 0, -1, '#3f5a36');
  bookcase('x', 3.4, 5.6, -0.5 - P - 0.05, -1);
  bookcase('x', 6.2, 8.4, -0.5 - P - 0.05, -1);
  cyl('plain', '#d8b04c', 7, 0.78, 1.1, -4.1, 0.05, 0.02);
  add('glow', new THREE.CylinderGeometry(0.1, 0.17, 0.2, 12, 1).translate(7, 1.2, -4.1), '#ffdf9e');
  box('plain', '#f3eee0', 6.15, 0.78, -4.05, 6.6, 0.785, -3.7);
  cyl('wood', DARK, 8.3, 0, 0.6, -5.2, 0.2, 0.05);
  add('plain', new THREE.IcosahedronGeometry(0.32, 2).translate(8.3, 0.92, -5.2), '#4c7f92');
  blocker(8, 0, -5.5, 8.6, 1.2, -4.9);

  // --- Stairs ---
  for (let i = 1; i <= STAIR.count; i++) {
    const z1 = STAIR.from - (i - 1) * STAIR.tread, z0 = z1 - STAIR.tread, y = i * STAIR.rise;
    box('wood', OAK, WELL.x0, 0, z0, STAIR.edge, y, z1, { solid: true });
    box('wood', DARK, WELL.x0 + 0.02, y - 0.035, z1, STAIR.edge + 0.03, y + 0.012, z1 + 0.035); // nosing
    box('plain', '#8a3230', WELL.x0 + 0.28, y, z0, STAIR.edge - 0.22, y + 0.018, z1 + 0.02); // runner
    box('wood', '#efe2c6', STAIR.edge - 0.06, y, z0 + 0.15, STAIR.edge - 0.02, y + 0.95, z0 + 0.19, { upright: true });
    blocker(STAIR.edge - 0.07, y, z0, STAIR.edge, y + 0.9, z1);
  }
  const climb = STAIR.count * STAIR.tread, slope = Math.atan2(STAIR.rise, STAIR.tread);
  add('wood', new THREE.BoxGeometry(0.09, 0.07, climb / Math.cos(slope)), DARK, { matrix: new THREE.Matrix4().makeRotationX(slope)
    .setPosition(STAIR.edge - 0.04, (STAIR.count * STAIR.rise) / 2 + 1.04, STAIR.from - climb / 2) });
  const newel = (x, z, y = 0) => {
    box('wood', DARK, x - 0.06, y, z - 0.06, x + 0.06, y + 1.1, z + 0.06, { upright: true });
    add('wood', new THREE.SphereGeometry(0.075, 10, 8).translate(x, y + 1.16, z), DARK);
  };
  newel(STAIR.edge - 0.04, STAIR.from + 0.1);
  blocker(STAIR.edge - 0.1, 0, STAIR.from, STAIR.edge + 0.02, 1.1, STAIR.from + 0.16);

  // --- Upstairs ---
  // A separate random stream, so adding rooms leaves every seed's landscape as it was.
  rng = makeRng('upstairs');
  const COOL = '#b7c6d0', ROSE = '#e6c3bd', SAGE = '#c2cdb0';
  inner('z', COOL, -D + I, D - I, -3, [2.8], U, U_TOP);
  inner('z', ROSE, -D + I, D - I, 3, [2.6, -3.4], U, U_TOP);
  inner('x', SAGE, 3 + P, W - I, -0.5, [], U, U_TOP);
  kit.lift = U;
  const skirting = (axis, a, b, c, s) => axis === 'x'
    ? box('wood', '#efe2c6', a, 0, Math.min(c, c + s * 0.03), b, 0.15, Math.max(c, c + s * 0.03))
    : box('wood', '#efe2c6', Math.min(c, c + s * 0.03), 0, a, Math.max(c, c + s * 0.03), 0.15, b);
  for (const [s, c] of [[1, -3 + P], [-1, -3 - P]]) { if (s < 0) skirting('z', -e, 1.93, c, s); skirting('z', 3.67, e, c, s); }
  for (const [s, c] of [[1, 3 + P], [-1, 3 - P]]) { skirting('z', -e, -4.27, c, s); skirting('z', -2.53, 1.73, c, s); skirting('z', 3.47, e, c, s); }
  for (const [a, b] of [[-w, -3 - P], [-3 + P, 3 - P], [3 + P, w]]) skirting('x', a + 0.03, b - 0.03, -e, 1);
  for (const [a, b] of [[-w, -3 - P], [3 + P, w]]) skirting('x', a + 0.03, b - 0.03, e, -1);
  skirting('x', 3 + P + 0.03, w - 0.03, -0.5 + P, 1); skirting('x', 3 + P + 0.03, w - 0.03, -0.5 - P, -1);
  skirting('z', -e, e, -w, 1); skirting('z', -e, -0.5 - P, w, -1); skirting('z', -0.5 + P, e, w, -1);

  // Banister round the stairwell
  const banister = (axis, a, b, c) => {
    const put = (color, a0, a1, y0, y1, t) => axis === 'x'
      ? box('wood', color, a0, y0, c - t, a1, y1, c + t) : box('wood', color, c - t, y0, a0, c + t, y1, a1);
    put(DARK, a, b, 0.95, 1.02, 0.045);
    const n = Math.round((b - a) / 0.2);
    for (let i = 1; i < n; i++) put('#efe2c6', a + ((b - a) * i) / n - 0.02, a + ((b - a) * i) / n + 0.02, 0, 0.95, 0.02);
    if (axis === 'x') blocker(a, 0, c - 0.05, b, 1, c + 0.05); else blocker(c - 0.05, 0, a, c + 0.05, 1, b);
  };
  banister('z', WELL.z0 + 0.05, WELL.z1 + 0.06, WELL.x1 + 0.06);
  banister('x', WELL.x0, WELL.x1, WELL.z1 + 0.06);
  newel(WELL.x1 + 0.06, WELL.z0 + 0.06);
  newel(WELL.x1 + 0.06, WELL.z1 + 0.06);

  for (const [x, z] of [[-6, 0], [0.8, 1.6], [6, 2.7], [6, -3.2]]) {
    cyl('plain', '#3a2f26', x, 2.45, U_TOP - U, z, 0.015);
    add('glow', new THREE.SphereGeometry(0.15, 14, 10).translate(x, 2.32, z), '#ffdf9e');
    cyl('plain', '#b98d3e', x, 2.43, 2.49, z, 0.11, 0.04);
  }
  // Bed lying along x. head = -1 puts the pillows at the low-x end, 1 at the high-x end.
  const bed = (x0, x1, z0, z1, head, quilt, fold, pillows) => {
    const hx = head < 0 ? x0 : x1, fx = head < 0 ? x1 : x0;
    box('wood', DARK, Math.min(hx, hx - head * 0.08), 0, z0 - 0.04, Math.max(hx, hx - head * 0.08), 1.2, z1 + 0.04);
    box('wood', DARK, Math.min(fx, fx + head * 0.07), 0, z0 - 0.04, Math.max(fx, fx + head * 0.07), 0.68, z1 + 0.04);
    box('wood', OAK, x0 + 0.08, 0.14, z0, x1 - 0.08, 0.36, z1);
    box('plain', '#f3ecdc', x0 + 0.08, 0.36, z0 + 0.03, x1 - 0.08, 0.56, z1 - 0.03);
    const a = hx - head * 0.75, b = fx + head * 0.09, c = hx - head * 1;
    box('plain', quilt, Math.min(a, b), 0.3, z0 - 0.02, Math.max(a, b), 0.61, z1 + 0.02);
    box('plain', fold, Math.min(a + head * 0.02, c), 0.4, z0 - 0.035, Math.max(a + head * 0.02, c), 0.635, z1 + 0.035);
    const wide = (z1 - z0) / pillows;
    for (let i = 0; i < pillows; i++) {
      const p = new THREE.SphereGeometry(1, 14, 10).scale(0.2, 0.09, wide * 0.4).translate(hx - head * 0.36, 0.63, z0 + wide * (i + 0.5));
      add('plain', p, '#fffaf0');
    }
    blocker(x0, 0, z0, x1, 0.62, z1);
    blocker(Math.min(hx, hx - head * 0.08), 0, z0, Math.max(hx, hx - head * 0.08), 1.2, z1);
  };
  const bedside = (x0, z0, x1, z1) => {
    box('wood', OAK, x0, 0, z0, x1, 0.55, z1, { solid: 'low' });
    const x = (x0 + x1) / 2, z = (z0 + z1) / 2;
    cyl('plain', '#d8b04c', x, 0.55, 0.78, z, 0.06, 0.02);
    add('glow', new THREE.CylinderGeometry(0.08, 0.14, 0.18, 12, 1).translate(x, 0.87, z), '#ffdf9e');
  };

  // Landing
  rug(0.9, 1.4, 2, 5);
  plant(2.5, -5.4);
  picture('z', 3 - P, 1.6, -0.4, 1.4, 1, -1);

  // Main bedroom (left)
  rug(-6.3, 0, 4, 3.6);
  bed(-w, -w + 2.15, -0.9, 0.9, -1, '#3f6377', '#e9dcc0', 2);
  bedside(-w, -1.6, -w + 0.5, -1.1);
  bedside(-w, 1.1, -w + 0.5, 1.6);
  picture('z', -w, 1.85, 0, 1.4, 0.8, 1);
  box('wood', OAK, -3.75, 0, -4.6, -3 - P, 2.2, -2.9, { solid: true, upright: true }); // wardrobe
  box('wood', DARK, -3.8, 2.2, -4.68, -3 - P, 2.3, -2.82);
  for (const z of [-4.54, -3.72]) box('wood', DARK, -3.775, 0.12, z, -3.75, 2.08, z + 0.76, { upright: true });
  for (const z of [-3.83, -3.67]) cyl('plain', '#d8b04c', -3.8, 1.05, 1.15, z, 0.025);
  box('wood', OAK, -3.6, 0, -1.2, -3 - P, 0.85, 0.5, { solid: 'low' }); // dresser and mirror
  for (const y of [0.1, 0.35, 0.6]) box('wood', DARK, -3.62, y, -1.12, -3.6, y + 0.2, 0.42);
  box('wood', '#c19a4b', -3.13, 1.05, -0.9, -3 - P, 2.05, 0.2);
  box('plain', '#c4d6dc', -3.14, 1.12, -0.83, -3.13, 1.98, 0.13);
  sofa(-8.3, 4.4, -7.3, 5.25, 1, '#b5624a');
  plant(-4, 5.3);

  // The hero's bedroom (front right)
  rug(6, 2.6, 3, 2.6);
  bed(w - 2, w, -0.3, 0.75, 1, '#b4546a', '#f6e3d0', 1);
  bedside(w - 0.5, 0.95, w, 1.4);
  bookcase('x', 3.5, 5.3, -0.5 + P + 0.04, 1, 1.9);
  table(5, 5.25, 6.6, e - 0.05, 0.76);
  chair(5.8, 4.95, 0, -1, '#5d8a76');
  box('plain', '#f3eee0', 5.5, 0.76, 5.4, 5.9, 0.768, 5.7);
  cyl('plain', '#3d6c86', 6.35, 0.76, 0.88, 5.6, 0.045, 0.05);
  box('wood', OAK, 7.9, 0, 4.9, w - 0.05, 0.5, 5.6, { solid: 'low' }); // toy chest with a teddy on top
  box('wood', DARK, 7.87, 0.5, 4.87, w - 0.03, 0.56, 5.63);
  const fur = '#a9763f';
  for (const [x, y, z, r] of [[8.35, 0.7, 5.25, 0.15], [8.35, 0.93, 5.23, 0.11], [8.27, 1.03, 5.23, 0.04], [8.43, 1.03, 5.23, 0.04],
    [8.2, 0.72, 5.18, 0.055], [8.5, 0.72, 5.18, 0.055], [8.27, 0.61, 5.1, 0.06], [8.43, 0.61, 5.1, 0.06]])
    add('plain', new THREE.SphereGeometry(r, 12, 9).translate(x, y, z), fur);
  add('plain', new THREE.SphereGeometry(0.045, 10, 8).translate(8.35, 0.91, 5.14), '#d9b483');
  for (const x of [8.31, 8.39]) add('plain', new THREE.SphereGeometry(0.013, 8, 6).translate(x, 0.96, 5.13), '#1a1410');
  picture('z', 3 + P, 1.6, 0.6, 1, 0.75, 1);

  // Bathroom (back right)
  const tub = new THREE.CylinderGeometry(1, 0.82, 0.5, 24, 1, true).scale(0.85, 1, 0.42).translate(7.5, 0.4, -5.1);
  add('plain', tub, '#f7f4ec');
  add('plain', new THREE.TorusGeometry(1, 0.05, 8, 28).rotateX(Math.PI / 2).scale(0.85, 0.8, 0.42).translate(7.5, 0.66, -5.1), '#f7f4ec');
  add('plain', new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2).scale(0.83, 1, 0.4).translate(7.5, 0.56, -5.1), '#9fc9d3');
  for (const x of [6.95, 8.05]) for (const z of [-5.32, -4.88]) cyl('plain', '#d8b04c', x, 0, 0.18, z, 0.04);
  cyl('plain', '#d8b04c', 8.5, 0, 1, -5.1, 0.025);
  box('plain', '#d8b04c', 8.25, 0.97, -5.12, 8.52, 1.01, -5.08);
  blocker(6.62, 0, -5.55, 8.4, 0.7, -4.65);
  rug(7.4, -3.7, 1.6, 1.1);
  box('wood', OAK, 5.3, 0, -1.15, 6.5, 0.8, -0.5 - P, { solid: 'low' }); // washstand
  box('plain', '#f7f4ec', 5.26, 0.8, -1.19, 6.54, 0.85, -0.5 - P);
  cyl('plain', '#f7f4ec', 5.9, 0.85, 0.98, -0.88, 0.16, 0.24, 18);
  add('plain', new THREE.CircleGeometry(0.21, 18).rotateX(-Math.PI / 2).translate(5.9, 0.985, -0.88), '#9fc9d3');
  box('wood', '#c19a4b', 5.45, 1.2, -0.62, 6.35, 2.1, -0.5 - P);
  box('plain', '#c4d6dc', 5.52, 1.27, -0.63, 6.28, 2.03, -0.62);
  box('wood', DARK, 8, 1.3, -0.66, 8.7, 1.34, -0.62);
  box('plain', '#5d8a76', 8.1, 0.75, -0.69, 8.6, 1.36, -0.6);
  plant(3.6, -5.4);
  kit.lift = 0;

  kit.merge(group);

  // --- Fire, smoke and room lights ---
  const flames = [];
  for (let i = 0; i < 5; i++) {
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.5, 6).translate(0, 0.25, 0),
      new THREE.MeshBasicMaterial({ color: ['#ff9a2e', '#ffc74f', '#ff7a1e'][i % 3] }));
    f.position.set(-w + 0.26 + (i % 2) * 0.08, 0.2, (i - 2) * 0.13);
    flames.push(f);
    group.add(f);
  }
  const lamp = (x, y, z, power, range) => {
    const l = new THREE.PointLight('#ffb066', power, range, 1.6);
    l.position.set(x, y, z);
    group.add(l);
    return l;
  };
  const fire = lamp(-w + 1.1, 0.9, 0, 11, 9);
  const hall = lamp(0, 2.3, 0.5, 9, 8);
  lamp(6, 2.3, -0.5, 13, 8);

  const porch = lamp(0, 2.3, 7.9, 0, 15); // dark by day

  const puffs = [];
  const puffGeo = new THREE.IcosahedronGeometry(0.4, 1);
  for (let i = 0; i < 9; i++) {
    const p = new THREE.Mesh(puffGeo, new THREE.MeshLambertMaterial({ color: '#e6e1da', transparent: true, depthWrite: false }));
    p.renderOrder = 13;
    puffs.push(p);
    group.add(p);
  }

  return {
    group,
    materials: mats,
    setCabinLamps: (points) => points.forEach((p, i) => uCabin.value[i].copy(p)),
    // `away` is a light the hero needs somewhere else: the beach house deck or the great tree. The hall
    // light is out of sight by then, so it moves across instead of every surface paying for another.
    door: {
      get open() { return door.open; },
      at: door.at,
      set: setDoor,
    },
    update(t, lamps, away) {
      // The door swings towards where it should be, a little faster as it closes.
      const dt = Math.min(0.1, t - (door.t ?? t));
      door.t = t;
      const goal = door.open ? 0 : 1;
      door.swing += Math.sign(goal - door.swing) * Math.min(Math.abs(goal - door.swing), dt * 2.2);
      const k = door.swing < 0.5 ? 2 * door.swing * door.swing : 1 - (-2 * door.swing + 2) ** 2 / 2;
      for (const { s, pivot } of leaves) pivot.rotation.y = s * k * Math.PI / 2;
      if (away) hall.position.copy(away.position).sub(group.position);
      else hall.position.set(0, 2.3, 0.5);
      hall.color.set(away?.color ?? '#ffb066');
      hall.intensity = away ? away.intensity : 9;
      hall.distance = away ? away.distance : 8;
      porch.intensity = lamps * 22;
      uLamp.value = 0.55 + lamps * 0.45;
      mats.glow.color.setScalar(0.75 + lamps * 0.75); // windows and candles look brighter after dark
      flames.forEach((f, i) => {
        f.scale.y = 0.75 + 0.35 * Math.sin(t * (9 + i * 1.7) + i) * Math.sin(t * 5.3 + i * 2) + (i === 2 ? 0.4 : 0);
        f.rotation.x = Math.sin(t * 6 + i * 1.3) * 0.12;
      });
      fire.intensity = 11 + Math.sin(t * 11) * 1.1 + Math.sin(t * 17.3) * 0.9;
      puffs.forEach((p, i) => {
        const k = (t * 0.07 + i / puffs.length) % 1;
        p.position.set(-W - 0.5 + k * k * 4.5 + Math.sin(t * 0.5 + i) * 0.2 * k, 12.2 + k * 6, k * 1.4);
        p.scale.setScalar(0.5 + k * 2.2);
        p.material.opacity = 0.42 * Math.min(1, k * 8) * (1 - k);
      });
    },
  };
}
