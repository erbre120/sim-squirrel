// SIM squirrel for three.js: load the rigged GLB, play its animations, let it walk about, dress it for
// the season, and grow real-time fur.
//
//   import { loadSquirrel } from './squirrel.js';
//   const sim = await loadSquirrel('./SIM_Squirrel.glb');
//   scene.add(sim.model);
//   sim.play('SIM_Wave');            // see ANIMATIONS below
//   sim.goTo(1.2, 0.5);              // walk there on two legs (scampers on all fours when it is far)
//   sim.lookAt(camera.position);     // follow something with eyes and head; null = look around by itself
//   sim.setMouth('grin');            // 'smile' (closed, default), 'grin' (open, iconic) or 'auto'
//   sim.setOutfit('auto');           // Christmas outfit in season (default), 'christmas' or 'none'
//   ...each frame: sim.update(dt);
//
// Outfit: SIM_Christmas.glb (Santa hat, scarf, candy cane) sits next to the model file. With 'auto' it is
// only fetched while its season lasts (SEASONS below, by the visitor's own calendar); on any other day
// the everyday squirrel is all there is.
//
// Fur: Blender's hair strands can't run in a browser, so the GLB carries the groom per vertex: fur
// length (_FURLEN, metres) and comb direction (_FURDIR). ShellFur grows "shell" fur from them: N skinned
// copies of each fur mesh, pushed out and swept along the comb, with a strand pattern cut into each
// layer. The copies share the skeleton, so the fur follows every animation.
//
// Create the renderer with { antialias: true }: the soft fur edges use alpha-to-coverage (MSAA).
// Works on an opaque canvas or a transparent one ({ alpha: true }, e.g. widget.js).
// Draco-compressed models load too (the decoder is fetched from DRACO_DECODER_PATH on first use).

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const ANIMATIONS = [
  'SIM_Idle', 'SIM_Wave', 'SIM_Walk', 'SIM_Cheer',
  'SIM_Think', 'SIM_Curious', 'SIM_Point', 'SIM_Nod', 'SIM_Shrug', 'SIM_Shy', 'SIM_Sleep',
  'SIM_SixSeven', // the "6 7" meme: paws palm up, bobbing in turn (loops)
  'SIM_Prowl', // walk on all fours (loops)
  'SIM_Scamper', // run on all fours, in bounds like a real squirrel (loops)
  'SIM_Eat', // nibbles an acorn (loops)
  'SIM_Wai', // "sawasdee khrap": palms together, a bow
  'SIM_Ultra', // the hero's crossed-arms beam
  'SIM_TailFlick', // hops round and swishes its tail
  'SIM_MiniHeart', // finger heart and a wink, little hearts float up
];
// Loops keep playing until something else is played; the rest are one-shots that fade back to
// `then` (SIM_Idle by default) when they end.
const LOOPING = new Set(['SIM_Idle', 'SIM_Walk', 'SIM_Think', 'SIM_Shy', 'SIM_Sleep', 'SIM_SixSeven', 'SIM_Prowl', 'SIM_Scamper', 'SIM_Eat']);
// Two mouths ship in the model: the closed smile and the wide open grin. setMouth('auto') (the
// default) shows the grin for these clips and the smile for everything else.
export const MOUTHS = ['auto', 'smile', 'grin'];
const AUTO_GRIN = new Set(['SIM_Cheer']);

// Ground speeds that match the strides of the three gaits (no foot sliding), metres per second.
export const WALK_SPEED = 0.24;
export const PROWL_SPEED = 0.26;
export const SCAMPER_SPEED = 1.24;
const GAITS = {
  walk: { clip: 'SIM_Walk', speed: WALK_SPEED, turn: 3.0, ramp: 1.2, pace: 1.25 },
  prowl: { clip: 'SIM_Prowl', speed: PROWL_SPEED, turn: 3.0, ramp: 1.2, pace: 1.1 },
  run: { clip: 'SIM_Scamper', speed: SCAMPER_SPEED, turn: 6.5, ramp: 5.0, pace: 1.0 },
};

// Seasonal outfits: the file (next to the model unless outfitUrls says otherwise), the first and last
// day ([month, day], the visitor's local date) and the everyday parts it covers.
export const SEASONS = {
  christmas: { file: 'SIM_Christmas.glb', from: [12, 1], to: [1, 1], hides: ['SIM_Locks_Crown'] },
};
export const OUTFITS = ['auto', 'none', ...Object.keys(SEASONS)];

/** The outfit whose season `date` falls in, or 'none'. */
export function seasonalOutfit(date = new Date()) {
  const day = (date.getMonth() + 1) * 100 + date.getDate();
  for (const [name, { from, to }] of Object.entries(SEASONS)) {
    const a = from[0] * 100 + from[1];
    const b = to[0] * 100 + to[1];
    if (a <= b ? day >= a && day <= b : day >= a || day <= b) return name;
  }
  return 'none';
}

// Draco-compressed GLBs (SIM_Squirrel_widget.glb, SIM_Christmas.glb) need the decoder; plain GLBs never fetch it.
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

