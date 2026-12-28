import * as THREE from 'three';
import { MAX_HERO_DEPLOY_SOLO, ZOMBIE_CLASSES, ZOMBIE_CLASS_ORDER, getHeroEffectiveStats } from '../data/classes';
import {
  COLOSSEUM_TIERS,
  HERO_MOVES,
  STRAIN_COLOR,
  STRAIN_TYPE_BY_CLASS,
  getTypeMultiplier,
  type ColosseumMove,
  type ColosseumTierSpec,
  type StrainType,
} from '../data/colosseumMoves';
import { sound } from '../render/audio';
import { createZombieMesh, type AnimatedRig } from '../render/models';
import { saveStore } from '../state/saveStore';
import type { SaveState, ZombieClass } from '../types';

export interface FighterSnapshot {
  zClass: ZombieClass;
  callsign: string;
  level: number;
  strain: StrainType;
  strainColor: string;
  hp: number;
  maxHp: number;
  alive: boolean;
  bleedTurns: number;
  shockTurns: number;
  armorBreakTurns: number;
  frenzyTurns: number;
  guarding: boolean;
  staggered: boolean;
}

export interface ColosseumHUDState {
  phase: 'tier_select' | 'player_turn' | 'animating' | 'victory' | 'defeat';
  selectedTier: number;
  unlockedTier: number;
  tierName: string;
  handlerName: string;
  playerTeam: FighterSnapshot[];
  playerActiveIdx: number;
  enemyTeam: FighterSnapshot[];
  enemyActiveIdx: number;
  moves: Array<ColosseumMove & { cooldownLeft: number; effectiveness: number }>;
  bioFeed: number;
  canDominate: boolean;
  dominateTargetName: string;
  announcerText: string;
  floatingPop: { id: number; text: string; color: string; side: 'player' | 'enemy' } | null;
  resultSummary: {
    won: boolean;
    xpGained: number;
    supplies: number;
    mutagen: number;
    meat: number;
    leveledHeroes: ZombieClass[];
    recruitedHero: ZombieClass | null;
  } | null;
}

interface FighterRuntime extends FighterSnapshot {
  attack: number;
  speed: number;
  cosmetic: string;
  rig: AnimatedRig;
  cooldowns: Record<string, number>;
  homePos: THREE.Vector3;
  baseYaw: number;
  lungeT: number;
  hitRecoilT: number;
}

export interface ColosseumCallbacks {
  onHUDUpdate: (state: ColosseumHUDState) => void;
  onExitToWorldMap: () => void;
}

/**
 * THE PIT — Underground 3D Zombie Colosseum (Pokémon-style turn-based mini-game).
 * Cole Mercer watches & issues commands from the elevated chain-link stands above a spotlight-lit pit!
 */
export class ColosseumSession {
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly arenaGroup = new THREE.Group();
  private readonly fighterGroup = new THREE.Group();
  private readonly callbacks: ColosseumCallbacks;

  private readonly standsCamPos = new THREE.Vector3(-2.4, 4.25, 7.6);
  private readonly standsCamLook = new THREE.Vector3(0, 1.05, -0.35);
  private readonly camPos = new THREE.Vector3(-2.4, 4.25, 7.6);
  private readonly camLook = new THREE.Vector3(0, 1.05, -0.35);
  private targetCamPos = new THREE.Vector3(-2.4, 4.25, 7.6);
  private targetCamLook = new THREE.Vector3(0, 1.05, -0.35);

  private readonly barrelFlames: THREE.Mesh[] = [];
  private readonly crowdMeshes: THREE.Mesh[] = [];
  private readonly spotL: THREE.SpotLight;
  private readonly spotR: THREE.SpotLight;

  private save: SaveState;
  private phase: ColosseumHUDState['phase'] = 'tier_select';
  private selectedTier = 0;
  private activeTierSpec: ColosseumTierSpec = COLOSSEUM_TIERS[0];

  private playerTeam: FighterRuntime[] = [];
  private playerActiveIdx = 0;
  private enemyTeam: FighterRuntime[] = [];
  private enemyActiveIdx = 0;

  private announcerText = 'CHOOSE A PIT TIER TO ENTER THE ARENA';
  private popSeq = 1;
  private floatingPop: ColosseumHUDState['floatingPop'] = null;
  private resultSummary: ColosseumHUDState['resultSummary'] = null;
  private recruitedHero: ZombieClass | null = null;

