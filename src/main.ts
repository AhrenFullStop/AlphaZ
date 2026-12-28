import * as THREE from 'three';
import './ui/styles.css';

import { ALPHA_UPGRADES, ZOMBIE_CLASSES, ZOMBIE_CLASS_ORDER } from './data/classes';
import { ALL_LEVELS, getLevelById } from './data/levels';
import { LevelSession, type MissionResultPayload } from './engine/LevelSession';
import { OverworldSession } from './engine/OverworldSession';
import { CoopManager } from './net/CoopManager';
import { preloadCharacterModels } from './render/gltfRig';
import { sound } from './render/audio';
import { LairDioramaScene } from './render/lairScene';
import { saveStore } from './state/saveStore';
import { OPENING_STORY_BEATS } from './data/dialogue';
import type {
  AppScreen,
  GameSettings,
  GraphicsQuality,
  HordeCounts,
  LairTab,
  LevelDef,
  MissionHUDState,
  MissionPhase,
  SaveState,
  ZombieClass,
} from './types';
import { BlueprintHUD } from './ui/BlueprintHUD';
import { CoopLobbyUI } from './ui/CoopLobbyUI';
import { DebriefUI } from './ui/DebriefUI';
import { LairHubUI } from './ui/LairHubUI';
import { MainMenuUI } from './ui/MainMenuUI';
import { OverworldHUD } from './ui/OverworldHUD';
import { RaidHUD } from './ui/RaidHUD';
import { InputController } from './ui/TouchControls';
import { StoryUI, preloadStoryArt } from './ui/StoryUI';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const uiLayer = document.getElementById('ui-layer') as HTMLElement;

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const isSoftwareRenderer = ((): boolean => {
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (!dbg) return false;
    const gpu = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '');
    return /swiftshader|llvmpipe|software/i.test(gpu);
  } catch {
    return false;
  }
})();

let targetMaxPr = 1.5;
let currentPr = 1;

function applyRendererQuality(quality: GraphicsQuality): void {
  const dpr = window.devicePixelRatio || 1;
  targetMaxPr = quality === 'low' ? 1 : quality === 'medium' ? 1.5 : Math.min(dpr, 2);
  currentPr = Math.min(dpr, targetMaxPr);
  renderer.setPixelRatio(currentPr);
  renderer.shadowMap.enabled = quality !== 'low';
  renderer.shadowMap.needsUpdate = true;
}

const missionFadeEl = document.createElement('div');
missionFadeEl.className = 'az-mission-fade';
missionFadeEl.setAttribute('aria-hidden', 'true');
uiLayer.appendChild(missionFadeEl);

function triggerMissionFadeIn(): void {
  if (typeof missionFadeEl.animate === 'function') {
    missionFadeEl.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 520,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
    });
  }
}

preloadCharacterModels();
void preloadStoryArt();
const initialSave = saveStore.getState();
applyRendererQuality(initialSave.settings.quality);
sound.setEnabled(initialSave.settings.soundEnabled);

// Unlock Web Audio on first touch/click (iOS Safari requirement)
const unlockAudioOnce = (): void => {
  sound.unlock();
  window.removeEventListener('pointerdown', unlockAudioOnce);
  window.removeEventListener('touchstart', unlockAudioOnce);
  window.removeEventListener('keydown', unlockAudioOnce);
};
window.addEventListener('pointerdown', unlockAudioOnce, { passive: true });
window.addEventListener('touchstart', unlockAudioOnce, { passive: true });
window.addEventListener('keydown', unlockAudioOnce);

// Persistent 3D Lair Diorama (used for Main Menu, Lair Hub, and Debrief backdrop)
const lairScene = new LairDioramaScene();
function syncLair(st: SaveState): void {
  const cosmetics: Partial<Record<ZombieClass, string>> = {};
  for (const cls of ZOMBIE_CLASS_ORDER) cosmetics[cls] = st.heroes[cls]?.equippedCosmetic ?? 'default';
  lairScene.syncRoster(st.roster, st.unlockedWeapons, cosmetics);
}
syncLair(initialSave);

const ZERO_SQUAD: HordeCounts = { normie: 0, crawler: 0, skittish: 0, brute: 0, kamikaze: 0 };

// Core App State
let currentScreen: AppScreen = 'main_menu';
let currentLairTab: LairTab = 'war_table';
let activeSession: LevelSession | null = null;
let activeOverworld: OverworldSession | null = null;
let activeLevel: LevelDef | null = null;
let lastDeployedSquad: HordeCounts = { ...ZERO_SQUAD };
let lastPhase: MissionPhase | null = null;
let lastHudCrouch: boolean | null = null;
let activeCoopRaid = false;