// Materials glTF can't describe well: wet eyes, brushed fleece, glowing HUD.
function dressMaterials(root) {
  const done = new Map();
  const physical = (m, props) => {
    if (!done.has(m)) {
      let p = m;
      if (!m.isMeshPhysicalMaterial) {
        p = new THREE.MeshPhysicalMaterial();
        THREE.MeshStandardMaterial.prototype.copy.call(p, m); // (the physical copy() expects a physical source)
        p.defines = { STANDARD: '', PHYSICAL: '' };
      }
      p.name = m.name;
      done.set(m, Object.assign(p, props));
    }
    return done.get(m);
  };
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    if (/^SIM_Prop/.test(o.name)) o.frustumCulled = false; // props wander far from where they rest
    const name = o.material ? o.material.name : '';
    if (/^M_(Lens|HUD)/.test(name)) o.castShadow = false; // see-through: no shadow
    if (/^M_Beam/.test(name)) {
      // a beam of light: a white core in a blue glow, no shadow
      o.castShadow = o.receiveShadow = false;
      Object.assign(o.material, { transparent: true, opacity: /Glow/.test(name) ? 0.42 : 0.96, depthWrite: false, toneMapped: false, emissiveIntensity: 1 });
      o.material.color.set('#000000');
      o.material.emissive.set(/Glow/.test(name) ? '#45ccff' : '#eefcff');
      o.renderOrder = /Glow/.test(name) ? 60 : 61; // over the fur
    }
    if (/^M_(HUD|Gadget_Prism)/.test(name)) {
      // holograms: light only, in the drawings' cyan; tone mapping would bleach it
      Object.assign(o.material, { emissiveIntensity: name === 'M_Gadget_Prism' ? 0.75 : 1.15, opacity: name === 'M_Gadget_Prism' ? 0.6 : 1, toneMapped: false });
      o.material.color.set('#0b3a46');
      o.material.emissive.set('#49e2ff');
    }
    if (name === 'M_Eye') {
      // glossy eyes: a hard clear-coat so they catch bright, sharp highlights
      o.material = physical(o.material, { roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.6 });
    } else if (name === 'M_Nose') {
      o.material = physical(o.material, { roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.25 });
    } else if (/^M_(Hoodie|Xmas_Cloth)/.test(name)) {
      // brushed cotton: light catches the fuzz where the cloth turns away
      o.material = physical(o.material, { sheen: /Hoodie/.test(name) ? 0.3 : 0.6, sheenRoughness: 0.5, sheenColor: o.material.color.clone().lerp(new THREE.Color(/Hoodie/.test(name) ? '#8fb0e0' : '#ffffff'), 0.35) });
    } else if (/^M_Gadget_(Housing|Bezel)/.test(name)) {
      o.material.envMapIntensity = 2.0; // brushed metal: bright silver and gold, as drawn
    }
  });
}

export async function loadSquirrel(url, {
  fur = {}, onProgress, dracoDecoderPath = DRACO_DECODER_PATH, outfit = 'auto', outfitUrls = {}, date = new Date(),
} = {}) {
  const gltf = await gltfLoader(dracoDecoderPath).loadAsync(url, onProgress);
  const model = gltf.scene;
  model.name = 'SIM_Squirrel';
  dressMaterials(model);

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
  function start(name, { fade = 0.25, then = 'SIM_Idle' } = {}) {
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
    if (e.action === current && after) start(after, { fade: 0.35 });
  });

  const shellFur = new ShellFur(model, fur);
  const life = new Life(model);
  const mover = new Mover(model, { start, actions, currentName: () => (current ? current.getClip().name : null) });

  // ------------------------------------------------------------------ outfits
  let outfitMode = 'none';
  let worn = null; // { name, group, bones }
  let outfitTicket = 0;
  function takeOff() {
    if (!worn) return;
    shellFur.remove(worn.group);
    worn.group.removeFromParent();
    for (const b of worn.bones) b.removeFromParent();
    life.clearChains();
    worn.group.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.dispose();
      if (o.skeleton) o.skeleton.dispose();
      o.material.dispose();
    });
    for (const o of worn.hidden) o.visible = true;
    worn = null;
  }
  /** 'auto' (in season only), 'none' (the everyday squirrel) or an outfit's name. Resolves to what is worn. */
  async function setOutfit(name = 'auto') {
    if (!OUTFITS.includes(name)) throw new Error(`unknown outfit ${name}; use ${OUTFITS.join(', ')}`);
    outfitMode = name;
    const ticket = ++outfitTicket;
    const wanted = name === 'auto' ? seasonalOutfit(date) : name;
    if (wanted === (worn ? worn.name : 'none')) return wanted;
    if (wanted === 'none') {
      takeOff();
      return 'none';
    }
    const src = outfitUrls[wanted] ?? new URL(SEASONS[wanted].file, new URL(url, document.baseURI)).href;
    let extra;
    try {
      extra = (await gltfLoader(dracoDecoderPath).loadAsync(src)).scene;
    } catch (err) {
      console.warn(`SIM Squirrel: outfit "${wanted}" could not be loaded from ${src}`, err);
      return worn ? worn.name : 'none';
    }
    if (ticket !== outfitTicket) return worn ? worn.name : 'none'; // changed again meanwhile
    takeOff();
    dressMaterials(extra);
    extra.updateMatrixWorld(true);
    // put the meshes on the squirrel's own bones; bones only the outfit has (hat tip, scarf ends) come along
    const own = new Map();
    model.traverse((o) => o.isBone && own.set(o.name, o));
    const meshes = [];
    const added = [];
    extra.traverse((o) => o.isSkinnedMesh && meshes.push(o));
    const adopt = (bone) => {
      if (own.has(bone.name)) return own.get(bone.name);
      const parent = adopt(bone.parent);
      const b = new THREE.Bone();
      b.name = bone.name;
      b.position.copy(bone.position);
      b.quaternion.copy(bone.quaternion);
      b.scale.copy(bone.scale);
      b.userData.restDown = new THREE.Vector3(0, -1, 0).applyQuaternion(bone.getWorldQuaternion(new THREE.Quaternion()).invert());
      parent.add(b);
      own.set(b.name, b);
      added.push(b);
      return b;
    };
    const group = new THREE.Group();
    group.name = `SIM_Outfit_${wanted}`;
    for (const mesh of meshes) {
      const bones = mesh.skeleton.bones.map(adopt);
      mesh.removeFromParent();
      mesh.position.set(0, 0, 0);
      mesh.quaternion.identity();
      mesh.scale.set(1, 1, 1);
      mesh.frustumCulled = false;
      group.add(mesh);
      mesh.bind(new THREE.Skeleton(bones, mesh.skeleton.boneInverses), mesh.bindMatrix);
    }
    model.add(group);
    shellFur.add(group);
    const hidden = [];
    model.traverse((o) => SEASONS[wanted].hides.includes(o.name) && hidden.push(o));
    for (const o of hidden) o.visible = false;
    life.addChains(added);
    worn = { name: wanted, group, bones: added, hidden };
    return wanted;
  }

  start('SIM_Idle', { fade: 0 });
  await setOutfit(outfit);

  return {
    model,
    mixer,
    actions,
    fur: shellFur,
    life,
    /** play a clip by name; stops walking */
    play(name, opts) {
      mover.cancel();
      start(name, opts);
    },
    setMouth,
    setOutfit,
    /** the mouth setting ('auto', 'smile' or 'grin') */
    get mouth() {
      return mouthMode;
    },
    /** the outfit setting ('auto', 'none' or a name), and what is worn right now ('none' or a name) */
    get outfit() {
      return outfitMode;
    },
    get wearing() {
      return worn ? worn.name : 'none';
    },
    get current() {
      return current ? current.getClip().name : null;
    },
    get moving() {
      return mover.busy;
    },
    /**
     * Go to (x, z) in the model's parent space. gait: 'auto' waddles on two legs, and scampers on all
     * fours when the target is far, with a stop to look around on the way; or 'walk', 'prowl', 'run'.
     * `face`: where to turn on arrival, an angle or a position to look towards.
     * Resolves to true on arrival, false if something else was asked for before that.
     */
    goTo: (x, z, opts) => mover.goTo(x, z, opts),
    /** turn on the spot towards an angle (radians, 0 = +Z) or a position (Vector3) */
    face: (target) => mover.face(target),
    /** stop where it stands */
    stop() {
      mover.cancel();
      if (current && /Walk|Prowl|Scamper/.test(current.getClip().name)) start('SIM_Idle', { fade: 0.3 });
    },
    /** follow a world position (Vector3, read every frame) with eyes and head; null looks around by itself */
    lookAt(target) {
      life.target = target;
    },
    update(dt) {
      life.restore();
      mixer.update(dt);
      mover.update(dt);
      life.update(dt, current ? current.getClip().name : 'SIM_Idle', mover);
      shellFur.update(dt, life);
    },
  };
}

