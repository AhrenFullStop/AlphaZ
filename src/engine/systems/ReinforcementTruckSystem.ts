import * as THREE from 'three';
import { createReinforcementTruckMesh } from '../../render/props/hazardsVehicles';

export type TruckState = 'idle' | 'driving_in' | 'arrived' | 'destroyed';

/**
 * Manages a single pre-allocated armored reinforcement truck (ZERO PointLights -> programsDelta === 0).
 * Added hidden to envGroup at level load & warmed up in LevelSession.warmUp().
 */
export class ReinforcementTruckSystem {
  public readonly mesh: THREE.Group;
  public state: TruckState = 'idle';
  public hp = 90;
  private startZ: number;
  private stopZ: number;
  private spawnedCount = 0;
  private deployTimer = 0;
  private sirenTimer = 0;
  private blocked = false;
  private readonly sirenRedMeshes: THREE.Mesh[] = [];
  private readonly sirenBlueMeshes: THREE.Mesh[] = [];

  constructor(envGroup: THREE.Group, mapDepth: number, compoundMaxZ: number, blocked: boolean) {
    this.blocked = blocked;
    this.startZ = mapDepth * 0.5 + 8;
    this.stopZ = Math.min(mapDepth * 0.5 - 3, compoundMaxZ + 4.4);
    this.mesh = createReinforcementTruckMesh();
    this.mesh.position.set(0, 0, this.startZ);
    this.mesh.visible = false;
    this.mesh.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        if (o.userData.sirenRed) this.sirenRedMeshes.push(o);
        if (o.userData.sirenBlue) this.sirenBlueMeshes.push(o);
      }
    });
    envGroup.add(this.mesh);
  }

  public reset(blocked?: boolean): void {
    if (blocked !== undefined) this.blocked = blocked;
    this.state = 'idle';
    this.hp = 90;
    this.spawnedCount = 0;
    this.deployTimer = 0;
    this.sirenTimer = 0;
    this.mesh.position.set(0, 0, this.startZ);
    this.mesh.rotation.set(0, 0, 0);
    this.mesh.visible = false;
  }

  public trigger(): boolean {
    if (this.blocked || this.state !== 'idle') return false;
    this.state = 'driving_in';
    this.mesh.position.set(0, 0, this.startZ);
    this.mesh.visible = true;
    return true;
  }

  public getPosition(): THREE.Vector3 {
    return this.mesh.position;
  }

  public isActiveTarget(): boolean {
    return this.state === 'driving_in' || this.state === 'arrived';
  }

  /** Returns true if this hit destroyed the truck (ambush bonus!). */
  public damage(amount: number): boolean {
    if (!this.isActiveTarget()) return false;
    this.hp -= Math.max(0, amount);
    if (this.hp <= 0) {
      this.hp = 0;
      this.state = 'destroyed';
      this.mesh.rotation.z = 0.08;
      this.mesh.position.y = -0.1;
      for (const m of this.sirenRedMeshes) m.visible = false;
      for (const m of this.sirenBlueMeshes) m.visible = false;
      return true;
    }
    return false;
  }

  public checkBlast(origin: { x: number; z: number }, radius: number, dmg: number): boolean {
    if (!this.isActiveTarget()) return false;
    const d = Math.hypot(origin.x - this.mesh.position.x, origin.z - this.mesh.position.z);
    if (d <= radius + 2.4) {
      return this.damage(dmg);
    }
    return false;
  }

  public update(dt: number, onSpawnGuard: (x: number, z: number) => void): void {
    if (this.state === 'idle' || this.state === 'destroyed') return;

    this.sirenTimer += dt * 9;
    const redOn = Math.floor(this.sirenTimer) % 2 === 0;
    for (const m of this.sirenRedMeshes) m.visible = redOn;
    for (const m of this.sirenBlueMeshes) m.visible = !redOn;

    if (this.state === 'driving_in') {
      const speed = 10.5;
      const nextZ = this.mesh.position.z - speed * dt;
      if (nextZ <= this.stopZ) {
        this.mesh.position.z = this.stopZ;
        this.state = 'arrived';
        this.deployTimer = 0.6;
      } else {
        this.mesh.position.z = nextZ;
      }
      return;
    }

    if (this.state === 'arrived' && this.spawnedCount < 2) {
      this.deployTimer -= dt;
      if (this.deployTimer <= 0) {
        const side = this.spawnedCount === 0 ? -2.4 : 2.4;
        onSpawnGuard(this.mesh.position.x + side, this.mesh.position.z - 0.8);
        this.spawnedCount++;
        this.deployTimer = 1.4;
      }
    }
  }
}
