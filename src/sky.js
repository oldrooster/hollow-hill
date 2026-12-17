import * as THREE from 'three';
import { WINTER } from './season.js';

// Sky dome and sea. Both take their colours from the day cycle's shared uniforms.

const noiseGLSL = `
  float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
    return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + 7.1; a *= .5; } return s; }`;

export function createSky(uniforms) {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(900, 32, 20),
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 vDir;
        void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position.z = gl_Position.w; }`,
      fragmentShader: `varying vec3 vDir;
        uniform float uTime, uNight, uGlow, uStarTurn;
        uniform vec3 uSun, uMoon, uLightDir, uZenith, uHorizon, uCloudLit, uCloudDark;
        ${noiseGLSL}
        // Stars sit in a grid on the faces of a cube around the viewer.
        vec3 starLayer(vec3 d, float cells, float rarity, float size){
          vec3 a = abs(d); float m = max(a.x, max(a.y, a.z));
          vec2 uv; float face;
          if (m == a.x) { uv = d.yz / d.x; face = d.x > 0. ? 1. : 2.; }
          else if (m == a.y) { uv = d.xz / d.y; face = d.y > 0. ? 3. : 4.; }
          else { uv = d.xy / d.z; face = d.z > 0. ? 5. : 6.; }
          vec2 g = uv * cells, id = floor(g) + face * 71.3;
          float r = h21(id + .5);
          if (r < rarity) return vec3(0.);
          vec2 at = .2 + .6 * vec2(h21(id + 3.7), h21(id + 9.1));
          float power = (r - rarity) / (1. - rarity); power = .25 + .75 * power * power * power;
          float dist = length(fract(g) - at) / cells;
          float twinkle = .78 + .22 * sin(uTime * (1.5 + 3. * h21(id + 5.)) + r * 400.);
          vec3 tint = mix(vec3(1., .82, .64), vec3(.7, .82, 1.), h21(id + 1.3));
          return tint * power * twinkle * smoothstep(size, size * .25, dist);
        }
        vec3 nightSky(vec3 d){
          // The whole star field wheels slowly about a tilted pole.
          vec3 pole = normalize(vec3(0., .62, -.78));
          float c = cos(uStarTurn), s = sin(uStarTurn);
          vec3 q = d * c - cross(pole, d) * s + pole * dot(pole, d) * (1. - c);
          vec3 stars = starLayer(q, 46., .82, .0024) * 2.2 + starLayer(q.zxy, 95., .8, .0015) * .9;
          float band = dot(q, normalize(vec3(.75, .5, .42)));
          float milky = exp(-band * band * 22.);
          vec2 m = vec2(atan(q.x, q.z) * 2.2, band * 5.);
          milky *= .35 + .9 * fbm(m * 1.6 + q.y * 2.);
          return stars * (1. + milky) + vec3(.10, .12, .20) * milky * .55;
        }
        void main(){
          vec3 d = normalize(vDir);
          float up = max(d.y, 0.);
          float s = max(dot(d, uSun), 0.);
          vec3 c = mix(uHorizon, uZenith, 1. - exp(-up * 3.2));
          // Warm glow around the sun; at dawn and dusk it spreads along the horizon.
          float sunUp = smoothstep(-.3, .05, uSun.y);
          c += vec3(1., .62, .28) * (pow(s, 6.) * .2 + pow(s, 60.) * .32 + pow(s, 500.) * .7) * sunUp;
          c += vec3(1.1, .36, .08) * uGlow * exp(-up * 6.) * pow(.5 + .5 * dot(d, uSun), 3.) * 1.5;

          if (uNight > .003) c += nightSky(d) * uNight * smoothstep(.0, .22, d.y);

          // Moon: a lit sphere, not quite full, with darker seas
          float md = dot(d, uMoon);
          if (uMoon.y > -.06 && md > .9) {
            float show = mix(.3, 1., uNight);
            c += vec3(.42, .52, .78) * (pow(md, 900.) * .5 + pow(md, 90.) * .16) * uNight;
            vec3 mr = normalize(cross(vec3(0., 1., 0.), uMoon)), mu = cross(uMoon, mr);
            vec2 p = vec2(dot(d, mr), dot(d, mu)) / .034;
            float r2 = dot(p, p);
            if (r2 < 1.1) {
              vec3 n = vec3(p, sqrt(max(0., 1. - r2)));
              float lit = smoothstep(-.12, .45, dot(n, normalize(vec3(.62, .25, .72))));
              float seas = smoothstep(.36, .66, fbm(p * 1.7 + 4.2));
              float pits = vn(p * 7. + 2.);
              vec3 face = vec3(1.5, 1.47, 1.36) * (1. - .42 * seas) * (.86 + .22 * pits) * (lit + .015);
              c = mix(c, mix(c, face, show), smoothstep(1.06, .94, sqrt(r2)));
            }
          }

          // Hazy far-off ridges just above the sea line
          float az = atan(d.z, d.x);
          float ridge = .012 + .045 * fbm(vec2(sin(az) * 5. + 9., cos(az) * 5. + 4.));
          float land = 1. - smoothstep(ridge - .0015, ridge + .0015, d.y);
          c += vec3(9., 7., 4.2) * mix(vec3(1., .5, .25), vec3(1.), smoothstep(0., .35, uSun.y)) * smoothstep(.99935, .9997, s) * (1. - land);
          c = mix(c, uHorizon * vec3(.72, .82, .95), land * .6);

          vec2 uv = d.xz / (up + .16) * 1.25 + uTime * .006;
          float n = fbm(uv);
          float cover = smoothstep(${WINTER ? '.42, .72' : '.5, .74'}, n) * smoothstep(.03, .22, d.y);
          float lit = clamp(.62 + (n - fbm(uv + uLightDir.xz * .16)) * 2.6, 0., 1.);
          vec3 cloud = mix(uCloudDark, uCloudLit, lit);
          cloud += pow(s, 10.) * vec3(.5, .34, .18) * sunUp + pow(max(md, 0.), 60.) * vec3(.2, .25, .36) * uNight;
          c = mix(c, cloud, cover * .88);
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
  );
  sky.renderOrder = 10; // drawn after opaque geometry, so hidden sky pixels cost nothing
  sky.frustumCulled = false;
  return sky;
}