// ---------------------------------------------------------------------------------------- moving
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

class Mover {
  constructor(model, host) {
    this.model = model;
    this.host = host;
    this.path = [];
    this.speed = 0;
    this.pause = 0;
    this.done = null;
  }

  get busy() {
    return this.path.length > 0;
  }

  goTo(x, z, { gait = 'auto', face = null } = {}) {
    if (gait !== 'auto' && !GAITS[gait]) throw new Error(`unknown gait ${gait}; use auto, ${Object.keys(GAITS).join(', ')}`);
    if (this.done) this.done(false);
    const p = this.model.position;
    const dist = Math.hypot(x - p.x, z - p.z);
    this.path = [];
    if (gait === 'auto' && dist > 1.7) {
      // like the real thing: a dash, freeze and look, another dash, and the last steps upright
      const last = Math.min(0.45, dist * 0.2);
      const run = dist - last;
      const n = Math.max(1, Math.round(run / 2.2));
      for (let i = 1; i <= n; i++) {
        const k = ((run / dist) * (i - (i < n ? 0.15 * Math.random() : 0))) / n;
        this.path.push({ x: p.x + (x - p.x) * k, z: p.z + (z - p.z) * k, gait: 'run', pause: i < n ? 0.5 + 0.5 * Math.random() : 0.25 });
      }
      this.path.push({ x, z, gait: 'walk', pause: 0 });
    } else {
      this.path.push({ x, z, gait: gait === 'auto' ? 'walk' : gait, pause: 0 });
    }
    if (face !== null) this.path.push({ face, pause: 0 });
    this.pause = 0;
    return new Promise((resolve) => (this.done = resolve));
  }

  /** turn on the spot towards an angle (radians, 0 = +Z) or a position (Vector3) */
  face(face) {
    if (this.done) this.done(false);
    this.path = [{ face, pause: 0 }];
    this.pause = 0;
    return new Promise((resolve) => (this.done = resolve));
  }

  _next() {
    this.pause = this.path.shift().pause;
    if (this.path.length) return;
    this.host.start('SIM_Idle', { fade: 0.3 });
    this.cancel(true);
  }

  cancel(arrived = false) {
    this.path = [];
    this.pause = 0;
    const done = this.done;
    this.done = null;
    if (done) done(arrived);
  }