// Input Controller (mounted first so HUD buttons always sit cleanly above the touch layer)
const inputController = new InputController(uiLayer);
inputController.setInvertCameraX(initialSave.settings.invertCameraX);

// PurrNet Cheetah 2-Player Co-Op Manager + Built-In WebRTC Squad Radio
const coopManager = new CoopManager({
  onLobbyChange: (lobbyState) => {
    coopLobbyUI.update(saveStore.getState(), lobbyState);
    if (activeSession && activeCoopRaid) {
      activeSession.setCoopHUDInfo(coopManager.getHUDInfo());
    }
  },
  onRaidLaunched: (levelId, combinedSquad, isHost, partnerCallsign) => {
    coopLobbyUI.hide();
    const level = getLevelById(levelId) ?? ALL_LEVELS[1] ?? ALL_LEVELS[0];
    if (!level) return;
    activeCoopRaid = true;
    startMission(level, combinedSquad, { isHost, partnerCallsign });
  },
  onPartnerPose: (partner) => {
    if (!activeSession || !activeCoopRaid) return;
    activeSession.updatePartnerState({
      x: partner.x,
      y: partner.y,
      z: partner.z,
      yaw: partner.yaw,
      hp: partner.hp,
      maxHp: partner.maxHp,
      downed: partner.downed,
      downedTimer: partner.downedTimer,
      crouching: partner.crouching,
      sprinting: partner.sprinting,
      connected: true,
      callsign: partner.callsign,
    });
    activeSession.setCoopHUDInfo(coopManager.getHUDInfo());
  },
  onRemotePing: (kind, x, y, z, senderCallsign) => {
    activeSession?.spawnCoopPing(kind, x, y, z, senderCallsign);
  },
  onRemoteAction: (action) => {
    activeSession?.applyCoopAction(action.kind, action.targetId, action.x, action.y, action.z);
  },
  onWorldSnapshot: (payload) => {
    activeSession?.applyWorldSyncSnapshot(payload);
  },
});

const coopLobbyUI = new CoopLobbyUI(uiLayer, {
  onClose: () => {
    sound.playClick();
    coopLobbyUI.hide();
  },
  onHostRoom: (levelId, heroClass, callsign) => {
    sound.playClick();
    void coopManager.hostRoom(saveStore.getState(), levelId, heroClass, callsign);
  },
  onJoinRoom: (code, heroClass, callsign) => {
    sound.playClick();
    void coopManager.joinRoom(code, saveStore.getState(), heroClass, callsign);
  },
  onLeaveRoom: () => {
    sound.playClick();
    activeCoopRaid = false;
    coopManager.leaveRoom();
  },
  onSelectHostLevel: (levelId) => {
    sound.playClick();
    coopManager.setHostLevel(levelId);
  },
  onSelectLocalHero: (heroClass) => {
    sound.playClick();
    coopManager.setLocalHero(saveStore.getState(), heroClass);
  },
  onToggleReady: () => {
    sound.playClick();
    coopManager.toggleReady();
  },
  onLaunchDuo: () => {
    sound.playGoCode();
    coopManager.launchDuoRaid();
  },
  onSetVoiceMode: (mode) => {
    sound.playClick();
    coopManager.setVoiceMode(mode);
  },
  onTestMic: () => {
    sound.playClick();
    void coopManager.testMicrophone();
  },
});

function openCoopLobby(prefillCode?: string): void {
  coopLobbyUI.show(saveStore.getState(), ALL_LEVELS, coopManager.getLobbyState(), prefillCode);
}

// UI Modules
const mainMenuUI = new MainMenuUI(uiLayer, {
  onContinue: () => {
    sound.playClick();
    continueCampaign();
  },
  onNewCampaign: () => {
    sound.playClick();
    saveStore.resetCampaign();
    const fresh = saveStore.getState();
    syncLair(fresh);
    continueCampaign();
  },
  onSelectArchiveLevel: (levelId: string) => {
    sound.playClick();
    enterLairHub('war_table', levelId);
  },
  onUpdateSettings: (settings: GameSettings) => {
    sound.playClick();
    saveStore.updateSettings(settings);
    applyRendererQuality(settings.quality);
    sound.setEnabled(settings.soundEnabled);
    inputController.setInvertCameraX(settings.invertCameraX);
    if (activeSession) {
      activeSession.setQuality(settings.quality);
    }
    handleResize();
  },
  onOpenCoop: () => {
    sound.playClick();
    openCoopLobby();
  },
});

