import { Session, Simulation } from '@purrnet/cheetah';
import { ZOMBIE_CLASSES } from '../data/classes';
import { coopSimBus, type CoopBusAction, type CoopBusPing, type CoopBusSnapshot } from './coopSim';
import { VoiceComms, type VoiceCommsState } from './VoiceComms';
import type { CoopHUDInfo, CoopPingKind, HordeCounts, SaveState, VoiceMode, ZombieClass } from '../types';

export interface CoopMemberSummary {
  playerId: number;
  isLocal: boolean;
  isHost: boolean;
  callsign: string;
  heroClass: ZombieClass;
  heroLevel: number;
  heroHunger: number;
  heroRavenous: boolean;
  ready: boolean;
  speaking: boolean;
  hp: number;
  maxHp: number;
  downed: boolean;
  downedTimer: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  crouching: boolean;
  sprinting: boolean;
}

export interface CoopLobbyState {
  connectionState: 'idle' | 'loading' | 'connecting' | 'connected' | 'error';
  errorMessage: string | null;
  roomCode: string;
  shareUrl: string;
  isHost: boolean;
  localPlayerId: number;
  levelId: string;
  raidActive: boolean;
  pingMs: number;
  members: CoopMemberSummary[];
  voice: VoiceCommsState;
}

export interface CoopManagerCallbacks {
  onLobbyChange: (state: CoopLobbyState) => void;
  onRaidLaunched: (levelId: string, combinedSquad: HordeCounts, isHost: boolean, partnerCallsign: string) => void;
  onPartnerPose: (partner: CoopMemberSummary) => void;
  onRemotePing: (kind: CoopPingKind, x: number, y: number, z: number, senderCallsign: string) => void;
  onRemoteAction: (action: CoopBusAction) => void;
  onWorldSnapshot: (payload: string) => void;
}

const PING_KIND_LIST: CoopPingKind[] = ['spot', 'breach', 'sync_go', 'help'];

function isValidZombieClass(v: string): v is ZombieClass {
  return v in ZOMBIE_CLASSES;
}

/**
 * PurrNet Cheetah 2-Player Co-Op Manager + Built-In WebRTC Squad Radio.
 * Runs the deterministic WASM simulation (`src/net/coopSim.ts`) via PurrNet's free player-hosted
 * relay and signals P2P WebRTC voice directly over Cheetah `@command`s for \$0!
 */
export class CoopManager {
  private readonly callbacks: CoopManagerCallbacks;
  private readonly voice: VoiceComms;

  private sim: Simulation | null = null;
  private gameMod: typeof import('../game/game.js') | null = null;

  private connectionState: CoopLobbyState['connectionState'] = 'idle';
  private errorMessage: string | null = null;
  private roomCode = '';
  private isHost = true;
  private localPlayerId = 0;
  private levelId = 'r1_s1_oakridge';
  private localCallsign = 'ALPHA-1';
  private localHeroClass: ZombieClass = 'normie';
  private localHeroLevel = 1;
  private localHeroHunger = 85;
  private localHeroRavenous = false;
  private localReady = false;
  private lastRaidNonce = 0;
  private raidActive = false;

  private poseTimer = 0;
  private snapshotTimer = 0;
  private snapshotSeq = 0;
  private lastLobbyEmitTime = 0;
  private voiceOfferedForPartner = 0;

  private unsubs: Array<() => void> = [];

  constructor(callbacks: CoopManagerCallbacks) {
    this.callbacks = callbacks;
    this.voice = new VoiceComms({
      onSendSignal: (kind, payload) => {
        this.sendVoiceSignal(kind, payload);
      },
      onStateChange: () => {
        this.emitLobby(true);
      },
    });

    coopSimBus.onPing = (ev: CoopBusPing) => {
      if (ev.sender === this.localPlayerId) return;
      const kind = PING_KIND_LIST[ev.kind] ?? 'spot';
      const partner = this.getPartnerMember();
      this.callbacks.onRemotePing(kind, ev.x, ev.y, ev.z, partner?.callsign ?? 'PARTNER');
    };

    coopSimBus.onAction = (ev: CoopBusAction) => {
      if (ev.sender === this.localPlayerId) return;
      this.callbacks.onRemoteAction(ev);
    };

    coopSimBus.onVoiceSignal = (ev) => {
      if (ev.fromPlayer === this.localPlayerId) return;
      if (ev.toPlayer !== 0 && ev.toPlayer !== this.localPlayerId) return;
      void this.voice.handleSignal(ev.kind, ev.payload);
    };

    coopSimBus.onSnapshot = (ev: CoopBusSnapshot) => {
      if (this.isHost) return;
      this.callbacks.onWorldSnapshot(ev.payload);
    };
  }

