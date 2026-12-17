import { heroInfo } from './hero.js';

// Start-screen controls for picking a hero and the colour of her main garment.
const COLORS = {
  Green: '#64854f', Teal: '#3f6f7a', Blue: '#46659c', Purple: '#75508c', Pink: '#cf7396', Red: '#a63f3b', Gold: '#c8983a', Charcoal: '#4a4c55', Cream: '#ddd0b2',
};
const isColor = (text) => /^[0-9a-f]{6}$/i.test(text ?? '');

// Reads the choice from the address: ?hero=archer&cloak=a63f3b or ?hero=explorer&tunic=46659c
export function chosenHero(params) {
  const info = heroInfo(params.get('hero')), asked = params.get(info.garment);
  return { name: info.name, color: isColor(asked) ? `#${asked.toLowerCase()}` : null };
}

// `show(name, color)` puts the choice on screen; `save()` records the changed address.
export function createChooser({ heroes, label, swatches }, params, show, save) {
  const draw = () => {
    const { name, color } = chosenHero(params), info = heroInfo(name);
    for (const b of heroes.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.hero === name));
    label.textContent = `${info.garment[0].toUpperCase()}${info.garment.slice(1)} colour`;

    const pick = (value) => {
      if (value) params.set(info.garment, value.slice(1));
      else params.delete(info.garment);
      show(name, value);
      save();
    };
    // Her usual colour comes first, then the others. It stands in for the same-named one in the list.
    const list = [[`${info.usual} (usual)`, info.color, null], ...Object.entries(COLORS).filter(([n]) => n !== info.usual).map(([n, c]) => [n, c, c])];
    const mark = (value) => {
      let known = false;
      for (const b of swatches.querySelectorAll('button')) {
        const on = b.dataset.value === (value ?? '');
        known ||= on;
        b.setAttribute('aria-pressed', String(on));
      }
      swatches.querySelector('label').classList.toggle('on', !known);
    };
    swatches.replaceChildren(...list.map(([title, shown, value]) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', title });
      b.setAttribute('aria-label', title);
      b.dataset.value = value ?? '';
      b.style.setProperty('--dye', shown);
      b.onclick = () => { pick(value); mark(value); };
      return b;
    }));
    const any = Object.assign(document.createElement('label'), { title: 'Any colour' });
    const input = Object.assign(document.createElement('input'), { type: 'color', value: color ?? info.color });
    input.setAttribute('aria-label', 'Any colour');
    input.oninput = () => { show(name, input.value); mark(input.value); };
    input.onchange = () => pick(input.value);
    any.append(input);
    swatches.append(any);
    mark(color);
  };
  for (const b of heroes.querySelectorAll('button')) b.onclick = () => {
    params.set('hero', b.dataset.hero);
    const { name, color } = chosenHero(params);
    show(name, color);
    save();
    draw();
  };
  draw();
}
