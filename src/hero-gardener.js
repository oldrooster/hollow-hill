import * as THREE from 'three';
import { WINTER } from './season.js';
import { createPose, ease } from './pose.js';
import { pumpkinMesh } from './arrows.js';

// The third hero: a gardener in a straw hat with a sunflower, a patched dress and an apron, with a
// sack of little pumpkins at her hip and a wooden slingshot to fling them. Add ?hero=gardener to play her.

const SKIN = '#c98d66', DRESS = WINTER ? '#7a4f8c' : '#b8553f', PATCH = '#d8b25a', PATCH2 = '#6f8f5a', APRON = '#efe4cc', HAIR = '#6a3418';
const BOOT = '#4a3020', STRAW = '#e2c27a', BAND = '#5b7d3e', PETAL = '#f2c230', SEED = '#5a3818', SACK = '#a88a5c', WOOD = '#8a5a32', SOLE = '#20150e';
const WOOL = WINTER ? '#e9e2d4' : SKIN; // winter sleeves and stockings

// What each colour is made of: 0 skin, 1 cloth, 2 leather, 3 hair or wood, 4 glossy (eyes)
const madeOf = {
  [DRESS]: 1, [PATCH]: 1, [PATCH2]: 1, [APRON]: 1, [STRAW]: 1, [BAND]: 1, [PETAL]: 1, [SACK]: 1, '#e9e2d4': 1,
  [BOOT]: 2, [SOLE]: 2, [HAIR]: 3, [WOOD]: 3, [SEED]: 3, '#fbf6ee': 4, '#5a3a22': 4, '#1a1410': 4, '#ffffff': 4,
};

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export const gardener = {
  madeOf,
  dyed: { garment: 'dress', color: DRESS, usual: 'Red' },
  dye: (color) => ({ [DRESS]: color }),
  build({ root, bone, tinted, ball, tube, block }) {
    const hips = bone(root, 0, 0.9, 0, [
      ball(0.16, DRESS, 0, 0, 0, 1.05, 0.75, 0.85),
      tube(0.3, 0.16, 0.46, DRESS, 0, -0.14, 0, 1, 0.86), // a full skirt to the knee
      tube(0.305, 0.3, 0.035, PATCH, 0, -0.36, 0, 1, 0.86),
      block(0.1, 0.1, 0.02, PATCH2, 0.14, -0.2, 0.235), // patches
      block(0.08, 0.09, 0.02, PATCH, -0.17, -0.27, -0.23),
      // The apron wraps the front of the skirt.
      tinted(new THREE.CylinderGeometry(0.175, 0.298, 0.4, 14, 1, true, -0.75, 1.5).scale(1, 1, 0.88).translate(0, -0.15, 0.004), APRON),
      tinted(new THREE.CylinderGeometry(0.255, 0.27, 0.09, 8, 1, true, -0.1, 0.55).scale(1, 1, 0.9).translate(0, -0.21, 0.006), PATCH2), // a pocket
      // A sack of pumpkins at her right hip
      ball(0.14, SACK, -0.29, -0.1, -0.02, 0.9, 1.1, 0.9),
      tube(0.08, 0.1, 0.05, SACK, -0.29, 0.05, -0.02),
      ball(0.075, '#e07a22', -0.26, 0.1, 0.02, 1.15, 0.85, 1.15), ball(0.065, '#d86d1c', -0.33, 0.09, -0.05, 1.15, 0.85, 1.15),
      block(0.03, 0.3, 0.02, BOOT, -0.16, 0.05, 0.1),
    ]);
    const torso = bone(hips, 0, 0.06, 0, [
      tube(0.15, 0.18, 0.4, DRESS, 0, 0.22, 0, 1, 0.78),
      ball(0.185, DRESS, 0, 0.41, 0, 1, 0.45, 0.8),
      tinted(new THREE.CylinderGeometry(0.168, 0.157, 0.24, 12, 1, true, -0.6, 1.2).scale(1, 1, 0.82).translate(0, 0.2, 0.004), APRON), // apron bib
      ...[-1, 1].map((s) => tinted(new THREE.BoxGeometry(0.03, 0.26, 0.012).rotateX(-0.25).translate(s * 0.09, 0.42, 0.1), APRON)), // straps
      block(0.02, 0.1, 0.012, '#b8bec4', 0.04, 0.25, 0.14), // a trowel in the bib
      tinted(new THREE.TorusGeometry(0.09, 0.03, 8, 16).rotateX(Math.PI / 2).translate(0, 0.52, 0), APRON), // collar
    ]);
    const head = bone(torso, 0, 0.54, 0, [
      tube(0.06, 0.06, 0.1, SKIN, 0, 0.02, 0),
      ball(0.15, SKIN, 0, 0.17, 0, 0.95, 1.08, 0.98),
      ball(0.158, HAIR, 0, 0.19, -0.03, 1, 1.05, 0.98),
      ball(0.02, SKIN, 0, 0.152, 0.15),
      ...[-1, 1].flatMap((s) => [
        ball(0.025, '#fbf6ee', s * 0.055, 0.183, 0.128, 1, 1.15, 0.6),
        ball(0.0185, '#5a3a22', s * 0.054, 0.183, 0.1365, 1, 1.2, 0.5),
        ball(0.011, '#1a1410', s * 0.0535, 0.183, 0.1435, 1, 1.2, 0.5),
        ball(0.005, '#ffffff', s * 0.0535 + 0.006, 0.191, 0.1475),
        tinted(new THREE.BoxGeometry(0.046, 0.006, 0.012).rotateZ(s * -0.2).translate(s * 0.057, 0.222, 0.138), HAIR),
        ball(0.026, '#e8927c', s * 0.083, 0.136, 0.112, 1, 0.7, 0.5),
        ...[0, 1, 2].map((i) => ball(0.008, '#a8603c', s * (0.07 + i * 0.016), 0.15 + (i % 2) * 0.012, 0.125 - i * 0.008)), // freckles
        ball(0.075, HAIR, s * 0.15, 0.12, -0.02, 0.9, 1.1, 1), // bunches
        ball(0.055, HAIR, s * 0.17, 0.04, -0.01, 0.85, 1.1, 0.9),
        tube(0.025, 0.025, 0.02, BAND, s * 0.14, 0.18, -0.02),
      ]),
      tinted(new THREE.TorusGeometry(0.03, 0.006, 6, 12, Math.PI * 0.8).rotateZ(Math.PI * 1.1).translate(0, 0.118, 0.14), '#b8504a'), // smile
      tube(0.31, 0.29, 0.02, STRAW, 0, 0.27, -0.01, 1, 1.02), // a wide straw hat
      tube(0.16, 0.13, 0.13, STRAW, 0, 0.34, -0.01),
      tube(0.163, 0.158, 0.035, BAND, 0, 0.3, -0.01),
      ...Array.from({ length: 10 }, (_, i) => {
        const a = (i / 10) * Math.PI * 2;
        return ball(0.028, PETAL, 0.12 + Math.cos(a) * 0.035, 0.33 + Math.sin(a) * 0.035, 0.1, 1, 0.5, 0.35);
      }), // a sunflower in the band
      ball(0.024, SEED, 0.12, 0.33, 0.11, 1, 1, 0.5),
    ]);
    const arm = (s) => {
      const upper = bone(torso, s * 0.21, 0.41, 0, [ball(0.07, DRESS, 0, 0, 0, 1.1, 1, 1.1), tube(0.045, 0.06, 0.14, DRESS, 0, -0.06, 0), tube(0.045, 0.045, 0.16, WOOL, 0, -0.19, 0)]);
      const lower = bone(upper, 0, -0.27, 0, [ball(0.042, WOOL, 0, 0, 0), tube(0.034, 0.042, 0.22, WOOL, 0, -0.11, 0), ball(0.042, SKIN, 0, -0.25, 0.008, 0.85, 1.15, 1)]);
      return { upper, lower };
    };
    const leg = (s) => {
      const upper = bone(hips, s * 0.1, -0.05, 0, [tube(0.058, 0.075, 0.4, WOOL, 0, -0.19, 0), ball(0.06, WOOL, 0, -0.4, 0)]);
      const lower = bone(upper, 0, -0.4, 0, [
        tube(0.055, 0.066, 0.3, BOOT, 0, -0.2, 0), tube(0.07, 0.07, 0.035, BOOT, 0, -0.06, 0),
        ball(0.084, BOOT, 0, -0.39, 0.045, 0.85, 0.68, 1.5), block(0.13, 0.025, 0.24, SOLE, 0, -0.437, 0.045)]);
      return { upper, lower };
    };
    const armL = arm(1), armR = arm(-1), legL = leg(1), legR = leg(-1);

    // --- The slingshot: a forked stick, its grip at the origin and the fork pointing up +y ---
    const fork = bone(root, 0, 0, 0, [
      tinted(new THREE.CylinderGeometry(0.018, 0.02, 0.16, 7).translate(0, -0.03, 0), WOOD),
      ...[-1, 1].map((s) => tinted(new THREE.CylinderGeometry(0.013, 0.017, 0.14, 6).translate(0, 0.07, 0).rotateZ(-s * 0.45).translate(0, 0.045, 0), WOOD)),
      tinted(new THREE.TorusGeometry(0.02, 0.006, 5, 10).rotateX(Math.PI / 2).translate(0, -0.06, 0), BAND),
    ]);
    // The band: two halves from the prong tips to the pouch
    const tips = [-1, 1].map((s) => V(s * Math.sin(0.45) * 0.14, 0.045 + Math.cos(0.45) * 0.14, 0));
    const halves = [0, 1].map(() => bone(root, 0, 0, 0, [tinted(new THREE.CylinderGeometry(0.006, 0.006, 1, 4).translate(0, 0.5, 0), '#7a3b2a')]));
    const pouch = bone(root, 0, 0, 0, [block(0.07, 0.05, 0.03, BOOT, 0, 0, 0)]);
    const action = slinging({ root, hips, torso, head, armL, armR, fork, tips, halves, pouch, sack: V(-0.27, 0.92, 0) });

    return {
      hips, torso, head, armL, armR, legL, legR, action,
      update({ walk, run, air }) {
        armL.upper.rotation.z += 0.05;
        if (!action.busy) action.rest(walk, run, air); // the slingshot tucked in her apron strings
      },
    };
  },
};

