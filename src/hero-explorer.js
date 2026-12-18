import * as THREE from 'three';
import { WINTER } from './season.js';
import { createPose, ease } from './pose.js';

// The first hero: an explorer with a wide hat, red braids, a scarf, a backpack and a sword at her hip.
// Add ?hero=explorer to the address to play as her, or change DEFAULT_HERO in hero.js.

const SKIN = '#e0a67e', TUNIC = WINTER ? '#34596e' : '#3f6f7a', TRIM = WINTER ? '#ece6da' : '#e0b45a', GLOVE = WINTER ? '#6b4529' : '#e0a67e', LEATHER = '#6b4529', TROUSER = '#4a4038';
const BOOT = '#3b281b', HAIR = '#8a4a26', SCARF = '#c8452f', STEEL = '#cfd6dc', BRASS = '#c9a04e', HAT = '#8a6238', PACK = '#7a5a34';

// What each colour is made of: 0 skin, 1 wool, 2 leather, 3 hair, 4 glossy (eyes)
const madeOf = {
  [TUNIC]: 1, [TRIM]: 1, [TROUSER]: 1, [SCARF]: 1, [HAT]: 1, [PACK]: 1, '#b9a27a': 1,
  [LEATHER]: 2, [BOOT]: 2, '#20150e': 2, [HAIR]: 3, '#fbf6ee': 4, '#3f6b4a': 4, '#1a1410': 4, '#ffffff': 4, [STEEL]: 4, [BRASS]: 4,
};

