import { WebSocketServer } from 'ws';

// Keeps track of who is playing in which world and passes their movements on. Each device grows the
// world itself from its seed and season, so only positions, hero choices and the clock travel.
// Nothing is stored. A player may give a name, which is passed on to the others in the world and forgotten when they leave.

const MAX_PLAYERS = 8; // in one world
const MAX_CONNECTIONS = 100;
const MAX_MESSAGES = 60; // a second, from one player; the game sends about 13
const SILENT = 20000; // ms without a word before a player is taken to have gone
const SEASONS = ['spring', 'summer', 'autumn', 'winter'];

// A name as a player typed it: no control characters, spaces tidied, at most 16 letters
const nameOf = (v) => {
  if (typeof v !== 'string') return null;
  const name = [...v.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, '').replace(/\s+/g, ' ').trim()].slice(0, 16).join('');
  return name || null;
};
const text = (v, max) => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : null);
const number = (v, min, max) => (Number.isFinite(v) && v >= min && v <= max ? v : null);
// x, y, z, facing, speed, on the ground (1 or 0), upward speed, turning rate, hit points, creatures killed, times fallen, powerups
const isState = (s) => Array.isArray(s) && s.length >= 8 && s.length <= 12 && s.every((n) => Number.isFinite(n) && Math.abs(n) < 2000);
// The animals belonging to one player: id, x, y, z, facing, speed, attack, hit points, dying, form, size, kind
const MAX_CREATURES = 160; // up to 120 animals, the brood mother and her spiderlings
const isCreatures = (b) => Array.isArray(b) && b.length <= MAX_CREATURES && b.every((c) => Array.isArray(c) && c.length === 12 && c.every((n) => Number.isFinite(n) && Math.abs(n) < 2000));

