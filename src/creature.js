import * as THREE from 'three';
import { clamp, lerp } from './noise.js';
import { createPips } from './bars.js';
import { SEASON } from './season.js';
import { ease, damp, jolt } from './creature-kit.js';
import { spring } from './creature-spring.js';
import { summer } from './creature-summer.js';
import { autumn } from './creature-autumn.js';
import { winter } from './creature-winter.js';
import { bunny } from './creature-bunny.js';
import { spiderling, broodmother, createWebs } from './creature-spider.js';

// Each season has its own animal: harmless by day, and at night something that hunts the player.
// Spring a fawn and a bunny, summer a bumblebee, autumn a squirrel, winter a snowman; their looks and
// ways are in creature-<season>.js and creature-bunny.js. This file changes them from one to the other, moves them, and shares them.
// Each belongs to one player: that player's game moves it and tells everyone else where it is.

export const KINDS = { spring, summer, autumn, winter, bunny, spiderling, broodmother }; // new kinds go at the end: they are shared by number
export const HERD_KINDS = Object.values(KINDS).filter((k) => !k.spider); // the ones that roam the island by day
const NAMES = Object.keys(KINDS);
export const KIND = KINDS[SEASON] ?? spring; // the season's own
export const SEASON_KINDS = SEASON === 'spring' ? [spring, bunny] : [KIND]; // all of the season's animals
// Night forms come in three sizes: bigger ones are tougher, quicker and redder.
export const TIERS = [
  { life: 3, size: 1, speed: 1, tint: null },
  { life: 4, size: 1.2, speed: 1.2, tint: [1, 0.72, 0.7] },
  { life: 5, size: 1.5, speed: 1.3, tint: [1, 0.42, 0.4] },
];
const pickTier = () => { const r = Math.random(); return r < 0.5 ? 0 : r < 0.8 ? 1 : 2; };
export const TRANSFORM = 3; // seconds to change from day to night form or back
const DIE = 3.2; // seconds from the killing blow until it has sunk away
const BURST = 0.42; // how far through the change it bursts apart

const turnTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

// --- Gore ---
// A burst of bits and, for the ones that bleed, a pool that slowly dries away. Left behind in the world.
const BITS = 44;
let bitShape;
function createGore({ bits: colours, pool: poolColour }) {
  bitShape ??= new THREE.TetrahedronGeometry(0.065);
  const mesh = new THREE.InstancedMesh(bitShape, new THREE.MeshStandardMaterial({ roughness: 0.35 }), BITS);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  const tones = colours.map((c) => new THREE.Color(c));
  for (let i = 0; i < BITS; i++) mesh.setColorAt(i, tones[i % tones.length]);
  const pool = new THREE.Mesh(new THREE.CircleGeometry(1, 20), new THREE.MeshStandardMaterial({ color: poolColour ?? '#000', roughness: 0.12, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }));
  pool.rotation.x = -Math.PI / 2;
  pool.renderOrder = 4;
  const bits = Array.from({ length: BITS }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), spin: new THREE.Euler(), size: 1 }));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  let age = Infinity, floor = 0;
  mesh.visible = pool.visible = false;
  return {
    objects: [mesh, pool],
    burst(at, ground) {
      age = 0;
      floor = ground;
      for (const b of bits) {
        const a = Math.random() * Math.PI * 2, out = 1 + Math.random() * 3.2;
        b.p.set(at.x + jolt(0.3), at.y, at.z + jolt(0.3));
        b.v.set(Math.sin(a) * out, 1.5 + Math.random() * 4, Math.cos(a) * out);
        b.spin.set(Math.random() * 6, Math.random() * 6, 0);
        b.size = 0.5 + Math.random() * 1.1;
      }
      pool.position.set(at.x, ground + 0.03, at.z);
    },
    update(dt) {
      if (age === Infinity) return;
      age += dt;
      const fade = 1 - clamp((age - 9) / 3, 0, 1);
      if (fade <= 0) { age = Infinity; mesh.visible = pool.visible = false; return; }
      mesh.visible = true;
      pool.visible = poolColour !== null;
      for (let i = 0; i < BITS; i++) {
        const b = bits[i];
        if (b.p.y > floor + 0.02) {
          b.v.y -= 9.8 * dt;
          b.p.addScaledVector(b.v, dt);
          b.spin.x += dt * 9;
          if (b.p.y <= floor + 0.02) { b.p.y = floor + 0.02; b.v.set(0, 0, 0); }
        }
        mesh.setMatrixAt(i, m.compose(b.p, q.setFromEuler(b.spin), sc.setScalar(b.size * fade)));
      }
      mesh.instanceMatrix.needsUpdate = true;
      pool.scale.setScalar(0.2 + 0.9 * ease(age / 1.5));
      pool.material.opacity = 0.85 * fade;
    },
    dispose() { mesh.material.dispose(); pool.geometry.dispose(); pool.material.dispose(); },
  };
}

