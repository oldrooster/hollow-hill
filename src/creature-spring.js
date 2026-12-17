import { THREE, ball, limb, stick, paint, merge, part, skin, glowing, jolt, damp, ease } from './creature-kit.js';
import { clamp, lerp } from './noise.js';

// Spring: a dappled fawn by day; by night a tall, gaunt, hunched thing with long arms and a pale
// antlered skull for a face.

let shapes;
function blueprint() {
  if (shapes) return shapes;
  const SKIN = '#28222a', DARK = '#17131a', BONE = '#d9cfb6', TIP = '#8a7e6a';
  const COAT = '#a8734f', PALE = '#f1e2c8', HOOF = '#3b2a20';
  const rib = (y, r, color) => paint(new THREE.TorusGeometry(r, 0.012, 4, 12, Math.PI).rotateX(Math.PI / 2).scale(1, 1, 0.75).translate(0, y, 0.01), color);
  const antler = (s) => {
    const p = [[s * 0.07, 0.15, -0.03], [s * 0.2, 0.34, -0.09], [s * 0.3, 0.55, -0.06], [s * 0.36, 0.78, -0.12]];
    return [
      stick(p[0], p[1], 0.022, 0.017, BONE), stick(p[1], p[2], 0.017, 0.013, BONE), stick(p[2], p[3], 0.013, 0.006, TIP),
      stick(p[1], [s * 0.14, 0.5, 0.06], 0.012, 0.005, TIP), stick(p[2], [s * 0.2, 0.74, 0.04], 0.01, 0.004, TIP),
      stick(p[2], [s * 0.48, 0.62, -0.02], 0.01, 0.004, TIP),
    ];
  };
  const claws = () => [-1, 0, 1].map((i) => stick([i * 0.025, -0.66, 0.01], [i * 0.04, -0.86, 0.07], 0.012, 0.002, BONE, 4));
  const spots = [];
  for (let i = 0; i < 14; i++) {
    const side = i % 2 ? 1 : -1, z = -0.28 + (Math.floor(i / 2) / 6) * 0.5, up = 0.1 + ((i * 7) % 3) * 0.035;
    spots.push(ball(0.022, PALE, side * Math.sqrt(Math.max(0.001, 1 - (z / 0.4) ** 2)) * 0.16 * (1 - up), up, z, 1, 0.7, 1.2, 6, 4));
  }
  shapes = {
    pelvis: merge([ball(0.15, DARK, 0, 0, 0, 1, 0.65, 0.75)]),
    torso: merge([
      limb(0.32, 0.06, 0.09, SKIN).translate(0, 0.3, 0), // thin waist
      ball(0.2, SKIN, 0, 0.45, 0, 1.05, 1.25, 0.72), // ribcage
      [0.36, 0.43, 0.5, 0.57].map((y, i) => rib(y, 0.205 - i * 0.004, '#3a3236')),
      ball(0.11, SKIN, 0, 0.12, 0.02, 1, 0.8, 0.7), // belly
      stick([-0.3, 0.64, 0], [0.3, 0.64, 0], 0.055, 0.055, SKIN, 7), // shoulders
      ball(0.07, SKIN, 0.29, 0.64, 0), ball(0.07, SKIN, -0.29, 0.64, 0),
      stick([0, 0.62, 0.02], [0, 0.82, 0.08], 0.05, 0.04, SKIN), // neck
      [0.08, 0.2, 0.32, 0.44, 0.56].map((y) => ball(0.025, BONE, 0, y, -0.12 - Math.sin(y * 3) * 0.03)), // spine knobs
    ]),
    head: merge([
      ball(0.12, BONE, 0, 0.06, 0, 1, 1.02, 1.25), // skull
      paint(new THREE.CylinderGeometry(0.035, 0.08, 0.26, 7).rotateX(Math.PI / 2).translate(0, 0.0, 0.2), BONE), // long snout
      ball(0.034, '#050405', 0.058, 0.075, 0.11), ball(0.034, '#050405', -0.058, 0.075, 0.11), // sockets
      paint(new THREE.BoxGeometry(0.09, 0.025, 0.2).translate(0, -0.06, 0.17), TIP), // jaw
      [-1, 1].flatMap((s) => [0, 1, 2, 3].map((i) => stick([s * 0.02, -0.04, 0.1 + i * 0.045], [s * 0.022, -0.075, 0.11 + i * 0.045], 0.006, 0.001, BONE, 3))), // teeth
      antler(1), antler(-1),
    ]),
    eyes: merge([ball(0.026, '#ffffff', 0.058, 0.077, 0.142, 1, 0.8, 0.55), ball(0.026, '#ffffff', -0.058, 0.077, 0.142, 1, 0.8, 0.55)]),
    thigh: merge([limb(0.56, 0.075, 0.048, SKIN)]),
    shin: merge([limb(0.6, 0.05, 0.03, DARK), paint(new THREE.BoxGeometry(0.09, 0.05, 0.24).translate(0, -0.6, 0.07), DARK),
      [-1, 0, 1].map((i) => stick([i * 0.03, -0.61, 0.17], [i * 0.04, -0.62, 0.27], 0.012, 0.002, BONE, 4))]),
    upperArm: merge([limb(0.58, 0.05, 0.036, SKIN)]),
    forearm: merge([limb(0.62, 0.038, 0.026, DARK), ball(0.045, DARK, 0, -0.64, 0, 1, 1.2, 0.7), claws()]),

    fawnBody: merge([
      ball(0.23, COAT, 0, 0, 0, 0.82, 0.88, 1.75, 14, 10),
      ball(0.17, PALE, 0, -0.08, 0.02, 0.8, 0.6, 1.7), // belly
      spots,
      paint(new THREE.ConeGeometry(0.045, 0.12, 6).rotateX(-0.6).translate(0, 0.08, -0.38), PALE), // tail
    ]),
    fawnHead: merge([
      paint(new THREE.CylinderGeometry(0.055, 0.07, 0.3, 8).translate(0, 0.15, 0), COAT), // neck
      ball(0.1, COAT, 0, 0.33, 0.03, 0.85, 0.9, 1.15, 14, 10),
      ball(0.06, PALE, 0, 0.3, 0.12, 0.85, 0.75, 1.2), // muzzle
      ball(0.022, '#1a1210', 0, 0.31, 0.19),
      ball(0.027, '#140d0b', 0.068, 0.355, 0.08), ball(0.027, '#140d0b', -0.068, 0.355, 0.08), // big eyes
      ball(0.008, '#ffffff', 0.08, 0.37, 0.095, 1, 1, 1, 6, 4), ball(0.008, '#ffffff', -0.056, 0.37, 0.1, 1, 1, 1, 6, 4),
      [-1, 1].map((s) => paint(new THREE.SphereGeometry(0.06, 8, 6).scale(0.7, 1.45, 0.25).rotateZ(-s * 1.0).translate(s * 0.125, 0.43, -0.03), COAT)),
      [-1, 1].map((s) => paint(new THREE.SphereGeometry(0.045, 8, 6).scale(0.58, 1.3, 0.12).rotateZ(-s * 1.0).translate(s * 0.122, 0.43, -0.015), '#e8c9b4')),
    ]),
    fawnThigh: merge([limb(0.28, 0.055, 0.032, COAT), ball(0.034, COAT, 0, -0.28, 0)]),
    fawnShin: merge([limb(0.28, 0.03, 0.02, COAT), limb(0.04, 0.022, 0.025, HOOF).translate(0, -0.28, 0)]),
  };
  return shapes;
}