const lairHubUI = new LairHubUI(uiLayer, {
  onBackToMenu: () => {
    sound.playClick();
    enterMainMenu();
  },
  onTabChange: (tab: LairTab) => {
    sound.playClick();
    currentLairTab = tab;
    lairScene.setView(tab === 'garage' ? 'main_menu' : tab === 'roster' ? 'hero_lab' : tab);
  },
  onLaunchMission: (levelId: string, squad: HordeCounts) => {
    sound.playClick();
    const level = getLevelById(levelId);
    if (!level) return;
    activeCoopRaid = false;
    startMission(level, squad);
  },
  onToggleHero: (zClass) => {
    sound.playClick();
    saveStore.toggleSelectedHero(zClass);
  },
  onClearSelectedHeroes: () => {
    sound.playClick();
    saveStore.setSelectedHeroes([]);
  },
  onFeedHero: (zClass) => {
    if (saveStore.feedHero(zClass)) {
      sound.playScan();
    } else {
      sound.playClick();
    }
  },
  onStarveHero: (zClass) => {
    if (saveStore.starveHero(zClass)) {
      sound.playAlert();
    } else {
      sound.playClick();
    }
  },
  onUpgradeHero: (zClass) => {
    if (saveStore.upgradeHero(zClass)) {
      sound.playVictory();
    } else {
      sound.playClick();
    }
  },
  onUnlockRavenous: (zClass) => {
    if (saveStore.unlockHeroRavenous(zClass)) {
      sound.playGoCode();
    } else {
      sound.playClick();
    }
  },
  onBuyUpgrade: (upgradeId) => {
    if (saveStore.buyUpgrade(upgradeId)) {
      sound.playVictory();
    } else {
      sound.playClick();
    }
  },
  onEquipWeapon: (weaponId) => {
    sound.playClick();
    saveStore.equipWeapon(weaponId);
  },
  onBuyC4: () => {
    const st = saveStore.getState();
    if (st.supplies >= 15 && st.c4Stock < 9) {
      saveStore.addSupplies(-15);
      saveStore.addC4(1);
      sound.playVictory();
    } else {
      sound.playClick();
    }
  },
  onOpenCoop: () => {
    sound.playClick();
    openCoopLobby();
  },
  onUnlockSkill: (zClass, nodeId) => {
    if (saveStore.unlockHeroSkill(zClass, nodeId)) {
      sound.playHeroUnlock();
    } else {
      sound.playClick();
    }
  },
  onBuyCosmetic: (zClass, cosmeticId) => {
    if (saveStore.buyOrEquipCosmetic(zClass, cosmeticId)) {
      sound.playScan();
    } else {
      sound.playClick();
    }
  },
  onHeroLabFocus: (zClass, cosmeticId) => {
    lairScene.setHeroShowcase(zClass, cosmeticId);
  },
  onOrbitHero: (dx) => {
    lairScene.orbitHeroShowcase(dx);
  },
  onEnterOverworld: () => {
    sound.playClick();
    enterOverworld();
  },
  onPickGarageCanvas: (ndcX, ndcY) => {
    const st = lairScene.pickGarageStation(ndcX, ndcY);
    if (st === 'heroes') lairHubUI.setTab('roster');
    else if (st === 'war_table') lairHubUI.setTab('war_table');
    else if (st === 'workbench') {
      const f = saveStore.getState().unlockedFeatures;
      if (f.lairHub || f.mutagenBench) lairHubUI.setTab('mutagen_bench');
    } else if (st === 'exit_valley') {
      sound.playGateUnlock();
      enterOverworld();
    }
  },
});

const overworldHUD = new OverworldHUD(uiLayer, {
  onInteract: () => activeOverworld?.actionInteract(),
  onBite: () => activeOverworld?.actionBite(),
  onToggleCrouch: () => activeOverworld?.toggleCrouch(),
  onToggleSprint: () => activeOverworld?.toggleSprint(),
  onJump: () => activeOverworld?.actionJump(),
  onEnterGarage: () => {
    sound.playGateUnlock();
    enterLairHub('garage');
  },
  onOpenCoop: () => {
    sound.playClick();
    openCoopLobby();
  },
  onBackToMenu: () => {
    sound.playClick();
    enterMainMenu();
  },
  onFastTravel: (destId) => activeOverworld?.fastTravelTo(destId),
  onCloseSignpost: () => activeOverworld?.closeSignpost(),
});

