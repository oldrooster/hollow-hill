import { THREE, ball, limb, stick, box, merge, part, skin, glowing, jolt, damp, ease } from './creature-kit.js';
import { clamp, lerp } from './noise.js';

// The bunny, in spring and in madness: by day a little peach rabbit hopping about; by night a huge,
// muscled thing standing on its back legs, with great buck teeth and red eyes. It lumbers slowly, but
// crouches and leaps at you from a long way off.

let shapes;
function blueprint() {
  if (shapes) return shapes;
  const PEACH = '#f3b48c', CREAM = '#fde6d2', WHITE = '#fffaf3', PINK = '#f4a3ad', NOSE = '#ef8597', EYE = '#1b1210';
  const FUR = '#a3857a', DARK = '#5a443d', BARE = '#b9877c', SCAR = '#6e2f2c', TOOTH = '#f1e8c9', CLAW = '#2a211f';
  const claws = (y, n, spread, length) => Array.from({ length: n }, (_, i) => {
    const x = (i - (n - 1) / 2) * spread;
    return stick([x, y, 0.03], [x * 1.3, y - length * 0.75, 0.03 + length * 0.65], 0.016, 0.002, CLAW, 4);
  });
  shapes = {
    // --- Day: a little peach bunny ---
    body: merge([
      ball(0.13, PEACH, 0, 0, -0.02, 0.9, 0.85, 1.2),
      ball(0.1, CREAM, 0, -0.035, 0.04, 0.82, 0.68, 1.0), // belly
      ball(0.08, PEACH, 0.075, -0.03, -0.07, 0.8, 0.95, 1.1), ball(0.08, PEACH, -0.075, -0.03, -0.07, 0.8, 0.95, 1.1), // haunches
      ball(0.05, WHITE, 0, 0.035, -0.165), // a cotton tail
      ball(0.03, CREAM, 0.05, -0.105, 0.1, 1, 0.7, 1.4), ball(0.03, CREAM, -0.05, -0.105, 0.1, 1, 0.7, 1.4), // front paws
      ball(0.035, CREAM, 0.09, -0.11, -0.06, 1, 0.6, 2.0), ball(0.035, CREAM, -0.09, -0.11, -0.06, 1, 0.6, 2.0), // back feet
    ]),
    face: merge([
      ball(0.085, PEACH, 0, 0.03, 0.02, 1, 0.92, 1.0),
      ball(0.045, CREAM, 0.042, -0.005, 0.07), ball(0.045, CREAM, -0.042, -0.005, 0.07), // cheeks
      ball(0.014, NOSE, 0, 0.022, 0.104, 1.2, 0.9, 0.8),
      ball(0.019, EYE, 0.055, 0.05, 0.06, 0.9, 1.1, 0.8), ball(0.019, EYE, -0.055, 0.05, 0.06, 0.9, 1.1, 0.8),
      ball(0.006, '#ffffff', 0.06, 0.06, 0.074, 1, 1, 1, 6, 4), ball(0.006, '#ffffff', -0.05, 0.06, 0.076, 1, 1, 1, 6, 4),
    ]),
    ear: merge([ball(0.035, PEACH, 0, 0.09, 0, 0.75, 2.6, 0.35), ball(0.026, PINK, 0, 0.09, 0.009, 0.6, 2.3, 0.2)]),

    // --- Night: a muscled brute on its back legs ---
    pelvis: merge([
      ball(0.24, FUR, 0, 0, 0, 1.1, 0.8, 0.9),
      ball(0.1, '#cbbcb2', 0, 0.06, -0.24, 1, 0.9, 0.8), // a matted tail
    ]),
    torso: merge([
      limb(0.36, 0.2, 0.22, FUR).translate(0, 0.36, 0), // waist
      ball(0.34, FUR, 0, 0.55, 0.0, 1.18, 1.0, 0.82), // barrel chest
      ball(0.17, BARE, 0.14, 0.62, 0.16, 1, 0.78, 0.55), ball(0.17, BARE, -0.14, 0.62, 0.16, 1, 0.78, 0.55), // pecs, the fur worn off
      [0, 1, 2].flatMap((r) => [-1, 1].map((s) => ball(0.058, BARE, s * 0.065, 0.4 - r * 0.1, 0.17 - r * 0.004, 1, 0.8, 0.5))), // abs
      ball(0.15, FUR, 0.33, 0.8, -0.02, 1, 0.8, 1), ball(0.15, FUR, -0.33, 0.8, -0.02, 1, 0.8, 1), // traps
      limb(0.2, 0.16, 0.17, FUR).translate(0, 1.0, 0.04), // a thick neck
      stick([0.12, 0.7, 0.22], [0.2, 0.5, 0.22], 0.012, 0.012, SCAR, 4), // old scars
      stick([-0.05, 0.36, 0.2], [-0.16, 0.48, 0.17], 0.01, 0.01, SCAR, 4),
    ]),
    head: merge([
      ball(0.21, FUR, 0, 0.12, 0, 1, 0.95, 1.1),
      ball(0.12, FUR, 0.1, 0.03, 0.1), ball(0.12, FUR, -0.1, 0.03, 0.1), // heavy cheeks
      ball(0.1, '#a88d82', 0, 0.02, 0.19, 1.15, 0.8, 0.9), // muzzle
      ball(0.035, '#3a1a1c', 0, 0.075, 0.28, 1.3, 0.9, 0.8), // nose
      ball(0.08, DARK, 0.1, 0.16, 0.13, 1, 0.9, 0.7), ball(0.08, DARK, -0.1, 0.16, 0.13, 1, 0.9, 0.7), // sunken sockets
      box(0.26, 0.04, 0.12, DARK, 0, 0.23, 0.15).rotateX(-0.15), // a heavy brow
      box(0.16, 0.06, 0.1, '#1c0d0e', 0, -0.075, 0.21), // the dark of its mouth
      box(0.075, 0.21, 0.035, TOOTH, 0.04, -0.12, 0.255), box(0.075, 0.21, 0.035, TOOTH, -0.04, -0.12, 0.255), // giant buck teeth
      box(0.006, 0.2, 0.04, '#b8ad8e', 0, -0.12, 0.256), // the gap between them
      stick([0.07, -0.1, 0.2], [0.07, -0.17, 0.23], 0.016, 0.001, TOOTH, 4), stick([-0.07, -0.1, 0.2], [-0.07, -0.17, 0.23], 0.016, 0.001, TOOTH, 4),
    ]),
    eyes: merge([ball(0.064, '#ffffff', 0.1, 0.16, 0.17, 1, 1.1, 0.7), ball(0.064, '#ffffff', -0.1, 0.16, 0.17, 1, 1.1, 0.7)]),
    earUp: merge([ball(0.08, FUR, 0, 0.3, 0, 0.7, 4.0, 0.3), ball(0.06, '#9e6f6d', 0, 0.3, 0.012, 0.55, 3.6, 0.15)]),
    earTorn: merge([ball(0.08, FUR, 0, 0.2, 0, 0.7, 2.6, 0.3), ball(0.06, '#9e6f6d', 0, 0.2, 0.012, 0.55, 2.3, 0.15), box(0.05, 0.05, 0.06, SCAR, 0.03, 0.38, 0)]),
    upperArm: merge([limb(0.46, 0.13, 0.1, FUR), ball(0.12, FUR, 0, -0.17, 0.05, 1, 1.2, 1)]), // a bulging bicep
    forearm: merge([limb(0.44, 0.11, 0.075, FUR), ball(0.095, DARK, 0, -0.47, 0.02, 1, 0.8, 1.1), claws(-0.5, 4, 0.04, 0.2)]),
    thigh: merge([ball(0.22, FUR, 0, -0.14, 0.03, 0.9, 1.3, 1.1), limb(0.5, 0.16, 0.1, FUR)]),
    shin: merge([limb(0.48, 0.1, 0.065, FUR)]),
    foot: merge([ball(0.1, FUR, 0, -0.04, 0.17, 0.9, 0.5, 2.6), claws(-0.06, 3, 0.05, 0.12).map((g) => g.translate(0, 0, 0.38))]),
  };
  return shapes;
}

