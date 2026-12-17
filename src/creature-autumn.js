import { THREE, ball, limb, stick, paint, merge, part, skin, glowing, flame, jolt, damp, ease } from './creature-kit.js';
import { clamp, lerp } from './noise.js';

// Autumn: a red squirrel by day, hopping about with its tail up; by night a squirrel's skeleton the
// size of a big dog, with long claws, a mouth full of sharp teeth and a tail of bones that burns.
// It scuttles in quick bursts and freezes between them.

let shapes;
function blueprint() {
  if (shapes) return shapes;
  const FUR = '#b5562a', RUST = '#c86a30', CREAM = '#efd9b8', DARK = '#3a1d10', BONE = '#d8ccb2', OLD = '#a89a7e', GRISTLE = '#2a1a16';
  const rib = (z, r) => paint(new THREE.TorusGeometry(r, 0.018, 4, 12, Math.PI * 1.25).rotateZ(-Math.PI * 0.125).rotateY(Math.PI / 2).rotateZ(Math.PI / 2).translate(0, -0.02, z), BONE);
  // The bushy tail: puffs overlapping along a curve that rises up the back and curls over at the tip
  const tail = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10, a = t * 2.6;
    tail.push(ball(0.065 + Math.sin(t * Math.PI) * 0.045, i === 10 ? '#d9874a' : i % 2 ? RUST : '#b9602c', 0, 0.2 + Math.sin(a) * 0.24 + t * 0.08, -0.17 - Math.sin(a * 0.75) * 0.13 + t * t * 0.12, 0.95, 1, 1, 10, 7));
  }
  shapes = {
    squirrel: merge([
      ball(0.1, FUR, 0, 0.16, 0, 0.9, 0.85, 1.45, 14, 10), // body
      ball(0.075, CREAM, 0, 0.12, 0.05, 0.8, 0.8, 1.2),
      ball(0.075, FUR, 0, 0.25, 0.16, 0.9, 0.9, 1.05, 14, 10), // head
      ball(0.035, CREAM, 0, 0.23, 0.22, 0.9, 0.8, 1),
      ball(0.012, '#1a0e0a', 0, 0.24, 0.255),
      ball(0.018, '#100806', 0.045, 0.27, 0.205), ball(0.018, '#100806', -0.045, 0.27, 0.205),
      ball(0.006, '#ffffff', 0.05, 0.28, 0.218, 1, 1, 1, 6, 4), ball(0.006, '#ffffff', -0.04, 0.28, 0.218, 1, 1, 1, 6, 4),
      [-1, 1].map((s) => [stick([s * 0.04, 0.31, 0.15], [s * 0.055, 0.38, 0.14], 0.022, 0.006, FUR, 5), stick([s * 0.055, 0.37, 0.14], [s * 0.06, 0.42, 0.135], 0.008, 0.001, DARK, 4)]), // tufted ears
      tail,
      [-1, 1].map((s) => [ball(0.04, FUR, s * 0.06, 0.1, -0.08, 0.8, 1.1, 1.2), limb(0.08, 0.02, 0.015, DARK).translate(s * 0.06, 0.08, -0.04)]), // haunches
      [-1, 1].map((s) => limb(0.1, 0.018, 0.012, FUR).translate(s * 0.045, 0.11, 0.1)), // forepaws
    ]),
    // The skeleton: spine and ribs, skull with jaws, four bony legs and a tail of bones
    spine: merge([
      [-0.42, -0.3, -0.18, -0.06, 0.06, 0.18, 0.3].map((z) => ball(0.04, BONE, 0, Math.sin(z * 3) * 0.05, z, 1, 1, 0.7, 8, 6)),
      [-0.1, 0, 0.1, 0.2].map((z, i) => rib(z, 0.15 - Math.abs(i - 1.5) * 0.012)),
      ball(0.1, GRISTLE, 0, -0.04, 0.05, 0.8, 0.75, 1.3), // what is left inside
      ball(0.09, BONE, 0, 0, -0.42, 1.2, 0.7, 0.9), // pelvis
      ball(0.08, BONE, 0, 0.02, 0.3, 1.3, 0.7, 0.8), // shoulders
    ]),
    skull: merge([
      ball(0.13, BONE, 0, 0.02, 0, 0.9, 0.82, 1.15, 14, 10),
      ball(0.08, BONE, 0, -0.02, 0.15, 0.85, 0.72, 1.1), // snout
      ball(0.045, '#080504', 0.065, 0.05, 0.07), ball(0.045, '#080504', -0.065, 0.05, 0.07), // sockets
      [-1, 1].map((s) => stick([s * 0.025, -0.05, 0.23], [s * 0.022, -0.17, 0.245], 0.016, 0.004, '#efe6cf', 4)), // long incisors
      [-1, 1].flatMap((s) => [0, 1, 2, 3, 4].map((i) => stick([s * (0.06 - i * 0.006), -0.065, 0.02 + i * 0.04], [s * (0.058 - i * 0.006), -0.12, 0.03 + i * 0.04], 0.012, 0.001, '#efe6cf', 3))), // a row of sharp teeth
      [-1, 1].map((s) => stick([s * 0.07, 0.09, -0.02], [s * 0.1, 0.2, -0.05], 0.03, 0.004, OLD, 4)), // ears, bare
    ]),
    jaw: merge([
      paint(new THREE.BoxGeometry(0.1, 0.03, 0.2).translate(0, 0, 0.1), OLD),
      [-1, 1].flatMap((s) => [0, 1, 2, 3].map((i) => stick([s * (0.04 - i * 0.004), 0.01, 0.04 + i * 0.045], [s * (0.038 - i * 0.004), 0.06, 0.045 + i * 0.045], 0.011, 0.001, '#efe6cf', 3))),
    ]),
    eyes: merge([ball(0.02, '#ffffff', 0.065, 0.05, 0.085), ball(0.02, '#ffffff', -0.065, 0.05, 0.085)]),
    upper: merge([limb(0.26, 0.03, 0.022, BONE), ball(0.035, BONE, 0, -0.26, 0)]),
    fore: merge([limb(0.26, 0.022, 0.016, BONE),
      [-1.5, -0.5, 0.5, 1.5].map((i) => [stick([i * 0.012, -0.26, 0], [i * 0.022, -0.31, 0.1], 0.01, 0.006, OLD, 4), stick([i * 0.022, -0.31, 0.1], [i * 0.03, -0.36, 0.2], 0.006, 0.001, '#1a1410', 3)])]), // long claws
    hind: merge([limb(0.3, 0.02, 0.016, BONE), stick([0, -0.3, 0], [0, -0.33, 0.14], 0.016, 0.01, BONE, 4),
      [-1, 0, 1].map((i) => stick([i * 0.02, -0.33, 0.14], [i * 0.03, -0.34, 0.24], 0.008, 0.001, '#1a1410', 3))]),
    tailBones: merge([[0, 0.08, 0.17, 0.27, 0.38, 0.5, 0.62, 0.72].map((t, i) => {
      const a = t * 2.3;
      return ball(0.038 - i * 0.003, i % 2 ? OLD : BONE, 0, Math.sin(a) * 0.62, -Math.sin(a * 0.6) * 0.45 + (1 - Math.cos(a)) * 0.08, 1, 1, 1, 8, 6);
    })]),
  };
  return shapes;
}