  update(dt) {
    const m = this.model;
    if (!this.path.length) {
      this.speed = 0;
      return;
    }
    if (this.pause > 0) {
      this.speed = 0;
      this.pause -= dt;
      if (this.host.currentName() !== 'SIM_Idle') this.host.start('SIM_Idle', { fade: 0.22 });
      return;
    }
    const goal = this.path[0];
    if (goal.face !== undefined) {
      const f = goal.face;
      const off = wrapAngle((f.isVector3 ? Math.atan2(f.x - m.position.x, f.z - m.position.z) : f) - m.rotation.y);
      this.speed = 0;
      if (Math.abs(off) < 0.05) return this._next();
      if (Math.abs(off) > 0.3 && this.host.currentName() !== 'SIM_Walk') this.host.start('SIM_Walk', { fade: 0.2 }); // little steps round
      m.rotation.y += Math.sign(off) * Math.min(Math.abs(off), Math.min(2.4, 0.5 + 3 * Math.abs(off)) * dt);
      return undefined;
    }
    const G = GAITS[goal.gait];
    const dx = goal.x - m.position.x;
    const dz = goal.z - m.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.02) return this._next();
    if (this.host.currentName() !== G.clip) this.host.start(G.clip, { fade: goal.gait === 'run' ? 0.16 : 0.22 });
    // the model faces +Z: turn towards the goal, and only stride out once it is roughly ahead
    const off = wrapAngle(Math.atan2(dx, dz) - m.rotation.y);
    const near = Math.min(1, dist / 0.12); // steer calmly over the last steps
    m.rotation.y += Math.sign(off) * Math.min(Math.abs(off), G.turn * dt * (0.35 + 0.65 * near));
    const facing = Math.max(0, Math.cos(Math.min(Math.abs(off) * 1.3, Math.PI / 2)));
    const brake = goal.gait === 'run' ? Math.sqrt(2 * 3.2 * dist) : 1e9;
    const want = Math.min(G.speed * G.pace * (0.12 + 0.88 * facing), brake + 0.05);
    this.speed += Math.max(-G.ramp * 1.6 * dt, Math.min(G.ramp * dt, want - this.speed));
    const step = Math.min(dist, this.speed * facing * dt);
    m.position.x += Math.sin(m.rotation.y) * step;
    m.position.z += Math.cos(m.rotation.y) * step;
    const act = this.host.actions[G.clip];
    act.setEffectiveTimeScale(Math.max(0.45, this.speed / G.speed)); // the feet keep pace with the ground
    return undefined;
  }
}

// ---------------------------------------------------------------------------------------- life
// Everything a clip can't know about: where the squirrel is looking, twitches, and the way loose parts
// react to how it moves through the scene. Applied on top of the clip each frame, and taken off again
// before the next one, so clips are never disturbed.
const UP = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _e = new THREE.Euler();

// how far the gaze may take over while a clip plays (clips that act with the head keep it)
const GAZE = { SIM_Idle: 1, SIM_Walk: 0.7, SIM_Prowl: 0.5, SIM_Scamper: 0.25, SIM_Wave: 0.6, SIM_Cheer: 0.3, SIM_SixSeven: 0.5, SIM_Shrug: 0.4, SIM_MiniHeart: 0.4 };

/** a damped spring that chases a target value; semi-implicit, stable at any frame rate */
class Spring {
  constructor(hz, damping) {
    this.w = hz * 2 * Math.PI;
    this.z = damping;
    this.x = 0;
    this.v = 0;
  }

  step(target, dt) {
    const { w, z } = this;
    const f = 1 + 2 * dt * z * w;
    const det = 1 / (f + dt * dt * w * w);
    const x = (f * this.x + dt * this.v + dt * dt * w * w * target) * det;
    this.v = (this.v + dt * w * w * (target - this.x)) * det;
    this.x = x;
    return x;
  }
}

class Life {
  constructor(model) {
    this.model = model;
    this.bones = {};
    model.traverse((o) => o.isBone && (this.bones[o.name] = o));
    this.tail = Object.keys(this.bones).filter((n) => /^tail\d+$/.test(n)).sort().map((n) => this.bones[n]);
    this.saved = new Map();
    this.target = null; // world position to look at, or null
    this.enabled = true;
    this.weight = 0;
    this.yaw = new Spring(1.9, 0.85);
    this.pitch = new Spring(1.9, 0.85);
    this.eyeYaw = new Spring(5, 0.9); // the eyes get there first
    this.eyePitch = new Spring(5, 0.9);
    this.glance = { yaw: 0, pitch: 0, next: 1.5 };
    this.ear = { L: { t: 9, next: 1 }, R: { t: 9, next: 2.2 } };
    this.sniff = { t: 9, next: 1.2 };
    // tail: each bone chases the one before it, so a turn runs down the tail as a wave
    this.tailSway = this.tail.map((_, i) => [new Spring(2.0 - 0.05 * i, 0.3), new Spring(2.1 - 0.05 * i, 0.32)]);
    this.pack = [new Spring(1.5, 0.2), new Spring(1.7, 0.2)]; // a loaded bag: slow, and slow to settle
    this.earLag = new Spring(4, 0.35);
    this.chains = [];
    this.prev = null;
    this.vel = new THREE.Vector3(); // velocity and acceleration in the squirrel's own frame (+z ahead)
    this.acc = new THREE.Vector3();
    this.yawRate = 0;
    this.time = 0;
  }

  _save(bone) {
    if (!this.saved.has(bone)) this.saved.set(bone, { q: bone.quaternion.clone(), p: bone.position.clone(), on: true });
    else {
      const s = this.saved.get(bone);
      if (!s.on) {
        s.q.copy(bone.quaternion);
        s.p.copy(bone.position);
        s.on = true;
      }
    }
  }

  /** put the clip's own pose back (the mixer only writes values that changed) */
  restore() {
    for (const [bone, s] of this.saved) {
      if (!s.on) continue;
      bone.quaternion.copy(s.q);
      bone.position.copy(s.p);
      s.on = false;
    }
  }

  /** turn a bone by a world-space rotation on top of its pose */
  _turn(bone, worldQ) {
    this._save(bone);
    bone.parent.getWorldQuaternion(_q2);
    // local' = P^-1 * R * P * local
    bone.quaternion.premultiply(_q2).premultiply(worldQ).premultiply(_q2.invert());
    bone.updateWorldMatrix(false, true);
  }

  /** a rotation given as pitch (nose down +) and yaw (left +) in the squirrel's frame, as a world one */
  _own(pitch, yaw, roll = 0) {
    _q.setFromEuler(_e.set(pitch, yaw, roll, 'YXZ'));
    this.model.getWorldQuaternion(_q2);
    return new THREE.Quaternion().copy(_q2).multiply(_q).multiply(_q2.clone().invert());
  }