const blueprintHUD = new BlueprintHUD(uiLayer, {
  onBackToScout: () => {
    sound.playClick();
    activeSession?.returnToScout();
  },
  onSelectionChange: () => {
    sound.playClick();
  },
  onRemoveOrder: (orderId) => {
    sound.playClick();
    activeSession?.removeOrder(orderId);
  },
  onAutoPlan: () => {
    sound.playGoCode();
    activeSession?.autoPlan();
  },
  onPreviewPlan: () => {
    sound.playScan();
    activeSession?.previewBlueprint();
  },
  onExecuteHeist: () => {
    sound.playGoCode();
    activeSession?.executeHeist();
  },
  onSelectIntelPin: (pin) => {
    sound.playClick();
    activeSession?.handleSelectIntelPin(pin, blueprintHUD.getSelection());
  },
  onSetOrderSlot: (orderId, slot) => {
    sound.playClick();
    activeSession?.setOrderSlot(orderId, slot);
  },
});

const storyUI = new StoryUI(uiLayer);

const raidHUD = new RaidHUD(uiLayer, {
  onOpenBlueprint: () => {
    sound.playClick();
    activeSession?.openBlueprint();
  },
  onTogglePause: () => {
    sound.playClick();
    activeSession?.toggleTacticalPause();
  },
  onScanStart: () => {
    inputController.setScanHeld(true);
    activeSession?.setScanHeld(true);
  },
  onScanEnd: () => {
    inputController.setScanHeld(false);
    activeSession?.setScanHeld(false);
  },
  onLure: () => {
    activeSession?.actionLure();
  },
  onInteract: () => {
    activeSession?.actionInteract();
  },
  onDetonateC4: () => {
    activeSession?.detonateC4();
  },
  onToggleSprint: () => {
    activeSession?.toggleSprint();
  },
  onJump: () => {
    activeSession?.actionJump();
  },
  onToggleAim: () => {
    activeSession?.toggleAim();
  },
  onOpenWorldMap: () => {
    sound.playClick();
    activeSession?.finishCapturedOutpost();
  },
  onBite: () => {
    activeSession?.actionBite();
  },
  onShoot: () => {
    activeSession?.actionShoot();
  },
  onSwapWeapon: () => {
    sound.playClick();
    activeSession?.swapWeapon();
  },
  onGoA: () => {
    const already = Boolean(activeSession?.getHUDState().goAFired);
    activeSession?.triggerGoA();
    if (activeCoopRaid && !already) coopManager.sendAction('go_a', '', 0, 0, 0);
  },
  onGoAStart: () => {
    const already = Boolean(activeSession?.getHUDState().goAFired);
    activeSession?.beginGoCrane('A');
    if (activeCoopRaid && !already) coopManager.sendAction('go_a', '', 0, 0, 0);
  },
  onGoAEnd: () => {
    activeSession?.endGoCrane();
  },
  onGoB: () => {
    const already = Boolean(activeSession?.getHUDState().goBFired);
    activeSession?.triggerGoB();
    if (activeCoopRaid && !already) coopManager.sendAction('go_b', '', 0, 0, 0);
  },
  onGoBStart: () => {
    const already = Boolean(activeSession?.getHUDState().goBFired);
    activeSession?.beginGoCrane('B');
    if (activeCoopRaid && !already) coopManager.sendAction('go_b', '', 0, 0, 0);
  },
  onGoBEnd: () => {
    activeSession?.endGoCrane();
  },
  onSetPauseSlot: (slot) => {
    activeSession?.setPauseRouteSlot(slot);
  },
  onToggleCrouch: () => {
    sound.playClick();
    activeSession?.toggleCrouch();
  },
  onSkipCinematic: () => {
    activeSession?.skipCinematic();
  },
  onRetryBlueprint: () => {
    sound.playClick();
    activeSession?.retryFromBlueprint();
  },
  onRetryScout: () => {
    sound.playClick();
    activeSession?.retryFromScout();
  },
  onRetreatToLair: () => {
    sound.playClick();
    if (activeCoopRaid) coopManager.endDuoRaid();
    activeSession?.retreatToLair();
  },
  onLookDelta: (dx, dy) => {
    inputController.feedExternalLookDelta(dx, dy);
  },
  onCycleVoiceMode: () => {
    sound.playClick();
    coopManager.cycleVoiceMode();
    if (activeSession && activeCoopRaid) {
      activeSession.setCoopHUDInfo(coopManager.getHUDInfo());
    }
  },
  onPttChange: (active) => {
    coopManager.setPttActive(active);
    if (activeSession && activeCoopRaid) {
      activeSession.setCoopHUDInfo(coopManager.getHUDInfo());
    }
  },
  onCoopPing: (kind) => {
    activeSession?.triggerLocalPing(kind);
  },
});