  private animTimer = 0;
  private pendingStep: (() => void) | null = null;
  private shake = 0;
  private elapsed = 0;
  private disposed = false;

  constructor(save: SaveState, callbacks: ColosseumCallbacks) {
    this.save = save;
    this.callbacks = callbacks;
    this.selectedTier = Math.min(COLOSSEUM_TIERS.length - 1, save.colosseumTier ?? 0);

    const aspect =
      typeof window !== 'undefined' && window.innerHeight > 0
        ? window.innerWidth / window.innerHeight
        : 16 / 9;
    this.camera = new THREE.PerspectiveCamera(42, aspect, 0.2, 80);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    this.scene.background = new THREE.Color(0x0b1018);
    this.scene.fog = new THREE.FogExp2(0x0b1018, 0.028);
    this.scene.add(this.arenaGroup, this.fighterGroup);

    // Arena stadium lighting (allocated once — zero runtime lights!)
    const hemi = new THREE.HemisphereLight(0xa5cbf5, 0x3b2a1e, 1.55);
    this.scene.add(hemi);

    this.spotL = new THREE.SpotLight(0x7dd3fc, 82, 30, Math.PI * 0.3, 0.5, 1.1);
    this.spotL.position.set(-5.2, 9.2, 2.2);
    this.spotL.target.position.set(-2.3, 0.6, 0);
    this.spotL.castShadow = true;
    this.spotL.shadow.mapSize.set(1024, 1024);

    this.spotR = new THREE.SpotLight(0xffad5a, 82, 30, Math.PI * 0.3, 0.5, 1.1);
    this.spotR.position.set(5.2, 9.2, -1.8);
    this.spotR.target.position.set(2.3, 0.6, 0);
    this.spotR.castShadow = true;
    this.spotR.shadow.mapSize.set(1024, 1024);

    this.scene.add(this.spotL, this.spotL.target, this.spotR, this.spotR.target);

    this.buildPitArena();
    this.previewSelectedTier();
    sound.setRainAmbience(false);
    sound.setTensionLevel(0.28);
    this.emitHUD();
  }

