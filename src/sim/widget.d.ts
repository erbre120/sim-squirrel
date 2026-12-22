// Types for widget.js (keep widget.js unchanged).
import type { AnimName, FurOptions, MouthStyle, OutfitName, Squirrel } from './squirrel.js';

export interface MascotOptions {
  /** GLB to load on first use (default './SIM_Squirrel_widget.glb') */
  modelUrl?: string;
  /** canvas size in CSS px (default 220 x 260) */
  width?: number;
  height?: number;
  /** distance from the viewport's right / bottom edge in px */
  right?: number;
  bottom?: number;
  zIndex?: number;
  /** default { shells: 14 } */
  fur?: FurOptions;
  /** default 'auto': Christmas outfit in season */
  outfit?: OutfitName;
  outfitUrls?: Partial<Record<'christmas', string>>;
  /** eyes and head follow the mouse over the page (default true) */
  watchPointer?: boolean;
  /** canvas pixels per screen pixel (default 1.5, never less than 2 per CSS px; drops by itself on a slow machine) */
  sharpness?: number;
  /** overall brightness (default 0.8) */
  exposure?: number;
  /** yaw in radians; negative turns the mascot towards the page (default -0.35) */
  turn?: number;
  dracoDecoderPath?: string;
}

export interface SimMascot {
  /** slide up, say `message`, play `anim`, slide away after `duration` ms; resolves when gone */
  greet(message: string, options?: { anim?: AnimName; duration?: number; mouth?: MouthStyle }): Promise<void>;
  hide(): Promise<void>;
  /** create the canvas and load the model now instead of on the first greet */
  preload(): Promise<void>;
  destroy(): void;
  readonly element: HTMLDivElement;
  readonly isShown: boolean;
  readonly isRendering: boolean;
  readonly squirrel: Squirrel | undefined;
}

export function createSimMascot(options?: MascotOptions): SimMascot;
