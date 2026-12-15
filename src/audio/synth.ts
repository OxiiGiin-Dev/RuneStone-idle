/* ============================================================================
 * Procedural sound: every cue is built from oscillators and filtered noise.
 * No audio files. The AudioContext is created on the first user gesture, and
 * nothing here runs unless the interface calls play().
 * ========================================================================== */
export type SoundCategory = 'skilling' | 'combat' | 'fanfare';
export type Sound = 'chop' | 'clink' | 'splash' | 'anvil' | 'vial' | 'hum' | 'dig' | 'coin' | 'sparkle' | 'fanfare' | 'hit' | 'miss' | 'crit' | 'fumble' | 'rumble' | 'heal' | 'ui' | 'tick';
const CATEGORY: Record<Sound, SoundCategory | null> = { chop: 'skilling', clink: 'skilling', splash: 'skilling', anvil: 'skilling', vial: 'skilling', hum: 'skilling', dig: 'skilling', tick: 'skilling',
  hit: 'combat', miss: 'combat', crit: 'combat', fumble: 'combat', heal: 'combat', rumble: 'combat', coin: 'fanfare', sparkle: 'fanfare', fanfare: 'fanfare', ui: null };
/** Politeness: the least time between two plays of the same cue, and the most voices sounding at once. */
const MIN_GAP_MS: Partial<Record<Sound, number>> = { fanfare: 900, sparkle: 500, rumble: 1500, crit: 300, coin: 120 };
const DEFAULT_GAP_MS = 140, MAX_VOICES = 8;

export const mixer = { enabled: true, volume: 0.6, skilling: true, combat: true, fanfare: true };
let ctx: AudioContext | null = null, master: GainNode | null = null, noise: AudioBuffer | null = null, voices = 0;
const last: Partial<Record<Sound, number>> = {};
export const stats = { played: 0, skipped: 0 };
export const audioState = () => (ctx ? ctx.state : 'none');

/** Call from a click or key press. Safe to call any number of times, and before audio exists. */
export function unlock() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      if (!AC) return;
      ctx = new AC(); master = ctx.createGain(); master.connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
      const d = noise.getChannelData(0); let b = 0;
      for (let i = 0; i < d.length; i++) { b = 0.97 * b + 0.03 * (Math.random() * 2 - 1); d[i] = b * 6 + (Math.random() * 2 - 1) * 0.25; }   // pinkish noise
    }
    if (ctx.state === 'suspended') void ctx.resume();
  } catch { ctx = null; }
}

type Wave = OscillatorType;
/** One enveloped oscillator: frequency f0 gliding to f1 over `dur` seconds, starting `at` seconds from now. */
function tone(f0: number, f1: number, dur: number, vol: number, wave: Wave = 'sine', at = 0) {
  const c = ctx!, o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at;
  o.type = wave; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master!); o.start(t); o.stop(t + dur + 0.02);
  voices++; o.onended = () => { voices--; o.disconnect(); g.disconnect(); };
}
/** A burst of filtered noise: splashes, whooshes and impacts. */
function burst(freq: number, q: number, dur: number, vol: number, type: BiquadFilterType = 'bandpass', at = 0, sweepTo = freq) {
  const c = ctx!, src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + at;
  src.buffer = noise; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t); if (sweepTo !== freq) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(master!); src.start(t); src.stop(t + dur + 0.02);
  voices++; src.onended = () => { voices--; src.disconnect(); f.disconnect(); g.disconnect(); };
}
const chord = (notes: number[], step: number, dur: number, vol: number, wave: Wave) => notes.forEach((n, i) => tone(n, n, dur, vol, wave, i * step));

const RECIPES: Record<Sound, () => void> = {
  chop: () => { tone(120, 65, 0.11, 0.5, 'triangle'); burst(900, 1, 0.04, 0.12, 'highpass'); },                 // wood thud with a pitch drop
  clink: () => { tone(1400, 1400, 0.09, 0.16, 'sine'); tone(2100, 2100, 0.06, 0.07, 'square'); },                // pickaxe on stone
  splash: () => { burst(1800, 0.7, 0.22, 0.3, 'bandpass', 0, 500); burst(600, 1.5, 0.12, 0.12, 'lowpass', 0.05); },   // splash, then the line pulling
  anvil: () => { tone(880, 860, 0.18, 0.2, 'triangle'); tone(1760, 1740, 0.1, 0.08, 'sine'); tone(140, 70, 0.07, 0.35, 'triangle'); },
  vial: () => { tone(420, 760, 0.07, 0.14, 'sine'); tone(560, 980, 0.06, 0.1, 'sine', 0.06); },                 // two bubbles
  hum: () => { tone(220, 222, 0.3, 0.1, 'sine'); tone(331, 333, 0.3, 0.06, 'triangle'); },                       // arcane fifth
  dig: () => { burst(400, 0.8, 0.1, 0.3, 'lowpass'); },
  tick: () => tone(1800, 1800, 0.025, 0.03, 'square'),
  coin: () => { tone(2200, 2200, 0.07, 0.14, 'sine'); tone(2900, 2900, 0.12, 0.12, 'sine', 0.07); },
  sparkle: () => chord([523.25, 659.25, 783.99, 987.77], 0.07, 0.22, 0.12, 'sine'),                             // C5 E5 G5 B5
  fanfare: () => { chord([261.63, 329.63, 392, 523.25], 0.11, 0.42, 0.16, 'triangle'); chord([130.81, 164.81, 196, 261.63], 0.11, 0.42, 0.07, 'sawtooth'); tone(523.25, 523.25, 0.7, 0.1, 'sine', 0.44); },
  hit: () => { tone(160, 70, 0.1, 0.5, 'triangle'); burst(700, 0.8, 0.05, 0.2, 'lowpass'); },
  miss: () => burst(2400, 0.6, 0.16, 0.14, 'bandpass', 0, 700),
  crit: () => { tone(90, 40, 0.35, 0.6, 'triangle'); burst(1200, 0.5, 0.12, 0.3, 'bandpass'); chord([392, 523.25, 659.25], 0, 0.5, 0.1, 'triangle'); },
  fumble: () => tone(110, 80, 0.14, 0.3, 'sine'),
  heal: () => { tone(660, 880, 0.14, 0.1, 'sine'); tone(880, 1320, 0.16, 0.07, 'sine', 0.08); },
  rumble: () => { tone(55, 50, 0.9, 0.6, 'sine'); tone(82, 60, 0.7, 0.2, 'triangle'); burst(120, 0.5, 0.6, 0.25, 'lowpass'); },
  ui: () => tone(660, 660, 0.05, 0.08, 'triangle'),
};

/** Play a cue if sound is on, its category is on, the context is running, and the cue is not being spammed. */
export function play(sound: Sound, optIn = true) {
  const cat = CATEGORY[sound];
  if (!optIn || !mixer.enabled || mixer.volume <= 0 || (cat && !mixer[cat]) || !ctx || !master || ctx.state !== 'running') return;
  const now = performance.now(), gap = MIN_GAP_MS[sound] ?? DEFAULT_GAP_MS;
  if (now - (last[sound] ?? -1e9) < gap || voices >= MAX_VOICES) { stats.skipped++; return; }
  last[sound] = now; stats.played++;
  try { master.gain.value = mixer.volume * 0.5; RECIPES[sound](); } catch { /* a failed cue is silence, never an error */ }
}