const debriefUI = new DebriefUI(uiLayer, {
  onReturnToLair: () => {
    sound.playClick();
    continueCampaign();
  },
  onReplay: () => {
    sound.playClick();
    if (!activeLevel) {
      enterLairHub('war_table');
      return;
    }
    const roster = saveStore.getState().roster;
    const clamped: HordeCounts = {
      normie: Math.min(lastDeployedSquad.normie, roster.normie),
      crawler: Math.min(lastDeployedSquad.crawler, roster.crawler),
      skittish: Math.min(lastDeployedSquad.skittish, roster.skittish),
      brute: Math.min(lastDeployedSquad.brute, roster.brute),
      kamikaze: Math.min(lastDeployedSquad.kamikaze, roster.kamikaze),
    };
    startMission(activeLevel, clamped);
  },
});

// Wire blueprint & tactical pause pointer callbacks on InputController
inputController.setBlueprintCallbacks({
  onTap: (_clientX, _clientY, ndcX, ndcY) => {
    if (!activeSession) return;
    const hud = activeSession.getHUDState();
    if (hud.phase === 'blueprint') {
      activeSession.handleBlueprintTap(ndcX, ndcY, blueprintHUD.getSelection());
    } else if (hud.phase === 'tactical_pause') {
      activeSession.handleTacticalPauseTap(ndcX, ndcY);
    }
  },
  onDrag: (deltaX, deltaY) => {
    if (!activeSession) return;
    if (activeSession.getHUDState().phase === 'blueprint') {
      activeSession.handleBlueprintDrag(deltaX, deltaY);
    }
  },
  onZoom: (deltaScale) => {
    if (!activeSession) return;
    if (activeSession.getHUDState().phase === 'blueprint') {
      activeSession.handleBlueprintZoom(deltaScale);
    }
  },
});

// Wire desktop keyboard action shortcuts
inputController.onKeyAction((action) => {
  if (currentScreen === 'overworld' && activeOverworld) {
    switch (action) {
      case 'interact':
        activeOverworld.actionInteract();
        break;
      case 'bite':
        activeOverworld.actionBite();
        break;
      case 'crouch_toggle':
        activeOverworld.toggleCrouch();
        break;
      case 'jump':
        activeOverworld.actionJump();
        break;
      case 'menu':
        enterLairHub('garage');
        break;
    }
    return;
  }
  if (currentScreen !== 'mission' || !activeSession) return;
  const hud = activeSession.getHUDState();

  switch (action) {
    case 'blueprint':
      if (hud.phase === 'captured') activeSession.finishCapturedOutpost();
      else if (hud.phase === 'scout') activeSession.openBlueprint();
      else if (hud.phase === 'blueprint') activeSession.returnToScout();
      break;
    case 'map':
      if (hud.phase === 'captured') activeSession.finishCapturedOutpost();
      break;
    case 'pause':
      if (hud.phase === 'raid' || hud.phase === 'tactical_pause') {
        activeSession.toggleTacticalPause();
      } else if (hud.phase === 'go_cinematic') {
        activeSession.skipCinematic();
      }
      break;
    case 'jump':
      activeSession.actionJump();
      break;
    case 'aim_toggle':
      activeSession.toggleAim();
      break;
    case 'crouch_toggle':
      activeSession.toggleCrouch();
      break;
    case 'go_a':
      if (hud.phase === 'raid' || hud.phase === 'tactical_pause' || hud.phase === 'go_cinematic') {
        const already = Boolean(hud.goAFired);
        activeSession.beginGoCrane('A');
        if (activeCoopRaid && !already) coopManager.sendAction('go_a', '', 0, 0, 0);
      }
      break;
    case 'go_a_up':
      activeSession.endGoCrane();
      break;
    case 'go_b':
      if (hud.phase === 'raid' || hud.phase === 'tactical_pause' || hud.phase === 'go_cinematic') {
        const already = Boolean(hud.goBFired);
        activeSession.beginGoCrane('B');
        if (activeCoopRaid && !already) coopManager.sendAction('go_b', '', 0, 0, 0);
      }
      break;
    case 'go_b_up':
      activeSession.endGoCrane();
      break;
    case 'bite':
      activeSession.actionBite();
      break;
    case 'primary_attack':
      activeSession.actionPrimaryAttack();
      break;
    case 'interact':
      activeSession.actionInteract();
      break;
    case 'detonate_c4':
      activeSession.detonateC4();
      break;
    case 'lure':
      activeSession.actionLure();
      break;
    case 'shoot':
      activeSession.actionShoot();
      break;
    case 'weapon_swap':
      activeSession.swapWeapon();
      break;
    case 'scan_down':
      activeSession.setScanHeld(true);
      break;
    case 'scan_up':
      activeSession.setScanHeld(false);
      break;
  }
});

