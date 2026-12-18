import * as THREE from 'three';

// A row of small pips that floats over a head and always faces the camera: hit points left.
// Only `base` slots show until there are more pips than that.
export function createPips(most, colour, base = most) {
  const canvas = document.createElement('canvas');
  canvas.width = 32 * most;
  canvas.height = 32;
  const ctx = canvas.getContext('2d'), map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false }));
  sprite.scale.set(0.16 * most, 0.16, 1);
  sprite.renderOrder = 20;
  let shown = -1;
  const set = (left) => {
    left = Math.max(0, Math.min(most, Math.round(left)));
    if (left === shown) return;
    shown = left;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const slots = Math.max(base, left), from = (most - slots) * 16;
    for (let i = 0; i < slots; i++) {
      const x = from + i * 32 + 16;
      ctx.beginPath();
      ctx.arc(x, 16, 11, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(20,14,10,.75)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, 16, 7.5, 0, Math.PI * 2);
      ctx.fillStyle = i < left ? colour : 'rgba(246,236,214,.18)';
      ctx.fill();
    }
    map.needsUpdate = true;
  };
  set(most);
  return {
    sprite,
    set,
    dispose() { map.dispose(); sprite.material.dispose(); },
  };
}

// A name that floats over another player's head
export function createTag(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 48;
  const ctx = canvas.getContext('2d');
  ctx.font = '600 28px "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const w = Math.min(250, ctx.measureText(text).width + 24);
  ctx.fillStyle = 'rgba(20,14,10,.6)';
  ctx.beginPath();
  ctx.roundRect?.(128 - w / 2, 6, w, 36, 12);
  ctx.fill();
  ctx.fillStyle = '#f6ecd6';
  ctx.fillText(text, 128, 25, 240);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false }));
  sprite.scale.set(1.6, 0.3, 1);
  sprite.renderOrder = 20;
  return { sprite, dispose() { map.dispose(); sprite.material.dispose(); } };
}
