import type { VoiceMode } from '../types';

export interface VoiceCommsState {
  mode: VoiceMode;
  pttActive: boolean;
  micReady: boolean;
  micError: string | null;
  connected: boolean;
  localSpeaking: boolean;
  partnerSpeaking: boolean;
}

export interface VoiceCommsCallbacks {
  onSendSignal: (kind: 'offer' | 'answer' | 'ice', payload: string) => void;
  onStateChange: (state: VoiceCommsState) => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

/**
 * Built-in \$0 P2P WebRTC Squad Radio Voice Comms.
 * Uses PurrNet Cheetah's CoopMatch_sendVoiceSignal for SDP/ICE signaling (no backend server!)
 * and routes remote audio through a tactical walkie-talkie bandpass filter (380Hz–3100Hz).
 */
export class VoiceComms {
  private readonly callbacks: VoiceCommsCallbacks;
  private pc: RTCPeerConnection | null = null;
  private localStream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private localAnalyser: AnalyserNode | null = null;
  private remoteAnalyser: AnalyserNode | null = null;
  private remoteAudioEl: HTMLAudioElement | null = null;
  private vadInterval: number | null = null;
  private pendingIce: RTCIceCandidateInit[] = [];

  private mode: VoiceMode = 'ptt';
  private pttActive = false;
  private micReady = false;
  private micError: string | null = null;
  private connected = false;
  private localSpeaking = false;
  private partnerSpeaking = false;
  private disposed = false;

  constructor(callbacks: VoiceCommsCallbacks) {
    this.callbacks = callbacks;
  }

  public getState(): VoiceCommsState {
    return {
      mode: this.mode,
      pttActive: this.pttActive,
      micReady: this.micReady,
      micError: this.micError,
      connected: this.connected,
      localSpeaking: this.localSpeaking,
      partnerSpeaking: this.partnerSpeaking,
    };
  }

  public setMode(mode: VoiceMode): void {
    this.mode = mode;
    if (mode !== 'ptt') this.pttActive = false;
    this.syncTrackEnabled();
    this.emit();
  }

  public cycleMode(): VoiceMode {
    const order: VoiceMode[] = ['ptt', 'open', 'muted'];
    const next = order[(order.indexOf(this.mode) + 1) % order.length];
    this.setMode(next);
    return next;
  }

  public setPttActive(active: boolean): void {
    if (this.mode !== 'ptt') return;
    if (this.pttActive === active) return;
    this.pttActive = active;
    this.syncTrackEnabled();
    this.playRadioSquelch(active);
    this.emit();
  }

  /** Request microphone permission gracefully (falls back to receive-only if unavailable). */
  public async ensureMicrophone(): Promise<boolean> {
    if (this.micReady && this.localStream) return true;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.micError = 'No mic API (listen-only)';
      this.emit();
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      this.localStream = stream;
      this.micReady = true;
      this.micError = null;
      this.setupLocalAnalyser(stream);
      this.syncTrackEnabled();

      // If peer connection already exists, attach audio tracks cleanly
      if (this.pc) {
        const senders = this.pc.getSenders();
        for (const track of stream.getAudioTracks()) {
          if (!senders.some((s) => s.track?.id === track.id)) {
            this.pc.addTrack(track, stream);
          }
        }
      }
      this.emit();
      return true;
    } catch {
      this.micReady = false;
      this.micError = 'Mic denied (listen-only)';
      this.emit();
      return false;
    }
  }

  /** Called by the Host once a Co-Op partner joins the PurrNet room. */
  public async startOffer(): Promise<void> {
    if (this.disposed || typeof RTCPeerConnection === 'undefined') return;
    await this.ensureMicrophone();
    const pc = this.ensurePeerConnection();
    try {
      const offer = await pc.createOffer({ offerToReceiveAudio: true });
      await pc.setLocalDescription(offer);
      if (offer.sdp) {
        this.callbacks.onSendSignal('offer', JSON.stringify(offer));
      }
    } catch {
      // ignore transient negotiation errors
    }
  }

  /** Handle an incoming WebRTC signaling packet relayed via PurrNet Cheetah. */
  public async handleSignal(kind: string, payload: string): Promise<void> {
    if (this.disposed || typeof RTCPeerConnection === 'undefined') return;
    try {
      if (kind === 'offer') {
        await this.ensureMicrophone();
        const pc = this.ensurePeerConnection();
        const desc = JSON.parse(payload) as RTCSessionDescriptionInit;
        await pc.setRemoteDescription(new RTCSessionDescription(desc));
        await this.flushPendingIce();
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        this.callbacks.onSendSignal('answer', JSON.stringify(answer));
      } else if (kind === 'answer') {
        const pc = this.pc;
        if (!pc) return;
        const desc = JSON.parse(payload) as RTCSessionDescriptionInit;
        await pc.setRemoteDescription(new RTCSessionDescription(desc));
        await this.flushPendingIce();
      } else if (kind === 'ice') {
        const cand = JSON.parse(payload) as RTCIceCandidateInit;
        if (this.pc && this.pc.remoteDescription) {
          await this.pc.addIceCandidate(new RTCIceCandidate(cand));
        } else {
          this.pendingIce.push(cand);
        }
      }
    } catch {
      // ignore malformed or duplicate signal packets
    }
  }

