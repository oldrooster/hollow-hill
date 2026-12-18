import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { wrapSurface } from './textures.js';
import { WORLD, SPAWN_Z } from './terrain.js';
import { makeRng } from './noise.js';
import { SEASON, WINTER, SNOW, LOOK } from './season.js';

// --- Geometry helpers -------------------------------------------------------

// Flat-shaded part whose colour runs from `low` at the bottom to `high` at the top.
function part(geometry, low, high = low) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  g.computeBoundingBox();
  const { min, max } = g.boundingBox, p = g.attributes.position;
  const a = new THREE.Color(low), b = new THREE.Color(high), c = new THREE.Color();
  const colors = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    c.copy(a).lerp(b, (p.getY(i) - min.y) / (max.y - min.y || 1));
    c.toArray(colors, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

// Moves matching corners together, so the surface stays closed.
function roughen(g, amount, rng) {
  const seen = new Map(), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(3)).join();
    if (!seen.has(key)) seen.set(key, [0, 0, 0].map(() => (rng() - 0.5) * 2 * amount));
    const o = seen.get(key);
    p.setXYZ(i, p.getX(i) + o[0], p.getY(i) + o[1], p.getZ(i) + o[2]);
  }
  return g;
}

function conifer(rng) {
  const parts = [part(new THREE.CylinderGeometry(0.16, 0.3, 2.4, 7).translate(0, 1, 0), '#5a4130', '#6d5039')];
  for (let i = 0; i < 5; i++) {
    const r = 2.05 - i * 0.36, h = 2.3 - i * 0.15;
    const cone = new THREE.ConeGeometry(r, h, 9).rotateY(i * 0.7).translate(0, 2.3 + i * 1.22, 0);
    parts.push(part(roughen(cone, 0.12, rng), '#2b5634', '#5f8f4d'));
  }
  return mergeGeometries(parts);
}

function broadleaf(rng, low, high) {
  const parts = [part(new THREE.CylinderGeometry(0.17, 0.36, 3.4, 7).translate(0, 1.5, 0), '#5d4532', '#7a5d43')];
  const branch = new THREE.CylinderGeometry(0.07, 0.13, 1.8, 5).translate(0, 0.9, 0);
  parts.push(part(branch.clone().rotateZ(0.8).translate(0, 2.3, 0), '#6b503a'));
  parts.push(part(branch.clone().rotateX(0.8).translate(0, 2.6, 0), '#6b503a'));
  const blobs = [[0, 5.4, 0, 1.75], [-1.35, 4.2, 0.2, 1.35], [0.5, 4.3, 1.35, 1.3], [1.2, 4.5, -0.6, 1.4], [-0.4, 4.5, -1.3, 1.2]];
  for (const [x, y, z, r] of blobs) {
    const blob = new THREE.IcosahedronGeometry(r, 1).scale(1, 0.85, 1);
    parts.push(part(roughen(blob, 0.16, rng).translate(x, y, z), low, high));
  }
  return mergeGeometries(parts);
}

function birch(rng, low, high) {
  const parts = [part(new THREE.CylinderGeometry(0.09, 0.18, 5.4, 7).translate(0, 2.5, 0), '#cfc8b8', '#ece7da')];
  for (let i = 0; i < 5; i++) {
    const band = new THREE.CylinderGeometry(0.16 - i * 0.014, 0.17 - i * 0.014, 0.09, 7).translate(0, 0.5 + i * 0.75, 0);
    parts.push(part(band, '#4c463e'));
  }
  for (const [x, y, z, r] of [[0, 6.1, 0, 1.15], [0.35, 5, 0.4, 1.1], [-0.45, 4.6, -0.3, 1]]) {
    const blob = new THREE.IcosahedronGeometry(r, 1).scale(0.95, 1.2, 0.95);
    parts.push(part(roughen(blob, 0.13, rng).translate(x, y, z), low, high));
  }
  return mergeGeometries(parts);
}

function rock(rng) {
  return part(roughen(new THREE.IcosahedronGeometry(1, 1), 0.17, rng).scale(1, 0.68, 0.85), '#6d675e', '#a79f90');
}

