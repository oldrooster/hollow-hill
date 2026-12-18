import * as THREE from 'three';
import { WINTER } from './season.js';
import { createPose, ease } from './pose.js';
import { starMesh } from './arrows.js';

// The fourth hero: a ninja in a dark suit (snow-white in winter) with a cloth mask, a red headband and
// sash, bandaged forearms and a short sword across her back. She throws stars from a pouch at her hip,
// one hand after the other. Add ?hero=ninja to play her.

const SKIN = '#e2b08c', SUIT = WINTER ? '#dfe3ea' : '#33363f', SUIT_DARK = WINTER ? '#b9c0cb' : '#24262d';
const RED = '#b5332e', WRAP = '#d9d4c8', HAIR = '#16120f', BOOT = '#1c1b1f', SOLE = '#0f0e10', STEEL = '#9aa4ae', SHEATH = '#2a1d16', GOLD = '#c79a48';

// What each colour is made of: 0 skin, 1 cloth, 2 leather, 3 hair or wood, 4 glossy (eyes, steel)
const madeOf = {
  [SUIT]: 1, [SUIT_DARK]: 1, [RED]: 1, [WRAP]: 1,
  [BOOT]: 2, [SOLE]: 2, [SHEATH]: 2, [HAIR]: 3, [STEEL]: 4, [GOLD]: 4, '#fbf6ee': 4, '#3b2a20': 4, '#100c0a': 4, '#ffffff': 4,
};

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const darker = (color) => `#${new THREE.Color(color).multiplyScalar(0.72).getHexString()}`;

export const ninja = {
  madeOf,
  dyed: { garment: 'suit', color: SUIT, usual: WINTER ? 'Cream' : 'Charcoal' },
  dye: (color) => ({ [SUIT]: color, [SUIT_DARK]: darker(color) }),
  build({ root, bone, tinted, ball, tube, block }) {
    const hips = bone(root, 0, 0.9, 0, [
      ball(0.16, SUIT, 0, 0, 0, 1.05, 0.75, 0.85),
      tube(0.175, 0.165, 0.12, RED, 0, 0.03, 0, 1, 0.82), // the sash
      ball(0.05, RED, 0.06, 0.03, -0.15, 1.2, 0.9, 0.7), // its knot, and two tails hanging behind
      ...[-1, 1].map((s) => tinted(new THREE.BoxGeometry(0.06, 0.3, 0.012).translate(0, -0.15, 0).rotateZ(s * 0.12).translate(0.06 + s * 0.03, 0.02, -0.16), RED)),
      block(0.11, 0.1, 0.06, SHEATH, -0.2, -0.04, 0.06), // the star pouch at her right hip
      block(0.1, 0.02, 0.065, SUIT_DARK, -0.2, 0.015, 0.06),
    ]);
    const torso = bone(hips, 0, 0.06, 0, [
      tube(0.15, 0.175, 0.4, SUIT, 0, 0.22, 0, 1, 0.78),
      ball(0.18, SUIT, 0, 0.41, 0, 1, 0.45, 0.8),
      // Crossed lapels of the jacket
      ...[-1, 1].map((s) => tinted(new THREE.BoxGeometry(0.05, 0.3, 0.012).rotateZ(s * 0.5).translate(s * 0.045, 0.3, 0.128), SUIT_DARK)),
      // A short sword across her back, its grip over her right shoulder
      tinted(new THREE.BoxGeometry(0.045, 0.62, 0.03).rotateZ(-0.7).translate(0.02, 0.32, -0.17), SHEATH),
      tinted(new THREE.CylinderGeometry(0.018, 0.018, 0.18, 6).rotateZ(-0.7).translate(-0.24, 0.6, -0.17), RED),
      tinted(new THREE.BoxGeometry(0.08, 0.012, 0.05).rotateZ(-0.7).translate(-0.18, 0.54, -0.17), GOLD),
      tinted(new THREE.TorusGeometry(0.085, 0.028, 8, 16).rotateX(Math.PI / 2).translate(0, 0.52, 0), SUIT_DARK), // collar
    ]);
    const head = bone(torso, 0, 0.54, 0, [
      tube(0.06, 0.06, 0.1, SUIT_DARK, 0, 0.02, 0),
      ball(0.15, SKIN, 0, 0.17, 0, 0.95, 1.08, 0.98),
      ball(0.158, HAIR, 0, 0.2, -0.035, 1, 1.03, 0.98),
      ball(0.153, SUIT, 0, 0.125, 0.012, 1.0, 0.56, 1.0), // the mask, over nose and mouth
      ...[-1, 1].flatMap((s) => [
        ball(0.025, '#fbf6ee', s * 0.055, 0.19, 0.128, 1, 1.0, 0.6),
        ball(0.0185, '#3b2a20', s * 0.054, 0.19, 0.1365, 1, 1.05, 0.5),
        ball(0.011, '#100c0a', s * 0.0535, 0.19, 0.1435, 1, 1.05, 0.5),
        ball(0.005, '#ffffff', s * 0.0535 + 0.006, 0.197, 0.1475),
        tinted(new THREE.BoxGeometry(0.05, 0.008, 0.012).rotateZ(s * 0.28).translate(s * 0.058, 0.228, 0.138), HAIR), // determined brows
      ]),
      tube(0.162, 0.16, 0.04, RED, 0, 0.255, -0.01), // headband, with its tails streaming behind
      ...[-1, 1].map((s) => tinted(new THREE.BoxGeometry(0.035, 0.012, 0.26).translate(0, 0, -0.13).rotateY(s * 0.25).rotateX(0.5).translate(s * 0.03, 0.25, -0.15), RED)),
      ball(0.06, HAIR, 0, 0.36, -0.1), // a high ponytail
      tinted(new THREE.CylinderGeometry(0.05, 0.015, 0.34, 8).translate(0, -0.17, 0).rotateX(-0.5).translate(0, 0.37, -0.14), HAIR),
    ]);
    const arm = (s) => {
      const upper = bone(torso, s * 0.21, 0.41, 0, [ball(0.068, SUIT, 0, 0, 0, 1.1, 1, 1.1), tube(0.05, 0.062, 0.24, SUIT, 0, -0.11, 0)]);
      const lower = bone(upper, 0, -0.27, 0, [
        ball(0.042, WRAP, 0, 0, 0), tube(0.034, 0.042, 0.22, WRAP, 0, -0.11, 0),
        ...[0.05, 0.1, 0.15].map((y) => tube(0.04, 0.04, 0.008, SUIT_DARK, 0, -y, 0)), // lines of the bandage
        ball(0.042, BOOT, 0, -0.25, 0.008, 0.85, 1.15, 1), // a dark glove
      ]);
      return { upper, lower };
    };
    const leg = (s) => {
      const upper = bone(hips, s * 0.1, -0.05, 0, [tube(0.075, 0.085, 0.42, SUIT, 0, -0.19, 0), ball(0.07, SUIT, 0, -0.4, 0)]);
      const lower = bone(upper, 0, -0.4, 0, [
        tube(0.06, 0.07, 0.16, SUIT, 0, -0.08, 0),
        tube(0.05, 0.058, 0.2, WRAP, 0, -0.24, 0), // wrapped shins
        ball(0.078, BOOT, 0, -0.39, 0.045, 0.85, 0.66, 1.5), block(0.12, 0.025, 0.23, SOLE, 0, -0.437, 0.045),
        block(0.006, 0.05, 0.06, SOLE, 0.012, -0.4, 0.12), // the split toe
      ]);
      return { upper, lower };
    };
    const armL = arm(1), armR = arm(-1), legL = leg(1), legR = leg(-1);
    const action = throwing({ root, hips, torso, head, armL, armR });

    return {
      hips, torso, head, armL, armR, legL, legR, action,
      update({ walk, run }) {
        // A ready crouch: knees soft, arms a little out from her sides
        armL.upper.rotation.z += 0.08;
        armR.upper.rotation.z -= 0.08;
        hips.position.y -= 0.02 * (1 - walk) * (1 - run);
      },
    };
  },
};

