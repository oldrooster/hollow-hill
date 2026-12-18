import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp } from './noise.js';
import { packLayers, wrapSurface } from './textures.js';
import { archer } from './hero-archer.js';
import { explorer } from './hero-explorer.js';
import { gardener } from './hero-gardener.js';
import { ninja } from './hero-ninja.js';

// What every hero shares: materials, skeleton and movement, all in code. The characters themselves
// are in hero-archer.js, hero-explorer.js, hero-gardener.js and hero-ninja.js. Each is about 1.8 m tall and faces +z.
const HEROES = { archer, explorer, gardener, ninja };
export const DEFAULT_HERO = 'archer';

// Each hero has one garment whose colour the player can choose.
export function heroInfo(asked) {
  const name = Object.hasOwn(HEROES, asked ?? '') ? asked : DEFAULT_HERO;
  return { name, ...HEROES[name].dyed };
}

let layers; // surface textures, made once and shared

// `detail` below 1 makes a lighter copy for drawing at a distance.
export function createHero(images, name, color = null, detail = 1) {
  const model = HEROES[heroInfo(name).name];
  const dyed = []; // stretches of vertices that take the chosen colour
  // What each colour is made of: 0 skin, 1 cloth, 2 leather, 3 hair or wood, 4 glossy (eyes, steel),
  // 5 hair that has its own strands
  const { madeOf } = model;
  const tinted = (g, color) => {
    g = g.index ? g.toNonIndexed() : g;
    g.deleteAttribute('uv');
    const c = new THREE.Color(color), a = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
    g.userData.paint = color;
    g.setAttribute('kind', new THREE.BufferAttribute(new Float32Array(a.length / 3).fill(madeOf[color] ?? 0), 1));
    return g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  };
  const few = (n, least = 5) => Math.max(Math.min(n, least), Math.round(n * detail));
  const ball = (r, c, x, y, z, sx = 1, sy = 1, sz = 1) => tinted(new THREE.SphereGeometry(r, few(20), few(14, 4)).scale(sx, sy, sz).translate(x, y, z), c);
  const tube = (r0, r1, h, c, x, y, z, sx = 1, sz = 1) => tinted(new THREE.CylinderGeometry(r1, r0, h, few(22, 6)).scale(sx, 1, sz).translate(x, y, z), c);
  const block = (w, h, d, c, x, y, z) => tinted(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);

  const root = new THREE.Group();
  root.rotation.order = 'YXZ'; // so she can fall over backwards whichever way she faces
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  // Upstairs lamps are drawn by the house's own materials, so the hero picks up their warmth here.
  const lamplight = { value: 0 };
  layers ??= packLayers(images, ['cloth', 'leather', 'wood'], 512, 2.6);
  material.onBeforeCompile = (s) => {
    s.uniforms.uLamplight = lamplight;
    wrapSurface(s, layers, `
      if (vKind > .5 && vKind < 1.5) { layer = 0.; tile = .17; amount = .55; }
      else if (vKind > 1.5 && vKind < 2.5) { layer = 1.; tile = .22; amount = .9; }
      else if (vKind > 2.5 && vKind < 3.5) { layer = 2.; tile = .13; amount = 1.; }`, { attribute: 'kind' });
    s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', `
      float roughnessFactor = vKind < .5 ? .62 : vKind < 1.5 ? .95 : vKind < 2.5 ? .42 : vKind < 3.5 ? .48 : vKind < 4.5 ? .12 : .5;
      roughnessFactor = clamp(roughnessFactor + (1. - reliefHeight) * .35, .08, 1.);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uLamplight;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        float above = inverseTransformDirection(normal, viewMatrix).y;
        reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1., .66, .38) * uLamplight * (.42 + .3 * above);`);
  };
  const bone = (parent, x, y, z, parts) => {
    const b = new THREE.Group();
    b.position.set(x, y, z);
    const list = parts.flat(), mesh = new THREE.Mesh(mergeGeometries(list), material);
    let at = 0;
    for (const g of list) {
      const count = g.attributes.position.count;
      if (g.userData.paint in model.dye('#000000')) dyed.push({ colors: mesh.geometry.attributes.color, at, count, paint: g.userData.paint });
      at += count;
    }
    mesh.castShadow = mesh.receiveShadow = true;
    b.add(mesh);
    parent.add(b);
    return b;
  };

  const figure = model.build({ root, bone, tinted, ball, tube, block, few });
  const { hips, torso, head, armL, armR, legL, legR, action } = figure;

  // Soft contact shadow, which also shows where a jump will land
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d'), g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  g.addColorStop(0, 'rgba(0,0,0,1)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  blob.renderOrder = 5;

  let phase = 0, air = 0, squash = 0, lean = 0, fall = 0;
  const up = new THREE.Vector3(0, 0, 1);

  const setColor = (chosen) => {
    const dye = model.dye(chosen ?? model.dyed.color, !chosen), c = new THREE.Color();
    for (const { colors, at, count, paint } of dyed) {
      c.set(dye[paint]);
      for (let i = at; i < at + count; i++) colors.setXYZ(i, c.r, c.g, c.b);
      colors.needsUpdate = true;
    }
  };
  if (color) setColor(color);

  const hero = {
    root,
    blob,
    down: false, // knocked out: she falls on her back
    haste: 1, // how much faster than usual her bow, sword, slingshot or stars work
    // Which sword cut this is, while one is being made; 0 otherwise
    get cut() { return action.cutting ? action.cuts : 0; },
    setColor,
    dispose() {
      root.traverse((m) => m.geometry?.dispose());
      material.dispose();
      blob.geometry.dispose();
      blob.material.map.dispose();
      blob.material.dispose();
    },
    // Her own move: a shot with the bow, or a swing of the sword. Returns false if she is still busy.
    // `aim` is { yaw, rise }; `loose(nock, aim)` is called when an arrow leaves the string. With
    // `hold`, she keeps the bow drawn until `release` is called, as when following another player.
    // `fresh` is false while the button is simply still held from before.
    act: (aim, loose, hold = false, fresh = true) => action.begin(aim, loose, hold, fresh),
    aimAt: (yaw, rise) => action.aim && Object.assign(action.aim, { yaw, rise }),
    release: () => (action.hold = false),
    get busy() { return action.busy; },
    get aiming() { return Boolean(action.aiming); }, // turning to face where she is aiming
    get attacking() { return Boolean(action.attacking); }, // sword out: walking pace only
    setLamplight: (v, dt) => (lamplight.value += (v - lamplight.value) * Math.min(1, dt * 4)),
    update(dt, t, player) {
      const speed = player.speed;
      root.position.copy(player.visual);
      root.rotation.y = player.facing;
      fall += ((hero.down ? 1 : 0) - fall) * (1 - Math.exp(-dt * (hero.down ? 5 : 3)));
      root.rotation.x = -1.45 * fall * fall;
      root.position.y += 0.12 * fall;
      const walk = clamp(speed / 3, 0, 1), run = clamp((speed - 3.2) / 3, 0, 1);
      phase += dt * (speed < 0.1 ? 0 : 3.2 + speed * 1.28);
      air = lerp(air, player.grounded ? 0 : 1, 1 - Math.exp(-dt * 14));
      if (player.landed > 3) squash = Math.min(1, player.landed / 9);
      squash *= Math.exp(-dt * 9);
      lean = lerp(lean, player.turnRate * run * 0.07, 1 - Math.exp(-dt * 6));

      // The moves below turn joints freely, so start each frame from a clean slate.
      for (const b of [hips, torso, head, armL.upper, armL.lower, armR.upper, armR.lower]) b.rotation.set(0, 0, 0);

      const ground = 1 - air, rising = clamp(player.velocity.y / 6, -1, 1), breathe = Math.sin(t * 1.9);
      const swing = (0.48 * walk + 0.36 * run) * ground;
      const pose = (l, a, offset, side) => {
        const s = Math.sin(phase + offset), k = Math.cos(phase + offset);
        l.upper.rotation.x = -s * swing - 0.12 * run * ground - air * (side > 0 ? 0.95 : 0.15) - squash * 0.75;
        l.lower.rotation.x = (Math.max(0, k) * (0.75 * walk + 0.75 * run) + 0.06 * walk) * ground + air * (side > 0 ? 1.15 : 0.65) + squash * 1.35;
        a.upper.rotation.x = s * swing * 0.95 - air * (0.5 + rising * 0.7);
        a.upper.rotation.z = side * (0.11 + 0.02 * breathe + air * 0.65 + run * 0.08);
        a.lower.rotation.x = -0.18 - walk * 0.15 - run * 1.05 * ground - air * 0.4;
      };
      pose(legL, armL, 0, 1);
      pose(legR, armR, Math.PI, -1);
      hips.position.y = 0.9 + Math.abs(Math.cos(phase)) * (0.025 * walk + 0.045 * run) * ground - 0.03 * walk * ground - squash * 0.2;
      hips.rotation.y = Math.sin(phase) * 0.1 * walk * ground;
      hips.rotation.z = -lean;
      torso.rotation.x = 0.04 * walk + 0.17 * run + air * 0.08 + squash * 0.3;
      torso.rotation.y = -Math.sin(phase) * 0.2 * walk * ground;
      torso.scale.y = 1 + breathe * 0.006;
      head.rotation.x = -torso.rotation.x * 0.7;
      head.rotation.y = -torso.rotation.y * 0.6 + Math.sin(t * 0.6) * 0.14 * (1 - walk);
      figure.update({ t, phase, walk, run, air, ground, rising, squash }); // hair, clothes and kit
      action.update(dt * hero.haste, { t, walk, root });

      const height = Math.max(0, root.position.y - player.groundY);
      blob.position.set(root.position.x, player.groundY + 0.025, root.position.z);
      blob.quaternion.setFromUnitVectors(up, player.groundNormal);
      blob.scale.setScalar(1 + height * 0.35);
      blob.material.opacity = 0.42 / (1 + height * 1.6);
    },
  };
  return hero;
}
