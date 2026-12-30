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
import { StylizedPostFX, type RenderStyleId } from './v12/render/StylizedPostFX';
import type { HeroClassId } from './v12/sim/CompanionAI';
import {
  CAMPAIGN_ZONES,
  campaignStore,
  type CampaignZoneId,
  type SkillUnlockId,
} from './v12/state/CampaignStore';
import { TacticalMapSheet, type DossierTab } from './v12/ui/TacticalMapSheet';
import { TitleOverlay } from './v12/ui/TitleOverlay';
import { ValleyHUD } from './v12/ui/ValleyHUD';

const STYLE_ORDER: RenderStyleId[] = [
  'graphic_noir',
  'painterly',
  'pulp_cel',
  'analog_tape',
  'crimson_dusk',
  'none',
];
const VALID_ZONES: CampaignZoneId[] = [
  'escape_pen',
  'haven_road',
  'oakridge_mill',
  'strip_mall',
  'substation',
  'civic_hq',
];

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
const pr = Math.min(window.devicePixelRatio || 1, 1.8);
renderer.setPixelRatio(pr);
renderer.setSize(window.innerWidth, window.innerHeight);

const params = new URLSearchParams(window.location.search);
const postFx = new StylizedPostFX(window.innerWidth, window.innerHeight, pr);
const urlStyle = params.get('style') as RenderStyleId | null;
const initialStyle: RenderStyleId =
  urlStyle && STYLE_ORDER.includes(urlStyle)
    ? urlStyle
    : campaignStore.getState().renderStyle;
postFx.setStyle(initialStyle);

const audio = new RealAudio();
const initialSave = saveStore.getState();
audio.setEnabled(initialSave.settings.soundEnabled);

const assets = new AssetLoader(renderer);
const inputController = new InputController(uiLayer);
inputController.setInvertCameraX(initialSave.settings.invertCameraX);
inputController.setActive(false);

let session: ValleySession | null = null;
let activeCoop = false;
let lastNextZoneId: CampaignZoneId | null = null;
let companionPair: [HeroClassId, HeroClassId] = [...campaignStore.getState().selectedPair];

