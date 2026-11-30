/**
 * Phone sensors, only on request: location (to pick the beach you are on and
 * sort beaches by distance) and compass heading (to point you at the whales).
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export type SensorState = 'idle' | 'asking' | 'on' | 'denied' | 'unavailable';

export interface Position { lat: number; lon: number; accuracyM: number; at: number }

export function useGeolocation() {
  const [state, setState] = useState<SensorState>('idle');
  const [pos, setPos] = useState<Position | null>(null);
  const watch = useRef<number | null>(null);
  const start = useCallback(() => {
    if (!('geolocation' in navigator)) { setState('unavailable'); return; }
    setState('asking');
    watch.current = navigator.geolocation.watchPosition(
      (p) => { setPos({ lat: p.coords.latitude, lon: p.coords.longitude, accuracyM: p.coords.accuracy, at: p.timestamp }); setState('on'); },
      (e) => setState(e.code === e.PERMISSION_DENIED ? 'denied' : 'unavailable'),
      { enableHighAccuracy: true, maximumAge: 30_000, timeout: 20_000 },
    );
  }, []);
  const stop = useCallback(() => {
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
    setState('idle');
  }, []);
  useEffect(() => () => { if (watch.current !== null) navigator.geolocation.clearWatch(watch.current); }, []);
  return { state, pos, start, stop };
}

/**
 * Magnetic declination for Puget Sound / the Salish Sea (east, degrees),
 * about +15° in 2026. Used only when the browser gives a magnetic heading.
 */
export const DECLINATION_DEG = 15;

type OrientationEventIOS = DeviceOrientationEvent & { webkitCompassHeading?: number; webkitCompassAccuracy?: number };
type PermissionAPI = { requestPermission?: () => Promise<'granted' | 'denied'> };

/** True-north compass heading of the top of the phone, smoothed. */
export function useCompass() {
  const [state, setState] = useState<SensorState>('idle');
  const [heading, setHeading] = useState<number | null>(null);
  const smooth = useRef<{ x: number; y: number } | null>(null);
  const cleanup = useRef<(() => void) | null>(null);

  const onReading = useCallback((deg: number) => {
    const r = (deg * Math.PI) / 180;
    const s = smooth.current;
    const k = 0.25;
    smooth.current = s ? { x: s.x * (1 - k) + Math.cos(r) * k, y: s.y * (1 - k) + Math.sin(r) * k } : { x: Math.cos(r), y: Math.sin(r) };
    const h = ((Math.atan2(smooth.current.y, smooth.current.x) * 180) / Math.PI + 360) % 360;
    setHeading(h);
    setState('on');
  }, []);

  const start = useCallback(async () => {
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) { setState('unavailable'); return; }
    setState('asking');
    const api = DeviceOrientationEvent as unknown as PermissionAPI;
    if (typeof api.requestPermission === 'function') {
      try {
        if ((await api.requestPermission()) !== 'granted') { setState('denied'); return; }
      } catch { setState('denied'); return; }
    }
    const handler = (e: Event) => {
      const ev = e as OrientationEventIOS;
      if (typeof ev.webkitCompassHeading === 'number' && !Number.isNaN(ev.webkitCompassHeading)) {
        // iOS: magnetic heading, clockwise from north
        onReading((ev.webkitCompassHeading + DECLINATION_DEG + 360) % 360);
      } else if (ev.absolute && typeof ev.alpha === 'number') {
        // Android (deviceorientationabsolute): alpha counter-clockwise from north, true north on most devices
        onReading((360 - ev.alpha) % 360);
      }
    };
    const evName = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
    window.addEventListener(evName, handler, true);
    cleanup.current = () => window.removeEventListener(evName, handler, true);
    // no reading within 3 s: no compass on this device
    window.setTimeout(() => setState((s) => (s === 'asking' ? 'unavailable' : s)), 3000);
  }, [onReading]);

  const stop = useCallback(() => {
    cleanup.current?.();
    cleanup.current = null;
    smooth.current = null;
    setHeading(null);
    setState('idle');
  }, []);
  useEffect(() => () => cleanup.current?.(), []);
  return { state, heading, start, stop };
}
