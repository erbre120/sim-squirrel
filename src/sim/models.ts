import { useEffect, useState } from 'react';

// The models ship in public/models/ (served at /models/). If the app runs somewhere that
// didn't keep those files (for example after a GitHub import that skips binaries), it falls back
// to CDN_BASE. For a public GitHub repo, jsDelivr serves the same files with CORS:
//   export const CDN_BASE = 'https://cdn.jsdelivr.net/gh/<user>/<repo>@main/public/models/';
export const CDN_BASE = 'https://cdn.jsdelivr.net/gh/erbre120/sim-squirrel@main/public/models/';

export const MODELS = {
  /** full detail, about 10 MB: the 3D stage */
  full: 'SIM_Squirrel.glb',
  /** light version, Draco: the corner widget */
  widget: 'SIM_Squirrel_widget.glb',
  // SIM_Christmas.glb (0.1 MB) sits in the same folder; squirrel.js fetches it by itself, in season only
} as const;

async function isModel(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: 'HEAD' });
    // dev servers answer missing files with index.html, so check the type too
    return res.ok && !(res.headers.get('content-type') ?? '').includes('text/html');
  } catch {
    return false;
  }
}

/** First URL that has the file: local /models/, then CDN_BASE. */
export async function resolveModelUrl(file: string): Promise<string> {
  const local = `${import.meta.env.BASE_URL}models/${file}`;
  if (await isModel(local)) return local;
  if (CDN_BASE) return CDN_BASE + file;
  console.warn(`SIM: ${local} not found; set CDN_BASE in src/sim/models.ts`);
  return local;
}

export function useModelUrl(file: string): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    resolveModelUrl(file).then((u) => live && setUrl(u));
    return () => {
      live = false;
    };
  }, [file]);
  return url;
}
