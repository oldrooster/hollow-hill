import { clamp } from './noise.js';

// Keyboard and mouse on a PC; floating joystick, drag-to-look and buttons to jump and act on touch screens.
export function createInput(canvas, ui) {
  const keys = new Set();
  const state = { x: 0, y: 0, run: false, jump: false, act: false, lookX: 0, lookY: 0, zoom: 0, touch: false, sinceLook: 0, presses: 0 }; // `presses` counts every new press of the act button
  let stick = null, look = null, jumpId = null, actId = null, pressed = 0, enabled = false;

  const MOVE = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyF'];
  addEventListener('keydown', (e) => {
    if (!enabled || e.target.closest?.('#sky-panel') || e.ctrlKey || e.metaKey || e.altKey || !MOVE.includes(e.code)) return;
    e.preventDefault();
    if (e.code === 'KeyF' && !e.repeat) { pressed = 0.3; state.presses++; }
    keys.add(e.code);
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  const release = () => {
    keys.clear();
    stick = look = jumpId = actId = null;
    ui.stick.hidden = true;
    ui.jump.classList.remove('down');
    ui.act.classList.remove('down');
  };
  addEventListener('blur', release);
  document.addEventListener('visibilitychange', () => document.hidden && release());

  const turn = (dx, dy, rate) => {
    state.lookX += dx * rate;
    state.lookY += dy * rate;
    state.sinceLook = 0;
  };
  const setTouch = (on) => {
    state.touch = on;
    document.body.classList.toggle('touch', on);
  };
  setTouch(document.body.classList.contains('touch')); // worked out in index.html, before first paint

  // A quick tap counts for a moment, so it isn't lost between frames or while she finishes a move.
  const startAct = (e) => {
    actId = e.pointerId;
    pressed = 0.3;
    state.presses++;
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (!enabled) return;
    if (e.pointerType === 'mouse') {
      setTouch(false);
      if (document.pointerLockElement === canvas) {
        if (e.button === 0) startAct(e);
        return;
      }
      look = { id: e.pointerId, x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
      // Not every browser grants pointer lock; holding the button and dragging still works.
      try { canvas.requestPointerLock?.()?.catch?.(() => {}); } catch { /* drag instead */ }
      return;
    }
    setTouch(true);
    canvas.setPointerCapture(e.pointerId);
    if (e.clientX < innerWidth * 0.45 && !stick) {
      stick = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 };
      ui.stick.hidden = false;
      ui.stick.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
      ui.knob.style.transform = '';
    } else if (!look) look = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  addEventListener('pointermove', (e) => {
    if (!enabled) return;
    if (document.pointerLockElement === canvas) return turn(e.movementX, e.movementY, 0.0024);
    if (stick?.id === e.pointerId) {
      const R = 58, dx = e.clientX - stick.ox, dy = e.clientY - stick.oy, d = Math.hypot(dx, dy), k = Math.min(1, R / (d || 1));
      stick.x = (dx * k) / R;
      stick.y = (dy * k) / R;
      ui.knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    } else if (look?.id === e.pointerId) {
      turn(e.clientX - look.x, e.clientY - look.y, 0.0052);
      look.x = e.clientX;
      look.y = e.clientY;
    }
  });
  const end = (e) => {
    if (stick?.id === e.pointerId) { stick = null; ui.stick.hidden = true; }
    if (look?.id === e.pointerId) look = null;
    if (jumpId === e.pointerId) { jumpId = null; ui.jump.classList.remove('down'); }
    if (actId === e.pointerId) { actId = null; ui.act.classList.remove('down'); }
  };
  addEventListener('pointerup', end);
  addEventListener('pointercancel', end);
  ui.jump.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    jumpId = e.pointerId;
    ui.jump.classList.add('down');
  });
  ui.act.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    startAct(e);
    ui.act.classList.add('down');
  });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); state.zoom += Math.sign(e.deltaY) * 0.5; }, { passive: false });
  // Stop iPad Safari from scrolling, zooming or opening its long-press menu over the game.
  for (const type of ['touchmove', 'gesturestart', 'dblclick', 'contextmenu'])
    document.addEventListener(type, (e) => {
      if (!e.target.closest?.('#sky-panel')) e.preventDefault(); // the time slider needs its drags
    }, { passive: false });

  state.enable = () => (enabled = true);
  state.disable = () => { enabled = false; release(); };
  state.acted = () => (pressed = 0); // the tap has been used
  state.poll = (dt) => {
    const on = (...c) => (c.some((k) => keys.has(k)) ? 1 : 0);
    let x = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft'), y = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown');
    let run = on('ShiftLeft', 'ShiftRight') > 0;
    if (stick) {
      const d = Math.hypot(stick.x, stick.y), live = clamp((d - 0.14) / 0.6, 0, 1);
      x = d ? (stick.x / d) * live : 0;
      y = d ? (-stick.y / d) * live : 0;
      run = d > 0.92;
    }
    Object.assign(state, { x, y, run, jump: keys.has('Space') || jumpId !== null, act: keys.has('KeyF') || actId !== null || pressed > 0 });
    pressed -= dt;
    state.sinceLook = look ? 0 : state.sinceLook + dt;
  };
  return state;
}
