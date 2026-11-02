/**
 * Synthetic ambient ocean sound, generated in the browser with Web Audio.
 * It is filtered noise with slow swells — not a recording, and it contains
 * no orca sounds. Started only by an explicit user action.
 */
export interface Ambient {
  stop: () => void;
  setVolume: (v: number) => void;
}

function noiseBuffer(ctx: AudioContext, seconds: number, brown: boolean) {
  const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < d.length; i++) {
    const w = Math.random() * 2 - 1;
    if (brown) {
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5;
    } else d[i] = w;
  }
  return buf;
}

export function startAmbient(volume = 0.5): Ambient {
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  const master = ctx.createGain();
  master.gain.value = 0;
  master.connect(ctx.destination);

  // deep swell
  const deep = ctx.createBufferSource();
  deep.buffer = noiseBuffer(ctx, 6, true);
  deep.loop = true;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 420;
  const swell = ctx.createGain();
  swell.gain.value = 0.6;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.07;
  const lfoDepth = ctx.createGain();
  lfoDepth.gain.value = 0.35;
  lfo.connect(lfoDepth).connect(swell.gain);
  deep.connect(lp).connect(swell).connect(master);

  // soft surface hiss
  const hiss = ctx.createBufferSource();
  hiss.buffer = noiseBuffer(ctx, 4, false);
  hiss.loop = true;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1400;
  bp.Q.value = 0.6;
  const hissGain = ctx.createGain();
  hissGain.gain.value = 0.03;
  const lfo2 = ctx.createOscillator();
  lfo2.frequency.value = 0.05;
  const lfo2Depth = ctx.createGain();
  lfo2Depth.gain.value = 0.02;
  lfo2.connect(lfo2Depth).connect(hissGain.gain);
  hiss.connect(bp).connect(hissGain).connect(master);

  [deep, hiss, lfo, lfo2].forEach((n) => n.start());
  const target = () => 0.4 * volume;
  master.gain.linearRampToValueAtTime(target(), ctx.currentTime + 2);

  return {
    setVolume(v: number) {
      volume = v;
      master.gain.setTargetAtTime(target(), ctx.currentTime, 0.2);
    },
    stop() {
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setTargetAtTime(0, ctx.currentTime, 0.3);
      setTimeout(() => void ctx.close(), 1200);
    },
  };
}