// --- Snowballs ---
// `hits(p)` says whether a snowball at p has struck someone; it is checked as each one flies.
const GRAVITY = 9.8;
export function createSnowballs(scene, terrain) {
  const shape = new THREE.SphereGeometry(0.11, 10, 7), white = new THREE.MeshStandardMaterial({ color: '#f7fafd', roughness: 0.9 });
  const puff = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false });
  const list = [], puffs = [];
  const splat = (p) => {
    const m = new THREE.Mesh(shape, puff.clone());
    m.position.copy(p);
    scene.add(m);
    puffs.push({ m, age: 0 });
  };
  return {
    list,
    throw(from, velocity, hits = null) {
      const m = new THREE.Mesh(shape, white);
      m.castShadow = true;
      m.position.copy(from);
      scene.add(m);
      list.push({ m, v: velocity.clone(), hits, age: 0 });
    },
    update(dt) {
      for (const b of [...list]) {
        b.age += dt;
        b.v.y -= GRAVITY * dt;
        b.m.position.addScaledVector(b.v, dt);
        const p = b.m.position, struck = b.hits?.(p);
        if (struck || p.y < terrain.heightAt(p.x, p.z) || b.age > 4) {
          if (b.age <= 4) splat(p);
          scene.remove(b.m);
          list.splice(list.indexOf(b), 1);
        }
      }
      for (const f of [...puffs]) {
        f.age += dt;
        f.m.scale.setScalar(1 + f.age * 14);
        f.m.material.opacity = Math.max(0, 0.8 - f.age * 3);
        if (f.age > 0.27) { scene.remove(f.m); f.m.material.dispose(); puffs.splice(puffs.indexOf(f), 1); }
      }
    },
  };
}

// --- The model ---
export function createCreatureModel(kind = KIND, tier = 0) {
  const parts = kind.build(), { size, life, tint } = TIERS[tier];
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';
  root.add(parts.day, parts.night);
  if (tint) parts.nightMaterial.color.setRGB(...tint);
  const pips = createPips(life, '#e0463a'); // (the brood mother's are a bar on the screen instead)
  pips.sprite.position.y = kind.bar * size;
  root.add(pips.sprite);
  const gore = createGore(kind.gore), centre = new THREE.Vector3();
  const [tr, tg, tb] = kind.gore.tint;
  let lastForm = null;
  return {
    root, pips, extras: gore.objects,
    dispose() { parts.dispose(); pips.dispose(); gore.dispose(); },
    // `s`: speed, attack (seconds into one, or -1), hurt (seconds since last struck), dying (seconds,
    // or -1), form (0 by day, 1 by night, between while changing) and ground (the height under it)
    update(dt, s) {
      const { form, dying, hurt } = s;
      gore.update(dt);
      // Bursting apart, whichever way it is changing
      if (lastForm !== null && (lastForm < BURST) !== (form < BURST)) {
        gore.burst(centre.set(0, kind.burstAt, 0).applyMatrix4(root.matrixWorld), s.ground ?? root.position.y);
      }
      lastForm = form;
      const fit = clamp(form / BURST, 0, 1), c = fit * fit; // the day form's fit, up to the burst
      const rising = clamp((form - 0.36) / 0.64, 0, 1); // the night form unfolding from it
      const { day, night } = parts;
      day.visible = form < 0.44;
      night.visible = form > 0.36;
      pips.sprite.visible = dying < 0 && form > 0.99 && !kind.boss;

      if (day.visible) {
        // It shakes, swells and darkens.
        day.rotation.set(jolt(0.3 * c), jolt(0.3 * c), jolt(0.3 * c));
        day.scale.set(1 + c * 0.2 + jolt(0.15 * c), 1 + c * 0.35 + jolt(0.25 * c), 1 + c * 0.2);
        for (const m of parts.dayMaterials) {
          m.color.setRGB(lerp(1, tr, c), lerp(1, tg, c), lerp(1, tb, c));
          if (!kind.gore.plain) m.emissive.setRGB(0.06 * c, 0, 0);
        }
        parts.poseDay(dt, s, fit);
      }
      if (!night.visible) return;
      const wild = 1 - ease(rising);
      parts.poseNight(dt, s, wild);
      const flash = Math.max(0, 1 - hurt / 0.22);
      parts.nightMaterial.emissive.setRGB(0.55 * flash, 0.06 * flash, 0.03 * flash);
      // It grows in jerks from small and low; the eyes light last.
      const r = ease(rising);
      if (rising < 1) night.scale.set((0.35 + 0.65 * r) * size, Math.max(0.05, 0.2 + 0.8 * r + jolt(0.12 * wild)) * size, (0.35 + 0.65 * r) * size);
      else night.scale.setScalar(size);
      let light = rising < 1 ? clamp((rising - 0.8) / 0.2, 0, 1) : 1;
      if (dying >= 0) {
        const fall = ease(dying / 0.9);
        if (kind.fall) root.rotation[kind.fall] = fall * (kind.fall === 'z' ? 1.5 : 1.4);
        root.position.y += fall * 0.12 - Math.max(0, dying - 1.8) * 0.45 * size; // then sinks into the ground
        light *= 1 - ease(dying / 1.2);
      }
      for (const g of parts.glows) g.material.color.copy(g.color).multiplyScalar(light);
    },
  };
}