const titleOverlay = new TitleOverlay(uiLayer, {
  onPlay: () => {
    audio.unlock();
    enterPlay();
  },
  onCampaign: () => {
    audio.unlock();
    if (!session) return;
    titleOverlay.hideAll();
    hud.show();
    openMap('campaign');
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
      else openMap('map');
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
    onNextZone: () => {
      if (lastNextZoneId) {
        loadZone(lastNextZoneId, true);
      } else {
        openMap('campaign');
      }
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
    campaignStore.setSelectedPair(companionPair);
    session.spawnCompanions(companionPair);
    mapSheet.update(session.getHudState());
  },
  onSelectZone: (zoneId: CampaignZoneId) => {
    loadZone(zoneId, true);
  },
  onBuySkill: (skill: SkillUnlockId) => {
    if (campaignStore.buySkill(skill) && session) {
      session.syncProgressionFromStore();
      audio.play('loot');
      session.showSubtitle('UPGRADE', `${skill.replace('_', ' ').toUpperCase()} unlocked!`, 2.6);
      hud.update(session.getHudState());
    }
  },
  onUpgradeHero: (cls: HeroClassId) => {
    if (campaignStore.upgradeHero(cls) && session) {
      audio.play('loot');
      if (companionPair.includes(cls) && session.companions.length > 0) {
        session.spawnCompanions(companionPair);
      }
      hud.update(session.getHudState());
    }
  },
  onCycleRenderStyle: () => {
    const cur = postFx.getStyle();
    const next = STYLE_ORDER[(STYLE_ORDER.indexOf(cur) + 1) % STYLE_ORDER.length];
    postFx.setStyle(next);
    campaignStore.setRenderStyle(next);
    return next;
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

function createZoneSession(zoneId: CampaignZoneId): ValleySession {
  campaignStore.setActiveZone(zoneId);
  const meta = campaignStore.getZoneMeta(zoneId);
  titleOverlay.setZoneLabel(`0${meta.order} ${meta.name.toUpperCase()}`);
  lastNextZoneId = CAMPAIGN_ZONES.find((z) => z.order === meta.order + 1)?.id ?? null;

  return new ValleySession(
    assets,
    audio,
    {
      onHudUpdate: (st) => {
        hud.update(st);
        mapSheet.update(st);
      },
      onOpenGearSheet: () => {
        openMap('skills');
      },
      onOutcome: (victory, stats) => {
        if (victory && stats.nextZoneId) {
          lastNextZoneId = stats.nextZoneId;
        }
      },
    },
    companionPair,
    3,
    zoneId
  );
}

function loadZone(zoneId: CampaignZoneId, autoEnterPlay = true): void {
  if (session) {
    session.dispose();
  }
  session = createZoneSession(zoneId);
  session.resize(window.innerWidth, window.innerHeight);
  mapSheet.hide();
  if (autoEnterPlay) {
    enterPlay();
  } else {
    hud.update(session.getHudState());
  }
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

function openMap(tab: DossierTab = 'map'): void {
  if (!session) return;
  inputController.setActive(false);
  session.setMode('paused');
  mapSheet.show(session.getHudState(), tab);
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
  if (e.code === 'Space') {
    e.preventDefault();
    session.jumpOrClimb();
  } else if (e.code === 'KeyE') {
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
      else openMap('map');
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

// Right-click ADS + Left-click manual shot while ADS + mobile right-side double-tap jump
let lastRightTapMs = 0;
window.addEventListener('pointerdown', (e) => {
  if (!session || session.mode !== 'play') return;
  if ((e.target as HTMLElement)?.closest('button')) return;
  if (e.pointerType === 'touch' && e.clientX > window.innerWidth * 0.45) {
    const now = performance.now();
    if (now - lastRightTapMs < 290) {
      session.jumpOrClimb();
      lastRightTapMs = 0;
    } else {
      lastRightTapMs = now;
    }
  }
});

window.addEventListener('mousedown', (e) => {
  if (!session || session.mode !== 'play') return;
  if ((e.target as HTMLElement)?.closest('button')) return;
  if (e.button === 2) {
    session.setAds(true);
  } else if (e.button === 0 && session.adsActive) {
    session.firePlayerWeapon();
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
  postFx.resize(w, h, renderer.getPixelRatio());
  session?.resize(w, h);
});

// Boot: preload real MIT/CC0 assets, mount active campaign zone in Graphic Noir, enter Title Camera
async function boot(): Promise<void> {
  await assets.preloadAll((pct, label) => {
    titleOverlay.setProgress(pct, label);
  });

  const urlZone = params.get('zone') as CampaignZoneId | null;
  const startZone: CampaignZoneId =
    urlZone && VALID_ZONES.includes(urlZone)
      ? urlZone
      : campaignStore.getState().activeZoneId;

  session = createZoneSession(startZone);

  // Clean QA hook for automated Playwright tests
  (window as unknown as Record<string, unknown>).__az = {
    saveStore,
    campaignStore,
    getSession: () => session,
    getStateSnapshot: () => session?.getHudState() ?? null,
    setRenderStyle: (style: RenderStyleId) => {
      postFx.setStyle(style);
      campaignStore.setRenderStyle(style);
    },
    getRenderStyle: () => postFx.getStyle(),
    loadZone: (id: CampaignZoneId, autoPlay = true) => loadZone(id, autoPlay),
    enterPlay: () => enterPlay(),
    setMood: (m: SkyMood) => session?.setMood(m),
    equipWeapon: (w: 'none' | 'pistol' | 'rifle' | 'hatchet') => session?.setWeapon(w),
    selectCompanions: (a: HeroClassId, b: HeroClassId) => {
      companionPair = [a, b];
      campaignStore.setSelectedPair(companionPair);
      session?.spawnCompanions(companionPair);
    },
    unlockSkill: (skill: SkillUnlockId) => {
      campaignStore.unlockSkillFree(skill);
      session?.syncProgressionFromStore();
    },
    jumpOrClimb: () => session?.jumpOrClimb() ?? false,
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
    openMap: (tab: DossierTab = 'map') => openMap(tab),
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
      postFx.render(renderer, session.scene, session.camera, dt);
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

void boot().catch((err) => {
  console.error('ALPHA Z boot failed:', err);
  titleOverlay.setProgress(1, `Error: ${err instanceof Error ? err.message : String(err)}`);
});
