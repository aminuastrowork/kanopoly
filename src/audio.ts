let audioCtx: AudioContext | null = null;
let cachedNoiseBuffer: AudioBuffer | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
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

function getNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
  try {
    if (cachedNoiseBuffer && cachedNoiseBuffer.sampleRate === ctx.sampleRate) {
      return cachedNoiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 0.25);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    cachedNoiseBuffer = buffer;
    return buffer;
  } catch {
    return null;
  }
}

function scheduleTone(
  ctx: AudioContext,
  startTime: number,
  freq: number,
  dur: number,
  type: OscillatorType = 'triangle',
  vol = 0.05,
  endFreq?: number
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, startTime);
  if (typeof endFreq === 'number' && endFreq > 0) {
    osc.frequency.exponentialRampToValueAtTime(endFreq, startTime + dur);
  }
  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(vol, startTime + Math.min(0.008, dur * 0.25));
  gain.gain.exponentialRampToValueAtTime(0.0008, startTime + dur);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startTime);
  osc.stop(startTime + dur + 0.01);
}

function scheduleNoiseBurst(
  ctx: AudioContext,
  startTime: number,
  dur: number,
  filterFreq: number,
  q: number,
  vol: number
): void {
  const buffer = getNoiseBuffer(ctx);
  if (!buffer) return;
  const source = ctx.createBufferSource();
  source.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(filterFreq, startTime);
  filter.Q.setValueAtTime(q, startTime);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(vol, startTime + Math.min(0.004, dur * 0.25));
  gain.gain.exponentialRampToValueAtTime(0.0008, startTime + dur);

  source.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  source.start(startTime);
  source.stop(startTime + dur + 0.01);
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
    scheduleTone(ctx, ctx.currentTime, freq, dur, type, vol);
  } catch {
    // Ignore autoplay errors
  }
}

/** Tactile UI click for buttons, tabs, and modal controls */
export function playButtonClick(
  muted: boolean,
  variant: 'soft' | 'primary' | 'back' = 'soft'
): void {
  if (muted) return;
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    if (variant === 'primary') {
      scheduleNoiseBurst(ctx, now, 0.022, 2400, 2.2, 0.04);
      scheduleTone(ctx, now, 780, 0.045, 'triangle', 0.042, 460);
      scheduleTone(ctx, now + 0.012, 1180, 0.038, 'sine', 0.024, 920);
    } else if (variant === 'back') {
      scheduleNoiseBurst(ctx, now, 0.018, 1500, 1.8, 0.028);
      scheduleTone(ctx, now, 480, 0.042, 'sine', 0.032, 290);
    } else {
      scheduleNoiseBurst(ctx, now, 0.016, 2000, 2.4, 0.026);
      scheduleTone(ctx, now, 660, 0.032, 'triangle', 0.028, 410);
    }
  } catch {
    // Ignore autoplay errors
  }
}

/** Realistic synthesized tumbling dice rattle + final double-die settle */
export function playDiceRoll(muted: boolean): void {
  if (muted) return;
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    // Shake & tumble impacts (accelerating bursts then decelerating bounces)
    const offsets = [0, 0.048, 0.092, 0.145, 0.205, 0.275, 0.355, 0.45, 0.56];
    offsets.forEach((offset, idx) => {
      const t = now + offset;
      const isFinalBounce = idx >= offsets.length - 2;
      const jitter = (Math.random() - 0.5) * 140;
      const knockFreq = (isFinalBounce ? 360 : 540 + (idx % 3) * 110) + jitter;
      const noiseFreq = (isFinalBounce ? 1400 : 2100 + (idx % 4) * 320) + jitter;
      const amp = isFinalBounce ? 0.07 : 0.045 + (idx < 3 ? 0.012 : 0);

      // Filtered wooden/ivory clack
      scheduleNoiseBurst(ctx, t, isFinalBounce ? 0.038 : 0.026, noiseFreq, 2.8, amp);
      // Resonant wooden body knock
      scheduleTone(ctx, t, knockFreq, isFinalBounce ? 0.055 : 0.034, 'triangle', amp * 0.72, knockFreq * 0.55);
    });
  } catch {
    // Ignore autoplay errors
  }
}

/** Shimmering harmonic sparkle when doubles are rolled */
export function playDiceDoubles(muted: boolean): void {
  if (muted) return;
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    scheduleTone(ctx, now, 659.25, 0.11, 'sine', 0.045);
    scheduleTone(ctx, now + 0.06, 987.77, 0.14, 'triangle', 0.05);
    scheduleTone(ctx, now + 0.12, 1318.51, 0.2, 'sine', 0.048);
  } catch {
    // Ignore autoplay errors
  }
}

