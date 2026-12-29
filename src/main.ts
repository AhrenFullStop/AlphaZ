import * as THREE from 'three';
import './v12/ui/editorial.css';

import { ALL_LEVELS } from './data/levels';
import { CoopManager } from './net/CoopManager';
import { DEFAULT_HUD_LAYOUT, saveStore } from './state/saveStore';
import { ButtonCustomizerUI } from './ui/ButtonCustomizerUI';
import { CoopLobbyUI } from './ui/CoopLobbyUI';
import { InputController } from './ui/TouchControls';
import { AssetLoader, type SkyMood } from './v12/assets/AssetLoader';
import { RealAudio } from './v12/assets/RealAudio';
import { ValleySession } from './v12/engine/ValleySession';
import type { HeroClassId } from './v12/sim/CompanionAI';
import { TacticalMapSheet } from './v12/ui/TacticalMapSheet';
import { TitleOverlay } from './v12/ui/TitleOverlay';
import { ValleyHUD } from './v12/ui/ValleyHUD';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const uiLayer = document.getElementById('ui-layer') as HTMLElement;

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
renderer.setSize(window.innerWidth, window.innerHeight);

const audio = new RealAudio();
const initialSave = saveStore.getState();
audio.setEnabled(initialSave.settings.soundEnabled);

const assets = new AssetLoader(renderer);
const inputController = new InputController(uiLayer);
inputController.setInvertCameraX(initialSave.settings.invertCameraX);
inputController.setActive(false);

let session: ValleySession | null = null;
let activeCoop = false;
let companionPair: [HeroClassId, HeroClassId] = ['brute', 'skittish'];

const titleOverlay = new TitleOverlay(uiLayer, {
  onPlay: () => {
    audio.unlock();
    enterPlay();
  },
  onCoop: () => {
    audio.unlock();
    openCoopLobby();
  },
  onOptions: () => {
    audio.unlock();
    buttonCustomizerUI.show(saveStore.getState().settings.hudLayout ?? DEFAULT_HUD_LAYOUT);
  },
});

const hud = new ValleyHUD(
  uiLayer,
  {
    onCompanionHoldStart: (slot) => {
      session?.startCompanionHold(slot);
    },
    onCompanionRelease: (slot, wasHold) => {
      session?.releaseCompanionHold(slot, wasHold);
    },
    onContextAct: () => {
      audio.unlock();
      session?.performContextAct();
    },
    onToggleCrouch: () => {
      if (!session) return;
      session.toggleCrouch();
      inputController.setCrouchToggle(session.stance === 'crouch');
    },
    onSetProne: (prone) => {
      if (!session) return;
      session.setProne(prone);
      inputController.setProneToggle(prone);
    },
    onToggleLens: () => {
      session?.toggleLensOrAds();
    },
    onOpenMap: () => {
      if (!session) return;
      if (mapSheet.isVisible()) closeMap();
      else openMap();
    },
    onCycleWeapon: () => {
      session?.cycleWeapon();
    },
    onRestart: () => {
      if (!session) return;
      mapSheet.hide();
      session.restart();
      inputController.setActive(true);
      inputController.setCrouchToggle(false);
      inputController.setProneToggle(false);
    },
  },
  initialSave.settings.hudLayout ?? DEFAULT_HUD_LAYOUT
);

const mapSheet = new TacticalMapSheet(uiLayer, {
  onClose: () => closeMap(),
  onAssignTarget: (slot, targetId) => {
    if (!session) return;
    session.orderCompanionById(slot, targetId, false);
    closeMap();
  },
  onSwapCompanion: (slot, cls) => {
    if (!session) return;
    const other = slot === 1 ? companionPair[1] : companionPair[0];
    if (cls === other) return;
    companionPair = slot === 1 ? [cls, other] : [other, cls];
    session.spawnCompanions(companionPair);
    mapSheet.update(session.getHudState());
  },
  onToggleMood: (mood: SkyMood) => {
    if (!session) return;
    void session.setMood(mood).then(() => {
      if (session) mapSheet.update(session.getHudState());
    });
  },
  onOpenCoop: () => {
    openCoopLobby();
  },
  onOpenCustomizer: () => {
    buttonCustomizerUI.show(saveStore.getState().settings.hudLayout ?? DEFAULT_HUD_LAYOUT);
  },
  onToggleSound: () => {
    const next = !saveStore.getState().settings.soundEnabled;
    saveStore.updateSettings({ soundEnabled: next });
    audio.setEnabled(next);
  },
  onRestart: () => {
    if (!session) return;
    mapSheet.hide();
    session.restart();
    inputController.setActive(true);
  },
});

