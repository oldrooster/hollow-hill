import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// --- Powerups ---
// Through the night, bolts of light strike the island every so often and leave a powerup where they
// land. It waits there, turning in a column of its own light, until someone walks into it or dawn comes.
// The first five last a minute; a heart and a shield are kept until used.

export const POWERS = [
  { key: 'speed', name: 'Speed boost', color: '#3fe8c4', time: 60, says: 'twice as fast for 60 seconds',
    icon: 'M2 5h4l7 7-7 7H2l7-7zm9 0h4l7 7-7 7h-4l7-7z' },
  { key: 'strength', name: 'Stronger hits', color: '#ff5236', time: 60, says: 'double damage for 60 seconds',
    icon: 'M20.5 2 22 3.5l-9.6 11.2 1.8 1.8-1.5 1.5-1.6-1.6L6.6 21l1 1-1.4 1.4-4.6-4.6L3 17.4l1 1 4.6-4.5L7 12.3l1.5-1.5 1.8 1.8z' },
  { key: 'swift', name: 'Swift weapons', color: '#ffe23a', time: 60, says: 'weapons twice as fast for 60 seconds',
    icon: 'M14 1 4 14h6.5L9 23l11-14h-6.8z' },
  { key: 'fire', name: 'Fire trail', color: '#ff8a1a', time: 60, says: 'a trail of fire for 60 seconds',
    icon: 'M12 1c1.2 4.4 7 6.6 7 13.2A7 7 0 0 1 5 14.2C5 10.8 7 8.6 8.2 6.8c.3 2.4 1.4 3.6 2.6 3.8C10.4 7 10.6 4 12 1z' },
  { key: 'invulnerable', name: 'Invulnerable', color: '#ffe9a0', time: 60, says: 'nothing can hurt you for 60 seconds',
    icon: 'M12 1.5l3.1 6.9 7.4.7-5.6 5 1.7 7.4L12 17.6l-6.6 3.9 1.7-7.4-5.6-5 7.4-.7z' },
  { key: 'heart', name: 'Extra heart', color: '#ff4d6d', time: 0, says: '+1 heart',
    icon: 'M12 21.5s-8-4.9-10.2-9.9C.2 8.1 2.2 4 6.3 4c2.4 0 4.2 1.4 5.7 3.4C13.5 5.4 15.3 4 17.7 4c4.1 0 6.1 4.1 4.5 7.6C20 16.6 12 21.5 12 21.5z' },
  { key: 'shield', name: 'Shield', color: '#6fb4ff', time: 0, says: 'blocks the next hit',
    icon: 'M12 1.5 3.5 4.8v6.4c0 5.4 3.6 9.9 8.5 11.3 4.9-1.4 8.5-5.9 8.5-11.3V4.8z' },
];
export const TIMED = POWERS.filter((p) => p.time > 0);
export const MOST_SHIELDS = 3, MOST_HEARTS = 7;

// The icon on a glowing disc, drawn once for each kind; also used on the screen.
const icons = new Map();
export function iconCanvas(kind, size = 128) {
  const key = `${kind}:${size}`;
  if (icons.has(key)) return icons.get(key);
  const p = POWERS[kind], c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d'), h = size / 2;
  const glow = ctx.createRadialGradient(h, h, 0, h, h, h);
  glow.addColorStop(0, p.color);
  glow.addColorStop(0.55, `${p.color}cc`);
  glow.addColorStop(0.78, `${p.color}33`);
  glow.addColorStop(1, `${p.color}00`);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);
  ctx.beginPath();
  ctx.arc(h, h, size * 0.36, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(28,18,10,.78)';
  ctx.fill();
  ctx.lineWidth = size * 0.035;
  ctx.strokeStyle = '#fff6e0';
  ctx.stroke();
  ctx.save();
  ctx.translate(h - size * 0.21, h - size * 0.21);
  ctx.scale(size * 0.42 / 24, size * 0.42 / 24);
  ctx.fillStyle = p.color;
  ctx.shadowColor = p.color;
  ctx.shadowBlur = 6;
  ctx.fill(new Path2D(p.icon));
  ctx.restore();
  icons.set(key, c);
  return c;
}

