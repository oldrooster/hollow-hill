import * as THREE from 'three';
import { clamp } from './noise.js';

const WALK = 3.2, RUN = 6.6, GRAVITY = 19, JUMP = 7;
const MAX_FALL = 26; // also keeps long drops from skipping past a thin step
const RADIUS = 0.34, HEIGHT = 1.8, STEP = 1 / 120;
const SLOWED = 0.4; // her speed while webbed
const MIN_GROUND = -0.45; // how far the hero may wade into the sea
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);

export function createPlayer(terrain, colliders, start) {
  const position = new THREE.Vector3(start.x, 0, start.z);
  position.y = terrain.heightAt(position.x, position.z);
  const velocity = new THREE.Vector3();
  const player = {
    aim: null, // a direction to face instead of where she is going, which also slows her to a walk
    position, velocity, visual: position.clone(), facing: start.yaw + Math.PI, speed: 0, turnRate: 0,
    grounded: true, landed: 0, groundY: position.y, groundNormal: new THREE.Vector3(0, 1, 0),
    attacking: false, // swinging a sword: walking pace only, as when aiming
    boost: 1, // a speed powerup doubles it
    slowed: 0, // seconds left caught in a web, at under half speed
  };
  let coyote = 0, buffer = 0, held = false, leftover = 0;

  const step = (dt, input, yaw) => {
    // Desired velocity relative to the camera
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const size = Math.min(1, Math.hypot(input.x, input.y));
    const top = (input.run && player.aim === null && !player.attacking ? RUN : WALK) * size * (player.slowed > 0 ? SLOWED : 1) * player.boost;
    const n = Math.hypot(input.x, input.y) || 1;
    const wx = ((fx * input.y - fz * input.x) / n) * top, wz = ((fz * input.y + fx * input.x) / n) * top;
    const k = damp(player.grounded ? 11 : 3.5, dt);
    velocity.x += (wx - velocity.x) * k;
    velocity.z += (wz - velocity.z) * k;

    // Jump: forgiving just after leaving an edge or just before landing
    coyote = player.grounded ? 0.1 : coyote - dt;
    buffer = input.jump && !held ? 0.12 : buffer - dt;
    held = input.jump;
    if (buffer > 0 && coyote > 0) {
      velocity.y = JUMP;
      player.grounded = false;
      buffer = coyote = 0;
    }
    if (!player.grounded) velocity.y = Math.max(-MAX_FALL, velocity.y - GRAVITY * (velocity.y > 0 && !input.jump ? 1.7 : 1) * dt);

    // Sideways movement, blocked by deep water and steep uphill faces
    const ox = position.x, oz = position.z;
    position.x += velocity.x * dt;
    position.z += velocity.z * dt;
    const here = terrain.heightAt(ox, oz), there = terrain.heightAt(position.x, position.z);
    const [gx, gz] = terrain.gradientAt(position.x, position.z);
    const slope = Math.hypot(gx, gz);
    const tooDeep = there < MIN_GROUND && there < here;
    const tooSteep = slope > 1.1 && there > here && position.y < there + 0.1;
    const below = terrain.inTunnel(ox, position.y + 0.5, oz); // in a hut or down a tunnel, the hills don't matter
    if ((tooDeep || tooSteep) && slope > 1e-4 && !below) {
      // Keep only the part of the move that runs along the contour.
      const ux = gx / slope, uz = gz / slope;
      const along = (position.x - ox) * ux + (position.z - oz) * uz;
      position.x -= ux * along;
      position.z -= uz * along;
      if (terrain.heightAt(position.x, position.z) < Math.min(MIN_GROUND, here) - 0.02) {
        position.x = ox;
        position.z = oz;
      }
    }
    colliders.resolve(position, RADIUS, HEIGHT);

    // Vertical movement
    const ceiling = velocity.y > 0 ? colliders.ceilingOver(position, RADIUS, HEIGHT) : Infinity;
    const ground = colliders.groundUnder(position, RADIUS, terrain.floorAt(position.x, position.z, position.y));
    player.groundY = ground;
    if (player.grounded) {
      if (position.y - ground < 0.45) position.y = ground; // follow slopes and steps down
      else player.grounded = false;
      velocity.y = 0;
    } else {
      position.y += velocity.y * dt;
      if (position.y + HEIGHT > ceiling) {
        position.y = ceiling - HEIGHT;
        velocity.y = Math.min(0, velocity.y);
      }
      if (position.y <= ground && velocity.y <= 0) {
        player.landed = Math.max(player.landed, -velocity.y);
        position.y = ground;
        velocity.y = 0;
        player.grounded = true;
      }
    }
  };

  player.update = (dt, input, yaw) => {
    player.landed = 0;
    player.slowed = Math.max(0, player.slowed - dt);
    const sx = position.x, sz = position.z;
    leftover += dt;
    let ran = 0;
    while (leftover >= STEP) {
      step(STEP, input, yaw);
      leftover -= STEP;
      ran += STEP;
    }
    if (ran) player.speed += (Math.hypot(position.x - sx, position.z - sz) / ran - player.speed) * damp(14, dt);

    if (player.aim !== null) {
      const diff = Math.atan2(Math.sin(player.aim - player.facing), Math.cos(player.aim - player.facing));
      player.facing += diff * damp(16, dt);
      player.turnRate = 0;
    } else if (Math.hypot(velocity.x, velocity.z) > 0.25 && Math.hypot(input.x, input.y) > 0.05) {
      const diff = Math.atan2(Math.sin(Math.atan2(velocity.x, velocity.z) - player.facing), Math.cos(Math.atan2(velocity.x, velocity.z) - player.facing));
      const turn = diff * damp(12, dt);
      player.facing += turn;
      player.turnRate = dt ? clamp(turn / dt, -4, 4) : 0;
    } else player.turnRate = 0;

    // Hide the small pops from fixed steps and stair treads.
    player.visual.x = position.x + velocity.x * leftover;
    player.visual.z = position.z + velocity.z * leftover;
    player.visual.y = player.grounded ? player.visual.y + (position.y - player.visual.y) * damp(28, dt) : position.y + velocity.y * leftover;
    const onTerrain = Math.abs(player.groundY - terrain.heightAt(position.x, position.z)) < 0.02;
    const [gx, gz] = onTerrain ? terrain.gradientAt(position.x, position.z) : [0, 0];
    player.groundNormal.set(-gx, 1, -gz).normalize();
  };
  return player;
}

