import { useEffect, useRef, useState } from 'react';
import { hasWebGL, usePageVisible, useReducedMotion } from '../hooks/media';
import type { OceanScene } from '../scene/OceanScene';

/**
 * The moonlit sea behind the introduction and the content pages.
 * Lazily loads the Three.js scene; renders a single still frame when
 * inactive, hidden, or when reduced motion is preferred. Without WebGL
 * the CSS sky underneath stands on its own.
 */
export function OceanBackdrop({ active, pod = 3, className = '' }: { active: boolean; pod?: number; className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<OceanScene | null>(null);
  const [webgl] = useState(hasWebGL);
  const [ready, setReady] = useState(false);
  const reduced = useReducedMotion();
  const visible = usePageVisible();

  useEffect(() => {
    const el = host.current;
    if (!el || !webgl) return;
    let cancelled = false;
    let ro: ResizeObserver | null = null;
    import('../scene/OceanScene')
      .then(({ OceanScene }) => {
        if (cancelled) return;
        const lowPower = Math.min(window.innerWidth, window.innerHeight) < 700 || (navigator.hardwareConcurrency ?? 8) <= 4;
        const scene = new OceanScene(el, { pod, lowPower });
        sceneRef.current = scene;
        scene.renderStill();
        ro = new ResizeObserver(() => scene.resize());
        ro.observe(el);
        scene.renderer.domElement.addEventListener('webglcontextlost', (e) => {
          e.preventDefault();
          scene.setRunning(false);
          setReady(false);
        });
        setReady(true);
      })
      .catch(() => setReady(false));
    return () => {
      cancelled = true;
      ro?.disconnect();
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, [webgl, pod]);

  useEffect(() => {
    const s = sceneRef.current;
    if (!s) return;
    const run = active && visible && !reduced;
    s.setRunning(run);
    if (!run) s.renderStill();
  }, [active, visible, reduced, ready]);

  return (
    <div className={`ocean-backdrop${active ? ' is-active' : ''} ${className}`} aria-hidden="true">
      <div className="ocean-backdrop__sky" />
      <div className={`ocean-backdrop__canvas${ready ? ' is-ready' : ''}`} ref={host} />
      <div className="ocean-backdrop__vignette" />
    </div>
  );
}