function flower(petal) {
  const parts = [];
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1, x = Math.cos(a) * 0.13, z = Math.sin(a) * 0.13, h = 0.3 + i * 0.06;
    parts.push(part(new THREE.CylinderGeometry(0.008, 0.012, h, 3).translate(x, h / 2, z), '#567f35'));
    parts.push(part(new THREE.ConeGeometry(0.055, 0.05, 6).rotateX(Math.PI).translate(x, h, z), petal));
    parts.push(part(new THREE.IcosahedronGeometry(0.02, 0).translate(x, h + 0.025, z), '#f3c94a'));
  }
  return mergeGeometries(parts);
}

// --- Winter versions ---

// Whitens every face that points upwards enough to hold snow.
function dust(g, steepest) {
  const n = g.attributes.normal, c = new THREE.Color(SNOW);
  for (let i = 0; i < n.count; i++) if (n.getY(i) > steepest) c.toArray(g.attributes.color.array, i * 3);
  return g;
}

function snowyConifer(rng) {
  const parts = [part(new THREE.CylinderGeometry(0.16, 0.3, 2.4, 7).translate(0, 1, 0), '#4d3a2e', '#5f4837')];
  for (let i = 0; i < 5; i++) {
    const r = 2.05 - i * 0.36, h = 2.3 - i * 0.15, y = 2.3 + i * 1.22;
    parts.push(part(roughen(new THREE.ConeGeometry(r, h, 9).rotateY(i * 0.7).translate(0, y, 0), 0.1, rng), '#24483a', '#3f6b50'));
    // A cap of snow on the upper part of each tier
    const k = 0.74 + rng() * 0.1;
    const cap = new THREE.ConeGeometry(r * k + 0.07, h * k, 9).rotateY(i * 0.7).translate(0, y + (h - h * k) / 2 + 0.09, 0);
    parts.push(part(roughen(cap, 0.07, rng), '#c9d8ea', SNOW));
  }
  return mergeGeometries(parts);
}

function bareTree(rng, { low, high, height, width, spread }) {
  const parts = [], up = new THREE.Vector3(0, 1, 0);
  const grow = (from, dir, length, radius, depth) => {
    const limb = new THREE.CylinderGeometry(radius * 0.55, radius, length, depth > 1 ? 6 : 4, 1, true).translate(0, length / 2, 0);
    limb.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, dir)).translate(from.x, from.y, from.z);
    parts.push(dust(part(limb, low, high), 0.5));
    if (!depth) return;
    const children = depth === 3 ? 5 : depth === 2 ? 3 : 2, turn = rng() * 6.28;
    for (let i = 0; i < children; i++) {
      const a = turn + (i / children) * Math.PI * 2 + rng() * 0.6, out = spread * (0.75 + rng() * 0.5);
      const next = dir.clone().add(new THREE.Vector3(Math.cos(a) * out, 0.15, Math.sin(a) * out)).normalize();
      const along = depth === 3 ? 0.62 + (i / children) * 0.36 : 0.6 + rng() * 0.38;
      grow(from.clone().addScaledVector(dir, length * along), next, length * (0.52 + rng() * 0.16), radius * 0.52, depth - 1);
    }
  };
  grow(new THREE.Vector3(0, -0.2, 0), new THREE.Vector3((rng() - 0.5) * 0.12, 1, (rng() - 0.5) * 0.12).normalize(), height, width, 3);
  return mergeGeometries(parts);
}

// --- Foliage material -------------------------------------------------------

function windPatch(shader, uniforms) {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nuniform float uTime;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float ph = instanceMatrix[3].x * .13 + instanceMatrix[3].z * .17;
        float bendy = transformed.y * transformed.y * .0028;
        transformed.x += (sin(uTime * 1.1 + ph) + .4 * sin(uTime * 2.7 + ph * 2. + position.y)) * bendy;
        transformed.z += cos(uTime * .9 + ph) * bendy * .7;
      #endif`);
}

// --- Scatter ----------------------------------------------------------------