export const explorer = {
  madeOf,
  dyed: { garment: 'tunic', color: TUNIC, usual: 'Teal' },
  dye: (color) => ({ [TUNIC]: color }),
  build({ root, bone, tinted, ball, tube, block }) {
    const hips = bone(root, 0, 0.9, 0, [
      ball(0.165, TROUSER, 0, 0, 0, 1.05, 0.75, 0.85),
      tube(0.285, 0.165, 0.34, TUNIC, 0, -0.07, 0, 1, 0.84), // flared tunic skirt
      tube(0.292, 0.285, 0.035, TRIM, 0, -0.235, 0, 1, 0.84),
    ]);
    const torso = bone(hips, 0, 0.06, 0, [
      tube(0.155, 0.19, 0.4, TUNIC, 0, 0.22, 0, 1, 0.78),
      ball(0.19, TUNIC, 0, 0.41, 0, 1, 0.45, 0.8),
      tube(0.17, 0.17, 0.06, LEATHER, 0, 0.05, 0, 1, 0.82),
      block(0.06, 0.06, 0.03, TRIM, 0, 0.05, 0.138),
      block(0.055, 0.46, 0.02, LEATHER, -0.09, 0.26, 0.14),
      block(0.055, 0.46, 0.02, LEATHER, 0.09, 0.26, 0.14),
      block(0.29, 0.34, 0.15, PACK, 0, 0.25, -0.22), // backpack and bedroll
      block(0.31, 0.12, 0.17, LEATHER, 0, 0.39, -0.225),
      block(0.18, 0.14, 0.06, LEATHER, 0, 0.19, -0.315),
      tinted(new THREE.CylinderGeometry(0.075, 0.075, 0.42, 12).rotateZ(Math.PI / 2).translate(0, 0.53, -0.23), '#b9a27a'),
      tinted(new THREE.TorusGeometry(0.1, 0.05, 8, 16).rotateX(Math.PI / 2).scale(1.1, 1.1, 1).translate(0, 0.52, 0), SCARF),
    ]);
    const scarf = bone(torso, 0.195, 0.49, -0.09, [block(0.085, 0.36, 0.025, SCARF, 0, -0.18, 0)]);
    const head = bone(torso, 0, 0.54, 0, [
      tube(0.06, 0.06, 0.1, SKIN, 0, 0.02, 0),
      ball(0.15, SKIN, 0, 0.17, 0, 0.95, 1.08, 0.98),
      ball(0.158, HAIR, 0, 0.19, -0.025, 1, 1.05, 0.98),
      ball(0.02, SKIN, 0, 0.152, 0.15),
      ...[-1, 1].flatMap((s) => [
        ball(0.025, '#fbf6ee', s * 0.055, 0.183, 0.128, 1, 1.15, 0.6), // eye, iris, glint, lash, cheek
        ball(0.0185, '#3f6b4a', s * 0.054, 0.183, 0.1365, 1, 1.2, 0.5),
        ball(0.011, '#1a1410', s * 0.0535, 0.183, 0.1435, 1, 1.2, 0.5),
        ball(0.005, '#ffffff', s * 0.0535 + 0.006, 0.191, 0.1475),
        tinted(new THREE.BoxGeometry(0.046, 0.006, 0.012).rotateZ(s * -0.2).translate(s * 0.057, 0.222, 0.138), HAIR),
        ball(0.024, '#e8927c', s * 0.083, 0.136, 0.112, 1, 0.7, 0.5),
        ball(0.05, HAIR, s * 0.128, 0.17, 0.055, 0.7, 1.7, 1), // hair framing the face
      ]),
      tinted(new THREE.TorusGeometry(0.026, 0.0055, 6, 12, Math.PI * 0.7).rotateZ(Math.PI * 1.15).translate(0, 0.118, 0.14), '#b8504a'), // smile
      tube(0.28, 0.27, 0.022, HAT, 0, 0.265, 0, 1, 1.05), // wide-brimmed hat
      tube(0.158, 0.125, 0.14, HAT, 0, 0.34, 0),
      tube(0.161, 0.155, 0.035, SCARF, 0, 0.292, 0),
    ]);
    // Braids hang in front of the shoulders, clear of the backpack, and swing from the head.
    const braids = [-1, 1].map((s) => bone(head, s * 0.135, 0.12, 0.06, [
      ...Array.from({ length: 6 }, (_, i) =>
        ball(0.036 - i * 0.002, HAIR, (i % 2 ? 1 : -1) * 0.006, -0.02 - i * 0.049, 0.02 + i * 0.016, 1, 0.95, 0.9)),
      tube(0.026, 0.026, 0.026, SCARF, 0, -0.305, 0.112),
      ball(0.027, HAIR, 0, -0.345, 0.114, 0.85, 1.5, 0.85),
    ]));
    const arm = (s) => {
      const upper = bone(torso, s * 0.212, 0.41, 0, [
        ball(0.066, TUNIC, 0, 0, 0), tube(0.049, 0.06, 0.27, TUNIC, 0, -0.14, 0), tube(0.056, 0.056, 0.03, TRIM, 0, -0.25, 0)]);
      const lower = bone(upper, 0, -0.27, 0, [
        ball(0.044, WINTER ? TUNIC : SKIN, 0, 0, 0), tube(0.036, 0.044, 0.22, WINTER ? TUNIC : SKIN, 0, -0.11, 0), tube(0.047, 0.055, 0.12, LEATHER, 0, -0.14, 0), ball(0.047, GLOVE, 0, -0.26, 0.008, 0.85, 1.15, 1)]);
      return { upper, lower };
    };
    const leg = (s) => {
      const upper = bone(hips, s * 0.1, -0.05, 0, [tube(0.06, 0.082, 0.4, TROUSER, 0, -0.19, 0), ball(0.063, TROUSER, 0, -0.4, 0)]);
      const lower = bone(upper, 0, -0.4, 0, [
        tube(0.056, 0.069, 0.32, BOOT, 0, -0.19, 0), tube(0.077, 0.077, 0.045, LEATHER, 0, -0.05, 0),
        ball(0.085, BOOT, 0, -0.39, 0.045, 0.85, 0.68, 1.55), block(0.13, 0.025, 0.25, '#20150e', 0, -0.437, 0.045)]);
      return { upper, lower };
    };
    const armL = arm(1), armR = arm(-1), legL = leg(1), legR = leg(-1);

    // --- Sword: the blade runs along +z from a grip at the origin, and lives in a scabbard on her left hip ---
    const blade = tinted(new THREE.CylinderGeometry(0.023, 0.028, 0.62, 4).scale(1, 1, 0.24).translate(0, 0.4, 0).rotateX(Math.PI / 2), STEEL);
    const point = tinted(new THREE.ConeGeometry(0.023, 0.09, 4).scale(1, 1, 0.24).translate(0, 0.755, 0).rotateX(Math.PI / 2), STEEL);
    const sword = bone(hips, 0, 0, 0, [
      blade, point,
      block(0.17, 0.026, 0.03, BRASS, 0, 0, 0.075),
      tinted(new THREE.CylinderGeometry(0.015, 0.017, 0.14, 10).rotateX(Math.PI / 2), LEATHER),
      ball(0.026, BRASS, 0, 0, -0.082),
    ]);
    const sheath = new THREE.Group();
    sheath.position.set(0.225, 0.15, 0.19);
    sheath.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0.16, -0.6, -0.78).normalize());
    sheath.updateMatrix();
    bone(hips, 0, 0, 0, [
      tinted(new THREE.CylinderGeometry(0.038, 0.027, 0.7, 10).scale(1, 1, 0.5).rotateX(-Math.PI / 2).translate(0, 0, 0.45), LEATHER),
      tinted(new THREE.CylinderGeometry(0.041, 0.041, 0.04, 10).scale(1, 1, 0.55).rotateX(Math.PI / 2).translate(0, 0, 0.12), BRASS),
      tinted(new THREE.CylinderGeometry(0.03, 0.022, 0.06, 10).scale(1, 1, 0.55).rotateX(-Math.PI / 2).translate(0, 0, 0.79), BRASS),
    ].map((g) => g.applyMatrix4(sheath.matrix)));
    const action = swinging({ root, hips, torso, head, armR, sword, sheath });

    return {
      hips, torso, head, armL, armR, legL, legR, action,
      update({ t, phase, walk, run, air, ground, rising, squash }) {
        scarf.rotation.x = 0.45 + walk * 0.45 + run * 0.5 + air * 0.4 + Math.sin(t * 7) * (0.05 + 0.1 * walk);

        armL.upper.rotation.z += 0.1; // clear of the sword
        braids.forEach((b, i) => {
          // Cancel the torso's forward lean so they hang straight, then add bounce and wind.
          b.rotation.x = -(torso.rotation.x + head.rotation.x) - Math.abs(Math.cos(phase)) * (0.08 * walk + 0.14 * run) - air * (0.25 - rising * 0.2) + squash * 0.2;
          b.rotation.z = Math.sin(phase + i * 0.4) * 0.12 * walk * ground + Math.sin(t * 1.6 + i) * 0.025 + (i ? 1 : -1) * 0.05;
        });
      },
    };
  },
};

