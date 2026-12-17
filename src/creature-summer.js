import { THREE, ball, stick, paint, merge, part, skin, glowing, teeth, jolt, ease } from './creature-kit.js';
import { clamp, lerp } from './noise.js';

// Summer: a round, fuzzy bumblebee drifting about by day; by night a killer bee a metre and a half
// long, all spikes, with a mouth of shark's teeth and a stinger like a needle. Both fly. The model's
// origin is the middle of the body, facing +z.

let shapes;
function blueprint() {
  if (shapes) return shapes;
  const GOLD = '#f2bf2c', FUZZ = '#2b2118', DARK = '#17120d', SICK = '#b8941c', BONE = '#e8e0cc', RED = '#3a0508';
  const band = (r, tube, z, color) => paint(new THREE.TorusGeometry(r, tube, 6, 16).translate(0, 0, z), color);
  const wing = (len, wide) => paint(new THREE.SphereGeometry(1, 10, 6).scale(len, 0.012, wide).translate(len * 0.95, 0, 0), '#ffffff');
  // Spikes standing out of a ball of radius r at the given points of the compass
  const spikes = (r, cx, cy, cz, sz, list, length, color) => list.map(([a, b]) => {
    const d = [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b) * sz];
    const at = [cx + d[0] * r, cy + d[1] * r, cz + d[2] * r];
    return stick(at, [at[0] + d[0] * length, at[1] + d[1] * length, at[2] + d[2] * length], length * 0.16, 0.002, color, 4);
  });
  shapes = {
    beeBody: merge([
      ball(0.13, GOLD, 0, 0, -0.1, 1, 0.95, 1.3, 14, 10), // abdomen
      band(0.118, 0.03, -0.07, FUZZ), band(0.1, 0.028, -0.17, FUZZ),
      ball(0.05, FUZZ, 0, 0, -0.25), stick([0, 0, -0.27], [0, -0.01, -0.33], 0.012, 0.001, DARK, 4), // tip and a tiny sting
      ball(0.1, FUZZ, 0, 0.01, 0.07, 1, 0.95, 1), band(0.085, 0.03, 0.03, GOLD), // thorax and collar
      ball(0.07, FUZZ, 0, 0, 0.18, 1, 0.95, 0.85), // head
      ball(0.03, '#0a0808', 0.045, 0.02, 0.22, 0.8, 1.2, 0.8), ball(0.03, '#0a0808', -0.045, 0.02, 0.22, 0.8, 1.2, 0.8),
      ball(0.008, '#ffffff', 0.05, 0.035, 0.245, 1, 1, 1, 6, 4), ball(0.008, '#ffffff', -0.04, 0.035, 0.245, 1, 1, 1, 6, 4),
      [-1, 1].map((s) => stick([s * 0.025, 0.05, 0.22], [s * 0.07, 0.13, 0.29], 0.006, 0.004, DARK, 4)),
      [-1, 1].map((s) => ball(0.012, DARK, s * 0.07, 0.13, 0.29)),
      [-1, 1].flatMap((s) => [0.1, 0.05, 0].map((z) => stick([s * 0.06, -0.06, z], [s * 0.1, -0.15, z - 0.02], 0.008, 0.005, DARK, 4))),
    ]),
    beeWing: merge([wing(0.12, 0.06)]),
    // The killer bee, in three parts: thorax and head, the curling abdomen, and the wings
    killerFront: merge([
      ball(0.2, DARK, 0, 0, 0, 1, 0.95, 1.05, 14, 10), band(0.17, 0.035, -0.08, SICK),
      spikes(0.2, 0, 0, 0, 1, [[0, 1.2], [0.6, 0.9], [-0.6, 0.9], [1.4, 0.5], [-1.4, 0.5], [2.4, 0.7], [-2.4, 0.7], [3.14, 1.0]], 0.13, BONE),
      ball(0.15, DARK, 0, 0.02, 0.27, 1.05, 0.95, 0.85), // head
      ball(0.06, '#ff3020', 0.1, 0.07, 0.31, 0.8, 1.3, 0.8), ball(0.06, '#ff3020', -0.1, 0.07, 0.31, 0.8, 1.3, 0.8), // eyes (lit by `glow`)
      ball(0.085, RED, 0, -0.04, 0.37, 1.1, 0.8, 0.5), // the maw
      teeth(12, 0.085, 0.065, 0.4, 0.05, BONE), teeth(9, 0.06, 0.045, 0.385, 0.035, BONE),
      [-1, 1].map((s) => stick([s * 0.09, -0.08, 0.36], [s * 0.03, -0.14, 0.47], 0.02, 0.004, DARK, 4)), // mandibles
      [-1, 1].map((s) => stick([s * 0.06, 0.13, 0.36], [s * 0.16, 0.32, 0.5], 0.01, 0.003, DARK, 4)), // antennae
      [-1, 1].flatMap((s) => [0.12, 0.02, -0.08].map((z, i) => [
        stick([s * 0.13, -0.12, z], [s * 0.25, -0.3, z + 0.04], 0.02, 0.014, DARK, 4),
        stick([s * 0.25, -0.3, z + 0.04], [s * 0.22, -0.5 + i * 0.03, z + 0.12], 0.014, 0.006, DARK, 4),
        stick([s * 0.22, -0.5 + i * 0.03, z + 0.12], [s * 0.18, -0.48 + i * 0.03, z + 0.2], 0.008, 0.001, BONE, 3), // hooks
      ])),
    ]),
    killerTail: merge([
      ball(0.26, DARK, 0, 0, -0.33, 1, 0.9, 1.4, 14, 10),
      band(0.24, 0.045, -0.2, SICK), band(0.235, 0.045, -0.4, SICK), band(0.16, 0.04, -0.58, SICK),
      spikes(0.26, 0, 0, -0.33, 1.4, [[0, 1.3], [0.7, 1], [-0.7, 1], [1.5, 0.4], [-1.5, 0.4], [2.2, 0.8], [-2.2, 0.8], [2.6, 0.2], [-2.6, 0.2], [1.2, -0.3], [-1.2, -0.3]], 0.17, BONE),
      stick([0, -0.02, -0.66], [0, -0.1, -1.4], 0.045, 0.002, '#2b2b2b', 6), // the stinger
      stick([0, -0.07, -1.15], [0, -0.1, -1.4], 0.012, 0.001, '#d8e0e6', 4),
    ]),
    killerWing: merge([wing(0.5, 0.17), ball(0.02, DARK, 0.02, 0, 0)]),
  };
  return shapes;
}