export const autumn = {
  name: 'autumn',
  hit: { r: 0.55, lo: 0, hi: 1.25 },
  bar: 1.75,
  burstAt: 0.4,
  fall: 'z',
  day: { speed: 1.6, hops: true },
  night: { speed: 5.2, reach: 1.55, lands: 1.95, wind: 0.3, strike: 0.42, end: 0.8, rest: 0.5, scuttle: [1.0, 0.35, 1.0], zigzag: 0.7 }, // dash, then pause for between; each dash veers this far off the straight line, side to side
  gore: { bits: ['#7a0a0c', '#7a0a0c', '#b5562a', '#d8ccb2'], pool: '#5e0508', tint: [0.3, 0.08, 0.06] },

  build() {
    const s = blueprint();
    const fur = skin(0.9), bones = skin(0.6), glow = glowing('#ff8a20');
    const hot = flame('#ff5a10'), core = flame('#ffd24a');
    const day = new THREE.Group(), night = new THREE.Group();
    const squirrel = part(day, s.squirrel, fur);
    squirrel.scale.setScalar(1.6);

    const body = part(night, s.spine, bones, 0, 0.62, 0);
    body.scale.setScalar(1.25);
    const head = part(body, s.skull, bones, 0, 0.1, 0.46);
    const jaw = part(head, s.jaw, bones, 0, -0.07, 0.02, false);
    part(head, s.eyes, glow, 0, 0, 0, false);
    const leg = (x, z, geometry, back) => {
      const upper = part(body, s.upper, bones, x, -0.02, z, false);
      return { upper, lower: part(upper, geometry, bones, 0, -0.26, 0, false), back };
    };
    const legs = [leg(0.1, 0.3, s.fore, false), leg(-0.1, 0.3, s.fore, false), leg(0.11, -0.42, s.hind, true), leg(-0.11, -0.42, s.hind, true)];
    const tail = part(body, s.tailBones, bones, 0, 0.02, -0.5);
    // The tail burns: tongues of flame along it, flickering
    const tongues = [];
    // A flame: a teardrop, pointed at the top
    const flameShape = new THREE.SphereGeometry(0.1, 8, 6).scale(1, 2.4, 1).translate(0, 0.17, 0);
    flameShape.attributes.position.array.forEach((v, i, a) => { if (i % 3 === 1 && v > 0.17) { a[i - 1] *= 1 - (v - 0.17) / 0.26; a[i + 1] *= 1 - (v - 0.17) / 0.26; } });
    // Drawn as two batches, the outer flames and their yellow cores, so a whole tail costs two draws.
    const FLAMES = 16, batches = [[hot, 1], [core, 0.5]].map(([material, size]) => {
      const m = new THREE.InstancedMesh(flameShape, material, FLAMES);
      m.renderOrder = 11;
      m.frustumCulled = false;
      tail.add(m);
      return { m, size };
    });
    for (let i = 0; i < FLAMES; i++) {
      const t = 0.05 + (i / (FLAMES - 1)) * 0.7, a = t * 2.3;
      const at = new THREE.Vector3(jolt(0.08), Math.sin(a) * 0.62 + 0.02, -Math.sin(a * 0.6) * 0.45 + (1 - Math.cos(a)) * 0.08 + jolt(0.06));
      for (const { m, size } of batches) tongues.push({ m, i, at, size: size * (1.15 - t * 0.5) * (0.8 + Math.random() * 0.4), seed: Math.random() * 10, lean: jolt(0.9) });
    }
    const spin = new THREE.Euler(), turn = new THREE.Quaternion(), stretch = new THREE.Vector3(), place = new THREE.Matrix4();

    let time = Math.random() * 10, hop = 0, look = 0, lookTo = 0, nextTwitch = 0, chatter = 0;
    return {
      day, night, dayMaterials: [fur], nightMaterial: bones, glows: [{ material: glow, color: new THREE.Color('#ff8a20') }],
      dispose() { fur.dispose(); bones.dispose(); glow.dispose(); hot.dispose(); core.dispose(); flameShape.dispose(); },
      poseDay(dt, { speed }, c) {
        time += dt;
        // Bounds along in hops; sits up and looks about between them.
        hop += dt * speed * 9;
        const moving = clamp(speed / 1.6, 0, 1), sit = 1 - moving;
        squirrel.position.y = Math.abs(Math.sin(hop)) * 0.12 * moving;
        squirrel.rotation.set(-Math.cos(hop) * 0.2 * moving - sit * 0.35 + jolt(c * 0.8), Math.sin(time * 0.9) * 0.3 * sit + jolt(c), jolt(c * 0.8));
      },
      poseNight(dt, { speed, attack, hurt, dying }, wild) {
        time += dt;
        const run = clamp(speed / 4, 0, 1);
        hop += dt * speed * 5.5;
        // Frozen between dashes, the head jerks this way and that.
        if ((nextTwitch -= dt) < 0) { nextTwitch = 0.15 + Math.random() * 0.6; lookTo = (Math.random() - 0.5) * 1.1; }
        look += (lookTo - look) * damp(25, dt);
        chatter = Math.max(0, Math.sin(time * 30)) * 0.25 * (1 - run);
        body.position.y = 0.62 + Math.abs(Math.sin(hop)) * 0.05 * run;
        body.rotation.set(0.05 + Math.sin(hop * 2) * 0.05 * run, 0, Math.sin(hop) * 0.06 * run);
        head.rotation.set(-0.1, look * (1 - run), look * 0.4 * (1 - run));
        jaw.rotation.x = 0.15 + chatter;
        legs.forEach((l, i) => {
          const off = (i % 2 ? Math.PI : 0) + (l.back ? Math.PI / 2 : 0);
          l.upper.rotation.set((l.back ? 0.5 : -0.25) + Math.sin(hop + off) * 0.75 * run, 0, (i % 2 ? -1 : 1) * 0.35);
          l.lower.rotation.set((l.back ? -0.9 : 0.35) + Math.max(0, Math.cos(hop + off)) * 0.7 * run, 0, 0);
        });
        tail.rotation.set(Math.sin(time * 2.3) * 0.08 - run * 0.25, Math.sin(time * 1.7) * 0.15, 0);
        const out = dying >= 0 ? Math.max(0.001, 1 - dying / 1.5) : 1; // the fire goes out as it dies
        for (const t of tongues) {
          const f = 0.75 + 0.25 * Math.sin(time * 19 + t.seed) + jolt(0.25);
          stretch.set(t.size * (0.9 + jolt(0.2)), t.size * f * (1 + run * 0.4), t.size).multiplyScalar(out);
          turn.setFromEuler(spin.set(-0.3 - run * 0.6 + jolt(0.15), 0, t.lean + jolt(0.2)));
          t.m.setMatrixAt(t.i, place.compose(t.at, turn, stretch));
        }
        for (const { m } of batches) m.instanceMatrix.needsUpdate = true;
        if (attack >= 0) {
          // Rears, jaws wide, and lunges with its claws out.
          const { wind, strike, end } = autumn.night;
          const k1 = ease(attack / wind), k2 = ease((attack - wind) / (strike - wind)), k3 = ease((attack - 0.55) / (end - 0.55));
          const blend = (rest, back, out) => lerp(lerp(lerp(rest, back, k1), out, k2), rest, k3);
          body.rotation.x = blend(body.rotation.x, -0.55, 0.25);
          body.position.z = blend(0, -0.15, 0.4);
          body.position.y += blend(0, 0.18, 0.02);
          jaw.rotation.x = blend(jaw.rotation.x, 0.9, 0.2);
          for (const l of legs.slice(0, 2)) l.upper.rotation.x = blend(l.upper.rotation.x, -1.6, -0.6);
        }
        const reel = hurt < 1 ? Math.exp(-hurt * 7) : 0;
        body.rotation.x -= reel * 0.4;
        if (wild > 0) {
          head.rotation.set(jolt(2 * wild), jolt(2 * wild), jolt(2 * wild));
          jaw.rotation.x += Math.abs(jolt(1.5 * wild));
          for (const l of legs) { l.upper.rotation.x += jolt(2 * wild); l.lower.rotation.x += jolt(1.5 * wild); }
        }
        if (dying >= 0) {
          const fall = ease(dying / 0.8);
          for (const l of legs) l.upper.rotation.z *= 1 - fall * 0.7;
        }
      },
    };
  },
};
