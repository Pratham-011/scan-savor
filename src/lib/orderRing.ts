/**
 * The ringing sound on the dashboard while an order waits to be accepted.
 * Browsers keep sound off until the person has tapped or clicked the page once,
 * so the first tap anywhere unlocks it (see unlockOrderSound).
 */
type AudioCtor = typeof AudioContext;

let ctx: AudioContext | null = null;
const listeners = new Set<() => void>();

const getContext = () => {
  if (ctx) return ctx;
  const Ctor: AudioCtor | undefined = window.AudioContext || (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext;
  if (!Ctor) return null;
  ctx = new Ctor();
  ctx.onstatechange = () => listeners.forEach((fn) => fn());
  return ctx;
};

/** True when the browser is still holding sound back until the first tap. */
export const isOrderSoundLocked = () => {
  const c = getContext();
  return !!c && c.state !== 'running';
};

export const unlockOrderSound = async () => {
  const c = getContext();
  if (c && c.state !== 'running') await c.resume().catch(() => {});
};

export const onOrderSoundChange = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

/** Vibration with each ring (Android phones; iPhones and laptops ignore it). */
const RING_VIBRATION = [400, 150, 400, 150, 800];

/** One ring: two bright, loud bursts, and the phone vibrates. */
export const ringOnce = () => {
  try { navigator.vibrate?.(RING_VIBRATION); } catch { /* not supported */ }
  const c = getContext();
  if (!c || c.state !== 'running') return;
  const start = c.currentTime;
  const notes = [880, 1175, 880, 1175, 0, 880, 1175, 880, 1175];
  notes.forEach((frequency, i) => {
    if (!frequency) return;
    const t = start + i * 0.15;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'square';
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(t);
    osc.stop(t + 0.14);
  });
};
