// SIM squirrel for three.js: load the rigged GLB, play its animations, and grow real-time fur.
//
//   import { loadSquirrel } from './squirrel.js';
//   const sim = await loadSquirrel('./SIM_Squirrel.glb');
//   scene.add(sim.model);
//   sim.play('SIM_Wave');            // see ANIMATIONS below (loops: Idle, Walk, Think, Shy, Sleep)
//   sim.setMouth('grin');            // 'smile' (closed, default), 'grin' (open, iconic) or 'auto'
//   ...each frame: sim.update(dt);
//
// Fur: Blender's hair strands can't run in a browser, so the GLB carries the groom's fur length per
// vertex (attribute _FURLEN, metres). ShellFur grows "shell" fur from it: N skinned copies of each
// fur mesh pushed out along the normal, with a 3D strand pattern cut into each layer. The copies
// share the skeleton, so the fur follows every animation.
//
// Create the renderer with { antialias: true }: the soft fur edges use alpha-to-coverage (MSAA).
// Works on an opaque canvas or a transparent one ({ alpha: true }, e.g. widget.js).
// Draco-compressed models load too (the decoder is fetched from DRACO_DECODER_PATH on first use).

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

export const ANIMATIONS = [
  'SIM_Idle', 'SIM_Wave', 'SIM_Walk', 'SIM_Cheer',
  'SIM_Think', 'SIM_Curious', 'SIM_Point', 'SIM_Nod', 'SIM_Shrug', 'SIM_Shy', 'SIM_Sleep',
  'SIM_SixSeven', // the "6 7" meme: paws palm up, bobbing in turn (loops)
];
// Loops keep playing until something else is played; the rest are one-shots that fade back to
// `then` (SIM_Idle by default) when they end.
const LOOPING = new Set(['SIM_Idle', 'SIM_Walk', 'SIM_Think', 'SIM_Shy', 'SIM_Sleep', 'SIM_SixSeven']);
// Two mouths ship in the model: the closed smile and the wide open grin. setMouth('auto') (the
// default) shows the grin for these clips and the smile for everything else.
export const MOUTHS = ['auto', 'smile', 'grin'];
const AUTO_GRIN = new Set(['SIM_Cheer']);

// Ground speed that matches the stride of SIM_Walk (no foot sliding), metres per second.
export const WALK_SPEED = 0.165;

// Draco-compressed GLBs (SIM_Squirrel_widget.glb) need the decoder; plain GLBs never fetch it.
export const DRACO_DECODER_PATH = 'https://www.gstatic.com/draco/versioned/decoders/1.5.7/';
const dracoLoaders = new Map();
function gltfLoader(dracoDecoderPath) {
  const loader = new GLTFLoader();
  if (dracoDecoderPath) {
    if (!dracoLoaders.has(dracoDecoderPath)) dracoLoaders.set(dracoDecoderPath, new DRACOLoader().setDecoderPath(dracoDecoderPath));
    loader.setDRACOLoader(dracoLoaders.get(dracoDecoderPath));
  }
  return loader;
}

