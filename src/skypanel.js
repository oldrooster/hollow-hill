// The in-game time controls: a clock button that opens a slider and a day-length menu.
const LENGTHS = [[0, 'Stopped'], [30, '30 seconds'], [60, '1 minute'], [120, '2 minutes'], [300, '5 minutes'], [600, '10 minutes'], [1200, '20 minutes'], [86400, '24 hours']];

// `changed` is called whenever the player alters the time, so others in the world can be told.
export function createSkyPanel(cycle, ui, saveParam, changed) {
  const { button, panel, slider, length } = ui;
  const listLengths = () => {
    const options = [...LENGTHS];
    if (!options.some(([s]) => s === cycle.daySeconds)) {
      options.push([cycle.daySeconds, `${cycle.daySeconds} seconds`]);
      options.sort((a, b) => a[0] - b[0]);
    }
    length.replaceChildren(...options.map(([s, label]) => new Option(label, s, false, s === cycle.daySeconds)));
  };
  listLengths();

  button.onclick = (e) => {
    if (e.detail > 0) button.blur(); // after a mouse or touch press, Space should jump, not press this again
    panel.hidden = !panel.hidden;
    button.setAttribute('aria-expanded', String(!panel.hidden));
  };
  let dragging = false;
  slider.oninput = () => {
    dragging = true; // hold the clock while the slider is in use
    cycle.setHour(Number(slider.value));
  };
  slider.onchange = () => {
    dragging = false;
    saveParam('time', Number(slider.value).toFixed(1));
    changed();
    slider.blur();
  };
  length.onchange = () => {
    cycle.daySeconds = Number(length.value);
    saveParam('day', length.value);
    changed();
    length.blur();
  };
  addEventListener('keydown', (e) => {
    if (e.code === 'KeyT' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest?.('input, select, textarea')) {
      cycle.setHour(cycle.hour + 1);
      changed();
    }
  });

  let shown = '';
  return {
    get holding() { return dragging; },
    // Follows the clock shared by everyone in the world
    follow(hour, daySeconds) {
      if (dragging) return;
      if (daySeconds !== cycle.daySeconds) {
        cycle.daySeconds = daySeconds;
        listLengths();
      }
      const ahead = Math.abs(hour - cycle.hour), drift = Math.min(ahead, 24 - ahead);
      if (drift > 0.03) cycle.setHour(hour);
    },
    update() {
      const text = cycle.clock();
      if (text === shown) return;
      shown = button.textContent = text;
      if (!dragging) slider.value = cycle.hour;
      slider.setAttribute('aria-valuetext', text);
    },
  };
}