  addChains(bones) {
    // chains of new bones: hat.01 -> hat.02 ...: verlet, gravity and inertia, kept outside the body
    for (const first of bones.filter((b) => !bones.includes(b.parent))) {
      const chain = [];
      for (let b = first; b; b = b.children.find((c) => c.isBone)) {
        const child = b.children.find((c) => c.isBone);
        const axis = child ? child.position.clone() : new THREE.Vector3(0, chain.length ? chain[chain.length - 1].len : 0.05, 0);
        chain.push({ bone: b, len: axis.length(), axis: axis.normalize(), rest: b.quaternion.clone(), cur: null, old: null });
      }
      const cloth = /^scarf/.test(first.name);
      // the hat is thick felt: it follows the head, tips over a little and settles at once; the scarf hangs loose
      this.chains.push({ chain, ...(cloth ? { stiff: 28, drag: 3.2, droop: 1, reach: Infinity } : { stiff: 70, drag: 50, droop: 0.3, reach: 0.07 }) });
    }
  }

  clearChains() {
    this.chains = [];
  }

  _stepChains(dt) {
    for (const c of this.chains) {
      const base = c.chain[0].bone.parent;
      const centre = base.getWorldPosition(new THREE.Vector3());
      for (const n of c.chain) {
        const b = n.bone;
        b.quaternion.copy(n.rest);
        b.updateWorldMatrix(false, false);
        const head = _v.setFromMatrixPosition(b.matrixWorld);
        b.getWorldQuaternion(_q);
        const rest = _v2.copy(n.axis).applyQuaternion(_q);
        const goal = head.clone().addScaledVector(rest, n.len);
        if (!n.cur || n.cur.distanceTo(goal) > 0.5) {
          n.cur = goal.clone();
          n.old = goal.clone();
        }
        // how far the rest pose has tipped from upright decides how much gravity pulls it off that pose
        const steps = Math.max(1, Math.ceil(dt / 0.012));
        const h = dt / steps;
        const upright = this._restDown(n, _q);
        for (let k = 0; k < steps; k++) {
          const v = _v3.copy(n.cur).sub(n.old).multiplyScalar(Math.exp(-c.drag * h));
          n.old.copy(n.cur);
          n.cur.add(v);
          n.cur.addScaledVector(goal.clone().sub(n.cur), Math.min(1, c.stiff * c.stiff * h * h * 0.35));
          n.cur.addScaledVector(upright, 9.8 * c.droop * h * h);
          // stay outside: never closer to the body than the modelled drape
          const out = goal.clone().sub(centre).normalize();
          const inside = n.cur.clone().sub(goal).dot(out);
          if (inside < 0) n.cur.addScaledVector(out, -inside);
          n.cur.sub(head).setLength(n.len).add(head);
          // and never further than `reach` (radians) off its rest direction
          const off = n.cur.clone().sub(goal);
          const max = c.reach * n.len;
          if (off.length() > max) n.cur.copy(goal).add(off.setLength(max));
        }
        const dir = n.cur.clone().sub(head).normalize();
        const swing = new THREE.Quaternion().setFromUnitVectors(rest, dir);
        b.parent.getWorldQuaternion(_q2);
        b.quaternion.copy(_q).premultiply(swing).premultiply(_q2.invert());
        b.updateWorldMatrix(false, false);
      }
    }
  }

  // gravity in the world minus gravity as the drape was modelled (upright): zero when standing straight
  _restDown(n, worldQ) {
    const down = new THREE.Vector3(0, -1, 0);
    const modelled = n.bone.userData.restDown;
    return modelled ? down.sub(modelled.clone().applyQuaternion(worldQ)) : down.multiplyScalar(0.35);
  }

