import {
  Events,
  Match,
  MatchEvent,
  Simulated,
  Vec3,
  command,
  local,
  noPlayer,
  on,
  withOwnership,
  type PlayerID,
  type Sender,
  type f32,
  type i32,
} from '@purrnet/cheetah';

export interface CoopBusPing {
  sender: number;
  kind: number;
  x: number;
  y: number;
  z: number;
}

export interface CoopBusAction {
  sender: number;
  kind: string;
  targetId: string;
  x: number;
  y: number;
  z: number;
  extra: number;
}

export interface CoopBusVoiceSignal {
  fromPlayer: number;
  toPlayer: number;
  kind: string;
  payload: string;
}

export interface CoopBusSnapshot {
  seq: number;
  payload: string;
}

/** Local browser-only event callbacks invoked by @local handlers (never inside WASM). */
export const coopSimBus: {
  onPing: ((ev: CoopBusPing) => void) | null;
  onAction: ((ev: CoopBusAction) => void) | null;
  onVoiceSignal: ((ev: CoopBusVoiceSignal) => void) | null;
  onSnapshot: ((ev: CoopBusSnapshot) => void) | null;
} = {
  onPing: null,
  onAction: null,
  onVoiceSignal: null,
  onSnapshot: null,
};

export class CoopPingEvent extends MatchEvent {
  sender: PlayerID = noPlayer;
  kind: i32 = 0;
  x: f32 = 0;
  y: f32 = 0;
  z: f32 = 0;
}

export class CoopActionEvent extends MatchEvent {
  sender: PlayerID = noPlayer;
  kind: string = '';
  targetId: string = '';
  x: f32 = 0;
  y: f32 = 0;
  z: f32 = 0;
  extra: i32 = 0;
}

export class CoopVoiceSignalEvent extends MatchEvent {
  fromPlayer: PlayerID = noPlayer;
  toPlayer: PlayerID = noPlayer;
  kind: string = '';
  payload: string = '';
}

export class CoopSnapshotEvent extends MatchEvent {
  seq: i32 = 0;
  payload: string = '';
}

/**
 * Deterministic player operative entity replicated across both browsers at 30Hz
 * with built-in PurrNet Cheetah position interpolation and rollback prediction.
 */
export class CoopOperative extends Simulated {
  yaw: f32 = 0;
  crouching: boolean = false;
  sprinting: boolean = false;
  aiming: boolean = false;
  weaponIdx: i32 = 0;
  hp: i32 = 100;
  maxHp: i32 = 100;
  downed: boolean = false;
  downedTimer: f32 = 0;
  reviving: boolean = false;
  speaking: boolean = false;
  ready: boolean = false;
  callsign: string = 'ALPHA';
  heroClass: string = 'normie';
  heroLevel: i32 = 1;
  heroHunger: i32 = 100;
  heroRavenous: boolean = false;
  dropX: f32 = 0;
  dropZ: f32 = 22;
  dropTargetId: string = '';

  @on(Events.PlayerJoined)
  static onPlayerJoined(e: Events.PlayerJoined): void {
    if (CoopMatch.hostPlayer === noPlayer) {
      CoopMatch.hostPlayer = e.player;
    }
    let count: i32 = 0;
    for (const op of CoopOperative.findAll()) {
      if (op.owner === e.player) return;
      count += 1;
    }
    const offsetX: f32 = count === 0 ? -1.4 : 1.4;
    CoopOperative.spawn({
      position: new Vec3(offsetX, 0, 28),
      owner: e.player,
    });
  }

  @on(Events.PlayerLeft)
  static onPlayerLeft(e: Events.PlayerLeft): void {
    for (const op of CoopOperative.findAll()) {
      if (op.owner === e.player) {
        op.destroy();
      }
    }
  }

  @command
  @withOwnership
  updatePose(
    x: f32,
    y: f32,
    z: f32,
    yaw: f32,
    crouching: boolean,
    sprinting: boolean,
    aiming: boolean,
    weaponIdx: i32,
    hp: i32,
    maxHp: i32,
    downed: boolean,
    downedTimer: f32,
    reviving: boolean,
    speaking: boolean
  ): void {
    this.position = new Vec3(x, y, z);
    this.yaw = yaw;
    this.crouching = crouching;
    this.sprinting = sprinting;
    this.aiming = aiming;
    this.weaponIdx = weaponIdx;
    this.hp = hp;
    this.maxHp = maxHp;
    this.downed = downed;
    this.downedTimer = downedTimer;
    this.reviving = reviving;
    this.speaking = speaking;
  }

  @command
  @withOwnership
  setLoadout(
    callsign: string,
    heroClass: string,
    heroLevel: i32,
    heroHunger: i32,
    heroRavenous: boolean,
    ready: boolean
  ): void {
    this.callsign = callsign;
    this.heroClass = heroClass;
    this.heroLevel = heroLevel;
    this.heroHunger = heroHunger;
    this.heroRavenous = heroRavenous;
    this.ready = ready;
  }

