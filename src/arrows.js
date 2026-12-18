import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Arrows, pumpkins and throwing stars: the models, the flight and what they stick into.

export const ARROW = 0.74; // length in metres
// What can be shot: how fast it leaves, how long it is, how much harm it does, and how hard it falls
// (arrows and stars fly flatter than a real throw, so they go where she looks). Arrows leave a trace.
export const SHOTS = {
  arrow: { speed: 42, length: ARROW, damage: 2, gravity: 6.5, trace: true },
  pumpkin: { speed: 17, length: 0.32, damage: 3, gravity: 9.81 },
  star: { speed: 30, length: 0.07, damage: 1, gravity: 4 },
};
const CHUNK = 0.2; // seconds of flight checked for obstacles at a time
const STAY = 30, MOST = 40; // how long arrows stay where they land, and how many at once

let shape, wood;
// An arrow with its nock at the origin, pointing along +z
export function arrowMesh() {
  if (!shape) {
    const part = (g, color) => {
      g = g.index ? g.toNonIndexed() : g;
      g.deleteAttribute('uv');
      const c = new THREE.Color(color), a = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
      return g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    };
    shape = mergeGeometries([
      part(new THREE.CylinderGeometry(0.006, 0.006, ARROW - 0.05, 6).rotateX(Math.PI / 2).translate(0, 0, (ARROW - 0.05) / 2), '#b8966a'),
      part(new THREE.ConeGeometry(0.014, 0.06, 4).rotateX(Math.PI / 2).translate(0, 0, ARROW - 0.03), '#c5cacf'),
      ...[0, 1, 2].map((i) => part(new THREE.BoxGeometry(0.036, 0.004, 0.11).translate(0.018, 0, 0.085).rotateZ(i * 2.094 + Math.PI / 2), i ? '#e9e2d2' : '#a63f3b')),
    ]);
    wood = new THREE.MeshLambertMaterial({ vertexColors: true });
  }
  const mesh = new THREE.Mesh(shape, wood);
  mesh.castShadow = true;
  return mesh;
}

let star, steel;
// A four-pointed throwing star, flat in the xz plane and centred on the origin
export function starMesh() {
  if (!star) {
    const shape = new THREE.Shape();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, r = i % 2 ? 0.022 : 0.075;
      shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
    }
    shape.holes.push(new THREE.Path().absarc(0, 0, 0.011, 0, Math.PI * 2, true));
    star = new THREE.ExtrudeGeometry(shape, { depth: 0.008, bevelEnabled: false }).translate(0, 0, -0.004).rotateX(-Math.PI / 2);
    steel = new THREE.MeshStandardMaterial({ color: '#9aa4ae', metalness: 0.75, roughness: 0.3 });
  }
  const mesh = new THREE.Mesh(star, steel);
  mesh.castShadow = true;
  return mesh;
}

let gourd, rind;
// A pumpkin, about the size of a football, centred on the origin
export function pumpkinMesh() {
  if (!gourd) {
    const part = (g, color) => {
      g = g.index ? g.toNonIndexed() : g;
      g.deleteAttribute('uv');
      const c = new THREE.Color(color), a = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
      return g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    };
    const body = new THREE.SphereGeometry(0.075, 16, 10).scale(1.15, 0.85, 1.15), p = body.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), ridge = 1 - 0.07 * Math.abs(Math.sin(Math.atan2(z, x) * 4));
      p.setXYZ(i, x * ridge, p.getY(i), z * ridge);
    }
    body.computeVertexNormals();
    gourd = mergeGeometries([part(body, '#e87a1e'), part(new THREE.CylinderGeometry(0.008, 0.012, 0.04, 6).translate(0, 0.075, 0).rotateZ(0.2), '#5b6b2a')]).scale(1.9, 1.9, 1.9);
    rind = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
  }
  const mesh = new THREE.Mesh(gourd, rind);
  mesh.castShadow = true;
  return mesh;
}

