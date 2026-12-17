import { THREE, ball, stick, paint, merge, part, skin, glowing, teeth, jolt, damp, ease } from './creature-kit.js';
import { clamp, lerp } from './noise.js';

// Winter: a snowman that stands quite still by day. By night it cracks, grows a jagged mouth of
// icicles and burning blue eyes, and shuffles after her, throwing snowballs.

let shapes;
function blueprint() {
  if (shapes) return shapes;
  const SNOW = '#f3f6fa', GREY = '#c4cfdb', COAL = '#1b1a1c', CARROT = '#e8792b', TWIG = '#5a3d26', ICE = '#d4ecff', MAW = '#1b0d14', SCARF = '#b8322c';
  const twig = (s, rough) => {
    const a = [s * 0.32, 1.12, 0], b = [s * 0.62, 1.36, 0.04], c = [s * 0.78, 1.52, 0.02];
    return [stick(a, b, 0.025, 0.018, TWIG, 5), stick(b, c, 0.018, 0.008, TWIG, 4), stick(b, [s * 0.72, 1.33, 0.18], 0.01, 0.003, TWIG, 3),
      stick(c, [s * 0.9, 1.6, 0.06], 0.008, 0.002, TWIG, 3), stick(c, [s * 0.8, 1.64, -0.05], 0.008, 0.002, TWIG, 3), rough ? stick(b, [s * 0.7, 1.5, -0.1], 0.01, 0.002, TWIG, 3) : []];
  };
  // Cracks in the snow: dark slivers on the surface of a ball
  const cracks = (r, cy, list) => list.map(([a, b, len, turn]) => {
    const d = new THREE.Vector3(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b));
    return paint(new THREE.BoxGeometry(0.018, len, 0.02).rotateZ(turn).lookAt(d).translate(d.x * r, cy + d.y * r, d.z * r), '#5f6c7a');
  });
  shapes = {
    snowman: merge([
      ball(0.5, SNOW, 0, 0.45, 0, 1, 0.92, 1, 18, 12), ball(0.36, SNOW, 0, 1.08, 0, 1, 0.95, 1, 16, 12), ball(0.26, SNOW, 0, 1.58, 0, 1, 1, 1, 16, 12),
      [1.22, 1.08, 0.94].map((y) => ball(0.032, COAL, 0, y, Math.sqrt(0.36 ** 2 - (y - 1.08) ** 2) - 0.005)), // buttons
      ball(0.03, COAL, 0.09, 1.64, 0.235), ball(0.03, COAL, -0.09, 1.64, 0.235), // eyes
      [-2, -1, 0, 1, 2].map((i) => ball(0.017, COAL, i * 0.045, 1.5 - (2 - Math.abs(i)) * -0.012 - 0.02, 0.24 - Math.abs(i) * 0.01)), // a smile
      stick([0, 1.58, 0.24], [0, 1.56, 0.46], 0.038, 0.004, CARROT, 7),
      paint(new THREE.TorusGeometry(0.25, 0.05, 6, 18).rotateX(Math.PI / 2).translate(0, 1.36, 0), SCARF),
      stick([0.12, 1.36, 0.2], [0.2, 1.1, 0.27], 0.045, 0.035, SCARF, 5),
      twig(1, false), twig(-1, false),
      [-0.08, 0, 0.07].map((x, i) => stick([x, 1.8, 0], [x * 2.5, 1.98 + (i % 2) * 0.05, -0.03], 0.012, 0.002, TWIG, 3)), // twigs for hair
    ]),
    // The rabid one, in parts that move: base, middle, head with a jaw, and arms
    base: merge([ball(0.52, GREY, 0, 0, 0, 1, 0.9, 1, 16, 12), ball(0.2, GREY, 0.3, 0.12, 0.25), ball(0.16, GREY, -0.35, -0.05, -0.2),
      cracks(0.5, 0, [[0.3, 0.2, 0.3, 0.5], [-0.8, -0.1, 0.25, -0.4], [2.5, 0.3, 0.3, 0.2]])]),
    middle: merge([ball(0.37, GREY, 0, 0, 0, 1, 0.95, 1, 16, 12), ball(0.12, GREY, -0.25, 0.15, 0.18),
      [0.12, -0.02, -0.16].map((y) => ball(0.034, COAL, 0, y, Math.sqrt(0.37 ** 2 - y ** 2) - 0.005)),
      cracks(0.37, 0, [[0.2, 0.1, 0.28, 0.8], [-0.4, -0.3, 0.2, -0.3], [1.8, 0.2, 0.25, 0.4]]),
      paint(new THREE.TorusGeometry(0.26, 0.05, 6, 18).rotateX(Math.PI / 2).translate(0, 0.28, 0), '#7a2420'),
      stick([0.14, 0.28, 0.2], [0.3, -0.05, 0.3], 0.05, 0.01, '#7a2420', 4), stick([-0.1, 0.28, 0.22], [-0.2, 0.05, 0.3], 0.04, 0.008, '#7a2420', 4)]),
    head: merge([
      ball(0.29, GREY, 0, 0, 0, 1, 1, 1, 16, 12),
      ball(0.21, MAW, 0, -0.08, 0.17, 1.15, 0.9, 0.58), // a mouth torn open
      teeth(15, 0.21, 0.17, 0.27, 0.13, ICE, (a) => Math.sin(a) > -0.1).map((g) => g.translate(0, -0.02, 0)), // icicles from above...
      teeth(12, 0.19, 0.15, 0.265, 0.09, ICE, (a) => Math.sin(a) < -0.2).map((g) => g.translate(0, -0.02, 0)), // ...and below
      stick([0.05, 0.07, 0.27], [0.12, 0.0, 0.85], 0.045, 0.003, CARROT, 6), // the nose, long and crooked
      cracks(0.29, 0, [[0.6, 0.6, 0.2, 0.2], [-0.5, 0.7, 0.24, -0.6], [0, 0.95, 0.2, 1.2]]),
      [-0.1, 0, 0.09, 0.15].map((x, i) => stick([x, 0.24, -0.02], [x * 3, 0.5 + (i % 2) * 0.1, -0.1], 0.014, 0.002, TWIG, 3)), // wild twig hair
    ]),
    eyes: merge([ball(0.055, '#ffffff', 0.11, 0.12, 0.25, 1, 0.8, 0.45), ball(0.045, '#ffffff', -0.12, 0.1, 0.255, 1, 0.8, 0.45)]),
    arm: merge([
      stick([0, 0, 0], [0.32, 0, 0], 0.03, 0.02, TWIG, 5), stick([0.32, 0, 0], [0.7, 0.02, 0.05], 0.02, 0.01, TWIG, 4),
      [[0.85, 0.12, 0.12], [0.88, -0.05, 0.14], [0.82, 0.0, -0.1], [0.78, 0.15, -0.02]].map((p) => stick([0.7, 0.02, 0.05], p, 0.01, 0.002, TWIG, 3)), // grasping twigs
    ]),
    snowball: merge([ball(0.1, '#f7fafd', 0, 0, 0, 1, 1, 1, 10, 7)]),
  };
  return shapes;
}