// --- Flinging a pumpkin ---
// A slow, deliberate shot. Seconds from the start: hand into the sack, pumpkin into the pouch, the band
// hauled back to her cheek, let go, and arms down again.
const FETCH = 0.4, LOAD = 0.85, DRAWN = 1.55, LOOSE = 1.7, LOWER = 1.95, DONE = 2.35;
const UP = V(0, 1, 0);

function slinging({ root, hips, torso, head, armL, armR, fork, tips, halves, pouch, sack }) {
  const pose = createPose({ hips, torso });
  const pumpkin = pumpkinMesh();
  pumpkin.visible = false;
  root.add(pumpkin);
  const aim = V(0, 0, 0), up = V(0, 0, 0), grip = V(0, 0, 0), cheek = V(0, 0, 0), hand = V(0, 0, 0), target = V(0, 0, 0), pole = V(0, 0, 0);
  const at = V(0, 0, 0), dir = V(0, 0, 0), side = V(0, 0, 0), q = new THREE.Quaternion(), basis = new THREE.Matrix4();
  let time = 0, waited = 0, onLoose = null, rise = 0;

  // Sets the slingshot's place and the band's two halves, out to the pouch at `p`
  const band = (p) => {
    fork.updateMatrix();
    halves.forEach((h, i) => {
      at.copy(tips[i]).applyMatrix4(fork.matrix);
      h.position.copy(at);
      dir.subVectors(p, at);
      h.scale.y = Math.max(0.001, dir.length());
      h.quaternion.setFromUnitVectors(UP, dir.normalize());
    });
    pouch.position.copy(p);
    pouch.quaternion.copy(fork.quaternion);
  };
  const action = {
    busy: false, hold: false, aim: null,
    get aiming() { return action.busy && time < LOWER; },
    begin(aimed, loose, hold) {
      if (action.busy) return false;
      Object.assign(action, { busy: true, hold, aim: { ...aimed } });
      time = waited = 0;
      rise = aimed.rise;
      onLoose = loose;
      return true;
    },
    // Not in use: the slingshot rides at her waist, the band slack.
    rest() {
      hips.updateMatrix();
      fork.position.set(0.17, 0.02, 0.2).applyMatrix4(hips.matrix);
      fork.quaternion.copy(hips.quaternion).multiply(q.setFromAxisAngle(V(0, 0, 1), 0.5));
      fork.updateMatrix();
      band(at.set(0, 0.17, -0.02).applyMatrix4(fork.matrix));
    },
    update(dt) {
      if (!action.busy) return;
      const before = time;
      time += dt;
      if (action.hold && time >= LOOSE && (waited += dt) < 0.5) time = LOOSE - 0.001; // wait for word, but not for ever
      if (time >= DONE) {
        action.busy = false;
        pumpkin.visible = false;
        return;
      }
      rise += (action.aim.rise - rise) * Math.min(1, dt * 18);
      const w = ease(time / 0.3) * (1 - ease((time - LOWER) / (DONE - LOWER)));
      const loosed = time >= LOOSE;
      aim.set(0, Math.sin(rise), Math.cos(rise));
      up.set(0, Math.cos(rise), -Math.sin(rise));

      // She squares up, a little turned, leaning back as she hauls on the band.
      const draw = loosed ? 0 : ease((time - LOAD) / (DRAWN - LOAD));
      q.setFromAxisAngle(UP, -0.25 * w);
      torso.quaternion.slerp(q.multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -rise * 0.4 - draw * 0.08)), w);
      head.quaternion.slerp(new THREE.Quaternion().setFromAxisAngle(UP, 0.2).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -rise * 0.6)), w);
      pose.refresh();

      // Left hand holds the slingshot out along the aim; it rises from her side as she loads.
      const raise = ease((time - 0.1) / (LOAD - 0.1));
      grip.set(0.06, 1.38, 0.1).addScaledVector(aim, 0.52 * raise).add(target.set(0.18, -0.45, 0.15).multiplyScalar(1 - raise));
      pose.reach(armL, grip, pole.set(0.8, -0.6, 0), up, 0.25, w);
      pose.hand(armL, 0.25, hand);
      fork.position.copy(hand);
      side.crossVectors(up, aim).normalize();
      fork.quaternion.setFromRotationMatrix(basis.makeBasis(side, up, aim)).slerp(q.setFromAxisAngle(V(0, 0, 1), 0.5), 1 - raise);

      // Right hand: into the sack, up to the pouch with a pumpkin, then back to her cheek.
      cheek.set(-0.1, 1.55, 0.12).addScaledVector(aim, -0.05);
      fork.updateMatrix();
      const pouchRest = V(0, 0.17, -0.02).applyMatrix4(fork.matrix);
      const toPouch = ease((time - FETCH) / (LOAD - FETCH));
      if (loosed) target.copy(cheek).addScaledVector(aim, -0.08 * ease((time - LOOSE) / 0.15));
      else if (time < FETCH) target.copy(sack).lerp(V(-0.2, 1.0, 0.1), 1 - ease(time / FETCH));
      else if (time < LOAD) target.copy(sack).lerp(pouchRest, toPouch);
      else target.copy(pouchRest).lerp(cheek, draw);
      pole.set(-0.9, -0.3, -0.3);
      pose.reach(armR, target, pole, up, 0.26, w);
      pose.hand(armR, 0.27, hand);

      // The band follows her hand while she holds the pouch, and snaps back when she lets go.
      if (time >= LOAD && !loosed) band(hand);
      else if (loosed) {
        const snap = Math.max(0, 1 - (time - LOOSE) / 0.12);
        band(at.copy(pouchRest).lerp(cheek, snap * 0.3));
      } else band(pouchRest);

      pumpkin.visible = !loosed && time > FETCH * 0.8;
      if (pumpkin.visible) pumpkin.position.copy(time < LOAD ? hand : at.copy(hand).addScaledVector(aim, 0.04));
      if (loosed && before < LOOSE) {
        root.updateMatrixWorld();
        onLoose?.(root.localToWorld(at.copy(cheek).addScaledVector(aim, 0.1)), action.aim, 'pumpkin');
      }
    },
  };
  return action;
}
