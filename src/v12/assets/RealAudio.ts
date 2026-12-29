import SPRITE from './audio/sprite.json';
import GUNS from './audio/guns.json';

export type ScoreMood = 'none' | 'calm' | 'sus' | 'fight';

export interface ListenerPose {
  x: number;
  z: number;
  yawRad: number;
}

const BASE = import.meta.env.BASE_URL;
const STEM_LEN: Record<string, number> = {
  calm_a: 42.857,
  calm_b: 46.154,
  sus_a: 24,
  fight_a: 18.462,
  fight_b: 18.462,
  fight_end: 4.6,
  horde: 8.4,
  win: 28.42,
};

const MOOD_SETS: Record<Exclude<ScoreMood, 'none'>, string[]> = {
  calm: ['calm_a', 'calm_b'],
  sus: ['sus_a'],
  fight: ['fight_a', 'fight_b'],
};

const spriteMap = SPRITE as Record<string, number[]>;
const gunMap = GUNS as Record<string, number[]>;

/**
 * Real CC0 Foley sprite + firearm sound library + VSCO-2-CE dynamic orchestral stem engine.
 */
export class RealAudio {
  private ac: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private verb: ConvolverNode | null = null;

  private sfxBuf: AudioBuffer | null = null;
  private gunsBuf: AudioBuffer | null = null;
  private readonly stemBufs = new Map<string, AudioBuffer>();
  private readonly fetching = new Set<string>();
  private readonly lastChoice: Record<string, number> = {};

  private enabled = true;
  private ear: ListenerPose = { x: 0, z: 0, yawRad: 0 };
  private mood: ScoreMood = 'none';
  private nextStemAt = 0;
  private soloUntil = 0;
  private quietSec = 0;
  private liveNodes: Array<{ src: AudioBufferSourceNode; gain: GainNode }> = [];
  private stemIdx: Record<string, number> = {};
  private lastVoiceAt = 0;