// Keep Lair scene + Hub UI synced whenever save state updates
saveStore.subscribe((save) => {
  syncLair(save);
  if (currentScreen === 'lair_hub') {
    lairHubUI.refresh(save);
  }
  if (currentScreen === 'overworld') {
    activeOverworld?.syncSave(save);
  }
  if (coopLobbyUI.isVisible()) {
    coopLobbyUI.update(save, coopManager.getLobbyState());
  }
});

function disposeActiveSession(): void {
  if (activeSession) {
    activeSession.dispose();
    activeSession = null;
  }
  lastPhase = null;
  lastHudCrouch = null;
}

function disposeActiveOverworld(): void {
  if (activeOverworld) {
    activeOverworld.dispose();
    activeOverworld = null;
  }
}

function hideAllUI(): void {
  storyUI.hide();
  mainMenuUI.hide();
  lairHubUI.hide();
  overworldHUD.hide();
  raidHUD.hide();
  blueprintHUD.hide();
  debriefUI.hide();
  coopLobbyUI.hide();
}

function enterMainMenu(): void {
  disposeActiveSession();
  disposeActiveOverworld();
  hideAllUI();
  currentScreen = 'main_menu';
  inputController.setActive(false);
  inputController.setBlueprintMode(false);
  sound.setRainAmbience(false);
  const save = saveStore.getState();
  syncLair(save);
  lairScene.setView('main_menu');
  mainMenuUI.show(save, ALL_LEVELS);
}

function enterOverworld(spawnOverride?: { x: number; z: number }): void {
  disposeActiveSession();
  disposeActiveOverworld();
  hideAllUI();
  currentScreen = 'overworld';
  sound.setTensionLevel(0);

  const save = saveStore.getState();
  activeOverworld = new OverworldSession(
    save,
    {
      onHUDUpdate: (hud) => {
        if (currentScreen === 'overworld') overworldHUD.update(hud);
      },
      onEnterGarage: () => {
        enterLairHub('garage');
      },
      onEnterStronghold: (levelId) => {
        const lvl = getLevelById(levelId);
        if (!lvl) return;
        const st = saveStore.getState();
        const sq: HordeCounts = { ...ZERO_SQUAD };
        if (!lvl.forceSoloStart) {
          for (const cls of st.selectedHeroes.slice(0, 2)) {
            if (st.heroes[cls]?.unlocked) sq[cls] = 1;
          }
        }
        activeCoopRaid = false;
        startMission(lvl, sq);
      },
    },
    spawnOverride
  );
  activeOverworld.resize(window.innerWidth, window.innerHeight);
  activeOverworld.warmUp(renderer);
  inputController.setActive(true);
  inputController.setBlueprintMode(false);
  overworldHUD.show();
  overworldHUD.update(activeOverworld.getHUDState());
}

function enterLairHub(tab: LairTab = 'war_table', preselectLevelId?: string): void {
  disposeActiveSession();
  disposeActiveOverworld();
  hideAllUI();
  currentScreen = 'lair_hub';
  currentLairTab = tab;
  inputController.setActive(false);
  inputController.setBlueprintMode(false);
  sound.setRainAmbience(false);

  const save = saveStore.getState();
  const zombieSpecs = ZOMBIE_CLASS_ORDER.map((id) => ZOMBIE_CLASSES[id]);
  syncLair(save);
  lairScene.setView(
    currentLairTab === 'garage' ? 'main_menu' : currentLairTab === 'roster' ? 'hero_lab' : currentLairTab
  );
  lairHubUI.show(save, ALL_LEVELS, zombieSpecs, ALPHA_UPGRADES, currentLairTab, preselectLevelId);
}

