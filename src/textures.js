import * as THREE from 'three';
import grass from './textures/grass.webp';
import dirt from './textures/dirt.webp';
import rock from './textures/rock.webp';
import sand from './textures/sand.webp';
import snow from './textures/snow.webp';
import wood from './textures/wood.webp';
import cloth from './textures/cloth.webp';
import leather from './textures/leather.webp';
import { WINTER } from './season.js';

// Material images hold surface detail only: mid-grey means "leave the colour alone".
// The game's own palette supplies the colour. See tools/prepare_textures.py.
const FILES = { base: WINTER ? snow : grass, dirt, rock, sand, wood, cloth, leather };

export async function loadTextures() {
  const images = {};
  await Promise.all(Object.entries(FILES).map(async ([name, url]) => {
    const image = new Image();
    image.src = url;
    try {
      await image.decode();
      images[name] = image;
    } catch {
      console.warn(`Texture "${name}" did not load; using a plain surface instead.`);
    }
  }));
  return images;
}

function pixels(image, size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = 'rgb(128,128,128)';
  ctx.fillRect(0, 0, size, size);
  if (image) ctx.drawImage(image, 0, 0, size, size);
  return ctx.getImageData(0, 0, size, size).data;
}

// Brightness stands in for height: cracks and gaps are dark, raised parts are light.
function slopes(rgba, size, strength, write) {
  const h = new Float32Array(size * size);
  for (let i = 0; i < h.length; i++) h[i] = (rgba[i * 4] + rgba[i * 4 + 1] + rgba[i * 4 + 2]) / 765;
  for (let y = 0; y < size; y++) {
    const up = ((y + size - 1) % size) * size, down = ((y + 1) % size) * size, row = y * size;
    for (let x = 0; x < size; x++) {
      const dx = (h[row + ((x + 1) % size)] - h[row + ((x + size - 1) % size)]) * strength;
      const dy = (h[down + x] - h[up + x]) * strength;
      const k = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      write(row + x, h[row + x], -dx * k, -dy * k, k);
    }
  }
}

// Packs several materials into one texture array, so a blended surface needs a single sampler.
// Red = brightness, green = warm/cool shift, blue and alpha = bump direction.
export function packLayers(images, names, size, strength) {
  const data = new Uint8Array(size * size * 4 * names.length);
  names.forEach((name, layer) => {
    const rgba = pixels(images[name], size), at = layer * size * size;
    slopes(rgba, size, strength, (i, _, nx, ny) => {
      const s = i * 4, d = (at + i) * 4;
      data[d] = (rgba[s] + rgba[s + 1] + rgba[s + 2]) / 3;
      data[d + 1] = (rgba[s] - rgba[s + 2]) / 2 + 128;
      data[d + 2] = nx * 127 + 128;
      data[d + 3] = ny * 127 + 128;
    });
  });
  const t = new THREE.DataArrayTexture(data, size, size, names.length);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

export const unpackGLSL = `
  vec3 layerColor(vec4 t){ float w = (t.g - .502) * 2.; return max(vec3(t.r * 2.) + vec3(w, 0., -w), 0.); }
  vec2 layerBump(vec4 t){ return (t.ba - .502) * 2.; }`;

// Bump and shine maps worked out from a finished picture (canvas or image).
export function reliefMaps(image, { bump = 2, gloss = null } = {}) {
  const size = image.width, rgba = pixels(image, size);
  const make = () => Object.assign(document.createElement('canvas'), { width: size, height: size });
  const normal = make(), shine = gloss && make();
  const nctx = normal.getContext('2d'), n = nctx.createImageData(size, size);
  const sctx = shine && shine.getContext('2d'), g = shine && sctx.createImageData(size, size);
  slopes(rgba, size, bump, (i, h, nx, ny, nz) => {
    n.data.set([nx * 127 + 128, -ny * 127 + 128, nz * 127 + 128, 255], i * 4);
    if (g) {
      const rough = gloss[0] + (gloss[1] - gloss[0]) * Math.min(1, Math.max(0, (0.85 - h) * 1.8)); // gaps stay dull
      g.data.set([255, rough * 255, 0, 255], i * 4);
    }
  });
  nctx.putImageData(n, 0, 0);
  if (g) sctx.putImageData(g, 0, 0);
  const tex = (c) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  };
  return { normalMap: tex(normal), ...(g && { roughnessMap: tex(shine) }) };
}

// Wraps a packed layer around any model without texture coordinates, projecting along
// whichever axis each face points down. `pick` is GLSL that sets: float layer, tile (metres), amount.
export function wrapSurface(shader, texture, pick, { attribute = '' } = {}) {
  shader.uniforms.uLayers = { value: texture };
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>
      varying vec3 vObj, vObjN; varying mat3 vAxes;
      ${attribute && `attribute float ${attribute}; flat varying float vKind;`}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      vObj = position; vObjN = normal;
      mat3 axes = mat3(modelViewMatrix);
      #ifdef USE_INSTANCING
        axes = axes * mat3(instanceMatrix);
      #endif
      vAxes = mat3(normalize(axes[0]), normalize(axes[1]), normalize(axes[2]));
      ${attribute && `vKind = ${attribute};`}`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      varying vec3 vObj, vObjN; varying mat3 vAxes; uniform highp sampler2DArray uLayers;
      ${attribute && 'flat varying float vKind;'}
      ${unpackGLSL}`)
    .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 reliefView = vec3(0.); float reliefHeight = 1.;
      {
        float layer = 0., tile = 1., amount = 0.;
        ${pick}
        vec3 px = dFdx(vObj) / tile, py = dFdy(vObj) / tile, o = vObj / tile, face = abs(vObjN);
        if (amount > 0.) {
          vec4 t; vec3 along;
          if (face.y > face.x && face.y > face.z) { t = textureGrad(uLayers, vec3(o.xz, layer), px.xz, py.xz); along = vec3(layerBump(t), 0.).xzy; }
          else if (face.x > face.z) { t = textureGrad(uLayers, vec3(o.yz, layer), px.yz, py.yz); along = vec3(0., layerBump(t)); }
          else { t = textureGrad(uLayers, vec3(o.yx, layer), px.yx, py.yx); along = vec3(layerBump(t), 0.).yxz; }
          reliefView = vAxes * along * amount;
          reliefHeight = t.r * 2.;
          diffuseColor.rgb *= mix(vec3(1.), layerColor(t), min(amount, 1.));
        }
      }`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      normal = normalize(normal + reliefView);`);
}