  public isActive(): boolean {
    return this.connectionState === 'connected' || this.connectionState === 'connecting';
  }

  public getVoiceState(): VoiceCommsState {
    return this.voice.getState();
  }

  public setVoiceMode(mode: VoiceMode): void {
    this.voice.setMode(mode);
  }

  public cycleVoiceMode(): VoiceMode {
    return this.voice.cycleMode();
  }

  public setPttActive(active: boolean): void {
    this.voice.setPttActive(active);
  }

  public async testMicrophone(): Promise<boolean> {
    return this.voice.ensureMicrophone();
  }

  public async ensureSimulationLoaded(): Promise<boolean> {
    if (this.sim && this.gameMod) return true;
    this.connectionState = 'loading';
    this.errorMessage = null;
    this.emitLobby(true);

    try {
      const mod = await import('../game/game.js');
      this.gameMod = mod;
      this.sim = await Simulation.load(mod.game, {
        hosting: 'player-hosted',
      });
      this.attachSessionListeners();
      return true;
    } catch (err) {
      this.connectionState = 'error';
      const msg = err instanceof Error ? err.message : String(err);
      this.errorMessage =
        typeof crossOriginIsolated !== 'undefined' && !crossOriginIsolated
          ? 'Reloading page to enable SharedArrayBuffer for Co-Op...'
          : `Co-Op engine unavailable: ${msg}`;
      this.emitLobby(true);
      return false;
    }
  }

  private attachSessionListeners(): void {
    for (const u of this.unsubs) u();
    this.unsubs = [];

    this.unsubs.push(
      Session.onRoomChanged((room) => {
        if (room) this.roomCode = room;
        this.emitLobby(true);
      }),
      Session.onPlayerJoined((pid) => {
        this.emitLobby(true);
        if (this.isHost && Number(pid) !== this.localPlayerId && this.voiceOfferedForPartner !== Number(pid)) {
          this.voiceOfferedForPartner = Number(pid);
          void this.voice.startOffer();
        }
      }),
      Session.onPlayerLeft(() => {
        this.voice.disconnectPeer();
        this.voiceOfferedForPartner = 0;
        this.emitLobby(true);
      }),
      Session.onDisconnected(({ reason, message }) => {
        this.voice.disconnectPeer();
        this.voiceOfferedForPartner = 0;
        if (this.connectionState === 'connected' || this.connectionState === 'connecting') {
          this.connectionState = reason === 'left' ? 'idle' : 'error';
          this.errorMessage = reason === 'left' ? null : message || `Disconnected (${reason})`;
          this.roomCode = '';
          this.raidActive = false;
          this.emitLobby(true);
        }
      })
    );
  }

  public async hostRoom(
    save: SaveState,
    levelId: string,
    heroClass: ZombieClass,
    callsign = 'COLE-1'
  ): Promise<boolean> {
    this.applyLocalLoadoutFromSave(save, heroClass, callsign);
    this.levelId = levelId;
    this.isHost = true;
    this.localReady = true;

    const ok = await this.ensureSimulationLoaded();
    if (!ok || !this.sim || !this.gameMod) return false;

    this.connectionState = 'connecting';
    this.errorMessage = null;
    this.emitLobby(true);

    const res = await Session.open();
    if (!res.ok) {
      this.connectionState = 'error';
      this.errorMessage = res.message || `Could not open room (${res.reason})`;
      this.emitLobby(true);
      return false;
    }

    this.roomCode = res.room || Session.room;
    this.connectionState = 'connected';
    this.sim.frame();
    this.localPlayerId = this.sim.status.player || 1;
    this.sim.send(this.gameMod.CoopMatch_setLevel, { levelId: this.levelId });
    this.pushLocalLoadoutCommand();
    void this.voice.ensureMicrophone();
    this.emitLobby(true);
    return true;
  }

