import * as THREE from 'three';
import { makeRng } from './noise.js';
import { createKit } from './kit.js';
import { WINTER, SNOW } from './season.js';

// The beach house: an original design, built from its floor plan and 3D model. The name on its plate
// and signpost comes from VITE_HOUSE_NAME in .env (see .env.example).
const NAME = import.meta.env.VITE_HOUSE_NAME || 'The Beach House';
// Plan directions: +x is the deck and the sea, -z is the bedroom end, +z is the sofa end.
// It is drawn about a third larger than life so there is room to walk around inside.

const GROUND = -0.22; // lawn level, measured from the floor
const SLOPE = 0.156;
const roofAt = (z) => 2.7 + (z + 3.1) * SLOPE; // one single slope, rising towards the sofa end
const T = 0.12, L = 0.18; // siding thickness, and siding plus lining
const ROOF = [[-4, -3.5, 4.6, 0.45], [-4, 0.45, 1.35, 4.35], [-6.35, 1.7, -4, 4.35]]; // x0, z0, x1, z1
const ROOMS = [[-3.6, -3.1, 4.05, 0.1], [-3.6, 0.1, 0.15, 3.95], [-6, 2, -3.6, 3.95]];
export const FOOTPRINT = [...ROOMS, [0.15, -0.55, 5.7, 4]];

