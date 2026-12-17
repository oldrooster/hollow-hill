import * as THREE from 'three';
import { FLOOR } from './mansion.js';

// Whatever is drifting down this season: one draw call of points that wrap around the camera,
// kept out of the house.
const KINDS = {
  winter: { share: 1, size: [0.018, 0.022], fall: [0.9, 0.7], colors: ['#f2f7ff', '#f2f7ff'], leaf: false },
  autumn: { share: 0.1, size: [0.05, 0.05], fall: [0.7, 0.5], colors: ['#c8502a', '#e8b23e'], leaf: true },
  spring: { share: 0.1, size: [0.028, 0.02], fall: [0.35, 0.3], colors: ['#f3a9c0', '#fff0f4'], leaf: true },
};

export function createFalling(season, rng, maxFlakes, shared, house, tree) {
  const kind = KINDS[season];
  if (!kind) return null;
  const most = Math.ceil(maxFlakes * kind.share);
  const g = new THREE.BufferGeometry();
  const seeds = new Float32Array(most * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = rng();
  g.setAttribute('seed', new THREE.BufferAttribute(seeds, 4));
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(most * 3), 3));
  const uHeight = { value: 1 };
  const f = (n) => n.toFixed(3);
  const flakes = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: {
      uTime: shared.uTime, uBright: shared.uBright, uHeight,
      uShelter: { value: house.shelters.map((r) => new THREE.Vector4(...r)) }, uShelterTop: { value: house.shelterTop }, uTree: { value: tree.shelter },
      uA: { value: new THREE.Color(kind.colors[0]) }, uB: { value: new THREE.Color(kind.colors[1]) },
    },
    transparent: true,
    depthWrite: false,
    vertexShader: `attribute vec4 seed; uniform float uTime, uHeight, uShelterTop; uniform vec3 uA, uB; uniform vec4 uShelter[3], uTree;
      varying float vFade, vSpin; varying vec3 vColor;
      void main(){
        vec3 size = vec3(36., 20., 36.);
        float t = uTime, r = seed.w * 6.2832;
        vec3 p = seed.xyz * size + vec3(t * .55, -t * (${f(kind.fall[0])} + seed.w * ${f(kind.fall[1])}), t * .25);
        p.xz += vec2(sin(t * 1.1 + r), cos(t * .9 + r * 2.)) * ${kind.leaf ? '.8' : '.35'};
        p = mod(p - cameraPosition, size) - size * .5 + cameraPosition;
        bool house = abs(p.x) < 9.9 && abs(p.z) < 7. && p.y < ${f(FLOOR + 10)};
        bool porch = abs(p.x) < 5. && p.z > 0. && p.z < 9.3 && p.y < ${f(FLOOR + 3.5)};
        for (int i = 0; i < 3; i++)
          if (p.y < uShelterTop && all(greaterThan(p.xz, uShelter[i].xy)) && all(lessThan(p.xz, uShelter[i].zw))) house = true;
        if (distance(p.xz, uTree.xy) < uTree.z && p.y > uTree.w && p.y < uTree.w + 9.) house = true;
        vec4 mv = viewMatrix * vec4(p, 1.);
        float d = -mv.z;
        vFade = smoothstep(.4, 1.6, d) * (1. - smoothstep(12., 18., length(mv.xyz)));
        gl_Position = house || porch ? vec4(2., 2., 2., 1.) : projectionMatrix * mv;
        float px = projectionMatrix[1][1] * uHeight * (${f(kind.size[0])} + ${f(kind.size[1])} * seed.x) / max(d, .4);
        vFade *= min(1., px / 1.5);       // dim specks smaller than a pixel instead of letting them flicker
        gl_PointSize = clamp(px, 1.5, 48.);
        vSpin = r * 3. + t * (1.5 + seed.y * 2.);
        vColor = mix(uA, uB, fract(seed.w * 7.3));
      }`,
    fragmentShader: `uniform float uBright; varying float vFade, vSpin; varying vec3 vColor;
      void main(){
        vec2 q = gl_PointCoord - .5;
        ${kind.leaf
          ? `q = mat2(cos(vSpin), -sin(vSpin), sin(vSpin), cos(vSpin)) * q;
             q.y *= 1.7 + 1.6 * abs(sin(vSpin * 1.3)); // tumbling edge-on and back
             float a = smoothstep(.5, .4, length(q) + abs(q.x) * .25) * vFade;`
          : 'float a = smoothstep(.5, .15, length(q)) * vFade * .9;'}
        if (a < .01) discard;
        gl_FragColor = vec4(vColor * (.3 + .9 * uBright), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  flakes.frustumCulled = false;
  flakes.renderOrder = 14;
  return {
    mesh: flakes,
    setCount: (n) => g.setDrawRange(0, Math.min(most, Math.round(n * kind.share))),
    setHeight: (pixels) => (uHeight.value = pixels),
  };
}

// Footprints: a fixed pool, so the oldest print is reused once the trail gets long.
export function createFootprints(terrain, count = 240) {
  const shape = new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2).scale(0.075, 1, 0.16);
  const mesh = new THREE.InstancedMesh(shape, new THREE.MeshLambertMaterial({
    color: '#8799b3', transparent: true, opacity: 0.75, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }), count);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.renderOrder = 4;
  const up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), at = new THREE.Vector3();
  const tilt = new THREE.Quaternion(), turn = new THREE.Quaternion(), m = new THREE.Matrix4();
  let next = 0, side = 1, walked = 0;

  const stamp = (player, s) => {
    const { x, z } = player.position, f = player.facing;
    at.set(x + Math.cos(f) * 0.11 * s, 0, z - Math.sin(f) * 0.11 * s);
    at.y = terrain.heightAt(at.x, at.z) + 0.012;
    tilt.setFromUnitVectors(up, player.groundNormal).multiply(turn.setFromAxisAngle(up, f));
    mesh.setMatrixAt(next % count, m.compose(at, tilt, one));
    next++;
    mesh.count = Math.min(next, count);
    mesh.instanceMatrix.needsUpdate = true;
  };
  return {
    mesh,
    update(dt, player) {
      const ground = terrain.heightAt(player.position.x, player.position.z);
      if (!player.grounded || ground < 0.5 || Math.abs(player.groundY - ground) > 0.02) return;
      if (player.landed > 3) {
        stamp(player, 1);
        stamp(player, -1);
        walked = 0;
      }
      walked += player.speed * dt;
      if (walked < 0.55 + player.speed * 0.07) return;
      walked = 0;
      stamp(player, (side = -side));
    },
  };
}
