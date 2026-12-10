import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadSquirrel, type Squirrel } from '../sim/squirrel.js';

type Props = {
  modelUrl: string;
  /** fur layers (0 = off); fewer is faster */
  furShells?: number;
  /** gets the loaded squirrel: call sim.play('SIM_Wave'), move sim.model, ... */
  onReady?: (sim: Squirrel) => void;
  className?: string;
};

/** A full three.js scene with the squirrel, warm/cool character lighting and orbit controls. */
export default function SquirrelStage({ modelUrl, furShells = 24, onReady, className }: Props) {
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
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping; // keeps the fur and hoodie saturated
    renderer.toneMappingExposure = 0.8;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#dfe3ea');
    scene.fog = new THREE.Fog('#dfe3ea', 7, 16);
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.6;

    // light rig: warm key, lightly cool fill, two back rims; it turns with the camera
    const rig = new THREE.Group();
    const aim = new THREE.Object3D();
    aim.position.set(0, 0.5, 0);
    rig.add(aim);
    scene.add(rig);
    const light = (color: string, intensity: number, x: number, y: number, z: number) => {
      const l = new THREE.DirectionalLight(color, intensity);
      l.position.set(x, y, z);
      l.target = aim;
      rig.add(l);
      return l;
    };
    const key = light('#ffd8b0', 2.8, -1.5, 2.6, 2.2);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = key.shadow.camera.bottom = -1.5;
    key.shadow.camera.right = key.shadow.camera.top = 1.5;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    light('#dfe6ff', 0.8, 2.0, 1.0, 1.6);
    light('#fff0dc', 4.0, 1.0, 2.2, -2.6);
    light('#ffd6b0', 2.5, -1.4, 1.6, -2.2);
    scene.add(new THREE.HemisphereLight('#eef1f6', '#8a6650', 1.2));

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(12, 64).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#eceae6', roughness: 0.95 }),
    );
    floor.receiveShadow = true;
    scene.add(floor);

    const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 50);
    camera.position.set(0.9, 1.05, 3.2);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.55, 0);
    controls.enableDamping = true;
    controls.minDistance = 0.6;
    controls.maxDistance = 9;
    controls.maxPolarAngle = Math.PI * 0.49;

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

    const clock = new THREE.Clock();
    renderer.setAnimationLoop(() => {
      const dt = Math.min(clock.getDelta(), 0.05);
      sim?.update(dt);
      if (sim) rig.position.copy(sim.model.position);
      rig.rotation.y = Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z);
      controls.update();
      renderer.render(scene, camera);
    });

    loadSquirrel(modelUrl, { fur: { shells: furShells } })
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
      controls.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [modelUrl, furShells]);

  return <div ref={hostRef} className={className} />;
}
