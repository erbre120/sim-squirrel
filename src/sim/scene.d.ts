// Types for scene.js (keep scene.js unchanged).
import type * as THREE from 'three';

export interface World {
  /** raycast against this to find where the visitor clicked */
  ground: THREE.Mesh;
  sun: THREE.DirectionalLight;
  rim: THREE.DirectionalLight;
  setWinter(on: boolean): void;
  readonly winter: boolean;
  /** call every frame, after moving the squirrel and the camera */
  update(dt: number, focus: THREE.Vector3, camera: THREE.PerspectiveCamera): void;
}

/** A small forest clearing (snowy with a decorated tree in winter): sky, light, ground, grass, trees. */
export function createWorld(renderer: THREE.WebGLRenderer, scene: THREE.Scene, options?: { winter?: boolean; light?: boolean }): World;
export function groundHeight(x: number, z: number): number;
