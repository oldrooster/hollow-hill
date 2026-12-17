import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Colours whose surface is fabric or something glossy; other plain colours stay matt.
const FINISH = {};
for (const c of ['#5d8a76', '#73a18b', '#b5624a', '#a34a44', '#d9b45c', '#3f6377', '#e9dcc0', '#b4546a', '#f6e3d0', '#fffaf0', '#f3ecdc',
  '#8a3230', '#7b2f2c', '#3f5a36', '#a9763f']) FINISH[c] = 'cloth';
for (const c of ['#d8b04c', '#b98d3e', '#f7f4ec', '#3d6c86', '#c4d6dc', '#9fc9d3', '#f3eee0', '#4c7f92']) FINISH[c] = 'shiny';

// Building blocks shared by both houses. Pieces are drawn in a house's own metres, sorted by
// material, and merged at the end. `boxToWorld` maps a collision box into the world.
export function createKit(mats, colliders, boxToWorld) {
  const batches = Object.fromEntries(Object.keys(mats).map((k) => [k, []]));
  const kit = { lift: 0 }; // raises everything built after it is set; used to furnish upstairs

  const paint = (g, color) => {
    const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(a, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  };
  // Texture coordinates come from position in metres, so planks line up across pieces.
  const mapMetres = (g, upright) => {
    const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
      const [u, v] = ax > ay && ax > az ? [z, y] : ay > az ? [x, z] : [x, y];
      uv.set(upright ? [v, u] : [u, v], i * 2);
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  };
  const add = (mat, geometry, color, { upright = false, matrix } = {}) => {
    if (mat === 'plain') mat = FINISH[color] ?? mat;
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    mapMetres(g, upright);
    if (matrix) g.applyMatrix4(matrix);
    if (kit.lift) g.translate(0, kit.lift, 0);
    paint(g, color);
    batches[mat].push(g);
  };
  const blocker = (x0, y0, z0, x1, y1, z1, camera = false) =>
    colliders.addBox(...boxToWorld(x0, y0 + kit.lift, z0, x1, y1 + kit.lift, z1), camera);
  // Box given by its corners. solid: true = blocks all, 'low' = blocks the hero but not the camera.
  const box = (mat, color, x0, y0, z0, x1, y1, z1, { solid = false, upright = false } = {}) => {
    add(mat, new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), color, { upright });
    if (solid) blocker(x0, y0, z0, x1, y1, z1, solid === true);
  };
  const cyl = (mat, color, x, y0, y1, z, r0, r1 = r0, seg = 10) =>
    add(mat, new THREE.CylinderGeometry(r1, r0, y1 - y0, seg).translate(x, (y0 + y1) / 2, z), color, { upright: true });

  // Wall along an axis with rectangular openings [from, to, sill, head].
  const wall = (axis, mat, color, a0, a1, c0, c1, y0, y1, openings = [], opts = {}) => {
    const piece = (a, b, lo, hi) => {
      if (b - a < 0.001 || hi - lo < 0.001) return;
      if (axis === 'x') box(mat, color, a, lo, c0, b, hi, c1, opts);
      else box(mat, color, c0, lo, a, c1, hi, b, opts);
    };
    let at = a0;
    for (const [from, to, sill, head] of [...openings].sort((p, q) => p[0] - q[0])) {
      piece(at, from, y0, y1);
      piece(from, to, y0, sill);
      piece(from, to, head, y1);
      at = to;
    }
    piece(at, a1, y0, y1);
  };

  // One mesh per material
  const merge = (group) => {
    for (const [name, list] of Object.entries(batches)) {
      if (!list.length) continue; // there is no snow in summer
      const mesh = new THREE.Mesh(mergeGeometries(list), mats[name]);
      mesh.castShadow = name !== 'glass' && name !== 'glow';
      mesh.receiveShadow = name !== 'glow';
      if (name === 'glass') mesh.renderOrder = 12;
      group.add(mesh);
    }
  };
  return Object.assign(kit, { add, box, blocker, cyl, wall, merge });
}