  public unlock(): void {
    if (!this.ac) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      this.ac = new Ctx();
      this.masterGain = this.ac.createGain();
      this.masterGain.gain.value = this.enabled ? 0.85 : 0;

      const comp = this.ac.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4.5;
      this.masterGain.connect(comp).connect(this.ac.destination);

      this.sfxGain = this.ac.createGain();
      this.sfxGain.gain.value = 0.95;
      this.sfxGain.connect(this.masterGain);

      this.musicGain = this.ac.createGain();
      this.musicGain.gain.value = 0.42;
      this.musicGain.connect(this.masterGain);

      // Subtle impulse response for canyon slap-back
      const irLen = Math.floor(this.ac.sampleRate * 1.4);
      const ir = this.ac.createBuffer(2, irLen, this.ac.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch);
        for (let i = 0; i < irLen; i++) {
          d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / irLen, 3.0);
        }
      }
      this.verb = this.ac.createConvolver();
      this.verb.buffer = ir;
      const vg = this.ac.createGain();
      vg.gain.value = 0.24;
      this.verb.connect(vg).connect(this.sfxGain);

      void this.loadAllBuffers();
    }
    if (this.ac.state === 'suspended') {
      void this.ac.resume();
    }
  }

  public setEnabled(on: boolean): void {
    this.enabled = on;
    if (this.masterGain) {
      this.masterGain.gain.value = on ? 0.85 : 0;
    }
  }

  private async fetchBuf(name: string): Promise<AudioBuffer | null> {
    if (!this.ac || this.fetching.has(name)) return null;
    this.fetching.add(name);
    try {
      const res = await fetch(`${BASE}a/au/${name}.mp3`);
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      const buf = await this.ac.decodeAudioData(arr);
      if (name === 'sfx') this.sfxBuf = buf;
      else if (name === 'guns') this.gunsBuf = buf;
      else this.stemBufs.set(name, buf);
      return buf;
    } catch {
      return null;
    }
  }

  private async loadAllBuffers(): Promise<void> {
    await Promise.all([this.fetchBuf('sfx'), this.fetchBuf('guns')]);
    for (const st of ['calm_a', 'sus_a', 'fight_a', 'fight_end', 'calm_b', 'fight_b', 'horde', 'win']) {
      void this.fetchBuf(st);
    }
  }

  private route(at?: { x: number; z: number }, refDist = 6, wet = 0.35): GainNode | null {
    if (!this.ac || !this.sfxGain) return null;
    const g = this.ac.createGain();
    if (at) {
      const dx = at.x - this.ear.x;
      const dz = at.z - this.ear.z;
      const d = Math.hypot(dx, dz);
      const ang = Math.atan2(dx, dz) - this.ear.yawRad;
      const panner = this.ac.createStereoPanner();
      panner.pan.value = Math.max(-0.9, Math.min(0.9, Math.sin(ang) * Math.min(1, d / 3)));
      g.gain.value = (refDist / (refDist + d * 0.9)) * Math.max(0.05, Math.min(1.2, 1.35 - d / 65));
      g.connect(panner).connect(this.sfxGain);
    } else {
      g.connect(this.sfxGain);
    }
    if (wet > 0 && this.verb) {
      const wg = this.ac.createGain();
      wg.gain.value = wet;
      g.connect(wg).connect(this.verb);
    }
    return g;
  }

  private slice(
    names: string,
    at?: { x: number; z: number },
    gainVal = 1,
    refDist = 6,
    wet = 0.32,
    r0 = 0.94,
    r1 = 1.06
  ): void {
    if (!this.ac || !this.enabled || this.ac.state !== 'running') return;
    const list = names.split(' ');
    let idx = Math.floor(Math.random() * list.length);
    if (list.length > 1 && idx === this.lastChoice[names]) {
      idx = (idx + 1) % list.length;
    }
    this.lastChoice[names] = idx;
    const key = list[idx];
    const gEntry = gunMap[key];
    const sl = gEntry ?? spriteMap[key];
    const buf = gEntry ? this.gunsBuf : this.sfxBuf;
    if (!sl || !buf) return;

    const out = this.route(at, refDist, wet);
    if (!out) return;
    const src = this.ac.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = r0 + Math.random() * (r1 - r0);
    const v = this.ac.createGain();
    v.gain.value = gainVal;
    src.connect(v).connect(out);
    src.start(0, sl[0], sl[1]);
  }

  private voiceOk(gap: number): boolean {
    if (!this.ac) return false;
    const now = this.ac.currentTime;
    if (now < this.lastVoiceAt) return false;
    this.lastVoiceAt = now + gap;
    return true;
  }

  private tonePing(freq0: number, freq1: number, dur: number, amp: number, type: OscillatorType = 'triangle'): void {
    if (!this.ac || !this.sfxGain || !this.enabled || this.ac.state !== 'running') return;
    const t = this.ac.currentTime;
    const o = this.ac.createOscillator();
    const g = this.ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(25, freq1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(amp, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(this.sfxGain);
    o.start(t);
    o.stop(t + dur + 0.03);
  }

  public play(name: string, at?: { x: number; z: number }): void {
    if (!this.ac || !this.enabled || this.ac.state !== 'running') return;
    if (at && Math.hypot(at.x - this.ear.x, at.z - this.ear.z) > 75) return;

    switch (name) {
      case 'step':
        this.slice('step1 step2', at, 0.36, 3, 0.12, 0.88, 1.1);
        break;
      case 'sneak':
        this.slice('step0', at, 0.14, 2, 0.12, 0.78, 0.96);
        break;
      case 'pistol':
        this.slice('pistol0 pistol1 pistol2 pistol3', undefined, 0.95, 1, 0.55, 0.97, 1.04);
        window.setTimeout(() => this.slice('brass0 brass1 brass2', undefined, 0.24, 1, 0.28, 0.9, 1.12), 420);
        break;
      case 'rifle':
        this.slice('rifle0 rifle1 rifle2 rifle3', undefined, 1.05, 1, 0.65, 0.95, 1.03);
        window.setTimeout(() => this.slice('brass0 brass1 brass2', undefined, 0.28, 1, 0.3, 0.9, 1.1), 460);
        break;
      case 'hush':
        this.slice('hush0 hush1 hush2', undefined, 0.82, 1, 0.2, 0.96, 1.05);
        break;
      case 'shot':
        this.slice('rifle0 rifle1 rifle2 rifle3', at, 0.85, 14, 0.65, 0.93, 1.03);
        break;
      case 'dry':
        this.slice('dryfire', undefined, 0.7, 1, 0.1);
        break;
      case 'headshot':
        this.slice('meat0 meat1 meat2', at, 1.1, 10, 0.25, 1.12, 1.28);
        this.tonePing(2200, 1550, 0.085, 0.12);
        this.tonePing(3000, 2850, 0.14, 0.05);
        break;
      case 'hit':
        this.slice('meat0 meat1 meat2', at, 0.9, 8, 0.2);
        this.tonePing(1400, 900, 0.05, 0.08);
        break;
      case 'swing':
        this.slice('swing0 swing1 swing2 swing3', undefined, 0.8, 1, 0.12);
        break;
      case 'bite':
        this.slice('snarl0 snarl1 snarl2', at, 0.7, 4, 0.25, 0.78, 0.94);
        this.slice('meat0 meat1 meat2', at, 0.85, 5, 0.22, 0.88, 1.05);
        break;
      case 'snarl':
        if (this.voiceOk(0.25)) this.slice('snarl0 snarl1 snarl2 snarl3', at, 0.55, 6, 0.35, 0.82, 1.05);
        break;
      case 'groan':
        if (this.voiceOk(0.6)) this.slice('groan0 groan1 groan2 groan3', at, 0.45, 6, 0.35, 0.85, 1.05);
        break;
      case 'bash':
        this.slice('bash0 bash1 bash2 bash3', at, 0.9, 10, 0.55, 0.78, 1.05);
        break;
      case 'gate':
        this.slice('gate', at, 0.85, 12, 0.65, 0.85, 0.98);
        break;
      case 'boom':
        this.slice('bash0 bash1', at, 1.0, 18, 0.75, 0.52, 0.68);
        this.tonePing(110, 26, 0.85, 0.55, 'sawtooth');
        break;
      case 'butt':
        this.slice('hit0 hit1', at, 1.0, 5, 0.3, 0.82, 1.0);
        this.tonePing(180, 52, 0.18, 0.35);
        break;
      case 'loot':
        this.slice('loot loot2', undefined, 0.75, 1, 0.2);
        break;
      case 'click':
        this.slice('switch', undefined, 0.5, 1, 0.08);
        break;
      case 'pulse':
        this.tonePing(185, 72, 0.9, 0.24, 'sine');
        this.tonePing(520, 240, 0.55, 0.08, 'triangle');
        break;
      case 'notice':
        this.tonePing(390, 460, 0.35, 0.06, 'triangle');
        break;
      case 'alarm':
        this.tonePing(480, 620, 0.42, 0.16, 'sawtooth');
        window.setTimeout(() => this.tonePing(420, 560, 0.42, 0.14, 'sawtooth'), 360);
        break;
      case 'horn':
        this.tonePing(392, 386, 0.35, 0.14, 'square');
        this.tonePing(494, 488, 0.35, 0.11, 'square');
        window.setTimeout(() => {
          this.tonePing(392, 386, 0.35, 0.14, 'square');
          this.tonePing(494, 488, 0.35, 0.11, 'square');
        }, 420);
        break;
      case 'powerdown':
        this.tonePing(220, 40, 1.1, 0.26, 'sawtooth');
        break;
      default:
        break;
    }
  }

  private playStem(name: string, gainVal: number, fadeIn = 0.08): boolean {
    if (!this.ac || !this.musicGain) return false;
    const buf = this.stemBufs.get(name);
    if (!buf) return false;
    const t = this.ac.currentTime + 0.03;
    const src = this.ac.createBufferSource();
    src.buffer = buf;
    const g = this.ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainVal, t + fadeIn);
    src.connect(g).connect(this.musicGain);
    src.start(t);
    const entry = { src, gain: g };
    this.liveNodes.push(entry);
    src.onended = () => {
      this.liveNodes = this.liveNodes.filter((n) => n !== entry);
    };
    return true;
  }

  private fadeStems(dur = 1.4): void {
    if (!this.ac) return;
    const t = this.ac.currentTime;
    for (const n of this.liveNodes) {
      n.gain.gain.cancelScheduledValues(t);
      n.gain.gain.setTargetAtTime(0.0001, t, Math.max(0.05, dur / 3));
      try {
        n.src.stop(t + dur + 0.15);
      } catch {
        // already stopped
      }
    }
    this.liveNodes = [];
  }

  public cue(stem: 'horde' | 'win'): void {
    if (!this.ac || !this.enabled || this.ac.state !== 'running') return;
    this.fadeStems(1.0);
    if (this.playStem(stem, 0.72, 0.06)) {
      this.soloUntil = this.ac.currentTime + (STEM_LEN[stem] ?? 10);
      this.nextStemAt = this.soloUntil + 5;
      this.mood = 'none';
    }
  }

  public tick(dt: number, wantMood: ScoreMood, listener: ListenerPose): void {
    this.ear = listener;
    if (!this.ac || this.ac.state !== 'running' || !this.enabled) return;
    const t = this.ac.currentTime;
    if (t < this.soloUntil) return;

    if (wantMood === 'fight') this.quietSec = 0;
    else this.quietSec += dt;

    const effective: ScoreMood =
      wantMood === 'none'
        ? 'none'
        : wantMood === 'fight'
          ? 'fight'
          : this.mood === 'fight' && this.quietSec < 3.0
            ? 'fight'
            : wantMood;

    if (effective !== this.mood) {
      const prev = this.mood;
      this.mood = effective;
      if (effective === 'fight') {
        this.fadeStems(0.8);
        this.nextStemAt = t + 0.05;
      } else if (prev === 'fight') {
        this.fadeStems(1.0);
        this.playStem('fight_end', 0.65, 0.05);
        this.nextStemAt = t + 10;
      } else if (effective === 'sus') {
        if (prev === 'calm') this.fadeStems(2.5);
        this.nextStemAt = Math.min(this.nextStemAt, t + 1.2);
      } else if (effective === 'calm') {
        this.fadeStems(3.0);
        this.nextStemAt = t + 3.5;
      } else {
        this.fadeStems(1.8);
      }
    }

    if (this.mood === 'none' || t < this.nextStemAt) return;
    const set = MOOD_SETS[this.mood];
    const nextIdx = ((this.stemIdx[this.mood] ?? -1) + 1) % set.length;
    this.stemIdx[this.mood] = nextIdx;
    const stem = set[nextIdx];
    const gain = this.mood === 'fight' ? 0.66 : this.mood === 'sus' ? 0.52 : 0.48;
    if (!this.playStem(stem, gain, this.mood === 'fight' ? 0.04 : 0.55)) {
      this.nextStemAt = t + 2.0;
      return;
    }
    this.nextStemAt =
      t + (STEM_LEN[stem] ?? 24) + (this.mood === 'calm' ? 14 : this.mood === 'sus' ? 6 : 0.2);
  }
}
