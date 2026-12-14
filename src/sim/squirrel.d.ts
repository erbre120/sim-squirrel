// Types for squirrel.js (generated from the Blender project; keep squirrel.js unchanged).
import type * as THREE from 'three';

export type AnimName =
  | 'SIM_Idle' | 'SIM_Wave' | 'SIM_Walk' | 'SIM_Cheer'
  | 'SIM_Think' | 'SIM_Curious' | 'SIM_Point' | 'SIM_Nod' | 'SIM_Shrug' | 'SIM_Shy' | 'SIM_Sleep'
  | 'SIM_SixSeven';
export const ANIMATIONS: readonly AnimName[];

/** 'smile': closed smile (default face); 'grin': the wide open grin; 'auto': grin for SIM_Cheer, smile otherwise. */
export type MouthStyle = 'auto' | 'smile' | 'grin';
export const MOUTHS: readonly MouthStyle[];

/** Ground speed of SIM_Walk in metres per second (move the model at this speed: no foot sliding). */
export const WALK_SPEED: number;
export const DRACO_DECODER_PATH: string;

export interface FurOptions {
  /** fur layers drawn (0 = no fur). Default 24. */
  shells?: number;
  /** fur layers built; setShells() can go up to this. Default 40. */
  maxShells?: number;
  /** multiplies the groomed fur length. Default 1. */
  length?: number;
  /** strands per metre. Default 430. */
  density?: number;
  /** droop of the tips. Default 0.35. */
  gravity?: number;
  /** soft glow where the fur turns away from the camera. Default 0.55. */
  rim?: number;
}

export class ShellFur {
  constructor(model: THREE.Object3D, options?: FurOptions);
  uniforms: {
    uFurScale: { value: number };
    uDensity: { value: number };
    uGravity: { value: number };
    uRim: { value: number };
  };
  count: number;
  maxShells: number;
  setShells(count: number): void;
  set visible(v: boolean);
}

export interface Squirrel {
  /** add this to your scene; 1 unit (metre) tall, stands on y = 0, faces +Z */
  model: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Record<string, THREE.AnimationAction>;
  fur: ShellFur;
  /** cross-fade to an animation; one-shots (Wave, Cheer, Nod...) return to `then` (default SIM_Idle) */
  play(name: AnimName, options?: { fade?: number; then?: AnimName | null }): void;
  /** show the closed smile, the open grin, or pick per animation ('auto', the default) */
  setMouth(style?: MouthStyle): void;
  readonly mouth: MouthStyle;
  readonly current: AnimName | null;
  /** call every frame with the frame time in seconds */
  update(dt: number): void;
}

/** Load the GLB (plain or Draco). The renderer must use { antialias: true } for the soft fur. */
export function loadSquirrel(
  url: string,
  options?: {
    fur?: FurOptions;
    onProgress?: (event: ProgressEvent) => void;
    dracoDecoderPath?: string | null;
  },
): Promise<Squirrel>;
