import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { loadSquirrel, seasonalOutfit, type OutfitName, type Squirrel } from '../sim/squirrel.js';
import { createWorld } from '../sim/scene.js';

type Props = {
  modelUrl: string;
  /** fur layers (0 = off); fewer is faster */
  furShells?: number;
  /** 'auto' = Christmas outfit and snow in season, everyday squirrel and forest otherwise */
  outfit?: OutfitName;
  /** gets the loaded squirrel: call sim.play('SIM_Wave'), sim.goTo(1, 0.5), ... */
  onReady?: (sim: Squirrel) => void;
  className?: string;
};

const RANGE = 3.4; // metres: the squirrel stays in the clearing

/** The squirrel in its forest clearing. Click the ground and it walks there; drag to orbit. */
export default function SquirrelStage({ modelUrl, furShells = 24, outfit = 'auto', onReady, className }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    let sim: Squirrel | null = null;

    // antialias is required: the soft fur edges use MSAA (alpha-to-coverage)
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.toneMapping = THREE.ACESFilmicToneMapping; // keeps the fur and hoodie saturated
    renderer.toneMappingExposure = 0.92;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const winter = (outfit === 'auto' ? seasonalOutfit() : outfit) === 'christmas';
    const world = createWorld(renderer, scene, { winter });

    const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 60);
    camera.position.set(0.75, 0.86, 3.1);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0.08, 0.5, 0);
    controls.enableDamping = true;
    controls.enablePan = false;
    controls.minDistance = 0.7;
    controls.maxDistance = 7;
    controls.maxPolarAngle = Math.PI * 0.51;

    const resize = () => {
      const w = host.clientWidth || 1;
      const h = host.clientHeight || 1;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();

    // click the ground: walk there (a drag only turns the camera)
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let down: [number, number] | null = null;
    const onDown = (e: PointerEvent) => {
      down = [e.clientX, e.clientY];
    };
    const onUp = (e: PointerEvent) => {
      if (!sim || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
      const box = renderer.domElement.getBoundingClientRect();
      ndc.set(((e.clientX - box.left) / box.width) * 2 - 1, -((e.clientY - box.top) / box.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObject(world.ground)[0];
      if (!hit) return;
      const k = Math.min(1, RANGE / Math.max(RANGE, Math.hypot(hit.point.x, hit.point.z)));
      void sim.goTo(hit.point.x * k, hit.point.z * k, { face: camera.position });
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);

    const clock = new THREE.Clock();
    const last = new THREE.Vector3();
    const eased = new THREE.Vector3();
    renderer.setAnimationLoop(() => {
      const dt = Math.min(clock.getDelta(), 0.05);
      if (sim) {
        sim.update(dt);
        eased.lerp(sim.model.position, 1 - Math.exp(-dt * 4)); // the camera strolls along
        const delta = eased.clone().sub(last);
        camera.position.add(delta);
        controls.target.add(delta);
        last.copy(eased);
      }
      controls.update();
      world.update(dt, eased, camera);
      renderer.render(scene, camera);
    });

    loadSquirrel(modelUrl, { fur: { shells: furShells }, outfit })
      .then((loaded) => {
        if (disposed) return;
        sim = loaded;
        scene.add(loaded.model);
        onReadyRef.current?.(loaded);
      })
      .catch((err) => console.error('SIM squirrel failed to load', err));

    return () => {
      disposed = true;
      observer.disconnect();
      renderer.setAnimationLoop(null);
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      controls.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [modelUrl, furShells, outfit]);

  return <div ref={hostRef} className={className} />;
}
