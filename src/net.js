// The link to other players. The game plays on perfectly well alone if there is no server.

const SEND_EVERY = 80, STILL_EVERY = 1000; // ms between updates while moving, and while standing still

export function createNet(on) {
  const url = new URL('play', location.href);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.search = url.hash = '';
  let ws = null, wait = 1000, retry = 0, failures = 0;
  let me = null; // what to say on entering; set once the walk begins
  let inside = false, sentAt = 0, sent = '', waiting = null, herdAt = 0, herd = '[]';

  const say = (message) => { if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message)); };
  const enter = () => {
    const { clock, state, ...rest } = me;
    say({ t: 'enter', ...rest, ...clock(), s: state() });
  };
  const answer = (players) => {
    waiting?.(players);
    waiting = null;
  };

  const connect = () => {
    clearTimeout(retry);
    if (ws || document.hidden) return; // tried again when the page is next looked at
    const mine = (ws = new WebSocket(url));
    mine.onopen = () => {
      wait = 1000;
      failures = 0;
      say({ t: 'hello', build: __BUILD__ });
      if (me) enter();
    };
    mine.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      if (m.t === 'worlds') on.worlds(m.worlds);
      else if (m.t === 'full') answer(null);
      else if (m.t === 'welcome') {
        inside = true;
        on.welcome(m.players);
        on.time(m.hour, m.day);
        answer(m.players);
      } else if (m.t === 'joined') on.joined(m.player);
      else if (m.t === 'left') on.left(m.id);
      else if (m.t === 'move') on.move(m.id, m.s);
      else if (m.t === 'act') on.act(m.id, m.k, m.a);
      else if (m.t === 'time') on.time(m.hour, m.day);
      else if (m.t === 'creatures') on.creatures(m.id, m.b);
      else if (m.t === 'hurt') on.hurt(m.c, m.n);
      else if (m.t === 'power') on.power(m);
      else if (m.t === 'door') on.door(m.open);
    };
    mine.onclose = () => {
      ws = null;
      if (inside) on.lost();
      inside = false;
      on.worlds([]);
      if (++failures > 8) return; // no server here; looking at the page again gives it another go
      retry = setTimeout(connect, wait);
      wait = Math.min(wait * 1.7, 15000);
    };
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    failures = 0;
    wait = 1000;
    connect();
  });
  connect();

  return {
    // Resolves to the players already there, or null if nobody answers in time.
    enter(details, patience = 4000) {
      me = details;
      const reply = new Promise((resolve) => {
        waiting = resolve;
        setTimeout(() => waiting === resolve && answer(null), patience);
      });
      if (ws?.readyState === WebSocket.OPEN) enter();
      return reply;
    },
    update(now) {
      if (!inside || now - sentAt < SEND_EVERY) return;
      const s = me.state(), line = s.join();
      if (line === sent && now - sentAt < STILL_EVERY) return;
      sent = line;
      sentAt = now;
      say({ t: 'move', s });
    },
    // The creatures hunting this player, about ten times a second while there are any
    creatures(rows, now) {
      if (!inside || now - herdAt < 100) return;
      const line = JSON.stringify(rows);
      if (line === herd && (line === '[]' || now - herdAt < 1000)) return;
      herd = line;
      herdAt = now;
      say({ t: 'creatures', b: rows });
    },
    hurt: (to, c, n) => inside && say({ t: 'hurt', to, c, n }),
    act: (k, yaw, rise) => inside && say({ t: 'act', k, a: [Number(yaw.toFixed(3)), Number(rise.toFixed(3))] }),
    setTime: (hour, day) => inside && say({ t: 'time', hour, day }),
    // A powerup struck down, or taken
    power: (i, k, x, z, quiet = false) => inside && say({ t: 'power', i, k, x: Number(x.toFixed(2)), z: Number(z.toFixed(2)), quiet: quiet ? 1 : 0 }),
    took: (i) => inside && say({ t: 'power', i, took: 1 }),
    door: (open) => inside && say({ t: 'door', open }),
  };
}
