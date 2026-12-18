import { THREE, ball, stick, paint, merge, part, skin, glowing, jolt, damp, ease } from './creature-kit.js';
import { clamp } from './noise.js';

// Spiders, which live in the chamber under the hill and only come out at night. The brood mother is a
// huge spider that never leaves the middle of the chamber: she spits webs at anyone down in the tunnels
// and bites anyone who comes too close, and every few seconds a spiderling hatches from under her and
// makes its way up one of the passages, biting whoever it meets, and out onto the island to hunt.
// Neither has a day form: at dawn they die away.

const BODY = '#1f1a22', BAND = '#463844', MARK = '#b3121c', HAIR = '#0d0a0f', FANG = '#d9cfba', BROOD = '#2e2620', BROOD_MARK = '#a3561f';

// Where the eight legs join the body, and which way each points (from straight ahead)
const HIPS = [0.5, 1.05, 1.65, 2.3].flatMap((a, j) => [1, -1].map((k) => ({ a: k * a, k, j, x: k * Math.sin(a) * 0.62, z: 0.55 + Math.cos(a) * 0.72 })));

// One spider's shapes. Built at full size; `scale` shrinks it, and `jointed` legs bend at the knee
// (the brood mother's), where a spiderling's are each a single piece, to keep the drawing cheap.
const SHAPES = new Map();
function blueprint(name, scale, body, mark) {
  if (SHAPES.has(name)) return SHAPES.get(name);
  const s = (g) => g.scale(scale, scale, scale);
  // The front of the body (eyes, fangs) and the swollen abdomen behind it, with a red hourglass on top
  const front = merge([
    ball(0.85, body, 0, 0, 0.55, 1.1, 0.75, 1.15, 16, 10),
    ball(0.5, body, 0, 0.22, 1.35, 1, 0.8, 0.85, 12, 8), // the head
    [-1, 1].map((x) => [ // the jaws and their fangs
      ball(0.2, BAND, x * 0.22, -0.2, 1.72, 0.9, 1.4, 0.9, 8, 6),
      stick([x * 0.22, -0.42, 1.8], [x * 0.1, -0.78, 1.95], 0.07, 0.008, FANG, 5),
    ]),
    [-1, 1].map((x) => [ // pedipalps, the little arms beside the jaws
      stick([x * 0.42, -0.05, 1.55], [x * 0.62, -0.25, 2.05], 0.07, 0.05, BAND, 5),
      stick([x * 0.62, -0.25, 2.05], [x * 0.55, -0.62, 2.25], 0.05, 0.03, body, 5),
    ]),
  ]);
  const hairs = [];
  for (let i = 0; i < 70; i++) {
    const a = Math.random() * Math.PI * 2, b = (Math.random() - 0.2) * 1.3, d = new THREE.Vector3(Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b));
    const p = [d.x * 1.42, 0.45 + d.y * 1.2, -1.75 + d.z * 1.7];
    hairs.push(stick(p, [p[0] + d.x * 0.22, p[1] + d.y * 0.22 + 0.05, p[2] + d.z * 0.22], 0.035, 0.004, HAIR, 3));
  }
  const abdomen = merge([
    ball(1.45, body, 0, 0.45, -1.75, 1, 0.85, 1.2, 18, 12),
    ball(0.42, mark, 0, 1.47, -1.4, 0.9, 0.18, 0.75, 10, 6), ball(0.36, mark, 0, 1.4, -2.25, 0.8, 0.18, 0.7, 10, 6), // the hourglass
    ball(0.16, mark, 0, 1.45, -1.83, 1, 0.3, 1, 6, 4),
    [-1, 1].map((x) => ball(0.14, BAND, x * 0.25, -0.15, -3.45, 1, 1, 1.4, 8, 6)), // spinnerets
    hairs,
  ]);
  // Eight eyes in rows on the front of the head: two big ones, then smaller
  const eyes = merge([
    [[0.17, 0.42, 1.78, 0.13], [0.42, 0.5, 1.62, 0.09], [0.1, 0.62, 1.7, 0.08], [0.3, 0.68, 1.56, 0.06]]
      .flatMap(([x, y, z, r]) => [ball(r, '#fff', x, y, z, 1, 1, 1, 8, 6), ball(r, '#fff', -x, y, z, 1, 1, 1, 8, 6)]),
  ]);
  // A leg points along +z from its hip: up to the knee, then down to the floor.
  const femur = merge([stick([0, 0, 0], [0, 1.3, 1.5], 0.17, 0.12, body, 6), ball(0.15, BAND, 0, 1.3, 1.5, 1, 1, 1, 8, 6)]);
  const tibia = merge([stick([0, 0, 0], [0, -1.6, 0.95], 0.12, 0.08, BAND, 6), stick([0, -1.6, 0.95], [0, -3.0, 1.5], 0.08, 0.02, body, 5)]);
  const leg = merge([femur.clone(), tibia.clone().translate(0, 1.3, 1.5)]);
  const shapes = { front: s(front), abdomen: s(abdomen), eyes: s(eyes), femur: s(femur), tibia: s(tibia), leg: s(leg) };
  // For the small ones: the body in one piece, and the legs in the two sets of four that step together
  shapes.body = merge([shapes.front.clone(), shapes.abdomen.clone()]);
  shapes.sets = [0, 1].map((set) => merge(HIPS.filter((h) => (h.j + (h.k > 0 ? 0 : 1)) % 2 === set)
    .map((h) => shapes.leg.clone().rotateY(h.a).translate(h.x * scale, 0, h.z * scale))));
  SHAPES.set(name, shapes);
  return shapes;
}