const texture = (canvas) => {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};
// A soft round glow, white, to be tinted
const softDot = () => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d'), g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.3, 'rgba(255,255,255,.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return texture(c);
};
// Bright at the foot and fading out upwards, for the columns of light
const fadeUp = () => {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 128;
  const ctx = c.getContext('2d'), g = ctx.createLinearGradient(0, 128, 0, 0);
  g.addColorStop(0, 'rgba(255,255,255,.9)');
  g.addColorStop(0.15, 'rgba(255,255,255,.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 128);
  return texture(c);
};
// A tongue of flame
const flameTexture = () => {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const ctx = c.getContext('2d');
  const tongue = (w, top, colour) => {
    ctx.beginPath();
    ctx.moveTo(32, top);
    ctx.bezierCurveTo(32 + w * 0.2, top + 30, 32 + w, 70, 32 + w * 0.8, 100);
    ctx.bezierCurveTo(32 + w * 0.6, 124, 32 - w * 0.6, 124, 32 - w * 0.8, 100);
    ctx.bezierCurveTo(32 - w, 70, 32 - w * 0.2, top + 30, 32, top);
    ctx.fillStyle = colour;
    ctx.fill();
  };
  ctx.filter = 'blur(3px)';
  tongue(28, 4, 'rgba(255,70,10,.85)');
  tongue(20, 26, 'rgba(255,150,30,.95)');
  tongue(11, 56, 'rgba(255,240,170,1)');
  return texture(c);
};

const additive = (options) => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, ...options });
const UP = new THREE.Vector3(0, 1, 0);

