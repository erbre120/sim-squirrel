import { useCallback, useEffect, useRef } from 'react';
import type { AnimName, MouthStyle } from '../sim/squirrel.js';
import { createSimMascot, type MascotOptions, type SimMascot } from '../sim/widget.js';
import { MODELS, resolveModelUrl } from '../sim/models';

/**
 * The pop-in greeting mascot (bottom-right corner). Returns greet(message, { anim, duration, mouth }).
 * Nothing loads until the first greet; it stops rendering while hidden.
 */
export function useSimMascot(options: Omit<MascotOptions, 'modelUrl'> = {}) {
  const ready = useRef<Promise<SimMascot | null> | null>(null);
  const optionsRef = useRef(options);

  useEffect(() => {
    let live = true;
    let mascot: SimMascot | null = null;
    ready.current = resolveModelUrl(MODELS.widget).then((modelUrl) => {
      if (!live) return null;
      mascot = createSimMascot({ ...optionsRef.current, modelUrl });
      return mascot;
    });
    return () => {
      live = false;
      mascot?.destroy();
      ready.current = null;
    };
  }, []);

  return useCallback(async (message: string, opts?: { anim?: AnimName; duration?: number; mouth?: MouthStyle }) => {
    const mascot = await ready.current;
    await mascot?.greet(message, opts);
  }, []);
}