const FIRST_MISSION_ID = 'r0_escape_pen';

/** Progressive flow: story intro → solo Block B Escape → Lair once earned. */
function continueCampaign(): void {
  const save = saveStore.getState();
  if (!save.introSeen) {
    playStoryThen(OPENING_STORY_BEATS, () => {
      saveStore.markIntroSeen();
      launchFirstMission();
    });
    return;
  }
  if (!save.unlockedFeatures.lairHub) {
    launchFirstMission();
    return;
  }
  enterOverworld();
}

function launchFirstMission(): void {
  const level = getLevelById(FIRST_MISSION_ID) ?? ALL_LEVELS[0];
  if (level) startMission(level, { ...ZERO_SQUAD });
}

function playStoryThen(beats: LevelDef['introBeats'], onDone: () => void): void {
  if (!beats || beats.length === 0) {
    onDone();
    return;
  }
  disposeActiveSession();
  disposeActiveOverworld();
  hideAllUI();
  currentScreen = 'story_intro';
  inputController.setActive(false);
  inputController.setBlueprintMode(false);
  lairScene.setView('main_menu');
  storyUI.show(beats, () => {
    storyUI.hide();
    onDone();
  });
}

function handleMissionHUDUpdate(hud: MissionHUDState): void {
  if (currentScreen !== 'mission' || !activeLevel) return;
  if (hud.isCrouching !== lastHudCrouch) {
    lastHudCrouch = hud.isCrouching;
    inputController.setCrouchToggle(hud.isCrouching);
  }

  if (hud.phase !== lastPhase) {
    lastPhase = hud.phase;
    const isPointerMode = hud.phase === 'blueprint' || hud.phase === 'tactical_pause';
    inputController.setBlueprintMode(isPointerMode);

    if (hud.phase === 'blueprint') {
      raidHUD.hide();
      blueprintHUD.show(activeLevel, hud);
    } else {
      blueprintHUD.hide();
      raidHUD.show();
    }
  }

  if (hud.phase === 'blueprint') {
    blueprintHUD.update(hud);
  } else {
    raidHUD.update(hud);
  }
}

function handleMissionComplete(result: MissionResultPayload): void {
  if (activeCoopRaid) {
    coopManager.endDuoRaid();
    activeCoopRaid = false;
  }
  const summary = saveStore.applyRaidResult(result);
  if (summary.victory) {
    sound.playVictory();
  } else {
    sound.playDefeat();
  }

  disposeActiveSession();
  disposeActiveOverworld();
  hideAllUI();
  currentScreen = 'debrief';
  inputController.setActive(false);
  inputController.setBlueprintMode(false);
  sound.setRainAmbience(false);

  const updated = saveStore.getState();
  syncLair(updated);
  lairScene.setView('main_menu');
  const showDebrief = (): void => {
    hideAllUI();
    currentScreen = 'debrief';
    debriefUI.show(summary);
  };
  if (summary.victory && summary.victoryBeats && summary.victoryBeats.length > 0) {
    playStoryThen(summary.victoryBeats, showDebrief);
  } else {
    showDebrief();
  }
}

const introPlayedFor = new Set<string>();

function startMission(
  level: LevelDef,
  squad: HordeCounts,
  coopOpts?: { isHost: boolean; partnerCallsign: string }
): void {
  const record = saveStore.getState().records[level.id];
  if (
    !coopOpts &&
    level.introBeats &&
    level.introBeats.length > 0 &&
    !record?.cleared &&
    !introPlayedFor.has(level.id)
  ) {
    introPlayedFor.add(level.id);
    playStoryThen(level.introBeats, () => startMission(level, squad));
    return;
  }
  disposeActiveSession();
  disposeActiveOverworld();
  hideAllUI();

  activeLevel = level;
  lastDeployedSquad = { ...squad };
  currentScreen = 'mission';

  const save = saveStore.getState();
  activeSession = new LevelSession(level, squad, save, {
    onHUDUpdate: handleMissionHUDUpdate,
    onMissionComplete: handleMissionComplete,
    onOutpostCaptured: () => {},
    onWeaponStolen: (weapon) => {
      saveStore.unlockWeapon(weapon);
    },
    onCoopAction: (kind, targetId, x, y, z, extra) => {
      if (activeCoopRaid) {
        coopManager.sendAction(kind, targetId, x, y, z, extra ?? 0);
      }
    },
    onCoopPing: (kind, x, y, z) => {
      if (activeCoopRaid) {
        coopManager.sendPing(kind, x, y, z);
      }
    },
  });

  if (coopOpts) {
    activeSession.enableCoop(coopOpts.isHost, coopOpts.partnerCallsign);
    activeSession.setCoopHUDInfo(coopManager.getHUDInfo());
  }

  activeSession.resize(window.innerWidth, window.innerHeight);
  activeSession.warmUp(renderer);
  triggerMissionFadeIn();

  inputController.setActive(true);
  inputController.setBlueprintMode(false);
  sound.setRainAmbience(true);

  const initHud = activeSession.getHUDState();
  handleMissionHUDUpdate(initHud);
}

