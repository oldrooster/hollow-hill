// The hero's hit points, shown as a row of hearts in the corner. She starts with HEARTS; powerups can
// take her up to MOST.
export const HEARTS = 5, MOST = 7;

const SHAPE = 'M12 21s-7.5-4.6-9.6-9.3C.9 8.4 2.8 4.5 6.6 4.5c2.3 0 3.9 1.3 5.4 3.2 1.5-1.9 3.1-3.2 5.4-3.2 3.8 0 5.7 3.9 4.2 7.2C19.5 16.4 12 21 12 21z';

export function createHealth(box) {
  const hearts = Array.from({ length: MOST }, () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', SHAPE);
    svg.append(path);
    return svg;
  });
  box.replaceChildren(...hearts);
  const health = {
    hp: HEARTS,
    get alive() { return health.hp > 0; },
    set(hp) {
      const lost = hp < health.hp;
      health.hp = Math.max(0, Math.min(MOST, hp));
      hearts.forEach((h, i) => {
        h.classList.toggle('lost', i >= health.hp);
        h.style.display = i < Math.max(HEARTS, health.hp) ? '' : 'none';
        if (lost && i === health.hp) {
          h.classList.remove('pop');
          void h.getBoundingClientRect(); // restart the animation
          h.classList.add('pop');
        }
      });
      box.setAttribute('aria-label', `${health.hp} hearts`);
    },
  };
  health.set(HEARTS);
  return health;
}
