// Seeded random numbers and 2D gradient noise.

export function makeRng(seedText) {
  let h = 2166136261;
  for (const c of String(seedText)) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeNoise(rng) {
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  const perm = new Uint8Array(512).map((_, i) => p[i & 255]);
  const grads = Array.from({ length: 16 }, (_, i) => [
    Math.cos((i / 16) * Math.PI * 2),
    Math.sin((i / 16) * Math.PI * 2),
  ]);
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const grad = (ix, iz, x, z) => {
    const g = grads[perm[perm[ix & 255] + (iz & 255)] & 15];
    return g[0] * x + g[1] * z;
  };
  // Roughly -1..1
  const noise = (x, z) => {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = x - ix, fz = z - iz;
    const u = fade(fx), v = fade(fz);
    const a = grad(ix, iz, fx, fz), b = grad(ix + 1, iz, fx - 1, fz);
    const c = grad(ix, iz + 1, fx, fz - 1), d = grad(ix + 1, iz + 1, fx - 1, fz - 1);
    return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 1.5;
  };
  const fbm = (x, z, octaves = 4) => {
    let sum = 0, amp = 0.5, f = 1;
    for (let i = 0; i < octaves; i++) {
      sum += amp * noise(x * f + i * 17.3, z * f - i * 9.1);
      amp *= 0.5;
      f *= 2;
    }
    return sum;
  };
  return { noise, fbm };
}

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
