import * as THREE from 'three';
import './ui/styles.css';

import { ALPHA_UPGRADES, ZOMBIE_CLASSES, ZOMBIE_CLASS_ORDER } from './data/classes';
import { ALL_LEVELS, getLevelById } from './data/levels';
import { LevelSession, type MissionResultPayload } from './engine/LevelSession';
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
} from './types';
import { BlueprintHUD } from './ui/BlueprintHUD';
import { DebriefUI } from './ui/DebriefUI';
import { LairHubUI } from './ui/LairHubUI';
import { MainMenuUI } from './ui/MainMenuUI';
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
lairScene.syncRoster(initialSave.roster, initialSave.unlockedWeapons);

// Core App State
let currentScreen: AppScreen = 'main_menu';
let currentLairTab: LairTab = 'war_table';
let activeSession: LevelSession | null = null;
let activeLevel: LevelDef | null = null;
let lastDeployedSquad: HordeCounts = { normie: 0, crawler: 0, brute: 0 };
let lastPhase: MissionPhase | null = null;
let lastHudCrouch: boolean | null = null;

// Input Controller (mounted first so HUD buttons always sit cleanly above the touch layer)
const inputController = new InputController(uiLayer);
inputController.setInvertCameraX(initialSave.settings.invertCameraX);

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
    lairScene.syncRoster(fresh.roster, fresh.unlockedWeapons);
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
});

const lairHubUI = new LairHubUI(uiLayer, {
  onBackToMenu: () => {
    sound.playClick();
    enterMainMenu();
  },
  onTabChange: (tab: LairTab) => {
    sound.playClick();
    currentLairTab = tab;
    lairScene.setView(tab);
  },
  onLaunchMission: (levelId: string, squad: HordeCounts) => {
    sound.playClick();
    const level = getLevelById(levelId);
    if (!level) return;
    startMission(level, squad);
  },
  onEvolveZombie: (targetClass) => {
    if (saveStore.evolveNormie(targetClass)) {
      sound.playScan();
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
  onDismissZombie: (zClass) => {
    sound.playClick();
    saveStore.dismissZombie(zClass);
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
    activeSession?.triggerGoA();
  },
  onGoB: () => {
    activeSession?.triggerGoB();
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
    activeSession?.retreatToLair();
  },
  onLookDelta: (dx, dy) => {
    inputController.feedExternalLookDelta(dx, dy);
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
    // Clamp previous deployed squad to current available roster
    const roster = saveStore.getState().roster;
    const clamped: HordeCounts = {
      normie: Math.min(lastDeployedSquad.normie, roster.normie),
      crawler: Math.min(lastDeployedSquad.crawler, roster.crawler),
      brute: Math.min(lastDeployedSquad.brute, roster.brute),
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
      if (hud.phase === 'raid' || hud.phase === 'tactical_pause') activeSession.triggerGoA();
      break;
    case 'go_b':
      if (hud.phase === 'raid' || hud.phase === 'tactical_pause') activeSession.triggerGoB();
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
  lairScene.syncRoster(save.roster, save.unlockedWeapons);
  if (currentScreen === 'lair_hub') {
    lairHubUI.refresh(save);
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

function hideAllUI(): void {
  storyUI.hide();
  mainMenuUI.hide();
  lairHubUI.hide();
  raidHUD.hide();
  blueprintHUD.hide();
  debriefUI.hide();
}

function enterMainMenu(): void {
  disposeActiveSession();
  hideAllUI();
  currentScreen = 'main_menu';
  inputController.setActive(false);
  inputController.setBlueprintMode(false);
  sound.setRainAmbience(false);
  const save = saveStore.getState();
  lairScene.syncRoster(save.roster, save.unlockedWeapons);
  lairScene.setView('main_menu');
  mainMenuUI.show(save, ALL_LEVELS);
}

function enterLairHub(tab: LairTab = 'war_table', preselectLevelId?: string): void {
  disposeActiveSession();
  hideAllUI();
  currentScreen = 'lair_hub';
  currentLairTab = tab;
  inputController.setActive(false);
  inputController.setBlueprintMode(false);
  sound.setRainAmbience(false);

  const save = saveStore.getState();
  const zombieSpecs = ZOMBIE_CLASS_ORDER.map((id) => ZOMBIE_CLASSES[id]);
  lairScene.syncRoster(save.roster, save.unlockedWeapons);
  lairScene.setView(currentLairTab);
  lairHubUI.show(save, ALL_LEVELS, zombieSpecs, ALPHA_UPGRADES, currentLairTab, preselectLevelId);
}

const FIRST_MISSION_ID = 'r0_escape_pen';
const EMPTY_SQUAD: HordeCounts = { normie: 0, crawler: 0, brute: 0 };

/** Progressive flow: story intro → solo Mission 1 → Lair only once it has been earned. */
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
  enterLairHub('war_table');
}

function launchFirstMission(): void {
  const level = getLevelById(FIRST_MISSION_ID) ?? ALL_LEVELS[0];
  if (level) startMission(level, EMPTY_SQUAD);
}

function playStoryThen(beats: LevelDef['introBeats'], onDone: () => void): void {
  if (!beats || beats.length === 0) {
    onDone();
    return;
  }
  disposeActiveSession();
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
  const summary = saveStore.applyRaidResult(result);
  if (summary.victory) {
    sound.playVictory();
  } else {
    sound.playDefeat();
  }

  disposeActiveSession();
  hideAllUI();
  currentScreen = 'debrief';
  inputController.setActive(false);
  inputController.setBlueprintMode(false);
  sound.setRainAmbience(false);

  const updated = saveStore.getState();
  lairScene.syncRoster(updated.roster, updated.unlockedWeapons);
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

function startMission(level: LevelDef, squad: HordeCounts): void {
  const record = saveStore.getState().records[level.id];
  if (level.introBeats && level.introBeats.length > 0 && !record?.cleared && !introPlayedFor.has(level.id)) {
    introPlayedFor.add(level.id);
    playStoryThen(level.introBeats, () => startMission(level, squad));
    return;
  }
  disposeActiveSession();
  hideAllUI();

  activeLevel = level;
  lastDeployedSquad = { ...squad };
  currentScreen = 'mission';

  const save = saveStore.getState();
  activeSession = new LevelSession(level, squad, save, {
    onHUDUpdate: handleMissionHUDUpdate,
    onMissionComplete: handleMissionComplete,
    onOutpostCaptured: () => {
      // Bank raid result once inside finishCapturedOutpost() -> handleMissionComplete()
      // so post-capture looting is included and upkeep is never double-charged.
    },
    onWeaponStolen: (weapon) => {
      saveStore.unlockWeapon(weapon);
    },
  });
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

// Kick off on Live 3D Lair Main Menu
enterMainMenu();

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
    if (!isSoftwareRenderer && currentScreen === 'mission' && frameCount > 120 && frameCount % 60 === 0) {
      if (ftAvg > 28 && currentPr > 0.75) {
        currentPr = Math.max(0.75, Math.round((currentPr - 0.15) * 100) / 100);
        renderer.setPixelRatio(currentPr);
        handleResize();
      }
    }
  }

  if (currentScreen === 'mission' && activeSession) {
    const input = inputController.getInputState();
    activeSession.update(dt, input);
    activeSession.render(renderer);
  } else if (currentScreen === 'story_intro') {
    // Pause background 3D rendering behind opaque full-screen story cutscenes
  } else {
    lairScene.update(dt);
    lairScene.render(renderer);
  }
}
requestAnimationFrame(tick);
