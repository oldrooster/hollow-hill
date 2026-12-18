import * as THREE from 'three';
import { loadTextures } from './textures.js';
import { makeRng, makeNoise, clamp, lerp } from './noise.js';
import { createTerrain, SPAWN_Z } from './terrain.js';
import { createSky, createWater } from './sky.js';
import { createDayCycle, numberParam, DAY_SECONDS, START_HOUR } from './daycycle.js';
import { createSkyPanel } from './skypanel.js';
import { createFalling, createFootprints } from './snow.js';
import { SEASON, WINTER } from './season.js';
import { createNature, createGrass } from './nature.js';
import { createColliders } from './colliders.js';
import { createBeachHouse } from './beachhouse.js';
import { createGreatTree } from './greattree.js';
import { createMansion, isInside, FLOOR } from './mansion.js';
import { createHero } from './hero.js';
import { createChooser, chosenHero } from './chooser.js';
import { createPlayer, createCameraRig } from './player.js';
import { createInput } from './input.js';
import { createNet } from './net.js';
import { createOthers } from './others.js';
import { createArrows } from './arrows.js';
import { createHunters, createStrangers, HERD_KINDS, SEASON_KINDS } from './creature.js';
import { createHealth, HEARTS, MOST } from './health.js';
import { createPowerups, createFire, createAura, POWERS, TIMED, MOST_SHIELDS, FIRE_LIFE, maskOf, iconCanvas } from './powerups.js';
import { createTunnels } from './tunnels.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);

// Quality steps, best first. "auto" starts on one and moves down if frames run slow.
const LEVELS = [
  { name: 'high', flakes: 7000, ratio: 2, blades: 110000, range: 34, shadow: 4096 },
  { name: 'medium', flakes: 4500, ratio: 1.5, blades: 60000, range: 27, shadow: 2048 },
  { name: 'low', flakes: 2500, ratio: 1.15, blades: 28000, range: 22, shadow: 2048 },
  { name: 'lowest', flakes: 1500, ratio: 0.85, blades: 12000, range: 17, shadow: 1024 },
];

function newSeed() {
  return Math.random().toString(36).slice(2, 8);
}

const titled = (word) => word[0].toUpperCase() + word.slice(1);

// The start screen's "Join" buttons, one for each world with someone in it
function offerWorlds(worlds, join) {
  $('join').replaceChildren(...worlds.map(({ seed, season, heroes, names = [] }) => {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: `Join world ${seed}` });
    const here = heroes.length === 1 ? `${names[0] || titled(heroes[0])} is playing` : `${heroes.length} players`;
    b.append(Object.assign(document.createElement('small'), { textContent: `${here} · ${titled(season)}` }));
    b.onclick = () => join(seed, season);
    return b;
  }));
}

// The name the player gave on the start screen, kept for next time
const NAME_KEY = 'hollow-hill-name';
const tidyName = (v) => [...String(v ?? '').replace(/[\u0000-\u001f\u007f-\u009f]/g, '').replace(/\s+/g, ' ').trim()].slice(0, 16).join('');
const savedName = () => { try { return tidyName(localStorage.getItem(NAME_KEY)); } catch { return ''; } };
const shownName = (p) => p.name || titled(p.hero);

let huntedTimer;
function hunted() {
  $('hunted').textContent = 'You are being hunted';
  $('hunted').classList.add('on');
  clearTimeout(huntedTimer);
  huntedTimer = setTimeout(() => $('hunted').classList.remove('on'), 2400);
}

let noticeTimer;
function notice(message) {
  $('notice').textContent = message;
  $('notice').classList.add('on');
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => $('notice').classList.remove('on'), 3500);
}