// The hit cylinder of a creature of this kind and size
const hitOf = (kind, tier) => {
  const { r, lo, hi } = kind.hit, { size } = TIERS[tier];
  return { r: r * size, lo: lo * size, hi: hi * size };
};

// Whether a creature's blow, aimed along `facing`, reaches someone
const bites = (c, who, lands, facing = c.facing) => {
  const dx = who.position.x - c.position.x, dz = who.position.z - c.position.z;
  return Math.hypot(dx, dz) < lands && Math.abs(who.position.y - c.position.y) < 1.5 * Math.max(1, c.size) && Math.abs(turnTo(facing, Math.atan2(dx, dz))) < 1.1;
};
// The brood mother's blow, worked out alike in every player's game from where she aims (`yaw`) and how
// far (`dist`): a bite if that is close, else a web spat at that spot. Each game asks only whether its
// own hero was caught, so everyone is hit once.
function broodStrike(c, yaw, dist, { prey, alive, webs, floorUnder, onHit, onWeb }) {
  const N = c.kind.night, sx = Math.sin(yaw), sz = Math.cos(yaw);
  if (dist < N.bites) {
    if (alive() && bites(c, prey, N.lands, yaw)) onHit(c);
    return;
  }
  const from = new THREE.Vector3(c.position.x + sx * 2.1, c.position.y + 2.05, c.position.z + sz * 2.1);
  const tx = c.position.x + sx * dist, tz = c.position.z + sz * dist;
  webs.fire(from, new THREE.Vector3(tx, floorUnder(tx, tz) + 1, tz), N.webs.speed, (p) => {
    if (!alive()) return false;
    const dy = p.y - prey.position.y;
    if (Math.hypot(p.x - prey.position.x, p.z - prey.position.z) < 0.6 && dy > -0.1 && dy < 2) { onWeb(c); return true; }
    return false;
  });
}