function buildSpider({ name, scale, body, mark, height, jointed, shadows, timing: N }) {
  const s = blueprint(name, scale, body, mark);
  const material = skin(0.6), glow = glowing('#ff2a1a');
  const day = new THREE.Group(), night = new THREE.Group();
  const trunk = part(night, null, material, 0, height * scale, 0);
  if (!jointed) part(trunk, s.body, material, 0, 0, 0, shadows);
  else part(trunk, s.front, material, 0, 0, 0, shadows);
  const tail = jointed ? part(trunk, s.abdomen, material, 0, 0, 0, shadows) : new THREE.Group();
  part(trunk, s.eyes, glow, 0, 0, 0, false);
  const sets = jointed ? [] : s.sets.map((g) => part(trunk, g, material, 0, 0, 0, false));
  const legs = !jointed ? [] : HIPS.map((h) => {
    const hip = part(trunk, null, material, h.x * scale, 0, h.z * scale);
    hip.rotation.order = 'YXZ';
    const thigh = part(hip, s.femur, material, 0, 0, 0, shadows);
    return { ...h, hip, thigh, knee: part(thigh, s.tibia, material, 0, 1.3 * scale, 1.5 * scale, false) };
  });
  let phase = Math.random() * 6, time = Math.random() * 9, tap = 0, tapping = -1;
  return {
    day, night, dayMaterials: [], nightMaterial: material, glows: [{ material: glow, color: new THREE.Color('#ff2a1a') }],
    dispose() { material.dispose(); glow.dispose(); },
    poseDay() {},
    poseNight(dt, { speed, attack, dying }, wild) {
      time += dt;
      phase += dt * (2 + speed * 9 / scale ** 0.3);
      const walk = jointed ? 0 : clamp(speed / 1.5, 0, 1), breathe = Math.sin(time * 1.4);
      // Rearing up to spit or bite, then lunging down
      const rear = attack < 0 ? 0 : attack < N.wind ? ease(attack / N.wind) : attack < N.strike + 0.15 ? 1 - ease((attack - N.wind) / (N.strike + 0.15 - N.wind)) * 1.25 : -0.25 * (1 - ease((attack - N.strike - 0.15) / 0.4));
      const dead = dying < 0 ? 0 : ease(dying / 0.8);
      trunk.position.y = scale * (height + rear * 0.5 + breathe * 0.04 + Math.abs(Math.sin(phase)) * 0.12 * walk - dead * height * 0.55);
      trunk.rotation.x = -rear * 0.42 + jolt(wild * 0.3);
      tail.rotation.x = breathe * 0.03 + rear * 0.18;
      tail.scale.setScalar(1 + breathe * 0.02);
      // An idle leg now and then taps the floor.
      if ((tap -= dt) < 0) { tap = 1 + Math.random() * 3; tapping = Math.floor(Math.random() * 8); }
      sets.forEach((set, i) => { // a small one's legs: each set of four lifts and swings in turn
        const step = phase + i * Math.PI;
        set.position.y = scale * (Math.max(0, Math.sin(step)) * 0.35 * walk - dead * 0.3);
        set.rotation.y = Math.cos(step) * 0.16 * walk + jolt(wild * 0.3);
        set.scale.set(1 - dead * 0.35, 1, 1 - dead * 0.35); // and they curl in as it dies
      });
      for (const l of legs) {
        const step = phase + (((l.j + (l.k > 0 ? 0 : 1)) % 2) ? Math.PI : 0); // two sets of four, in turn
        const lift = Math.max(0, Math.sin(step)) * 0.45 * walk + (l.j === 0 ? rear * 0.9 : 0) + (l.j === tapping && walk < 0.1 ? Math.max(0, Math.sin(time * 9)) * 0.25 * Math.exp(-(1 + tap)) : 0);
        l.hip.rotation.y = l.a + Math.cos(step) * 0.28 * walk * l.k + jolt(wild * 0.4);
        l.thigh.rotation.x = -lift - dead * 0.9;
        if (l.knee) l.knee.rotation.x = dead * 1.6 + rear * (l.j === 0 ? 0.6 : -0.1);
      }
    },
  };
}

const GORE = { bits: ['#3d6216', '#5f8a1d', '#1f1a22', '#2a2228'], pool: '#2c470d', tint: [1, 1, 1] };

