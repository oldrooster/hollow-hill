import * as THREE from 'three';
import { clamp, smoothstep } from './noise.js';
import { SEASON, WINTER, LOOK } from './season.js';

// --- Settings: change the defaults here, or use ?day= and ?time= in the address ---
export const DAY_SECONDS = 300; // real seconds for a full 24 hours; 0 stops the clock
export const START_HOUR = 9;
const SUN_HEIGHT = WINTER ? 34 : LOOK.sunHeight; // degrees above the horizon at midday
const MOON_HEIGHT = 48; // degrees above the horizon at midnight

const C = (hex) => new THREE.Color(hex);
const PALETTE = {
  //         night        twilight     day
  zenith: [C('#0a1230'), C('#34477f'), new THREE.Color(0.1, 0.29, 0.66)],
  horizon: [C('#1d2b4c'), C('#e08a60'), C('#c9d6dc')],
  cloudLit: [C('#3a4a72'), C('#ffb48a'), new THREE.Color(1.25, 1.13, 0.98)],
  cloudDark: [C('#141d38'), C('#75617f'), new THREE.Color(0.55, 0.63, 0.76)],
  skyLight: [C('#6f8fd8'), C('#c3a9c4'), C('#cfe0f5')],
  groundLight: [C('#2b3a55'), C('#8d7262'), C('#a39a6c')],
};
if (WINTER) {
  // Paler, colder days, with light bouncing back up off the snow
  PALETTE.zenith[2].setRGB(0.2, 0.36, 0.62);
  PALETTE.horizon[2].set('#d3dce6');
  PALETTE.skyLight[2].set('#c6d8f2');
  PALETTE.groundLight.forEach((c, i) => c.set(['#46587c', '#a28f96', '#b4bfcd'][i]));
}
if (SEASON === 'autumn') {
  PALETTE.horizon[2].set('#dccfbd');
  PALETTE.skyLight[2].set('#d9dcec');
}
const AMBIENT = WINTER ? [0.8, 1.25, 2.05] : [1.15, 1.6, 2.5];
const SUN_LOW = C('#ff8a45'), SUN_HIGH = C(SEASON === 'autumn' ? '#ffd6a0' : '#ffe6c4'), MOONLIGHT = C('#a9c1ff');

// Objects shared by the sky, sea, fog and lights, so one update reaches them all.
export function createDayCycle({ hour = START_HOUR, daySeconds = DAY_SECONDS } = {}) {
  const light = {
    direction: new THREE.Vector3(0, 1, 0), // whichever of sun or moon is casting shadows
    color: new THREE.Color(),
    intensity: 0,
    skyLight: new THREE.Color(),
    groundLight: new THREE.Color(),
    ambient: 0,
    lamps: 0, // 0 by day, 1 after dark
  };
  const uniforms = {
    uTime: { value: 0 },
    uSun: { value: new THREE.Vector3() },
    uMoon: { value: new THREE.Vector3() },
    uLightDir: { value: light.direction },
    uLightColor: { value: new THREE.Color() },
    uZenith: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uCloudLit: { value: new THREE.Color() },
    uCloudDark: { value: new THREE.Color() },
    uNight: { value: 0 },
    uGlow: { value: 0 },
    uBright: { value: 1 },
    uStarTurn: { value: 0 },
  };
  const cycle = { hour, daySeconds, light, uniforms };

  // Sun and moon rise in the east (+x), cross the side the mansion faces (+z), and set in the west.
  const arc = (out, angle, height) => {
    const h = THREE.MathUtils.degToRad(height);
    return out.set(Math.cos(angle), Math.sin(angle) * Math.sin(h), Math.sin(angle) * Math.cos(h));
  };

  cycle.update = () => {
    const angle = ((cycle.hour - 6) / 12) * Math.PI;
    const sun = arc(uniforms.uSun.value, angle, SUN_HEIGHT);
    const moon = arc(uniforms.uMoon.value, angle + Math.PI, MOON_HEIGHT);
    const e = sun.y;

    // Blend night -> twilight -> day by the sun's height.
    const dawn = smoothstep(-0.28, 0.02, e), day = smoothstep(0.02, 0.38, e);
    const mix = (out, [n, t, d]) => out.copy(n).lerp(t, dawn).lerp(d, day);
    mix(uniforms.uZenith.value, PALETTE.zenith);
    mix(uniforms.uHorizon.value, PALETTE.horizon);
    mix(uniforms.uCloudLit.value, PALETTE.cloudLit);
    mix(uniforms.uCloudDark.value, PALETTE.cloudDark);
    mix(light.skyLight, PALETTE.skyLight);
    mix(light.groundLight, PALETTE.groundLight);
    light.ambient = THREE.MathUtils.lerp(THREE.MathUtils.lerp(AMBIENT[0], AMBIENT[1], dawn), AMBIENT[2], day);
    light.lamps = 1 - smoothstep(-0.08, 0.2, e);
    uniforms.uNight.value = 1 - smoothstep(-0.32, -0.04, e);
    uniforms.uGlow.value = Math.exp(-((e / 0.24) ** 2));
    uniforms.uBright.value = 0.1 + 0.3 * dawn + 0.6 * day;
    uniforms.uStarTurn.value = angle;

    // One light does both jobs. It is fully faded when it swaps at the horizon, so nothing jumps.
    if (e > 0) {
      light.direction.copy(sun);
      light.color.copy(SUN_LOW).lerp(SUN_HIGH, smoothstep(0.05, 0.5, e));
      light.intensity = 3.7 * smoothstep(0, 0.22, e);
    } else {
      light.direction.copy(moon);
      light.color.copy(MOONLIGHT);
      light.intensity = 1.55 * smoothstep(0, 0.3, moon.y);
    }
    // Keep the light a little above the horizon so shadows stay a sane length.
    light.direction.y = Math.max(light.direction.y, 0.13);
    light.direction.normalize();
    uniforms.uLightColor.value.copy(light.color).multiplyScalar(light.intensity / 3.7);
  };

  cycle.setHour = (h) => {
    cycle.hour = ((h % 24) + 24) % 24;
    cycle.update();
  };
  cycle.advance = (seconds) => {
    if (cycle.daySeconds > 0) cycle.setHour(cycle.hour + (seconds * 24) / cycle.daySeconds);
  };
  cycle.clock = () => {
    const m = Math.floor(cycle.hour * 60 + 1e-6) % 1440;
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  };
  cycle.setHour(hour);
  return cycle;
}

// Reads a number from the address, ignoring anything missing or malformed.
export function numberParam(params, name, fallback, min, max) {
  const text = params.get(name);
  const n = text === null || text.trim() === '' ? NaN : Number(text);
  return Number.isFinite(n) ? clamp(n, min, max) : fallback;
}
