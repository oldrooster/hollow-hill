import * as THREE from 'three';
import { createHero } from './hero.js';
import { clamp, lerp } from './noise.js';
import { createPips, createTag } from './bars.js';
import { HEARTS, MOST } from './health.js';

// Draws the other players. Their movements arrive about twelve times a second and are played back
// slightly late, so there is always a next position to glide towards.

const DELAY = 170; // ms
const NEAR = 20; // metres within which heroes are drawn in full detail
const GAP = 80; // ms between updates from someone on the move

// `aura()` makes what a powered-up hero looks like; `burn(x, y, z)` leaves a flame behind one on a fire trail.
export function createOthers({ scene, images, terrain, colliders, lampAt, loose, aura = null, burn = () => {} }) {
  const list = new Map();
  const turn = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

  const forget = (o) => {
    for (const hero of [o.full, o.simple]) {
      scene.remove(hero.root, hero.blob);
      hero.dispose();
    }
    scene.remove(o.pips.sprite, o.tag.sprite);
    o.pips.dispose();
    o.tag.dispose();
    o.aura?.dispose();
    list.delete(o.key);
  };
  const add = ({ id, hero, color, s, name }) => {
    const o = {
      key: id, full: createHero(images, hero, color), simple: createHero(images, hero, color, 0.35), near: null, trail: [], acts: [], size: 0, leaving: false, pips: createPips(MOST, '#e0463a', HEARTS),
      body: { visual: new THREE.Vector3(), velocity: { y: 0 }, facing: 0, speed: 0, turnRate: 0, grounded: true, landed: 0, groundY: 0, groundNormal: new THREE.Vector3(0, 1, 0) },
    };
    // As the spiders see her: where she is, and whether she is still standing
    o.who = { position: o.body.visual, velocity: new THREE.Vector3(), get alive() { const s = o.trail.at(-1)?.s; return !o.leaving && !!s && s[8] !== 0; } };
    for (const h of [o.full, o.simple]) {
      h.root.visible = h.blob.visible = false;
      scene.add(h.root, h.blob);
    }
    o.pips.sprite.visible = false;
    o.tag = createTag(name || hero[0].toUpperCase() + hero.slice(1));
    o.tag.sprite.visible = false;
    o.aura = aura?.();
    o.burnt = new THREE.Vector3(Infinity, 0, 0);
    scene.add(o.pips.sprite, o.tag.sprite);
    list.set(id, o);
    if (s) move(id, s);
  };
  const move = (id, s) => {
    const o = list.get(id), now = performance.now();
    if (!o) return;
    // After a rest, start the glide from just before this update rather than from when they stopped.
    const before = o.trail.at(-1);
    if (before && now - before.at > GAP * 2.5) o.trail.push({ at: now - GAP, s: before.s });
    o.trail.push({ at: now, s });
    if (o.trail.length > 40) o.trail.shift();
  };
  const remove = (id) => {
    const o = list.get(id);
    if (!o) return;
    o.leaving = true;
    list.delete(id); // the number is free; the hero stays on until she has faded from view
    o.key = Symbol();
    list.set(o.key, o);
  };

  // Bow and sword moves wait for the same delay as the movements, so the two stay in step.
  const act = (id, k, [yaw, rise]) => list.get(id)?.acts.push({ at: performance.now(), k, yaw, rise });

  return {
    add, move, remove, act,
    clear: () => [...list.keys()].forEach(remove),
    get count() { return [...list.values()].filter((o) => !o.leaving).length; },
    players: () => [...list.values()].filter((o) => !o.leaving && o.trail.length).map((o) => o.who),
    update(dt, time, camera) {
      const now = performance.now(), then = now - DELAY;
      for (const o of [...list.values()]) {
        const { trail, body } = o;
        o.size = clamp(o.size + (o.leaving ? -dt : trail.length ? dt : 0) * 2.5, 0, 1); // grow in, shrink away
        if (o.leaving && o.size === 0) { forget(o); continue; }
        if (!trail.length) continue;
        while (trail.length > 2 && trail[1].at <= then) trail.shift();
        const a = trail[0], b = trail[1] ?? a, far = Math.hypot(b.s[0] - a.s[0], b.s[1] - a.s[1], b.s[2] - a.s[2]) > 8;
        const k = far ? 1 : clamp((then - a.at) / (b.at - a.at || 1), 0, 1), mix = (i) => lerp(a.s[i], b.s[i], k);
        const wasUp = !body.grounded, falling = body.velocity.y;
        body.visual.set(mix(0), mix(1), mix(2));
        body.facing = turn(a.s[3], b.s[3], k);
        body.speed = then - b.at > 600 ? 0 : mix(4); // no news: stand still rather than run on the spot
        body.grounded = (k < 0.5 ? a : b).s[5] === 1;
        body.velocity.y = mix(6);
        body.turnRate = mix(7);
        body.landed = wasUp && body.grounded ? -falling : 0;

        const { x, z } = body.visual, away = camera.position.distanceTo(body.visual), land = terrain.heightAt(x, z);
        body.groundY = colliders.groundUnder(body.visual, 0.34, land);
        const [gx, gz] = Math.abs(body.groundY - land) < 0.02 ? terrain.gradientAt(x, z) : [0, 0];
        body.groundNormal.set(-gx, 1, -gz).normalize();

        const using = o.near ? o.full : o.simple;
        if (o.near === null || !using.busy) o.near = away < NEAR + (o.near ? 2 : 0); // a little slack, so she doesn't flip to and fro
        const hero = o.near ? o.full : o.simple, rest = o.near ? o.simple : o.full;
        rest.root.visible = rest.blob.visible = false;
        hero.root.visible = hero.blob.visible = true;
        while (o.acts.length && o.acts[0].at <= then) {
          const { k, yaw, rise } = o.acts.shift();
          if (k === 0) hero.act({ yaw, rise }, loose, true);
          else { hero.aimAt(yaw, rise); hero.release(); }
        }
        const hp = b.s[8];
        hero.down = hp === 0;
        hero.update(dt, time, body);
        o.pips.sprite.visible = hp !== undefined && !o.leaving;
        if (hp !== undefined) o.pips.set(hp);
        o.pips.sprite.position.set(body.visual.x, body.visual.y + (hero.down ? 0.8 : 2.2), body.visual.z);
        o.tag.sprite.visible = !o.leaving;
        o.tag.sprite.position.set(body.visual.x, body.visual.y + (hero.down ? 1.1 : 2.5), body.visual.z);
        // Powerups: the glow about her, and the flames she leaves on a fire trail
        const mask = b.s[11] ?? 0;
        o.aura?.update(dt, body.visual, o.leaving || hero.down ? 0 : mask);
        if (mask & 8 && !hero.down && body.visual.distanceTo(o.burnt) > 0.9) {
          o.burnt.copy(body.visual);
          burn(body.visual.x, body.groundY, body.visual.z);
        }
        hero.setLamplight(lampAt(body.visual), dt);
        const size = Math.max(0.001, o.size * (2 - o.size));
        hero.root.scale.setScalar(size);
        hero.blob.scale.multiplyScalar(size);
      }
    },
  };
}