export const bunny = {
  name: 'bunny',
  hit: { r: 0.5, lo: 0.1, hi: 2.45 },
  bar: 3.05,
  burstAt: 0.45,
  fall: 'x',
  day: { speed: 1.69, hops: true },
  // Every attack is a leap: a crouch (`wind`), the flight until it lands (`strike`), then the recovery.
  // It springs from up to `leaps.range` away, `leaps.arc` metres high, and hurts if it lands within `lands`.
  night: { speed: 1.625, reach: 0, lands: 1.7, wind: 0.6, strike: 1.35, end: 1.95, rest: 0.6, leaps: { range: 9, every: 2.6, arc: 2.2 } },
  gore: { bits: ['#7a0a0c', '#7a0a0c', '#8c6a5d', '#f1e8c9'], pool: '#5e0508', tint: [0.32, 0.08, 0.08] },

  build() {
    const s = blueprint();
    const material = skin(0.9), coat = skin(0.75), glow = glowing('#ff2414');
    const day = new THREE.Group(), night = new THREE.Group();

    const body = part(day, s.body, coat, 0, 0.13, 0);
    const face = part(body, s.face, coat, 0, 0.12, 0.11);
    const ears = [-1, 1].map((x) => { const e = part(face, s.ear, coat, x * 0.035, 0.09, -0.01, false); e.rotation.z = -x * 0.15; return e; });

    const hips = part(night, s.pelvis, material, 0, 0.98, 0);
    const torso = part(hips, s.torso, material, 0, 0.06, 0);
    const head = part(torso, s.head, material, 0, 1.08, 0.08);
    part(head, s.eyes, glow, 0, 0, 0, false);
    const earL = part(head, s.earUp, material, 0.1, 0.27, -0.04, false), earR = part(head, s.earTorn, material, -0.1, 0.27, -0.04, false);
    const arm = (x) => {
      const upper = part(torso, s.upperArm, material, x * 0.42, 0.8, 0, false);
      return { upper, lower: part(upper, s.forearm, material, 0, -0.44, 0, false) };
    };
    const leg = (x) => {
      const upper = part(hips, s.thigh, material, x * 0.18, -0.04, 0, false);
      const lower = part(upper, s.shin, material, 0, -0.5, 0, false);
      return { upper, lower, foot: part(lower, s.foot, material, 0, -0.48, 0, false) };
    };
    const armL = arm(1), armR = arm(-1), legL = leg(1), legR = leg(-1);

    let phase = Math.random() * 6, hop = Math.random() * 6, time = 0, twitch = 1, flick = 0, sniff = 0;
    return {
      day, night, dayMaterials: [coat], nightMaterial: material, glows: [{ material: glow, color: new THREE.Color('#ff2414') }],
      dispose() { material.dispose(); coat.dispose(); glow.dispose(); },
      poseDay(dt, { speed }, c) {
        time += dt;
        hop += dt * speed * 10;
        const moving = clamp(speed / 1.69, 0, 1), sit = 1 - moving;
        // Bounds along; sits up between hops, nose going and ears flicking.
        body.position.y = 0.13 + Math.abs(Math.sin(hop)) * 0.1 * moving + c * 0.05;
        body.rotation.set(-Math.cos(hop) * 0.25 * moving - sit * 0.25 + jolt(c * 0.8), jolt(c), jolt(c * 0.8));
        if ((twitch -= dt) < 0) { twitch = 0.6 + Math.random() * 2; flick = 1; }
        flick *= Math.exp(-dt * 8);
        sniff = Math.sin(time * 22) * sit;
        face.rotation.set(sit * 0.25 + sniff * 0.02 + jolt(c * 1.4), Math.sin(time * 0.7) * 0.35 * sit + jolt(c), jolt(c));
        ears.forEach((e, i) => { e.rotation.x = -0.2 - moving * 0.5 + (i ? flick * 0.4 : 0) + jolt(c * 1.5); });
      },
      // `attack` is seconds into a leap (or -1); `wild` is how much it still thrashes as it unfolds.
      poseNight(dt, { speed, attack, hurt, dying }, wild) {
        time += dt;
        const walk = clamp(speed / 1.625, 0, 1);
        phase += dt * speed * 2.6;
        const breathe = Math.sin(time * 1.6);
        // A heavy, rolling walk, hunched over, arms hanging
        const legPose = (l, off) => {
          l.upper.rotation.x = -0.55 - Math.sin(phase + off) * 0.38 * walk;
          l.lower.rotation.x = 1.15 + Math.max(0, Math.cos(phase + off)) * 0.45 * walk;
          l.foot.rotation.x = -0.6 - Math.max(0, -Math.sin(phase + off)) * 0.3 * walk;
        };
        legPose(legL, 0);
        legPose(legR, Math.PI);
        hips.position.y = 0.98 + Math.abs(Math.cos(phase)) * 0.05 * walk;
        hips.rotation.set(0, Math.sin(phase) * 0.1 * walk, Math.sin(phase) * 0.08 * walk);
        torso.rotation.set(0.32 + breathe * 0.025, -Math.sin(phase) * 0.12 * walk, -Math.sin(phase) * 0.05 * walk);
        torso.scale.setScalar(1 + breathe * 0.012);
        const armPose = (a, off, side) => {
          a.upper.rotation.set(-0.15 + Math.sin(phase + off) * 0.3 * walk, 0, side * (0.32 + 0.03 * breathe));
          a.lower.rotation.set(-0.35 - Math.max(0, Math.sin(phase + off)) * 0.25 * walk, 0, 0);
        };
        armPose(armL, Math.PI, 1);
        armPose(armR, 0, -1);
        head.rotation.set(-0.3 + Math.sin(time * 0.9) * 0.05, Math.sin(time * 0.5) * 0.25, 0);
        earL.rotation.set(-0.25 + Math.sin(time * 2.2) * 0.06, 0, -0.18);
        earR.rotation.set(0.5, 0, 0.65); // the torn one flops

        if (attack >= 0) {
          const { wind, strike, end } = bunny.night;
          const crouch = attack < wind ? ease(attack / (wind * 0.85)) : attack < strike ? 1 - ease((attack - wind) / 0.12) : ease((attack - strike) / 0.08) * (1 - ease((attack - strike - 0.12) / (end - strike - 0.12)));
          const flight = attack >= wind && attack < strike ? Math.sin(((attack - wind) / (strike - wind)) * Math.PI) : 0;
          const stretch = attack >= wind && attack < strike + 0.1 ? 1 - ease((attack - strike + 0.05) / 0.15) : 0;
          // Crouched low, arms swept back; then flung out long in the air, claws first.
          hips.position.y -= crouch * 0.38;
          for (const l of [legL, legR]) {
            l.upper.rotation.x += -crouch * 0.6 + stretch * 0.75;
            l.lower.rotation.x += crouch * 0.7 - stretch * 0.7;
            l.foot.rotation.x += -crouch * 0.25 + stretch * 0.7;
          }
          torso.rotation.x += crouch * 0.45 + stretch * 0.15;
          for (const a of [armL, armR]) {
            a.upper.rotation.x = lerp(lerp(a.upper.rotation.x, 0.9, crouch), -2.3, stretch);
            a.lower.rotation.x = lerp(a.lower.rotation.x, -0.15, stretch);
          }
          head.rotation.x += -crouch * 0.25 - flight * 0.2;
          earL.rotation.x += stretch * 1.1; // ears streaming back
          earR.rotation.x += stretch * 0.6;
        }
        // Struck: it reels back.
        const reel = hurt < 1 ? Math.exp(-hurt * 7) : 0;
        torso.rotation.x -= reel * 0.45;
        head.rotation.x -= reel * 0.4;
        if (wild > 0) {
          torso.rotation.x += wild * 0.7 + jolt(0.5 * wild);
          head.rotation.set(-0.3 + jolt(2 * wild), jolt(2 * wild), jolt(2.5 * wild));
          for (const a of [armL, armR]) {
            a.upper.rotation.x += jolt(2.5 * wild);
            a.upper.rotation.z += jolt(1.5 * wild);
            a.lower.rotation.x += jolt(2 * wild);
          }
        }
        if (dying >= 0) {
          // Topples forward, arms flung out
          const fall = ease(dying / 0.9);
          torso.rotation.set(lerp(torso.rotation.x, -0.1, fall), 0, 0.2 * fall);
          armL.upper.rotation.x = armR.upper.rotation.x = lerp(armR.upper.rotation.x, -2.7, fall);
          head.rotation.set(-0.3 + fall * 0.5, 0, 0.4 * fall);
        }
      },
    };
  },
};