async function start() {
  const seed = params.get('seed') || newSeed();
  if (!params.get('seed')) {
    params.set('seed', seed);
    history.replaceState(null, '', `?${params}`);
  }
  $('seed').textContent = seed;
  $('new-world').onclick = () => {
    params.set('seed', newSeed());
    location.search = params;
  };

  // --- Other players ---
  // Joining reopens the page on their world; ?join then skips the start screen.
  const joining = params.has('join');
  params.delete('join');
  if (joining) {
    history.replaceState(null, '', `?${params}`);
    $('loading').textContent = `Joining world ${seed}…`;
  }
  let others = null, begin = null, panel = null, playing = false, hunters = null, strangers = null;
  const tallied = (id, s) => { if (s.length > 10) tallies.set(id, [s[9], s[10]]); };
  let strengthen = () => {}; // set once the creatures are about
  const company = () => {
    const n = playing && others ? others.count : 0;
    $('company').textContent = n ? ` · ${n + 1} players` : '';
  };
  const names = new Map();
  // Those already in the world when this player arrived. Whoever has been there longest (with nobody
  // before them) wakes the brood mother and moves her.
  const elders = new Set();
  const host = () => elders.size === 0;
  const tallies = new Map(); // id -> [creatures killed, times fallen], as each player's game reports
  const net = createNet({
    worlds: (worlds) => offerWorlds(playing || joining ? [] : worlds, (toSeed, toSeason) => {
      if (toSeed === seed && toSeason === SEASON && begin) return begin(true);
      params.set('seed', toSeed);
      params.set('season', toSeason);
      params.set('join', '1');
      location.search = params;
    }),
    welcome(players) {
      others.clear();
      names.clear();
      elders.clear();
      tallies.clear();
      for (const p of players) { names.set(p.id, shownName(p)); elders.add(p.id); others.add(p); if (p.s) tallied(p.id, p.s); }
      company();
    },
    joined(p) {
      names.set(p.id, shownName(p));
      others.add(p);
      notice(`${shownName(p)} joined`);
      strengthen();
      greet();
      company();
    },
    left(id) {
      if (names.has(id)) notice(`${names.get(id)} left`);
      strangers?.forget(id);
      others.remove(id);
      names.delete(id);
      elders.delete(id);
      tallies.delete(id);
      company();
    },
    lost() { others.clear(); names.clear(); elders.clear(); tallies.clear(); strangers?.clear(); company(); },
    creatures: (id, rows) => names.has(id) && strangers?.set(id, rows),
    hurt: (c, n) => hunters?.hurt(c, n),
    move: (id, s) => { others.move(id, s); tallied(id, s); },
    act: (id, k, a) => others.act(id, k, a),
    time: (hour, daySeconds) => panel?.follow(hour, daySeconds),
    power: (m) => (m.took ? powerups?.remove(m.i) : powerups?.strike(m.i, m.k, m.x, m.z, m.quiet === 1)),
    door: (open) => mansion?.door.set(open),
  });
  let powerups = null, mansion = null;
  // Someone new arrives: whoever moves the creatures tells them about the powerups lying about, and
  // anyone tells them the door is shut.
  let greet = () => {};

  // The season shapes the whole world, so switching rebuilds it with the same seed.
  for (const button of document.querySelectorAll('[data-season]')) {
    const current = button.dataset.season === SEASON;
    button.setAttribute('aria-pressed', String(current));
    button.onclick = () => {
      if (current) return;
      params.set('season', button.dataset.season);
      location.search = params;
    };
  }

  const canvas = $('game');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  canvas.addEventListener('webglcontextlost', () => fail('The graphics system was reset. Reload the page to carry on.'));

  const scene = new THREE.Scene();
  const cycle = createDayCycle({
    hour: numberParam(params, 'time', START_HOUR, 0, 24),
    daySeconds: numberParam(params, 'day', DAY_SECONDS, 0, 86400),
  });
  const HAZE = WINTER ? 0.0052 : 0.0042, GLOOM = new THREE.Color('#0b0907');
  scene.fog = new THREE.FogExp2(0, HAZE);
  scene.fog.color = new THREE.Color(); // the sky's haze, or the dark down in the tunnels (set as it lights the world)
  const camera = new THREE.PerspectiveCamera(55, 1, 0.12, 1000);

  const images = await loadTextures();

  // --- World ---
  const rng = makeRng(seed);
  const noise = makeNoise(rng);
  const colliders = createColliders();
  const terrain = createTerrain(noise, rng, images, seed);
  const tunnels = createTunnels(terrain.tunnels, terrain, colliders);
  scene.add(tunnels.group);
  mansion = createMansion(rng, colliders, images);
  const beach = createBeachHouse(terrain.site, terrain, mansion.materials, colliders);
  mansion.setCabinLamps(beach.lamps);
  scene.add(...beach.objects);
  const tree = createGreatTree(terrain.tree, terrain, images, colliders, seed);
  scene.add(tree.group);
  terrain.shade(terrain.tree.x, terrain.tree.z, 40, 0.3);
  const nature = createNature(terrain, noise, rng, colliders);
  terrain.shade(0, 0, 17, 0.35);
  const ground = terrain.build(); // after scattering, so baked tree shade is included
  nature.setLayers(ground.layers);
  const grass = createGrass(ground.surfaceMap, ground.densityMap, terrain.grid, rng, LEVELS[0].blades);
  const sky = createSky(cycle.uniforms);
  const water = createWater(ground.surfaceMap, terrain.grid, scene.fog, cycle.uniforms);
  scene.add(ground.group, mansion.group, nature.group, grass.mesh, sky, water);

  const snowAmount = numberParam(params, 'snow', 1, 0, 2); // also sets falling leaves and petals
  const falling = snowAmount > 0 ? createFalling(SEASON, rng, LEVELS[0].flakes * 2, cycle.uniforms, beach, tree) : null;
  const footprints = WINTER ? createFootprints(terrain) : null;
  if (falling) scene.add(falling.mesh); // nothing falls in summer
  if (footprints) scene.add(footprints.mesh);

  // --- Light ---
  const ambient = new THREE.HemisphereLight();
  scene.add(ambient);
  const sun = new THREE.DirectionalLight(); // the sun by day, the moon by night
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -52, right: 52, top: 52, bottom: -52, near: 1, far: 330 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.06;
  scene.add(sun, sun.target);
  const toLight = new THREE.Matrix4(), fromLight = new THREE.Matrix4();
  const GLOOM_SKY = new THREE.Color('#6c7684'), GLOOM_GROUND = new THREE.Color('#2a231d');
  let gloom = 0; // 0 above ground, 1 down in the tunnels
  const origin = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const focus = new THREE.Vector3();
  const lightWorld = () => {
    const { light } = cycle;
    sun.color.copy(light.color);
    sun.intensity = light.intensity;
    ambient.color.copy(light.skyLight);
    ambient.groundColor.copy(light.groundLight);
    ambient.intensity = light.ambient;
    // Down in the tunnels the sun and sky fade to a cold gloom, and the haze closes in.
    scene.fog.color.copy(cycle.uniforms.uHorizon.value).lerp(GLOOM, gloom);
    scene.fog.density = lerp(HAZE, 0.05, gloom);
    sun.intensity *= 1 - 0.97 * gloom;
    ambient.intensity = lerp(ambient.intensity, 0.09, gloom);
    ambient.color.lerp(GLOOM_SKY, gloom);
    ambient.groundColor.lerp(GLOOM_GROUND, gloom);
    toLight.lookAt(light.direction, origin, up);
    fromLight.copy(toLight).invert();
    // Centre shadows a little ahead of the view, snapped to whole texels so edges don't shimmer.
    const texel = 104 / sun.shadow.mapSize.x;
    focus.set(player.visual.x - Math.sin(rig.yaw) * 24, player.visual.y, player.visual.z - Math.cos(rig.yaw) * 24).applyMatrix4(fromLight);
    focus.x = Math.round(focus.x / texel) * texel;
    focus.y = Math.round(focus.y / texel) * texel;
    focus.applyMatrix4(toLight);
    sun.target.position.copy(focus);
    sun.position.copy(focus).addScaledVector(light.direction, 190); // far enough back to clear the great tree
  };

  // --- Hero ---
  let hero, heroName;
  const showHero = (name, color) => {
    if (name === heroName) return hero.setColor(color);
    if (hero) {
      scene.remove(hero.root, hero.blob);
      hero.dispose();
    }
    hero = createHero(images, name, color);
    heroName = name;
    scene.add(hero.root, hero.blob);
  };
  const chosen = chosenHero(params);
  showHero(chosen.name, chosen.color);
  // ?start=beach begins outside the beach house, and ?start=tree by the great tree, instead of on the mansion's path.
  const start = { x: terrain.pathX(SPAWN_Z), z: SPAWN_Z, yaw: 0 };
  if (params.get('start') === 'beach') {
    [start.x, start.z] = terrain.site.toWorld(8.5, 9.5);
    start.yaw = Math.atan2(start.x - terrain.site.x, start.z - terrain.site.z);
  }
  if (params.get('start') === 'tree') {
    [start.x, start.z] = [tree.foot.x, tree.foot.z];
    start.yaw = Math.atan2(start.x - terrain.tree.x, start.z - terrain.tree.z);
  }
  const player = createPlayer(terrain, colliders, start);
  const rig = createCameraRig(camera, terrain, colliders, (p) => isInside(p) || beach.contains(p) || tree.contains(p) || tunnels.contains(p));
  // On the start screen she faces the viewer, up close. She turns round when the walk begins.
  player.facing = start.yaw + 0.3;
  rig.zoom = 4;
  rig.pitch = 0.1;
  let turning = false;
  const input = createInput(canvas, { stick: $('stick'), knob: $('knob'), jump: $('jump'), act: $('act') });

  const upstairs = (p) => isInside(p) && p.y > FLOOR + 2;
  const lampAt = (p) => (beach.contains(p) || tree.contains(p) || upstairs(p) ? 0.6 + 0.4 * cycle.light.lamps : 0.45 * tunnels.depth(p));
  // --- Fawns and hunters ---
  // The walk begins with HERD fawns about the island. At night they turn into creatures and hunt her,
  // and every HUNT seconds of night another creature appears at least 100 m away. Each night after
  // that they come 5 seconds sooner, down to every 5 seconds, then a second sooner, down to every 2.
  // ?hunt=0 means no creatures at all, and ?herd= sets how many fawns there are to begin with.
  const HUNT = numberParam(params, 'hunt', 20, 0, 3600), HERD = HUNT > 0 ? numberParam(params, 'herd', 10, 0, 16) : 0;
  const sooner = (s) => Math.min(s, s > 5 ? Math.max(5, s - 5) : Math.max(2, s - 1));
  // How many nights the game lasts. At the dawn after the last one, everyone's tally goes on a podium.
  let NIGHTS = numberParam(params, 'nights', 5, 1, 99), over = false;
  const FAR = 100;
  // Madness: every season's animals at once, and one of each comes at every count.
  let madness = params.get('madness') === '1';
  const kinds = HERD_KINDS, most = () => (madness ? 120 : 80);
  // Each dawn, more animals wander onto the island for each player: 10 of the season's (shared
  // between its kinds, as spring's fawns and bunnies), or with madness 5 of every kind.
  const ours = (i) => SEASON_KINDS[i % SEASON_KINDS.length];
  const DAWN = 10, DAWN_MAD = 5;
  const health = createHealth($('hearts'));
  let huntClock = 0, guard = 0, downFor = 0, every = HUNT, caught = false, sawNight = false;
  const creatures = () => [...hunters.list, ...strangers.list.values()];
  // A hit on a creature: ours to count, or passed to the player it is hunting.
  // The blow that finishes one off earns a point.
  let score = 0, kills = 0, deaths = 0;
  // A strength powerup doubles every blow; burning (`plain`) stays at 1 a second.
  const strike = (c, n, plain = false) => {
    if (!c.alive) return;
    if (!plain && timers.strength > 0) n *= 2;
    const fells = c.hp <= n;
    if (c.owner === undefined) hunters.hurtCreature(c, n);
    else {
      c.hurt = 0;
      net.hurt(c.owner, c.id, n);
      if (fells) c.finished = true; // counted once, even if the news that it fell is slow to come back
    }
    if (!fells) return;
    kills++;
    score += c.kind.points ?? 1;
    if (c.kind.boss) { slain = true; notice(`You slew the brood mother! +${c.kind.points} points`); }
    $('score').textContent = score;
    $('score').classList.remove('pop');
    void $('score').offsetWidth;
    $('score').classList.add('pop');
  };
  // A blow that lands costs a heart, and knocks her back and off her feet a little.
  // The strongest creatures, with five hit points, take two hearts a blow. A shield takes the blow
  // instead (and so `harm` answers false, as if it missed), and nothing gets through while she is invulnerable.
  const harm = (c, knock = true) => {
    if (!health.alive || guard > 0 || !playing || over || timers.invulnerable > 0) return false;
    guard = 0.8; // a moment to get away before the next one counts
    if (shields > 0) {
      shields--;
      showShields();
      $('blocked').classList.add('on');
      setTimeout(() => $('blocked').classList.remove('on'), 160);
      notice(shields ? `Your shield took the blow (${shields} left)` : 'Your shield took the blow. No shields left');
      return false;
    }
    health.set(health.hp - (c?.tier === 2 && !c.kind?.spider ? 2 : 1));
    $('hurt').classList.add('on');
    setTimeout(() => $('hurt').classList.remove('on'), 120);
    if (knock) {
      const away = Math.atan2(player.position.x - c.position.x, player.position.z - c.position.z);
      player.velocity.set(Math.sin(away) * 5, 4, Math.cos(away) * 5);
      player.grounded = false;
    }
    if (!health.alive) {
      caught = true;
      downFor = 4;
      hero.down = true;
      deaths++;
      notice('You were caught');
    }
    return true;
  };
  const punched = (c) => harm(c);
  // A web costs a heart too, and holds her to a crawl for a while.
  const SLOWED = 5;
  const webbed = (c) => {
    if (!harm(c, false) || !health.alive) return;
    player.slowed = SLOWED;
    notice('Caught in a web! Slowed for 5 seconds');
  };
  const getUp = () => {
    // Any creature waiting by the start is sent far off again, unless it is still busy with another
    // player. The brood mother and her spiders stay where they are.
    const busy = (c) => others.players().some((p) => p.alive && Math.hypot(p.position.x - c.position.x, p.position.z - c.position.z) < 40);
    for (const c of hunters.list) {
      if (c.form < 1 || c.kind.spider || c.dying >= 0 || Math.hypot(c.position.x - start.x, c.position.z - start.z) > 60 || busy(c)) continue;
      const spot = landSpot(start, FAR, FAR + 60);
      if (spot) c.position.set(spot[0], terrain.heightAt(...spot), spot[1]);
    }
    huntClock = 0;
    health.set(HEARTS);
    for (const k of Object.keys(timers)) timers[k] = 0; // powerups are lost with the fall, shields too
    shields = 0;
    showShields();
    hero.down = false;
    player.slowed = 0;
    player.position.set(start.x, terrain.heightAt(start.x, start.z), start.z);
    player.velocity.set(0, 0, 0);
    player.visual.copy(player.position);
    player.grounded = true;
    player.facing = start.yaw + Math.PI;
    rig.yaw = start.yaw;
  };
  // Somewhere on open land between `near` and `far` metres from `from`, out of the buildings.
  const landSpot = (from, near, far) => {
    const { x: px, z: pz } = from;
    const fits = (x, z) => {
      const h = terrain.heightAt(x, z), [gx, gz] = terrain.gradientAt(x, z);
      if (h < 0.5 || Math.hypot(gx, gz) > 0.9) return false;
      const p = new THREE.Vector3(x, h, z);
      if (isInside(p) || beach.contains(p) || tree.contains(p) || tunnels.near(x, z, 9)) return false;
      colliders.resolve(p, 0.4, 1.9);
      return Math.hypot(p.x - x, p.z - z) < 0.01;
    };
    for (let i = 0; i < 200; i++) {
      const a = Math.random() * Math.PI * 2, r = near + Math.random() * (i < 100 ? far - near : far - near + 120);
      const x = px + Math.sin(a) * r, z = pz + Math.cos(a) * r;
      if (fits(x, z)) return [x, z];
    }
    // A small island: the farthest open ground there is
    let best = null, most = 0;
    for (let i = 0; i < 600; i++) {
      const x = (Math.random() - 0.5) * 400, z = (Math.random() - 0.5) * 400, d = Math.hypot(x - px, z - pz);
      if (d > most && fits(x, z)) [best, most] = [[x, z], d];
    }
    return best;
  };
  const spawnSpot = () => landSpot(player.position, FAR, FAR + 40);
  // Night falls once the sun is below the horizon, and ends as it comes back up.
  // In friendly mode the night never turns them.
  let friendly = params.get('friendly') === '1';
  const watchNight = () => {
    const sun = cycle.uniforms.uSun.value.y, dark = !friendly && (hunters.night ? sun < -0.01 : sun < -0.06);
    if (dark === hunters.night) return;
    hunters.setNight(dark);
    huntClock = 0;
    if (dark) { nights++; slain = false; woke = false; boltClock = 3; }
    if (dark && playing && !over) hunted(); // once, as night falls
    if (dark) { caught = false; sawNight = playing; return; }
    // Dawn: the powerups fade with the dark.
    powerups.clear();
    if (!sawNight || !playing || HUNT <= 0 || over) return;
    sawNight = false;
    if (nights >= NIGHTS) return finish();
    dawnHerd();
    every = sooner(every);
    notice(`${caught ? 'Dawn at last' : 'You made it through the night'}. Next night they come every ${every} seconds`);
  };
  const dawnHerd = () => {
    const arrivals = madness ? kinds.flatMap((k) => Array(DAWN_MAD).fill(k)) : Array.from({ length: DAWN }, (_, i) => ours(i));
    for (const kind of arrivals) {
      if (hunters.list.filter((c) => c.dying < 0 && !c.kind.spider).length >= most()) break;
      const spot = landSpot(player.position, 15, 220); // anywhere about the island
      if (spot) hunters.spawn(spot, 0, kind);
    }
  };
  // --- The brood mother ---
  // Each night she wakes in the chamber under the hill, if the island has one: 20 hit points the first
  // night and 5 more each night after, times 1.4 for each player beyond the first (and again for each
  // one who arrives while she is awake). Whoever kills her earns 10 points.
  let nights = 0, slain = false, woke = false, boss = null;
  const BOSS_FIRST = 20, BOSS_MORE = 5, BOSS_EACH = 1.4, BOSS_MOST = 1999;
  const findBoss = () => hunters.list.find((c) => c.kind.boss && c.dying < 0) ?? [...strangers.list.values()].find((v) => v.kind.boss && v.dying < 0) ?? null;
  const watchBoss = () => {
    boss = findBoss();
    if (boss?.nights > nights) nights = boss.nights; // a friend's world may be further on
    // Gone this night, by someone's hand
    if (!slain && hunters.night && [...hunters.list, ...strangers.list.values()].some((c) => c.kind.boss && c.dying >= 0 && c.hp === 0)) {
      slain = true;
      if (playing) notice('The brood mother is slain');
    }
    if (boss && !woke) { woke = true; if (playing) notice('Something huge stirs in the chamber under the hill…'); }
    if (boss || slain || !hunters.night || !host() || !playing || friendly || HUNT <= 0 || !tunnels.centre) return;
    const hp = Math.min(BOSS_MOST, Math.round((BOSS_FIRST + BOSS_MORE * (Math.max(1, nights) - 1)) * BOSS_EACH ** others.count));
    boss = hunters.spawnBoss(hp, Math.max(1, nights));
  };
  strengthen = () => {
    const c = hunters?.list.find((k) => k.kind.boss && k.dying < 0);
    if (!c) return;
    c.hp = Math.min(BOSS_MOST, Math.round(c.hp * BOSS_EACH));
    c.most = Math.min(BOSS_MOST, Math.round(c.most * BOSS_EACH));
  };
  // Nobody walks through her.
  colliders.addShape({
    resolve(p, radius, height) {
      if (!boss || boss.dying >= 0 || p.y > boss.position.y + 3 || p.y + height < boss.position.y - 0.5) return;
      const dx = p.x - boss.position.x, dz = p.z - boss.position.z, d = Math.hypot(dx, dz) || 1e-4, r = 1.9 + radius;
      if (d < r) { p.x = boss.position.x + (dx / d) * r; p.z = boss.position.z + (dz / d) * r; }
    },
    ground: () => -Infinity,
    ceiling: () => Infinity,
    camera: (o, d, best) => best,
  });

  const hunt = (dt) => {
    if (HUNT > 0) watchNight();
    watchBoss();
    if (!playing) return;
    strikeBolts(dt);
    guard -= dt;
    if (!health.alive) {
      if ((downFor -= dt) <= 0) getUp();
      return;
    }
    if (over || HUNT <= 0 || !hunters.night || (huntClock += dt) < every) return;
    huntClock = 0;
    for (const kind of madness ? kinds : [ours(Math.floor(Math.random() * SEASON_KINDS.length))]) {
      if (hunters.list.filter((c) => c.dying < 0 && !c.kind.spider).length >= most()) break;
      const spot = spawnSpot();
      if (spot) hunters.spawn(spot, 1, kind);
    }
  };
  // The sword hits anything close in front of her, once a cut.
  const swordHits = () => {
    const cut = hero.cut;
    if (!cut || !health.alive) return;
    const { x, y, z } = player.position;
    for (const c of creatures()) {
      if (!c.alive || c.lastCut === cut) continue;
      const dx = c.position.x - x, dz = c.position.z - z, { r, lo, hi } = c.hit;
      const ahead = Math.abs(Math.atan2(Math.sin(Math.atan2(dx, dz) - player.facing), Math.cos(Math.atan2(dx, dz) - player.facing)));
      // The blade sweeps from her knees to above her head.
      const reaches = c.position.y + lo < y + 2.1 && c.position.y + hi > y + 0.3;
      if (Math.hypot(dx, dz) > 2 + r || ahead > 1.75 || !reaches) continue;
      c.lastCut = cut;
      strike(c, 1);
    }
  };
  // To the spiders, she is one of the players they might hunt.
  Object.defineProperty(player, 'alive', { get: () => playing && health.alive });
  const players = () => [player, ...others.players()];
  hunters = createHunters({ scene, terrain, colliders, prey: player, onHit: punched, players, tunnels, onWeb: webbed });
  strangers = createStrangers(scene, terrain, { prey: player, alive: () => player.alive, onHit: punched, onWeb: webbed, floorUnder: tunnels.floorUnder });

  // --- Powerups ---
  // Every BOLT_EVERY seconds of night a bolt of light strikes somewhere on the island (often near
  // a player) and leaves a powerup. Whoever moves the creatures sends the bolts, so all see the same.
  const BOLT_EVERY = 20, MOST_LYING = 30;
  powerups = createPowerups(scene, (x, z) => terrain.heightAt(x, z));
  const fire = createFire(scene), aura = createAura(scene), burnt = new THREE.Vector3(Infinity, 0, 0);
  const timers = Object.fromEntries(TIMED.map((p) => [p.key, 0])); // seconds left of each
  let shields = 0, boltClock = 3;
  const strikeBolts = (dt) => {
    if (!hunters.night || !host() || over || (boltClock -= dt) > 0) return;
    boltClock = BOLT_EVERY;
    if (powerups.count >= MOST_LYING) return;
    const up = players().filter((p) => p.alive), near = up.length && Math.random() < 0.6 ? up[Math.floor(Math.random() * up.length)].position : null;
    const spot = near ? landSpot(near, 12, 60) : landSpot({ x: 0, z: 0 }, 0, 170);
    if (!spot) return;
    const id = Math.floor(Math.random() * 2 ** 31), kind = Math.floor(Math.random() * POWERS.length);
    powerups.strike(id, kind, spot[0], spot[1]);
    net.power(id, kind, spot[0], spot[1]);
  };
  greet = () => {
    if (host()) for (const [i, k, x, z] of powerups.ids()) net.power(i, k, x, z, true);
    if (!mansion.door.open) net.door(false);
  };
  const icons = new Map();
  const iconImg = (kind) => {
    if (!icons.has(kind)) icons.set(kind, iconCanvas(kind, 64).toDataURL());
    return Object.assign(new Image(), { src: icons.get(kind), alt: '' });
  };
  const showShields = () => $('shields').replaceChildren(...Array.from({ length: shields }, () => iconImg(6)));
  let shownEffects = '';
  const showEffects = () => {
    const on = TIMED.filter((p) => timers[p.key] > 0), line = on.map((p) => p.key + Math.ceil(timers[p.key])).join();
    if (line === shownEffects) return;
    shownEffects = line;
    $('effects').replaceChildren(...on.map((p) => {
      const chip = document.createElement('div');
      chip.style.setProperty('--tint', p.color);
      chip.title = p.name;
      chip.classList.toggle('ending', timers[p.key] < 10);
      chip.append(iconImg(POWERS.indexOf(p)), `${Math.ceil(timers[p.key])}s`);
      return chip;
    }));
  };
  // Walking into one: it is used up at once.
  const take = ({ id, kind }) => {
    net.took(id);
    const p = POWERS[kind];
    if (p.key === 'heart') {
      if (health.hp >= MOST) notice('Extra heart, but your hearts are already full');
      else { health.set(health.hp + 1); notice(`Extra heart! ${health.hp} hearts`); }
    } else if (p.key === 'shield') {
      if (shields >= MOST_SHIELDS) notice(`Shield, but you already carry ${MOST_SHIELDS}`);
      else { shields++; showShields(); notice(`Shield! It ${p.says} (${shields} of ${MOST_SHIELDS})`); }
    } else {
      timers[p.key] = p.time;
      notice(`${p.name}! ${p.says[0].toUpperCase()}${p.says.slice(1)}`);
    }
    $('glow').style.setProperty('--tint', p.color);
    $('glow').classList.add('on');
    setTimeout(() => $('glow').classList.remove('on'), 140);
  };
  // Each frame: the clocks run down, and fire is left and burns.
  const powerUp = (dt) => {
    const got = powerups.update(dt, playing && health.alive && !over ? player.position : null);
    if (got) take(got);
    for (const k of Object.keys(timers)) timers[k] = Math.max(0, timers[k] - dt);
    player.boost = timers.speed > 0 ? 2 : 1;
    hero.haste = timers.swift > 0 ? 2 : 1;
    if (timers.fire > 0 && health.alive && player.position.distanceTo(burnt) > 0.8) {
      burnt.copy(player.position);
      fire.drop(player.position.x, player.groundY, player.position.z, true);
    }
    fire.update(dt, time);
    for (const p of fire.patches) {
      if (!p.harmful || p.age > FIRE_LIFE - 0.5) continue;
      for (const c of creatures()) {
        if (!c.alive || time - (c.burnt ?? -9) < 1) continue;
        const dx = c.position.x - p.x, dz = c.position.z - p.z, r = 0.8 + c.hit.r;
        if (dx * dx + dz * dz < r * r && Math.abs(c.position.y - p.y) < 1.6) { c.burnt = time; strike(c, 1, true); }
      }
    }
    aura.update(dt, player.visual, health.alive ? maskOf(timers, shields) : 0, !rig.close);
    showEffects();
  };

  // --- Things to use: the front door, and the clock in the hall ---
  const CLOCK = new THREE.Vector3(2.3, FLOOR, 4.75), NIGHTFALL = 19;
  let usable = null, shownUse = '', answer = null;
  const findUsable = () => {
    const p = player.position, d = mansion.door.at;
    if (!playing || !health.alive || over || !$('ask').hidden || Math.abs(p.y - FLOOR) > 1.2) return null;
    if (Math.hypot(p.x - CLOCK.x, p.z - CLOCK.z) < 1.4 && isInside(p)) return 'clock';
    if (Math.hypot(p.x - d.x, p.z - d.z) < 2.2) return 'door';
    return null;
  };
  const ask = (text, yes) => {
    $('ask-text').textContent = text;
    $('ask').hidden = false;
    answer = yes;
    document.exitPointerLock?.();
    input.disable();
    $('ask-yes').focus();
  };
  const closeAsk = (ok) => {
    if ($('ask').hidden) return;
    $('ask').hidden = true;
    input.enable();
    document.activeElement?.blur();
    if (ok) answer?.();
    answer = null;
  };
  $('ask-yes').onclick = () => closeAsk(true);
  $('ask-no').onclick = () => closeAsk(false);
  const use = () => {
    if (usable === 'door') {
      const open = !mansion.door.open;
      mansion.door.set(open);
      net.door(open);
    } else if (usable === 'clock') {
      if (cycle.uniforms.uSun.value.y < -0.01) return notice('It is already night. The clock ticks on.');
      ask('Wind the clock on to nightfall? The creatures will come out to hunt.', () => {
        cycle.setHour(NIGHTFALL);
        params.set('time', String(NIGHTFALL));
        history.replaceState(null, '', `?${params}`);
        panel.update();
        net.setTime(cycle.hour, cycle.daySeconds);
        notice('The clock strikes, and night comes on…');
      });
    }
  };
  addEventListener('keydown', (e) => {
    if (e.target.closest?.('input, select, textarea') || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (!$('ask').hidden) {
      if (e.code === 'Escape' || e.code === 'KeyN') closeAsk(false);
      else if (e.code === 'KeyY') closeAsk(true);
      return;
    }
    if (e.code === 'KeyE' && usable) { e.preventDefault(); use(); }
  });
  $('use').onclick = (e) => {
    if (e.detail > 0) $('use').blur();
    if (usable) use();
  };
  const showUse = () => {
    usable = findUsable();
    const label = usable === 'door' ? (mansion.door.open ? 'Close the door' : 'Open the door') : usable === 'clock' ? 'Wind the clock' : '';
    if (label === shownUse) return;
    shownUse = label;
    $('use-label').textContent = label;
    $('use').classList.toggle('on', Boolean(label));
  };

  // --- The end: a podium for the best three, scored on kills less 5 for each death ---
  let myName = '';
  const finish = () => {
    over = true;
    document.exitPointerLock?.();
    input.disable();
    closeAsk(false);
    const board = [{ name: myName || 'You', you: true, kills, deaths },
      ...[...tallies].filter(([id]) => names.has(id)).map(([id, [k, d]]) => ({ name: names.get(id), kills: k, deaths: d }))];
    for (const r of board) r.score = r.kills - 5 * r.deaths;
    board.sort((a, b) => b.score - a.score || b.kills - a.kills || a.deaths - b.deaths);
    const line = (r) => `${r.kills} ${r.kills === 1 ? 'kill' : 'kills'} · ${r.deaths} ${r.deaths === 1 ? 'death' : 'deaths'}`;
    $('podium-note').textContent = `${NIGHTS} ${NIGHTS === 1 ? 'night' : 'nights'} survived. Score: kills, less 5 for each death.`;
    $('steps').replaceChildren(...[[1, 'second', '2'], [0, 'first', '1'], [2, 'third', '3']].map(([i, place, n]) => {
      const r = board[i], step = document.createElement('div');
      step.className = `step ${place}${r ? '' : ' empty'}`;
      const who = Object.assign(document.createElement('div'), { className: `who${r?.you ? ' you' : ''}`, textContent: r ? r.name + (r.you && myName ? ' (you)' : '') : '—' });
      const score = Object.assign(document.createElement('div'), { className: 'score', textContent: r ? r.score : '' });
      const sum = Object.assign(document.createElement('div'), { className: 'sum', textContent: r ? line(r) : '' });
      const block = Object.assign(document.createElement('div'), { className: 'block', textContent: n });
      step.append(who, score, sum, block);
      return step;
    }));
    $('rest').replaceChildren(...board.slice(3).map((r, i) => {
      const li = document.createElement('li');
      if (r.you) li.className = 'you';
      li.append(`${i + 4}. ${r.name}`, Object.assign(document.createElement('span'), { textContent: `${r.score} (${line(r)})` }));
      return li;
    }));
    $('podium').hidden = false;
    $('again').focus();
  };
  $('again').onclick = () => location.reload();
  $('roam').onclick = () => {
    $('podium').hidden = true;
    input.enable();
    notice('The nights are over. Wander as you like; nothing can hurt you now.');
  };

  const arrows = createArrows({ scene, terrain, solids: [...beach.objects, mansion.group, tree.group, nature.group, tunnels.huts], creatures, struck: (c, damage) => strike(c, damage) });
  // An arrow or a pumpkin leaving a bow or slingshot; only the player's own can do harm.
  const loose = (nock, { yaw, rise }, kind = 'arrow', mine = false) => arrows.fire(nock, yaw, rise, mine, kind);
  others = createOthers({ scene, images, terrain, colliders, lampAt, loose, aura: () => createAura(scene), burn: (x, y, z) => fire.drop(x, y, z, false) });

  // The bow, sword, slingshot or stars. Shots go where the camera looks, aimed a little high to allow
  // for their drop: arrows and stars fly flat and fast, pumpkins need more lift.
  const LIFT = { archer: 0.25, ninja: 0.22 };
  // A press not yet used counts as new; one still held down after it has been used does not.
  let usedPresses = 0;
  const useHero = () => {
    const yaw = rig.yaw + Math.PI, rise = clamp((LIFT[heroName] ?? 0.4) - rig.pitch, -0.85, 0.95);
    if (hero.aiming) hero.aimAt(yaw, rise);
    if (!input.act) usedPresses = input.presses;
    const fresh = input.presses !== usedPresses;
    if (playing && health.alive && input.act && hero.act({ yaw, rise }, (nock, aim, kind) => { loose(nock, aim, kind, true); net.act(1, aim.yaw, aim.rise); }, false, fresh)) {
      input.acted();
      usedPresses = input.presses;
      net.act(0, yaw, rise);
    }
    player.aim = hero.aiming ? yaw : null;
    player.attacking = !!hero.attacking;
  };

  // Puts the hero down next to another player, on the same level and on the same side of any wall.
  const arriveBeside = ([sx, sy, sz, facing]) => {
    const level = colliders.groundUnder({ x: sx, y: sy, z: sz }, 0.34, terrain.floorAt(sx, sz, sy));
    const clear = (x, z) => {
      const p = { x, y: level, z };
      colliders.resolve(p, 0.34, 1.8);
      const ground = colliders.groundUnder(p, 0.34, terrain.floorAt(x, z, level));
      return Math.hypot(p.x - x, p.z - z) < 0.01 && Math.abs(ground - level) < 0.6 && ground > -0.3 ? ground : null;
    };
    let spot = [sx, level, sz];
    search: for (const r of [1.6, 1.1]) for (let i = 0; i < 12; i++) {
      const a = facing + Math.PI * 0.75 + (i / 12) * Math.PI * 2, ax = Math.sin(a), az = Math.cos(a);
      let ground = null;
      for (const d of [r * 0.35, r * 0.7, r]) if ((ground = clear(sx + ax * d, sz + az * d)) === null) break;
      if (ground === null) continue;
      spot = [sx + ax * r, ground, sz + az * r];
      break search;
    }
    player.position.set(...spot);
    player.velocity.set(0, 0, 0);
    player.visual.copy(player.position);
    player.grounded = true;
    const moved = Math.hypot(spot[0] - sx, spot[2] - sz) > 0.1;
    rig.yaw = moved ? Math.atan2(spot[0] - sx, spot[2] - sz) : facing + Math.PI;
    player.facing = rig.yaw + Math.PI;
    rig.yaw += 0.45; // look past her shoulder, or she hides the friend she is facing
  };

  // --- Quality ---
  const wanted = LEVELS.findIndex((l) => l.name === params.get('quality'));
  const auto = wanted < 0;
  let level = auto ? (input.touch ? 1 : 0) : wanted;
  // On the title screen, shift the picture so the hero stands clear of the text.
  const frameTitle = () => {
    if (playing) camera.clearViewOffset();
    else if (innerWidth < innerHeight) camera.setViewOffset(innerWidth, innerHeight, 0, innerHeight * 0.27, innerWidth, innerHeight);
    else camera.setViewOffset(innerWidth, innerHeight, -innerWidth * 0.27, 0, innerWidth, innerHeight);
    camera.updateProjectionMatrix();
  };
  const resize = () => {
    renderer.setPixelRatio(Math.min(devicePixelRatio, LEVELS[level].ratio));
    renderer.setSize(innerWidth, innerHeight, false);
    falling?.setHeight(canvas.height);
    tree.setHeight(canvas.height);
    camera.aspect = innerWidth / innerHeight;
    frameTitle();
  };
  const setLevel = (n) => {
    level = n;
    const q = LEVELS[n];
    grass.setCount(q.blades);
    tree.setLeaves([1, 0.85, 0.6, 0.45][n]);
    ground.setFine(n < 2); // bumps and the second blend layer are for the upper two levels
    falling?.setCount(q.flakes * snowAmount);
    grass.uniforms.uRange.value = q.range;
    if (sun.shadow.mapSize.x !== q.shadow) {
      sun.shadow.mapSize.setScalar(q.shadow);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
    resize();
  };
  setLevel(level);
  addEventListener('resize', resize);

  let frames = 0, elapsed = 0, settled = !auto, before = null, fps = 0;
  const watchSpeed = (raw) => {
    if (raw > 0.25) return; // a pause, not a slow frame
    frames++;
    elapsed += raw;
    if (elapsed < 2.5) return;
    fps = frames / elapsed;
    frames = elapsed = 0;
    if ($('stats')) $('stats').textContent = `${fps.toFixed(0)} fps · ${LEVELS[level].name} · ${renderer.info.render.calls} draws · ${(renderer.info.render.triangles / 1000).toFixed(0)}k tris`;
    if (settled) return;
    if (before && fps < before.fps * 1.08) {
      // Cutting detail didn't help, so the rate is capped elsewhere (iPad Low Power Mode holds 30).
      setLevel(before.level);
      settled = true;
    } else if (fps < 50 && level < LEVELS.length - 1) {
      before = { fps, level };
      setLevel(level + 1);
    } else before = null;
  };
  if (params.has('stats')) {
    const s = Object.assign(document.createElement('div'), { id: 'stats' });
    document.body.append(s);
  }

  panel = createSkyPanel(cycle, { button: $('clock'), panel: $('sky-panel'), slider: $('hour'), length: $('day-length') },
    (name, value) => {
      params.set(name, value);
      history.replaceState(null, '', `?${params}`);
    }, () => net.setTime(cycle.hour, cycle.daySeconds));
  panel.update();

  // Start-screen options: how long a day lasts, and friendly nights
  const dayButtons = [...document.querySelectorAll('[data-day]')];
  const markDay = () => dayButtons.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.day) === cycle.daySeconds)));
  for (const b of dayButtons) b.onclick = () => {
    panel.follow(cycle.hour, Number(b.dataset.day)); // sets the length and updates the in-game menu to match
    params.set('day', b.dataset.day);
    history.replaceState(null, '', `?${params}`);
    markDay();
  };
  markDay();
  const nightButtons = [...document.querySelectorAll('[data-nights]')];
  const markNights = () => nightButtons.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.nights) === NIGHTS)));
  for (const b of nightButtons) b.onclick = () => {
    NIGHTS = Number(b.dataset.nights);
    params.set('nights', b.dataset.nights);
    history.replaceState(null, '', `?${params}`);
    markNights();
  };
  markNights();
  $('name').value = savedName();
  // Kept as it is typed: joining a world reloads the page.
  $('name').addEventListener('input', () => { try { localStorage.setItem(NAME_KEY, tidyName($('name').value)); } catch { /* private browsing */ } });
  $('name').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('name').blur(); } });
  const markFriendly = () => {
    $('friendly').setAttribute('aria-pressed', String(friendly));
    document.body.classList.toggle('friendly', friendly);
  };
  const markMadness = () => {
    $('madness').setAttribute('aria-pressed', String(madness));
    document.body.classList.toggle('madness', madness);
  };
  // The two are opposites: choosing one turns the other off.
  const setMode = (f, m) => {
    friendly = f;
    madness = m && !f;
    for (const [name, on] of [['friendly', friendly], ['madness', madness]]) if (on) params.set(name, '1'); else params.delete(name);
    history.replaceState(null, '', `?${params}`);
    markFriendly();
    markMadness();
  };
  $('friendly').onclick = () => setMode(!friendly, false);
  $('madness').onclick = () => setMode(false, !madness);
  if (friendly && madness) setMode(true, false);
  markFriendly();
  markMadness();

  // --- The brood mother's health, and everyone's tally ---
  let shownBoss = '';
  const showBoss = () => {
    const seen = boss && boss.dying < 0 && playing && (tunnels.contains(player.position) || player.position.distanceTo(boss.position) < 40);
    const line = seen ? `${boss.hp}/${boss.most}` : '';
    if (line === shownBoss) return;
    shownBoss = line;
    $('boss').hidden = !seen;
    if (!seen) return;
    $('boss-fill').style.width = `${(100 * boss.hp) / Math.max(1, boss.most)}%`;
    $('boss-hp').textContent = line;
  };
  const showNights = () => {
    const line = playing && nights > 0 && HUNT > 0 && !friendly ? `Night ${Math.min(nights, NIGHTS)} of ${NIGHTS}` : '';
    if ($('night-count').textContent !== line) $('night-count').textContent = line;
  };
  let tallyClock = 0, shownTally = '';
  const showTally = () => {
    const rows = [['You', kills, deaths], ...[...tallies].filter(([id]) => names.has(id)).map(([id, [k, d]]) => [names.get(id), k, d])];
    const line = JSON.stringify(rows);
    if (line === shownTally) return;
    shownTally = line;
    $('tally').replaceChildren(...rows.map(([who, k, d]) => {
      const row = document.createElement('div');
      row.append(Object.assign(document.createElement('b'), { textContent: who }), ` ${k} ${k === 1 ? 'kill' : 'kills'} · ${d} ${d === 1 ? 'death' : 'deaths'}`);
      return row;
    }));
  };

  // --- Loop ---
  let time = 0, last = performance.now();
  const still = { x: 0, y: 0, run: false, jump: false };
  const tick = (dt) => {
    time += dt;
    input.poll(dt);
    rig.look(input.lookX, input.lookY);
    input.lookX = input.lookY = 0;
    rig.zoom = clamp(rig.zoom + input.zoom, 2.5, 10);
    input.zoom = 0;
    if (!playing) rig.yaw = start.yaw + Math.sin(time * 0.12) * 0.35;
    // With one thumb steering, let the view swing gently round behind the hero.
    else if (input.touch && input.sinceLook > 1.2) rig.yaw -= input.x * 0.7 * dt;

    if (turning) {
      const left = start.yaw + Math.PI - player.facing;
      player.facing += left * (1 - Math.exp(-dt * 5));
      if (left < 0.02 || Math.hypot(input.x, input.y) > 0.05) turning = false;
    }
    useHero();
    const { x, z } = player.position;
    player.update(dt, health.alive ? input : still, rig.yaw);
    // On the spiral stairs the view turns with the climb, so holding forward walks all the way up.
    if (tree.onStairs(player.position)) rig.yaw -= tree.turnBetween(x, z, player.position.x, player.position.z);
    hero.update(dt, time, player);
    swordHits();
    hunt(dt);
    // Hunters can't follow her underground: they wait above, staring.
    const hidden = tunnels.depth(player.position) > 0.5;
    hunters.update(dt, playing && health.alive && !hidden, playing && health.alive);
    powerUp(dt);
    showUse();
    showBoss();
    if ((tallyClock -= dt) <= 0) { tallyClock = 0.5; showTally(); showNights(); }
    $('webbed').classList.toggle('on', player.slowed > 0);
    strangers.update(dt);
    if (!hidden) footprints?.update(dt, player);
    rig.update(dt, player);
    hero.setLamplight(lampAt(player.position), dt);
    hero.root.visible = !rig.close;
    // A wider view indoors makes the rooms feel less cramped.
    const fov = camera.aspect < 1 || rig.inside ? 70 : 55;
    if (Math.abs(fov - camera.fov) > 0.05) {
      camera.fov += (fov - camera.fov) * Math.min(1, dt * 4);
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
    others.update(dt, time, camera);
    arrows.update(dt);
    net.update(performance.now());
    net.creatures(hunters.shared(), performance.now());

    const { lamps } = cycle.light, wisp = tree.update(time, lamps, player.visual, dt);
    const deck = player.position.distanceTo(beach.center) < 45 && { position: beach.deckLamp, intensity: lamps * 15, distance: 13 };
    mansion.update(time, lamps, deck || wisp);
    nature.update(camera);
    nature.uniforms.uTime.value = grass.uniforms.uTime.value = cycle.uniforms.uTime.value = time;
    nature.uniforms.uHeroView.value.copy(player.visual);
    nature.uniforms.uHeroView.value.y += 1.2;
    nature.uniforms.uHeroView.value.applyMatrix4(camera.matrixWorldInverse);
    grass.uniforms.uHero.value.copy(player.visual);
    const ahead = LEVELS[level].range * 0.62; // most blades go where the camera is looking
    grass.uniforms.uCenter.value.set(camera.position.x - Math.sin(rig.yaw) * ahead, 0, camera.position.z - Math.cos(rig.yaw) * ahead);
    const under = tunnels.depth(camera.position);
    gloom += (under - gloom) * Math.min(1, dt * 3);
    water.visible = under < 0.05; // the sea's plane would otherwise cut through the deeper tunnels
    if (falling) falling.mesh.visible = gloom < 0.5;
    tunnels.update(time);
    sky.position.copy(camera.position);
    water.position.set(camera.position.x, 0, camera.position.z);
    lightWorld();
    renderer.toneMappingExposure = 0.92 * (1 + powerups.flash * 0.7 * (1 - gloom)); // the lightning lights up the sky
  };
  const frame = (now) => {
    const raw = (now - last) / 1000;
    last = now;
    if (playing && !panel.holding) cycle.advance(Math.min(raw, 0.25));
    panel.update();
    tick(clamp(raw, 0, 0.05)); // the first frame's timestamp can come before `last`
    renderer.render(scene, camera);
    if (playing && !document.hidden) watchSpeed(raw);
  };

  tick(0);
  renderer.render(scene, camera);
  renderer.setAnimationLoop(frame);
  $('loading').hidden = true;
  $('play').hidden = false;
  createChooser({ heroes: $('heroes'), label: $('color-label'), swatches: $('swatches') }, params, showHero,
    () => history.replaceState(null, '', `?${params}`));
  $('chooser').hidden = false;
  const round = (n, places) => Number(n.toFixed(places));
  const state = () => [round(player.visual.x, 2), round(player.visual.y, 2), round(player.visual.z, 2), round(player.facing, 2),
    round(player.speed, 1), player.grounded ? 1 : 0, round(player.velocity.y, 1), round(player.turnRate, 1), health.hp, Math.min(kills, 1999), Math.min(deaths, 1999), maskOf(timers, shields)];
  let begun = false;
  begin = async (join) => {
    if (begun) return;
    begun = true;
    const { name, color } = chosenHero(params);
    myName = tidyName($('name').value);
    try { localStorage.setItem(NAME_KEY, myName); } catch { /* private browsing */ }
    $('act-label').textContent = { archer: 'Shoot', explorer: 'Swing', gardener: 'Fling', ninja: 'Throw' }[name];
    const reply = net.enter({ seed, season: SEASON, hero: name, name: myName || undefined, color, state, clock: () => ({ hour: cycle.hour, day: cycle.daySeconds }) });
    const friend = join && (await reply)?.find((p) => p.s);
    playing = true;
    frameTitle();
    input.enable();
    rig.yaw = start.yaw;
    rig.zoom = 5.5;
    rig.pitch = 0.2;
    if (friend) arriveBeside(friend.s);
    else turning = true;
    // The first player in a world brings the fawns; anyone joining shares them.
    if (!friend) for (let i = 0; i < HERD; i++) {
      const spot = landSpot(player.position, 20, 150);
      if (spot) hunters.spawn(spot, undefined, madness ? kinds[i % kinds.length] : ours(i));
    }
    if (join && !friend) notice('Nobody could be joined, so you have this world to yourself');
    document.body.classList.add('playing');
    document.activeElement?.blur();
    $('join').replaceChildren();
    company();
  };
  $('play').onclick = () => begin(false);
  if (joining) begin(true);

  // Handles for automated checks and tinkering in the console; only with ?debug
  if (params.has('debug')) window.game = { get hero() { return hero; }, others, arrows, hunters, strangers, health, spawnSpot, landSpot, hunted, get huntClock() { return huntClock; }, get every() { return every; }, kinds, tunnels, net, beach, get boss() { return boss; }, get nights() { return nights; }, get score() { return score; }, get tally() { return [kills, deaths]; }, powerups, aura, timers, get shields() { return shields; }, set shields(n) { shields = n; showShields(); }, fire, take, finish, get over() { return over; }, get usable() { return usable; }, use, closeAsk, set nightsWanted(n) { NIGHTS = n; }, host, tree, mansion, THREE, scene, camera, renderer, player, rig, terrain, colliders, tick, sun, cycle };
}

function fail(message) {
  document.body.classList.remove('playing');
  $('loading').hidden = false;
  $('loading').textContent = message;
  $('play').hidden = true;
}

// Let the title paint before the world is built.
requestAnimationFrame(() => setTimeout(async () => {
  try {
    await start();
  } catch (e) {
    console.error(e);
    fail('The game could not start. It needs a browser with WebGL 2 and hardware graphics turned on.');
  }
}, 30));