export function createWater(surfaceMap, grid, fog, shared) {
  const water = new THREE.Mesh(
    new THREE.CircleGeometry(880, 48).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms: { ...shared, uSurface: { value: surfaceMap }, uFog: { value: fog.density } },
      transparent: true,
      vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `varying vec3 vW; uniform float uTime, uFog, uBright;
        uniform vec3 uLightDir, uLightColor, uHorizon, uZenith; uniform highp sampler2D uSurface;
        ${noiseGLSL}
        float ground(vec2 p){
          vec2 g = (p + ${grid.half.toFixed(1)}) / ${grid.CELL.toFixed(3)};
          if (min(g.x, g.y) < 1. || max(g.x, g.y) > ${(grid.N - 2).toFixed(1)}) return -9.;
          ivec2 i = ivec2(floor(g)); vec2 f = fract(g);
          return mix(mix(texelFetch(uSurface, i, 0).a, texelFetch(uSurface, i + ivec2(1,0), 0).a, f.x),
                     mix(texelFetch(uSurface, i + ivec2(0,1), 0).a, texelFetch(uSurface, i + ivec2(1,1), 0).a, f.x), f.y);
        }
        float waves(vec2 p){ return vn(p * .55 + uTime * .35) + .5 * vn(p * 1.3 - uTime * .5); }
        void main(){
          float depth = max(-ground(vW.xz), 0.);
          vec3 toCam = cameraPosition - vW; float dist = length(toCam); vec3 V = toCam / dist;
          float calm = 1. / (1. + dist * .02);
          float w = waves(vW.xz);
          vec3 N = normalize(vec3((w - waves(vW.xz + vec2(.35, 0.))) * .5 * calm, 1., (w - waves(vW.xz + vec2(0., .35))) * .5 * calm));
          float fres = .03 + .97 * pow(1. - max(dot(N, V), 0.), 5.);
          vec3 R = reflect(-V, N);
          vec3 skyC = mix(uHorizon, uZenith, 1. - exp(-max(R.y, 0.) * 3.2));
          vec3 body = mix(${WINTER ? 'vec3(.30, .43, .48), vec3(.035, .10, .16)' : 'vec3(.20, .52, .50), vec3(.025, .15, .24)'}, smoothstep(0., 6., depth)) * uBright;
          vec3 c = mix(body, skyC, fres);
          c += uLightColor * 3. * pow(max(dot(R, uLightDir), 0.), 220.);
          float foam = smoothstep(.55, .1, depth + .28 * sin(uTime * .8 + vn(vW.xz * .3) * 6.) - .25 * vn(vW.xz * 2.2));
          c = mix(c, vec3(.95) * uBright, foam * .7);
          float alpha = max(mix(.35, .96, smoothstep(0., 2.5, depth)), foam * .8) * smoothstep(0., .12, depth);
          float f = 1. - exp(-uFog * uFog * dist * dist);
          gl_FragColor = vec4(mix(c, uHorizon, f), max(alpha, f));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
  );
  water.renderOrder = 11;
  return water;
}
