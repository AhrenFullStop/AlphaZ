// Co-Op partner rig, 3D ping beacon, and state helper encapsulating PurrNet visual runtime.

import * as THREE from 'three';
import { createCoopPartnerMesh, type AnimatedRig } from '../../render/models';
import type { CoopHUDInfo, CoopPingKind } from '../../types';

export interface PartnerSnapshotInput {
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
  connected: boolean;
  callsign?: string;
}

export class CoopSessionBridge {
  public active = false;
  public isHost = true;
  public partnerRig: AnimatedRig | null = null;
  public partnerRingMesh: THREE.Mesh | null = null;
  public readonly partnerPos = new THREE.Vector3();
  public partnerYaw = Math.PI;
  public partnerHp = 100;
  public partnerMaxHp = 100;
  public partnerDowned = false;
  public partnerDownedTimer = 0;
  public partnerCrouching = true;
  public partnerConnected = false;
  public partnerCallsign = 'PARTNER';
  public localDowned = false;
  public localDownedTimer = 0;
  public hudOverride: CoopHUDInfo | null = null;
  public pingMesh: THREE.Mesh | null = null;
  public pingPos: THREE.Vector3 | null = null;
  public pingTimer = 0;

  private readonly entityGroup: THREE.Group;

  constructor(entityGroup: THREE.Group) {
    this.entityGroup = entityGroup;
  }

  public enable(isHost: boolean, partnerCallsign: string, spawnX: number, spawnZ: number): void {
    this.active = true;
    this.isHost = isHost;
    this.partnerCallsign = partnerCallsign;
    this.partnerConnected = true;
    this.partnerPos.set(spawnX + 1.8, 0, spawnZ);
    this.ensureVisuals();
  }

  public ensureVisuals(): void {
    if (!this.partnerRig || !this.partnerRig.group.parent) {
      this.partnerRig = createCoopPartnerMesh();
      this.partnerRig.group.position.copy(this.partnerPos);
      this.entityGroup.add(this.partnerRig.group);
    }
    if (!this.partnerRingMesh || !this.partnerRingMesh.parent) {
      const geo = new THREE.RingGeometry(0.55, 0.78, 24);
      const mat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      this.partnerRingMesh = new THREE.Mesh(geo, mat);
      this.partnerRingMesh.rotation.x = -Math.PI / 2;
      this.partnerRingMesh.position.set(this.partnerPos.x, 0.08, this.partnerPos.z);
      this.entityGroup.add(this.partnerRingMesh);
    }
    if (!this.pingMesh || !this.pingMesh.parent) {
      const geo = new THREE.CylinderGeometry(0.14, 0.28, 3.6, 10);
      const mat = new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.pingMesh = new THREE.Mesh(geo, mat);
      this.pingMesh.visible = false;
      this.entityGroup.add(this.pingMesh);
    }
  }

  public setHudInfo(info: CoopHUDInfo | null): void {
    this.hudOverride = info;
    if (info?.active) {
      this.active = true;
      this.isHost = info.isHost;
      this.partnerConnected = info.partnerConnected;
      this.partnerCallsign = info.partnerCallsign || 'RECON-2';
      this.ensureVisuals();
    }
  }

  public applyPartnerState(state: PartnerSnapshotInput, spawnX: number, spawnZ: number): void {
    if (!this.active) this.enable(this.isHost, state.callsign ?? 'RECON-2', spawnX, spawnZ);
    this.ensureVisuals();
    this.partnerPos.set(state.x, state.y, state.z);
    this.partnerYaw = state.yaw;
    this.partnerHp = state.hp;
    this.partnerMaxHp = state.maxHp || 100;
    this.partnerDowned = state.downed;
    this.partnerDownedTimer = state.downedTimer;
    this.partnerCrouching = state.crouching;
    void state.sprinting;
    this.partnerConnected = state.connected;
    if (state.callsign) this.partnerCallsign = state.callsign;
  }

  public showPing(kind: CoopPingKind, x: number, y: number, z: number): void {
    this.ensureVisuals();
    if (!this.pingMesh) return;
    this.pingPos = new THREE.Vector3(x, y, z);
    this.pingTimer = 4.0;
    const mat = this.pingMesh.material as THREE.MeshBasicMaterial;
    mat.color.setHex(
      kind === 'breach'
        ? 0xf97316
        : kind === 'sync_go'
          ? 0x4ade80
          : kind === 'help'
            ? 0xef4444
            : 0xfacc15
    );
    this.pingMesh.position.set(x, y + 1.8, z);
    this.pingMesh.visible = true;
  }

  public buildHUDInfo(): CoopHUDInfo | null {
    if (!this.active) return null;
    return {
      active: true,
      isHost: this.isHost,
      roomCode: this.hudOverride?.roomCode ?? '',
      partnerConnected: this.partnerConnected,
      partnerCallsign: this.partnerCallsign,
      partnerHp: Math.ceil(this.partnerHp),
      partnerMaxHp: this.partnerMaxHp,
      partnerDowned: this.partnerDowned,
      partnerDownedTimer: Math.ceil(this.partnerDownedTimer),
      localDowned: this.localDowned,
      localDownedTimer: Math.ceil(this.localDownedTimer),
      voiceMode: this.hudOverride?.voiceMode ?? 'ptt',
      voiceConnected: this.hudOverride?.voiceConnected ?? false,
      voiceError: this.hudOverride?.voiceError ?? null,
      pingMs: this.hudOverride?.pingMs ?? 0,
      localSpeaking: this.hudOverride?.localSpeaking ?? false,
      partnerSpeaking: this.hudOverride?.partnerSpeaking ?? false,
      pttActive: this.hudOverride?.pttActive ?? false,
    };
  }

  public clearReferences(): void {
    this.partnerRig = null;
    this.partnerRingMesh = null;
    this.pingMesh = null;
    this.pingPos = null;
    this.pingTimer = 0;
  }
}