/** Soft wooden board piece hop as token steps across spaces */
export function playTokenHop(muted: boolean, stepIndex = 0): void {
  if (muted) return;
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const baseFreq = 260 + Math.min(stepIndex, 10) * 18;
    scheduleTone(ctx, now, baseFreq, 0.042, 'sine', 0.028, baseFreq * 1.32);
    scheduleNoiseBurst(ctx, now, 0.014, 1600, 2.0, 0.016);
  } catch {
    // Ignore autoplay errors
  }
}

/** Celebratory property purchase SFX (cash register clink + deed chord, or Bashi ledger stamp) */
export function playPropertyPurchase(muted: boolean, onBashi = false): void {
  if (muted) return;
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    if (onBashi) {
      // Wooden deed stamp thud + cyan credit chime
      scheduleNoiseBurst(ctx, now, 0.032, 950, 1.8, 0.055);
      scheduleTone(ctx, now, 175, 0.07, 'sine', 0.055, 95);
      scheduleTone(ctx, now + 0.05, 587.33, 0.1, 'triangle', 0.048);
      scheduleTone(ctx, now + 0.12, 739.99, 0.11, 'triangle', 0.05);
      scheduleTone(ctx, now + 0.19, 880.0, 0.22, 'sine', 0.052);
    } else {
      // Warm bass seal + bright ascending Kano market chord + metallic coin register ping
      scheduleTone(ctx, now, 130.81, 0.12, 'sine', 0.05, 110);
      scheduleTone(ctx, now, 523.25, 0.11, 'triangle', 0.052);
      scheduleTone(ctx, now + 0.065, 659.25, 0.11, 'triangle', 0.054);
      scheduleTone(ctx, now + 0.13, 783.99, 0.13, 'triangle', 0.058);
      scheduleTone(ctx, now + 0.195, 1046.5, 0.28, 'triangle', 0.062);
      // Metallic bell shimmer ("ka-ching")
      scheduleTone(ctx, now + 0.195, 2093.0, 0.18, 'sine', 0.028);
      scheduleTone(ctx, now + 0.21, 3135.96, 0.15, 'sine', 0.018);
    }
  } catch {
    // Ignore autoplay errors
  }
}

/** Hammer tap + ascending construction chord when building Shago / Plaza / Tech Campus */
export function playStructureBuild(muted: boolean, level = 1): void {
  if (muted) return;
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const pitchBoost = 1 + (Math.max(1, Math.min(3, level)) - 1) * 0.12;
    scheduleNoiseBurst(ctx, now, 0.028, 1200, 2.0, 0.055);
    scheduleTone(ctx, now, 220 * pitchBoost, 0.06, 'square', 0.032, 150);
    scheduleNoiseBurst(ctx, now + 0.075, 0.026, 1500, 2.2, 0.05);
    scheduleTone(ctx, now + 0.11, 523.25 * pitchBoost, 0.1, 'triangle', 0.048);
    scheduleTone(ctx, now + 0.18, 783.99 * pitchBoost, 0.18, 'triangle', 0.056);
  } catch {
    // Ignore autoplay errors
  }
}

/** Descending coin drop when paying rent or tax */
export function playRentPaid(muted: boolean): void {
  if (muted) return;
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    scheduleTone(ctx, now, 415.3, 0.09, 'triangle', 0.046, 370);
    scheduleTone(ctx, now + 0.085, 311.13, 0.16, 'triangle', 0.05, 255);
  } catch {
    // Ignore autoplay errors
  }
}

export function playCoinChime(muted: boolean): void {
  if (muted) return;
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    scheduleTone(ctx, now, 587.33, 0.09, 'triangle', 0.05);
    scheduleTone(ctx, now + 0.07, 880, 0.16, 'triangle', 0.055);
    scheduleTone(ctx, now + 0.085, 1760, 0.12, 'sine', 0.024);
  } catch {
    // Ignore autoplay errors
  }
}

export function playDealChime(muted: boolean): void {
  if (muted) return;
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    scheduleTone(ctx, now, 523.25, 0.09, 'triangle', 0.05);
    scheduleTone(ctx, now + 0.07, 659.25, 0.09, 'triangle', 0.05);
    scheduleTone(ctx, now + 0.14, 783.99, 0.18, 'triangle', 0.06);
  } catch {
    // Ignore autoplay errors
  }
}

export function playGavelStrike(muted: boolean): void {
  if (muted) return;
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    scheduleNoiseBurst(ctx, now, 0.045, 850, 1.5, 0.075);
    scheduleTone(ctx, now, 190, 0.11, 'square', 0.052, 110);
    scheduleTone(ctx, now + 0.095, 540, 0.16, 'triangle', 0.06);
  } catch {
    // Ignore autoplay errors
  }
}

export function playVictoryFanfare(muted: boolean): void {
  if (muted) return;
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      scheduleTone(ctx, now + idx * 0.105, n, idx === notes.length - 1 ? 0.42 : 0.2, 'triangle', 0.065);
    });
    scheduleTone(ctx, now + 0.315, 1318.51, 0.38, 'sine', 0.036);
  } catch {
    // Ignore autoplay errors
  }
}