  public async joinRoom(
    code: string,
    save: SaveState,
    heroClass: ZombieClass,
    callsign = 'RECON-2'
  ): Promise<boolean> {
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode) {
      this.connectionState = 'error';
      this.errorMessage = 'Enter a room code to join.';
      this.emitLobby(true);
      return false;
    }

    this.applyLocalLoadoutFromSave(save, heroClass, callsign);
    this.isHost = false;
    this.localReady = false;

    const ok = await this.ensureSimulationLoaded();
    if (!ok || !this.sim || !this.gameMod) return false;

    this.connectionState = 'connecting';
    this.errorMessage = null;
    this.emitLobby(true);

    const res = await Session.join(cleanCode);
    if (!res.ok) {
      this.connectionState = 'error';
      this.errorMessage = res.message || `Could not join room ${cleanCode} (${res.reason})`;
      this.emitLobby(true);
      return false;
    }

    this.roomCode = res.room || cleanCode;
    this.connectionState = 'connected';
    this.sim.frame();
    this.localPlayerId = this.sim.status.player || 2;
    this.pushLocalLoadoutCommand();
    void this.voice.ensureMicrophone();
    this.emitLobby(true);
    return true;
  }

  public leaveRoom(): void {
    this.voice.disconnectPeer();
    this.voiceOfferedForPartner = 0;
    try {
      Session.leave();
    } catch {
      // ignore
    }
    this.connectionState = 'idle';
    this.errorMessage = null;
    this.roomCode = '';
    this.raidActive = false;
    this.localReady = false;
    this.emitLobby(true);
  }

  public setHostLevel(levelId: string): void {
    this.levelId = levelId;
    if (this.sim && this.gameMod && this.isHost && this.connectionState === 'connected') {
      try {
        this.sim.send(this.gameMod.CoopMatch_setLevel, { levelId });
      } catch {
        // ignore
      }
    }
    this.emitLobby(true);
  }

  public setLocalHero(save: SaveState, heroClass: ZombieClass): void {
    this.applyLocalLoadoutFromSave(save, heroClass, this.localCallsign);
    this.pushLocalLoadoutCommand();
    this.emitLobby(true);
  }

  public toggleReady(): void {
    this.localReady = !this.localReady;
    this.pushLocalLoadoutCommand();
    this.emitLobby(true);
  }

  public launchDuoRaid(): void {
    if (!this.isHost || !this.sim || !this.gameMod) return;
    try {
      this.sim.send(this.gameMod.CoopMatch_launchRaid, { levelId: this.levelId });
    } catch {
      // ignore
    }
  }

  public endDuoRaid(): void {
    this.raidActive = false;
    if (this.isHost && this.sim && this.gameMod && this.connectionState === 'connected') {
      try {
        this.sim.send(this.gameMod.CoopMatch_endRaid, {});
      } catch {
        // ignore
      }
    }
    this.emitLobby(true);
  }

  public sendPing(kind: CoopPingKind, x: number, y: number, z: number): void {
    if (!this.sim || !this.gameMod || this.connectionState !== 'connected') return;
    const idx = Math.max(0, PING_KIND_LIST.indexOf(kind));
    try {
      this.sim.send(this.gameMod.CoopMatch_sendPing, { kind: idx, x, y, z });
    } catch {
      // ignore
    }
  }

  public sendAction(
    kind: string,
    targetId: string,
    x: number,
    y: number,
    z: number,
    extra = 0
  ): void {
    if (!this.sim || !this.gameMod || this.connectionState !== 'connected') return;
    try {
      this.sim.send(this.gameMod.CoopMatch_sendAction, {
        kind,
        targetId,
        x,
        y,
        z,
        extra,
      });
    } catch {
      // ignore
    }
  }

  /** Called every animation frame from main.ts when Co-Op simulation is loaded. */
  public tick(
    dt: number,
    localPose?: {
      x: number;
      y: number;
      z: number;
      yaw: number;
      hp: number;
      maxHp: number;
      downed: boolean;
      downedTimer: number;
      crouching: boolean;
      sprinting: boolean;
    },
    getHostSnapshot?: () => string
  ): void {
    if (!this.sim || !this.gameMod) return;
    if (this.connectionState !== 'connected' && this.connectionState !== 'connecting') return;

    this.sim.frame();
    const st = this.sim.status;
    if (st.player > 0) this.localPlayerId = st.player;
    if (st.room) this.roomCode = st.room;

    const match = this.sim.single(this.gameMod.CoopMatchStatics);
    if (match) {
      if (match.levelId && !this.isHost) {
        this.levelId = match.levelId;
      }
      if (match.phase === 1 && match.raidNonce > this.lastRaidNonce) {
        this.lastRaidNonce = match.raidNonce;
        this.raidActive = true;
        const members = this.readMembers();
        const combined: HordeCounts = {
          normie: 0,
          crawler: 0,
          skittish: 0,
          brute: 0,
          kamikaze: 0,
        };
        for (const m of members) {
          combined[m.heroClass] = 1;
        }
        const partner = members.find((m) => !m.isLocal);
        this.callbacks.onRaidLaunched(
          match.levelId || this.levelId,
          combined,
          this.isHost,
          partner?.callsign ?? 'RECON-2'
        );
      } else if (match.phase === 0 && this.raidActive) {
        this.raidActive = false;
      }
    }

    // Push local operative pose at 15Hz during active raids
    if (localPose && this.raidActive) {
      this.poseTimer += dt;
      if (this.poseTimer >= 0.066) {
        this.poseTimer = 0;
        const localEnt = this.findLocalOperativeEntity();
        if (localEnt) {
          try {
            this.sim.send(
              this.gameMod.CoopOperative_updatePose,
              {
                x: localPose.x,
                y: localPose.y,
                z: localPose.z,
                yaw: localPose.yaw,
                crouching: localPose.crouching,
                sprinting: localPose.sprinting,
                aiming: false,
                weaponIdx: 0,
                hp: localPose.hp,
                maxHp: localPose.maxHp,
                downed: localPose.downed,
                downedTimer: localPose.downedTimer,
                reviving: false,
                speaking: this.voice.getState().localSpeaking,
              },
              localEnt
            );
          } catch {
            // ignore transient send before entity ownership settles
          }
        }
      }
    }

    // Host pushes compact world delta snapshots at 5Hz so Guest guards/obstacles stay synced
    if (this.isHost && this.raidActive && getHostSnapshot) {
      this.snapshotTimer += dt;
      if (this.snapshotTimer >= 0.2) {
        this.snapshotTimer = 0;
        this.snapshotSeq += 1;
        try {
          this.sim.send(this.gameMod.CoopMatch_pushWorldSnapshot, {
            seq: this.snapshotSeq,
            payload: getHostSnapshot(),
          });
        } catch {
          // ignore
        }
      }
    }

    const partner = this.getPartnerMember();
    if (partner) {
      this.callbacks.onPartnerPose(partner);
      if (this.isHost && this.voiceOfferedForPartner !== partner.playerId) {
        this.voiceOfferedForPartner = partner.playerId;
        void this.voice.startOffer();
      }
    }

    const now = performance.now();
    if (now - this.lastLobbyEmitTime >= 250) {
      this.emitLobby(false);
    }
  }

  public getHUDInfo(): CoopHUDInfo | null {
    if (this.connectionState !== 'connected') return null;
    const partner = this.getPartnerMember();
    const vs = this.voice.getState();
    return {
      active: true,
      isHost: this.isHost,
      roomCode: this.roomCode,
      partnerConnected: Boolean(partner),
      partnerCallsign: partner?.callsign ?? 'WAITING...',
      partnerHp: partner?.hp ?? 100,
      partnerMaxHp: partner?.maxHp ?? 100,
      partnerDowned: partner?.downed ?? false,
      partnerDownedTimer: partner?.downedTimer ?? 0,
      localDowned: false,
      localDownedTimer: 0,
      voiceMode: vs.mode,
      voiceConnected: vs.connected,
      voiceError: vs.micError,
      pingMs: this.sim?.status.ping ?? 0,
      localSpeaking: vs.localSpeaking,
      partnerSpeaking: vs.partnerSpeaking || Boolean(partner?.speaking),
      pttActive: vs.pttActive,
    };
  }

  public getLobbyState(): CoopLobbyState {
    const baseUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}${window.location.pathname}`
        : '';
    return {
      connectionState: this.connectionState,
      errorMessage: this.errorMessage,
      roomCode: this.roomCode,
      shareUrl: this.roomCode ? `${baseUrl}?room=${encodeURIComponent(this.roomCode)}` : '',
      isHost: this.isHost,
      localPlayerId: this.localPlayerId,
      levelId: this.levelId,
      raidActive: this.raidActive,
      pingMs: this.sim?.status.ping ?? 0,
      members: this.readMembers(),
      voice: this.voice.getState(),
    };
  }

  public dispose(): void {
    for (const u of this.unsubs) u();
    this.unsubs = [];
    this.voice.dispose();
    if (this.sim) {
      try {
        this.sim.close();
      } catch {
        // ignore
      }
      this.sim = null;
    }
  }

  private applyLocalLoadoutFromSave(
    save: SaveState,
    heroClass: ZombieClass,
    callsign: string
  ): void {
    const hero = save.heroes?.[heroClass];
    this.localCallsign = callsign;
    this.localHeroClass = heroClass;
    this.localHeroLevel = hero?.level ?? 1;
    this.localHeroHunger = Math.round(hero?.hunger ?? 85);
    this.localHeroRavenous = Boolean(hero?.ravenousUnlocked);
  }

  private findLocalOperativeEntity() {
    if (!this.sim || !this.gameMod) return null;
    const entities = this.sim.entities(this.gameMod.CoopOperative);
    for (const ent of entities) {
      if (this.sim.isOwner(ent)) return ent;
    }
    return null;
  }

  private pushLocalLoadoutCommand(): void {
    if (!this.sim || !this.gameMod || this.connectionState !== 'connected') return;
    const ent = this.findLocalOperativeEntity();
    if (!ent) return;
    try {
      this.sim.send(
        this.gameMod.CoopOperative_setLoadout,
        {
          callsign: this.localCallsign,
          heroClass: this.localHeroClass,
          heroLevel: this.localHeroLevel,
          heroHunger: this.localHeroHunger,
          heroRavenous: this.localHeroRavenous,
          ready: this.localReady,
        },
        ent
      );
    } catch {
      // ignore
    }
  }

  private sendVoiceSignal(kind: 'offer' | 'answer' | 'ice', payload: string): void {
    if (!this.sim || !this.gameMod || this.connectionState !== 'connected') return;
    const partner = this.getPartnerMember();
    const toPlayer = partner?.playerId ?? 0;
    try {
      this.sim.send(this.gameMod.CoopMatch_sendVoiceSignal, {
        toPlayer,
        kind,
        payload,
      });
    } catch {
      // ignore
    }
  }

  private readMembers(): CoopMemberSummary[] {
    if (!this.sim || !this.gameMod) return [];
    const match = this.sim.single(this.gameMod.CoopMatchStatics);
    const hostId = match?.hostPlayer ?? 1;
    const entities = this.sim.entities(this.gameMod.CoopOperative);
    const out: CoopMemberSummary[] = [];

    for (const ent of entities) {
      const data = this.sim.get(ent, this.gameMod.CoopOperative);
      if (!data) continue;
      const ownerId = this.sim.ownerOf(ent);
      const pos = this.sim.positionOf(ent);
      const heroCls: ZombieClass = isValidZombieClass(data.heroClass) ? data.heroClass : 'normie';
      out.push({
        playerId: ownerId,
        isLocal: this.sim.isOwner(ent),
        isHost: ownerId === hostId,
        callsign: data.callsign || (ownerId === hostId ? 'COLE-1' : 'RECON-2'),
        heroClass: heroCls,
        heroLevel: data.heroLevel || 1,
        heroHunger: data.heroHunger ?? 85,
        heroRavenous: Boolean(data.heroRavenous),
        ready: Boolean(data.ready),
        speaking: Boolean(data.speaking),
        hp: data.hp ?? 100,
        maxHp: data.maxHp ?? 100,
        downed: Boolean(data.downed),
        downedTimer: data.downedTimer ?? 0,
        x: pos?.x ?? 0,
        y: pos?.y ?? 0,
        z: pos?.z ?? 28,
        yaw: data.yaw ?? Math.PI,
        crouching: Boolean(data.crouching),
        sprinting: Boolean(data.sprinting),
      });
    }

    return out;
  }

  private getPartnerMember(): CoopMemberSummary | null {
    const members = this.readMembers();
    return members.find((m) => !m.isLocal) ?? null;
  }

  private emitLobby(force: boolean): void {
    const now = performance.now();
    if (!force && now - this.lastLobbyEmitTime < 220) return;
    this.lastLobbyEmitTime = now;
    this.callbacks.onLobbyChange(this.getLobbyState());
  }
}