  update(dt, clip, mover) {
    if (!this.enabled || dt <= 0) return;
    const m = this.model;
    const B = this.bones;
    this.time += dt;
    m.updateWorldMatrix(true, true);

    // ---- how the body moves through the scene
    const pos = m.getWorldPosition(new THREE.Vector3());
    const yawNow = _e.setFromQuaternion(m.getWorldQuaternion(_q), 'YXZ').y;
    if (!this.prev) this.prev = { pos: pos.clone(), yaw: yawNow, vel: new THREE.Vector3() };
    const jump = pos.distanceTo(this.prev.pos) > 0.4; // placed somewhere else, not moved there
    const v = jump ? new THREE.Vector3() : pos.clone().sub(this.prev.pos).divideScalar(dt);
    const inv = m.getWorldQuaternion(new THREE.Quaternion()).invert();
    const acc = v.clone().sub(this.prev.vel).divideScalar(dt).applyQuaternion(inv);
    const ease = 1 - Math.exp(-dt * 14);
    this.acc.lerp(jump ? _v.set(0, 0, 0) : acc.clampLength(0, 8), ease);
    this.vel.copy(v).applyQuaternion(inv);
    this.yawRate += (Math.max(-7, Math.min(7, wrapAngle(yawNow - this.prev.yaw) / dt)) - this.yawRate) * ease;
    if (jump) this.yawRate = 0;
    this.prev.pos.copy(pos);
    this.prev.vel.copy(v);
    this.prev.yaw = yawNow;

    // ---- gaze
    const wTarget = GAZE[clip] ?? 0;
    this.weight += (wTarget - this.weight) * (1 - Math.exp(-dt * 5));
    let yaw = 0;
    let pitch = 0;
    if (this.target) {
      B.head.getWorldPosition(_v).y += 0.12;
      const d = _v2.copy(this.target).sub(_v).applyQuaternion(inv);
      yaw = Math.atan2(d.x, d.z);
      pitch = -Math.atan2(d.y, Math.hypot(d.x, d.z));
      if (Math.abs(yaw) > 2.2) yaw = pitch = 0; // behind: don't wring the neck
    } else if (mover.busy) {
      this.glance.next = 0.6;
    } else {
      // look around by itself: quick, bird-like changes with still moments between them
      const g = this.glance;
      g.next -= dt;
      if (g.next <= 0) {
        const home = Math.random() < 0.45;
        g.yaw = home ? 0 : (Math.random() * 2 - 1) * 0.75;
        g.pitch = home ? 0 : -0.16 + Math.random() * 0.3;
        g.next = 1.1 + Math.random() * 2.8;
      }
      yaw = g.yaw;
      pitch = g.pitch;
    }
    const w = this.weight;
    const clampTo = (x, a) => Math.max(-a, Math.min(a, x));
    const hy = this.yaw.step(clampTo(yaw * 0.72, 0.62) * w, dt);
    const hp = this.pitch.step(clampTo(pitch * 0.6, 0.28) * w, dt);
    const ey = this.eyeYaw.step(clampTo(yaw * w - hy, 0.26), dt);
    const ep = this.eyePitch.step(clampTo(pitch * w - hp, 0.16), dt);
    if (Math.abs(hy) + Math.abs(hp) > 1e-4) {
      if (B.neck) this._turn(B.neck, this._own(hp * 0.3, hy * 0.35));
      this._turn(B.head, this._own(hp * 0.7, hy * 0.65, -hy * 0.16));
    }
    if (Math.abs(ey) + Math.abs(ep) > 1e-4) for (const n of ['eyeL', 'eyeR']) if (B[n]) this._turn(B[n], this._own(ep, ey));

    // ---- twitches: ears flick one at a time, the nose sniffs and the whiskers go with it
    const asleep = clip === 'SIM_Sleep';
    const lag = this.earLag.step(clampTo(this.vel.z * 0.22 + this.acc.z * 0.02, 0.45), dt);
    for (const tag of ['L', 'R']) {
      const e = this.ear[tag];
      e.t += dt;
      e.next -= dt;
      if (e.next <= 0) {
        e.t = 0;
        e.twice = Math.random() < 0.4;
        e.next = (asleep ? 4 : 1.6) + Math.random() * 4.5;
      }
      const flick = (t) => (t > 0 && t < 0.2 ? Math.sin((t / 0.2) * Math.PI) ** 2 : 0);
      const k = flick(e.t) + (e.twice ? 0.8 * flick(e.t - 0.24) : 0);
      const ear = B[`ear${tag}`];
      if (ear && (k > 0.001 || Math.abs(lag) > 0.001)) this._turn(ear, this._own(-0.30 * k - lag, (tag === 'L' ? 0.28 : -0.28) * k, 0));
    }
    const s = this.sniff;
    s.t += dt;
    s.next -= dt;
    if (s.next <= 0) {
      s.t = 0;
      s.len = 0.5 + Math.random() * 0.6;
      s.next = (asleep ? 5 : 2) + Math.random() * 4;
    }
    if (s.t < s.len) {
      const k = Math.sin((s.t / s.len) * Math.PI) * (0.5 - 0.5 * Math.cos(s.t * 2 * Math.PI * 7.5));
      if (B.nose) {
        this._save(B.nose);
        B.nose.parent.getWorldQuaternion(_q2).invert();
        B.nose.position.add(_v.copy(UP).multiplyScalar(0.0024 * k).applyQuaternion(_q2));
        B.nose.updateWorldMatrix(false, true);
      }
      if (B.whiskerL) this._turn(B.whiskerL, this._own(0, -0.10 * k, 0.07 * k));
      if (B.whiskerR) this._turn(B.whiskerR, this._own(0, 0.10 * k, -0.07 * k));
    }

    // ---- loose parts follow through
    const n = this.tail.length;
    let ty = clampTo(-this.yawRate * 0.16 - this.acc.x * 0.05, 0.75);
    let tp = clampTo(-this.acc.z * 0.075, 0.5);
    for (let i = 0; i < n; i++) {
      const [sy, sp] = this.tailSway[i];
      ty = sy.step(ty, dt);
      tp = sp.step(tp, dt);
      const share = (0.5 + i / n) / n;
      if (Math.abs(ty) + Math.abs(tp) > 1e-3) this._turn(this.tail[i], this._own(tp * share * 1.6, ty * share * 1.8));
    }
    if (B.backpack) {
      const bp = this.pack[0].step(clampTo(this.acc.z * 0.05, 0.22), dt);
      const br = this.pack[1].step(clampTo(this.yawRate * 0.045 + this.acc.x * 0.03, 0.2), dt);
      if (Math.abs(bp) + Math.abs(br) > 1e-4) this._turn(B.backpack, this._own(Math.max(bp, -0.05), 0, br));
    }
    if (this.chains.length) this._stepChains(Math.min(dt, 0.05));
  }
}

// ------------------------------------------------------------------------------------------ fur
// Tiling 3D noise: xyz bends neighbouring strands together into tufts, w varies their length.
let furNoise = null;
function furNoiseTexture() {
  if (furNoise) return furNoise;
  const N = 32;
  const data = new Uint8Array(N * N * N * 4);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < data.length; i++) data[i] = rnd() * 255;
  furNoise = new THREE.Data3DTexture(data, N, N, N);
  furNoise.format = THREE.RGBAFormat;
  furNoise.wrapS = furNoise.wrapT = furNoise.wrapR = THREE.RepeatWrapping;
  furNoise.minFilter = furNoise.magFilter = THREE.LinearFilter;
  furNoise.needsUpdate = true;
  return furNoise;
}

