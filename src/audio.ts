let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  try {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return null;
    if (!audioCtx) audioCtx = new AudioContextClass();
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }
    return audioCtx;
  } catch {
    return null;
  }
}

export function playTone(
  muted: boolean,
  freq = 440,
  dur = 0.08,
  type: OscillatorType = 'triangle',
  vol = 0.05
): void {
  if (muted) return;
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur);
  } catch {
    // Ignore autoplay errors
  }
}

export function playCoinChime(muted: boolean): void {
  if (muted) return;
  playTone(false, 587.33, 0.09, 'triangle', 0.05);
  window.setTimeout(() => playTone(false, 880, 0.14, 'triangle', 0.055), 75);
}

export function playDealChime(muted: boolean): void {
  if (muted) return;
  playTone(false, 523.25, 0.09, 'triangle', 0.05);
  window.setTimeout(() => playTone(false, 659.25, 0.09, 'triangle', 0.05), 70);
  window.setTimeout(() => playTone(false, 783.99, 0.16, 'triangle', 0.06), 140);
}

export function playGavelStrike(muted: boolean): void {
  if (muted) return;
  playTone(false, 190, 0.1, 'square', 0.055);
  window.setTimeout(() => playTone(false, 540, 0.14, 'triangle', 0.06), 95);
}

export function playVictoryFanfare(muted: boolean): void {
  if (muted) return;
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((n, idx) => {
    window.setTimeout(() => playTone(false, n, 0.22, 'triangle', 0.065), idx * 105);
  });
}