export function createNature(terrain, noise, rng, colliders) {
  const group = new THREE.Group();
  const uniforms = { uTime: { value: 0 }, uHeroView: { value: new THREE.Vector3(0, 0, -5) } };

  const foliage = new THREE.MeshLambertMaterial({ vertexColors: true });
  foliage.onBeforeCompile = (s) => {
    windPatch(s, uniforms);
    // Dissolve leaves that come between the camera and the hero.
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uHeroView;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        vec3 q = -vViewPosition;
        float along = clamp(dot(q, uHeroView) / dot(uHeroView, uHeroView), 0., .93);
        float gap = length(q - uHeroView * along);
        float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
        if (gap < .5 + dither * .9) discard;`);
  };
  const foliageDepth = new THREE.MeshDepthMaterial();
  foliageDepth.onBeforeCompile = (s) => windPatch(s, uniforms);
  const stone = new THREE.MeshLambertMaterial({ vertexColors: true });
  const layers = { value: null }; // the ground's texture array, handed over once the terrain is built
  stone.onBeforeCompile = (s) => {
    wrapSurface(s, null, 'layer = 1.; tile = 1.5; amount = .9;');
    s.uniforms.uLayers = layers;
  };

  const petals = new THREE.MeshLambertMaterial({ vertexColors: true });
  petals.onBeforeCompile = (s) => {
    // Hide flowers right against the camera, where one would fill the screen.
    s.fragmentShader = s.fragmentShader.replace('#include <clipping_planes_fragment>',
      '#include <clipping_planes_fragment>\nif (length(vViewPosition) < 1.6) discard;');
  };

  const kinds = {
    conifer: { geo: conifer(rng), mat: foliage, trunk: 0.32, shade: 3.4, dark: 0.45 },
    oak: { geo: broadleaf(rng, ...LOOK.oak), mat: foliage, trunk: 0.38, shade: 4, dark: 0.4 },
    amber: { geo: broadleaf(rng, ...LOOK.amber), mat: foliage, trunk: 0.38, shade: 4, dark: 0.35 },
    birch: { geo: birch(rng, ...LOOK.birch), mat: foliage, trunk: 0.22, shade: 2.6, dark: 0.3 },
    rock: { geo: rock(rng), mat: stone, shade: 1.8, dark: 0.3 },
    poppy: { geo: flower('#e2553d'), mat: petals, small: true },
    daisy: { geo: flower('#f6f0e2'), mat: petals, small: true },
    bell: { geo: flower('#8a74c9'), mat: petals, small: true },
  };

  if (WINTER) {
    // Own random stream, so each seed keeps the same layout in both seasons.
    const r = makeRng('winter');
    kinds.conifer.geo = snowyConifer(r);
    kinds.oak.geo = bareTree(r, { low: '#4a3a2f', high: '#665244', height: 3.6, width: 0.36, spread: 0.85 });
    kinds.amber.geo = bareTree(r, { low: '#51402f', high: '#75604a', height: 3.2, width: 0.34, spread: 1 });
    kinds.birch.geo = bareTree(r, { low: '#b9b3a8', high: '#8d8378', height: 4.6, width: 0.19, spread: 0.6 });
    dust(kinds.rock.geo, 0.3);
  }

  const tiles = 6;
  const buckets = new Map();
  const place = (kind, x, z, scale, sink = 0) => {
    const turn = rng() * Math.PI * 2; // drawn even when skipped, so the rest of the world stays put
    if (terrain.reserved(x, z, kinds[kind].small)) return false;
    const tile = [x, z].map((v) => Math.floor(((v + WORLD / 2) / WORLD) * tiles)).join();
    const key = `${kind}|${tile}`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push({ x, y: terrain.heightAt(x, z) - sink, z, scale, turn });
    const k = kinds[kind];
    if (k.shade) terrain.shade(x, z, k.shade * scale, k.dark, WINTER ? null : LOOK.litter[kind]);
    return true;
  };
  const clear = (x, z, house, path) =>
    Math.hypot(x, z) > house && terrain.pathDistance(x, z) > path && Math.hypot(x, z - SPAWN_Z) > 7;
  const wild = terrain.naturalHeightAt;
  const slopeAt = (x, z) => Math.hypot(wild(x + 0.8, z) - wild(x - 0.8, z), wild(x, z + 0.8) - wild(x, z - 0.8)) / 1.6;

  // Trees: one try per 6.5 m cell, thinned by noise into woods and clearings.
  const cell = 6.5, reach = 200;
  for (let cz = -reach; cz < reach; cz += cell)
    for (let cx = -reach; cx < reach; cx += cell) {
      const x = cx + rng() * cell * 0.8, z = cz + rng() * cell * 0.8, pick = rng(), chance = rng(), size = rng();
      const wood = noise.fbm(x / 55 + 40, z / 55 - 20, 2);
      if (chance > 0.2 + wood * 1.5) continue;
      if (wild(x, z) < 2 || slopeAt(x, z) > 0.6 || !clear(x, z, 20, 5)) continue;
      const type = noise.noise(x / 70 - 9, z / 70 + 31) + (pick - 0.5) * 0.7;
      const kind = type > 0.12 ? 'conifer' : type > -0.28 ? (pick > 1 - LOOK.amberShare ? 'amber' : 'oak') : 'birch';
      const scale = 0.8 + size * 0.65;
      if (place(kind, x, z, scale, 0.15)) colliders.addCylinder(x, z, kinds[kind].trunk * scale, terrain.heightAt(x, z) + 5, terrain.heightAt(x, z) - 1);
    }

  for (let i = 0; i < 170; i++) {
    const x = (rng() - 0.5) * 370, z = (rng() - 0.5) * 370, scale = 0.3 + rng() ** 3 * 1.5;
    const h = wild(x, z);
    if (h < 0.2 || !clear(x, z, 16, 3.5)) continue;
    if (place('rock', x, z, scale, scale * 0.15) && scale > 0.45) colliders.addCylinder(x, z, scale * 0.8, terrain.heightAt(x, z) + scale * 0.48, terrain.heightAt(x, z) - 1);
  }

  for (let i = 0; i < 130; i++) {
    const px = (rng() - 0.5) * 320, pz = (rng() - 0.5) * 320, kind = ['poppy', 'daisy', 'bell'][i % 3];
    for (let n = 0; n < 12; n++) {
      const x = px + (rng() - 0.5) * 6, z = pz + (rng() - 0.5) * 6;
      if (wild(x, z) > 2.4 && slopeAt(x, z) < 0.6 && clear(x, z, 13, 1.8)) place(kind, x, z, 0.9 + rng() * 0.7);
    }
  }

  if (SEASON === 'spring') {
    const r = makeRng('spring'); // its own stream, so the trees match the other seasons
    for (let i = 0; i < 190; i++) {
      const px = (r() - 0.5) * 300, pz = (r() - 0.5) * 300, kind = ['daisy', 'bell', 'poppy', 'daisy'][i % 4];
      for (let n = 0; n < 16; n++) {
        const x = px + (r() - 0.5) * 7, z = pz + (r() - 0.5) * 7;
        if (wild(x, z) > 2.4 && slopeAt(x, z) < 0.6 && clear(x, z, 13, 1.8)) place(kind, x, z, 0.8 + r() * 0.7);
      }
    }
  }

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), tint = new THREE.Color();
  const flowers = [];
  for (const [key, items] of buckets) {
    const { geo, mat, small } = kinds[key.split('|')[0]];
    if (small && (WINTER || (SEASON === 'autumn' && !key.startsWith('daisy')))) continue; // flowers are over
    const mesh = new THREE.InstancedMesh(geo, mat, items.length);
    items.forEach((t, i) => {
      m.compose(new THREE.Vector3(t.x, t.y, t.z), q.setFromAxisAngle(up, t.turn), new THREE.Vector3().setScalar(t.scale));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, tint.setRGB(0.88 + rng() * 0.2, 0.9 + rng() * 0.16, 0.86 + rng() * 0.16));
    });
    mesh.computeBoundingSphere();
    mesh.castShadow = !small;
    mesh.receiveShadow = true;
    if (mat === foliage) mesh.customDepthMaterial = foliageDepth;
    if (small) flowers.push(mesh);
    group.add(mesh);
  }

  return {
    group,
    uniforms,
    setLayers: (t) => (layers.value = t),
    // Flowers are specks beyond this range, so skip drawing them.
    update(camera) {
      for (const f of flowers) f.visible = f.boundingSphere.distanceToPoint(camera.position) < 45;
    },
  };
}

// --- Grass ------------------------------------------------------------------
// One draw call. Blades wrap around the viewer and read ground height from a texture on the GPU.

export function createGrass(surfaceMap, densityMap, grid, rng, maxBlades) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -0.7, 0.5, 0, 0.7, 0.5, 0, 0, 1, 0], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4]);
  const seeds = new Float32Array(maxBlades * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = rng();
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));

  const uniforms = {
    uTime: { value: 0 },
    uCenter: { value: new THREE.Vector3() },
    uHero: { value: new THREE.Vector3() },
    uRange: { value: 30 },
    uSurface: { value: surfaceMap },
    uDensity: { value: densityMap },
  };
  const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 seed; varying vec3 vBlade;
        uniform float uTime, uRange; uniform vec3 uCenter, uHero;
        uniform highp sampler2D uSurface, uDensity;`)
      .replace('#include <begin_vertex>', `
        vec2 at = mod(seed.xy * 2. * uRange - uCenter.xz, 2. * uRange) - uRange + uCenter.xz;
        vec2 gc = clamp((at + ${grid.half.toFixed(1)}) / ${grid.CELL.toFixed(3)}, 0., ${(grid.N - 2).toFixed(1)});
        ivec2 ci = ivec2(floor(gc)); vec2 cf = fract(gc);
        vec4 sb = texelFetch(uSurface, ci + ivec2(1, 0), 0), sc = texelFetch(uSurface, ci + ivec2(0, 1), 0);
        bool lower = cf.x + cf.y <= 1.;
        vec4 sa = texelFetch(uSurface, lower ? ci : ci + ivec2(1, 1), 0);
        vec4 surf = lower ? sa + (sb - sa) * cf.x + (sc - sa) * cf.y
                          : sa + (sc - sa) * (1. - cf.x) + (sb - sa) * (1. - cf.y);
        float grow = texelFetch(uDensity, ci + ivec2(step(.5, cf)), 0).r;
        float edge = 1. - smoothstep(uRange * .6, uRange, distance(at, uCenter.xz));
        float tall = (.2 + .3 * seed.z * seed.z) * edge * step(.35 + seed.w * .5, grow);
        float turn = seed.w * 6.2832 * 7.;
        vec3 transformed = vec3(cos(turn), 0., sin(turn)) * position.x * .022 * step(.001, tall);
        float tip = position.y * position.y;
        float gust = sin(uTime * 1.7 + at.x * .23 + at.y * .17) + .5 * sin(uTime * 3.9 + at.x * .9 + seed.z * 6.);
        vec2 lean = vec2(.09, .05) * gust + (vec2(seed.z, seed.w) - .5) * .5;
        vec2 away = at - uHero.xz;                       // blades part around the hero's feet
        float push = 1. - smoothstep(.15, .75, length(away) + abs(uHero.y - surf.a) * .8);
        lean += normalize(away + .001) * push * 1.3;
        transformed += vec3(at.x + lean.x * tip * tall, surf.a + position.y * tall * (1. - push * .5), at.y + lean.y * tip * tall);
        vBlade = ${WINTER
          ? 'mix(surf.rgb, vec3(.46, .34, .17) * (.7 + .6 * seed.z), smoothstep(0., .4, position.y))'
          : 'surf.rgb * mix(.72, 1.42 + .25 * seed.z, position.y)'};`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBlade;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb = vBlade;')
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
  };
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  return { mesh, uniforms, setCount: (n) => (g.instanceCount = Math.min(n, maxBlades)) };
}