export async function loadSquirrel(url, { fur = {}, onProgress, dracoDecoderPath = DRACO_DECODER_PATH } = {}) {
  const gltf = await gltfLoader(dracoDecoderPath).loadAsync(url, onProgress);
  const model = gltf.scene;
  model.name = 'SIM_Squirrel';
  model.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      // the HUD lenses are see-through: no shadow
      if (o.material && o.material.name === 'M_Lens_HUD') o.castShadow = false;
      // glossy eyes: a hard clear-coat so they catch bright, sharp highlights
      if (o.material && o.material.name === 'M_Eye') {
        let m = o.material;
        if (!m.isMeshPhysicalMaterial) {
          m = new THREE.MeshPhysicalMaterial().copy(m);
          m.name = 'M_Eye';
          o.material = m;
        }
        m.roughness = 0.05;
        m.clearcoat = 1.0;
        m.clearcoatRoughness = 0.02;
        m.envMapIntensity = 1.6;
      }
    }
  });

  // the two mouths: SIM_Head_Smile + SIM_Smile_Line, and SIM_Head_Grin + SIM_Grin_Teeth/Tongue
  // (collected before the fur is grown: shells are children of their mesh and hide with it)
  const mouthParts = [];
  model.traverse((o) => {
    const m = /(^|_)(Smile|Grin)(_|$)/.exec(o.name);
    if (m && !/(^|_)(Smile|Grin)(_|$)/.test(o.parent ? o.parent.name : '')) mouthParts.push([o, m[2] === 'Grin' ? 'grin' : 'smile']);
  });
  let mouthMode = 'auto';
  let mouthShown = null;
  function showMouth(style) {
    if (style === mouthShown) return;
    mouthShown = style;
    for (const [o, s] of mouthParts) o.visible = s === style;
  }
  function autoMouth(clipName) {
    showMouth(mouthMode === 'auto' ? (AUTO_GRIN.has(clipName) ? 'grin' : 'smile') : mouthMode);
  }

  const mixer = new THREE.AnimationMixer(model);
  const actions = {};
  for (const clip of gltf.animations) {
    const a = mixer.clipAction(clip);
    if (!LOOPING.has(clip.name)) {
      a.setLoop(THREE.LoopOnce, 1);
      a.clampWhenFinished = true;
    }
    actions[clip.name] = a;
  }

  let current = null;
  let after = 'SIM_Idle'; // what to go back to when a one-shot (wave, cheer, nod...) ends
  function play(name, { fade = 0.25, then = 'SIM_Idle' } = {}) {
    const next = actions[name];
    if (!next) throw new Error(`unknown animation ${name}; have ${Object.keys(actions).join(', ')}`);
    if (next === current && LOOPING.has(name)) return;
    next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).fadeIn(fade).play();
    if (current && current !== next) current.fadeOut(fade);
    current = next;
    after = then;
    autoMouth(name);
  }
  function setMouth(style = 'auto') {
    if (!MOUTHS.includes(style)) throw new Error(`unknown mouth ${style}; use ${MOUTHS.join(', ')}`);
    mouthMode = style;
    autoMouth(current ? current.getClip().name : 'SIM_Idle');
  }
  mixer.addEventListener('finished', (e) => {
    if (e.action === current && after) play(after, { fade: 0.35 });
  });

  const shellFur = new ShellFur(model, fur);
  play('SIM_Idle', { fade: 0 });

  return {
    model,
    mixer,
    actions,
    fur: shellFur,
    play,
    setMouth,
    /** the mouth setting ('auto', 'smile' or 'grin') */
    get mouth() {
      return mouthMode;
    },
    get current() {
      return current ? current.getClip().name : null;
    },
    update(dt) {
      mixer.update(dt);
    },
  };
}

// ------------------------------------------------------------------------------------------ fur
export class ShellFur {
  // shells: layers drawn now; maxShells: layers built (setShells can go up to this)
  constructor(model, { shells = 24, maxShells = 40, length = 1.0, density = 430, gravity = 0.35, rim = 0.55 } = {}) {
    this.maxShells = Math.max(1, Math.round(maxShells));
    this.uniforms = {
      uFurScale: { value: length }, // multiplies the groom's lengths
      uDensity: { value: density }, // strands per metre (cell size = 1 / density)
      uGravity: { value: gravity }, // droop of the tips
      uRim: { value: rim }, // soft glow where the fur turns away from the camera
    };
    this.layers = []; // [shellIndex] -> meshes
    const sources = [];
    model.traverse((o) => {
      if (o.isSkinnedMesh && o.geometry.getAttribute('_furlen')) sources.push(o);
    });
    for (const src of sources) {
      src.geometry.setAttribute('furLen', src.geometry.getAttribute('_furlen'));
    }
    const MAX_SHELLS = this.maxShells;
    for (let i = 0; i < MAX_SHELLS; i++) {
      const t = (i + 1) / MAX_SHELLS;
      const mat = this._material(t);
      const layer = [];
      for (const src of sources) {
        const shell = new THREE.SkinnedMesh(src.geometry, mat);
        shell.bind(src.skeleton, src.bindMatrix);
        shell.name = `${src.name}_fur${i}`;
        shell.frustumCulled = false;
        shell.renderOrder = 1 + i; // after the skin, inner layers before outer ones
        shell.castShadow = false;
        shell.receiveShadow = true;
        src.add(shell);
        layer.push(shell);
      }
      this.layers.push({ t, mat, meshes: layer });
    }
    this.sources = sources;
    this.setShells(shells);
  }

