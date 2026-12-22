// SIM Squirrel greeting widget: a small mascot that pops up in the bottom-right corner of any page,
// says something in a speech bubble, waves or cheers, then slides away.
//
//   import { createSimMascot } from './widget.js';
//   const mascot = createSimMascot({ modelUrl: './SIM_Squirrel_widget.glb' });
//   mascot.greet('Hi! Welcome to SIM.', { anim: 'SIM_Wave', duration: 4500 });
//
// Nothing heavy happens until the first greet() (or preload()): then the WebGL canvas is created
// and the model is loaded. While the mascot is hidden, rendering stops completely (no
// requestAnimationFrame), so an idle widget costs no GPU or battery.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadSquirrel } from './squirrel.js';

const CAM_X = 0.38;
// how far the camera slides (metres) so that nothing leaves the frame
const PAN = { SIM_TailFlick: 0.14, SIM_Prowl: -0.14, SIM_Scamper: -0.14 };
// and how far the mascot turns back to the viewer (radians), so the crossed arms can be seen
const FACE = { SIM_Ultra: 0.3 };
const STYLE_ID = 'sim-mascot-style';
const CSS = `
.sim-mascot { position: fixed; right: var(--sim-right); bottom: var(--sim-bottom); width: var(--sim-w);
  height: var(--sim-h); z-index: var(--sim-z); pointer-events: none; font: 14px/1.4 ui-sans-serif, system-ui,
  -apple-system, "Segoe UI", "Noto Sans Thai", sans-serif; }
.sim-mascot__stage { position: absolute; inset: 0; transform: translateY(calc(100% + 24px));
  transition: transform 520ms cubic-bezier(.22, 1.25, .36, 1); }
.sim-mascot.is-shown .sim-mascot__stage { transform: translateY(0); }
.sim-mascot.is-leaving .sim-mascot__stage { transition: transform 420ms cubic-bezier(.55, 0, .75, .2); }
.sim-mascot canvas { display: block; width: 100%; height: 100%; pointer-events: auto; cursor: pointer; }
.sim-mascot.is-beaming canvas { -webkit-mask-image: linear-gradient(90deg, transparent, #000 26%); mask-image: linear-gradient(90deg, transparent, #000 26%); }
.sim-mascot__bubble { position: absolute; right: 50%; bottom: 86%; max-width: min(230px, calc(100vw - 150px)); width: max-content;
  padding: 10px 14px; border-radius: 16px 16px 4px 16px; background: #fff; color: #1d2433;
  box-shadow: 0 8px 28px rgba(20, 30, 60, .18); pointer-events: auto; cursor: pointer;
  opacity: 0; transform: translateY(8px) scale(.92); transform-origin: 100% 100%;
  transition: opacity 220ms ease, transform 260ms cubic-bezier(.22, 1.4, .36, 1); }
.sim-mascot__bubble::after { content: ""; position: absolute; right: -7px; bottom: 6px; border: 8px solid transparent;
  border-left-color: #fff; border-right: 0; }
.sim-mascot.is-talking .sim-mascot__bubble { opacity: 1; transform: none; transition-delay: 260ms; }
@media (prefers-reduced-motion: reduce) {
  .sim-mascot__stage { transform: none; opacity: 0; transition: opacity 200ms linear; }
  .sim-mascot.is-shown .sim-mascot__stage { opacity: 1; }
  .sim-mascot.is-leaving .sim-mascot__stage { transition: opacity 200ms linear; }
  .sim-mascot__bubble { transform: none; }
}`;

function addStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const el = document.createElement('style');
  el.id = STYLE_ID;
  el.textContent = CSS;
  document.head.appendChild(el);
}

// A soft round contact shadow (no shadow maps needed at this size).
function contactShadow() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(30, 25, 40, 0.42)');
  grad.addColorStop(1, 'rgba(30, 25, 40, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.62, 0.42).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, toneMapped: false }),
  );
  mesh.position.y = 0.002;
  return mesh;
}

/**
 * @param {object} [opts]
 * @param {string} [opts.modelUrl]   GLB to load on first use (Draco or plain).
 * @param {number} [opts.width]      canvas size in CSS px (default 220 x 260)
 * @param {number} [opts.height]
 * @param {number} [opts.right]      distance from the viewport's right / bottom edge, px
 * @param {number} [opts.bottom]
 * @param {number} [opts.zIndex]
 * @param {object} [opts.fur]        ShellFur options (default { shells: 14 })
 * @param {string} [opts.outfit]     'auto' (Christmas outfit in season, default), 'christmas' or 'none'
 * @param {object} [opts.outfitUrls] where the outfit files are, if not next to the model: { christmas: url }
 * @param {boolean} [opts.watchPointer] eyes and head follow the mouse over the page (default true)
 * @param {number} [opts.sharpness]  canvas pixels per screen pixel (default 1.5, and never less than 2 per CSS px;
 *                                     it drops by itself on a slow machine)
 * @param {number} [opts.exposure]   overall brightness (default 0.8)
 * @param {number} [opts.turn]       yaw in radians; negative turns the mascot towards the page
 * @param {string} [opts.dracoDecoderPath]
 */