// --- Swinging the sword ---
// She draws from her left hip straight into a flat half-circle cut, left to right. Pressing again
// cuts back the other way. When there is no more to do she puts the sword away.
const DRAW = 0.13, CUT = 0.3, GUARD = 0.4, SHEATHE = 0.42; // seconds
const PAUSE = 0.22; // the least time she holds her guard before cutting back the other way
const HALF = Math.PI / 2, HAND = 0.265, GHOSTS = 24;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0), FORWARD = V(0, 0, 1);

// The pale crescent the blade leaves in the air
function createSweep(root) {
  const g = new THREE.BufferGeometry(), at = new Float32Array(GHOSTS * 6), tint = new Float32Array(GHOSTS * 6), index = [];
  for (let i = 0; i < GHOSTS - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  g.setAttribute('color', new THREE.BufferAttribute(tint, 3));
  g.setIndex(index);
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false, fog: false }));
  mesh.frustumCulled = mesh.visible = false;
  mesh.renderOrder = 12;
  root.add(mesh);
  let past = []; // { turn, base: [radius, height], tip: [radius, height], age }
  const polar = (p) => [Math.hypot(p.x, p.z), p.y];
  return {
    clear() { past = []; },
    add(base, tip) { past.push({ turn: Math.atan2(tip.x, tip.z), base: polar(base), tip: polar(tip), age: 0 }); },
    update(dt) {
      for (const p of past) p.age += dt;
      past = past.filter((p) => p.age < 0.16);
      mesh.visible = past.length > 1;
      if (!mesh.visible) return;
      for (let i = 0; i < GHOSTS; i++) {
        const s = (i / (GHOSTS - 1)) * (past.length - 1), n = Math.min(past.length - 2, Math.floor(s)), a = past[n], b = past[n + 1], k = s - n;
        const mix = (x, y) => x + (y - x) * k, turn = mix(a.turn, b.turn), glow = 0.3 * (1 - mix(a.age, b.age) / 0.16) ** 1.5;
        [a.base, a.tip].forEach((_, j) => {
          const [r, y] = j ? [mix(a.tip[0], b.tip[0]), mix(a.tip[1], b.tip[1])] : [mix(a.base[0], b.base[0]), mix(a.base[1], b.base[1])];
          at.set([Math.sin(turn) * r, y, Math.cos(turn) * r], i * 6 + j * 3);
          tint.fill(j ? glow : 0, i * 6 + j * 3, i * 6 + j * 3 + 3);
        });
      }
      g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true;
    },
  };
}