export function createBeachHouse(place, terrain, mats, colliders) {
  const floor = place.y - GROUND;
  const group = new THREE.Group();
  group.position.set(place.x, floor, place.z);
  group.rotation.y = (place.turn * Math.PI) / 2;
  const rectToWorld = ([x0, z0, x1, z1]) => {
    const [ax, az] = place.toWorld(x0, z0), [bx, bz] = place.toWorld(x1, z1);
    return [Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz)];
  };
  const kit = createKit(mats, colliders, (x0, y0, z0, x1, y1, z1) => {
    const [ax, az, bx, bz] = rectToWorld([x0, z0, x1, z1]);
    return [ax, y0 + floor, az, bx, y1 + floor, bz];
  });
  const { add, box, blocker, cyl, wall } = kit;
  const solid = { solid: true }, low = { solid: 'low' };

  const SIDING = '#85786a', WHITE = '#efece4', FRAME = '#f5f4f0', TEAL = '#356170', BLUE = '#2438c9', FOLD = '#5a70e6', YELLOW = '#ecd94a';
  const BLACK = '#1d1d20', TIMBER = '#c48a45', CARPET = '#b9ae9a', TILE = '#cfd6e2', STEEL = '#c9cdd2', RED = '#b8402c', IRON = '#4b483f';

  // --- Walls: dark boards outside, white inside, tops cut to the roof's slope ---
  const SQUARE = 2.5; // walls are plain boxes up to here, with a sloping piece above
  const gusset = (mat, color, x0, x1, z0, z1) => {
    const s = new THREE.Shape([[z0, SQUARE], [z1, SQUARE], [z1, roofAt(z1) + 0.02], [z0, roofAt(z0) + 0.02]].map((p) => new THREE.Vector2(...p)));
    add(mat, new THREE.ExtrudeGeometry(s, { depth: x1 - x0, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(x1, 0, 0), color);
    blocker(x0, SQUARE, z0, x1, roofAt(z1), z1, true);
  };
  const wallX = (x0, x1, z, into, holes = []) => {
    const a = [z, z + into * T].sort((p, q) => p - q), b = [z + into * T, z + into * L].sort((p, q) => p - q);
    wall('x', 'siding', SIDING, x0, x1, ...a, GROUND + 0.1, roofAt(z) + 0.02, holes, solid);
    wall('x', 'plain', WHITE, x0 + 0.01, x1 - 0.01, ...b, 0, roofAt(z) + 0.02, holes, solid);
  };
  const wallZ = (z0, z1, x, into, holes = []) => {
    const a = [x, x + into * T].sort((p, q) => p - q), b = [x + into * T, x + into * L].sort((p, q) => p - q);
    wall('z', 'siding', SIDING, z0, z1, ...a, GROUND + 0.1, SQUARE, holes, solid);
    gusset('siding', SIDING, ...a, z0, z1);
    wall('z', 'plain', WHITE, z0, z1, ...b, 0, SQUARE, holes, solid);
    gusset('plain', WHITE, ...b, z0, z1);
  };
  const north = [-0.8, 0.9, 1.4, 2.2], west = [-1.7, -0.2, 1.4, 2.2], toilet = [2.5, 3.4, 1.4, 2.05], shower = [2.4, 3.3, 1.3, 2.1];
  const door = [1, 2.3, 0, 2.15];
  wallX(-3.6, 4.05, -3.1, 1, [north]);
  wallZ(-2.98, -0.02, 4.05, -1);
  wallX(-0.03, 4.05, 0.1, -1, [shower]);
  wallZ(0.1, 3.83, 0.15, -1, [door]);
  wallX(-6, 0.15, 3.95, -1);
  wallZ(2.12, 3.83, -6, 1, [toilet]);
  wallX(-6, -3.42, 2, 1);
  wallZ(-2.98, 2, -3.6, 1, [west]);
  // Inner walls, with openings where the plan has sliding doors
  wall('z', 'plain', WHITE, 2.18, 3.77, -3.6, -3.42, 0, SQUARE, [[2.35, 3.6, 0, 2.1]], solid);
  gusset('plain', WHITE, -3.6, -3.42, 2.18, 3.77);
  wall('z', 'plain', '#8d7f69', -2.92, -0.08, 1.44, 1.56, 0, SQUARE, [[-1.35, -0.2, 0, 2.1]], solid);
  gusset('plain', '#8d7f69', 1.44, 1.56, -2.92, -0.08);

  // White end caps where an outside wall's boards would otherwise show indoors
  box('plain', WHITE, -0.045, 0, -0.086, -0.012, roofAt(-0.08), 0.1);
  box('plain', WHITE, -3.438, 0, 2, -3.405, roofAt(2), 2.186);

  // Pale base, floors and deck
  for (const [x0, z0, x1, z1] of ROOMS) box('trim', '#e9e7e1', x0 + 0.03, GROUND - 1, z0 + 0.03, x1 - 0.03, -0.015, z1 - 0.03, solid);
  box('cloth', CARPET, -3.5, -0.015, -3, 1.5, 0, 0.02, solid);
  box('cloth', CARPET, -3.5, -0.015, 0.02, 0.1, 0, 3.85, solid);
  box('plain', '#d9d6ce', 0.02, -0.03, 1.02, 0.18, 0.008, 2.28, solid); // threshold
  for (const [x0, z0, x1, z1] of [[1.5, -3, 3.95, 0], [-5.9, 2.1, -3.5, 3.85]]) {
    box('shiny', TILE, x0, -0.015, z0, x1, 0.004, z1);
    for (let x = x0 + 0.4; x < x1 - 0.1; x += 0.4) box('plain', '#aab2c0', x - 0.004, 0, z0, x + 0.004, 0.008, z1);
    for (let z = z0 + 0.4; z < z1 - 0.1; z += 0.4) box('plain', '#aab2c0', x0, 0, z - 0.004, x1, 0.007, z + 0.004);
  }
  box('deck', '#b98f7c', 0.17, GROUND - 1, 0.12, 5.7, -0.02, 4, solid);
  box('deck', '#b98f7c', 4.07, GROUND - 1, -0.55, 5.7, -0.02, 0.12, solid);

  // --- Roof: light metal with raised seams, white underneath ---
  const sloped = (mat, color, [x0, z0, x1, z1], y0, y1) => {
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).toNonIndexed().translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + roofAt(p.getZ(i)));
    g.computeVertexNormals();
    add(mat, g, color);
  };
  for (const r of ROOF) {
    const [x0, z0, x1, z1] = r;
    sloped('plain', '#f6f4ee', r, 0, 0.05);
    sloped('metal', STEEL, r, 0.05, 0.13);
    if (WINTER) sloped('snow', SNOW, r, 0.13, 0.33);
    else for (let x = Math.ceil(x0 / 0.45) * 0.45; x < x1; x += 0.45) if (x > x0 + 0.03) sloped('metal', STEEL, [x - 0.015, z0, x + 0.015, z1], 0.13, 0.165);
    for (let z = z0; z < z1 - 0.01; z += 0.65) { // stepped blocks stand in for the slope when testing collisions
      const end = Math.min(z1, z + 0.65);
      blocker(x0, roofAt(z), z, x1, roofAt(end) + 0.13, end, true);
    }
  }

  // --- Windows and doorways ---
  const frame = (axis, face, into, [a, b, lo, hi], { glass = true, deep = L, proud = 0.04 } = {}) => {
    const put = (mat, color, a0, a1, y0, y1, d0, d1) => {
      const [p, q] = [face + into * d0, face + into * d1].sort((m, n) => m - n);
      if (axis === 'x') box(mat, color, a0, y0, p, a1, y1, q);
      else box(mat, color, p, y0, a0, q, y1, a1);
    };
    const f = 0.07, lap = 0.02, d0 = -proud, d1 = deep + 0.03, foot = glass ? lo - f : 0;
    put('plain', FRAME, a - f, a + lap, foot, hi - lap, d0, d1);
    put('plain', FRAME, b - lap, b + f, foot, hi - lap, d0, d1);
    put('plain', FRAME, a - f, b + f, hi - lap, hi + f, d0, d1);
    if (!glass) return;
    put('plain', FRAME, a + lap, b - lap, lo - f, lo + lap, d0 - 0.02, d1);
    put('plain', FRAME, (a + b) / 2 - 0.02, (a + b) / 2 + 0.02, lo + lap, hi - lap, 0.05, 0.1);
    put('glass', '#bfe0ea', a, b, lo, hi, 0.065, 0.085);
    const [p, q] = [face, face + into * L].sort((m, n) => m - n);
    if (axis === 'x') blocker(a, lo, p, b, hi, q, true); else blocker(p, lo, a, q, hi, b, true);
  };
  frame('x', -3.1, 1, north);
  frame('z', -3.6, 1, west);
  frame('z', -6, 1, toilet);
  frame('x', 0.1, -1, shower);
  frame('z', 0.15, -1, door, { glass: false });
  frame('z', -3.6, 1, [2.35, 3.6, 0, 2.1], { glass: false, proud: 0.03 });
  frame('z', 1.44, 1, [-1.35, -0.2, 0, 2.1], { glass: false, deep: 0.12, proud: 0.03 });

  // --- Raised beds, with a desk under one and storage under the other ---
  const BED = 1.3; // underside of the mattress
  const ladder = (axis, a, c) => { // black, as in the model
    const put = (a0, a1, y0, y1, d) => axis === 'x' ? box('plain', BLACK, a0, y0, c, a1, y1, c + d) : box('plain', BLACK, c, y0, a0, c + d, y1, a1);
    put(a - 0.2, a - 0.16, 0, 1.75, 0.05);
    put(a + 0.16, a + 0.2, 0, 1.75, 0.05);
    for (const y of [0.3, 0.6, 0.9, 1.2]) put(a - 0.16, a + 0.16, y, y + 0.04, 0.09);
  };
  // Bed beside the west window, pillow at the north end
  box('plain', WHITE, -3.4, BED - 0.12, -2.9, -2.25, BED, -0.15);
  box('cloth', YELLOW, -3.38, BED, -2.88, -2.28, BED + 0.19, -2.2);
  box('cloth', BLUE, -3.39, BED - 0.02, -2.2, -2.27, BED + 0.22, -0.17);
  add('cloth', new THREE.SphereGeometry(1, 16, 10).scale(0.38, 0.1, 0.21).translate(-2.83, BED + 0.24, -2.58), BLUE);
  const turned = (points, y) => { // the turned-back corner of a quilt
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z))), { depth: 0.025, bevelEnabled: false });
    add('cloth', g.rotateX(-Math.PI / 2).translate(0, y, 0), FOLD);
  };
  turned([[-3.38, -2.2], [-2.28, -2.2], [-3.38, -1.6]], BED + 0.215);
  box('plain', WHITE, -2.25, BED - 0.12, -2.9, -2.2, BED + 0.42, -1.2); // guard panel
  box('plain', WHITE, -3.4, 0, -0.2, -2.25, BED - 0.12, -0.15);
  box('plain', TEAL, -3.4, 0, -2.9, -2.27, BED - 0.12, -1.55);
  for (const z of [-2.86, -2.2]) box('plain', '#2c5260', -2.27, 0.06, z, -2.25, 1.1, z + 0.62);
  for (const z of [-2.28, -2.12]) cyl('shiny', STEEL, -2.235, 0.55, 0.65, z, 0.015);
  box('plain', TEAL, -3.4, 0.55, -1.55, -2.3, 0.59, -0.2); // open shelf with boxes
  for (const [z, c] of [[-1.4, YELLOW], [-0.95, '#d9e0e4'], [-0.5, RED]]) box('cloth', c, -3.1, 0.59, z - 0.17, -2.5, 0.88, z + 0.17);
  blocker(-3.42, 0, -2.92, -2.2, 1.72, -0.15);
  ladder('z', -0.75, -2.2);

  // Teal shelves between the beds
  box('plain', TEAL, -2.1, 0, -2.9, -1.74, 2, -2.86);
  for (const x of [-2.1, -1.77]) box('plain', TEAL, x, 0, -2.86, x + 0.03, 2, -1.6);
  const pick = makeRng('beach books');
  for (const y of [0.04, 0.44, 0.84, 1.24, 1.64, 1.97]) {
    box('plain', TEAL, -2.07, y, -2.86, -1.77, y + 0.03, -1.6);
    if (y > 1.7) continue;
    for (let z = -2.8; z < -1.85; ) {
      const t = 0.03 + pick() * 0.04;
      if (pick() > 0.25) box('plain', ['#d95f4a', '#e8c35a', '#5a8fb0', '#f0e8d8', '#6da27a'][Math.floor(pick() * 5)], -2.02, y + 0.03, z, -1.82, y + 0.2 + pick() * 0.1, z + t - 0.004);
      z += t;
    }
  }
  blocker(-2.1, 0, -2.9, -1.74, 2, -1.6);

  // Bed under the north window, pillow at the west end, desk below
  box('plain', TEAL, -1.66, BED - 0.12, -2.9, 1.42, BED, -1.55);
  box('plain', TEAL, -1.7, 0, -2.9, -1.66, BED + 0.5, -1.55);
  box('plain', TEAL, 1.36, 0, -2.9, 1.42, BED - 0.12, -1.55);
  box('plain', TEAL, -1.66, BED, -1.59, 0.3, BED + 0.42, -1.55);
  box('cloth', YELLOW, -1.64, BED, -2.88, -0.95, BED + 0.19, -1.61);
  box('cloth', BLUE, -0.95, BED - 0.02, -2.89, 1.4, BED + 0.22, -1.6);
  add('cloth', new THREE.SphereGeometry(1, 16, 10).scale(0.21, 0.1, 0.42).translate(-1.33, BED + 0.24, -2.25), BLUE);
  turned([[-0.95, -2.88], [-0.35, -2.88], [-0.95, -1.61]], BED + 0.215);
  box('wood', '#d9c7a4', -1.66, 0.72, -2.9, 1.36, 0.76, -1.75);
  box('plain', BLACK, -0.55, 0.76, -2.45, -0.1, 0.775, -2.12); // laptop
  add('plain', new THREE.BoxGeometry(0.45, 0.3, 0.015), BLACK, { matrix: new THREE.Matrix4().makeRotationX(-0.25).setPosition(-0.325, 0.92, -2.5) });
  add('glow', new THREE.BoxGeometry(0.41, 0.26, 0.004), '#9fc4dc', { matrix: new THREE.Matrix4().makeRotationX(-0.25).setPosition(-0.325, 0.922, -2.489) });
  cyl('shiny', YELLOW, 0.55, 0.76, 0.87, -2.4, 0.045);
  box('plain', '#f0e8d8', 0.75, 0.76, -2.5, 1.1, 0.8, -2.2);
  box('plain', '#5a8fb0', 0.77, 0.8, -2.48, 1.08, 0.83, -2.23);
  blocker(-1.72, 0, -2.92, 1.44, 1.72, -1.55);
  ladder('x', 1.1, -1.55);
  // Dark blue desk chair
  box('cloth', '#2d3f5c', -0.42, 0.44, -1.72, 0.02, 0.5, -1.32);
  box('cloth', '#2d3f5c', -0.42, 0.62, -1.33, 0.02, 0.98, -1.28);
  box('plain', BLACK, -0.22, 0.5, -1.31, -0.18, 0.65, -1.28);
  cyl('plain', BLACK, -0.2, 0.06, 0.44, -1.52, 0.03);
  for (let i = 0; i < 5; i++) add('plain', new THREE.BoxGeometry(0.26, 0.03, 0.04).translate(0.13, 0.045, 0).rotateY(i * 1.257).translate(-0.2, 0, -1.52), BLACK);
  blocker(-0.42, 0, -1.6, 0.02, 0.98, -1.26);

  // --- Living room ---
  for (const [x, turn] of [[-2.72, 0.35], [-0.72, -0.35]]) {
    const matrix = new THREE.Matrix4().makeRotationY(turn).setPosition(x, 0, 0.58);
    const part = (color, w, h, d, px, py, pz, lean = 0) =>
      add(color === BLACK ? 'plain' : 'cloth', new THREE.BoxGeometry(w, h, d).rotateX(lean).translate(px, py, pz), color, { matrix });
    part(RED, 0.6, 0.09, 0.56, 0, 0.45, 0.02);
    part(RED, 0.56, 0.52, 0.07, 0, 0.74, -0.29, -0.16);
    for (const s of [-1, 1]) {
      part(RED, 0.06, 0.24, 0.48, s * 0.31, 0.58, -0.02);
      for (const z of [-0.22, 0.24]) part(BLACK, 0.035, 0.42, 0.035, s * 0.25, 0.21, z);
    }
    blocker(x - 0.36, 0, 0.22, x + 0.36, 0.95, 0.9);
  }
  box('cloth', '#8f9294', -2.32, 0.1, 2.85, -0.08, 0.44, 3.75, low);
  box('cloth', '#a6a9ab', -2.1, 0.44, 2.8, -0.3, 0.54, 3.5);
  box('cloth', '#6a6d70', -2.32, 0.44, 3.5, -0.08, 0.92, 3.75, low);
  for (const x of [-2.32, -0.28]) box('cloth', '#6a6d70', x, 0.44, 2.85, x + 0.2, 0.66, 3.5);
  for (const [x, c] of [[-1.85, YELLOW], [-0.6, BLUE]]) box('cloth', c, x - 0.19, 0.54, 3.33, x + 0.19, 0.88, 3.47);
  box('plain', '#f4f3ee', -3.42, 0.25, 0.95, -3.35, 0.85, 1.75); // slim white heater
  for (let z = 1; z < 1.75; z += 0.09) box('plain', '#dcdbd5', -3.35, 0.3, z, -3.34, 0.8, z + 0.04);

  // --- Shower room ---
  const tray = new THREE.Shape([[2.35, 2.92], [3.87, 2.92], [3.87, 1.5], [3.1, 1.5], [2.35, 2.2]].map((p) => new THREE.Vector2(...p)));
  add('shiny', new THREE.ExtrudeGeometry(tray, { depth: 0.12, bevelEnabled: false }).rotateX(-Math.PI / 2), '#f7f4ec');
  box('glass', '#cfe6ea', 2.35, 0.12, -2.92, 2.37, 2, -2.2);
  box('glass', '#cfe6ea', 3.1, 0.12, -1.52, 3.87, 2, -1.5);
  add('glass', new THREE.BoxGeometry(Math.hypot(0.75, 0.7), 1.88, 0.02).rotateY(-Math.atan2(0.7, 0.75)).translate(2.73, 1.06, -1.85), '#cfe6ea');
  for (const [x, z] of [[2.36, -2.2], [3.1, -1.51]]) cyl('shiny', STEEL, x, 0.12, 2.02, z, 0.02);
  cyl('shiny', STEEL, 3.78, 0.9, 2.15, -2.83, 0.015);
  cyl('shiny', STEEL, 3.62, 2.12, 2.15, -2.68, 0.12, 0.1, 16);
  blocker(2.35, 0, -2.92, 3.87, 2, -2.2);
  blocker(2.75, 0, -2.2, 3.87, 2, -1.5);
  box('plain', WHITE, 2.6, 0.004, -1.34, 3.87, 2, -1.22, solid);
  box('shiny', '#f7f4ec', 3.5, 0.4, -1.15, 3.87, 0.46, -0.12, low); // bench with towels
  box('plain', '#b9c0c8', 3.52, 0.004, -1.13, 3.86, 0.4, -0.14);
  for (const [y, c] of [[0.46, BLUE], [0.54, '#f3ecdc'], [0.62, YELLOW]]) box('cloth', c, 3.56, y, -0.85, 3.83, y + 0.075, -0.4);

  // --- Toilet ---
  box('shiny', '#f7f4ec', -5.82, 0.4, 2.72, -5.62, 0.85, 3.18);
  add('shiny', new THREE.CylinderGeometry(0.21, 0.14, 0.4, 20).scale(1.35, 1, 1).translate(-5.36, 0.2, 2.95), '#f7f4ec');
  add('shiny', new THREE.CylinderGeometry(0.23, 0.23, 0.045, 20).scale(1.35, 1, 1).translate(-5.36, 0.425, 2.95), '#ffffff');
  blocker(-5.82, 0, 2.7, -5.05, 0.8, 3.2);
  add('shiny', new THREE.CylinderGeometry(0.27, 0.16, 0.17, 20).translate(-4.2, 0.82, 2.42), '#f7f4ec');
  add('shiny', new THREE.CircleGeometry(0.22, 20).rotateX(-Math.PI / 2).translate(-4.2, 0.908, 2.42), '#9fc9d3');
  cyl('shiny', STEEL, -4.2, 0.9, 1.05, 2.24, 0.015);
  blocker(-4.45, 0.3, 2.18, -3.95, 0.92, 2.62);
  box('shiny', '#c4d6dc', -4.5, 1.25, 2.18, -3.9, 1.95, 2.2);
  box('plain', '#f4f3ee', -5.5, 1.2, 2.18, -4.85, 1.7, 2.32); // cabinet

  // --- Outside ---
  // Timber shelves beside the door
  for (const [y, x] of [[0.12, 0.95], [0.46, 0.9], [0.86, 0.85]]) box('deck', TIMBER, 0.15, y - 0.06, 2.6, x, y, 3.9, low);
  for (const z of [2.7, 3.74]) box('plain', IRON, 0.15, -0.02, z, 0.19, 0.9, z + 0.06);
  cyl('plain', '#b0623c', 0.5, 0.86, 1.05, 2.95, 0.07, 0.1);
  add('plain', new THREE.IcosahedronGeometry(0.14, 1).translate(0.5, 1.16, 2.95), '#5f8f4a');

  // Slatted awning on the sofa-end wall, with a slim table below it
  for (const x of [-5, -2.56]) {
    box('plain', IRON, x, 2.2, 3.95, x + 0.06, 2.28, 6.6);
    box('plain', IRON, x, 1.85, 3.95, x + 0.06, 2.2, 4);
    add('plain', new THREE.BoxGeometry(0.04, 0.04, 1.1).rotateX(-0.34).translate(x + 0.03, 2.03, 4.48), IRON);
  }
  for (const z of [5, 6.54]) box('plain', IRON, -4.94, 2.2, z, -2.56, 2.28, z + 0.06);
  for (let z = 4.1; z < 6.5; z += 0.14) box('trim', '#cdbf98', -4.94, 2.285, z, -2.56, 2.31, z + 0.06);
  for (let z = 3.98; z < 4.7; z += 0.1) box('trim', '#f1efe8', -4.6, 0.68, z, -2.96, 0.71, z + 0.08);
  for (const x of [-4.5, -3.12]) box('plain', IRON, x, GROUND, 4.6, x + 0.05, 0.68, 4.65);
  blocker(-4.6, 0.2, 3.95, -2.96, 0.71, 4.7);

  // Outdoor sink by the bedroom-end wall
  for (const x of [1.75, 2.45]) for (const z of [-3.85, -3.2]) box('plain', '#a9aaa8', x, GROUND, z, x + 0.05, 0.5, z + 0.05);
  box('shiny', '#efeadd', 1.7, 0.5, -3.9, 2.55, 0.56, -3.12);
  box('shiny', '#efeadd', 1.7, 0.56, -3.9, 1.76, 0.72, -3.12); box('shiny', '#efeadd', 2.49, 0.56, -3.9, 2.55, 0.72, -3.12);
  box('shiny', '#efeadd', 1.76, 0.56, -3.9, 2.49, 0.72, -3.84); box('shiny', '#efeadd', 1.76, 0.56, -3.18, 2.49, 0.72, -3.12);
  cyl('shiny', STEEL, 2.12, 0.72, 1, -3.15, 0.018);
  box('shiny', STEEL, 2.1, 0.97, -3.36, 2.14, 1, -3.14);
  blocker(1.7, GROUND, -3.9, 2.55, 0.72, -3.1);

  // Stepping stones: position from the plan, then size
  const chip = makeRng('stepping stones');
  for (const [x, z, sx, sz] of [[2.35, -4.5, 0.6, 0.33], [3.62, -4.2, 0.36, 0.33], [4.45, -4.05, 0.4, 0.3], [5.4, -3.7, 0.45, 0.3], [5.32, -2.95, 0.47, 0.28],
    [5.34, -2.15, 0.47, 0.36], [5.4, -1.28, 0.46, 0.27], [-1.05, 5.7, 0.74, 0.6], [0.5, 5.55, 0.57, 0.5], [1.5, 5.1, 0.48, 0.37], [2.4, 4.55, 0.48, 0.28]]) {
    const outline = Array.from({ length: 8 }, (_, i) => {
      const a = (i / 8) * Math.PI * 2 + chip() * 0.3, r = 0.86 + chip() * 0.22;
      return new THREE.Vector2(Math.cos(a) * sx * r, Math.sin(a) * sz * r);
    });
    add('stone', new THREE.ExtrudeGeometry(new THREE.Shape(outline), { depth: 0.26, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(x, GROUND - 0.2, z), '#b3aca2');
  }

  // Lamps: a globe in each room and one outside by the door
  const bulbs = [[-1.7, 2.75, 2], [-0.3, 2.45, -0.7], [2.1, 2.4, -0.75], [-4.7, 2.75, 2.95]];
  for (const [x, y, z] of bulbs) {
    cyl('plain', IRON, x, y, roofAt(z) + 0.02, z, 0.012);
    add('glow', new THREE.SphereGeometry(0.12, 14, 10).translate(x, y - 0.1, z), '#ffe2a8');
  }
  box('glow', '#ffd08a', 0.15, 1.95, 0.62, 0.24, 2.15, 0.76);
  box('plain', IRON, 0.15, 2.15, 0.6, 0.27, 2.19, 0.78);

  kit.merge(group);

  // --- The gum tree behind the house: dark red trunk and long, narrow leaves ---
  const tree = new THREE.Group();
  {
    const r = makeRng('gum tree'), up = new THREE.Vector3(0, 1, 0), [wx, wz] = place.toWorld(-2.6, -8.6);
    const wood = [], tips = [];
    const limb = (from, dir, length, radius, depth) => {
      const turn = new THREE.Quaternion().setFromUnitVectors(up, dir);
      wood.push(new THREE.CylinderGeometry(radius * 0.5, radius, length, depth > 1 ? 8 : 4, 1, true).translate(0, length / 2, 0).applyQuaternion(turn).translate(from.x, from.y, from.z));
      for (let i = 0; i < (depth < 2 ? 5 : 0); i++) tips.push(from.clone().addScaledVector(dir, length * (0.35 + 0.65 * r())));
      if (!depth) return;
      const n = depth === 3 ? 11 : 4;
      for (let i = 0; i < n; i++) {
        const a = i * 2.4 + r(), out = depth === 3 ? 1.2 : 0.8;
        const next = dir.clone().add(new THREE.Vector3(Math.cos(a) * out, 0.25 + r() * 0.3, Math.sin(a) * out)).normalize();
        limb(from.clone().addScaledVector(dir, length * (depth === 3 ? 0.42 + 0.57 * (i / n) : 0.4 + 0.6 * r())), next, length * (depth === 3 ? 0.36 : 0.5), radius * 0.36, depth - 1);
      }
    };
    limb(new THREE.Vector3(0, -0.3, 0), up.clone(), 8.5, 0.24, 3);
    const leaf = [], shade = [], greens = ['#2f7a2a', '#4a9a35', '#245f28', '#6aae45'].map((c) => new THREE.Color(c));
    const a = new THREE.Vector3(), side = new THREE.Vector3(), b = new THREE.Vector3();
    for (const tip of tips) for (let i = 0; i < 2; i++) {
      a.set(r() - 0.5, -0.15 - r() * 0.7, r() - 0.5).normalize();
      side.set(r() - 0.5, r() - 0.5, r() - 0.5).cross(a).normalize().multiplyScalar(0.055 + r() * 0.03);
      const long = 0.38 + r() * 0.3, mid = tip.clone().addScaledVector(a, long * 0.4);
      b.copy(tip).addScaledVector(a, long);
      for (const v of [tip, mid.clone().add(side), b, tip, b, mid.clone().sub(side)]) leaf.push(v.x, v.y, v.z);
      const c = greens[Math.floor(r() * 4)];
      for (let k = 0; k < 6; k++) shade.push(c.r, c.g, c.b);
    }
    const merged = new THREE.BufferGeometry(), all = wood.flatMap((g) => [...g.toNonIndexed().attributes.position.array]);
    merged.setAttribute('position', new THREE.Float32BufferAttribute(all, 3));
    merged.computeVertexNormals();
    const leaves = new THREE.BufferGeometry();
    leaves.setAttribute('position', new THREE.Float32BufferAttribute(leaf, 3));
    leaves.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3));
    leaves.setAttribute('normal', new THREE.Float32BufferAttribute(leaf.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); // lit evenly from above
    tree.add(new THREE.Mesh(merged, new THREE.MeshLambertMaterial({ color: '#6e3128' })));
    tree.add(new THREE.Mesh(leaves, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    for (const m of tree.children) m.castShadow = m.receiveShadow = true;
    const y = terrain.heightAt(wx, wz);
    tree.position.set(wx, y, wz);
    colliders.addCylinder(wx, wz, 0.26, y + 5, y - 1);
  }

  // --- Painted signs ---
  const lettering = (text) => {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#c99a68';
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = '#2c2218';
    ctx.font = '600 58px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, 68, 480);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return new THREE.MeshLambertMaterial({ map: t });
  };
  {
    // On the wall between the door and the timber shelves' end, facing the deck
    const edge = new THREE.MeshLambertMaterial({ color: '#8a6038' });
    const plate = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.3, 0.04), [edge, edge, edge, edge, lettering(NAME), edge]);
    plate.rotation.y = Math.PI / 2;
    plate.position.set(0.172, 1.75, 3.1);
    plate.castShadow = plate.receiveShadow = true;
    group.add(plate);
  }

  // Signpost where the trail leaves the mansion's path
  const sign = new THREE.Group();
  {
    const [p, q] = [terrain.trail[0], terrain.trail[Math.min(14, terrain.trail.length - 1)]];
    const dx = q[0] - p[0], dz = q[1] - p[1], k = 1 / (Math.hypot(dx, dz) || 1);
    const x = p[0] + (dx - dz) * k * 2, z = p[1] + (dz + dx) * k * 2; // two metres along and to one side
    const timber = new THREE.MeshLambertMaterial({ color: '#8a6038' });
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.32, 0.06), [timber, timber, timber, timber, lettering(`${NAME} →`), lettering(`← ${NAME}`)]);
    board.position.set(0.35, 1.55, 0.06);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 2.1, 8).translate(0, 0.85, 0), timber);
    for (const m of [board, post]) { m.castShadow = m.receiveShadow = true; sign.add(m); }
    const y = terrain.heightAt(x, z);
    sign.position.set(x, y, z);
    sign.rotation.y = Math.atan2(-dz, dx); // the board's right-hand end points along the trail
    colliders.addCylinder(x, z, 0.1, y + 1.9, y - 1);
  }

  const world = (x, y, z) => {
    const [wx, wz] = place.toWorld(x, z);
    return new THREE.Vector3(wx, y + floor, wz);
  };
  return {
    objects: [group, tree, sign],
    lamps: bulbs.map(([x, y, z]) => world(x, y - 0.1, z)),
    deckLamp: world(1.1, 2.2, 1.4),
    center: world(0, 0, 0),
    shelters: ROOF.map(rectToWorld),
    shelterTop: floor + 4,
    contains(p) {
      const [x, z] = place.toLocal(p.x, p.z);
      return p.y > floor - 0.4 && p.y < floor + 3.5 && ROOMS.some(([x0, z0, x1, z1]) => x > x0 && x < x1 && z > z0 && z < z1);
    },
  };
}