// `heightAt(x, z)`: the ground to strike. `onTake(power)` is called when the hero walks into one.
export function createPowerups(scene, heightAt) {
  const dot = softDot(), column = fadeUp();
  const ringGeo = new THREE.RingGeometry(0.55, 0.75, 40).rotateX(-Math.PI / 2);
  const pillarGeo = new THREE.CylinderGeometry(0.2, 0.2, 36, 10, 1, true).translate(0, 18, 0);
  const haloGeo = new THREE.TorusGeometry(0.5, 0.035, 6, 36);
  const looks = POWERS.map((p, i) => ({
    icon: new THREE.SpriteMaterial({ map: texture(iconCanvas(i)), transparent: true, depthWrite: false, fog: false }),
    glow: new THREE.SpriteMaterial({ map: dot, color: p.color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
    ring: additive({ color: p.color, opacity: 0.7, side: THREE.DoubleSide }),
    pillar: additive({ map: column, color: p.color, opacity: 0.32, side: THREE.DoubleSide }),
    halo: additive({ color: p.color, opacity: 0.9 }),
  }));

  const lying = new Map(); // id -> powerup on the ground
  const bolts = [], bursts = [];
  let flash = 0;

  // The bolt itself: a jagged line of light from high above down to the ground, in two layers.
  const boltMaterials = [additive({ color: '#ffffff', opacity: 1 }), additive({ color: '#8fc8ff', opacity: 0.45 })];
  const strikeDown = (x, y, z) => {
    const points = [];
    let px = x + (Math.random() - 0.5) * 14, pz = z + (Math.random() - 0.5) * 14;
    const top = y + 90, steps = 14;
    for (let i = 0; i <= steps; i++) {
      const k = i / steps, wander = 7 * (1 - k * 0.8);
      px += (x - px) * (k * 0.6) + (Math.random() - 0.5) * wander;
      pz += (z - pz) * (k * 0.6) + (Math.random() - 0.5) * wander;
      points.push(new THREE.Vector3(i === steps ? x : px, top - (top - y) * k, i === steps ? z : pz));
    }
    const layer = (r) => mergeGeometries(points.slice(1).map((b, i) => {
      const a = points[i], len = a.distanceTo(b);
      const g = new THREE.CylinderGeometry(r, r, len, 5, 1, true);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, b.clone().sub(a).normalize()));
      return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    }));
    const meshes = [layer(0.16), layer(0.8)].map((g, i) => {
      const m = new THREE.Mesh(g, boltMaterials[i].clone());
      m.renderOrder = 15;
      scene.add(m);
      return m;
    });
    const splash = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: '#cfe6ff', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    splash.position.set(x, y + 0.6, z);
    scene.add(splash);
    bolts.push({ meshes, splash, age: 0 });
    flash = 1;
  };

  const place = (id, kind, x, z) => {
    if (lying.has(id) || !POWERS[kind]) return;
    const y = heightAt(x, z), look = looks[kind], group = new THREE.Group();
    group.position.set(x, y, z);
    const glow = new THREE.Sprite(look.glow);
    glow.scale.setScalar(1.9);
    const icon = new THREE.Sprite(look.icon);
    icon.scale.setScalar(0.85);
    const halo = new THREE.Mesh(haloGeo, look.halo), ring = new THREE.Mesh(ringGeo, look.ring), pillar = new THREE.Mesh(pillarGeo, look.pillar);
    ring.position.y = 0.04;
    for (const m of [glow, icon, halo, ring, pillar]) m.renderOrder = 14;
    group.add(pillar, ring, glow, halo, icon);
    group.scale.setScalar(0.001);
    scene.add(group);
    lying.set(id, { id, kind, group, glow, icon, halo, ring, age: Math.random() * 6, grown: 0 });
  };
  const lift = (id) => {
    const p = lying.get(id);
    if (!p) return null;
    scene.remove(p.group);
    lying.delete(id);
    return p;
  };

  // Sparks that fly up and out where one is taken
  const burst = (at, color) => {
    const n = 28, pos = new Float32Array(n * 3), vel = [];
    for (let i = 0; i < n; i++) {
      pos.set([at.x, at.y + 1, at.z], i * 3);
      const a = Math.random() * Math.PI * 2, s = 1.5 + Math.random() * 3;
      vel.push(new THREE.Vector3(Math.cos(a) * s, 2 + Math.random() * 4, Math.sin(a) * s));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const points = new THREE.Points(g, new THREE.PointsMaterial({ map: dot, color, size: 0.35, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    const ring = new THREE.Mesh(ringGeo, additive({ color, opacity: 0.9, side: THREE.DoubleSide }));
    ring.position.set(at.x, at.y + 0.1, at.z);
    points.renderOrder = ring.renderOrder = 15;
    scene.add(points, ring);
    bursts.push({ points, ring, vel, age: 0 });
  };

  return {
    get count() { return lying.size; },
    get flash() { return flash; },
    ids: () => [...lying.values()].map(({ id, kind, group }) => [id, kind, group.position.x, group.position.z]),
    // A bolt comes down and leaves a powerup of `kind`; `quiet` skips the bolt, for one already lying there.
    strike(id, kind, x, z, quiet = false) {
      if (lying.has(id)) return;
      if (!quiet) strikeDown(x, heightAt(x, z), z);
      place(id, kind, x, z);
    },
    remove: (id) => lift(id),
    clear() { for (const id of [...lying.keys()]) lift(id); },
    // Returns the powerup the hero walked into, if any, now gone from the ground.
    update(dt, hero) {
      flash = Math.max(0, flash - dt * 4);
      for (const b of [...bolts]) {
        b.age += dt;
        const on = b.age < 0.08 || (b.age > 0.14 && b.age < 0.22) || (b.age > 0.3 && b.age < 0.36); // it flickers
        const fade = Math.max(0, 1 - b.age / 0.55);
        b.meshes.forEach((m, i) => (m.material.opacity = (on ? 1 : 0.35) * fade * (i ? 0.45 : 1)));
        b.splash.scale.setScalar(3 + b.age * 14);
        b.splash.material.opacity = fade;
        if (b.age > 0.55) {
          for (const m of b.meshes) { scene.remove(m); m.geometry.dispose(); m.material.dispose(); }
          scene.remove(b.splash);
          b.splash.material.dispose();
          bolts.splice(bolts.indexOf(b), 1);
        }
      }
      for (const s of [...bursts]) {
        s.age += dt;
        const p = s.points.geometry.attributes.position;
        s.vel.forEach((v, i) => {
          v.y -= 6 * dt;
          p.setXYZ(i, p.getX(i) + v.x * dt, p.getY(i) + v.y * dt, p.getZ(i) + v.z * dt);
        });
        p.needsUpdate = true;
        s.points.material.opacity = Math.max(0, 1 - s.age / 0.9);
        s.ring.scale.setScalar(1 + s.age * 5);
        s.ring.material.opacity = Math.max(0, 0.9 - s.age);
        if (s.age > 0.9) {
          scene.remove(s.points, s.ring);
          s.points.geometry.dispose();
          s.points.material.dispose();
          s.ring.material.dispose();
          bursts.splice(bursts.indexOf(s), 1);
        }
      }
      let taken = null;
      for (const p of lying.values()) {
        p.age += dt;
        // It grows out of the strike with a little overshoot, then bobs and turns.
        p.grown = Math.min(1, p.grown + dt * 2.2);
        const g = p.grown, pop = g < 1 ? 1 + Math.sin(g * Math.PI) * 0.35 : 1;
        p.group.scale.setScalar(Math.max(0.001, g * pop));
        const bob = 1.15 + Math.sin(p.age * 2.2) * 0.15;
        p.icon.position.y = p.glow.position.y = p.halo.position.y = bob;
        p.halo.rotation.set(Math.PI / 2 + Math.sin(p.age * 1.3) * 0.5, p.age * 2.5, 0);
        p.glow.scale.setScalar(1.7 + Math.sin(p.age * 4) * 0.25);
        p.ring.scale.setScalar(1 + ((p.age * 0.8) % 1) * 0.6);
        p.ring.material.opacity = 0.7;
        if (!taken && hero && g > 0.5) {
          const dx = hero.x - p.group.position.x, dz = hero.z - p.group.position.z, dy = hero.y - p.group.position.y;
          if (dx * dx + dz * dz < 1.3 * 1.3 && dy > -1 && dy < 2.2) taken = p;
        }
      }
      if (!taken) return null;
      lift(taken.id);
      burst(taken.group.position, POWERS[taken.kind].color);
      return taken;
    },
  };
}

// --- Fire left behind the hero ---
// Each patch burns for five seconds and then dies down. `harmful` ones are the hero's own; others'
// are only for show (their own games do the burning).
export const FIRE_LIFE = 5;
export function createFire(scene) {
  const map = flameTexture(), dot = softDot();
  const patches = [];
  const material = () => new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  return {
    patches,
    drop(x, y, z, harmful) {
      const flames = [0, 1, 2].map((i) => {
        const s = new THREE.Sprite(material());
        s.center.set(0.5, 0.05);
        s.position.set(x + (Math.random() - 0.5) * 0.6, y, z + (Math.random() - 0.5) * 0.6);
        s.renderOrder = 13;
        scene.add(s);
        return { s, seed: Math.random() * 10, size: 0.7 + Math.random() * 0.4 - i * 0.12 };
      });
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: '#ff6a1a', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      glow.position.set(x, y + 0.3, z);
      glow.scale.setScalar(2.2);
      scene.add(glow);
      patches.push({ x, y, z, harmful, flames, glow, age: 0 });
    },
    update(dt, t) {
      for (const p of [...patches]) {
        p.age += dt;
        const rise = Math.min(1, p.age * 5), die = Math.min(1, (FIRE_LIFE - p.age) / 0.8);
        for (const f of p.flames) {
          const flick = 0.85 + Math.sin(t * 13 + f.seed) * 0.12 + Math.sin(t * 21 + f.seed * 2) * 0.08;
          f.s.scale.set(f.size * 0.7 * rise, f.size * 1.4 * flick * rise * Math.max(0, die), 1);
          f.s.material.opacity = Math.max(0, die);
        }
        p.glow.material.opacity = 0.55 * Math.max(0, die) * (0.85 + Math.sin(t * 9 + p.x) * 0.15);
        if (p.age >= FIRE_LIFE) {
          for (const f of p.flames) { scene.remove(f.s); f.s.material.dispose(); }
          scene.remove(p.glow);
          p.glow.material.dispose();
          patches.splice(patches.indexOf(p), 1);
        }
      }
    },
    clear() { while (patches.length) { patches[0].age = FIRE_LIFE; this.update(0, 0); } },
  };
}

// --- What a hero looks like while powered up ---
// `mask` has a bit for each timed power (in TIMED order) and the shields in bits 5 and 6.
export const maskOf = (timers, shields) => TIMED.reduce((m, p, i) => m | (timers[p.key] > 0 ? 1 << i : 0), 0) | (Math.min(shields, 3) << 5);
export function createAura(scene) {
  const dot = softDot();
  const root = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.7, 40).rotateX(-Math.PI / 2), additive({ opacity: 0.6, side: THREE.DoubleSide }));
  ring.position.y = 0.05;
  const bubble = new THREE.Mesh(new THREE.SphereGeometry(1.05, 24, 16), additive({ color: '#ffe08a', opacity: 0.16, side: THREE.DoubleSide }));
  bubble.position.y = 0.95;
  const n = 24, sparkPos = new Float32Array(n * 3), seeds = Array.from({ length: n }, () => [Math.random() * Math.PI * 2, Math.random(), 0.35 + Math.random() * 0.4]);
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ map: dot, size: 0.22, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  const shieldMat = new THREE.SpriteMaterial({ map: texture(iconCanvas(6, 64)), transparent: true, depthWrite: false, fog: false });
  const shields = [0, 1, 2].map(() => {
    const s = new THREE.Sprite(shieldMat);
    s.scale.setScalar(0.42);
    root.add(s);
    return s;
  });
  for (const m of [ring, bubble, sparks]) m.renderOrder = 14;
  root.add(ring, bubble, sparks);
  scene.add(root);
  const colours = TIMED.map((p) => new THREE.Color(p.color));
  let t = 0;
  return {
    root,
    update(dt, at, mask, visible = true) {
      t += Math.max(0, dt);
      root.position.copy(at);
      const on = TIMED.map((_, i) => (mask >> i) & 1).map((b, i) => (b ? i : -1)).filter((i) => i >= 0);
      const count = (mask >> 5) & 3;
      root.visible = visible && (on.length > 0 || count > 0);
      if (!root.visible) return;
      // Cycles through the colours of what she has
      const glowing = on.filter((i) => TIMED[i].key !== 'invulnerable');
      const showing = glowing.length ? glowing : on;
      ring.visible = sparks.visible = showing.length > 0;
      if (showing.length) {
        const k = (t * 0.7) % showing.length, a = colours[showing[Math.floor(k)]], b = colours[showing[(Math.floor(k) + 1) % showing.length]];
        ring.material.color.copy(a).lerp(b, k % 1);
        sparks.material.color.copy(ring.material.color);
        ring.rotation.y = t * 2;
        ring.scale.setScalar(1 + Math.sin(t * 5) * 0.08);
        ring.material.opacity = 0.45 + Math.sin(t * 5) * 0.15;
        seeds.forEach(([a, h, r], i) => {
          const y = (h + t * 0.6) % 1, spin = a + t * 1.4;
          sparkPos.set([Math.cos(spin) * r, y * 2, Math.sin(spin) * r], i * 3);
        });
        sparkGeo.attributes.position.needsUpdate = true;
        sparks.material.opacity = 0.9;
      }
      bubble.visible = on.some((i) => TIMED[i].key === 'invulnerable');
      if (bubble.visible) {
        bubble.scale.setScalar(1 + Math.sin(t * 3) * 0.04);
        bubble.material.opacity = 0.13 + Math.sin(t * 6) * 0.05;
      }
      shields.forEach((s, i) => {
        s.visible = i < count;
        const a = t * 1.8 + (i / Math.max(1, count)) * Math.PI * 2;
        s.position.set(Math.cos(a) * 0.85, 1.25 + Math.sin(t * 2 + i) * 0.1, Math.sin(a) * 0.85);
      });
    },
    dispose() {
      scene.remove(root);
      root.traverse((m) => { m.geometry?.dispose(); m.material?.dispose(); });
    },
  };
}