export class ShellFur {
  // shells: layers drawn now; maxShells: layers built (setShells can go up to this)
  constructor(model, { shells = 28, maxShells = 40, length = 1.0, density = 520, gravity = 0.25, comb = 1.5, rim = 0.4, gloss = 1.0, wind = 0.5 } = {}) {
    this.maxShells = Math.max(1, Math.round(maxShells));
    this.uniforms = {
      uFurScale: { value: length }, // multiplies the groom's lengths
      uDensity: { value: density }, // strands per metre (cell size = 1 / density)
      uGravity: { value: gravity }, // droop of the tips
      uComb: { value: comb }, // how far strands lie over along the comb
      uRim: { value: rim }, // soft glow where the fur turns away from the camera
      uGloss: { value: gloss }, // the sheen that runs across the strands
      uWind: { value: wind }, // breeze in the tips
      uTime: { value: 0 },
      uFurLag: { value: new THREE.Vector3() }, // tips trail behind when the squirrel moves
      uFurNoise: { value: furNoiseTexture() },
    };
    this.lag = [new Spring(3, 0.35), new Spring(3, 0.35), new Spring(3, 0.35)];
    this.layers = []; // [shellIndex] -> meshes
    for (let i = 0; i < this.maxShells; i++) {
      const t = (i + 1) / this.maxShells;
      this.layers.push({ t, mat: this._material(t), meshes: [] });
    }
    this.sources = [];
    this.count = Math.round(shells);
    this.add(model);
  }

  /** grow fur on every skinned mesh under `root` that carries _FURLEN */
  add(root) {
    const found = [];
    root.traverse((o) => {
      if (o.isSkinnedMesh && o.geometry.getAttribute('_furlen') && !this.sources.includes(o)) found.push(o);
    });
    for (const src of found) {
      const g = src.geometry;
      g.setAttribute('furLen', g.getAttribute('_furlen'));
      // models exported before the comb was stored: fur stands up
      g.setAttribute('furDir', g.getAttribute('_furdir') ?? new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 3), 3));
      src.material = this._skin(src.material);
      this.sources.push(src);
    }
    for (const [src, g] of this._bundles(found)) {
      this.layers.forEach((L, i) => {
        const shell = new THREE.SkinnedMesh(g, L.mat);
        shell.bind(src.skeleton, src.bindMatrix);
        shell.name = `${src.name}_fur${i}`;
        shell.frustumCulled = false;
        shell.renderOrder = 1 + i; // after the skin, inner layers before outer ones
        shell.castShadow = false;
        shell.receiveShadow = true;
        shell.userData.furSource = src;
        src.add(shell);
        L.meshes.push(shell);
      });
    }
    this.setShells(this.count);
  }

  // Parts that always show together share one fur mesh, so a layer takes 3 draw calls and not 11.
  // The mouths, and what an outfit hides or brings, keep their own.
  _bundles(found) {
    const alone = new Set(Object.values(SEASONS).flatMap((s) => s.hides));
    const first = found.find((o) => /^SIM_Body/.test(o.name));
    const together = !first ? [] : found.filter((o) => !/_(Smile|Grin)/.test(o.name) && !alone.has(o.name)
      && o.skeleton === first.skeleton && o.bindMatrix.equals(first.bindMatrix));
    if (together.length < 2) return found.map((o) => [o, o.geometry]);
    const need = ['position', 'normal', 'color', 'skinIndex', 'skinWeight', 'furLen', 'furDir'];
    const merged = mergeGeometries(together.map((o) => {
      const g = new THREE.BufferGeometry().setIndex(o.geometry.index);
      for (const n of need) if (o.geometry.getAttribute(n)) g.setAttribute(n, o.geometry.getAttribute(n));
      return g;
    }));
    if (!merged) return found.map((o) => [o, o.geometry]); // the parts do not match: one by one
    return [[first, merged], ...found.filter((o) => !together.includes(o)).map((o) => [o, o.geometry])];
  }

  /** take the fur off the meshes under `root` again */
  remove(root) {
    const gone = new Set();
    root.traverse((o) => this.sources.includes(o) && gone.add(o));
    for (const L of this.layers) {
      L.meshes = L.meshes.filter((m) => {
        if (!gone.has(m.userData.furSource)) return true;
        m.removeFromParent();
        return false;
      });
    }
    this.sources = this.sources.filter((s) => !gone.has(s));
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

  update(dt, life) {
    const u = this.uniforms;
    u.uTime.value = (u.uTime.value + dt) % 1000;
    if (!life) return;
    const lim = (x) => Math.max(-0.55, Math.min(0.55, x));
    u.uFurLag.value.set(
      this.lag[0].step(lim(-life.vel.x * 0.3 - life.yawRate * 0.05), dt),
      this.lag[1].step(0, dt),
      this.lag[2].step(lim(-life.vel.z * 0.35), dt),
    );
  }

  // the skin under the fur: darker where fur grows, as the undercoat lets little light down there
  _skin(base) {
    this.skins ??= new Map();
    if (this.skins.has(base)) return this.skins.get(base);
    const mat = base.clone();
    mat.name = base.name;
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float furLen;\nvarying float vFurLen;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFurLen = furLen;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vFurLen;')
        .replace('#include <color_fragment>', '#include <color_fragment>\nfloat pale = smoothstep(0.20, 0.55, diffuseColor.g);\ndiffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.5), vec3(0.98, 0.92, 0.84), pale), smoothstep(0.0006, 0.005, vFurLen));');
    };
    mat.customProgramCacheKey = () => 'sim-fur-skin-v5';
    this.skins.set(base, mat);
    this.skins.set(mat, mat);
    return mat;
  }

  _material(t) {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.0 });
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
attribute vec3 furDir;
uniform float uShellT;
uniform float uFurScale;
uniform float uGravity;
uniform float uWind;
uniform float uTime;
uniform vec3 uFurLag;
varying float vFurLen;
varying vec3 vFurPos;
varying vec3 vFurT;
varying vec3 vFurDir;
uniform float uComb;`,
        )
        .replace(
          '#include <skinnormal_vertex>',
          `#include <skinnormal_vertex>
vec3 furT = furDir * (0.35 + uShellT) + normalize(normal) * (1.05 - length(furDir) * uShellT);
#ifdef USE_SKINNING
  furT = (skinMatrix * vec4(furT, 0.0)).xyz;