  // Use `count` shells, spread evenly over the full fur length.
  setShells(count) {
    const MAX_SHELLS = this.maxShells;
    count = Math.max(0, Math.min(MAX_SHELLS, Math.round(count)));
    this.count = count;
    // pick `count` layers spread over the whole range so the fur keeps its length
    const pick = new Set();
    for (let k = 1; k <= count; k++) pick.add(Math.round((k / count) * MAX_SHELLS) - 1);
    this.layers.forEach((L, i) => L.meshes.forEach((m) => (m.visible = pick.has(i))));
  }

  set visible(v) {
    this.setShells(v ? this.count || 24 : 0);
  }

  _material(t) {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.0 });
    mat.name = 'M_ShellFur';
    // Soft strand edges: alpha drives MSAA coverage (needs antialias: true) and premultiplied
    // "over" blending, with the layers drawn inner to outer (renderOrder). Colour and canvas
    // alpha both come out right, on an opaque canvas or a transparent overlay.
    mat.alphaToCoverage = true;
    mat.premultipliedAlpha = true;
    mat.blending = THREE.CustomBlending;
    mat.blendEquation = mat.blendEquationAlpha = THREE.AddEquation;
    mat.blendSrc = mat.blendSrcAlpha = THREE.OneFactor;
    mat.blendDst = mat.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
    const shared = this.uniforms;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uShellT = { value: t };
      Object.assign(shader.uniforms, shared);
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
attribute float furLen;
uniform float uShellT;
uniform float uFurScale;
uniform float uGravity;
varying float vFurLen;
varying vec3 vFurPos;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
vFurPos = position;
vFurLen = furLen;
float furH = furLen * uFurScale * uShellT;
transformed += normalize(normal) * furH;
transformed.y -= uGravity * furH * uShellT;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uShellT;
uniform float uDensity;
uniform float uRim;
varying float vFurLen;
varying vec3 vFurPos;
vec3 furHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}`,
        )
        .replace(
          '#include <clipping_planes_fragment>',
          `#include <clipping_planes_fragment>
if (vFurLen < 0.0006) discard;
vec3 fp = vFurPos * uDensity;
vec3 cell = floor(fp);
vec3 rnd = furHash(cell);
vec3 root = cell + 0.5 + (rnd - 0.5) * 0.5;
float strandLen = 0.55 + 0.45 * rnd.z;
float furH = uShellT / strandLen;              // 0 at the root, 1 at this strand's tip
if (furH > 1.0) discard;
float radius = 0.52 * (1.0 - furH);
float aa = max(length(fwidth(fp)), 1e-4);      // one pixel, in strand cells
float strand = 1.0 - smoothstep(radius - aa, radius + aa, length(fp - root));
// strands thinner than a pixel: use their average coverage, so distant fur doesn't sparkle
float coverage = min(3.14159 * radius * radius, 1.0);
float furA = mix(strand, coverage, smoothstep(0.35, 1.4, aa));
furA *= 1.0 - 0.7 * smoothstep(0.55, 1.0, furH);   // tips fade out: fluffy, not grainy
if (furA < 0.02) discard;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
diffuseColor.rgb *= mix(0.62, 1.10, uShellT);
diffuseColor.a = sqrt(furA); // coverage x blend = furA`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
float furRim = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 2.5);
totalEmissiveRadiance += uRim * furRim * (0.3 + 0.7 * uShellT) * diffuseColor.rgb;`,
        );
    };
    mat.customProgramCacheKey = () => 'sim-shell-fur-v3';
    return mat;
  }
}
