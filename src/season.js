// The default. Players choose on the start screen, which sets ?season= in the address.
export const DEFAULT_SEASON = 'summer';

const asked = new URLSearchParams(location.search).get('season');
export const SEASON = ['spring', 'summer', 'autumn', 'winter'].includes(asked) ? asked : DEFAULT_SEASON;
export const WINTER = SEASON === 'winter';
export const SNOW = '#e3eaf3';

// Colours for the three green seasons. Leaf pairs run from the bottom of the crown to the top.
export const LOOK = {
  spring: {
    grass: ['#7fae42', '#a6c455', '#5c9845'],
    oak: ['#4f8a35', '#a9cf60'], amber: ['#d987a4', '#fcdde6'], birch: ['#86ad3f', '#cfe08a'],
    amberShare: 0.42, litter: { amber: '#eeb9c9' }, sunHeight: 52,
  },
  summer: {
    grass: ['#6f9a3a', '#93ab45', '#4f8238'],
    oak: ['#3f6b2c', '#86ad45'], amber: ['#a8642a', '#e0a94a'], birch: ['#8c9a35', '#cfc45a'],
    amberShare: 0.14, litter: {}, sunHeight: 60,
  },
  autumn: {
    grass: ['#8f8a3e', '#b39c4c', '#77793b'],
    oak: ['#93431c', '#de8433'], amber: ['#8f2a20', '#d9552f'], birch: ['#b5852a', '#f1c94d'],
    amberShare: 0.4, litter: { oak: '#b8692c', amber: '#a8402a', birch: '#cfa03c' }, sunHeight: 42,
  },
}[WINTER ? 'summer' : SEASON];