  public disconnectPeer(): void {
    if (this.pc) {
      try {
        this.pc.close();
      } catch {
        // ignore
      }
      this.pc = null;
    }
    this.pendingIce = [];
    this.connected = false;
    this.partnerSpeaking = false;
    if (this.remoteAudioEl) {
      this.remoteAudioEl.srcObject = null;
    }
    this.emit();
  }

  public dispose(): void {
    this.disposed = true;
    this.disconnectPeer();
    if (this.vadInterval !== null) {
      window.clearInterval(this.vadInterval);
      this.vadInterval = null;
    }
    if (this.localStream) {
      for (const t of this.localStream.getTracks()) t.stop();
      this.localStream = null;
    }
    if (this.audioCtx) {
      void this.audioCtx.close();
      this.audioCtx = null;
    }
    if (this.remoteAudioEl) {
      this.remoteAudioEl.remove();
      this.remoteAudioEl = null;
    }
  }

  private ensurePeerConnection(): RTCPeerConnection {
    if (this.pc) return this.pc;
    const pc = new RTCPeerConnection(RTC_CONFIG);
    this.pc = pc;

    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        pc.addTrack(track, this.localStream);
      }
    }

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        this.callbacks.onSendSignal('ice', JSON.stringify(ev.candidate.toJSON()));
      }
    };

    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      this.connected = st === 'connected';
      if (st === 'failed' || st === 'disconnected' || st === 'closed') {
        this.connected = false;
        this.partnerSpeaking = false;
      }
      this.emit();
    };

    pc.ontrack = (ev) => {
      const stream = ev.streams[0];
      if (!stream) return;
      this.attachRemoteRadioStream(stream);
    };

    this.startVadLoop();
    return pc;
  }

  private async flushPendingIce(): Promise<void> {
    if (!this.pc || !this.pc.remoteDescription) return;
    const queued = [...this.pendingIce];
    this.pendingIce = [];
    for (const c of queued) {
      try {
        await this.pc.addIceCandidate(new RTCIceCandidate(c));
      } catch {
        // ignore
      }
    }
  }

  private ensureAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.audioCtx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      this.audioCtx = new Ctor();
    }
    if (this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume();
    }
    return this.audioCtx;
  }

  private setupLocalAnalyser(stream: MediaStream): void {
    const ctx = this.ensureAudioContext();
    if (!ctx) return;
    try {
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      this.localAnalyser = analyser;
      this.startVadLoop();
    } catch {
      // ignore
    }
  }

  private attachRemoteRadioStream(stream: MediaStream): void {
    const ctx = this.ensureAudioContext();
    if (ctx) {
      try {
        const src = ctx.createMediaStreamSource(stream);
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 380;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 3100;
        const gain = ctx.createGain();
        gain.gain.value = 1.25;
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;

        src.connect(hp);
        hp.connect(lp);
        lp.connect(gain);
        gain.connect(analyser);
        analyser.connect(ctx.destination);
        this.remoteAnalyser = analyser;
        return;
      } catch {
        // fallback to plain audio element
      }
    }

    if (!this.remoteAudioEl && typeof document !== 'undefined') {
      this.remoteAudioEl = document.createElement('audio');
      this.remoteAudioEl.autoplay = true;
      this.remoteAudioEl.style.display = 'none';
      document.body.appendChild(this.remoteAudioEl);
    }
    if (this.remoteAudioEl) {
      this.remoteAudioEl.srcObject = stream;
      void this.remoteAudioEl.play().catch(() => {});
    }
  }

  private syncTrackEnabled(): void {
    if (!this.localStream) return;
    const txAllowed = this.mode === 'open' || (this.mode === 'ptt' && this.pttActive);
    for (const track of this.localStream.getAudioTracks()) {
      track.enabled = txAllowed;
    }
    if (!txAllowed) {
      this.localSpeaking = false;
    }
  }

  private playRadioSquelch(keyDown: boolean): void {
    const ctx = this.ensureAudioContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(keyDown ? 920 : 640, now);
      osc.frequency.exponentialRampToValueAtTime(keyDown ? 1320 : 420, now + 0.045);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.06);
    } catch {
      // ignore
    }
  }

  private startVadLoop(): void {
    if (this.vadInterval !== null || typeof window === 'undefined') return;
    const buf = new Uint8Array(128);
    const computeRms = (analyser: AnalyserNode | null): number => {
      if (!analyser) return 0;
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) {
        const v = (buf[i] - 128) / 128;
        sum += v * v;
      }
      return Math.sqrt(sum / buf.length);
    };

    this.vadInterval = window.setInterval(() => {
      if (this.disposed) return;
      const txAllowed = this.mode === 'open' || (this.mode === 'ptt' && this.pttActive);
      const nextLocal = txAllowed && computeRms(this.localAnalyser) > 0.035;
      const nextRemote = this.connected && computeRms(this.remoteAnalyser) > 0.03;
      if (nextLocal !== this.localSpeaking || nextRemote !== this.partnerSpeaking) {
        this.localSpeaking = nextLocal;
        this.partnerSpeaking = nextRemote;
        this.emit();
      }
    }, 90);
  }

  private emit(): void {
    this.callbacks.onStateChange(this.getState());
  }
}
