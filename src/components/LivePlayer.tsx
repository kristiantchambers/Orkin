import { useEffect, useRef, useState } from 'react';
import { livePlaylist, ORCASOUND_LISTEN, type HydrophoneFeed } from '../data/providers/orcasound';
import { color } from '../views/listening/Spectrogram';
import { Icon } from './Icon';

type State = 'idle' | 'loading' | 'playing' | 'error';

/**
 * Plays an Orcasound hydrophone live (HLS) and draws a real spectrogram of
 * what you hear. hls.js is loaded only when you press play (Safari plays HLS
 * natively). Audio is a few seconds behind real time.
 */
export function LivePlayer({ feed, compact }: { feed: HydrophoneFeed; compact?: boolean }) {
  const audio = useRef<HTMLAudioElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<State>('idle');
  const [err, setErr] = useState<string | null>(null);
  const cleanup = useRef<(() => void) | null>(null);

  const stop = () => {
    cleanup.current?.();
    cleanup.current = null;
    setState('idle');
  };
  useEffect(() => () => cleanup.current?.(), []);
  useEffect(() => { stop(); /* switching feeds stops the old one */ }, [feed.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const play = async () => {
    const el = audio.current;
    if (!el) return;
    setState('loading');
    setErr(null);
    try {
      const { url } = await livePlaylist(feed.nodeName);
      let hls: { destroy(): void } | null = null;
      if (el.canPlayType('application/vnd.apple.mpegurl')) {
        el.src = url;
      } else {
        const { default: Hls } = await import('hls.js');
        if (!Hls.isSupported()) throw new Error('This browser cannot play live audio streams.');
        const h = new Hls({ liveSyncDurationCount: 3, enableWorker: true });
        h.loadSource(url);
        h.attachMedia(el);
        h.on(Hls.Events.ERROR, (_e: unknown, data: { fatal?: boolean }) => { if (data.fatal) { setErr('The stream stopped. It may be offline right now.'); stop(); } });
        hls = h;
      }
      await el.play();
      // real-time spectrogram from the audio itself
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ac = new Ctx();
      const src = ac.createMediaElementSource(el);
      const an = ac.createAnalyser();
      an.fftSize = 1024;
      an.smoothingTimeConstant = 0.2;
      src.connect(an);
      an.connect(ac.destination);
      const bins = new Uint8Array(an.frequencyBinCount);
      const cv = canvas.current!;
      const ctx = cv.getContext('2d')!;
      const W = (cv.width = 320), H = (cv.height = 72);
      ctx.fillStyle = '#060e1a';
      ctx.fillRect(0, 0, W, H);
      const col = ctx.createImageData(1, H);
      // orca calls sit mostly at 0.5–12 kHz; show 0–~11 kHz
      const nyquist = ac.sampleRate / 2;
      const maxBin = Math.min(bins.length, Math.floor((11_000 / nyquist) * bins.length));
      let raf = 0;
      const draw = () => {
        an.getByteFrequencyData(bins);
        ctx.drawImage(cv, -1, 0);
        for (let y = 0; y < H; y++) {
          const b = Math.floor(((H - 1 - y) / H) * maxBin);
          const [r, g, bl] = color(Math.pow(bins[b] / 255, 1.3));
          col.data.set([r, g, bl, 255], y * 4);
        }
        ctx.putImageData(col, W - 1, 0);
        raf = requestAnimationFrame(draw);
      };
      draw();
      setState('playing');
      cleanup.current = () => {
        cancelAnimationFrame(raf);
        el.pause();
        hls?.destroy();
        el.removeAttribute('src');
        el.load();
        void ac.close();
      };
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not start the stream.');
      cleanup.current?.();
      setState('error');
    }
  };

  return (
    <div className={`live-player${compact ? ' live-player--compact' : ''}`}>
      <div className="live-player__row">
        <button className={`btn btn--sm${state === 'playing' ? '' : ' btn--primary'}`} onClick={state === 'playing' ? stop : play} disabled={state === 'loading'} aria-pressed={state === 'playing'}>
          <Icon name={state === 'playing' ? 'stop' : 'sound'} size={14} />
          {state === 'playing' ? 'Stop' : state === 'loading' ? 'Connecting…' : `Listen live · ${feed.name}`}
        </button>
        <a className="note" href={`${ORCASOUND_LISTEN}/${feed.slug}`} target="_blank" rel="noopener noreferrer">Orcasound</a>
      </div>
      <canvas ref={canvas} className="live-player__spec" hidden={state !== 'playing'} aria-label={`Live spectrogram of the ${feed.name} hydrophone`} role="img" />
      {state === 'playing' && <p className="note">Live from the {feed.name} hydrophone, a few seconds behind. Calls show as rising and falling bands; clicks as vertical streaks; ships as a steady hum low down.</p>}
      {err && <p className="note" role="alert">{err}</p>}
      <audio ref={audio} crossOrigin="anonymous" preload="none" />
    </div>
  );
}