export const spring = {
  name: 'spring',
  hit: { r: 0.42, lo: 0.15, hi: 2.3 }, // a standing cylinder, for arrows and the sword
  bar: 2.75, // hit points shown this high
  burstAt: 0.6,
  fall: 'x',
  day: { speed: 0.7 },
  night: { speed: 2.0, reach: 1.75, lands: 2.05, wind: 0.45, strike: 0.57, end: 1.15, rest: 0.7 },
  gore: { bits: ['#7a0a0c', '#7a0a0c', '#7a0a0c', '#d9cfb6'], pool: '#5e0508', tint: [0.3, 0.07, 0.08] },

  build() {
    const s = blueprint();
    const material = skin(0.88), coat = skin(0.8), glow = glowing('#ff5a2e');
    const day = new THREE.Group(), night = new THREE.Group();
    const hips = part(night, s.pelvis, material, 0, 1.13, 0);
    const torso = part(hips, s.torso, material, 0, 0.04, 0);
    const head = part(torso, s.head, material, 0, 0.84, 0.09);
    part(head, s.eyes, glow, 0, 0, 0, false);
    const arm = (x) => {
      const upper = part(torso, s.upperArm, material, x, 0.64, 0, false);
      return { upper, lower: part(upper, s.forearm, material, 0, -0.58, 0, false) };
    };
    const leg = (x) => {
      const upper = part(hips, s.thigh, material, x, -0.02, 0, false);
      return { upper, lower: part(upper, s.shin, material, 0, -0.56, 0, false) };
    };
    const armL = arm(0.31), armR = arm(-0.31), legL = leg(0.13), legR = leg(-0.13);

    const body = part(day, s.fawnBody, coat, 0, 0.58, 0);
    const neck = part(body, s.fawnHead, coat, 0, 0.1, 0.27);
    const hoof = (x, z) => {
      const upper = part(body, s.fawnThigh, coat, x, -0.04, z, false);
      return { upper, lower: part(upper, s.fawnShin, coat, 0, -0.28, 0, false) };
    };
    const hoofs = [hoof(0.09, 0.24), hoof(-0.09, 0.24), hoof(0.09, -0.25), hoof(-0.09, -0.25)];

    let phase = Math.random() * 6, tilt = 0, tiltTo = 0, look = 0, lookTo = 0, nextTwitch = 1, graze = 0;
    return {
      day, night, dayMaterials: [coat], nightMaterial: material, glows: [{ material: glow, color: new THREE.Color('#ff5a2e') }],
      dispose() { material.dispose(); coat.dispose(); glow.dispose(); },
      // `c` is how far into its fit it is, as the change takes hold.
      poseDay(dt, { speed, form }, c) {
        const trot = clamp(speed / 0.7, 0, 1);
        phase += dt * speed * 9;
        c *= c;
        graze += ((speed < 0.05 && form === 0 ? 1 : 0) - graze) * damp(3, dt);
        body.position.y = 0.58 + Math.abs(Math.sin(phase)) * 0.025 * trot + c * 0.15;
        body.rotation.set(jolt(0.7 * c) - c * 0.5, jolt(0.6 * c), jolt(0.8 * c));
        neck.rotation.set(graze * 1.25 + Math.sin(phase * 0.5) * 0.05 * trot - c * 1.6 + jolt(1.2 * c), jolt(1.5 * c), jolt(c));
        hoofs.forEach((h, i) => {
          const off = i === 0 || i === 3 ? 0 : Math.PI;
          h.upper.rotation.set(Math.sin(phase + off) * 0.5 * trot + jolt(1.4 * c), 0, (i % 2 ? -1 : 1) * c * 0.5);
          h.lower.rotation.set(Math.max(0, Math.cos(phase + off)) * 0.6 * trot + jolt(1.2 * c), 0, 0);
        });
      },
      // `attack` is seconds into a punch (or -1); `wild` is how much it still thrashes as it unfolds.
      poseNight(dt, { speed, attack, hurt, dying }, wild) {
        const walk = clamp(speed / 2, 0, 1);
        phase += dt * speed * 3.1;
        // Every so often the head jerks to a new angle and holds it.
        if ((nextTwitch -= dt) < 0) {
          nextTwitch = 0.6 + Math.random() * 2.8;
          tiltTo = (Math.random() - 0.5) * 1.1;
          lookTo = (Math.random() - 0.5) * 0.8;
        }
        tilt += (tiltTo - tilt) * damp(22, dt);
        look += (lookTo - look) * damp(14, dt);
        const legPose = (l, off) => {
          l.upper.rotation.x = -Math.sin(phase + off) * 0.44 * walk - 0.1;
          l.lower.rotation.x = Math.max(0, Math.cos(phase + off)) * 0.75 * walk + 0.16;
        };
        legPose(legL, 0);
        legPose(legR, Math.PI);
        hips.position.y = 1.11 + Math.abs(Math.cos(phase)) * 0.05 * walk;
        hips.rotation.set(0, Math.sin(phase) * 0.12 * walk, Math.sin(phase) * 0.07 * walk);
        const breathe = Math.sin(performance.now() / 900);
        torso.rotation.set(0.52 + Math.sin(phase * 2) * 0.05 * walk + breathe * 0.02, -Math.sin(phase) * 0.1 * walk, -Math.sin(phase) * 0.06 * walk);
        const armPose = (a, off, side) => {
          a.upper.rotation.set(-0.42 + Math.sin(phase + off + 0.7) * 0.28 * walk, 0, side * (0.1 + 0.03 * breathe));
          a.lower.rotation.set(-0.18 - Math.max(0, Math.sin(phase + off)) * 0.25 * walk, 0, 0);
        };
        armPose(armL, Math.PI, 1);
        armPose(armR, 0, -1);
        head.rotation.set(-0.5, look, tilt);

        if (attack >= 0) {
          const { wind, strike, end } = spring.night;
          const k1 = ease(attack / wind), k2 = ease((attack - wind) / (strike - wind)), k3 = ease((attack - 0.75) / (end - 0.75));
          const blend = (rest, back, out) => lerp(lerp(lerp(rest, back, k1), out, k2), rest, k3);
          armR.upper.rotation.x = blend(armR.upper.rotation.x, 0.9, -2.0);
          armR.upper.rotation.z = blend(armR.upper.rotation.z, -0.35, 0.15);
          armR.lower.rotation.x = blend(armR.lower.rotation.x, -1.7, -0.1);
          torso.rotation.y += blend(0, 0.45, -0.4);
          torso.rotation.x += blend(0, -0.12, 0.22);
          head.rotation.set(-0.45, blend(look, -0.2, 0.2), blend(tilt, 0, 0));
        }
        // Struck: it reels back.
        const reel = hurt < 1 ? Math.exp(-hurt * 7) : 0;
        torso.rotation.x -= reel * 0.5;
        head.rotation.x -= reel * 0.4;
        if (wild > 0) {
          torso.rotation.x += wild * 0.9 + jolt(0.5 * wild);
          head.rotation.set(-0.5 + jolt(2 * wild), jolt(2 * wild), jolt(2.5 * wild));
          for (const a of [armL, armR]) {
            a.upper.rotation.x += jolt(2.5 * wild);
            a.upper.rotation.z += jolt(1.5 * wild);
            a.lower.rotation.x += jolt(2 * wild);
          }
        }
        if (dying >= 0) {
          // Falls flat on its face, straightening out
          const fall = ease(dying / 0.9);
          torso.rotation.set(lerp(torso.rotation.x, -0.05, fall), 0, 0.15 * fall);
          for (const l of [legL, legR]) l.lower.rotation.x *= 1 - fall;
          armL.upper.rotation.x = armR.upper.rotation.x = lerp(armR.upper.rotation.x, -2.6, fall);
          head.rotation.set(-0.5 + fall * 0.4, 0, 0.5 * fall);
        }
      },
    };
  },
};