// --- The ones belonging to this player ---
// By day they wander (or stand still); by night they hunt `prey`, and `onHit(creature)` is called when
// a blow or a snowball lands. Spiders hunt anyone in `players()` (`prey` among them), but only blows
// that land on `prey` count here: the other players' games see to their own. `onWeb` is a web landing.
export function createHunters({ scene, terrain, colliders, prey, onHit, players = () => [prey], tunnels = null, onWeb = () => {} }) {
  const list = [];
  let nextId = 1, night = false;
  // Ids go round from 1 to 1999 (the server takes no bigger number), skipping any still in use.
  const freeId = () => {
    while (list.some((c) => c.id === nextId)) nextId = (nextId % 1999) + 1;
    const id = nextId;
    nextId = (nextId % 1999) + 1;
    return id;
  };
  const probe = new THREE.Vector3(), aim = new THREE.Vector3(), hand = new THREE.Vector3();
  const snowballs = createSnowballs(scene, terrain);
  const webs = createWebs(scene, (p) => terrain.inTunnel(p.x, p.y, p.z));
  let preyUp = true; // whether her hero is alive, for the spiders, which follow her even underground
  const strikes = { prey, alive: () => preyUp, webs, floorUnder: (x, z) => tunnels.floorUnder(x, z), onHit: (c) => onHit(c), onWeb: (c) => onWeb(c) };

  // `kind` defaults to the season's own, and `tier` to a random size.
  // `extra` adds to or overrides its starting state (the brood mother's hit points, a spiderling's way out).
  const spawn = ([x, z], form = night ? 1 : 0, kind = KIND, tier = kind.spider ? 0 : pickTier(), extra = {}) => {
    const model = createCreatureModel(kind, tier), T = TIERS[tier];
    const y = kind.spider ? tunnels.floorUnder(x, z) : terrain.heightAt(x, z) + (kind.fly ? kind.fly.day : 0);
    const c = {
      id: freeId(), kind, tier, model, root: model.root, hit: hitOf(kind, tier), size: T.size, pace: T.speed,
      position: new THREE.Vector3(x, y, z), facing: Math.random() * Math.PI * 2, speed: 0, fallSpeed: 0,
      hp: T.life, attack: -1, rest: 0, hurt: 9, dying: -1, detour: 0, detourFor: 0, check: { at: 0, x, z }, lastCut: -1, ground: y,
      form, wait: 0, roam: 0, roaming: false, heading: 0, dash: 0, dashing: false, cool: 1 + Math.random() * 2, bob: Math.random() * 10, zig: 1,
      // Only the night form can be fought; by day they can't be hurt.
      get alive() { return c.hp > 0 && c.dying < 0 && c.form >= 1; },
    };
    Object.assign(c, extra);
    scene.add(model.root, ...model.extras);
    list.push(c);
    return c;
  };
  const remove = (c) => {
    scene.remove(c.root, ...c.model.extras);
    c.model.dispose();
    list.splice(list.indexOf(c), 1);
  };
  const hurt = (c, n) => {
    if (!c || !c.alive) return;
    c.hp = Math.max(0, c.hp - n);
    c.hurt = 0;
    c.model.pips.set(c.hp);
    // A hit spoils its swing, except the brood mother's: she shrugs off blows and keeps on fighting.
    if (!c.kind.boss && c.attack >= 0 && c.attack < c.kind.night.wind) c.attack = -1;
    if (c.hp === 0) { c.dying = 0; c.attack = -1; }
  };

  // Moves it a step, sliding along walls; false if the ground ahead is sea it won't cross.
  const stepTo = (c, heading, distance) => {
    const flies = c.kind.fly;
    probe.copy(c.position);
    probe.x += Math.sin(heading) * distance;
    probe.z += Math.cos(heading) * distance;
    if (terrain.heightAt(probe.x, probe.z) < (c.form < 1 ? 0.3 : flies ? -50 : -0.25)) return false;
    if (flies) probe.y -= 0.5;
    colliders.resolve(probe, 0.36 * c.size, flies ? 1 : 1.9);
    c.position.x = probe.x;
    c.position.z = probe.z;
    return true;
  };

  // A snowball thrown to land where she will be, give or take
  const throwAt = (c) => {
    const t = c.kind.night.throws;
    hand.set(...t.hand).multiplyScalar(c.size).applyAxisAngle(probe.set(0, 1, 0), c.facing).add(c.position);
    aim.copy(prey.position);
    aim.y += 1.1;
    const flat = Math.hypot(aim.x - hand.x, aim.z - hand.z);
    aim.addScaledVector(prey.velocity, (flat / t.speed) * 0.7);
    aim.x += jolt(2.2); // not every one finds her, even standing still
    aim.z += jolt(2.2);
    const dx = aim.x - hand.x, dz = aim.z - hand.z, d = Math.hypot(dx, dz), h = aim.y - hand.y, v = t.speed;
    const root = v ** 4 - GRAVITY * (GRAVITY * d * d + 2 * h * v * v);
    const angle = root < 0 ? Math.PI / 4 : Math.atan((v * v - Math.sqrt(root)) / (GRAVITY * d));
    const velocity = new THREE.Vector3((dx / d) * Math.cos(angle) * v, Math.sin(angle) * v, (dz / d) * Math.cos(angle) * v);
    snowballs.throw(hand, velocity, (p) => {
      const dy = p.y - prey.position.y;
      if (Math.hypot(p.x - prey.position.x, p.z - prey.position.z) < 0.45 && dy > 0 && dy < 1.9) { onHit(c); return true; }
      return false;
    });
  };

  // A leap: it springs at the end of its crouch for where she will be, and lands a little short of it.
  const leap = (c, before) => {
    const N = c.kind.night, L = N.leaps;
    if (before < N.wind && c.attack >= N.wind) {
      const flight = N.strike - N.wind;
      aim.copy(prey.position).addScaledVector(prey.velocity, flight * 0.5);
      let dx = aim.x - c.position.x, dz = aim.z - c.position.z;
      const d = Math.hypot(dx, dz) || 1, most = L.range * c.size * 1.15, go = Math.max(0, Math.min(d, most) - 0.6 * c.size) / d;
      dx *= go;
      dz *= go;
      const x1 = c.position.x + dx, z1 = c.position.z + dz;
      c.leap = { x0: c.position.x, y0: c.position.y, z0: c.position.z, x1, z1, y1: Math.max(terrain.heightAt(x1, z1), -0.2) };
      c.airborne = true;
    }
    if (!c.airborne) return;
    const k = clamp((c.attack - N.wind) / (N.strike - N.wind), 0, 1), j = c.leap;
    c.position.set(lerp(j.x0, j.x1, k), lerp(j.y0, j.y1, k) + 4 * L.arc * c.size * k * (1 - k), lerp(j.z0, j.z1, k));
    if (k >= 1) {
      c.airborne = false;
      probe.copy(c.position);
      colliders.resolve(probe, 0.36 * c.size, 1.9);
      c.position.x = probe.x;
      c.position.z = probe.z;
    }
  };

  // `target` is who it goes after: her hero unless a spider has picked someone else.
  const hunt = (c, dt, preyAlive, target = prey) => {
    const K = c.kind, N = K.night, reach = N.reach * c.size, lands = N.lands * c.size;
    const dx = target.position.x - c.position.x, dz = target.position.z - c.position.z;
    const dy = target.position.y - (K.fly ? c.position.y - 1.3 : c.position.y);
    const far = Math.hypot(dx, dz), toward = Math.atan2(dx, dz);
    c.rest -= dt;
    c.cool -= dt;
    if (c.attack >= 0) {
      const before = c.attack;
      c.attack += dt;
      c.facing += turnTo(c.facing, toward) * damp(c.attack < N.wind ? 6 : 1, dt);
      if (N.leaps) leap(c, before);
      if (before < N.strike && c.attack >= N.strike) {
        if (K.spider) { if (preyUp && bites(c, prey, lands)) onHit(c); } // whoever it was after, it bites her if she is there
        else if (preyAlive) {
          const close = far < lands && Math.abs(dy) < 1.5 * c.size && Math.abs(turnTo(c.facing, toward)) < 1.1;
          if (close) onHit(c);
          else if (N.throws) throwAt(c);
        }
      }
      if (c.attack >= N.end) { c.attack = -1; c.rest = N.rest; }
      return 0;
    }
    if (!preyAlive) { c.facing += turnTo(c.facing, toward) * damp(3, dt); return 0; }
    if (N.leaps && far < N.leaps.range * c.size && Math.abs(dy) < 3 && c.cool <= 0 && c.rest <= 0 && c.hurt > 0.3) {
      c.attack = 0;
      c.cool = N.leaps.every * (0.8 + Math.random() * 0.4);
      return 0;
    }
    if (far < reach && Math.abs(dy) < 1.5 * c.size && c.rest <= 0 && c.hurt > 0.3) { c.attack = 0; return 0; }
    if (N.throws && far < N.throws.range && c.cool <= 0 && c.hurt > 0.3) {
      c.attack = 0;
      c.cool = N.throws.every * (0.8 + Math.random() * 0.4);
      return 0;
    }
    if (far < (N.throws ? N.throws.keep : 1.25 * c.size) || c.hurt < 0.35) { c.facing += turnTo(c.facing, toward) * damp(3, dt); return 0; }
    // Scuttlers dash, then freeze for a moment.
    if (N.scuttle) {
      if ((c.dash -= dt) <= 0) {
        c.dashing = !c.dashing;
        const [dash, least, most] = N.scuttle;
        c.dash = c.dashing ? dash * (0.8 + Math.random() * 0.4) : least + Math.random() * (most - least);
        if (c.dashing) c.zig = c.zig > 0 ? -1 : 1; // zig, then zag
      }
      if (!c.dashing) { c.facing += turnTo(c.facing, toward) * damp(6, dt); return 0; }
    }
    // Head straight for her, or round whatever is in the way.
    let heading = toward;
    if (N.zigzag && far > 4) heading += c.zig * N.zigzag;
    if (c.detourFor > 0) { c.detourFor -= dt; heading += c.detour; }
    c.facing += turnTo(c.facing, heading) * damp(N.scuttle ? 9 : 3.2, dt);
    const want = N.speed * c.pace * clamp(1 - Math.abs(turnTo(c.facing, heading)) / 1.6, 0.25, 1);
    stepTo(c, c.facing, want * dt);
    // Every half second, see if it is getting anywhere.
    if ((c.check.at += dt) > 0.5) {
      const went = Math.hypot(c.position.x - c.check.x, c.position.z - c.check.z);
      if (went < want * 0.5 * 0.35 && c.detourFor <= 0) {
        c.detour = (Math.random() < 0.5 ? -1 : 1) * (1.1 + Math.random() * 0.6);
        c.detourFor = 1.2 + Math.random() * 1.4;
      }
      Object.assign(c.check, { at: 0, x: c.position.x, z: c.position.z });
    }
    return want;
  };
  // --- Spiders ---
  const SIGHT = 12, LITTLE = 16, HATCH = 5;
  // A spiderling makes its way along its passage and out of the door, going for anyone it sees on the
  // way; once outside it hunts one of the players, picked at random, like any other creature.
  const skitter = (c, dt) => {
    const all = players().filter((p) => p.alive);
    if (!c.outside) {
      let best = null, nearest = SIGHT;
      for (const p of all) {
        const d = p.position.distanceTo(c.position);
        if (d < nearest && Math.abs(p.position.y - c.position.y) < 3 && tunnels.contains(p.position)) { nearest = d; best = p; }
      }
      if (best || c.attack >= 0) {
        if (best) c.target = best;
        c.chasing = true;
        return hunt(c, dt, !!best, c.target ?? prey);
      }
      if (c.chasing) { // lost them: back to the nearest point of its way out, and on from there
        c.chasing = false;
        let d = Infinity;
        c.route.forEach((w, i) => { const e = w.distanceTo(c.position); if (e < d) { d = e; c.leg = i; } });
      }
      const way = c.route[c.leg], heading = Math.atan2(way.x - c.position.x, way.z - c.position.z);
      c.facing += turnTo(c.facing, heading) * damp(9, dt);
      const want = c.kind.night.speed * clamp(1 - Math.abs(turnTo(c.facing, heading)) / 1.6, 0.25, 1);
      stepTo(c, c.facing, want * dt);
      if (Math.hypot(way.x - c.position.x, way.z - c.position.z) < 0.8 && ++c.leg >= c.route.length) c.outside = true;
      return want;
    }
    if (!c.target?.alive || (c.retarget -= dt) <= 0) {
      c.target = all.length ? all[Math.floor(Math.random() * all.length)] : null;
      c.retarget = 10 + Math.random() * 10;
    }
    return c.target ? hunt(c, dt, true, c.target) : 0;
  };
  // A spiderling hatches beside the brood mother, on the side of the passage it will take.
  const hatchFrom = (c) => {
    if (!tunnels?.routes.length || list.filter((k) => k.kind === spiderling && k.dying < 0).length >= LITTLE) return;
    const route = tunnels.routes[Math.floor(Math.random() * tunnels.routes.length)], a = Math.atan2(route[0].x - c.position.x, route[0].z - c.position.z);
    spawn([c.position.x + Math.sin(a) * 2.7, c.position.z + Math.cos(a) * 2.7], 1, spiderling, 0, { route, leg: 0, outside: false, retarget: 0, facing: a });
  };
  // The brood mother stays in the middle of the chamber, turning to face whoever is nearest down in the
  // tunnels: she bites them if they are close, and otherwise spits a web where they are heading.
  const brood = (c, dt) => {
    const N = c.kind.night;
    c.rest -= dt;
    if ((c.hatch -= dt) <= 0) { c.hatch = HATCH; hatchFrom(c); }
    if (c.attack >= 0) {
      const before = c.attack;
      c.attack += dt;
      c.facing += turnTo(c.facing, c.aimYaw) * damp(9, dt);
      if (before < N.strike && c.attack >= N.strike) broodStrike(c, c.aimYaw, c.aimDist, strikes);
      if (c.attack >= N.end) { c.attack = -1; c.rest = N.rest * (0.8 + Math.random() * 0.5); }
      return 0;
    }
    let best = null, nearest = N.webs.range;
    for (const p of players()) {
      if (!p.alive || !tunnels.contains(p.position)) continue;
      const d = Math.hypot(p.position.x - c.position.x, p.position.z - c.position.z);
      if (d < nearest) { nearest = d; best = p; }
    }
    if (!best) { c.facing += dt * 0.12; return 0; }
    c.facing += turnTo(c.facing, Math.atan2(best.position.x - c.position.x, best.position.z - c.position.z)) * damp(2, dt);
    if (c.rest <= 0) {
      const lead = nearest < N.bites ? 0 : (nearest / N.webs.speed + N.strike) * 0.6;
      aim.copy(best.position).addScaledVector(best.velocity, lead);
      c.aimYaw = Math.atan2(aim.x - c.position.x, aim.z - c.position.z);
      c.aimDist = Math.min(Math.hypot(aim.x - c.position.x, aim.z - c.position.z), N.webs.range + 4);
      c.attack = 0;
    }
    return 0;
  };

  // Goes one way for a while, stops, then picks another way. Hoppers go in short bounds.
  const wander = (c, dt) => {
    const D = c.kind.day;
    if (D.still) return 0;
    if ((c.roam -= dt) <= 0) {
      c.roaming = !c.roaming;
      c.roam = c.roaming ? (D.hops ? 0.4 + Math.random() * 0.5 : 3 + Math.random() * 6) : (D.hops ? 0.5 : 2) + Math.random() * 4;
      if (c.roaming) c.heading = c.facing + jolt(2.4);
    }
    if (!c.roaming) return 0;
    c.facing += turnTo(c.facing, c.heading) * damp(D.hops ? 8 : 2, dt);
    if (!stepTo(c, c.facing, D.speed * dt)) c.heading = c.facing + Math.PI + jolt(1); // the shore: turn back
    else if ((c.check.at += dt) > 1) {
      if (Math.hypot(c.position.x - c.check.x, c.position.z - c.check.z) < D.speed * 0.2) c.heading = c.facing + (Math.random() < 0.5 ? 1.6 : -1.6);
      Object.assign(c.check, { at: 0, x: c.position.x, z: c.position.z });
    }
    return D.speed;
  };

  // `preyAlive`: whether her hero can be hunted (not when hidden underground); `up`: whether she is alive at all.
  const update = (dt, preyAlive, up = preyAlive) => {
    preyUp = up;
    snowballs.update(dt);
    webs.update(dt);
    for (const c of [...list]) {
      const K = c.kind;
      c.hurt += dt;
      if (c.dying >= 0) {
        c.dying += dt;
        c.speed = 0;
        if (c.dying > DIE) { remove(c); continue; }
      } else {
        // Each changes in its own moment after nightfall or dawn.
        const goal = night || K.spider ? 1 : 0;
        let want = 0;
        if (c.form !== goal && (c.wait -= dt) <= 0) {
          c.form = clamp(c.form + Math.sign(goal - c.form) * (dt / TRANSFORM), 0, 1);
          c.attack = -1;
        } else if (c.form === 1) want = K.boss ? brood(c, dt) : K.spider ? skitter(c, dt) : hunt(c, dt, preyAlive);
        else if (c.form === 0) want = wander(c, dt);
        c.speed += (want - c.speed) * damp(K.night.scuttle ? 20 : 8, dt);
      }
      if (c.airborne && (c.attack < 0 || c.dying >= 0)) c.airborne = false; // brought down mid-leap
      const land = K.spider ? terrain.floorAt(c.position.x, c.position.z, c.position.y + 0.3) : terrain.heightAt(c.position.x, c.position.z);
      const ground = colliders.groundUnder(c.position, 0.36, Math.max(land, K.fly ? 0 : -50));
      c.ground = ground;
      if (c.airborne) { /* in the air on a leap */ }
      else if (K.fly && c.dying < 0) {
        // Flies about at a height, and by night at her head height
        c.bob += dt;
        const height = c.form >= 1 ? Math.max(ground + 0.5 * c.size, prey.position.y + K.fly.night) : ground + K.fly.day + Math.sin(c.bob * 0.9) * 0.35;
        c.position.y += (height - c.position.y) * damp(c.form >= 1 ? 3 : 1.5, dt);
        c.position.y = Math.max(c.position.y, ground + 0.35 * c.size);
      } else if (ground >= c.position.y - 0.3) { c.position.y = ground; c.fallSpeed = 0; } // steps up and down
      else {
        c.fallSpeed += 19 * dt;
        c.position.y = Math.max(ground, c.position.y - c.fallSpeed * dt);
      }
      c.root.position.copy(c.position);
      c.root.rotation.y = c.facing;
      c.root.updateMatrixWorld();
      c.model.update(dt, c);
    }
  };

  return {
    list, spawn, update, remove, snowballs, webs,
    // The brood mother, woken in the middle of the chamber on the `nights`th night with `hp` hit points
    spawnBoss: (hp, nights) => tunnels?.centre && spawn([tunnels.centre.x, tunnels.centre.z], 1, broodmother, 0, { hp, most: hp, nights, rest: 2, hatch: 2, aimYaw: 0, aimDist: 0, facing: Math.random() * 6 }),
    get night() { return night; },
    // Nightfall or dawn: each one changes after its own short wait.
    setNight(dark) {
      if (dark === night) return;
      night = dark;
      for (const c of list) c.wait = Math.random() * 4;
      // Spiders can't bear the day: at dawn they curl up and die (and earn nobody a point).
      if (!dark) for (const c of list) if (c.kind.spider && c.dying < 0) Object.assign(c, { hp: 0, dying: 0, attack: -1 });
    },
    hurt: (id, n) => hurt(list.find((c) => c.id === id), n),
    hurtCreature: hurt,
    clear: () => { [...list].forEach(remove); webs.clear(); },
    // What the other players need to draw them: id, x, y, z, facing, speed, attack, hit points, dying,
    // form, size (0-2) and kind (by number)
    // (The brood mother sends where she aims while she spits, in place of her facing and speed, and how
    // many nights it has been in place of her size.)
    shared: () => list.map((c) => {
      const aiming = c.kind.boss && c.attack >= 0;
      return [c.id, ...[c.position.x, c.position.y, c.position.z, aiming ? c.aimYaw : c.facing].map((n) => Number(n.toFixed(2))),
        Number((aiming ? c.aimDist : c.speed).toFixed(2)), Number(c.attack.toFixed(2)), c.hp, Number(c.dying.toFixed(2)), Number(c.form.toFixed(3)),
        c.kind.boss ? Math.min(c.nights, 1999) : c.tier, NAMES.indexOf(c.kind.name)];
    }),
  };
}