#endif
vFurT = normalMatrix * furT;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
vFurPos = position;
vFurLen = furLen;
vFurDir = furDir;
// a strand rises from the skin, then lies over along the comb; the tips droop, trail and stir
float furH = furLen * uFurScale * uShellT;
float lay = length(furDir);
vec3 blow = uFurLag + uWind * 0.16 * vec3(
  sin(uTime * 1.7 + position.y * 9.0 + position.z * 5.0),
  0.4 * sin(uTime * 2.3 + position.x * 11.0),
  cos(uTime * 1.3 + position.x * 7.0 + position.y * 6.0));
transformed += normalize(normal) * furH * (1.0 - 0.42 * lay * uShellT);
transformed += furDir * furH * uComb * (0.35 + 0.65 * uShellT);
transformed += blow * furH * uShellT;
transformed.y -= uGravity * furH * uShellT;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
precision highp sampler3D;
uniform float uShellT;
uniform float uDensity;
uniform float uRim;
uniform float uGloss;
uniform sampler3D uFurNoise;
varying float vFurLen;
varying vec3 vFurPos;
varying vec3 vFurT;
varying vec3 vFurDir;
vec3 furRnd;
vec4 furTuft;
float furPale;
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
// noise smeared along the comb: streaks, the locks that strands gather into
furTuft = 0.25 * (texture(uFurNoise, vFurPos * 6.5) + texture(uFurNoise, (vFurPos + vFurDir * 0.0055) * 6.5)
  + texture(uFurNoise, (vFurPos + vFurDir * 0.0110) * 6.5) + texture(uFurNoise, (vFurPos - vFurDir * 0.0055) * 6.5));
furTuft = clamp((furTuft - 0.5) * 2.3 + 0.5, 0.0, 1.0);
vec3 fp = vFurPos * uDensity;
float aa = max(length(fwidth(fp)), 1e-4);      // one pixel, in strand cells
fp += (furTuft.xyz - 0.5) * 3.0 * uShellT * uShellT;   // strands lean together into locks
vec3 cell = floor(fp);
furRnd = furHash(cell);
float fine = smoothstep(0.7, 2.0, aa);           // strands too small to tell apart: use their average, no grain
vec3 root = cell + 0.5 + (furRnd - 0.5) * 0.5;
// few strands reach the full length, so the ones below show along their side, not only as tips
float strandLen = mix(0.34 + 0.66 * furRnd.z * furRnd.z, 0.78, fine) * (0.62 + 0.55 * furTuft.w);
float furH = uShellT / min(strandLen, 1.0);    // 0 at the root, 1 at this strand's tip
if (furH > 1.0) discard;
float radius = 0.60 * (1.0 - furH * furH * 0.88);
float strand = 1.0 - smoothstep(radius - aa, radius + aa, length(fp - root));
// strands thinner than a pixel: use their average coverage, so distant fur doesn't sparkle
float coverage = min(3.14159 * radius * radius, 1.0);
float furA = mix(strand, coverage, smoothstep(0.5, 1.7, aa));
furA *= 1.0 - 0.75 * smoothstep(0.6, 1.0, furH);   // tips thin out
if (furA < 0.02) discard;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
float near = 1.0 - smoothstep(0.6, 2.2, aa);   // strand-to-strand differences, only where strands can be seen
// cream fur is kept clean like a plush toy: light passes through pale hair, so its shade is soft and warm,
// and neighbouring strands match. Russet fur keeps its dark roots and lively streaks.
furPale = smoothstep(0.20, 0.55, diffuseColor.g);
float lively = 1.0 - 0.85 * furPale;
diffuseColor.rgb *= mix(mix(vec3(0.46), vec3(0.94, 0.86, 0.76), furPale), vec3(mix(1.24, 1.10, furPale)), smoothstep(0.0, 0.7, uShellT)); // little light reaches the roots
diffuseColor.rgb *= 1.0 + near * lively * (furRnd.x - 0.5) * 0.36;
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.25 + 0.03, near * lively * step(0.86, furRnd.y) * uShellT);
diffuseColor.rgb *= mix(0.72 + 0.56 * furTuft.w, 0.95 + 0.10 * furTuft.w, furPale);                                 // locks: lighter on the crest, darker between
diffuseColor.rgb *= mix(vec3(1.04, 1.14, 1.10), vec3(1.03, 1.05, 1.12), furPale);
diffuseColor.a = sqrt(furA); // coverage x blend = furA`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
normal = normalize(normal + ((furRnd - 0.5) * 0.55 * near + (furTuft.xyz - 0.5) * 0.5) * (1.0 - 0.7 * furPale));  // every strand catches the light its own way`,
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
// light runs across hair as a band, not a spot (Kajiya-Kay): one white glint, one tinted by the hair
#if NUM_DIR_LIGHTS > 0
{
  vec3 T = normalize(vFurT + (furRnd - 0.5) * 0.35 * near);
  vec3 V = normalize(vViewPosition);
  float TV = dot(T, V);
  vec3 L = directionalLights[0].direction;
  float TL = dot(T, L);
  float band = max(sqrt(max(1.0 - TL * TL, 0.0)) * sqrt(max(1.0 - TV * TV, 0.0)) - TL * TV, 0.0);
  float glint = 0.22 * pow(band, 60.0) + 0.55 * pow(band, 14.0) * 0.5;
  reflectedLight.directSpecular += uGloss * uShellT * glint * reflectedLight.directDiffuse * (0.6 + 0.8 * furRnd.y);
}
#endif`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
float furRim = pow(1.0 - clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0), 2.5);
totalEmissiveRadiance += uRim * furRim * (0.2 + 0.8 * uShellT) * diffuseColor.rgb;`,
        );
    };
    mat.customProgramCacheKey = () => 'sim-shell-fur-v6';
    return mat;
  }
}