export function createSimMascot({
  modelUrl = './SIM_Squirrel_widget.glb',
  width = 220,
  height = 260,
  right = 12,
  bottom = 0,
  zIndex = 2147483000,
  fur = { shells: 14 },
  outfit = 'auto',
  outfitUrls,
  watchPointer = true,
  sharpness = 1.5,
  exposure = 0.8,
  turn = -0.35,
  dracoDecoderPath,
} = {}) {
  addStyle();
  const root = document.createElement('div');
  root.className = 'sim-mascot';
  root.style.setProperty('--sim-w', `${width}px`);
  root.style.setProperty('--sim-h', `${height}px`);
  root.style.setProperty('--sim-right', `${right}px`);
  root.style.setProperty('--sim-bottom', `${bottom}px`);
  root.style.setProperty('--sim-z', zIndex);
  const stage = document.createElement('div');
  stage.className = 'sim-mascot__stage';
  const bubble = document.createElement('div');
  bubble.className = 'sim-mascot__bubble';
  bubble.setAttribute('role', 'status');
  bubble.setAttribute('aria-live', 'polite');
  stage.appendChild(bubble);
  root.appendChild(stage);
  root.hidden = true; // nothing on the page until the first greet
  document.body.appendChild(root);

  let renderer, scene, camera, sim, loading;
  let raf = 0;
  let shown = false;
  let hideTimer = 0;
  let token = 0; // bumps on every greet/hide so stale timers do nothing
  let pending = null; // resolves the current greet() promise
  const clock = new THREE.Clock(false);

  async function init() {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping; // keeps the fur and hoodie saturated
    renderer.toneMappingExposure = exposure;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.setAttribute('aria-hidden', 'true');
    renderer.domElement.addEventListener('click', () => hide());
    bubble.addEventListener('click', () => hide());
    stage.insertBefore(renderer.domElement, bubble);

    scene = new THREE.Scene(); // no background: the page shows through
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.38;
    pmrem.dispose();
    // warm key, lightly cool fill, near-neutral sky, back rims on the fur and ears
    const aim = new THREE.Object3D();
    aim.position.set(0, 0.5, 0);
    scene.add(aim);
    for (const [color, intensity, x, y, z] of [
      ['#ffdcb8', 2.7, -1.5, 2.6, 2.2],
      ['#e6ebff', 0.55, 2.0, 1.0, 1.6],
      ['#fff0dc', 2.3, 1.0, 2.2, -2.6],
      ['#ffd6b0', 1.4, -1.4, 1.6, -2.2],
    ]) {
      const l = new THREE.DirectionalLight(color, intensity);
      l.position.set(x, y, z);
      l.target = aim;
      scene.add(l);
    }
    scene.add(new THREE.HemisphereLight('#f3f1ee', '#94735c', 0.95));
    scene.add(contactShadow());

    camera = new THREE.PerspectiveCamera(30, width / height, 0.05, 20);
    // framed a little to the right and further back: the big plume tail swings out to the right
    // when the mascot turns towards the page
    camera.position.set(CAM_X, 0.80, 2.75);
    camera.lookAt(0.13, 0.56, 0);

    fitCanvas();
    new ResizeObserver(fitCanvas).observe(renderer.domElement); // the page may give it another size

    sim = await loadSquirrel(modelUrl, { fur: { maxShells: fur.shells ?? 14, ...fur }, dracoDecoderPath, outfit, outfitUrls });
    sim.model.rotation.y = turn;
    scene.add(sim.model);
    renderer.compile(scene, camera); // no shader-compile hitch on the first visible frame
  }

  // Sharpness: the canvas follows its real size on screen (page styles, zoom, another monitor) and draws
  // more pixels than the screen has, so the fine fur and the thin glasses stay crisp. A slow machine
  // drops back step by step, but only as long as that makes it faster.
  let sharp = sharpness;
  let drawn = '';
  function fitCanvas() {
    const el = renderer.domElement;
    const w = el.clientWidth || width;
    const h = el.clientHeight || height;
    const ratio = Math.min(Math.max((window.devicePixelRatio || 1) * sharp, (2 * sharp) / sharpness), 4, 1600 / Math.max(w, h));
    const key = `${w}x${h}@${ratio.toFixed(3)}`;
    if (key === drawn) return;
    drawn = key;
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (raf) renderer.render(scene, camera); // resizing clears the canvas: fill it again at once
  }
  const pace = { frames: 0, time: 0, slow: 0, before: 0, fixed: false, settle: 2 };
  function watchPace(dt) {
    if (dt <= 0 || dt > 0.25) return; // a pause, not a slow frame
    if (pace.settle > 0) {
      pace.settle -= dt; // the first moments are busy with loading and compiling
      return;
    }
    pace.frames++;
    pace.time += dt;
    if (pace.time < 1.5) return;
    const fps = pace.frames / pace.time;
    pace.frames = pace.time = 0;
    if (pace.before && fps < pace.before * 1.15) {
      // fewer pixels did not make it faster (a battery saver's frame limit, a busy page): keep it sharp
      sharp = Math.min(sharpness, sharp + 0.25);
      pace.fixed = true;
    }
    pace.before = 0;
    pace.slow = fps < 26 ? pace.slow + 1 : 0;
    if (pace.slow >= 2 && sharp > 1 && !pace.fixed) {
      sharp = Math.max(1, sharp - 0.25);
      pace.before = fps;
      pace.slow = 1;
    }
    fitCanvas(); // also picks up a change of zoom or monitor
  }

  // where the mouse is, as a point in front of the squirrel
  const pointer = { x: 0, y: 0, at: -1e9 };
  const gaze = new THREE.Vector3();
  const onPointer = (e) => Object.assign(pointer, { x: e.clientX, y: e.clientY, at: performance.now() });
  if (watchPointer) window.addEventListener('pointermove', onPointer, { passive: true });
  function look() {
    if (performance.now() - pointer.at > 3000) return sim.lookAt(null);
    const box = root.getBoundingClientRect();
    const x = (pointer.x - (box.left + box.width / 2)) / box.height;
    const y = (box.top + box.height * 0.42 - pointer.y) / box.height;
    return sim.lookAt(gaze.set(x * 1.1, 0.72 + y * 0.8, 1.5));
  }

  function frame() {
    raf = requestAnimationFrame(frame);
    look();
    const dt = clock.getDelta();
    // follow the poses that reach further to one side
    const ease = 1 - Math.exp(-Math.min(dt, 0.05) * 9);
    camera.position.x += (CAM_X + (PAN[sim.current] ?? 0) - camera.position.x) * ease;
    sim.model.rotation.y += (turn + (FACE[sim.current] ?? 0) - sim.model.rotation.y) * ease;
    watchPace(dt);
    sim.update(Math.min(dt, 0.05));
    renderer.render(scene, camera);
  }
  function startLoop() {
    if (raf || document.hidden) return;
    clock.start();
    pace.settle = 2;
    raf = requestAnimationFrame(frame);
  }
  function stopLoop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    clock.stop();
  }
  const onVisibility = () => (document.hidden ? stopLoop() : shown && startLoop());
  document.addEventListener('visibilitychange', onVisibility);

  function preload() {
    if (!loading) loading = init();
    return loading;
  }

  /**
   * Slide up, show `message`, play `anim` (then idle), and slide away after `duration` ms.
   * `mouth`: 'auto' (default: the open grin for SIM_Cheer, the closed smile otherwise), 'smile' or 'grin'.
   * Calling it again while shown replaces the message and restarts the timer.
   * Resolves when the mascot has gone (or was replaced by a newer greet).
   */
  async function greet(message, { anim = 'SIM_Wave', duration = 4500, mouth = 'auto' } = {}) {
    const my = ++token;
    await preload();
    if (my !== token) return; // a newer greet() or hide() took over while loading
    clearTimeout(hideTimer);
    if (pending) pending();
    bubble.textContent = message ?? '';
    bubble.hidden = !message;
    root.hidden = false;
    root.classList.remove('is-leaving');
    startLoop();
    sim.setMouth(mouth);
    sim.play(anim, { then: 'SIM_Idle' });
    if (!shown) {
      shown = true;
      void root.offsetWidth; // let the hidden state paint so the slide-up transition runs
    }
    root.classList.toggle('is-beaming', anim === 'SIM_Ultra'); // the beam fades out instead of ending at the canvas edge
    root.classList.add('is-shown', 'is-talking');
    return new Promise((resolve) => {
      pending = resolve;
      hideTimer = setTimeout(() => hide(), duration);
    });
  }

  /** Slide away now; rendering stops once it is out of view. */
  function hide() {
    clearTimeout(hideTimer);
    if (!shown) return Promise.resolve();
    const my = ++token;
    root.classList.remove('is-talking', 'is-shown');
    root.classList.add('is-leaving');
    return new Promise((resolve) => {
      const done = () => {
        stage.removeEventListener('transitionend', onEnd);
        if (my !== token) return resolve(); // greeted again meanwhile: keep running
        shown = false;
        root.classList.remove('is-leaving');
        stopLoop();
        root.hidden = true;
        if (pending) pending();
        pending = null;
        resolve();
      };
      const onEnd = (e) => e.target === stage && done();
      stage.addEventListener('transitionend', onEnd);
      setTimeout(done, 700); // in case transitionend doesn't fire (reduced motion, background tab)
    });
  }

  function destroy() {
    token++;
    clearTimeout(hideTimer);
    stopLoop();
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pointermove', onPointer);
    if (renderer) {
      renderer.dispose();
      renderer.forceContextLoss();
    }
    root.remove();
  }

  return {
    greet,
    hide,
    preload,
    destroy,
    element: root,
    get isShown() {
      return shown;
    },
    get isRendering() {
      return raf !== 0;
    },
    get squirrel() {
      return sim; // { model, play, fur, ... } once loaded
    },
  };
}