// --- Other players' creatures, drawn from what their games send ---
// Spiders hunt everyone, so this game watches theirs for blows that land on its own hero, `prey`:
// `onHit(creature)` for a bite, `onWeb` for a web. `alive()` says whether she can be hurt.
export function createStrangers(scene, terrain, { prey = null, alive = () => false, onHit = () => {}, onWeb = () => {}, floorUnder = (x, z) => terrain.heightAt(x, z) } = {}) {
  const list = new Map(); // `${owner}:${id}` -> view
  const snowballs = createSnowballs(scene, terrain), hand = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const webs = createWebs(scene, (p) => terrain.inTunnel(p.x, p.y, p.z));
  const strikes = { prey, alive, webs, floorUnder, onHit, onWeb };
  const remove = (v) => {
    scene.remove(v.root, ...v.model.extras);
    v.model.dispose();
    list.delete(v.key);
  };
  return {
    list,
    // The full list of one player's creatures
    set(owner, rows) {
      const seen = new Set();
      for (const [id, x, y, z, facing, speed, attack, hp, dying, form, t, k] of rows) {
        const key = `${owner}:${id}`, kind = KINDS[NAMES[k]] ?? KIND, tier = !kind.boss && TIERS[t] ? t : 0;
        seen.add(key);
        let v = list.get(key);
        if (!v) {
          const model = createCreatureModel(kind, tier);
          v = { key, owner, id, kind, tier, model, root: model.root, hit: hitOf(kind, tier), size: TIERS[tier].size, position: new THREE.Vector3(x, y, z), target: new THREE.Vector3(), facing, aim: facing, speed: 0, attack: -1, hp, dying: -1, hurt: 9, lastCut: -1, form, goal: form,
            get alive() { return v.hp > 0 && v.dying < 0 && v.form >= 0.999 && !v.finished; } };
          scene.add(model.root, ...model.extras);
          list.set(key, v);
        }
        v.target.set(x, y, z);
        v.aim = facing;
        v.speed = speed;
        v.goal = form;
        if (attack < 0 || v.attack < 0 || Math.abs(attack - v.attack) > 0.25) v.attack = attack;
        if (hp < v.hp) v.hurt = 0;
        v.hp = hp;
        v.model.pips.set(hp);
        if (kind.boss) { v.nights = t; v.most = Math.max(v.most ?? 0, hp); }
        if (dying >= 0 && v.dying < 0) v.dying = dying;
      }
      for (const v of [...list.values()]) if (v.owner === owner && !seen.has(v.key) && v.dying < 0) remove(v);
    },
    forget(owner) { for (const v of [...list.values()]) if (v.owner === owner) remove(v); },
    clear() { [...list.values()].forEach(remove); webs.clear(); },
    update(dt) {
      snowballs.update(dt);
      webs.update(dt);
      for (const v of [...list.values()]) {
        const N = v.kind.night;
        v.hurt += dt;
        if (v.dying >= 0 && (v.dying += dt) > DIE) { remove(v); continue; }
        if (v.attack >= 0) {
          const before = v.attack;
          v.attack += dt;
          // A snowball for show, flung the way it faces; only the thrower's own game can hurt anyone.
          if (N.throws && before < N.strike && v.attack >= N.strike) {
            hand.set(...N.throws.hand).multiplyScalar(v.size).applyAxisAngle(up, v.facing).add(v.position);
            snowballs.throw(hand, new THREE.Vector3(Math.sin(v.facing) * 13, 4, Math.cos(v.facing) * 13));
          }
          // A spider's blow, which may land on her
          if (before < N.strike && v.attack >= N.strike) {
            if (v.kind.boss) broodStrike(v, v.aim, v.speed, strikes);
            else if (v.kind.spider && prey && alive() && bites(v, prey, N.lands * v.size)) onHit(v);
          }
          if (v.attack >= N.end) v.attack = -1;
        }
        // Glide along between updates, and change form at the same steady pace.
        v.form = Math.abs(v.goal - v.form) > 0.3 ? v.goal : v.form + clamp(v.goal - v.form, -dt / TRANSFORM, dt / TRANSFORM);
        if (v.position.distanceTo(v.target) > 6) v.position.copy(v.target);
        else v.position.lerp(v.target, damp(8, dt));
        v.facing += turnTo(v.facing, v.aim) * damp(8, dt);
        v.ground = v.kind.fly ? terrain.heightAt(v.position.x, v.position.z) : v.position.y;
        v.root.position.copy(v.position);
        v.root.rotation.y = v.facing;
        v.root.updateMatrixWorld();
        v.model.update(dt, v);
      }
    },
  };
}
