import type { ZombieClass } from '../types';

interface WebkitWindow extends Window {
  webkitAudioContext?: typeof AudioContext;
}

/**
 * ALPHA Z 7.0 — Tactile Foley & Atmospheric Web Audio Engine.
 * Features a master DynamicsCompressor, synthesized concrete-courtyard ConvolverNode
 * reverb bus, soft tape/impact saturation, vocal-formant Hero calls, glass shatter,
 * radio squelch, and an adaptive stealth-tension sub-bass drone.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private dryBus: GainNode | null = null;
  private reverbBus: GainNode | null = null;
  private saturator: WaveShaperNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private whiteNoiseBuffer: AudioBuffer | null = null;

  private enabled = true;
  private rainDesired = false;
  private rainGain: GainNode | null = null;
  private rainSource: AudioBufferSourceNode | null = null;

  // Adaptive stealth-tension dark ambient drone
  private tensionGain: GainNode | null = null;
  private tensionFilter: BiquadFilterNode | null = null;
  private tensionStarted = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.ctx) return this.ctx;

    const AudioCtx = window.AudioContext || (window as WebkitWindow).webkitAudioContext;
    if (!AudioCtx) return null;

    try {
      const ctx = new AudioCtx();

      // Master compressor glues gunfire, footsteps, rain & impacts cleanly with zero clipping
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 18;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.16;

      const master = ctx.createGain();
      master.gain.value = this.enabled ? 0.78 : 0;

      const dry = ctx.createGain();
      dry.gain.value = 1.0;

      // Synthesized stereo wet-courtyard impulse response reverb
      const convolver = ctx.createConvolver();
      convolver.buffer = this.createCourtyardIR(ctx, 1.15);
      const revSend = ctx.createGain();
      revSend.gain.value = 0.32;
      const revFilter = ctx.createBiquadFilter();
      revFilter.type = 'lowpass';
      revFilter.frequency.value = 2600;

      // Warm soft-clip waveshaper for punchy impacts & gunfire
      const shaper = ctx.createWaveShaper();
      const curve = new Float32Array(256);
      for (let i = 0; i < 256; i++) {
        const x = (i / 127.5) - 1;
        curve[i] = Math.tanh(x * 1.65);
      }
      shaper.curve = curve;
      shaper.oversample = '2x';

      dry.connect(compressor);
      revSend.connect(convolver);
      convolver.connect(revFilter);
      revFilter.connect(compressor);
      shaper.connect(compressor);
      compressor.connect(master);
      master.connect(ctx.destination);

      this.ctx = ctx;
      this.masterGain = master;
      this.dryBus = dry;
      this.reverbBus = revSend;
      this.saturator = shaper;
      this.noiseBuffer = this.createPinkNoiseBuffer(ctx, 3.0);
      this.whiteNoiseBuffer = this.createWhiteNoiseBuffer(ctx, 1.8);

      if (this.rainDesired) {
        this.startRainNodes();
      }
      return ctx;
    } catch {
      return null;
    }
  }

  private createCourtyardIR(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        const env = Math.pow(1 - t, 2.8);
        const early = i < ctx.sampleRate * 0.04 ? (i % 190 === 0 ? 0.65 : 0.25) : 1.0;
        const raw = (Math.random() * 2 - 1) * env * early;
        lp = lp * 0.55 + raw * 0.45;
        data[i] = lp * 0.55;
      }
    }
    return buffer;
  }

  private createPinkNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.16) * 1.4));
    }
    return buffer;
  }

  private createWhiteNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private startRainNodes(): void {
    if (!this.ctx || !this.dryBus || !this.noiseBuffer || this.rainSource) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1050;
    bp.Q.value = 0.42;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3100;

    const gain = this.ctx.createGain();
    const now = this.ctx.currentTime;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(this.rainDesired ? 0.085 : 0.0001, now + 0.85);

    src.connect(bp);
    bp.connect(lp);
    lp.connect(gain);
    gain.connect(this.dryBus);
    src.start(now);

    this.rainSource = src;
    this.rainGain = gain;
  }

  private ensureTensionDrone(): void {
    if (this.tensionStarted || !this.ctx || !this.dryBus) return;
    this.tensionStarted = true;
    const now = this.ctx.currentTime;

    const oscA = this.ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscA.frequency.value = 46;

    const oscB = this.ctx.createOscillator();
    oscB.type = 'triangle';
    oscB.frequency.value = 46.55;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 110;
    filter.Q.value = 2.4;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(gain);
    gain.connect(this.dryBus);
    oscA.start(now);
    oscB.start(now);

    this.tensionFilter = filter;
    this.tensionGain = gain;
  }

  /** Smoothly adjusts dark stealth-tension sub-bass drone (0 = calm shadow, 1 = hunted). */
  public setTensionLevel(level: number): void {
    if (!this.enabled || !this.ctx || !Number.isFinite(level)) return;
    const clamped = Math.max(0, Math.min(1, level));
    if (clamped > 0.05 && !this.tensionStarted) {
      this.ensureTensionDrone();
    }
    if (!this.tensionGain || !this.tensionFilter) return;
    const now = this.ctx.currentTime;
    const targetGain = clamped > 0.04 ? 0.015 + clamped * 0.075 : 0.0001;
    const targetFreq = 95 + clamped * 230;
    this.tensionGain.gain.setTargetAtTime(targetGain, now, 0.35);
    this.tensionFilter.frequency.setTargetAtTime(targetFreq, now, 0.35);
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      if (ctx.state === 'suspended') void ctx.resume();
      const buf = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // ignore pre-gesture restrictions
    }
  }

  public setEnabled(on: boolean): void {
    this.enabled = on;
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(on ? 0.78 : 0, now, 0.04);
    }
  }

  public setRainAmbience(active: boolean): void {
    this.rainDesired = active;
    if (!this.ctx || !this.dryBus) return;
    if (active && !this.rainSource) {
      this.startRainNodes();
      return;
    }
    if (this.rainGain) {
      const now = this.ctx.currentTime;
      this.rainGain.gain.cancelScheduledValues(now);
      this.rainGain.gain.setTargetAtTime(active ? 0.085 : 0.0001, now, 0.25);
    }
  }

  private ready(): {
    ctx: AudioContext;
    dry: GainNode;
    rev: GainNode;
    sat: WaveShaperNode;
    now: number;
  } | null {
    if (!this.enabled) return null;
    const ctx = this.ensureContext();
    if (!ctx || !this.dryBus || !this.reverbBus || !this.saturator) return null;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    return {
      ctx,
      dry: this.dryBus,
      rev: this.reverbBus,
      sat: this.saturator,
      now: ctx.currentTime,
    };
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
    filterQ?: number;
    filterType?: BiquadFilterType;
    reverb?: number;
    saturate?: boolean;
  }): void {
    const r = this.ready();
    if (!r) return;
    const t0 = r.now + (opts.delay ?? 0);
    const t1 = t0 + opts.duration;

    const osc = r.ctx.createOscillator();
    osc.type = opts.type;
    osc.frequency.setValueAtTime(opts.startFreq, t0);
    if (opts.endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(18, opts.endFreq), t1);
    }

    const g = r.ctx.createGain();
    const atk = Math.min(opts.attack ?? 0.006, opts.duration * 0.35);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(opts.gain, t0 + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t1);

    let tail: AudioNode = osc;
    if (opts.filterFreq) {
      const filt = r.ctx.createBiquadFilter();
      filt.type = opts.filterType ?? 'lowpass';
      filt.frequency.value = opts.filterFreq;
      if (opts.filterQ) filt.Q.value = opts.filterQ;
      tail.connect(filt);
      tail = filt;
    }
    tail.connect(g);
    g.connect(opts.saturate ? r.sat : r.dry);
    if (opts.reverb && opts.reverb > 0) {
      const rg = r.ctx.createGain();
      rg.gain.value = opts.reverb;
      g.connect(rg);
      rg.connect(r.rev);
    }
    osc.start(t0);
    osc.stop(t1 + 0.025);
  }

  private playNoise(opts: {
    duration: number;
    gain: number;
    delay?: number;
    filterType?: BiquadFilterType;
    freqStart: number;
    freqEnd?: number;
    q?: number;
    white?: boolean;
    reverb?: number;
    saturate?: boolean;
  }): void {
    const r = this.ready();
    const buf = opts.white ? this.whiteNoiseBuffer : this.noiseBuffer;
    if (!r || !buf) return;
    const t0 = r.now + (opts.delay ?? 0);
    const t1 = t0 + opts.duration;

    const src = r.ctx.createBufferSource();
    src.buffer = buf;
    const offset = Math.random() * Math.max(0.08, buf.duration - opts.duration - 0.04);

    const filt = r.ctx.createBiquadFilter();
    filt.type = opts.filterType ?? 'bandpass';
    filt.frequency.setValueAtTime(opts.freqStart, t0);
    if (opts.freqEnd !== undefined) {
      filt.frequency.exponentialRampToValueAtTime(Math.max(40, opts.freqEnd), t1);
    }
    if (opts.q !== undefined) filt.Q.value = opts.q;

    const g = r.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(opts.gain, t0 + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t1);

    src.connect(filt);
    filt.connect(g);
    g.connect(opts.saturate ? r.sat : r.dry);
    if (opts.reverb && opts.reverb > 0) {
      const rg = r.ctx.createGain();
      rg.gain.value = opts.reverb;
      g.connect(rg);
      rg.connect(r.rev);
    }
    src.start(t0, offset, opts.duration + 0.03);
  }

  /** Mechanical military switch tactile click (no cheap synth beep) */
  public playClick(): void {
    this.playNoise({
      duration: 0.024,
      gain: 0.16,
      white: true,
      filterType: 'bandpass',
      freqStart: 2900,
      freqEnd: 1100,
      q: 2.2,
    });
    this.playTone({
      type: 'triangle',
      startFreq: 420,
      endFreq: 165,
      duration: 0.032,
      gain: 0.12,
      attack: 0.002,
    });
  }

  /** Subtle analog sonar/optic scan sweep */
  public playScan(): void {
    this.playNoise({
      duration: 0.14,
      gain: 0.09,
      filterType: 'bandpass',
      freqStart: 1200,
      freqEnd: 2800,
      q: 4.5,
      reverb: 0.45,
    });
    this.playTone({
      type: 'sine',
      startFreq: 440,
      endFreq: 880,
      duration: 0.22,
      gain: 0.11,
      reverb: 0.55,
    });
  }

  /** Pebble toss skittering sharply on wet asphalt */
  public playLure(): void {
    const bounces = [
      { delay: 0.0, freq: 2400, gain: 0.22 },
      { delay: 0.085, freq: 2800, gain: 0.15 },
      { delay: 0.15, freq: 3100, gain: 0.09 },
    ];
    for (const b of bounces) {
      this.playNoise({
        duration: 0.028,
        delay: b.delay,
        gain: b.gain,
        white: true,
        filterType: 'bandpass',
        freqStart: b.freq,
        freqEnd: b.freq * 0.55,
        q: 3.5,
        reverb: 0.35,
      });
      this.playTone({
        type: 'triangle',
        startFreq: b.freq * 0.55,
        endFreq: b.freq * 0.25,
        duration: 0.024,
        delay: b.delay,
        gain: b.gain * 0.55,
        attack: 0.002,
      });
    }
  }

  /** Authentic VHF military walkie-talkie static squelch */
  public playRadioSquelch(): void {
    this.playNoise({
      duration: 0.085,
      gain: 0.18,
      white: true,
      filterType: 'bandpass',
      freqStart: 2200,
      freqEnd: 1650,
      q: 3.2,
      reverb: 0.2,
    });
    this.playTone({
      type: 'sine',
      startFreq: 1480,
      endFreq: 1440,
      duration: 0.042,
      delay: 0.065,
      gain: 0.075,
    });
  }

  /** Tense metallic horror-stealth sting when spotted */
  public playAlert(): void {
    this.playTone({
      type: 'sawtooth',
      startFreq: 138,
      endFreq: 110,
      duration: 0.34,
      gain: 0.22,
      filterFreq: 720,
      filterQ: 3.2,
      reverb: 0.6,
      saturate: true,
    });
    this.playNoise({
      duration: 0.14,
      gain: 0.2,
      white: true,
      filterType: 'bandpass',
      freqStart: 1950,
      freqEnd: 880,
      q: 4.0,
      reverb: 0.45,
    });
  }

  /** Heavy sub-bass tactical Go-Code drop + radio chirp */
  public playGoCode(): void {
    this.playTone({
      type: 'sine',
      startFreq: 118,
      endFreq: 38,
      duration: 0.34,
      gain: 0.44,
      attack: 0.003,
      saturate: true,
      reverb: 0.5,
    });
    this.playRadioSquelch();
  }

  /** Distinct vocal-formant / mechanical signature call per Zombie Hero! */
  public playHeroCall(zClass: ZombieClass): void {
    const r = this.ready();
    if (!r) return;
    if (zClass === 'brute') {
      // Earth-shaking sub-bellow
      this.playTone({
        type: 'sawtooth',
        startFreq: 86,
        endFreq: 42,
        duration: 0.65,
        gain: 0.34,
        filterType: 'bandpass',
        filterFreq: 260,
        filterQ: 2.8,
        saturate: true,
        reverb: 0.65,
      });
      this.playNoise({
        duration: 0.55,
        gain: 0.22,
        filterType: 'bandpass',
        freqStart: 420,
        freqEnd: 180,
        q: 2.0,
        reverb: 0.55,
      });
    } else if (zClass === 'crawler') {
      // Raspy wet vent hiss
      this.playNoise({
        duration: 0.42,
        gain: 0.22,
        white: true,
        filterType: 'bandpass',
        freqStart: 2600,
        freqEnd: 920,
        q: 3.8,
        reverb: 0.45,
      });
      this.playTone({
        type: 'sawtooth',
        startFreq: 240,
        endFreq: 145,
        duration: 0.32,
        gain: 0.11,
        filterFreq: 640,
      });
    } else if (zClass === 'skittish') {
      // Rapid electric EMP crackle + nervous chitter
      for (let i = 0; i < 3; i++) {
        this.playNoise({
          duration: 0.055,
          delay: i * 0.07,
          gain: 0.18,
          white: true,
          filterType: 'highpass',
          freqStart: 3200 + i * 400,
          reverb: 0.3,
        });
      }
      this.playTone({
        type: 'triangle',
        startFreq: 760,
        endFreq: 420,
        duration: 0.18,
        gain: 0.1,
        filterFreq: 1500,
      });
    } else if (zClass === 'kamikaze') {
      // Unstable bubbling pressure hiss + ominous fuse tick
      this.playNoise({
        duration: 0.45,
        gain: 0.24,
        filterType: 'bandpass',
        freqStart: 1450,
        freqEnd: 3100,
        q: 2.4,
        reverb: 0.4,
      });
      for (let i = 0; i < 4; i++) {
        this.playTone({
          type: 'square',
          startFreq: 1200 + i * 160,
          duration: 0.032,
          delay: i * 0.095,
          gain: 0.08,
          filterFreq: 2400,
        });
      }
    } else {
      // Hound feral low snarl
      this.playTone({
        type: 'sawtooth',
        startFreq: 155,
        endFreq: 88,
        duration: 0.38,
        gain: 0.22,
        filterType: 'bandpass',
        filterFreq: 480,
        filterQ: 2.5,
        saturate: true,
        reverb: 0.45,
      });
      this.playNoise({
        duration: 0.34,
        gain: 0.16,
        filterType: 'bandpass',
        freqStart: 950,
        freqEnd: 420,
        q: 1.8,
      });
    }
  }

  /** Shattering glass yard lamp bulb + electrical arc fizz! */
  public playGlassShatter(): void {
    const shards = [0, 0.028, 0.062, 0.11, 0.16];
    for (const d of shards) {
      this.playNoise({
        duration: 0.045,
        delay: d,
        gain: 0.2 - d * 0.6,
        white: true,
        filterType: 'highpass',
        freqStart: 3400 + Math.random() * 2400,
        reverb: 0.45,
      });
      this.playTone({
        type: 'triangle',
        startFreq: 2900 + Math.random() * 1800,
        endFreq: 1400,
        duration: 0.038,
        delay: d,
        gain: 0.08,
      });
    }
    // Brief electrical short-circuit pop
    this.playNoise({
      duration: 0.18,
      delay: 0.03,
      gain: 0.16,
      white: true,
      filterType: 'bandpass',
      freqStart: 1650,
      freqEnd: 520,
      q: 3.5,
    });
  }

  /** Heavy timber & rebar smash */
  public playWoodSmash(): void {
    this.playTone({
      type: 'sine',
      startFreq: 112,
      endFreq: 28,
      duration: 0.28,
      gain: 0.48,
      attack: 0.003,
      saturate: true,
      reverb: 0.55,
    });
    this.playNoise({
      duration: 0.32,
      gain: 0.42,
      filterType: 'bandpass',
      freqStart: 880,
      freqEnd: 240,
      q: 0.85,
      saturate: true,
      reverb: 0.5,
    });
    this.playNoise({
      duration: 0.18,
      delay: 0.055,
      gain: 0.28,
      white: true,
      filterType: 'highpass',
      freqStart: 1950,
      reverb: 0.4,
    });
  }

  /** Heavy steel latch clank & sliding bolt */
  public playGateUnlock(): void {
    this.playNoise({
      duration: 0.09,
      gain: 0.28,
      white: true,
      filterType: 'bandpass',
      freqStart: 1750,
      freqEnd: 740,
      q: 3.6,
      reverb: 0.4,
    });
    this.playTone({
      type: 'triangle',
      startFreq: 320,
      endFreq: 145,
      duration: 0.12,
      gain: 0.24,
      saturate: true,
    });
    this.playNoise({
      duration: 0.16,
      delay: 0.09,
      gain: 0.2,
      filterType: 'bandpass',
      freqStart: 920,
      freqEnd: 460,
      q: 2.2,
      reverb: 0.45,
    });
  }

  /** Haunting formant shriek */
  public playScream(): void {
    this.playHeroCall('skittish');
    this.playHeroCall('normie');
  }

  /** Visceral wet crunch bite + guttural snarl */
  public playBite(): void {
    // 1. Wet bone/flesh tear burst
    this.playNoise({
      duration: 0.11,
      gain: 0.36,
      white: true,
      filterType: 'bandpass',
      freqStart: 1650,
      freqEnd: 420,
      q: 1.5,
      saturate: true,
    });
    this.playNoise({
      duration: 0.08,
      delay: 0.055,
      gain: 0.28,
      filterType: 'bandpass',
      freqStart: 920,
      freqEnd: 310,
      q: 2.0,
    });
    // 2. Low feral vocal grunt + sub-bass impact punch
    this.playTone({
      type: 'sawtooth',
      startFreq: 165,
      endFreq: 68,
      duration: 0.18,
      gain: 0.24,
      filterType: 'bandpass',
      filterFreq: 420,
      filterQ: 2.2,
      saturate: true,
      reverb: 0.3,
    });
    this.playTone({
      type: 'sine',
      startFreq: 124,
      endFreq: 36,
      duration: 0.16,
      gain: 0.36,
      attack: 0.002,
      saturate: true,
    });
  }

  /** Suppressed tactical pistol: punchy sub-thump + baffle hiss + crisp mechanical slide */
  public playPistol(): void {
    // Pneumatic suppressor gas puff
    this.playNoise({
      duration: 0.085,
      gain: 0.3,
      white: true,
      filterType: 'bandpass',
      freqStart: 2250,
      freqEnd: 620,
      q: 1.15,
      saturate: true,
      reverb: 0.42,
    });
    // Low subsonic chamber punch
    this.playTone({
      type: 'sine',
      startFreq: 215,
      endFreq: 52,
      duration: 0.08,
      gain: 0.32,
      attack: 0.002,
      saturate: true,
    });
    // Crisp metallic slide cycling snap
    this.playNoise({
      duration: 0.026,
      delay: 0.04,
      gain: 0.17,
      white: true,
      filterType: 'highpass',
      freqStart: 3900,
    });
  }

  /** Heavy scavenged pump shotgun: chest-rattling boom + courtyard echo + pump rack */
  public playShotgun(): void {
    this.playTone({
      type: 'sine',
      startFreq: 145,
      endFreq: 26,
      duration: 0.32,
      gain: 0.56,
      attack: 0.002,
      saturate: true,
      reverb: 0.72,
    });
    this.playNoise({
      duration: 0.38,
      gain: 0.54,
      white: true,
      filterType: 'lowpass',
      freqStart: 3800,
      freqEnd: 220,
      saturate: true,
      reverb: 0.75,
    });
    // Two-stage metal pump rack "chk-clack"
    this.playNoise({
      duration: 0.055,
      delay: 0.29,
      gain: 0.18,
      white: true,
      filterType: 'bandpass',
      freqStart: 2500,
      q: 2.8,
    });
    this.playNoise({
      duration: 0.06,
      delay: 0.38,
      gain: 0.2,
      white: true,
      filterType: 'bandpass',
      freqStart: 3200,
      q: 3.1,
    });
  }

  /** Massive propane/C4 blast with shockwave & falling debris */
  public playExplosion(): void {
    this.playTone({
      type: 'sine',
      startFreq: 96,
      endFreq: 20,
      duration: 0.78,
      gain: 0.62,
      attack: 0.003,
      saturate: true,
      reverb: 0.85,
    });
    this.playNoise({
      duration: 1.05,
      gain: 0.58,
      filterType: 'lowpass',
      freqStart: 2600,
      freqEnd: 120,
      saturate: true,
      reverb: 0.8,
    });
    // Debris rattle tail
    for (let i = 0; i < 4; i++) {
      this.playNoise({
        duration: 0.08,
        delay: 0.25 + i * 0.14,
        gain: 0.14 - i * 0.025,
        white: true,
        filterType: 'bandpass',
        freqStart: 1800 - i * 250,
        q: 2.2,
        reverb: 0.45,
      });
    }
  }

  /** Atmospheric Hero Rescue / Unlock cinematic chord */
  public playHeroUnlock(): void {
    this.playTone({
      type: 'sine',
      startFreq: 82.41,
      endFreq: 55,
      duration: 1.1,
      gain: 0.34,
      attack: 0.03,
      reverb: 0.75,
    });
    const notes = [220, 277.18, 329.63, 440];
    notes.forEach((f, i) => {
      this.playTone({
        type: 'triangle',
        startFreq: f,
        duration: 0.82,
        delay: 0.08 + i * 0.09,
        gain: 0.15,
        attack: 0.03,
        filterFreq: 1600,
        reverb: 0.7,
      });
    });
  }

  /** Dark cinematic outpost capture swell */
  public playVictory(): void {
    this.playHeroUnlock();
  }

  /** Heavy somber low-brass fall on Defeat */
  public playDefeat(): void {
    const notes = [196, 174.61, 146.83, 110];
    notes.forEach((freq, i) => {
      this.playTone({
        type: 'sawtooth',
        startFreq: freq,
        endFreq: freq * 0.94,
        duration: 0.72,
        delay: i * 0.17,
        gain: 0.14,
        attack: 0.04,
        filterFreq: 520,
        reverb: 0.65,
      });
    });
  }

  /** Gritty rain-slick asphalt & gravel bootstep */
  public playFootstep(crouching = false): void {
    const p = 0.88 + Math.random() * 0.24;
    this.playNoise({
      duration: crouching ? 0.05 : 0.075,
      gain: crouching ? 0.055 : 0.13,
      filterType: 'bandpass',
      freqStart: (crouching ? 480 : 840) * p,
      freqEnd: 210 * p,
      q: 1.1,
      reverb: crouching ? 0.12 : 0.25,
    });
    // Crisp wet gravel crunch layer
    this.playNoise({
      duration: crouching ? 0.036 : 0.055,
      delay: 0.012,
      gain: crouching ? 0.025 : 0.06,
      white: true,
      filterType: 'highpass',
      freqStart: 2400 * p,
      freqEnd: 1400 * p,
      q: 0.8,
    });
    this.playTone({
      type: 'sine',
      startFreq: (crouching ? 72 : 102) * p,
      endFreq: 38,
      duration: 0.05,
      gain: crouching ? 0.04 : 0.09,
      attack: 0.003,
    });
  }

  /** Crisp skull/helmet crack headshot confirmation */
  public playHeadshot(): void {
    this.playNoise({
      duration: 0.065,
      gain: 0.34,
      white: true,
      filterType: 'bandpass',
      freqStart: 2700,
      freqEnd: 820,
      q: 1.8,
      saturate: true,
      reverb: 0.35,
    });
    this.playTone({
      type: 'triangle',
      startFreq: 1420,
      endFreq: 2150,
      duration: 0.075,
      gain: 0.18,
      attack: 0.002,
      reverb: 0.4,
    });
  }

  /** Deep rolling valley thunder */
  public playThunder(): void {
    const d = 0.45 + Math.random() * 0.65;
    this.playNoise({
      duration: 2.6,
      delay: d,
      gain: 0.26,
      filterType: 'lowpass',
      freqStart: 240,
      freqEnd: 55,
      reverb: 0.75,
    });
    this.playTone({
      type: 'sine',
      startFreq: 58,
      endFreq: 24,
      duration: 2.0,
      delay: d + 0.08,
      gain: 0.2,
      attack: 0.15,
    });
  }

  /** Tense chest heartbeat */
  public playHeartbeat(intensity = 0.7): void {
    const g = 0.14 * Math.max(0.3, Math.min(1.2, intensity));
    this.playTone({ type: 'sine', startFreq: 62, endFreq: 34, duration: 0.12, gain: g, attack: 0.01 });
    this.playTone({ type: 'sine', startFreq: 52, endFreq: 30, duration: 0.14, delay: 0.16, gain: g * 0.72, attack: 0.012 });
  }

  /** Guttural undead chorus roar */
  public playHordeRoar(): void {
    this.playHeroCall('brute');
    this.playHeroCall('normie');
  }

  /** Metallic brass casing bounce clink */
  public playShellClink(): void {
    this.playTone({
      type: 'sine',
      startFreq: 4400 + Math.random() * 450,
      endFreq: 3300,
      duration: 0.036,
      delay: 0.32,
      gain: 0.055,
      attack: 0.002,
      reverb: 0.35,
    });
    this.playTone({
      type: 'sine',
      startFreq: 4050 + Math.random() * 400,
      endFreq: 3000,
      duration: 0.028,
      delay: 0.43,
      gain: 0.038,
      attack: 0.002,
      reverb: 0.35,
    });
  }

  /** Sharp padlock snap + spring twang when freeing a Feral Cage */
  public playPadlockSnap(): void {
    this.playNoise({
      duration: 0.055,
      gain: 0.34,
      white: true,
      filterType: 'bandpass',
      freqStart: 3200,
      freqEnd: 950,
      q: 2.6,
      saturate: true,
      reverb: 0.32,
    });
    this.playTone({
      type: 'square',
      startFreq: 1840,
      endFreq: 640,
      duration: 0.09,
      delay: 0.015,
      gain: 0.14,
      filterFreq: 2600,
      reverb: 0.38,
    });
    this.playTone({
      type: 'triangle',
      startFreq: 420,
      endFreq: 190,
      duration: 0.18,
      delay: 0.04,
      gain: 0.16,
      reverb: 0.42,
    });
  }

  /** Descending turbine pitch sweep + hum cutoff on generator Blackout */
  public playPowerDown(): void {
    this.playTone({
      type: 'sawtooth',
      startFreq: 360,
      endFreq: 34,
      duration: 1.05,
      gain: 0.24,
      filterType: 'lowpass',
      filterFreq: 900,
      saturate: true,
      reverb: 0.55,
    });
    this.playTone({
      type: 'sine',
      startFreq: 180,
      endFreq: 28,
      duration: 1.15,
      gain: 0.28,
      reverb: 0.45,
    });
    this.playNoise({
      duration: 0.55,
      gain: 0.22,
      filterType: 'bandpass',
      freqStart: 1200,
      freqEnd: 110,
      q: 2.2,
      reverb: 0.5,
    });
  }

  /** High-Q metallic ping + zip when bullets ricochet off a Riot Heavy's shield */
  public playShieldRicochet(): void {
    const p = 0.9 + Math.random() * 0.25;
    this.playTone({
      type: 'triangle',
      startFreq: 2850 * p,
      endFreq: 1180 * p,
      duration: 0.14,
      gain: 0.22,
      attack: 0.002,
      reverb: 0.42,
    });
    this.playNoise({
      duration: 0.07,
      gain: 0.26,
      white: true,
      filterType: 'bandpass',
      freqStart: 3800 * p,
      freqEnd: 1500 * p,
      q: 4.5,
      reverb: 0.35,
    });
  }

  /** Punchy brass/synth chord sting on 2-Zombie Tag-Team Combos */
  public playComboStinger(): void {
    const chord = [293.66, 440, 587.33];
    chord.forEach((f, i) => {
      this.playTone({
        type: 'sawtooth',
        startFreq: f,
        endFreq: f * 1.01,
        duration: 0.42,
        delay: i * 0.04,
        gain: 0.14,
        attack: 0.01,
        filterType: 'lowpass',
        filterFreq: 1950,
        reverb: 0.52,
      });
    });
    this.playTone({
      type: 'sine',
      startFreq: 146.83,
      endFreq: 73.42,
      duration: 0.28,
      gain: 0.28,
      attack: 0.004,
    });
  }

  /** Bandpass flame whoosh + warm crackle when igniting oil slicks */
  public playFireWhoosh(): void {
    this.playNoise({
      duration: 0.62,
      gain: 0.34,
      filterType: 'bandpass',
      freqStart: 280,
      freqEnd: 1150,
      q: 0.85,
      saturate: true,
      reverb: 0.48,
    });
    this.playNoise({
      duration: 0.45,
      delay: 0.12,
      gain: 0.2,
      white: true,
      filterType: 'highpass',
      freqStart: 1800,
      freqEnd: 900,
    });
    this.playTone({
      type: 'sine',
      startFreq: 98,
      endFreq: 42,
      duration: 0.38,
      gain: 0.24,
      attack: 0.01,
    });
  }
}

export const sound = new SoundEngine();