  private buildPitArena(): void {
    // Scarred octagonal concrete fighting floor
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x2c3340, roughness: 0.84, metalness: 0.14 });
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(8.6, 8.8, 0.4, 24), floorMat);
    floor.position.y = -0.2;
    floor.receiveShadow = true;
    this.arenaGroup.add(floor);

    // Painted red fighting ring + centre divider line
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xdc2626, transparent: true, opacity: 0.82, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(4.9, 5.28, 40), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    const midLine = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 9.6), ringMat);
    midLine.rotation.x = -Math.PI / 2;
    midLine.position.y = 0.02;
    this.arenaGroup.add(ring, midLine);

    // Sunken pit retaining walls & chain-link cage posts (keep southern camera arc 100% clear!)
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x1e2533, roughness: 0.9 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.5, metalness: 0.65 });
    const pitWall = new THREE.Mesh(new THREE.CylinderGeometry(9.2, 8.7, 3.4, 16, 1, true), wallMat);
    pitWall.position.y = 1.5;
    pitWall.material.side = THREE.BackSide;
    this.arenaGroup.add(pitWall);

    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      if (Math.sin(ang) > 0.35) continue; // Keep Cole's stands camera view completely unobstructed!
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 5.0, 8), steelMat);
      post.position.set(Math.cos(ang) * 8.4, 2.5, Math.sin(ang) * 8.4);
      this.arenaGroup.add(post);
    }

    // Elevated spectator stands & cheering silhouette spectators along the far northern arc
    const standMat = new THREE.MeshStandardMaterial({ color: 0x161d28, roughness: 0.92 });
    for (let tier = 0; tier < 2; tier++) {
      const r = 10.2 + tier * 1.9;
      const y = 3.1 + tier * 1.1;
      const ledge = new THREE.Mesh(new THREE.RingGeometry(r - 1.2, r + 0.6, 20), standMat);
      ledge.rotation.x = -Math.PI / 2;
      ledge.position.y = y;
      this.arenaGroup.add(ledge);
    }

    const crowdMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.92 });
    for (let i = 0; i < 20; i++) {
      const ang = -Math.PI * 0.92 + (i / 19) * Math.PI * 0.84; // strictly far side (z < -1.5)
      const rad = 10.0 + (i % 2) * 1.65;
      const y = 4.0 + (i % 2) * 1.05;
      const fig = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.72, 4, 8), crowdMat);
      fig.position.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
      this.arenaGroup.add(fig);
      this.crowdMeshes.push(fig);
    }

    // 4 Burning oil drums at pit corners
    const drumMat = new THREE.MeshStandardMaterial({ color: 0x453129, roughness: 0.82, metalness: 0.35 });
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xfb923c });
    for (const [bx, bz] of [[-5.8, -5.2], [5.8, -5.2], [-6.4, 3.6], [6.4, 3.6]]) {
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.44, 1.15, 10), drumMat);
      drum.position.set(bx, 0.58, bz);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.88, 7), flameMat);
      flame.position.set(bx, 1.48, bz);
      this.arenaGroup.add(drum, flame);
      this.barrelFlames.push(flame);
    }
  }

  private clearFighters(): void {
    while (this.fighterGroup.children.length > 0) {
      this.fighterGroup.remove(this.fighterGroup.children[0]);
    }
    this.playerTeam = [];
    this.enemyTeam = [];
  }

  private createFighter(
    zClass: ZombieClass,
    callsign: string,
    level: 1 | 2 | 3 | 4 | 5,
    cosmetic: string,
    side: 'player' | 'enemy',
    heroOverride?: SaveState['heroes'][ZombieClass]
  ): FighterRuntime {
    const spec = ZOMBIE_CLASSES[zClass];
    const stats = heroOverride
      ? getHeroEffectiveStats(heroOverride)
      : {
          maxHp: Math.round(spec.maxHp * (1 + (level - 1) * 0.22)),
          speed: spec.speed * (1 + (level - 1) * 0.07),
          damage: Math.round(spec.damage * (1 + (level - 1) * 0.22)),
        };

    const rig = createZombieMesh(zClass, cosmetic);
    const homePos = side === 'player' ? new THREE.Vector3(-2.35, 0, 0.45) : new THREE.Vector3(2.35, 0, -0.45);
    const baseYaw = side === 'player' ? Math.PI * 0.44 : -Math.PI * 0.56;
    rig.group.position.copy(homePos);
    rig.group.rotation.y = baseYaw;
    rig.group.visible = false;
    this.fighterGroup.add(rig.group);

    const strain = STRAIN_TYPE_BY_CLASS[zClass];
    return {
      zClass,
      callsign,
      level,
      strain,
      strainColor: STRAIN_COLOR[strain],
      hp: stats.maxHp,
      maxHp: stats.maxHp,
      attack: stats.damage,
      speed: stats.speed,
      cosmetic,
      alive: true,
      bleedTurns: 0,
      shockTurns: 0,
      armorBreakTurns: 0,
      frenzyTurns: 0,
      guarding: false,
      staggered: false,
      rig,
      cooldowns: {},
      homePos,
      baseYaw,
      lungeT: 0,
      hitRecoilT: 0,
    };
  }

  private buildSquadForTier(tierIdx: number): void {
    this.clearFighters();
    this.activeTierSpec = COLOSSEUM_TIERS[Math.max(0, Math.min(COLOSSEUM_TIERS.length - 1, tierIdx))];

    // Player team: up to 2 selected unlocked Heroes (fallback to Hound or any unlocked Hero)
    const st = saveStore.getState();
    this.save = st;
    let picks = st.selectedHeroes.filter((c) => st.heroes[c]?.unlocked).slice(0, MAX_HERO_DEPLOY_SOLO);
    if (picks.length === 0) {
      picks = ZOMBIE_CLASS_ORDER.filter((c) => st.heroes[c]?.unlocked).slice(0, MAX_HERO_DEPLOY_SOLO);
    }
    if (picks.length === 0) picks = ['normie'];

    this.playerTeam = picks.map((cls) => {
      const h = st.heroes[cls];
      return this.createFighter(
        cls,
        h?.callsign ?? ZOMBIE_CLASSES[cls].defaultCallsign,
        h?.level ?? 1,
        h?.equippedCosmetic ?? 'default',
        'player',
        h
      );
    });

    this.enemyTeam = this.activeTierSpec.enemies.map((e) =>
      this.createFighter(e.zClass, e.callsign, this.activeTierSpec.enemyLevel, e.cosmetic, 'enemy')
    );

    this.playerActiveIdx = 0;
    this.enemyActiveIdx = 0;
    this.syncActiveVisibility();
  }

  private syncActiveVisibility(): void {
    this.playerTeam.forEach((f, i) => {
      f.rig.group.visible = i === this.playerActiveIdx;
      f.rig.group.position.copy(f.homePos);
      f.rig.group.rotation.y = f.baseYaw;
    });
    this.enemyTeam.forEach((f, i) => {
      f.rig.group.visible = i === this.enemyActiveIdx;
      f.rig.group.position.copy(f.homePos);
      f.rig.group.rotation.y = f.baseYaw;
    });
  }

  public selectTier(tierIdx: number): void {
    const maxUnlocked = Math.min(COLOSSEUM_TIERS.length - 1, this.save.colosseumTier ?? 0);
    if (tierIdx > maxUnlocked) return;
    this.selectedTier = tierIdx;
    sound.playClick();
    this.previewSelectedTier();
    this.emitHUD();
  }

  private previewSelectedTier(): void {
    this.buildSquadForTier(this.selectedTier);
    this.phase = 'tier_select';
    this.resultSummary = null;
    this.recruitedHero = null;
    this.targetCamPos.copy(this.standsCamPos);
    this.targetCamLook.copy(this.standsCamLook);
    this.announcerText = `${this.activeTierSpec.name} — ${this.activeTierSpec.handler}`;
  }

  public startBout(): void {
    this.buildSquadForTier(this.selectedTier);
    this.phase = 'player_turn';
    this.resultSummary = null;
    this.recruitedHero = null;
    this.floatingPop = null;
    this.targetCamPos.copy(this.standsCamPos);
    this.targetCamLook.copy(this.standsCamLook);
    const p = this.playerTeam[this.playerActiveIdx];
    const e = this.enemyTeam[this.enemyActiveIdx];
    sound.playHordeRoar();
    this.announcerText = `BOUT LIVE! ${p.callsign} (${p.strain}) vs ${e.callsign} (${e.strain}) — CALL YOUR MOVE!`;
    this.emitHUD();
  }

  private tickCooldowns(f: FighterRuntime): void {
    for (const k of Object.keys(f.cooldowns)) {
      if (f.cooldowns[k] > 0) f.cooldowns[k] -= 1;
    }
    if (f.bleedTurns > 0) {
      f.bleedTurns -= 1;
      const dot = Math.max(4, Math.round(f.maxHp * 0.08));
      f.hp = Math.max(1, f.hp - dot);
    }
    if (f.shockTurns > 0) f.shockTurns -= 1;
    if (f.armorBreakTurns > 0) f.armorBreakTurns -= 1;
    if (f.frenzyTurns > 0) f.frenzyTurns -= 1;
  }

  private applyMove(attacker: FighterRuntime, defender: FighterRuntime, move: ColosseumMove, attackerSide: 'player' | 'enemy'): string {
    const defSide: 'player' | 'enemy' = attackerSide === 'player' ? 'enemy' : 'player';
    if (move.cooldown > 0) attacker.cooldowns[move.id] = move.cooldown + 1;
    attacker.guarding = false;

    // Swing camera dramatically toward action
    if (attackerSide === 'player') {
      this.targetCamPos.set(-1.1, 3.2, 6.2);
      this.targetCamLook.set(1.4, 1.15, -0.3);
    } else {
      this.targetCamPos.set(1.8, 3.2, 6.2);
      this.targetCamLook.set(-1.4, 1.15, 0.3);
    }

    if (move.power <= 0) {
      if (move.effect === 'guard') {
        attacker.guarding = true;
        const heal = Math.round(attacker.maxHp * 0.15);
        attacker.hp = Math.min(attacker.maxHp, attacker.hp + heal);
        sound.playScan();
        this.floatingPop = { id: this.popSeq++, text: `GUARD +${heal}`, color: '#38bdf8', side: attackerSide };
        return `${attacker.callsign} used ${move.name}! Brace DEF & +${heal} HP.`;
      }
      if (move.effect === 'frenzy') {
        attacker.frenzyTurns = 2;
        sound.playHeroCall(attacker.zClass);
        this.floatingPop = { id: this.popSeq++, text: 'FRENZY +45%', color: '#f59e0b', side: attackerSide };
        return `${attacker.callsign} roared ${move.name}! Attack surged!`;
      }
    }

    attacker.lungeT = 0.45;
    if (Math.random() > move.accuracy) {
      sound.playClick();
      this.floatingPop = { id: this.popSeq++, text: 'MISSED!', color: '#94a3b8', side: defSide };
      return `${attacker.callsign} used ${move.name} — missed!`;
    }

    const typeMult = getTypeMultiplier(move.type, defender.strain);
    const atkBuff = attacker.frenzyTurns > 0 ? 1.45 : 1.0;
    const defDebuff = defender.armorBreakTurns > 0 ? 1.3 : 1.0;
    const guardCut = defender.guarding ? 0.5 : 1.0;
    const shockCut = attacker.shockTurns > 0 ? 0.8 : 1.0;
    const raw = (move.power + attacker.attack * 0.55) * typeMult * atkBuff * defDebuff * guardCut * shockCut;
    const dmg = Math.max(5, Math.round(raw * (0.92 + Math.random() * 0.16)));

    defender.hp = Math.max(0, defender.hp - dmg);
    defender.hitRecoilT = 0.36;
    this.shake = typeMult > 1 ? 0.34 : 0.18;

    if (move.effect === 'volatile_burst') {
      sound.playExplosion();
      const recoil = Math.max(6, Math.round(attacker.maxHp * 0.14));
      attacker.hp = Math.max(1, attacker.hp - recoil);
    } else if (typeMult > 1) {
      sound.playHeadshot();
    } else {
      sound.playBite();
    }

    let suffix = '';
    if (move.effect === 'bleed') {
      defender.bleedTurns = 2;
      suffix = ' • BLEEDING!';
    } else if (move.effect === 'armor_break') {
      defender.armorBreakTurns = 2;
      suffix = ' • ARMOR BROKEN!';
    } else if (move.effect === 'shock') {
      defender.shockTurns = 2;
      suffix = ' • SHOCKED!';
    } else if (move.effect === 'stagger' && Math.random() < 0.45) {
      defender.staggered = true;
      suffix = ' • STAGGERED!';
    } else if (move.effect === 'drain') {
      const heal = Math.max(6, Math.round(dmg * 0.4));
      attacker.hp = Math.min(attacker.maxHp, attacker.hp + heal);
      suffix = ` • +${heal} HP!`;
    }

    const effTag = typeMult > 1 ? 'SUPER! ' : typeMult < 1 ? 'RESIST ' : '';
    this.floatingPop = {
      id: this.popSeq++,
      text: `${effTag}-${dmg}`,
      color: typeMult > 1 ? '#fde047' : typeMult < 1 ? '#94a3b8' : '#ef4444',
      side: defSide,
    };

    if (defender.hp <= 0) {
      defender.alive = false;
      sound.playScream();
    }

    return `${attacker.callsign} hit ${move.name} for ${dmg}!${typeMult > 1 ? ' SUPER EFFECTIVE!' : typeMult < 1 ? ' Resisted.' : ''}${suffix}`;
  }

  public useMove(moveId: string): void {
    if (this.phase !== 'player_turn') return;
    const player = this.playerTeam[this.playerActiveIdx];
    const enemy = this.enemyTeam[this.enemyActiveIdx];
    if (!player || !enemy || !player.alive) return;
    const move = HERO_MOVES[player.zClass].find((m) => m.id === moveId);
    if (!move || (player.cooldowns[move.id] ?? 0) > 0) return;

    this.phase = 'animating';
    this.tickCooldowns(player);
    this.announcerText = this.applyMove(player, enemy, move, 'player');
    this.emitHUD();

    this.scheduleNext(0.62, () => this.afterPlayerAction());
  }

  public swapFighter(): void {
    if (this.phase !== 'player_turn' || this.playerTeam.length < 2) return;
    const nextIdx = this.playerActiveIdx === 0 ? 1 : 0;
    if (!this.playerTeam[nextIdx]?.alive) return;
    this.playerActiveIdx = nextIdx;
    this.syncActiveVisibility();
    const active = this.playerTeam[this.playerActiveIdx];
    sound.playHeroCall(active.zClass);
    this.phase = 'animating';
    this.announcerText = `TAG IN! Cole sent ${active.callsign} (${active.strain}) into the pit!`;
    this.emitHUD();
    this.scheduleNext(0.55, () => this.runEnemyTurn());
  }

  public feedActiveFighter(): void {
    if (this.phase !== 'player_turn') return;
    const st = saveStore.getState();
    const player = this.playerTeam[this.playerActiveIdx];
    if (!player || !player.alive || st.bioFeed < 1) return;
    saveStore.addBioFeed(-1);
    this.save = saveStore.getState();
    const heal = Math.round(player.maxHp * 0.45);
    player.hp = Math.min(player.maxHp, player.hp + heal);
    player.frenzyTurns = 2;
    sound.playBite();
    this.floatingPop = { id: this.popSeq++, text: `MEAT +${heal} & FRENZY`, color: '#4ade80', side: 'player' };
    this.phase = 'animating';
    this.announcerText = `Cole tossed Fresh Meat! ${player.callsign} healed +${heal} HP & entered FRENZY!`;
    this.emitHUD();
    this.scheduleNext(0.58, () => this.runEnemyTurn());
  }

  /** Pokémon-inspired Alpha Dominance: recruit an unowned weakened enemy specialist into your pack! */
  public dominateEnemy(): void {
    if (this.phase !== 'player_turn') return;
    const enemy = this.enemyTeam[this.enemyActiveIdx];
    if (!enemy || !enemy.alive) return;
    const alreadyOwned = Boolean(this.save.heroes[enemy.zClass]?.unlocked);
    if (alreadyOwned || enemy.hp / enemy.maxHp > 0.48) return;

    this.phase = 'animating';
    enemy.alive = false;
    enemy.hp = 0;
    this.recruitedHero = enemy.zClass;
    sound.playHeroUnlock();
    this.floatingPop = { id: this.popSeq++, text: `${ZOMBIE_CLASSES[enemy.zClass].defaultCallsign} DOMINATED!`, color: '#4ade80', side: 'enemy' };
    this.announcerText = `ALPHA DOMINANCE! ${enemy.callsign} bowed to Cole and joined your Specialist Pack!`;
    this.emitHUD();
    this.scheduleNext(0.7, () => this.afterPlayerAction());
  }

  private afterPlayerAction(): void {
    const enemy = this.enemyTeam[this.enemyActiveIdx];
    if (!enemy.alive) {
      const nextEnemy = this.enemyTeam.findIndex((f) => f.alive);
      if (nextEnemy === -1) {
        this.finishBout(true);
        return;
      }
      this.enemyActiveIdx = nextEnemy;
      this.syncActiveVisibility();
      const foe = this.enemyTeam[this.enemyActiveIdx];
      sound.playHeroCall(foe.zClass);
      this.targetCamPos.copy(this.standsCamPos);
      this.targetCamLook.copy(this.standsCamLook);
      this.announcerText = `${this.activeTierSpec.handler} sent out ${foe.callsign} (${foe.strain})!`;
      this.phase = 'player_turn';
      this.emitHUD();
      return;
    }
    this.runEnemyTurn();
  }

  private runEnemyTurn(): void {
    const enemy = this.enemyTeam[this.enemyActiveIdx];
    const player = this.playerTeam[this.playerActiveIdx];
    if (!enemy || !enemy.alive || !player) {
      this.finishBout(true);
      return;
    }

    this.tickCooldowns(enemy);
    if (enemy.staggered) {
      enemy.staggered = false;
      this.targetCamPos.copy(this.standsCamPos);
      this.targetCamLook.copy(this.standsCamLook);
      this.announcerText = `${enemy.callsign} is STAGGERED and loses its turn!`;
      this.phase = 'player_turn';
      this.emitHUD();
      return;
    }

    // Smart AI picks best available move considering strain matchups
    const moves = HERO_MOVES[enemy.zClass].filter((m) => (enemy.cooldowns[m.id] ?? 0) <= 0);
    let best = moves[0];
    let bestScore = -1;
    for (const m of moves) {
      const mult = getTypeMultiplier(m.type, player.strain);
      const score = (m.power > 0 ? m.power * mult : enemy.hp < enemy.maxHp * 0.45 && m.effect === 'guard' ? 34 : 18) + Math.random() * 10;
      if (score > bestScore) {
        bestScore = score;
        best = m;
      }
    }

    this.announcerText = this.applyMove(enemy, player, best, 'enemy');
    this.emitHUD();
    this.scheduleNext(0.62, () => this.afterEnemyAction());
  }

  private afterEnemyAction(): void {
    this.targetCamPos.copy(this.standsCamPos);
    this.targetCamLook.copy(this.standsCamLook);

    const player = this.playerTeam[this.playerActiveIdx];
    if (!player.alive) {
      const nextAlive = this.playerTeam.findIndex((f) => f.alive);
      if (nextAlive === -1) {
        this.finishBout(false);
        return;
      }
      this.playerActiveIdx = nextAlive;
      this.syncActiveVisibility();
      const sub = this.playerTeam[this.playerActiveIdx];
      sound.playHeroCall(sub.zClass);
      this.announcerText = `${player.callsign} went down! ${sub.callsign} leaps into the pit!`;
    }
    this.phase = 'player_turn';
    this.emitHUD();
  }

  private finishBout(won: boolean): void {
    this.targetCamPos.copy(this.standsCamPos);
    this.targetCamLook.copy(this.standsCamLook);
    this.phase = won ? 'victory' : 'defeat';

    const t = this.activeTierSpec;
    const xpGained = won ? t.rewardXp : Math.round(t.rewardXp * 0.3);
    const supplies = won ? t.rewardSupplies : Math.round(t.rewardSupplies * 0.25);
    const mutagen = won ? t.rewardMutagen : Math.round(t.rewardMutagen * 0.25);
    const meat = won ? t.rewardMeat : 0;

    const outcome = saveStore.recordColosseumResult({
      won,
      tierIndex: t.tierIndex,
      participants: this.playerTeam.map((f) => f.zClass),
      xpPerHero: xpGained,
      supplies,
      mutagen,
      bioFeed: meat,
      recruitedHero: this.recruitedHero,
    });
    this.save = saveStore.getState();

    if (won) sound.playVictory();
    else sound.playDefeat();

    this.resultSummary = {
      won,
      xpGained,
      supplies,
      mutagen,
      meat,
      leveledHeroes: outcome.leveledHeroes,
      recruitedHero: outcome.recruitedNew ? this.recruitedHero : null,
    };
    this.announcerText = won
      ? `VICTORY IN ${t.name}! +${xpGained} HERO XP • +${supplies} SUP • +${mutagen} MUT`
      : `KNOCKOUT! Your squad still earned +${xpGained} Battle XP.`;
    this.emitHUD();
  }

  private scheduleNext(sec: number, fn: () => void): void {
    this.animTimer = sec;
    this.pendingStep = fn;
  }

  public exitArena(): void {
    sound.playClick();
    this.callbacks.onExitToWorldMap();
  }

  public resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  public update(dt: number): void {
    if (this.disposed) return;
    const step = Math.min(Math.max(dt, 0.001), 0.05);
    this.elapsed += step;

    if (this.pendingStep) {
      this.animTimer -= step;
      if (this.animTimer <= 0) {
        const fn = this.pendingStep;
        this.pendingStep = null;
        fn();
      }
    }

    // Smooth cinematic camera from the stands + subtle impact shake
    const lerp = 1 - Math.exp(-6.5 * step);
    this.camPos.lerp(this.targetCamPos, lerp);
    this.camLook.lerp(this.targetCamLook, lerp);
    this.shake = Math.max(0, this.shake - step * 1.4);
    const sx = (Math.random() - 0.5) * this.shake;
    const sy = (Math.random() - 0.5) * this.shake;
    this.camera.position.set(
      this.camPos.x + Math.sin(this.elapsed * 0.5) * 0.14 + sx,
      this.camPos.y + Math.cos(this.elapsed * 0.4) * 0.06 + sy,
      this.camPos.z
    );
    this.camera.lookAt(this.camLook);

    // Animate barrel flames & cheering stands silhouettes
    for (let i = 0; i < this.barrelFlames.length; i++) {
      this.barrelFlames[i].scale.y = 0.82 + Math.sin(this.elapsed * 12 + i * 2.1) * 0.28;
    }
    for (let i = 0; i < this.crowdMeshes.length; i++) {
      const base = 4.1 + (i % 2) * 1.05;
      this.crowdMeshes[i].position.y = base + Math.abs(Math.sin(this.elapsed * 3.8 + i * 0.9)) * 0.14;
    }

    // Animate active 3D fighters (lunge, hit recoil, idle stance, KO)
    const animFighter = (f: FighterRuntime | undefined, dirSign: number): void => {
      if (!f || !f.rig.group.visible) return;
      if (f.lungeT > 0) {
        f.lungeT = Math.max(0, f.lungeT - step);
        const arc = Math.sin((f.lungeT / 0.45) * Math.PI);
        f.rig.group.position.x = f.homePos.x + dirSign * arc * 2.4;
        f.rig.update(step, 5.5, 'attack', this.elapsed);
      } else if (f.hitRecoilT > 0) {
        f.hitRecoilT = Math.max(0, f.hitRecoilT - step);
        const back = Math.sin((f.hitRecoilT / 0.36) * Math.PI);
        f.rig.group.position.x = f.homePos.x - dirSign * back * 0.55;
        f.rig.update(step, 0, 'idle', this.elapsed);
      } else {
        f.rig.group.position.copy(f.homePos);
        f.rig.update(step, 0, f.alive ? 'idle' : 'dead', this.elapsed);
      }
    };
    animFighter(this.playerTeam[this.playerActiveIdx], 1);
    animFighter(this.enemyTeam[this.enemyActiveIdx], -1);
  }

  public render(renderer: THREE.WebGLRenderer): void {
    if (this.disposed) return;
    renderer.shadowMap.needsUpdate = true;
    renderer.render(this.scene, this.camera);
  }

  public getHUDState(): ColosseumHUDState {
    const p = this.playerTeam[this.playerActiveIdx];
    const e = this.enemyTeam[this.enemyActiveIdx];
    const moves = p
      ? HERO_MOVES[p.zClass].map((m) => ({
          ...m,
          cooldownLeft: p.cooldowns[m.id] ?? 0,
          effectiveness: e ? getTypeMultiplier(m.type, e.strain) : 1.0,
        }))
      : [];
    const canDominate = Boolean(
      this.phase === 'player_turn' &&
        e &&
        e.alive &&
        !this.save.heroes[e.zClass]?.unlocked &&
        e.hp / Math.max(1, e.maxHp) <= 0.48
    );

    const toSnap = (f: FighterRuntime): FighterSnapshot => ({
      zClass: f.zClass,
      callsign: f.callsign,
      level: f.level,
      strain: f.strain,
      strainColor: f.strainColor,
      hp: f.hp,
      maxHp: f.maxHp,
      alive: f.alive,
      bleedTurns: f.bleedTurns,
      shockTurns: f.shockTurns,
      armorBreakTurns: f.armorBreakTurns,
      frenzyTurns: f.frenzyTurns,
      guarding: f.guarding,
      staggered: f.staggered,
    });

    return {
      phase: this.phase,
      selectedTier: this.selectedTier,
      unlockedTier: Math.min(COLOSSEUM_TIERS.length - 1, this.save.colosseumTier ?? 0),
      tierName: this.activeTierSpec.name,
      handlerName: this.activeTierSpec.handler,
      playerTeam: this.playerTeam.map(toSnap),
      playerActiveIdx: this.playerActiveIdx,
      enemyTeam: this.enemyTeam.map(toSnap),
      enemyActiveIdx: this.enemyActiveIdx,
      moves,
      bioFeed: this.save.bioFeed,
      canDominate,
      dominateTargetName: e ? ZOMBIE_CLASSES[e.zClass].defaultCallsign : '',
      announcerText: this.announcerText,
      floatingPop: this.floatingPop,
      resultSummary: this.resultSummary,
    };
  }

  private emitHUD(): void {
    this.callbacks.onHUDUpdate(this.getHUDState());
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.pendingStep = null;
    sound.setTensionLevel(0);
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material?.dispose();
      }
    });
  }
}