// Answers connections to <anything>/play on an existing web server.
export function attachWorlds(http, { silent = SILENT } = {}) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 32768 });
  const worlds = new Map();
  let nextId = 1;

  const send = (ws, message) => {
    if (ws.readyState === 1 && ws.bufferedAmount < 65536) ws.send(typeof message === 'string' ? message : JSON.stringify(message));
  };
  const tell = (world, message, except) => {
    const line = JSON.stringify(message);
    for (const ws of world.players) if (ws !== except) send(ws, line);
  };
  const about = ({ player }) => ({ id: player.id, hero: player.hero, name: player.name, color: player.color, s: player.s });
  const hourIn = ({ clock }) => (clock.day > 0 ? (clock.hour + ((Date.now() - clock.at) / 1000) * (24 / clock.day)) % 24 : clock.hour);
  const timeIn = (world) => ({ hour: hourIn(world), day: world.clock.day });

  // People on the start screen see who is playing. Pages from another build are kept apart,
  // because their worlds may not match.
  const lobby = (build) => JSON.stringify({
    t: 'worlds',
    worlds: [...worlds.values()].filter((w) => w.build === build && w.players.size < MAX_PLAYERS)
      .sort((a, b) => b.players.size - a.players.size).slice(0, 3)
      .map((w) => ({ seed: w.seed, season: w.season, heroes: [...w.players].map((ws) => ws.player.hero), names: [...w.players].map((ws) => ws.player.name) })),
  });
  const updateLobby = (build) => {
    const line = lobby(build);
    for (const ws of wss.clients) if (!ws.world && ws.build === build) send(ws, line);
  };

  const leave = (ws) => {
    const { world } = ws;
    if (!world) return;
    world.players.delete(ws);
    ws.world = null;
    if (world.players.size) tell(world, { t: 'left', id: ws.player.id });
    else worlds.delete(world.key);
    updateLobby(world.build);
  };

  const handlers = {
    hello(ws, m) {
      ws.build = text(m.build, 40);
      if (ws.build) send(ws, lobby(ws.build));
    },
    enter(ws, m) {
      const seed = text(m.seed, 60), hero = text(m.hero, 20);
      if (ws.world || !ws.build || !seed || !hero || !SEASONS.includes(m.season)) return;
      const key = JSON.stringify([ws.build, seed, m.season]);
      let world = worlds.get(key);
      if (world && world.players.size >= MAX_PLAYERS) return send(ws, { t: 'full' });
      if (!world) {
        // The first one in sets the clock.
        world = { key, build: ws.build, seed, season: m.season, players: new Set(), clock: { hour: number(m.hour, 0, 24) ?? 9, day: number(m.day, 0, 86400) ?? 300, at: Date.now() } };
        worlds.set(key, world);
      }
      ws.player = { id: nextId++, hero, name: nameOf(m.name), color: /^#[0-9a-f]{6}$/.test(m.color) ? m.color : null, s: isState(m.s) ? m.s : null };
      send(ws, { t: 'welcome', ...timeIn(world), players: [...world.players].map(about) });
      world.players.add(ws);
      ws.world = world;
      tell(world, { t: 'joined', player: about(ws) }, ws);
      tell(world, { t: 'time', ...timeIn(world) }, ws);
      updateLobby(world.build);
    },
    move(ws, m) {
      if (!ws.world || !isState(m.s)) return;
      ws.player.s = m.s;
      tell(ws.world, { t: 'move', id: ws.player.id, s: m.s }, ws);
    },
    // A bow drawn (k 0), an arrow loosed (k 1) or a sword swung; `a` is the direction and the angle upwards.
    act(ws, m) {
      const yaw = number(m.a?.[0], -1000, 1000), rise = number(m.a?.[1], -2, 2);
      if (!ws.world || yaw === null || rise === null || (m.k !== 0 && m.k !== 1)) return;
      tell(ws.world, { t: 'act', id: ws.player.id, k: m.k, a: [yaw, rise] }, ws);
    },
    // Where the creatures hunting this player are; their game moves them.
    creatures(ws, m) {
      if (!ws.world || !isCreatures(m.b)) return;
      tell(ws.world, { t: 'creatures', id: ws.player.id, b: m.b }, ws);
    },
    // A hit on a creature hunting someone else, passed to that player's game, which keeps its hit points.
    hurt(ws, m) {
      const to = number(m.to, 1, 1e9), c = number(m.c, 0, 1e9);
      // A star or a sword cut is 1, an arrow 2 and a pumpkin 3, all doubled by a powerup
      if (!ws.world || to === null || c === null || !Number.isInteger(m.n) || m.n < 1 || m.n > 6) return;
      for (const other of ws.world.players) if (other.player.id === to) send(other, { t: 'hurt', c, n: m.n });
    },
    // A powerup struck down by the bolt of light (`i` its number, `k` its kind), or taken (just `i`)
    power(ws, m) {
      const i = number(m.i, 0, 2 ** 31), k = number(m.k, 0, 6), x = number(m.x, -2000, 2000), z = number(m.z, -2000, 2000);
      if (!ws.world || i === null || !Number.isInteger(i)) return;
      if (m.took === 1) return tell(ws.world, { t: 'power', i, took: 1 }, ws);
      if (k === null || !Number.isInteger(k) || x === null || z === null) return;
      tell(ws.world, { t: 'power', i, k, x, z, quiet: m.quiet === 1 ? 1 : 0 }, ws);
    },
    // The mansion's front door opened or shut
    door(ws, m) {
      if (!ws.world || typeof m.open !== 'boolean') return;
      tell(ws.world, { t: 'door', open: m.open }, ws);
    },
    time(ws, m) {
      const hour = number(m.hour, 0, 24), day = number(m.day, 0, 86400);
      if (!ws.world || hour === null || day === null) return;
      ws.world.clock = { hour, day, at: Date.now() };
      tell(ws.world, { t: 'time', ...timeIn(ws.world) }, ws);
    },
  };

  wss.on('connection', (ws) => {
    Object.assign(ws, { world: null, build: null, player: null, heard: Date.now(), answered: true, count: 0 });
    ws.on('pong', () => (ws.answered = true));
    ws.on('error', () => {}); // always followed by close
    ws.on('close', () => leave(ws));
    ws.on('message', (data, binary) => {
      ws.heard = Date.now();
      if (++ws.count > MAX_MESSAGES * 5) return ws.terminate(); // counted over five seconds
      let m;
      try { m = binary ? null : JSON.parse(data); } catch { return; }
      if (m && typeof m === 'object' && Object.hasOwn(handlers, m.t)) handlers[m.t](ws, m);
    });
  });

  let beat = 0;
  const timer = setInterval(() => {
    beat++;
    for (const ws of wss.clients) {
      ws.count = 0;
      if (ws.world && Date.now() - ws.heard > silent) { ws.terminate(); continue; }
      if (beat % 3) continue;
      if (!ws.answered) { ws.terminate(); continue; }
      ws.answered = false;
      ws.ping();
    }
    if (beat % 2 === 0) for (const world of worlds.values()) if (world.players.size > 1) tell(world, { t: 'time', ...timeIn(world) });
  }, 5000);

  http.on('upgrade', (req, socket, head) => {
    const [path] = req.url.split('?');
    if (!path.endsWith('/play')) return; // someone else's, such as Vite's own connection
    if (wss.clients.size >= MAX_CONNECTIONS) return socket.destroy();
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });
  const close = () => {
    clearInterval(timer);
    for (const ws of wss.clients) ws.terminate();
  };
  http.on('close', close);
  return { close };
}