function swinging({ root, hips, torso, head, armR, sword, sheath }) {
  const pose = createPose({ hips, torso }), sweep = createSweep(root);
  const target = V(0, 0, 0), dir = V(0, 0, 0), pole = V(0, 0, 0), hand = V(0, 0, 0), tip = V(0, 0, 0), hilt = V(0, 0, 0), hiltDir = V(0, 0, 0);
  const q = new THREE.Quaternion(), out = new THREE.Quaternion(), basis = new THREE.Matrix4(), side = V(0, 0, 0), up = V(0, 0, 0);
  let stage = 'rest', time = 0, from = 1, again = false, cuts = 0; // `from`: 1 cuts from her left, -1 from her right
  const go = (next) => { stage = next; time = 0; if (next === 'cut') cuts++; };
  const stow = () => {
    sword.position.copy(sheath.position);
    sword.quaternion.copy(sheath.quaternion);
  };
  stow();

  // Where hand and blade are for a turn of the cut, from +1 (her left) to -1 (her right)
  const cut = (k) => {
    const a = k * HALF, r = 0.4 - 0.08 * k;
    target.set(Math.sin(a) * r, 1.17 + 0.05 * k, Math.cos(a) * r + 0.06);
    dir.set(Math.sin(a), 0.06 * k, Math.cos(a)).normalize();
  };
  function swing(dt) {
    time += dt;
    if (stage === 'draw' && time >= DRAW) { go('cut'); sweep.clear(); }
    if (stage === 'cut' && time >= CUT) go('guard');
    if (stage === 'guard' && again && time >= PAUSE) { again = false; from = -from; go('cut'); sweep.clear(); }
    if (stage === 'guard' && time >= GUARD) go('sheathe');
    if (stage === 'sheathe' && time >= SHEATHE) {
      go('rest');
      if (again) { again = false; from = 1; go('draw'); } else return stow();
    }

    // `k` is how far round the cut is; `w` is how much the move takes over from her walk.
    let k = from, w = 1, home = 0;
    if (stage === 'draw') { w = ease(time / (DRAW * 0.8)); home = 1 - ease((time - DRAW * 0.6) / (DRAW * 0.4)); }
    else if (stage === 'cut') { const s = time / CUT; k = from * (1 - 2 * (s < 0.5 ? 2 * s * s : 1 - 2 * (1 - s) ** 2)); }
    else k = -from;
    if (stage === 'sheathe') { home = ease(time / (SHEATHE * 0.6)); w = 1 - ease((time - SHEATHE * 0.68) / (SHEATHE * 0.32)); }

    // Her body winds up and unwinds with the blade; her eyes stay ahead.
    const twist = k * 0.62 * (1 - home) + home * 0.45;
    q.copy(torso.quaternion);
    torso.quaternion.slerp(out.setFromAxisAngle(UP, twist).multiply(q), w);
    head.quaternion.premultiply(out.setFromAxisAngle(UP, -twist * 0.8 * w));
    pose.refresh();

    hilt.copy(sheath.position).applyMatrix4(hips.matrix);
    hiltDir.set(0, 0, 1).applyQuaternion(sheath.quaternion).transformDirection(hips.matrix);
    cut(k);
    // Pull the blade clear along the scabbard before it starts to turn.
    const clear = Math.sin(Math.PI * home) * 0.3;
    target.lerp(hilt, home).addScaledVector(hiltDir, -clear);
    dir.lerp(hiltDir, ease(home * 1.3 - 0.15)).normalize();
    pole.set(-0.7, -0.7, -0.15);
    pose.reach(armR, target, pole, FORWARD, HAND, w);

    const sheathed = (stage === 'draw' && time < DRAW * 0.6) || (stage === 'sheathe' && time > SHEATHE * 0.64);
    if (sheathed) return stow();
    pose.hand(armR, HAND, hand);
    side.crossVectors(UP, dir).normalize();
    up.crossVectors(dir, side);
    q.setFromRotationMatrix(basis.makeBasis(side, up, dir));
    if (stage === 'cut') sweep.add(tip.copy(hand).addScaledVector(dir, 0.3), hilt.copy(hand).addScaledVector(dir, 0.8));
    // The sword hangs from the hips, so undo their movement.
    basis.copy(hips.matrix).invert();
    sword.position.copy(hand).applyMatrix4(basis);
    sword.quaternion.copy(out.copy(hips.quaternion).invert()).multiply(q);
  }

  return {
    hold: false, aim: null, aiming: false,
    get busy() { return stage !== 'rest'; },
    get cutting() { return stage === 'cut'; },
    // Sword out and swinging: she can only walk, as the others do while they shoot. Putting it away frees her.
    get attacking() { return stage !== 'rest' && stage !== 'sheathe'; },
    get cuts() { return cuts; },
    // A new press lines up the next cut. A button just held down repeats only once she has held her
    // guard for the pause, so one press is one cut.
    begin(aimed, loose, hold, fresh = true) {
      if (stage === 'rest') { from = 1; go('draw'); return true; }
      if (again) return false;
      if (!fresh && !(stage === 'guard' && time >= PAUSE) && stage !== 'sheathe') return false;
      return (again = true);
    },
    update(dt) {
      if (stage !== 'rest') swing(dt);
      sweep.update(dt);
    },
  };
}
