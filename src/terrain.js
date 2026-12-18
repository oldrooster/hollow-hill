import * as THREE from 'three';
import { clamp, lerp, smoothstep } from './noise.js';
import { FOOTPRINT } from './beachhouse.js';
import { packLayers, unpackGLSL } from './textures.js';
import { findSite, levelled, findTrail, padDistance, findTreeSite, flattenedForTree } from './site.js';
import { WINTER, SNOW, LOOK } from './season.js';
import { planTunnels } from './tunnels.js';

// The island is centred on the mansion at (0, 0). Sea level is y = 0.
export const WORLD = 440; // terrain mesh width in metres
const CELL = 1.6;
const N = Math.round(WORLD / CELL) + 1;
export const SITE_HEIGHT = 7;
export const SPAWN_Z = 46;

export function createTerrain(noise, rng, images, seed) {
  const half = WORLD / 2;
  const ox = rng() * 200, oz = rng() * 200;
  const bend = (rng() - 0.5) * 14;

  const pathX = (z) => Math.sin(clamp((z - 9) / (SPAWN_Z - 9), 0, 1) * Math.PI) * bend;
  const pathDistance = (x, z) => {
    const cz = clamp(z, 9, SPAWN_Z + 4);
    return Math.hypot(x - pathX(cz), z - cz);
  };

  const rawHeight = (x, z) => {
    const r = Math.hypot(x, z);
    const coast = r + noise.fbm(x / 60 + ox, z / 60 + oz, 3) * 50;
    const land = 1 - smoothstep(135, 198, coast);
    const hills = Math.pow(clamp(noise.fbm(x / 95 + ox, z / 95 + oz, 2) + 0.5, 0, 1.2), 1.5) * 25;
    const bumps = noise.noise(x / 22 - ox, z / 22 + oz) * 1.1;
    const inland = 3.5 + hills + bumps;
    const site = smoothstep(17, 62, r);
    const h = lerp(SITE_HEIGHT, inland, site);
    // Past the noisy coastline the seabed always drops away, so the world has a natural edge.
    return lerp(-9, h, land * (1 - smoothstep(195, 212, r)));
  };

  const heights = new Float32Array(N * N);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) heights[j * N + i] = rawHeight(i * CELL - half, j * CELL - half);

  // Same triangle split as the mesh, so feet sit exactly on the visible ground.
  const sampler = (heights) => (x, z) => {
    const gx = clamp((x + half) / CELL, 0, N - 1.001), gz = clamp((z + half) / CELL, 0, N - 1.001);
    const i = Math.floor(gx), j = Math.floor(gz);
    const fx = gx - i, fz = gz - j;
    const a = heights[j * N + i], b = heights[j * N + i + 1];
    const c = heights[(j + 1) * N + i], d = heights[(j + 1) * N + i + 1];
    return fx + fz <= 1 ? a + (b - a) * fx + (c - a) * fz : d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
  };
  // Level a spot by the sea for the beach house, then route a trail to it from the mansion's path.
  // `naturalHeightAt` keeps the untouched ground, which decides where trees grow in every world.
  const naturalHeightAt = sampler(heights.slice()), heightAt = sampler(heights);
  const site = findSite(naturalHeightAt);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const x = i * CELL - half, z = j * CELL - half;
      if (Math.abs(x - site.x) < 75 && Math.abs(z - site.z) < 75) heights[j * N + i] = levelled(site, x, z, heights[j * N + i]);
    }
  const tree = findTreeSite(naturalHeightAt, site);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) heights[j * N + i] = flattenedForTree(tree, i * CELL - half, j * CELL - half, heights[j * N + i]);
  const trail = findTrail(heightAt, [pathX(20), 20], site.toWorld(-1.2, 7.4), site, tree);
  const foot = [tree.x + Math.cos(tree.facing) * 14.5, tree.z + Math.sin(tree.facing) * 14.5];
  const treeTrail = [...findTrail(heightAt, [pathX(20), 20], foot, site, tree), foot];
  const trailNear = new Float32Array(N * N).fill(99); // metres to the nearest trail, within a few metres of it
  for (const route of [trail, treeTrail]) for (let s = 0; s < route.length - 1; s++) {
    const [ax, az] = route[s], [bx, bz] = route[s + 1], dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz || 1;
    const lo = (v) => clamp(Math.floor((v - 5 + half) / CELL), 0, N - 1), hi = (v) => clamp(Math.ceil((v + 5 + half) / CELL), 0, N - 1);
    for (let j = lo(Math.min(az, bz)); j <= hi(Math.max(az, bz)); j++)
      for (let i = lo(Math.min(ax, bx)); i <= hi(Math.max(ax, bx)); i++) {
        const x = i * CELL - half, z = j * CELL - half, t = clamp(((x - ax) * dx + (z - az) * dz) / len2, 0, 1);
        trailNear[j * N + i] = Math.min(trailNear[j * N + i], Math.hypot(x - ax - dx * t, z - az - dz * t));
      }
  }
  const trailDistance = (x, z) => trailNear[clamp(Math.round((z + half) / CELL), 0, N - 1) * N + clamp(Math.round((x + half) / CELL), 0, N - 1)];
  // Tunnels: the huts over their stairs stand on levelled pads (see tunnels.js).
  const tunnels = planTunnels(seed, { natural: naturalHeightAt, heightAt, routes: [trail, treeTrail], pathDistance, site, padDistance, tree });
  if (tunnels) for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) heights[j * N + i] = tunnels.padded(i * CELL - half, j * CELL - half, heights[j * N + i]);
  // Ground to keep clear of trees, rocks and flowers: the houses, the sea view, the great tree and the trails
  const reserved = (x, z, small) => {
    if (trailDistance(x, z) < (small ? 1.6 : 3)) return true;
    if (tunnels?.near(x, z, small ? 8.5 : 11)) return true;
    if (Math.hypot(x - tree.x, z - tree.z) < (small ? 16 : 29)) return true;
    const [lx, lz] = site.toLocal(x, z);
    return padDistance(site, x, z) < (small ? 0.5 : 4) || (!small && lx > 0 && lx < 55 && Math.abs(lz) < 9 + lx * 0.25) || Math.hypot(lx + 2.6, lz + 8.6) < (small ? 1 : 6);
  };
  const gradientAt = (x, z) => [
    (heightAt(x + 0.8, z) - heightAt(x - 0.8, z)) / 1.6,
    (heightAt(x, z + 0.8) - heightAt(x, z - 0.8)) / 1.6,
  ];

  // --- Ground colour and grass density per grid point ---
  const surface = new Float32Array(N * N * 4); // rgb = colour, a = height
  const density = new Float32Array(N * N);
  const blend = new Float32Array(N * N * 3); // share of rock, sand and path over the base layer
  const C = (hex) => new THREE.Color(hex);
  const sand = C('#d9c08a'), [grassA, grassB, grassC] = LOOK.grass.map(C);
  const rock = C('#8c8375'), dirt = C('#a5835a'), seabed = C('#7f9a82');
  const snow = C(SNOW), drift = C('#c9d7ea'), frost = C('#c3bfb4'), trodden = C('#a9a6a6'), darkRock = C('#6f6f74');
  const col = new THREE.Color();
  const onBeachHouse = (x, z) => {
    if (padDistance(site, x, z) > 2) return false;
    const [lx, lz] = site.toLocal(x, z);
    return FOOTPRINT.some(([x0, z0, x1, z1]) => lx > x0 - 0.9 && lx < x1 + 0.9 && lz > z0 - 0.9 && lz < z1 + 0.9);
  };
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const k = j * N + i, x = i * CELL - half, z = j * CELL - half, h = heights[k];
      const [gx, gz] = gradientAt(x, z);
      const slope = Math.hypot(gx, gz);
      const n = noise.fbm(x / 28 + 5, z / 28 - 3, 3);
      col.copy(grassA).lerp(grassB, smoothstep(-0.1, 0.45, n)).lerp(grassC, smoothstep(0.05, 0.5, -n));
      const rocky = smoothstep(0.62, 0.85, slope + n * 0.1);
      const sandy = 1 - smoothstep(0.9, 2.2, h + n * 0.8);
      const pathy = Math.max(1 - smoothstep(0.9, 2.1, pathDistance(x, z) + n * 0.8), 1 - smoothstep(0.7, 1.9, trailNear[k] + n * 0.6));
      col.lerp(rock, rocky).lerp(sand, sandy).lerp(dirt, pathy * 0.9).lerp(seabed, smoothstep(0, 3, -h));
      const nearHouse = Math.abs(x) < 10.5 && z > -7.5 && z < 10.5 || onBeachHouse(x, z) || Math.hypot(x - tree.x, z - tree.z) < 15.4 ? 0 : 1;
      density[k] = (1 - rocky) * (1 - sandy) * (1 - pathy) * nearHouse * (tunnels?.near(x, z, 7.8) ? 0 : 1);
      blend.set([rocky, sandy, pathy], k * 3);
      if (WINTER) {
        // Snow everywhere except steep rock, the frosty shoreline and the trodden path.
        const bare = smoothstep(0.75, 1, slope + n * 0.15);
        col.copy(snow).lerp(drift, smoothstep(-0.05, 0.5, n) * 0.7).lerp(darkRock, bare)
          .lerp(frost, sandy * 0.85).lerp(trodden, pathy * 0.75).lerp(seabed, smoothstep(0, 3, -h));
        blend.set([bare, sandy * 0.8, pathy * 0.55], k * 3);
        density[k] *= 0.62 * smoothstep(0.02, 0.35, noise.noise(x / 13 + 70, z / 13 - 50)); // tufts of dry grass
      }
      surface.set([col.r, col.g, col.b, h], k * 4);
    }
  }

  // Soft baked shade beneath trees; it stands in for real shadows beyond the shadow map.
  // `litter` optionally scatters fallen leaves or petals of that colour.
  const shade = (x, z, radius, strength, litter) => {
    const fallen = litter && C(litter).toArray();
    if (WINTER) strength *= 0.5; // bare branches and bright snow
    const r = Math.ceil(radius / CELL);
    const ci = Math.round((x + half) / CELL), cj = Math.round((z + half) / CELL);
    for (let j = Math.max(0, cj - r); j <= Math.min(N - 1, cj + r); j++)
      for (let i = Math.max(0, ci - r); i <= Math.min(N - 1, ci + r); i++) {
        const d = Math.hypot(i * CELL - half - x, j * CELL - half - z);
        const m = 1 - strength * (1 - smoothstep(radius * 0.2, radius, d));
        const k = (j * N + i) * 4, cover = fallen ? 0.75 * (1 - smoothstep(radius * 0.3, radius, d)) : 0;
        for (let c = 0; c < 3; c++) surface[k + c] = (cover ? lerp(surface[k + c], fallen[c], cover) : surface[k + c]) * m;
      }
  };

  const build = () => {
    const pos = new Float32Array(N * N * 3), colors = new Float32Array(N * N * 3), normals = new Float32Array(N * N * 3);
    const v = new THREE.Vector3();
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const k = j * N + i;
        pos.set([i * CELL - half, heights[k], j * CELL - half], k * 3);
        colors.set(surface.subarray(k * 4, k * 4 + 3), k * 3);
        const l = heights[j * N + Math.max(0, i - 1)], r = heights[j * N + Math.min(N - 1, i + 1)];
        const u = heights[Math.max(0, j - 1) * N + i], d = heights[Math.min(N - 1, j + 1) * N + i];
        v.set(l - r, 2 * CELL, u - d).normalize();
        normals.set([v.x, v.y, v.z], k * 3);
      }
    // Split into tiles so off-screen ground is culled.
    const group = new THREE.Group();
    const material = new THREE.MeshLambertMaterial({ vertexColors: true });
    const uniforms = { uGround: { value: packLayers(images, ['base', 'rock', 'sand', 'dirt'], 1024, 2.2) }, uFine: { value: true } };
    material.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uniforms);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 blend; varying vec3 vBlend; varying vec2 vGround; varying float vLevel;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = position.xz; vBlend = blend; vLevel = position.y;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec2 vGround; varying vec3 vBlend; varying float vLevel;
          uniform highp sampler2DArray uGround; uniform bool uFine;
          ${unpackGLSL}
          float gh(vec2 p){ p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
          float gn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
            return mix(mix(gh(i), gh(i+vec2(1,0)), f.x), mix(gh(i+vec2(0,1)), gh(i+vec2(1,1)), f.x), f.y); }`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          normal = normalize(normal + (viewMatrix * vec4(relief.x, 0., relief.y, 0.)).xyz * ${WINTER ? '.8' : '1.1'});`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec2 gx = dFdx(vGround), gy = dFdy(vGround);
          vec4 ground = textureGrad(uGround, vec3(vGround / 2.4, 0.), gx / 2.4, gy / 2.4);
          if (uFine) { // a larger, turned copy mixed in by patches hides the repeat
            mat2 turn = mat2(.8, .6, -.6, .8);
            vec4 wide = textureGrad(uGround, vec3(turn * vGround / 4.3, 0.), turn * gx / 4.3, turn * gy / 4.3);
            wide.ba = (wide.ba - .502) * turn + .502;
            ground = mix(ground, wide, smoothstep(.3, .7, gn(vGround * .23)));
          }
          // Each layer pushes through where its own surface stands higher, giving crisp natural edges.
          for (int i = 0; i < 3; i++) {
            float share = vBlend[i];
            if (share < .02) continue;
            float size = i == 0 ? 3.6 : i == 1 ? 2.6 : 2.1;
            vec4 t = textureGrad(uGround, vec3(vGround / size, float(i + 1)), gx / size, gy / size);
            ground = mix(ground, t, smoothstep(.3, .7, share + (t.r - ground.r) * 2.4 * share * (1. - share)));
          }
          vec2 relief = uFine ? layerBump(ground) : vec2(0.);
          diffuseColor.rgb *= layerColor(ground);
          ${WINTER ? '' : 'diffuseColor.rgb *= mix(.62, 1., smoothstep(.05, .55, vLevel));'} // wet at the waterline
          ${WINTER
            ? `diffuseColor.rgb *= .9 + .12 * gn(vGround * .9) + .05 * gn(vGround * 7.);
               float near = 1. - smoothstep(4., 16., length(vViewPosition));
               if (near > 0.) { // ice crystals glint as the view moves
                 vec2 grain = vGround * 55.;
                 float glint = gh(floor(grain) + floor(vViewPosition.xy * 2.5) * 7.);
                 float speck = smoothstep(.3, .08, length(fract(grain) - .5));
                 diffuseColor.rgb += near * 2. * smoothstep(.994, .999, glint) * speck;
               }`
            : 'diffuseColor.rgb *= .9 + .2 * gn(vGround * 1.1);'}`);
    };
    const position = new THREE.BufferAttribute(pos, 3);
    const normal = new THREE.BufferAttribute(normals, 3);
    const color = new THREE.BufferAttribute(colors, 3);
    const blendAttribute = new THREE.BufferAttribute(blend, 3);
    const tiles = 5, step = (N - 1) / tiles;
    for (let tj = 0; tj < tiles; tj++)
      for (let ti = 0; ti < tiles; ti++) {
        const index = [];
        for (let j = Math.round(tj * step); j < Math.round((tj + 1) * step); j++)
          for (let i = Math.round(ti * step); i < Math.round((ti + 1) * step); i++) {
            if (tunnels?.hole((i + 0.5) * CELL - half, (j + 0.5) * CELL - half)) continue; // the stairs down
            const a = j * N + i, b = a + 1, c = a + N, d = c + 1;
            index.push(a, c, b, b, c, d);
          }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', position).setAttribute('normal', normal).setAttribute('color', color).setAttribute('blend', blendAttribute);
        g.setIndex(index);
        // Bounds must cover only this tile, not the shared vertex buffer.
        const box = new THREE.Box3();
        for (const k of index) box.expandByPoint(v.fromArray(pos, k * 3));
        g.boundingBox = box;
        g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
        const mesh = new THREE.Mesh(g, material);
        mesh.receiveShadow = true;
        mesh.castShadow = true;
        group.add(mesh);
      }
    const tex = (data, format) => {
      const t = new THREE.DataTexture(data, N, N, format, THREE.FloatType);
      t.needsUpdate = true;
      return t;
    };
    return {
      group,
      layers: uniforms.uGround.value,
      setFine: (on) => (uniforms.uFine.value = on),
      surfaceMap: tex(surface, THREE.RGBAFormat),
      densityMap: tex(density, THREE.RedFormat),
    };
  };

  // The tunnels under the island fill these in (see tunnels.js): the floor under a point that is down
  // in one, and whether a point is open air down there.
  const below = { floor: null, open: null };
  const floorAt = (x, z, y) => (below.floor && below.floor(x, z, y)) ?? heightAt(x, z);
  const inTunnel = (x, y, z) => Boolean(below.open && below.open(x, y, z));
  return { site, trail, tree, treeTrail, tunnels, trailDistance, reserved, naturalHeightAt, heightAt, floorAt, inTunnel, below, gradientAt, pathDistance, pathX, shade, build, grid: { N, CELL, half } };
}