// Cuts a big model into blocks a few metres across, so a hit test only looks at the triangles nearby.
// The blocks are never drawn. The models they come from must not move.
const BLOCK = 5;
function inBlocks(mesh) {
  const { index, attributes: { position } } = mesh.geometry, count = index ? index.count : position.count;
  if (count < 3000) return [mesh];
  const blocks = new Map(), p = new THREE.Vector3(), corners = new Array(9);
  for (let i = 0; i < count; i += 3) {
    for (let j = 0; j < 3; j++) p.fromBufferAttribute(position, index ? index.getX(i + j) : i + j).toArray(corners, j * 3);
    const key = [0, 1, 2].map((a) => Math.floor((corners[a] + corners[a + 3] + corners[a + 6]) / 3 / BLOCK)).join();
    if (!blocks.has(key)) blocks.set(key, []);
    blocks.get(key).push(...corners);
  }
  mesh.updateWorldMatrix(true, false);
  return [...blocks.values()].map((points) => {
    const block = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3)), mesh.material);
    block.matrixWorld.copy(mesh.matrixWorld);
    return block;
  });
}

// `solids` are the objects arrows can hit, besides the ground. `creatures()` lists the ones that move,
// and `struck(creature, damage)` hears when one of the player's own shots hits one.
export function createArrows({ scene, terrain, solids, creatures = () => [], struck = () => {} }) {
  const targets = [];
  for (const solid of solids) solid.traverse((m) => {
    if (!m.isMesh || Array.isArray(m.material)) return;
    const { material: a, geometry: g } = m;
    if (!(a.isMeshStandardMaterial || (a.isMeshLambertMaterial && !a.transparent))) return; // glow, smoke and the like
    if (!g.boundingSphere) g.computeBoundingSphere();
    if (m.isInstancedMesh && g.boundingSphere.radius < 0.6) return; // flowers and other small plants
    targets.push(...(m.isInstancedMesh ? [m] : inBlocks(m)));
  });
  const ray = new THREE.Raycaster(), hits = [];
  // The trace behind a flying arrow: a glowing ribbon along the last stretch of its path, crossed so it
  // shows from any side. It fades out once the arrow lands.
  const TRACE = 20, TAIL = 0.3, FADE = 0.7; // points, seconds of path it covers, seconds to fade
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const traceIndex = [];
  for (const base of [0, TRACE * 2]) for (let i = 0; i < TRACE - 1; i++) {
    const a = base + i * 2;
    traceIndex.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const makeTrace = () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRACE * 4 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(TRACE * 4 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(traceIndex);
    const mesh = new THREE.Mesh(g, glow);
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    scene.add(mesh);
    return mesh;
  };
  const p = new THREE.Vector3(), d = new THREE.Vector3(), across = new THREE.Vector3(), upright = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const drawTrace = (o, t, bright) => {
    const pos = o.trace.geometry.attributes.position, col = o.trace.geometry.attributes.color;
    for (let i = 0; i < TRACE; i++) {
      const k = i / (TRACE - 1), when = Math.max(0, t - k * TAIL);
      tipAt(o, when, p);
      d.copy(o.velocity);
      d.y -= o.shot.gravity * when;
      d.normalize();
      across.crossVectors(d, UP).normalize();
      upright.crossVectors(across, d);
      const w = 0.03 * (1 - k * 0.7), c = bright * (1 - k) ** 1.6;
      pos.setXYZ(i * 2, p.x + across.x * w, p.y + across.y * w, p.z + across.z * w);
      pos.setXYZ(i * 2 + 1, p.x - across.x * w, p.y - across.y * w, p.z - across.z * w);
      pos.setXYZ(TRACE * 2 + i * 2, p.x + upright.x * w, p.y + upright.y * w, p.z + upright.z * w);
      pos.setXYZ(TRACE * 2 + i * 2 + 1, p.x - upright.x * w, p.y - upright.y * w, p.z - upright.z * w);
      for (const j of [i * 2, i * 2 + 1, TRACE * 2 + i * 2, TRACE * 2 + i * 2 + 1]) col.setXYZ(j, c, c * 0.92, c * 0.7);
    }
    pos.needsUpdate = col.needsUpdate = true;
  };
  const dropTrace = (o) => {
    if (!o.trace) return;
    scene.remove(o.trace);
    o.trace.geometry.dispose();
    o.trace = null;
  };
  const list = [];
  const ahead = new THREE.Vector3(0, 0, 1), a = new THREE.Vector3(), b = new THREE.Vector3(), heading = new THREE.Vector3(), shiver = new THREE.Quaternion(), side = new THREE.Vector3(1, 0, 0);

  const tipAt = (o, t, out) => {
    out.copy(o.tip).addScaledVector(o.velocity, t);
    out.y -= (o.shot.gravity * t * t) / 2;
    return out;
  };
  // In the ground, or the sea; a tunnel under the hill is open air.
  const buried = (p) => p.y < Math.max(0, terrain.heightAt(p.x, p.z)) && !terrain.inTunnel(p.x, p.y, p.z);
  // Looks along the next stretch of the flight and notes when it will end, if it does.
  const look = (o) => {
    const from = o.checked, to = from + CHUNK;
    if (from === 0) a.copy(o.nock); else tipAt(o, from, a); // the first look covers the arrow's own length too
    tipAt(o, to, b);
    const start = a.clone(), length = b.sub(a).length();
    ray.set(a, b.normalize());
    ray.far = length;
    hits.length = 0;
    ray.intersectObjects(targets, false, hits);
    let k = hits.length ? hits[0].distance / length : 2, wall = hits.length > 0;
    for (let i = 1; i <= 16 && i / 16 - 1 / 16 < k; i++) {
      if (!buried(a.copy(start).addScaledVector(b, (length * i) / 16))) continue;
      let low = (i - 1) / 16, high = i / 16;
      for (let j = 0; j < 8; j++) {
        const mid = (low + high) / 2;
        if (buried(a.copy(start).addScaledVector(b, length * mid))) high = mid; else low = mid;
      }
      if (high < k) { k = high; wall = false; }
      break;
    }
    o.checked = to;
    if (k > 1) return;
    o.ends = from + k * CHUNK;
    o.end = start.addScaledVector(b, length * k);
    o.sinks = !wall && terrain.heightAt(o.end.x, o.end.z) < -0.05 && !terrain.inTunnel(o.end.x, o.end.y + 0.3, o.end.z); // lost in the sea
  };
  // Checks the stretch of flight since the last frame against the creatures, a few centimetres at a time.
  const strike = (o, t0, t1) => {
    const near = creatures().filter((c) => c.alive);
    if (!near.length || t1 <= t0) return null;
    tipAt(o, t0, a);
    const steps = Math.ceil(tipAt(o, t1, b).distanceTo(a) / 0.12), wide = o.kind === 'pumpkin' ? 0.15 : 0;
    for (let i = 1; i <= steps; i++) {
      const t = t0 + ((t1 - t0) * i) / steps;
      tipAt(o, t, a);
      for (const c of near) {
        const p = c.position, { r, lo, hi } = c.hit; // a standing cylinder round each one
        if (Math.hypot(a.x - p.x, a.z - p.z) < r + wide && a.y > p.y + lo - wide && a.y < p.y + hi + wide) return { c, t };
      }
    }
    return null;
  };
  const remove = (o) => {
    dropTrace(o);
    o.mesh.removeFromParent();
    list.splice(list.indexOf(o), 1);
  };
  // A pumpkin bursting: a spray of orange chunks that fly and fade, and a wet splash left on the ground.
  // The burst harms every creature within BLAST metres, so one pumpkin can take out a crowd.
  const BITS = 40, LAST = 2.2, BLAST = 3;
  const blast = (at, damage, also) => {
    const caught = new Set(also ? [also] : []);
    for (const c of creatures()) {
      if (!c.alive) continue;
      const p = c.position, { r, lo, hi } = c.hit;
      if (Math.hypot(at.x - p.x, at.z - p.z) < BLAST + r && at.y > p.y + lo - BLAST && at.y < p.y + hi + BLAST) caught.add(c);
    }
    for (const c of caught) struck(c, damage);
  };
  const splats = [], chunk = new THREE.TetrahedronGeometry(0.075), pulp = new THREE.MeshLambertMaterial({ color: '#f08a2a' });
  const stain = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2);
  const matrix = new THREE.Matrix4(), spin = new THREE.Quaternion(), size = new THREE.Vector3();
  const splat = (at) => {
    const mesh = new THREE.InstancedMesh(chunk, pulp, BITS);
    mesh.frustumCulled = false;
    const mark = new THREE.Mesh(stain, new THREE.MeshLambertMaterial({ color: '#e0761c', transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    // The splash lies on the ground under the burst, tilted to match a slope. A burst high up (a roof, the
    // great tree) leaves none.
    const h = (x, z) => terrain.heightAt(x, z), ground = terrain.floorAt(at.x, at.z, at.y);
    mark.visible = at.y - ground < BLAST;
    mark.position.set(at.x, ground + 0.03, at.z);
    const up = new THREE.Vector3(h(at.x - 0.5, at.z) - h(at.x + 0.5, at.z), 1, h(at.x, at.z - 0.5) - h(at.x, at.z + 0.5)).normalize();
    mark.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
    mark.rotateY(Math.random() * 6.3);
    mark.scale.setScalar(0.01);
    scene.add(mesh, mark);
    splats.push({ mesh, mark, age: 0, bits: Array.from({ length: BITS }, (_, i) => {
      const a = Math.random() * 6.3, out = 3 + Math.random() * 8; // a ring of chunks thrown well clear, about the blast's width
      return { p: at.clone(), v: new THREE.Vector3(Math.cos(a) * out, 1.5 + Math.random() * 3.5, Math.sin(a) * out), floor: at.y - 0.05, r: 0, axis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(), s: 0.6 + Math.random() * (i % 5 ? 0.8 : 1.6) };
    }) });
  };

  return {
    list,
    // `yaw` is the direction along the ground, as for a hero's facing; `rise` is the angle upwards.
    fire(nock, yaw, rise, mine = false, kind = 'arrow') {
      if (list.length >= MOST) remove(list[0]);
      const shot = SHOTS[kind] ?? SHOTS.arrow, mesh = kind === 'pumpkin' ? pumpkinMesh() : kind === 'star' ? starMesh() : arrowMesh();
      const velocity = new THREE.Vector3(Math.sin(yaw) * Math.cos(rise), Math.sin(rise), Math.cos(yaw) * Math.cos(rise));
      const o = { mesh, trace: shot.trace ? makeTrace() : null, faded: 0, kind, shot, nock: nock.clone(), tip: nock.clone().addScaledVector(velocity, shot.length), velocity: velocity.multiplyScalar(shot.speed), age: 0, checked: 0, seen: 0, ends: Infinity, landed: null, rest: new THREE.Quaternion(), host: null, mine };
      scene.add(mesh);
      list.push(o);
      return o;
    },
    update(dt) {
      for (const s of [...splats]) {
        s.age += dt;
        const left = Math.max(0.001, 1 - s.age / LAST);
        s.bits.forEach((b, i) => {
          if (b.p.y > b.floor) { b.v.y -= 9.81 * dt; b.p.addScaledVector(b.v, dt); b.r += dt * 9; }
          s.mesh.setMatrixAt(i, matrix.compose(b.p, spin.setFromAxisAngle(b.axis, b.r), size.setScalar(b.s * Math.min(1, left * 2))));
        });
        s.mesh.instanceMatrix.needsUpdate = true;
        s.mark.scale.setScalar(BLAST * Math.min(1, s.age * 8)); // the splash spreads at once, then fades
        s.mark.material.opacity = 0.85 * Math.min(1, left * 2);
        if (s.age > LAST) { scene.remove(s.mesh, s.mark); s.mesh.dispose(); s.mark.material.dispose(); splats.splice(splats.indexOf(s), 1); }
      }
      for (const o of [...list]) {
        o.age += dt;
        if (o.landed !== null) {
          const since = o.age - o.landed;
          if (o.trace) { // the trace fades where the arrow flew
            if (since > FADE) dropTrace(o);
            else drawTrace(o, o.flew, 1 - since / FADE);
          }
          if (o.host) {
            if (!o.host.parent || since > STAY) remove(o); // gone with the creature it was stuck in
            continue;
          }
          if (since > STAY) { remove(o); continue; }
          o.mesh.scale.setScalar(Math.min(1, (STAY - since) * 2 + 0.001));
          if (o.kind === 'star') continue;
          // The shaft shivers for a moment after it strikes.
          const shake = since < 0.6 ? Math.sin(since * 75) * 0.07 * Math.exp(-since * 8) : 0;
          o.mesh.quaternion.copy(o.rest).multiply(shiver.setFromAxisAngle(side, shake));
          o.mesh.position.copy(o.end).addScaledVector(heading.copy(ahead).applyQuaternion(o.mesh.quaternion), 0.09 - ARROW);
          continue;
        }
        while (o.checked <= o.age && o.ends === Infinity) look(o);
        let t = Math.min(o.age, o.ends);
        const hit = strike(o, o.seen, t);
        o.seen = t;
        if (hit) t = hit.t;
        o.flew = t;
        heading.copy(o.velocity);
        heading.y -= o.shot.gravity * t;
        o.mesh.quaternion.setFromUnitVectors(ahead, heading.normalize());
        tipAt(o, t, o.mesh.position).addScaledVector(heading, -o.shot.length);
        if (o.trace) drawTrace(o, t, 1);
        if (o.kind === 'pumpkin') {
          // A pumpkin tumbles as it flies, and bursts on whatever it hits.
          o.mesh.position.addScaledVector(heading, o.shot.length / 2);
          o.mesh.rotation.set(t * 7, t * 3, 0);
          if (hit) {
            if (o.mine) blast(o.mesh.position, o.shot.damage, hit.c);
            splat(o.mesh.position);
            remove(o);
            continue;
          }
          if (o.age >= o.ends) {
            if (!o.sinks) {
              if (o.mine) blast(o.end, o.shot.damage);
              splat(o.end);
            }
            remove(o);
          } else if (o.age > 12) remove(o);
          continue;
        }
        if (o.kind === 'star') {
          // A star spins flat as it flies, tipped a little, and sticks where it strikes.
          o.mesh.position.addScaledVector(heading, o.shot.length);
          o.mesh.rotation.set(0.3, t * 48, 0);
        }
        if (hit) {
          // Buried a little way in, and carried along from now on.
          o.mesh.position.addScaledVector(heading, o.kind === 'star' ? 0.03 : 0.16);
          hit.c.root.attach(o.mesh);
          o.landed = o.age;
          o.host = hit.c.root;
          if (o.mine) struck(hit.c, o.shot.damage);
          continue;
        }
        if (o.age >= o.ends) {
          if (o.sinks) { remove(o); continue; }
          o.landed = o.age;
          if (o.kind === 'star') { o.mesh.position.copy(o.end).addScaledVector(heading, 0.02); continue; }
          o.rest.copy(o.mesh.quaternion);
          o.mesh.position.copy(o.end).addScaledVector(heading, 0.09 - ARROW);
        } else if (o.age > 12) remove(o);
      }
    },
  };
}
