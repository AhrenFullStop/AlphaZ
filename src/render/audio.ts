interface WebkitWindow extends Window {
  webkitAudioContext?: typeof AudioContext;
}

/**
 * Pure Web Audio API procedural sound engine for ALPHA Z.
 * Zero external audio files — mobile/iOS Safari safe unlock, rain ambience bed,
 * and punchy synthesized tactile stealth, combat, horde, and UI effects.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private enabled = true;
  private rainDesired = false;
  private rainGain: GainNode | null = null;
  private rainSource: AudioBufferSourceNode | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.ctx) return this.ctx;

    const AudioCtx = window.AudioContext || (window as WebkitWindow).webkitAudioContext;
    if (!AudioCtx) return null;

    try {
      const ctx = new AudioCtx();
      const master = ctx.createGain();
      master.gain.value = this.enabled ? 0.72 : 0;
      master.connect(ctx.destination);

      this.ctx = ctx;
      this.masterGain = master;
      this.noiseBuffer = this.createNoiseBuffer(ctx, 2.5);

      if (this.rainDesired) {
        this.startRainNodes();
      }
      return ctx;
    } catch {
      return null;
    }
  }

  private createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Pink-ish noise shaping for warmer rain & explosions
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.18) * 1.4));
    }
    return buffer;
  }

  private startRainNodes(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.rainSource) return;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1150;
    bp.Q.value = 0.45;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3400;

    const gain = this.ctx.createGain();
    const now = this.ctx.currentTime;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(this.rainDesired ? 0.095 : 0.0001, now + 0.8);

    src.connect(bp);
    bp.connect(lp);
    lp.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);

    this.rainSource = src;
    this.rainGain = gain;
  }

  /** Safely initializes & unlocks Web Audio on iOS Safari / mobile user gestures. */
  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    try {
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
      // Silent 1-sample buffer tick guarantees iOS Safari unmutes hardware output
      const buf = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // Ignore autoplay errors prior to direct gesture
    }
  }

  public setEnabled(on: boolean): void {
    this.enabled = on;
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(on ? 0.72 : 0, now, 0.04);
    }
  }

  public setRainAmbience(active: boolean): void {
    this.rainDesired = active;
    if (!this.ctx || !this.masterGain) return;

    if (active && !this.rainSource) {
      this.startRainNodes();
      return;
    }

    if (this.rainGain) {
      const now = this.ctx.currentTime;
      this.rainGain.gain.cancelScheduledValues(now);
      this.rainGain.gain.setTargetAtTime(active ? 0.095 : 0.0001, now, 0.25);
    }
  }

  private ready(): { ctx: AudioContext; out: GainNode; now: number } | null {
    if (!this.enabled) return null;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return null;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    return { ctx, out: this.masterGain, now: ctx.currentTime };
  }

  private playTone(opts: {
    type: OscillatorType;
    startFreq: number;
    endFreq?: number;
    duration: number;
    gain: number;
    delay?: number;
    attack?: number;
    filterFreq?: number;
  }): void {
    const r = this.ready();
    if (!r) return;
    const t0 = r.now + (opts.delay ?? 0);
    const t1 = t0 + opts.duration;

    const osc = r.ctx.createOscillator();
    osc.type = opts.type;
    osc.frequency.setValueAtTime(opts.startFreq, t0);
    if (opts.endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), t1);
    }

    const g = r.ctx.createGain();
    const atk = Math.min(opts.attack ?? 0.008, opts.duration * 0.4);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(opts.gain, t0 + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t1);

    if (opts.filterFreq) {
      const filt = r.ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = opts.filterFreq;
      osc.connect(filt);
      filt.connect(g);
    } else {
      osc.connect(g);
    }

    g.connect(r.out);
    osc.start(t0);
    osc.stop(t1 + 0.02);
  }

  private playNoise(opts: {
    duration: number;
    gain: number;
    delay?: number;
    filterType?: BiquadFilterType;
    freqStart: number;
    freqEnd?: number;
    q?: number;
  }): void {
    const r = this.ready();
    if (!r || !this.noiseBuffer) return;
    const t0 = r.now + (opts.delay ?? 0);
    const t1 = t0 + opts.duration;

    const src = r.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const offset = Math.random() * Math.max(0.1, this.noiseBuffer.duration - opts.duration - 0.05);

    const filt = r.ctx.createBiquadFilter();
    filt.type = opts.filterType ?? 'bandpass';
    filt.frequency.setValueAtTime(opts.freqStart, t0);
    if (opts.freqEnd !== undefined) {
      filt.frequency.exponentialRampToValueAtTime(Math.max(40, opts.freqEnd), t1);
    }
    if (opts.q !== undefined) filt.Q.value = opts.q;

    const g = r.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(opts.gain, t0 + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t1);

    src.connect(filt);
    filt.connect(g);
    g.connect(r.out);
    src.start(t0, offset, opts.duration + 0.03);
  }

  /** Crisp tactical UI switch click */
  public playClick(): void {
    this.playTone({
      type: 'triangle',
      startFreq: 980,
      endFreq: 420,
      duration: 0.045,
      gain: 0.16,
      attack: 0.003,
    });
    this.playNoise({
      duration: 0.025,
      gain: 0.08,
      filterType: 'highpass',
      freqStart: 2800,
    });
  }

  /** Alpha Z tactical optic scan ping */
  public playScan(): void {
    this.playTone({
      type: 'sine',
      startFreq: 520,
      endFreq: 1320,
      duration: 0.19,
      gain: 0.15,
    });
    this.playTone({
      type: 'sine',
      startFreq: 1320,
      endFreq: 980,
      duration: 0.18,
      delay: 0.14,
      gain: 0.1,
    });
  }

  /** Pebble toss skittering on rain-slick asphalt */
  public playLure(): void {
    const taps = [
      { delay: 0.0, freq: 1850, gain: 0.18 },
      { delay: 0.09, freq: 2150, gain: 0.13 },
      { delay: 0.16, freq: 2450, gain: 0.08 },
    ];
    for (const tap of taps) {
      this.playTone({
        type: 'triangle',
        startFreq: tap.freq,
        endFreq: tap.freq * 0.52,
        duration: 0.038,
        delay: tap.delay,
        gain: tap.gain,
        attack: 0.002,
      });
      this.playNoise({
        duration: 0.03,
        delay: tap.delay,
        gain: tap.gain * 0.7,
        filterType: 'bandpass',
        freqStart: 3200,
        q: 2.2,
      });
    }
  }

  /** Sharp guard spotted alert / radio danger sting */
  public playAlert(): void {
    this.playTone({
      type: 'sawtooth',
      startFreq: 660,
      endFreq: 880,
      duration: 0.14,
      gain: 0.2,
      filterFreq: 2100,
    });
    this.playTone({
      type: 'sawtooth',
      startFreq: 880,
      endFreq: 720,
      duration: 0.22,
      delay: 0.13,
      gain: 0.22,
      filterFreq: 2200,
    });
    this.playNoise({
      duration: 0.09,
      gain: 0.11,
      filterType: 'bandpass',
      freqStart: 1900,
      q: 3,
    });
  }

  /** Punchy GO-Code tactical execution chirp + sub thud */
  public playGoCode(): void {
    this.playTone({
      type: 'sine',
      startFreq: 135,
      endFreq: 48,
      duration: 0.28,
      gain: 0.36,
      attack: 0.005,
    });
    this.playTone({
      type: 'square',
      startFreq: 740,
      endFreq: 1120,
      duration: 0.085,
      gain: 0.12,
      filterFreq: 2400,
    });
    this.playTone({
      type: 'square',
      startFreq: 1120,
      endFreq: 1480,
      duration: 0.12,
      delay: 0.08,
      gain: 0.14,
      filterFreq: 2600,
    });
  }

  /** Heavy Brute timber barricade smash & splintering planks */
  public playWoodSmash(): void {
    // Low heavy Brute impact thump
    this.playTone({
      type: 'sine',
      startFreq: 120,
      endFreq: 34,
      duration: 0.24,
      gain: 0.42,
      attack: 0.004,
    });
    // Layered splintering wood cracks
    this.playNoise({
      duration: 0.28,
      gain: 0.36,
      filterType: 'bandpass',
      freqStart: 920,
      freqEnd: 280,
      q: 0.9,
    });
    this.playNoise({
      duration: 0.16,
      delay: 0.05,
      gain: 0.26,
      filterType: 'highpass',
      freqStart: 1850,
    });
  }

  /** Security gate metallic latch clank + unlock confirmation chime */
  public playGateUnlock(): void {
    this.playTone({
      type: 'triangle',
      startFreq: 420,
      endFreq: 190,
      duration: 0.09,
      gain: 0.24,
      attack: 0.003,
    });
    this.playNoise({
      duration: 0.18,
      delay: 0.04,
      gain: 0.18,
      filterType: 'bandpass',
      freqStart: 1450,
      freqEnd: 820,
      q: 2.5,
    });
    this.playTone({
      type: 'sine',
      startFreq: 587,
      endFreq: 880,
      duration: 0.22,
      delay: 0.1,
      gain: 0.16,
    });
  }

  /** Haunting violet Screamer sonic shriek with rapid vibrato */
  public playScream(): void {
    const r = this.ready();
    if (!r) return;
    const now = r.now;
    const dur = 0.85;

    const osc = r.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(1480, now + 0.16);
    osc.frequency.exponentialRampToValueAtTime(410, now + dur);

    // Eerie frequency vibrato LFO
    const lfo = r.ctx.createOscillator();
    lfo.frequency.value = 24;
    const lfoGain = r.ctx.createGain();
    lfoGain.gain.value = 48;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    const formant = r.ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(1550, now);
    formant.frequency.exponentialRampToValueAtTime(720, now + dur);
    formant.Q.value = 3.2;

    const g = r.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.32, now + 0.07);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(formant);
    formant.connect(g);
    g.connect(r.out);

    osc.start(now);
    lfo.start(now);
    osc.stop(now + dur + 0.03);
    lfo.stop(now + dur + 0.03);

    // Breath hiss layer
    this.playNoise({
      duration: 0.72,
      gain: 0.18,
      filterType: 'bandpass',
      freqStart: 2200,
      freqEnd: 950,
      q: 1.8,
    });
  }

  /** Visceral bite + emerald infection conversion pulse */
  public playBite(): void {
    this.playNoise({
      duration: 0.12,
      gain: 0.3,
      filterType: 'bandpass',
      freqStart: 1350,
      freqEnd: 420,
      q: 1.4,
    });
    this.playTone({
      type: 'sawtooth',
      startFreq: 185,
      endFreq: 72,
      duration: 0.16,
      gain: 0.24,
      filterFreq: 680,
    });
    // Subtle eerie emerald conversion chime
    this.playTone({
      type: 'sine',
      startFreq: 330,
      endFreq: 495,
      duration: 0.24,
      delay: 0.08,
      gain: 0.14,
    });
  }

  /** Suppressed pistol: tight subsonic "phwt-tck" */
  public playPistol(): void {
    this.playTone({
      type: 'triangle',
      startFreq: 310,
      endFreq: 74,
      duration: 0.085,
      gain: 0.24,
      attack: 0.002,
    });
    this.playNoise({
      duration: 0.09,
      gain: 0.22,
      filterType: 'bandpass',
      freqStart: 2400,
      freqEnd: 780,
      q: 1.2,
    });
    // Mechanical slide snap
    this.playNoise({
      duration: 0.025,
      delay: 0.045,
      gain: 0.12,
      filterType: 'highpass',
      freqStart: 3800,
    });
  }

  /** Booming scavenged shotgun blast + mechanical pump rack */
  public playShotgun(): void {
    this.playTone({
      type: 'sine',
      startFreq: 160,
      endFreq: 32,
      duration: 0.28,
      gain: 0.48,
      attack: 0.002,
    });
    this.playNoise({
      duration: 0.36,
      gain: 0.48,
      filterType: 'lowpass',
      freqStart: 3400,
      freqEnd: 260,
    });
    // Pump action "chk-chk"
    this.playNoise({
      duration: 0.055,
      delay: 0.28,
      gain: 0.14,
      filterType: 'bandpass',
      freqStart: 2600,
      q: 2.5,
    });
    this.playNoise({
      duration: 0.06,
      delay: 0.36,
      gain: 0.16,
      filterType: 'bandpass',
      freqStart: 3100,
      q: 2.8,
    });
  }

  /** Propane tank blast: sub-bass shockwave + roaring debris tail */
  public playExplosion(): void {
    this.playTone({
      type: 'sine',
      startFreq: 110,
      endFreq: 22,
      duration: 0.65,
      gain: 0.56,
      attack: 0.004,
    });
    this.playTone({
      type: 'sawtooth',
      startFreq: 84,
      endFreq: 26,
      duration: 0.45,
      gain: 0.28,
      filterFreq: 320,
    });
    this.playNoise({
      duration: 0.95,
      gain: 0.52,
      filterType: 'lowpass',
      freqStart: 2200,
      freqEnd: 140,
    });
  }

  /** Dark triumphant nocturnal synth chord on Stronghold Cleared */
  public playVictory(): void {
    const notes = [261.63, 329.63, 392.0, 523.25];
    notes.forEach((freq, i) => {
      this.playTone({
        type: 'triangle',
        startFreq: freq,
        duration: 0.72,
        delay: i * 0.11,
        gain: 0.18,
        attack: 0.02,
        filterFreq: 1800,
      });
    });
    this.playTone({
      type: 'sine',
      startFreq: 130.81,
      duration: 1.15,
      delay: 0.1,
      gain: 0.22,
      attack: 0.04,
    });
  }

  /** Somber descending low-brass chord on Defeat / Retreat */
  public playDefeat(): void {
    const notes = [293.66, 261.63, 220.0, 174.61];
    notes.forEach((freq, i) => {
      this.playTone({
        type: 'sawtooth',
        startFreq: freq,
        endFreq: freq * 0.96,
        duration: 0.68,
        delay: i * 0.16,
        gain: 0.14,
        attack: 0.03,
        filterFreq: 680,
      });
    });
  }

  /** Subtle rain-slick bootstep synchronized with FP head-bob trough */
  public playFootstep(crouching = false): void {
    const pitchScale = 0.9 + Math.random() * 0.22;
    this.playNoise({
      duration: crouching ? 0.055 : 0.072,
      gain: crouching ? 0.05 : 0.11,
      filterType: 'lowpass',
      freqStart: (crouching ? 420 : 680) * pitchScale,
      freqEnd: (crouching ? 160 : 210) * pitchScale,
    });
    this.playTone({
      type: 'sine',
      startFreq: (crouching ? 78 : 108) * pitchScale,
      endFreq: 42,
      duration: crouching ? 0.045 : 0.06,
      gain: crouching ? 0.045 : 0.085,
      attack: 0.004,
    });
  }

  /** Crisp tactical headshot chime + helmet crack */
  public playHeadshot(): void {
    this.playTone({
      type: 'triangle',
      startFreq: 1680,
      endFreq: 2420,
      duration: 0.09,
      gain: 0.24,
      attack: 0.002,
    });
    this.playTone({
      type: 'sine',
      startFreq: 2420,
      endFreq: 1960,
      duration: 0.14,
      delay: 0.045,
      gain: 0.16,
      attack: 0.004,
    });
    this.playNoise({
      duration: 0.075,
      gain: 0.26,
      filterType: 'bandpass',
      freqStart: 2800,
      freqEnd: 920,
      q: 1.6,
    });
  }

  /** Distant rolling valley thunder synced with sheet lightning */
  public playThunder(): void {
    const delaySec = 0.55 + Math.random() * 0.7;
    this.playNoise({
      duration: 2.3,
      delay: delaySec,
      gain: 0.22,
      filterType: 'lowpass',
      freqStart: 260,
      freqEnd: 62,
    });
    this.playTone({
      type: 'sine',
      startFreq: 64,
      endFreq: 28,
      duration: 1.8,
      delay: delaySec + 0.08,
      gain: 0.18,
      attack: 0.14,
    });
  }

  /** Low stealth tension double-heartbeat when suspicion climbs */
  public playHeartbeat(intensity = 0.7): void {
    const g = 0.12 * Math.max(0.3, Math.min(1.2, intensity));
    this.playTone({
      type: 'sine',
      startFreq: 66,
      endFreq: 38,
      duration: 0.12,
      gain: g,
      attack: 0.01,
    });
    this.playTone({
      type: 'sine',
      startFreq: 56,
      endFreq: 34,
      duration: 0.14,
      delay: 0.16,
      gain: g * 0.72,
      attack: 0.012,
    });
  }

  /** Guttural undead chorus growl when Go-Codes or Charge fire */
  public playHordeRoar(): void {
    const freqs = [118, 146, 94];
    freqs.forEach((f, idx) => {
      this.playTone({
        type: 'sawtooth',
        startFreq: f,
        endFreq: f * 0.62,
        duration: 0.55 + idx * 0.08,
        delay: idx * 0.06,
        gain: 0.11,
        attack: 0.05,
        filterFreq: 520,
      });
    });
    this.playNoise({
      duration: 0.52,
      delay: 0.04,
      gain: 0.16,
      filterType: 'bandpass',
      freqStart: 780,
      freqEnd: 320,
      q: 1.8,
    });
  }

  /** Subtle brass casing bounce clink after firing */
  public playShellClink(): void {
    this.playTone({
      type: 'sine',
      startFreq: 4200 + Math.random() * 500,
      endFreq: 3400,
      duration: 0.04,
      delay: 0.34,
      gain: 0.06,
      attack: 0.002,
    });
    this.playTone({
      type: 'sine',
      startFreq: 3900 + Math.random() * 450,
      endFreq: 3100,
      duration: 0.032,
      delay: 0.44,
      gain: 0.04,
      attack: 0.002,
    });
  }
}

export const sound = new SoundEngine();