const buttonCustomizerUI = new ButtonCustomizerUI(uiLayer, {
  onSave: (layout) => {
    saveStore.updateHudLayout(layout);
    hud.applyLayout(layout);
    buttonCustomizerUI.hide();
  },
  onClose: () => {
    buttonCustomizerUI.hide();
  },
});

const coopManager = new CoopManager({
  onLobbyChange: (lobbyState) => {
    coopLobbyUI.update(saveStore.getState(), lobbyState);
    if (session && activeCoop) {
      session.setCoopHUDInfo(coopManager.getHUDInfo() ?? undefined);
    }
  },
  onRaidLaunched: (_levelId, _combinedSquad, _isHost, _partnerCallsign) => {
    coopLobbyUI.hide();
    activeCoop = true;
    enterPlay();
  },
  onPartnerPose: (partner) => {
    if (!session || !activeCoop) return;
    session.updatePartnerState({
      x: partner.x,
      y: partner.y,
      z: partner.z,
      yaw: partner.yaw,
      connected: true,
    });
    session.setCoopHUDInfo(coopManager.getHUDInfo() ?? undefined);
  },
  onRemotePing: () => {},
  onRemoteAction: () => {},
  onWorldSnapshot: () => {},
});

const coopLobbyUI = new CoopLobbyUI(uiLayer, {
  onClose: () => coopLobbyUI.hide(),
  onHostRoom: (levelId, heroClass, callsign) => {
    void coopManager.hostRoom(saveStore.getState(), levelId, heroClass, callsign);
  },
  onJoinRoom: (code, heroClass, callsign) => {
    void coopManager.joinRoom(code, saveStore.getState(), heroClass, callsign);
  },
  onLeaveRoom: () => {
    activeCoop = false;
    coopManager.leaveRoom();
  },
  onSelectHostLevel: (levelId) => coopManager.setHostLevel(levelId),
  onSelectLocalHero: (heroClass) => coopManager.setLocalHero(saveStore.getState(), heroClass),
  onToggleReady: () => coopManager.toggleReady(),
  onLaunchDuo: () => coopManager.launchDuoRaid(),
  onSetVoiceMode: (mode) => coopManager.setVoiceMode(mode),
  onTestMic: () => {
    void coopManager.testMicrophone();
  },
});

function openCoopLobby(): void {
  coopLobbyUI.show(saveStore.getState(), ALL_LEVELS, coopManager.getLobbyState());
}

function enterPlay(): void {
  if (!session) return;
  titleOverlay.hideAll();
  mapSheet.hide();
  hud.show();
  inputController.setActive(true);
  session.enterPlay();
  hud.update(session.getHudState());
}

function openMap(): void {
  if (!session) return;
  inputController.setActive(false);
  session.setMode('paused');
  mapSheet.show(session.getHudState());
}

function closeMap(): void {
  if (!session) return;
  mapSheet.hide();
  session.setMode('play');
  inputController.setActive(true);
}

// Desktop keyboard + mouse FPS controls
const holdKeyState: Record<1 | 2, { downAt: number; held: boolean; timer: number } | null> = { 1: null, 2: null };

window.addEventListener('keydown', (e) => {
  if (!session) return;
  if (e.repeat) return;
  if (e.code === 'KeyE' || e.code === 'Space') {
    session.performContextAct();
  } else if (e.code === 'KeyC' || e.code === 'ControlLeft') {
    session.toggleCrouch();
    inputController.setCrouchToggle(session.stance === 'crouch');
  } else if (e.code === 'KeyZ') {
    const nextProne = session.stance !== 'prone';
    session.setProne(nextProne);
    inputController.setProneToggle(nextProne);
  } else if (e.code === 'KeyQ') {
    session.triggerAcousticPulse();
  } else if (e.code === 'KeyR' || e.code === 'KeyF') {
    session.cycleWeapon();
  } else if (e.code === 'Tab' || e.code === 'KeyM' || e.code === 'Escape') {
    e.preventDefault();
    if (session.mode === 'play' || session.mode === 'paused') {
      if (mapSheet.isVisible()) closeMap();
      else openMap();
    }
  } else if (e.code === 'Digit1' || e.code === 'Digit2') {
    const slot: 1 | 2 = e.code === 'Digit1' ? 1 : 2;
    const timer = window.setTimeout(() => {
      const entry = holdKeyState[slot];
      if (entry) {
        entry.held = true;
        session?.startCompanionHold(slot);
      }
    }, 220);
    holdKeyState[slot] = { downAt: performance.now(), held: false, timer };
  }
});

