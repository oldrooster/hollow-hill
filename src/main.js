import * as THREE from 'three';
import { loadTextures } from './textures.js';
import { makeRng, makeNoise, clamp } from './noise.js';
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
import { createHunters, createStrangers, KINDS, KIND } from './creature.js';
import { createHealth, HEARTS } from './health.js';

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
  $('join').replaceChildren(...worlds.map(({ seed, season, heroes }) => {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: `Join world ${seed}` });
    const here = heroes.length === 1 ? `${titled(heroes[0])} is playing` : `${heroes.length} players`;
    b.append(Object.assign(document.createElement('small'), { textContent: `${here} · ${titled(season)}` }));
    b.onclick = () => join(seed, season);
    return b;
  }));
}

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
  const company = () => {
    const n = playing && others ? others.count : 0;
    $('company').textContent = n ? ` · ${n + 1} players` : '';
  };
  const names = new Map();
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
      for (const p of players) { names.set(p.id, p.hero); others.add(p); }
      company();
    },
    joined(p) {
      names.set(p.id, p.hero);
      others.add(p);
      notice(`${titled(p.hero)} joined`);
      company();
    },
    left(id) {
      if (names.has(id)) notice(`${titled(names.get(id))} left`);
      strangers?.forget(id);
      others.remove(id);
      names.delete(id);
      company();
    },
    lost() { others.clear(); names.clear(); strangers?.clear(); company(); },
    creatures: (id, rows) => names.has(id) && strangers?.set(id, rows),
    hurt: (c, n) => hunters?.hurt(c, n),
    move: (id, s) => others.move(id, s),
    act: (id, k, a) => others.act(id, k, a),
    time: (hour, daySeconds) => panel?.follow(hour, daySeconds),
  });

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
  scene.fog = new THREE.FogExp2(0, WINTER ? 0.0052 : 0.0042);
  scene.fog.color = cycle.uniforms.uHorizon.value; // shared, so haze always matches the sky
  const camera = new THREE.PerspectiveCamera(55, 1, 0.12, 1000);

  const images = await loadTextures();

  // --- World ---
  const rng = makeRng(seed);
  const noise = makeNoise(rng);
  const colliders = createColliders();
  const terrain = createTerrain(noise, rng, images);
  const mansion = createMansion(rng, colliders, images);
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
  const origin = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const focus = new THREE.Vector3();
  const lightWorld = () => {
    const { light } = cycle;
    sun.color.copy(light.color);
    sun.intensity = light.intensity;
    ambient.color.copy(light.skyLight);
    ambient.groundColor.copy(light.groundLight);
    ambient.intensity = light.ambient;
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
  const rig = createCameraRig(camera, terrain, colliders, (p) => isInside(p) || beach.contains(p) || tree.contains(p));
  // On the start screen she faces the viewer, up close. She turns round when the walk begins.
  player.facing = start.yaw + 0.3;
  rig.zoom = 4;
  rig.pitch = 0.1;
  let turning = false;
  const input = createInput(canvas, { stick: $('stick'), knob: $('knob'), jump: $('jump'), act: $('act') });

  const upstairs = (p) => isInside(p) && p.y > FLOOR + 2;
  const lampAt = (p) => (beach.contains(p) || tree.contains(p) || upstairs(p) ? 0.6 + 0.4 * cycle.light.lamps : 0);
  // --- Fawns and hunters ---
  // The walk begins with HERD fawns about the island. At night they turn into creatures and hunt her,
  // and every HUNT seconds of night another creature appears at least 100 m away. ?hunt=0 means no
  // creatures at all, and ?herd= sets how many fawns there are to begin with.
  const HUNT = numberParam(params, 'hunt', 30, 0, 3600), QUICKEST = Math.min(HUNT, 5), HERD = HUNT > 0 ? numberParam(params, 'herd', 10, 0, 16) : 0;
  const FAR = 100;
  // Madness: every season's animals at once, and one of each comes at every count.
  let madness = params.get('madness') === '1';
  const kinds = Object.values(KINDS), most = () => (madness ? 24 : 16);
  const health = createHealth($('hearts'));
  let huntClock = 0, guard = 0, downFor = 0, every = HUNT, caught = false, sawNight = false;
  const creatures = () => [...hunters.list, ...strangers.list.values()];
  // A hit on a creature: ours to count, or passed to the player it is hunting.
  // The blow that finishes one off earns a point.
  let score = 0;
  const strike = (c, n) => {
    if (!c.alive) return;
    const kills = c.hp <= n;
    if (c.owner === undefined) hunters.hurtCreature(c, n);
    else {
      c.hurt = 0;
      net.hurt(c.owner, c.id, n);
      if (kills) c.finished = true; // counted once, even if the news that it fell is slow to come back
    }
    if (!kills) return;
    $('score').textContent = ++score;
    $('score').classList.remove('pop');
    void $('score').offsetWidth;
    $('score').classList.add('pop');
  };
  const punched = (c) => {
    if (!health.alive || guard > 0 || !playing) return;
    guard = 0.8; // a moment to get away before the next one counts
    health.set(health.hp - 1);
    $('hurt').classList.add('on');
    setTimeout(() => $('hurt').classList.remove('on'), 120);
    // Knocked back and off her feet a little
    const away = Math.atan2(player.position.x - c.position.x, player.position.z - c.position.z);
    player.velocity.set(Math.sin(away) * 5, 4, Math.cos(away) * 5);
    player.grounded = false;
    if (!health.alive) {
      caught = true;
      downFor = 4;
      hero.down = true;
      notice('You were caught');
    }
  };
  const getUp = () => {
    // Any creature waiting by the start is sent far off again.
    for (const c of hunters.list) {
      if (c.form < 1 || Math.hypot(c.position.x - start.x, c.position.z - start.z) > 60) continue;
      const spot = landSpot(start, FAR, FAR + 60);
      if (spot) c.position.set(spot[0], terrain.heightAt(...spot), spot[1]);
    }
    huntClock = 0;
    health.set(HEARTS);
    hero.down = false;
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
      if (isInside(p) || beach.contains(p) || tree.contains(p)) return false;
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
    if (dark && playing && hunters.list.length) hunted();
    // Getting through a night without being caught makes the next one come on faster.
    if (dark) { caught = false; sawNight = playing; }
    else if (sawNight && playing && !caught && HUNT > 0) {
      every = Math.max(QUICKEST, every - 5);
      notice(`You made it through the night. Next night they come every ${every} seconds`);
    }
  };
  const hunt = (dt) => {
    if (HUNT > 0) watchNight();
    if (!playing) return;
    guard -= dt;
    if (!health.alive) {
      if ((downFor -= dt) <= 0) getUp();
      return;
    }
    if (HUNT <= 0 || !hunters.night || (huntClock += dt) < every) return;
    huntClock = 0;
    let came = 0;
    for (const kind of madness ? kinds : [KIND]) {
      if (hunters.list.filter((c) => c.dying < 0).length >= most()) break;
      const spot = spawnSpot();
      if (spot) { hunters.spawn(spot, 1, kind); came++; }
    }
    if (came) hunted();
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
  hunters = createHunters({ scene, terrain, colliders, prey: player, onHit: punched });
  strangers = createStrangers(scene, terrain);

  const arrows = createArrows({ scene, terrain, solids: [...beach.objects, mansion.group, tree.group, nature.group], creatures, struck: (c, damage) => strike(c, damage) });
  // An arrow or a pumpkin leaving a bow or slingshot; only the player's own can do harm.
  const loose = (nock, { yaw, rise }, kind = 'arrow', mine = false) => arrows.fire(nock, yaw, rise, mine, kind);
  others = createOthers({ scene, images, terrain, colliders, lampAt, loose });

  // The bow or the sword. Arrows go where the camera looks, aimed a little high to allow for their drop.
  const useHero = () => {
    const yaw = rig.yaw + Math.PI, rise = clamp(0.4 - rig.pitch, -0.85, 0.95);
    if (hero.aiming) hero.aimAt(yaw, rise);
    if (playing && health.alive && input.act && hero.act({ yaw, rise }, (nock, aim, kind) => { loose(nock, aim, kind, true); net.act(1, aim.yaw, aim.rise); })) {
      input.acted();
      net.act(0, yaw, rise);
    }
    player.aim = hero.aiming ? yaw : null;
  };

  // Puts the hero down next to another player, on the same level and on the same side of any wall.
  const arriveBeside = ([sx, sy, sz, facing]) => {
    const level = colliders.groundUnder({ x: sx, y: sy, z: sz }, 0.34, terrain.heightAt(sx, sz));
    const clear = (x, z) => {
      const p = { x, y: level, z };
      colliders.resolve(p, 0.34, 1.8);
      const ground = colliders.groundUnder(p, 0.34, terrain.heightAt(x, z));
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
    hunters.update(dt, playing && health.alive);
    strangers.update(dt);
    footprints?.update(dt, player);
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
    sky.position.copy(camera.position);
    water.position.set(camera.position.x, 0, camera.position.z);
    lightWorld();
  };
  const frame = (now) => {
    const raw = (now - last) / 1000;
    last = now;
    if (playing && !panel.holding) cycle.advance(Math.min(raw, 0.25));
    panel.update();
    tick(Math.min(raw, 0.05));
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
    round(player.speed, 1), player.grounded ? 1 : 0, round(player.velocity.y, 1), round(player.turnRate, 1), health.hp];
  let begun = false;
  begin = async (join) => {
    if (begun) return;
    begun = true;
    const { name, color } = chosenHero(params);
    $('act-label').textContent = { archer: 'Shoot', explorer: 'Swing', gardener: 'Fling' }[name];
    const reply = net.enter({ seed, season: SEASON, hero: name, color, state, clock: () => ({ hour: cycle.hour, day: cycle.daySeconds }) });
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
      if (spot) hunters.spawn(spot, undefined, madness ? kinds[i % kinds.length] : KIND);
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
  if (params.has('debug')) window.game = { get hero() { return hero; }, others, arrows, hunters, strangers, health, spawnSpot, landSpot, hunted, get huntClock() { return huntClock; }, get every() { return every; }, kinds, net, beach, tree, mansion, THREE, scene, camera, renderer, player, rig, terrain, colliders, tick, sun, cycle };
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
