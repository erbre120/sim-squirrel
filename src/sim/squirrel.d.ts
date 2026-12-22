// Types for squirrel.js (generated from the Blender project; keep squirrel.js unchanged).
import type * as THREE from 'three';

export type AnimName =
  | 'SIM_Idle' | 'SIM_Wave' | 'SIM_Walk' | 'SIM_Cheer'
  | 'SIM_Think' | 'SIM_Curious' | 'SIM_Point' | 'SIM_Nod' | 'SIM_Shrug' | 'SIM_Shy' | 'SIM_Sleep'
  | 'SIM_SixSeven' | 'SIM_Prowl' | 'SIM_Scamper'
  | 'SIM_Eat' | 'SIM_Wai' | 'SIM_Ultra' | 'SIM_TailFlick' | 'SIM_MiniHeart';
export const ANIMATIONS: readonly AnimName[];

/** 'smile': closed smile (default face); 'grin': the wide open grin; 'auto': grin for SIM_Cheer, smile otherwise. */
export type MouthStyle = 'auto' | 'smile' | 'grin';
export const MOUTHS: readonly MouthStyle[];

/** Ground speeds of SIM_Walk / SIM_Prowl / SIM_Scamper in metres per second (goTo() uses them for you). */
export const WALK_SPEED: number;
export const PROWL_SPEED: number;
export const SCAMPER_SPEED: number;

/** 'auto': the Christmas outfit from 1 December to 1 January (visitor's date), the everyday squirrel otherwise. */
export type OutfitName = 'auto' | 'none' | 'christmas';
export const OUTFITS: readonly OutfitName[];
export const SEASONS: Record<string, { file: string; from: [number, number]; to: [number, number]; hides: string[] }>;
/** the outfit whose season `date` falls in, or 'none' */
export function seasonalOutfit(date?: Date): Exclude<OutfitName, 'auto'>;

/** 'auto': waddle on two legs, scamper on all fours when it is far; or force one gait. */
export type Gait = 'auto' | 'walk' | 'prowl' | 'run';
export const DRACO_DECODER_PATH: string;

export interface FurOptions {
  /** fur layers drawn (0 = no fur). Default 28. */
  shells?: number;
  /** fur layers built; setShells() can go up to this. Default 40. */
  maxShells?: number;
  /** multiplies the groomed fur length. Default 1. */
  length?: number;
  /** strands per metre. Default 520. */
  density?: number;
  /** droop of the tips. Default 0.25. */
  gravity?: number;
  /** how far strands lie over along the comb. Default 1.5. */
  comb?: number;
  /** soft glow where the fur turns away from the camera. Default 0.4. */
  rim?: number;
  /** the sheen that runs across the strands. Default 1. */
  gloss?: number;
  /** breeze in the tips. Default 0.5. */
  wind?: number;
}

export class ShellFur {
  constructor(model: THREE.Object3D, options?: FurOptions);
  uniforms: {
    uFurScale: { value: number };
    uDensity: { value: number };
    uGravity: { value: number };
    uComb: { value: number };
    uRim: { value: number };
    uGloss: { value: number };
    uWind: { value: number };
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
  /** put on / take off a seasonal outfit; resolves to what is worn ('none' = everyday) */
  setOutfit(name?: OutfitName): Promise<Exclude<OutfitName, 'auto'>>;
  /** the setting, and what is worn right now */
  readonly outfit: OutfitName;
  readonly wearing: Exclude<OutfitName, 'auto'>;
  /**
   * Go to (x, z). `face`: where to turn on arrival (angle or position).
   * Resolves to true on arrival, false if something else was asked for first.
   */
  goTo(x: number, z: number, options?: { gait?: Gait; face?: number | THREE.Vector3 | null }): Promise<boolean>;
  /** turn on the spot towards an angle (radians, 0 = +Z) or a position */
  face(target: number | THREE.Vector3): Promise<boolean>;
  /** stop where it stands */
  stop(): void;
  readonly moving: boolean;
  /** eyes and head follow a world position; null = look around by itself */
  lookAt(target: THREE.Vector3 | null): void;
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
    /** default 'auto' */
    outfit?: OutfitName;
    /** outfit files, if they are not next to the model */
    outfitUrls?: Partial<Record<'christmas', string>>;
    /** the date 'auto' goes by (default today) */
    date?: Date;
  },
): Promise<Squirrel>;