export const spiderling = {
  name: 'spiderling', spider: true, points: 1,
  hit: { r: 0.55, lo: 0, hi: 0.8 },
  bar: 1.05,
  burstAt: 0.4,
  fall: null,
  day: { still: true, speed: 0 },
  night: { speed: 3, reach: 1.1, lands: 1.5, wind: 0.25, strike: 0.4, end: 0.85, rest: 0.8 },
  gore: GORE,
  build() {
    return buildSpider({ name: 'spiderling', scale: 0.26, body: BROOD, mark: BROOD_MARK, height: 1.75, jointed: false, shadows: true, timing: spiderling.night });
  },
};

export const broodmother = {
  name: 'broodmother', spider: true, boss: true, points: 10,
  hit: { r: 2.3, lo: 0.3, hi: 3.6 },
  bar: 4.4,
  burstAt: 1.9,
  fall: null,
  day: { still: true, speed: 0 },
  // She stays put. Up close (`bites` metres) she bites; further off she spits a web, `webs.every` seconds apart.
  night: { speed: 0, reach: 0, lands: 4.4, wind: 0.6, strike: 0.75, end: 1.45, rest: 1.1, bites: 4, webs: { range: 32, speed: 21 } },
  gore: GORE,
  build() {
    return buildSpider({ name: 'broodmother', scale: 1, body: BODY, mark: MARK, height: 1.75, jointed: true, shadows: true, timing: broodmother.night });
  },
};

// --- Webs ---
// A ball of web spat along a straight line, trailing a strand back to where it came from. It sticks where
// it lands, and `hits(p)` says whether it has caught someone on the way.
let webTexture;
const webMap = () => {
  if (webTexture) return webTexture;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.strokeStyle = 'rgba(240,236,228,0.9)';
  g.lineWidth = 2.2;
  const spokes = 11;
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.cos(a) * 62, 64 + Math.sin(a) * 62); g.stroke();
  }
  g.lineWidth = 1.4;
  for (let r = 10; r < 62; r += 9) {
    g.beginPath();
    for (let i = 0; i <= spokes; i++) {
      const a = (i / spokes) * Math.PI * 2, k = r * (0.9 + 0.1 * Math.sin(i * 2.3 + r));
      i ? g.lineTo(64 + Math.cos(a) * k, 64 + Math.sin(a) * k) : g.moveTo(64 + Math.cos(a) * k, 64 + Math.sin(a) * k);
    }
    g.stroke();
  }
  const haze = g.createRadialGradient(64, 64, 0, 64, 64, 30);
  haze.addColorStop(0, 'rgba(255,255,255,0.55)');
  haze.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = haze;
  g.fillRect(0, 0, 128, 128);
  webTexture = new THREE.CanvasTexture(c);
  webTexture.colorSpace = THREE.SRGBColorSpace;
  return webTexture;
};

export function createWebs(scene, inside) {
  const list = [];
  const material = () => new THREE.SpriteMaterial({ map: webMap(), color: '#cfcac2', transparent: true, depthWrite: false });
  const strandMaterial = () => new THREE.LineBasicMaterial({ color: '#d8d3ca', transparent: true, opacity: 0.6 });
  const drop = (w) => {
    scene.remove(w.ball, w.strand);
    w.ball.material.dispose();
    w.strand.material.dispose();
    w.strand.geometry.dispose();
    list.splice(list.indexOf(w), 1);
  };
  return {
    list,
    fire(from, to, speed, hits = null) {
      const ball = new THREE.Sprite(material());
      ball.scale.setScalar(0.55);
      ball.position.copy(from);
      const strand = new THREE.Line(new THREE.BufferGeometry().setFromPoints([from, from]), strandMaterial());
      strand.frustumCulled = false;
      scene.add(ball, strand);
      const v = to.clone().sub(from).normalize().multiplyScalar(speed);
      list.push({ ball, strand, from: from.clone(), v, hits, age: 0, stuck: -1, spin: Math.random() * 6 });
    },
    update(dt) {
      for (const w of [...list]) {
        w.age += dt;
        if (w.stuck < 0) {
          w.ball.position.addScaledVector(w.v, dt);
          w.ball.material.rotation = w.spin += dt * 7;
          const p = w.ball.position;
          const caught = w.hits?.(p);
          if (caught || !inside(p) || w.age > 2.5) {
            w.stuck = 0;
            w.ball.scale.setScalar(caught ? 1.5 : 1.25); // splays out where it lands
          }
          w.strand.geometry.attributes.position.setXYZ(1, p.x, p.y, p.z);
          w.strand.geometry.attributes.position.needsUpdate = true;
        } else {
          w.stuck += dt;
          w.strand.material.opacity = 0.6 * Math.max(0, 1 - w.stuck / 0.6);
          w.ball.material.opacity = Math.max(0, 1 - Math.max(0, w.stuck - 3) / 1.5);
          if (w.stuck > 4.5) drop(w);
        }
      }
    },
    clear: () => [...list].forEach(drop),
  };
}