export const summer = {
  name: 'summer',
  hit: { r: 0.6, lo: -0.45, hi: 0.45 },
  bar: 0.95,
  burstAt: 0,
  fall: 'z',
  fly: { day: 1.3, night: 1.35 }, // height over the ground by day, and over her head-height by night
  day: { speed: 1.1 },
  night: { speed: 2.6, reach: 1.8, lands: 2.2, wind: 0.4, strike: 0.55, end: 1.0, rest: 0.6 },
  gore: { bits: ['#17120d', '#b8941c', '#7d8a12', '#17120d'], pool: '#6c7a10', tint: [0.4, 0.2, 0.1] },

  build() {
    const s = blueprint();
    const fuzz = skin(0.95), armour = skin(0.35), glow = glowing('#ff3020');
    const wings = new THREE.MeshStandardMaterial({ vertexColors: true, color: '#e4f2ff', transparent: true, opacity: 0.42, roughness: 0.2, depthWrite: false, side: THREE.DoubleSide });
    const dusk = wings.clone();
    dusk.color.set('#8e8462');
    const day = new THREE.Group(), night = new THREE.Group();
    const bee = part(day, s.beeBody, fuzz);
    bee.scale.setScalar(1.5);
    const smallWings = [1, -1].map((side) => {
      const w = part(bee, s.beeWing, wings, side * 0.03, 0.09, 0.06, false);
      w.scale.x = side;
      return w;
    });
    const front = part(night, s.killerFront, armour);
    // The eyes glow: drawn again, a touch larger, in the glowing material
    const eyes = new THREE.Mesh(merge([ball(0.062, '#ffffff', 0.1, 0.07, 0.31, 0.8, 1.3, 0.8), ball(0.062, '#ffffff', -0.1, 0.07, 0.31, 0.8, 1.3, 0.8)]), glow);
    front.add(eyes);
    const tail = part(night, s.killerTail, armour, 0, 0.02, -0.1);
    const bigWings = [[1, 0.17, 0.05], [-1, 0.17, 0.05], [1, 0.15, -0.1], [-1, 0.15, -0.1]].map(([side, y, z], i) => {
      const w = part(night, s.killerWing, dusk, side * 0.06, y, z, false);
      w.scale.set(side, 1, 1);
      w.rotation.y = side * (i > 1 ? -0.45 : -0.1);
      return w;
    });

    let time = Math.random() * 10;
    const flap = (list, rate, size, still = 0) => list.forEach((w, i) => (w.rotation.z = (Math.sin(time * rate + i) * size + 0.3) * (1 - still)));
    return {
      day, night, dayMaterials: [fuzz], nightMaterial: armour, glows: [{ material: glow, color: new THREE.Color('#ff3020') }],
      dispose() { fuzz.dispose(); armour.dispose(); glow.dispose(); wings.dispose(); dusk.dispose(); eyes.geometry.dispose(); },
      poseDay(dt, { speed }, c) {
        time += dt;
        flap(smallWings, 70, 0.75);
        bee.rotation.set(-0.1 + Math.sin(time * 2) * 0.08 + speed * 0.12 + jolt(c), jolt(c), Math.sin(time * 1.3) * 0.1 + jolt(c));
        bee.position.y = Math.sin(time * 3.1) * 0.03;
      },
      poseNight(dt, { speed, attack, hurt, dying }, wild) {
        time += dt;
        const down = dying >= 0 ? ease(dying / 0.6) : 0; // the wings stop as it falls
        flap(bigWings, 55, 0.8, down);
        night.position.set(0, Math.sin(time * 2.6) * 0.06, 0);
        night.rotation.set(speed * 0.1, 0, Math.sin(time * 1.7) * 0.08);
        tail.rotation.set(-0.15 + Math.sin(time * 3) * 0.06, Math.sin(time * 2.2) * 0.12, 0);
        if (attack >= 0) {
          // Rears back, then drives the stinger forward under its body.
          const { wind, strike, end } = summer.night;
          const k1 = ease(attack / wind), k2 = ease((attack - wind) / (strike - wind)), k3 = ease((attack - 0.7) / (end - 0.7));
          const blend = (rest, back, out) => lerp(lerp(lerp(rest, back, k1), out, k2), rest, k3);
          tail.rotation.x = blend(tail.rotation.x, 0.5, -1.75);
          night.rotation.x = blend(night.rotation.x, -0.5, 0.35);
          night.position.z = blend(0, -0.3, 0.55);
        }
        const reel = hurt < 1 ? Math.exp(-hurt * 7) : 0;
        night.rotation.x -= reel * 0.6;
        if (wild > 0) {
          tail.rotation.x += jolt(2 * wild);
          night.rotation.y += jolt(wild);
          for (const w of bigWings) w.rotation.z += jolt(2 * wild);
        }
        if (dying >= 0) tail.rotation.x = lerp(tail.rotation.x, 0.6, down);
      },
    };
  },
};