export const winter = {
  name: 'winter',
  hit: { r: 0.6, lo: 0, hi: 2.0 },
  bar: 2.45,
  burstAt: 1.1,
  fall: 'x',
  day: { speed: 0, still: true },
  // It throws from up to `range` away, and walks closer only while further off than `keep`.
  night: { speed: 1.3, reach: 1.7, lands: 2.1, wind: 0.55, strike: 0.75, end: 1.25, rest: 0.4, throws: { range: 17, keep: 7, every: 2.4, speed: 15, hand: [-0.75, 1.75, 0.1] } },
  gore: { bits: ['#f3f6fa', '#d4ecff', '#f3f6fa', '#1b1a1c'], pool: null, tint: [0.6, 0.66, 0.78], plain: true },

  build() {
    const s = blueprint();
    const snow = skin(0.95), rabid = skin(0.7), glow = glowing('#6fd3ff');
    const day = new THREE.Group(), night = new THREE.Group();
    part(day, s.snowman, snow);
    const base = part(night, s.base, rabid, 0, 0.48, 0);
    const middle = part(base, s.middle, rabid, 0, 0.62, 0);
    const head = part(middle, s.head, rabid, 0, 0.55, 0.04);
    part(head, s.eyes, glow, 0, 0, 0, false);
    const arm = (side) => {
      const g = part(middle, s.arm, rabid, side * 0.3, 0.06, 0, false);
      g.scale.x = side;
      return g;
    };
    const armL = arm(1), armR = arm(-1);
    const held = part(armR, s.snowball, snow, 0.78, 0.05, 0.05, false); // a snowball in the hand, while throwing

    let time = Math.random() * 10, shuffle = 0, tilt = 0, tiltTo = 0, nextTwitch = 0;
    return {
      day, night, dayMaterials: [snow], nightMaterial: rabid, glows: [{ material: glow, color: new THREE.Color('#6fd3ff') }],
      dispose() { snow.dispose(); rabid.dispose(); glow.dispose(); },
      poseDay() {},
      poseNight(dt, { speed, attack, hurt, dying }, wild) {
        time += dt;
        const go = clamp(speed / 1.3, 0, 1);
        shuffle += dt * (2 + speed * 4.5);
        if ((nextTwitch -= dt) < 0) { nextTwitch = 0.3 + Math.random() * 1.6; tiltTo = (Math.random() - 0.5) * 0.9; }
        tilt += (tiltTo - tilt) * damp(20, dt);
        // It rocks from side to side to move, hunched forward, head lolling and jaw working.
        base.position.y = 0.48 + Math.abs(Math.sin(shuffle)) * 0.06 * go;
        base.rotation.set(0.08 * go, Math.sin(shuffle * 0.5) * 0.1, Math.sin(shuffle) * 0.13 * go);
        middle.rotation.set(0.25, -Math.sin(shuffle * 0.5) * 0.15, -Math.sin(shuffle) * 0.1 * go);
        head.rotation.set(-0.15 + Math.sin(time * 14) * 0.03, Math.sin(time * 0.7) * 0.25, tilt + Math.sin(time * 23) * 0.04);
        armL.rotation.set(Math.sin(time * 1.3) * 0.2, 0.2, -0.5 + Math.sin(shuffle) * 0.35 + jolt(0.12));
        armR.rotation.set(Math.sin(time * 1.1) * 0.2, 0.2, -0.5 - Math.sin(shuffle) * 0.35 + jolt(0.12));
        held.visible = false;
        if (attack >= 0) {
          // A snowball scooped up, the arm hauled back over the head, and flung.
          const { wind, strike, end } = winter.night;
          const k1 = ease(attack / wind), k2 = ease((attack - wind) / (strike - wind)), k3 = ease((attack - 0.9) / (end - 0.9));
          const blend = (rest, back, out) => lerp(lerp(lerp(rest, back, k1), out, k2), rest, k3);
          armR.rotation.z = blend(armR.rotation.z, 1.3, -0.2);
          armR.rotation.y = blend(armR.rotation.y, 1.4, -0.9);
          middle.rotation.y += blend(0, 0.5, -0.45);
          head.rotation.x += blend(0, -0.2, 0.15);
          held.visible = attack < strike;
        }
        const reel = hurt < 1 ? Math.exp(-hurt * 7) : 0;
        middle.rotation.x -= reel * 0.4;
        if (wild > 0) {
          head.rotation.set(jolt(1.5 * wild), jolt(3 * wild), jolt(1.5 * wild));
          middle.rotation.y += jolt(1.5 * wild);
          armL.rotation.z += jolt(3 * wild);
          armR.rotation.z += jolt(3 * wild);
        }
        if (dying >= 0) {
          const fall = ease(dying / 0.7);
          head.position.y = 0.55 - fall * 0.1;
          head.rotation.z = lerp(head.rotation.z, 1.2, fall);
        }
      },
    };
  },
};