function handleResize(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  lairScene.resize(w, h);
  activeSession?.resize(w, h);
  activeOverworld?.resize(w, h);
}
window.addEventListener('resize', handleResize);
handleResize();

let frameCount = 0;
let ftAvg = 16.7;
let avgFrameMs = 16.7;
let maxCombatFrameMs = 0;

// QA-only inspection hook (strictly inactive unless URL contains ?qa=1)
if (typeof window !== 'undefined' && window.location.search.includes('qa=1')) {
  (window as unknown as Record<string, unknown>).__az = {
    getSession: () => activeSession,
    getScreen: () => currentScreen,
    getSave: () => saveStore.getState(),
    saveStore,
    coopManager,
    openCoopLobby,
    enterLairHub,
    enterOverworld,
    getOverworld: () => activeOverworld,
    lairScene,
    startMission,
    getLevelById,
    getPerf: () => ({
      avgFrameMs,
      maxCombatFrameMs,
      programs: renderer.info.programs?.length ?? 0,
      pixelRatio: currentPr,
    }),
    getRendererInfo: () => ({
      programs: renderer.info.programs?.length ?? 0,
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
    }),
    resetCombatPerf: () => {
      maxCombatFrameMs = 0;
    },
  };
}

// Kick off on Live 3D Lair Main Menu (auto-open Co-Op modal if ?room=CODE is present!)
enterMainMenu();
if (typeof window !== 'undefined') {
  const params = new URLSearchParams(window.location.search);
  const inviteRoom = params.get('room');
  if (inviteRoom) {
    openCoopLobby(inviteRoom);
  }
}

// Main 60fps loop
let lastTime = performance.now();
function tick(now: number): void {
  requestAnimationFrame(tick);
  const rawMs = now - lastTime;
  const dt = Math.min(rawMs / 1000, 0.05);
  lastTime = now;

  if (rawMs > 0 && rawMs < 250) {
    ftAvg = ftAvg * 0.92 + rawMs * 0.08;
    avgFrameMs = ftAvg;
    if (currentScreen === 'mission' && rawMs > maxCombatFrameMs) {
      maxCombatFrameMs = rawMs;
    }
    frameCount++;
    if (
      !isSoftwareRenderer &&
      currentScreen === 'mission' &&
      frameCount > 120 &&
      frameCount % 60 === 0
    ) {
      if (ftAvg > 28 && currentPr > 0.75) {
        currentPr = Math.max(0.75, Math.round((currentPr - 0.15) * 100) / 100);
        renderer.setPixelRatio(currentPr);
        handleResize();
      }
    }
  }

  if (coopManager.isActive()) {
    const pose = activeSession && activeCoopRaid ? activeSession.getLocalCoopPose() : undefined;
    coopManager.tick(
      dt,
      pose,
      activeSession && activeCoopRaid ? () => activeSession!.getWorldSyncSnapshot() : undefined
    );
  }

  if (currentScreen === 'mission' && activeSession) {
    const input = inputController.getInputState();
    activeSession.update(dt, input);
    activeSession.render(renderer);
  } else if (currentScreen === 'overworld' && activeOverworld) {
    const input = inputController.getInputState();
    activeOverworld.update(dt, input);
    activeOverworld.render(renderer);
  } else if (currentScreen === 'story_intro') {
    // Pause background 3D rendering behind opaque full-screen story cutscenes
  } else {
    lairScene.update(dt);
    lairScene.render(renderer);
    if (currentScreen === 'lair_hub' && currentLairTab === 'garage') {
      lairHubUI.updateStationTags(lairScene.getStationScreenPoints());
    }
  }
}
requestAnimationFrame(tick);