  @command
  @withOwnership
  setBlueprintDrop(dropX: f32, dropZ: f32, dropTargetId: string): void {
    this.dropX = dropX;
    this.dropZ = dropZ;
    this.dropTargetId = dropTargetId;
  }
}

/**
 * Shared 2-player co-op room state, synchronized Go-Codes, tactical 3D pings,
 * host world delta snapshots, and built-in WebRTC voice signaling.
 */
export class CoopMatch extends Simulated {
  static hostPlayer: PlayerID = noPlayer;
  static phase: i32 = 0; // 0 = lobby, 1 = raid, 2 = ended
  static levelId: string = 'r1_s1_oakridge';
  static raidNonce: i32 = 0;
  static goATriggered: boolean = false;
  static goBTriggered: boolean = false;
  static lastSnapshotSeq: i32 = 0;
  static lastSnapshot: string = '';

  @command
  static setLevel(levelId: string, sender: Sender = noPlayer): void {
    if (sender === CoopMatch.hostPlayer || CoopMatch.hostPlayer === noPlayer) {
      CoopMatch.levelId = levelId;
    }
  }

  @command
  static launchRaid(levelId: string, sender: Sender = noPlayer): void {
    if (sender === CoopMatch.hostPlayer || CoopMatch.hostPlayer === noPlayer) {
      CoopMatch.levelId = levelId;
      CoopMatch.phase = 1;
      CoopMatch.raidNonce += 1;
      CoopMatch.goATriggered = false;
      CoopMatch.goBTriggered = false;
      CoopMatch.lastSnapshotSeq = 0;
      CoopMatch.lastSnapshot = '';
    }
  }

  @command
  static endRaid(sender: Sender = noPlayer): void {
    if (sender === CoopMatch.hostPlayer || CoopMatch.hostPlayer === noPlayer) {
      CoopMatch.phase = 0;
      CoopMatch.goATriggered = false;
      CoopMatch.goBTriggered = false;
      for (const op of CoopOperative.findAll()) {
        op.ready = false;
        op.downed = false;
        op.downedTimer = 0;
      }
    }
  }

  @command
  static triggerGo(slot: i32, sender: Sender = noPlayer): void {
    if (slot === 0) CoopMatch.goATriggered = true;
    else CoopMatch.goBTriggered = true;
    Match.send(CoopActionEvent, {
      sender,
      kind: slot === 0 ? 'go_a' : 'go_b',
      targetId: '',
      x: 0,
      y: 0,
      z: 0,
      extra: slot,
    });
  }

  @command
  static sendPing(kind: i32, x: f32, y: f32, z: f32, sender: Sender = noPlayer): void {
    Match.send(CoopPingEvent, {
      sender,
      kind,
      x,
      y,
      z,
    });
  }

  @command
  static sendAction(
    kind: string,
    targetId: string,
    x: f32,
    y: f32,
    z: f32,
    extra: i32,
    sender: Sender = noPlayer
  ): void {
    Match.send(CoopActionEvent, {
      sender,
      kind,
      targetId,
      x,
      y,
      z,
      extra,
    });
  }

  @command
  static sendVoiceSignal(
    toPlayer: PlayerID,
    kind: string,
    payload: string,
    sender: Sender = noPlayer
  ): void {
    Match.send(CoopVoiceSignalEvent, {
      fromPlayer: sender,
      toPlayer,
      kind,
      payload,
    });
  }

  @command
  static pushWorldSnapshot(seq: i32, payload: string, sender: Sender = noPlayer): void {
    if (sender === CoopMatch.hostPlayer || CoopMatch.hostPlayer === noPlayer) {
      CoopMatch.lastSnapshotSeq = seq;
      CoopMatch.lastSnapshot = payload;
      Match.send(CoopSnapshotEvent, { seq, payload });
    }
  }

  @on(CoopPingEvent)
  @local
  static handlePingLocal(e: CoopPingEvent): void {
    coopSimBus.onPing?.({
      sender: Number(e.sender),
      kind: e.kind,
      x: e.x,
      y: e.y,
      z: e.z,
    });
  }

  @on(CoopActionEvent)
  @local
  static handleActionLocal(e: CoopActionEvent): void {
    coopSimBus.onAction?.({
      sender: Number(e.sender),
      kind: e.kind,
      targetId: e.targetId,
      x: e.x,
      y: e.y,
      z: e.z,
      extra: e.extra,
    });
  }

  @on(CoopVoiceSignalEvent)
  @local
  static handleVoiceSignalLocal(e: CoopVoiceSignalEvent): void {
    coopSimBus.onVoiceSignal?.({
      fromPlayer: Number(e.fromPlayer),
      toPlayer: Number(e.toPlayer),
      kind: e.kind,
      payload: e.payload,
    });
  }

  @on(CoopSnapshotEvent)
  @local
  static handleSnapshotLocal(e: CoopSnapshotEvent): void {
    coopSimBus.onSnapshot?.({
      seq: e.seq,
      payload: e.payload,
    });
  }
}