// --- Throwing a star ---
// A quick flick, one hand then the other. Seconds from the start: the hand comes back across her
// chest with a star, whips out along the aim and lets go, then drops.
const COCK = 0.08, RELEASE = 0.14, DONE = 0.3;
const UP = V(0, 1, 0);

function throwing({ root, hips, torso, head, armL, armR }) {
  const pose = createPose({ hips, torso });
  const star = starMesh();
  star.visible = false;
  root.add(star);
  const aim = V(0, 0, 0), up = V(0, 0, 0), target = V(0, 0, 0), from = V(0, 0, 0), to = V(0, 0, 0), hand = V(0, 0, 0), pole = V(0, 0, 0);
  const q = new THREE.Quaternion(), tilt = new THREE.Quaternion();
  let time = 0, onLoose = null, rise = 0, side = 1; // side 1 throws with her right hand, -1 her left

  const action = {
    busy: false, hold: false, aim: null,
    get aiming() { return action.busy; },
    begin(aimed, loose) {
      if (action.busy) return false;
      Object.assign(action, { busy: true, aim: { ...aimed } });
      time = 0;
      rise = aimed.rise;
      onLoose = loose;
      side = -side;
      return true;
    },
    update(dt) {
      if (!action.busy) return;
      const before = time;
      time += dt;
      if (time >= DONE) {
        action.busy = false;
        star.visible = false;
        return;
      }
      rise += (action.aim.rise - rise) * Math.min(1, dt * 30);
      aim.set(0, Math.sin(rise), Math.cos(rise));
      up.set(0, Math.cos(rise), -Math.sin(rise));
      const w = ease(time / 0.05) * (1 - ease((time - RELEASE) / (DONE - RELEASE)));
      const arm = side > 0 ? armR : armL, x = -side; // her right hand is at -x

      // Shoulders wind towards the throwing hand's side, then snap round.
      const twist = time < COCK ? ease(time / COCK) : 1 - ease((time - COCK) / (RELEASE - COCK)) * 1.6;
      q.setFromAxisAngle(UP, x * 0.45 * twist * w);
      tilt.setFromAxisAngle(V(1, 0, 0), -rise * 0.35 * w);
      torso.quaternion.multiply(q).multiply(tilt);
      head.quaternion.multiply(q.invert());
      pose.refresh();

      // Hand: cocked by the opposite shoulder, then flung out along the aim.
      from.set(-x * 0.14, 1.38, 0.14);
      to.set(x * 0.1, 1.42, 0).addScaledVector(aim, 0.56);
      if (time < COCK) target.set(x * 0.2, 0.95, 0.05).lerp(from, ease(time / COCK));
      else target.copy(from).lerp(to, ease((time - COCK) / (RELEASE - COCK)));
      pole.set(x * 0.9, -0.4, -0.3);
      pose.reach(arm, target, pole, up, 0.25, w);
      pose.hand(arm, 0.26, hand);

      star.visible = time < RELEASE;
      star.position.copy(hand);
      star.rotation.set(1.2, 0, x * 0.3);
      if (time >= RELEASE && before < RELEASE) {
        root.updateMatrixWorld();
        onLoose?.(root.localToWorld(hand.clone().addScaledVector(aim, 0.08)), action.aim, 'star');
      }
    },
  };
  return action;
}
