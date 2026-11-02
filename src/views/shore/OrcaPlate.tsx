import { useEffect, useRef } from 'react';
import type { Panorama } from '../../shoreline/panorama/Panorama';

/**
 * The binocular plate's whales, drawn as an illustration (SVG) rather than
 * generated: a surfacing body with its dorsal fin (tall and straight on the
 * adult male, swept on the others), the grey saddle and white eye patch, a lip
 * of white water, a soft broken reflection, and a gouache-edged blow. Placed at
 * the reported position every frame; clearly an artistic impression.
 *
 * Artwork units: 100 = the visible length of a whale (~6 m); waterline at y = 0;
 * head to the right (flipped when the pod travels leftward across the view).
 */
const WHALE_M = 5;

const BODY = 'M -52,0 C -44,-5 -30,-11 -12,-14.5 C 2,-16.5 18,-17.5 30,-15 C 42,-12.5 50,-7 54,0 Z';
const FIN_TALL = 'M -8,-15 C -6,-30 -3,-48 -1,-62 C 1,-63 3,-62.5 4,-61 C 6,-46 9,-30 13,-16.5 Z';
const FIN_SWEPT = 'M -11,-14.5 C -8,-22 -9,-31 -18,-41 C -9,-40 1,-34 9,-16 Z';
const SADDLE = 'M -12,-13.5 C -20,-12.5 -30,-9.5 -38,-4.5 C -30,-5.5 -20,-7.5 -11,-10 Z';
const SHEEN = 'M -40,-8.5 C -26,-13 -6,-16 14,-16.4 C 26,-16 38,-13 47,-7';
const BLOW = 'M 31,-15 C 30,-30 27,-44 21,-58 C 16,-68 20,-80 30,-82 C 38,-86 50,-80 48,-70 C 46,-60 40,-44 37,-15 Z';

export function OrcaPlate({ scene, active }: { scene: Panorama | null; active: boolean }) {
  const groups = useRef<(SVGGElement | null)[]>([]);
  const raf = useRef(0);

  useEffect(() => {
    if (!active || !scene) return;
    const tick = () => {
      const p = scene.podScreen();
      const gs = groups.current;
      for (let i = 0; i < gs.length; i++) {
        const g = gs[i];
        if (!g) continue;
        const w = p?.whales[i];
        if (!p || !w || w.emerge < 0.05) { g.style.opacity = '0'; continue; }
        // across-view metres → pixels
        const x = p.x + w.across * p.pxPerM;
        const y = p.y;
        const sc = (w.size * WHALE_M * p.pxPerM) / 100;
        // head toward the side the pod travels across the view
        const rel = ((w.travel - p.viewYaw + 540) % 360) - 180;
        const flip = rel < 0 ? -1 : 1;
        g.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${(sc * flip).toFixed(3)} ${sc.toFixed(3)})`);
        g.style.opacity = '1';
        const rise = g.querySelector<SVGGElement>('.whale__rise');
        if (rise) rise.setAttribute('transform', `translate(0 ${(3 + (1 - w.emerge) * 26).toFixed(2)})`);   // sits low in the water
        const fin = g.querySelector<SVGPathElement>('.whale__fin');
        if (fin) fin.setAttribute('d', w.tall ? FIN_TALL : FIN_SWEPT);
        const blow = g.querySelector<SVGGElement>('.whale__blow');
        if (blow) {
          const b = w.blow;
          blow.style.opacity = (b > 0 ? Math.min(1, b * 1.6) * 0.92 : 0).toFixed(2);
          blow.setAttribute('transform', `translate(34 -15) scale(${(0.7 + 0.3 * (1 - b)).toFixed(3)} ${(0.5 + 0.5 * (1 - b * 0.6)).toFixed(3)}) translate(-34 15)`);
        }
        const eye = g.querySelector<SVGEllipseElement>('.whale__eye');
        if (eye) eye.style.opacity = w.emerge > 0.6 ? '1' : '0';
        const foam = g.querySelector<SVGGElement>('.whale__foam');
        if (foam) foam.style.opacity = (0.35 + 0.65 * w.emerge).toFixed(2);
      }
      raf.current = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf.current);
  }, [active, scene]);

  if (!active) return null;
  return (
    <svg className="orca-plate" aria-hidden="true">
      <defs>
        {/* gouache: a little irregularity along painted edges */}
        <filter id="gouache" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="0.55" />
        </filter>
        <filter id="blowEdge" x="-30%" y="-30%" width="160%" height="160%">
          <feTurbulence type="fractalNoise" baseFrequency="0.12" numOctaves="2" seed="7" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="5" />
          <feGaussianBlur stdDeviation="0.6" />
        </filter>
        <filter id="ripple" x="-10%" y="-20%" width="120%" height="140%">
          <feTurbulence type="turbulence" baseFrequency="0.02 0.45" numOctaves="1" seed="2" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="6" />
        </filter>
        <clipPath id="above"><rect x="-200" y="-200" width="400" height="200" /></clipPath>
        <clipPath id="below"><rect x="-200" y="0" width="400" height="200" /></clipPath>
        <linearGradient id="blowFill" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.95" />
          <stop offset="0.7" stopColor="#f7f5ef" stopOpacity="0.85" />
          <stop offset="1" stopColor="#efece4" stopOpacity="0.55" />
        </linearGradient>
      </defs>
      {[0, 1, 2, 3, 4].map((i) => (
        <g key={i} ref={(el) => { groups.current[i] = el; }} style={{ opacity: 0 }}>
          {/* reflection: the body flipped, squashed and broken by ripples */}
          <g clipPath="url(#below)" opacity="0.32" filter="url(#ripple)">
            <g transform="scale(1 -0.55)">
              <g className="whale__rise-r">
                <path d={BODY} fill="#0f1216" />
              </g>
            </g>
          </g>
          <g clipPath="url(#above)">
            <g className="whale__rise" filter="url(#gouache)">
              <path className="whale__fin" d={FIN_SWEPT} fill="#101318" />
              <path d={BODY} fill="#14171c" />
              <path d={SADDLE} fill="#8f969e" opacity="0.9" />
              <path d={SHEEN} fill="none" stroke="#c9d2d8" strokeOpacity="0.28" strokeWidth="1.4" strokeLinecap="round" />
              <ellipse className="whale__eye" cx="38" cy="-4.5" rx="8" ry="2.6" transform="rotate(-10 38 -4.5)" fill="#f3f1ea" />
            </g>
          </g>
          {/* white water along the body, a little splash at the head */}
          <g className="whale__foam" filter="url(#gouache)">
            <path d="M -56,0.6 C -40,-1.6 -20,-0.6 0,-1.4 C 20,-2.2 40,-0.8 58,-1.8 C 62,0.4 58,1.8 50,1.6 C 30,2.2 10,1.4 -10,2 C -30,2.6 -46,1.8 -56,0.6 Z" fill="#f4f3ee" opacity="0.85" />
            <path d="M 50,-1.5 C 54,-5 58,-6 61,-3 C 63,-1 60,1 56,0.8 Z" fill="#ffffff" opacity="0.9" />
          </g>
          <g className="whale__blow" style={{ opacity: 0 }} filter="url(#blowEdge)">
            <path d={BLOW} fill="url(#blowFill)" />
          </g>
        </g>
      ))}
    </svg>
  );
}
