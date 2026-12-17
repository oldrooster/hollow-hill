import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp } from './noise.js';

// Shapes and helpers shared by the seasons' creatures (creature-spring.js and the rest).
// Geometry is coloured per vertex, so each body part is one mesh with one material.

export const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
export const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
export const jolt = (k) => (Math.random() - 0.5) * k;

export const paint = (g, color) => {
  g = g.index ? g.toNonIndexed() : g;
  g.deleteAttribute('uv');
  const c = new THREE.Color(color), a = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
  return g.setAttribute('color', new THREE.BufferAttribute(a, 3));
};
export const merge = (parts) => mergeGeometries(parts.flat(Infinity));
export const ball = (r, color, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, w = 12, h = 8) =>
  paint(new THREE.SphereGeometry(r, w, h).scale(sx, sy, sz).translate(x, y, z), color);
// A limb hanging down from the origin
export const limb = (length, top, bottom, color, sides = 7) => paint(new THREE.CylinderGeometry(top, bottom, length, sides).translate(0, -length / 2, 0), color);
export const box = (w, h, d, color, x = 0, y = 0, z = 0) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color);

const from = new THREE.Vector3(), to = new THREE.Vector3(), dir = new THREE.Vector3(), q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
// A tapering stick between two points; with r1 near 0 it is a spike or a tooth.
export const stick = (a, b, r0, r1, color, sides = 5) => {
  from.set(...a); to.set(...b);
  dir.subVectors(to, from);
  const length = dir.length();
  q.setFromUnitVectors(UP, dir.normalize());
  return paint(new THREE.CylinderGeometry(r1, r0, length, sides).translate(0, length / 2, 0).applyQuaternion(q).translate(...a), color);
};
// A ring of `n` teeth round an ellipse in the xy plane, pointing inwards towards its middle
export const teeth = (n, rx, ry, z, size, color, keep = () => true) => {
  const list = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    if (!keep(a)) continue;
    const x = Math.cos(a) * rx, y = Math.sin(a) * ry;
    list.push(stick([x, y, z], [x * (1 - size / Math.max(rx, ry)), y * (1 - size / Math.max(rx, ry)), z + size * 0.4], size * 0.32, 0.001, color, 4));
  }
  return list;
};

// A joint: an empty group with one mesh, so it can be turned about its own origin.
export function part(parent, geometry, material, x = 0, y = 0, z = 0, shadow = true) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  if (geometry) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = shadow;
    g.add(mesh);
  }
  parent.add(g);
  return g;
}

export const skin = (rough = 0.85) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: 0 });
export const glowing = (color) => new THREE.MeshBasicMaterial({ color });
// Flames and other light that adds to what is behind it
export const flame = (color) => new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });

export { THREE };
