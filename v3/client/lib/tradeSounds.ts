// Web Audio API sound synthesis for trade events.
// No audio files — all tones generated in-browser.

let _ctx: AudioContext | null = null;

function ctx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!_ctx || _ctx.state === 'closed') {
    _ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
  }
  if (_ctx.state === 'suspended') _ctx.resume();
  return _ctx;
}

function tone(
  ac: AudioContext,
  freq: number,
  type: OscillatorType,
  startAt: number,
  duration: number,
  gainPeak: number,
  freqEnd?: number,
) {
  const osc  = ac.createOscillator();
  const gain = ac.createGain();
  osc.connect(gain);
  gain.connect(ac.destination);
  osc.type = type;
  osc.frequency.setValueAtTime(freq, startAt);
  if (freqEnd !== undefined)
    osc.frequency.exponentialRampToValueAtTime(freqEnd, startAt + duration);
  gain.gain.setValueAtTime(0, startAt);
  gain.gain.linearRampToValueAtTime(gainPeak, startAt + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.001, startAt + duration);
  osc.start(startAt);
  osc.stop(startAt + duration + 0.01);
}

export type TradeSound = 'placed' | 'win' | 'loss';

export function playTradeSound(type: TradeSound): void {
  const ac = ctx();
  if (!ac) return;
  const now = ac.currentTime;

  if (type === 'placed') {
    // Crisp single beep — neutral confirmation
    tone(ac, 660, 'sine', now, 0.10, 0.28);
  } else if (type === 'win') {
    // Cheerful ascending arpeggio — C5 → E5 → G5
    tone(ac, 523, 'sine', now,          0.14, 0.30);
    tone(ac, 659, 'sine', now + 0.13,   0.14, 0.30);
    tone(ac, 784, 'sine', now + 0.26,   0.22, 0.35);
  } else {
    // Loss — short descending sawtooth thud
    tone(ac, 280, 'sawtooth', now,      0.18, 0.22, 140);
  }
}