export function createCameraRig(camera, terrain, colliders, isInside) {
  const pivot = new THREE.Vector3(), dir = new THREE.Vector3();
  let distance = 5.5, first = true;
  const rig = { yaw: 0, pitch: 0.2, zoom: 5.5 };
  rig.update = (dt, player) => {
    const v = player.visual, inside = isInside(v);
    if (first) pivot.set(v.x, v.y + 1.55, v.z);
    first = false;
    pivot.x = v.x;
    pivot.z = v.z;
    pivot.y += (v.y + 1.55 - pivot.y) * damp(player.grounded ? 12 : 22, dt);
    dir.set(Math.sin(rig.yaw) * Math.cos(rig.pitch), Math.sin(rig.pitch), Math.cos(rig.yaw) * Math.cos(rig.pitch));

    let want = inside ? Math.min(rig.zoom, 3.4) : rig.zoom;
    want = colliders.castCamera(pivot, dir, want, 0.2);
    for (let d = 0.6; d < want; d += 0.3)
      if (pivot.y + dir.y * d < terrain.floorAt(pivot.x + dir.x * d, pivot.z + dir.z * d, pivot.y + dir.y * d) + 0.3) {
        want = Math.max(0.5, d - 0.3);
        break;
      }
    // Pull in at once so walls never cover the view, then ease back out.
    distance = want < distance ? want : distance + (want - distance) * damp(4, dt);
    camera.position.copy(pivot).addScaledVector(dir, distance);
    camera.lookAt(pivot);
    rig.close = distance < 0.95;
    rig.inside = inside;
  };
  rig.look = (dx, dy) => {
    rig.yaw -= dx;
    rig.pitch = clamp(rig.pitch + dy, -0.55, 1.25);
  };
  return rig;
}
