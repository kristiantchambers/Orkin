import { useEffect, useState } from 'react';

export function useMediaQuery(q: string) {
  const [m, setM] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const on = () => setM(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [q]);
  return m;
}

export const useReducedMotion = () => useMediaQuery('(prefers-reduced-motion: reduce)');
export const useIsMobile = () => useMediaQuery('(max-width: 860px)');

export function usePageVisible() {
  const [v, setV] = useState(() => typeof document === 'undefined' || !document.hidden);
  useEffect(() => {
    const on = () => setV(!document.hidden);
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);
  return v;
}

let webglCache: boolean | null = null;
/** Probe once for WebGL support and release the probe context. */
export function hasWebGL(): boolean {
  if (webglCache !== null) return webglCache;
  if (typeof window === 'undefined') return false;
  if (new URLSearchParams(location.search).has('nowebgl')) return (webglCache = false);
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') || c.getContext('webgl')) as WebGLRenderingContext | null;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    webglCache = Boolean(gl);
  } catch {
    webglCache = false;
  }
  return webglCache;
}