window.addEventListener('keyup', (e) => {
  if (!session) return;
  if (e.code === 'Digit1' || e.code === 'Digit2') {
    const slot: 1 | 2 = e.code === 'Digit1' ? 1 : 2;
    const entry = holdKeyState[slot];
    if (entry) {
      window.clearTimeout(entry.timer);
      session.releaseCompanionHold(slot, entry.held);
      holdKeyState[slot] = null;
    }
  }
});

window.addEventListener('mousedown', (e) => {
  if (!session || session.mode !== 'play') return;
  if ((e.target as HTMLElement)?.closest('button')) return;
  if (e.button === 2) {
    session.setAds(true);
  }
});

window.addEventListener('mouseup', (e) => {
  if (!session) return;
  if (e.button === 2) {
    session.setAds(false);
  }
});

window.addEventListener('contextmenu', (e) => {
  if (session?.mode === 'play') e.preventDefault();
});

window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h);
  session?.resize(w, h);
});

// Boot: preload real MIT/CC0 assets, mount ValleySession, enter Title Camera
async function boot(): Promise<void> {
  await assets.preloadAll((pct, label) => {
    titleOverlay.setProgress(pct, label);
  });

  session = new ValleySession(
    assets,
    audio,
    {
      onHudUpdate: (st) => {
        hud.update(st);
        mapSheet.update(st);
      },
      onOpenGearSheet: () => {
        openMap();
      },
      onOutcome: (_victory, stats) => {
        const cur = saveStore.getState();
        saveStore.updateSettings(cur.settings);
        void stats;
      },
    },
    companionPair,
    3
  );

  // Clean QA hook for automated Playwright tests
  (window as unknown as Record<string, unknown>).__az = {
    saveStore,
    getSession: () => session,
    getStateSnapshot: () => session?.getHudState() ?? null,
    enterPlay: () => enterPlay(),
    setMood: (m: SkyMood) => session?.setMood(m),
    equipWeapon: (w: 'none' | 'pistol' | 'rifle' | 'hatchet') => session?.setWeapon(w),
    selectCompanions: (a: HeroClassId, b: HeroClassId) => {
      companionPair = [a, b];
      session?.spawnCompanions(companionPair);
    },
    triggerPulse: () => session?.triggerAcousticPulse() ?? false,
    toggleAds: () => session?.toggleLensOrAds(),
    setAds: (on: boolean) => session?.setAds(on),
    toggleCrouch: () => {
      if (!session) return;
      session.toggleCrouch();
      inputController.setCrouchToggle(session.stance === 'crouch');
    },
    setProne: (on: boolean) => {
      if (!session) return;
      session.setProne(on);
      inputController.setProneToggle(on);
    },
    startHoldCompanion: (slot: 1 | 2) => session?.startCompanionHold(slot),
    releaseHoldCompanion: (slot: 1 | 2, wasHold: boolean) => session?.releaseCompanionHold(slot, wasHold),
    orderCompanion: (slot: 1 | 2, targetId: string, syncMode = false) =>
      session?.orderCompanionById(slot, targetId, syncMode) ?? false,
    performAct: () => session?.performContextAct(),
    openMap: () => openMap(),
    closeMap: () => closeMap(),
    openCustomizer: () => buttonCustomizerUI.show(saveStore.getState().settings.hudLayout ?? DEFAULT_HUD_LAYOUT),
    openCoop: () => openCoopLobby(),
    getRendererInfo: () => ({
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      programs: renderer.info.programs?.length ?? 0,
    }),
  };

  titleOverlay.showTitle();

  let lastTs = performance.now();
  const loop = (ts: number) => {
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    if (session) {
      const inp = inputController.getInputState();
      session.update(dt, inp);
      renderer.render(session.scene, session.camera);
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

void boot().catch((err) => {
  console.error('ALPHA Z boot failed:', err);
  titleOverlay.setProgress(1, `Error: ${err instanceof Error ? err.message : String(err)}`);
});
