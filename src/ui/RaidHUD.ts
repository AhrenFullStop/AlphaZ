import type { CoopPingKind, InteractKind, MissionHUDState, RadarSnapshot, ZombieClass } from '../types';
import { CLASS_COLOR, iconSvg, type IconName } from './icons';

export interface RaidHUDCallbacks {
  onOpenBlueprint: () => void;
  onTogglePause: () => void;
  onScanStart: () => void;
  onScanEnd: () => void;
  onLure: () => void;
  onInteract: () => void;
  onBite: () => void;
  onShoot: () => void;
  onSwapWeapon: () => void;
  onDetonateC4: () => void;
  onGoA: () => void;
  onGoB: () => void;
  onGoAStart?: () => void;
  onGoAEnd?: () => void;
  onGoBStart?: () => void;
  onGoBEnd?: () => void;
  onSetPauseSlot?: (slot: 'all' | 'A' | 'B') => void;
  onToggleCrouch: () => void;
  onToggleSprint?: () => void;
  onJump: () => void;
  onToggleAim: () => void;
  onOpenWorldMap?: () => void;
  onSkipCinematic: () => void;
  onRetryBlueprint: () => void;
  onRetryScout: () => void;
  onRetreatToLair: () => void;
  onLookDelta?: (dx: number, dy: number) => void;
  onCycleVoiceMode?: () => void;
  onPttChange?: (active: boolean) => void;
  onCoopPing?: (kind: CoopPingKind) => void;
}

const FIVE_CLASSES: ZombieClass[] = ['normie', 'crawler', 'skittish', 'brute', 'kamikaze'];
const RING_RADIUS = 14;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function interactMeta(
  kind: InteractKind,
  fallbackLabel: string
): { icon: IconName; label: string } {
  switch (kind) {
    case 'revive_partner':
      return { icon: 'revive', label: (fallbackLabel || 'REVIVE').toUpperCase() };
    case 'gate':
      return { icon: 'door_open', label: 'GATE' };
    case 'alarm':
      return { icon: 'alarm', label: 'ALARM' };
    case 'ladder':
      return { icon: 'ladder', label: 'LADDER' };
    case 'plant_c4':
      return { icon: 'c4', label: 'PLANT C4' };
    case 'armory':
      return { icon: 'armory', label: 'ARMORY' };
    case 'generator':
      return { icon: 'sabotage', label: 'POWER' };
    case 'cache':
      return { icon: 'cache', label: 'LOOT' };
    case 'propane':
      return { icon: 'propane', label: 'IGNITE' };
    default:
      return { icon: 'sabotage', label: (fallbackLabel || 'USE').toUpperCase() };
  }
}

export class RaidHUD {
  private readonly container: HTMLElement;
  private readonly callbacks: RaidHUDCallbacks;
  private readonly root: HTMLDivElement;

  private readonly chrome: HTMLDivElement;
  private readonly hpFill: HTMLDivElement;
  private readonly suspicionArc: SVGCircleElement;
  private readonly eyeGlyph: HTMLDivElement;
  private readonly roofBadge: HTMLDivElement;
  private readonly alarmChip: HTMLDivElement;
  private readonly alertDot: HTMLDivElement;
  private readonly buildingChip: HTMLDivElement;
  private readonly buildingLabel: HTMLSpanElement;

  private readonly humansCount: HTMLSpanElement;
  private readonly civGroup: HTMLSpanElement;
  private readonly civCount: HTMLSpanElement;
  private readonly infectedGroup: HTMLSpanElement;
  private readonly infectedCount: HTMLSpanElement;
  private readonly hordeGroup: HTMLDivElement;
  private readonly tutorialPill: HTMLDivElement;
  private readonly barkLine: HTMLDivElement;

  private readonly topModeBtn: HTMLButtonElement;
  private readonly topModeContent: HTMLSpanElement;
  private readonly menuPop: HTMLDivElement;
  private readonly menuRetryBpBtn: HTMLButtonElement;

  private readonly thumbCluster: HTMLDivElement;
  private readonly detonateBtn: HTMLButtonElement;
  private readonly detonateCount: HTMLSpanElement;
  private readonly interactBtn: HTMLButtonElement;
  private readonly interactIcon: HTMLSpanElement;
  private readonly interactLabelEl: HTMLSpanElement;

  private readonly goABtn: HTMLButtonElement;
  private readonly goAIcon: HTMLSpanElement;
  private readonly goAPip: HTMLSpanElement;
  private readonly goBBtn: HTMLButtonElement;
  private readonly goBIcon: HTMLSpanElement;
  private readonly goBPip: HTMLSpanElement;

  private readonly scanBtn: HTMLButtonElement;
  private readonly lureBtn: HTMLButtonElement;
  private readonly weaponGroup: HTMLDivElement;
  private readonly swapBtn: HTMLButtonElement;
  private readonly shootBtn: HTMLButtonElement;
  private readonly ammoPip: HTMLSpanElement;
  private readonly jumpBtn: HTMLButtonElement;
  private readonly mapBtn: HTMLButtonElement;
  private readonly scopeOverlay: HTMLDivElement;
  private readonly scopeReticle: HTMLDivElement;
  private readonly screenFlash: HTMLDivElement;
  private readonly crouchVignette: HTMLDivElement;
  private readonly fpCenterWrap: HTMLDivElement;
  private readonly crosshairEl: HTMLDivElement;
  private readonly hitmarkerEl: HTMLDivElement;
  private readonly biteBracketsEl: HTMLDivElement;
  private readonly dmgArcEl: HTMLDivElement;
  private readonly awarenessArcEl: HTMLDivElement;
  private readonly awarenessPathEl: SVGPathElement;
  private readonly calloutEl: HTMLDivElement;
  private readonly centerPromptEl: HTMLDivElement;
  private readonly radarWrap: HTMLDivElement;
  private readonly radarCanvas: HTMLCanvasElement;
  private readonly radarCtx: CanvasRenderingContext2D | null;

  private readonly crouchBtn: HTMLButtonElement;
  private readonly crouchIcon: HTMLSpanElement;
  private readonly crouchLbl: HTMLSpanElement;
  private readonly biteBtn: HTMLButtonElement;
  private readonly biteLbl: HTMLSpanElement;

  private readonly cinematicOverlay: HTMLDivElement;
  private readonly cinematicTag: HTMLSpanElement;
  private readonly pauseFrame: HTMLDivElement;
  private readonly pausePill: HTMLDivElement;
  private readonly defeatBackdrop: HTMLDivElement;
  private readonly defeatRetryBpBtn: HTMLButtonElement;
  private readonly heroStripEl: HTMLDivElement;
  private readonly heroTrackersEl: HTMLDivElement;
  private readonly craneBannerEl: HTMLDivElement;
  private readonly pauseSlotBtns: HTMLButtonElement[];
  private readonly coopBarEl: HTMLDivElement;
  private readonly coopPartnerEl: HTMLSpanElement;
  private readonly coopVoiceBtn: HTMLButtonElement;
  private readonly coopPttBtn: HTMLButtonElement;
  private readonly coopPingBtn: HTMLButtonElement;
  private readonly downedBannerEl: HTMLDivElement;

  private visible = false;
  private menuOpen = false;
  private scanHolding = false;
  private lastAlphaHp = -1;
  private flashTimer: number | null = null;

  // Frame-diff keys for silky 60fps updates
  private lastAlarmKey = '';
  private lastHordeKey = '';
  private lastHeroStripKey = '';
  private lastCoopKey = '';
  private lastBarkKey = '';
  private lastTopModeKey = '';
  private lastInteractKey = '';
  private lastCenterPromptKey = '';
  private lastCalloutId = -1;
  private lastCrouchBtnKey = '';
  private lastGoAState: boolean | null = null;
  private lastGoBState: boolean | null = null;
  private lastWeaponIcon = '';
  private lastRadarDrawMs = 0;
  private lastHpPct = -1;
  private lastSuspKey = '';
  private lastEscapeKey = '';

  constructor(container: HTMLElement, callbacks: RaidHUDCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.root = document.createElement('div');
    this.root.className = 'az-hud-root az-hidden';
    this.root.innerHTML = this.buildMarkup();
    this.container.appendChild(this.root);

    this.chrome = this.q<HTMLDivElement>('[data-el="chrome"]');
    this.hpFill = this.q<HTMLDivElement>('[data-el="hp-fill"]');
    this.suspicionArc = this.q<SVGCircleElement>('[data-el="suspicion-arc"]');
    this.eyeGlyph = this.q<HTMLDivElement>('[data-el="eye-glyph"]');
    this.roofBadge = this.q<HTMLDivElement>('[data-el="roof-badge"]');
    this.alarmChip = this.q<HTMLDivElement>('[data-el="alarm-chip"]');
    this.alertDot = this.q<HTMLDivElement>('[data-el="alert-dot"]');
    this.buildingChip = this.q<HTMLDivElement>('[data-el="building-chip"]');
    this.buildingLabel = this.q<HTMLSpanElement>('[data-el="building-label"]');

    this.humansCount = this.q<HTMLSpanElement>('[data-el="humans-count"]');
    this.civGroup = this.q<HTMLSpanElement>('[data-el="civ-group"]');
    this.civCount = this.q<HTMLSpanElement>('[data-el="civ-count"]');
    this.infectedGroup = this.q<HTMLSpanElement>('[data-el="infected-group"]');
    this.infectedCount = this.q<HTMLSpanElement>('[data-el="infected-count"]');
    this.hordeGroup = this.q<HTMLDivElement>('[data-el="horde-group"]');
    this.tutorialPill = this.q<HTMLDivElement>('[data-el="tutorial-pill"]');
    this.barkLine = this.q<HTMLDivElement>('[data-el="bark-line"]');

    this.topModeBtn = this.q<HTMLButtonElement>('[data-btn="top-mode"]');
    this.topModeContent = this.q<HTMLSpanElement>('[data-el="top-mode-content"]');
    this.menuPop = this.q<HTMLDivElement>('[data-el="menu-pop"]');
    this.menuRetryBpBtn = this.q<HTMLButtonElement>('[data-menu-act="retry-bp"]');

    this.thumbCluster = this.q<HTMLDivElement>('[data-el="thumb-cluster"]');
    this.detonateBtn = this.q<HTMLButtonElement>('[data-btn="detonate-c4"]');
    this.detonateCount = this.q<HTMLSpanElement>('[data-el="detonate-count"]');
    this.interactBtn = this.q<HTMLButtonElement>('[data-btn="interact"]');
    this.interactIcon = this.q<HTMLSpanElement>('[data-el="interact-icon"]');
    this.interactLabelEl = this.q<HTMLSpanElement>('[data-el="interact-label"]');

    this.goABtn = this.q<HTMLButtonElement>('[data-btn="go-a"]');
    this.goAIcon = this.q<HTMLSpanElement>('[data-el="go-a-icon"]');
    this.goAPip = this.q<HTMLSpanElement>('[data-el="go-a-pip"]');
    this.goBBtn = this.q<HTMLButtonElement>('[data-btn="go-b"]');
    this.goBIcon = this.q<HTMLSpanElement>('[data-el="go-b-icon"]');
    this.goBPip = this.q<HTMLSpanElement>('[data-el="go-b-pip"]');

    this.scanBtn = this.q<HTMLButtonElement>('[data-btn="scan"]');
    this.lureBtn = this.q<HTMLButtonElement>('[data-btn="lure"]');
    this.weaponGroup = this.q<HTMLDivElement>('[data-el="weapon-group"]');
    this.swapBtn = this.q<HTMLButtonElement>('[data-btn="swap-weapon"]');
    this.shootBtn = this.q<HTMLButtonElement>('[data-btn="shoot"]');
    this.ammoPip = this.q<HTMLSpanElement>('[data-el="ammo-pip"]');
    this.jumpBtn = this.q<HTMLButtonElement>('[data-btn="jump"]');
    this.mapBtn = this.q<HTMLButtonElement>('[data-btn="world-map"]');
    this.scopeOverlay = this.q<HTMLDivElement>('[data-el="scope-overlay"]');
    this.scopeReticle = this.q<HTMLDivElement>('[data-el="scope-reticle"]');
    this.screenFlash = this.q<HTMLDivElement>('[data-el="screen-flash"]');
    this.crouchVignette = this.q<HTMLDivElement>('[data-el="crouch-vignette"]');
    this.fpCenterWrap = this.q<HTMLDivElement>('[data-el="fp-center"]');
    this.crosshairEl = this.q<HTMLDivElement>('[data-el="crosshair"]');
    this.hitmarkerEl = this.q<HTMLDivElement>('[data-el="hitmarker"]');
    this.biteBracketsEl = this.q<HTMLDivElement>('[data-el="bite-brackets"]');
    this.dmgArcEl = this.q<HTMLDivElement>('[data-el="dmg-arc"]');
    this.awarenessArcEl = this.q<HTMLDivElement>('[data-el="awareness-arc"]');
    this.awarenessPathEl = this.q<SVGPathElement>('[data-el="awareness-path"]');
    this.calloutEl = this.q<HTMLDivElement>('[data-el="callout"]');
    this.centerPromptEl = this.q<HTMLDivElement>('[data-el="center-prompt"]');
    this.radarWrap = this.q<HTMLDivElement>('[data-el="radar-wrap"]');
    this.radarCanvas = this.q<HTMLCanvasElement>('[data-el="radar-canvas"]');
    this.radarCtx = this.radarCanvas.getContext('2d');

    this.crouchBtn = this.q<HTMLButtonElement>('[data-btn="crouch"]');
    this.crouchIcon = this.q<HTMLSpanElement>('[data-el="crouch-icon"]');
    this.crouchLbl = this.q<HTMLSpanElement>('[data-el="crouch-lbl"]');
    this.biteBtn = this.q<HTMLButtonElement>('[data-btn="bite"]');
    this.biteLbl = this.q<HTMLSpanElement>('[data-el="bite-lbl"]');

    this.cinematicOverlay = this.q<HTMLDivElement>('[data-el="cinematic-overlay"]');
    this.cinematicTag = this.q<HTMLSpanElement>('[data-el="cinematic-tag"]');
    this.pauseFrame = this.q<HTMLDivElement>('[data-el="pause-frame"]');
    this.pausePill = this.q<HTMLDivElement>('[data-el="pause-pill"]');
    this.defeatBackdrop = this.q<HTMLDivElement>('[data-el="defeat-backdrop"]');
    this.defeatRetryBpBtn = this.q<HTMLButtonElement>('[data-defeat-act="retry-bp"]');
    this.heroStripEl = this.q<HTMLDivElement>('[data-el="hero-strip"]');
    this.heroTrackersEl = this.q<HTMLDivElement>('[data-el="hero-trackers"]');
    this.craneBannerEl = this.q<HTMLDivElement>('[data-el="crane-banner"]');
    this.pauseSlotBtns = Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-pause-slot]'));
    this.coopBarEl = this.q<HTMLDivElement>('[data-el="coop-bar"]');
    this.coopPartnerEl = this.q<HTMLSpanElement>('[data-el="coop-partner"]');
    this.coopVoiceBtn = this.q<HTMLButtonElement>('[data-btn="coop-voice"]');
    this.coopPttBtn = this.q<HTMLButtonElement>('[data-btn="coop-ptt"]');
    this.coopPingBtn = this.q<HTMLButtonElement>('[data-btn="coop-ping"]');
    this.downedBannerEl = this.q<HTMLDivElement>('[data-el="downed-banner"]');

    this.suspicionArc.style.strokeDasharray = `${RING_CIRCUMFERENCE.toFixed(2)}`;
    this.suspicionArc.style.strokeDashoffset = `${RING_CIRCUMFERENCE.toFixed(2)}`;

    this.bindEvents();
  }

  public show(): void {
    this.visible = true;
    this.menuOpen = false;
    this.lastAlphaHp = -1;
    this.menuPop.classList.add('az-hidden');
    this.root.classList.remove('az-hidden');
  }

  public hide(): void {
    this.visible = false;
    this.menuOpen = false;
    this.lastAlphaHp = -1;
    if (this.flashTimer !== null) {
      window.clearTimeout(this.flashTimer);
      this.flashTimer = null;
    }
    this.screenFlash.classList.remove('az-dmg-flash', 'az-heal-flash');
    this.endScanIfActive();
    this.scopeOverlay.classList.add('az-hidden');
    this.crouchVignette.classList.remove('az-active');
    this.fpCenterWrap.classList.add('az-hidden');
    this.centerPromptEl.classList.add('az-hidden');
    this.calloutEl.classList.add('az-hidden');
    this.radarWrap.classList.add('az-hidden');
    this.awarenessArcEl.classList.remove('az-active');
    this.lastCenterPromptKey = '';
    this.lastCalloutId = -1;
    this.root.classList.add('az-hidden');
  }

  public update(state: MissionHUDState): void {
    if (!this.visible) return;

    const isBlueprint = state.phase === 'blueprint';
    const isScout = state.phase === 'scout';
    const isRaid = state.phase === 'raid';
    const isPause = state.phase === 'tactical_pause';
    const isCinematic = state.phase === 'go_cinematic';
    const isCaptured = state.phase === 'captured';
    const isDefeat = state.phase === 'defeat';

    this.chrome.classList.toggle('az-hidden', isBlueprint || isCinematic || isDefeat);
    this.thumbCluster.classList.toggle('az-hidden', !(isScout || isRaid || isCaptured));
    this.cinematicOverlay.classList.toggle('az-hidden', !isCinematic);
    this.pauseFrame.classList.toggle('az-hidden', !isPause);
    this.pausePill.classList.toggle('az-hidden', !isPause);
    this.defeatBackdrop.classList.toggle('az-hidden', !isDefeat);

    this.menuRetryBpBtn.classList.toggle('az-hidden', !state.blueprintUnlocked);
    this.defeatRetryBpBtn.classList.toggle('az-hidden', !state.blueprintUnlocked);

    if (isCinematic) {
      this.cinematicTag.textContent = state.goCinematicLabel || 'GO';
      return;
    }

    if (isBlueprint || isDefeat) {
      this.endScanIfActive();
      this.scopeOverlay.classList.add('az-hidden');
      return;
    }

    // 0. Tactile Damage / Heal Screen Vignette Flash
    if (this.lastAlphaHp >= 0 && state.alphaHp !== this.lastAlphaHp) {
      const delta = state.alphaHp - this.lastAlphaHp;
      if (delta < -1.5) this.triggerScreenFlash('az-dmg-flash');
      else if (delta > 3) this.triggerScreenFlash('az-heal-flash');
    }
    this.lastAlphaHp = state.alphaHp;

    // 1. Top-Left: Stealth Eye, HP, Roof Elevation, Alarm Status, Building Chip
    const susp = Math.max(0, Math.min(1, state.suspicion));
    const eyeColor =
      susp >= 0.72
        ? '#ef4444'
        : susp >= 0.25
          ? '#f59e0b'
          : state.inShadow
            ? '#4ade80'
            : '#cbd5e1';
    const suspKey = `${Math.round(susp * 100)}:${eyeColor}`;
    if (suspKey !== this.lastSuspKey) {
      this.lastSuspKey = suspKey;
      this.suspicionArc.style.strokeDashoffset = `${(RING_CIRCUMFERENCE * (1 - susp)).toFixed(2)}`;
      this.suspicionArc.style.stroke = susp > 0.04 ? eyeColor : 'transparent';
      this.eyeGlyph.style.color = eyeColor;
    }
    const eyeMeter = this.eyeGlyph.parentElement;
    if (eyeMeter) {
      const illum = state.illumination ?? (state.inShadow ? 0.2 : 0.5);
      eyeMeter.classList.toggle('az-lit-shadow', illum < 0.34);
      eyeMeter.classList.toggle('az-lit-dim', illum >= 0.34 && illum < 0.68);
      eyeMeter.classList.toggle('az-lit-exposed', illum >= 0.68);
    }

    const hpPct =
      state.alphaMaxHp > 0
        ? Math.max(0, Math.min(100, Math.round((state.alphaHp / state.alphaMaxHp) * 100)))
        : 0;
    if (hpPct !== this.lastHpPct) {
      this.lastHpPct = hpPct;
      this.hpFill.style.width = `${hpPct}%`;
      this.hpFill.style.background =
        hpPct <= 25 ? 'var(--az-crimson)' : hpPct <= 50 ? 'var(--az-brass)' : 'var(--az-emerald)';
    }

    this.roofBadge.classList.toggle('az-hidden', state.elevationY <= 1.0);

    const alarmKey = `${isCaptured}:${state.alarmTriggered}:${state.alarmsRemaining}`;
    if (alarmKey !== this.lastAlarmKey) {
      this.lastAlarmKey = alarmKey;
      if (isCaptured) {
        this.alarmChip.className = 'az-alarm-chip az-hidden';
      } else if (state.alarmTriggered) {
        this.alarmChip.className = 'az-alarm-chip az-triggered';
        this.alarmChip.innerHTML = `${iconSvg('alarm', 12)}<span>ALARM</span>`;
      } else if (state.alarmsRemaining > 0) {
        this.alarmChip.className = 'az-alarm-chip az-mono';
        this.alarmChip.innerHTML = `${iconSvg('alarm', 12)}<span>${state.alarmsRemaining}</span>`;
      } else {
        this.alarmChip.className = 'az-alarm-chip az-hidden';
      }
    }

    this.alertDot.classList.toggle('az-hidden', isCaptured || !state.baseAlerted || state.alarmTriggered);

    if (state.insideBuildingLabel) {
      this.buildingLabel.textContent = state.insideBuildingLabel;
      this.buildingChip.classList.remove('az-hidden');
    } else {
      this.buildingChip.classList.add('az-hidden');
    }

    // 2. Top-Center: Escape Objective OR Humans/Civilians/Infected/Horde Counts
    const isEscapeMode = state.objectiveMode === 'escape';
    if (isEscapeMode) {
      const distM = Math.round(state.escapeDistanceM ?? 0);
      const escKey = `esc:${distM}`;
      if (escKey !== this.lastEscapeKey) {
        this.lastEscapeKey = escKey;
        this.humansCount.textContent = `ESCAPE • ${distM}m`;
      }
      this.civGroup.classList.add('az-hidden');
      this.infectedGroup.classList.add('az-hidden');
      this.hordeGroup.classList.add('az-hidden');
    } else {
      this.lastEscapeKey = '';
      this.hordeGroup.classList.remove('az-hidden');
      this.humansCount.textContent = `${state.humansRemaining}/${state.humansTotal}`;
      if (state.civiliansRemaining > 0) {
        this.civCount.textContent = `${state.civiliansRemaining}`;
        this.civGroup.classList.remove('az-hidden');
      } else {
        this.civGroup.classList.add('az-hidden');
      }

      const infected = state.infectedDownedCount ?? 0;
      if (infected > 0 && !isCaptured) {
        this.infectedCount.textContent = `+${infected}`;
        this.infectedGroup.classList.remove('az-hidden');
      } else {
        this.infectedGroup.classList.add('az-hidden');
      }

      const hordeKey = `${state.totalHordeAlive}:${state.hordeAlive.normie},${state.hordeAlive.crawler},${state.hordeAlive.skittish},${state.hordeAlive.brute},${state.hordeAlive.kamikaze}`;
      if (hordeKey !== this.lastHordeKey) {
        this.lastHordeKey = hordeKey;
        if (state.totalHordeAlive === 0) {
          this.hordeGroup.innerHTML = `<span style="color:var(--az-cyan);display:flex;">${iconSvg('solo', 14)}</span>`;
        } else {
          this.hordeGroup.innerHTML = FIVE_CLASSES.map((cls) => {
            const n = state.hordeAlive[cls] ?? 0;
            if (n <= 0) return '';
            return `<span class="az-count-group az-mono"><span class="az-dot" style="background:${CLASS_COLOR[cls]};"></span>${n}</span>`;
          }).join('');
        }
      }
    }

    // Deployed Hero Status Strip (2 compact chips under top-left HP)
    const heroes = state.deployedHeroes ?? [];
    if (heroes.length > 0 && !isEscapeMode) {
      const hKey = heroes
        .map((h) => `${h.id}:${h.hp}/${h.maxHp}:${h.mood}:${h.alive}:${h.state}`)
        .join('|');
      if (hKey !== this.lastHeroStripKey) {
        this.lastHeroStripKey = hKey;
        this.heroStripEl.innerHTML = heroes
          .map((h) => {
            const pct = Math.max(0, Math.min(100, Math.round((h.hp / Math.max(1, h.maxHp)) * 100)));
            const color = CLASS_COLOR[h.id];
            const isRav = h.mood === 'ravenous';
            const badge = !h.alive
              ? 'KO'
              : h.state === 'FLEE'
                ? 'FLEE'
                : isRav
                  ? 'RAV'
                  : `${h.hunger}%`;
            return `
              <div class="az-hero-hud-chip ${!h.alive ? 'az-ko' : ''} ${isRav ? 'az-rav' : ''}" style="border-left:2px solid ${color};">
                <div class="az-hhc-row">
                  <span class="az-hhc-name" style="color:${color};">${h.callsign}</span>
                  <span class="az-hhc-tag az-mono" style="color:${!h.alive ? '#f87171' : isRav ? '#ef4444' : '#cbd5e1'};">${badge}</span>
                </div>
                <div class="az-hhc-bar"><div class="az-hhc-fill" style="width:${pct}%;background:${!h.alive ? '#64748b' : color};"></div></div>
              </div>
            `;
          })
          .join('');
      }
      this.heroStripEl.classList.remove('az-hidden');
    } else {
      this.heroStripEl.classList.add('az-hidden');
    }

    // Co-Op Partner + Voice Comms + Ping Strip (only shown when Co-Op is active!)
    const coop = state.coop;
    if (coop && coop.active) {
      this.coopBarEl.classList.remove('az-hidden');
      const pttOn = Boolean(coop.pttActive);
      const cKey = `${coop.partnerConnected}:${coop.partnerCallsign}:${coop.partnerHp}:${coop.partnerDowned}:${coop.partnerDownedTimer}:${coop.voiceMode}:${coop.localSpeaking}:${coop.partnerSpeaking}:${pttOn}`;
      if (cKey !== this.lastCoopKey) {
        this.lastCoopKey = cKey;
        const pStatus = !coop.partnerConnected
          ? 'WAITING'
          : coop.partnerDowned
            ? `DOWN ${coop.partnerDownedTimer}s`
            : `${coop.partnerHp} HP`;
        this.coopPartnerEl.innerHTML = `
          <span class="az-coop-dot ${coop.partnerSpeaking ? 'az-talk' : ''} ${coop.partnerDowned ? 'az-down' : ''}"></span>
          <span class="az-mono" style="font-size:10px;font-weight:900;">${coop.partnerCallsign}</span>
          <span class="az-mono" style="font-size:9px;color:${coop.partnerDowned ? '#f87171' : '#38bdf8'};">${pStatus}</span>
        `;
        const vLabel =
          coop.voiceMode === 'open' ? 'OPEN' : coop.voiceMode === 'ptt' ? 'PTT' : 'MUTE';
        this.coopVoiceBtn.innerHTML = `${iconSvg(coop.voiceMode === 'muted' ? 'mic_off' : 'mic', 13)}<span>${vLabel}</span>`;
        this.coopVoiceBtn.classList.toggle('az-talk', coop.localSpeaking);
        this.coopPttBtn.classList.toggle('az-hidden', coop.voiceMode !== 'ptt');
        this.coopPttBtn.classList.toggle('az-on', pttOn);
      }

      if (coop.localDowned) {
        this.downedBannerEl.classList.remove('az-hidden');
        this.downedBannerEl.textContent = `DOWNED (${coop.localDownedTimer}s) • WAIT FOR ${coop.partnerCallsign} TO REVIVE`;
      } else {
        this.downedBannerEl.classList.add('az-hidden');
      }
    } else {
      this.coopBarEl.classList.add('az-hidden');
      this.downedBannerEl.classList.add('az-hidden');
    }

    this.tutorialPill.classList.toggle('az-captured', isCaptured);
    if (state.tutorialHint) {
      this.tutorialPill.textContent = state.tutorialHint;
      this.tutorialPill.classList.remove('az-hidden');
    } else {
      this.tutorialPill.classList.add('az-hidden');
    }

    if (state.activeBark) {
      const bKey = `${state.activeBark.tone}:${state.activeBark.text}`;
      if (bKey !== this.lastBarkKey) {
        this.lastBarkKey = bKey;
        this.barkLine.className = `az-bark-line az-tone-${state.activeBark.tone}`;
        this.barkLine.textContent = state.activeBark.text;
      }
      this.barkLine.classList.remove('az-hidden');
    } else {
      this.lastBarkKey = '';
      this.barkLine.classList.add('az-hidden');
    }

    // 3. Top-Right: Map (Scout when unlocked), Pause/Play (Raid/Pause), or Extract (Captured)
    const showTopMode = isCaptured ? false : isScout ? state.blueprintUnlocked : true;
    this.topModeBtn.classList.toggle('az-hidden', !showTopMode);
    const modeKey = isScout
      ? `scout:${Math.round(state.scoutedPercent)}`
      : isPause
        ? 'pause'
        : 'raid';
    if (showTopMode && modeKey !== this.lastTopModeKey) {
      this.lastTopModeKey = modeKey;
      if (isScout) {
        this.topModeBtn.dataset.mode = 'blueprint';
        this.topModeBtn.className = 'az-btn az-btn-sm az-btn-brass';
        this.topModeContent.innerHTML = `${iconSvg('map', 16)}<span>MAP</span><span class="az-mono" style="opacity:0.8;">${Math.round(state.scoutedPercent)}%</span>`;
      } else if (isPause) {
        this.topModeBtn.dataset.mode = 'pause';
        this.topModeBtn.className = 'az-btn az-btn-sm az-btn-go';
        this.topModeContent.innerHTML = iconSvg('play', 16);
      } else {
        this.topModeBtn.dataset.mode = 'pause';
        this.topModeBtn.className = 'az-btn az-btn-sm';
        this.topModeContent.innerHTML = iconSvg('pause', 16);
      }
    }

    // 4. Bottom-Right Thumb Cluster (Super Responsive, Zero Overlap)
    // Detonate C4 chip (whenever C4 planted > 0)
    const hasC4Planted = state.c4PlantedCount > 0;
    this.detonateBtn.classList.toggle('az-hidden', !hasC4Planted);
    if (hasC4Planted) {
      this.detonateCount.textContent = state.c4PlantedCount > 1 ? `×${state.c4PlantedCount}` : '';
    }

    // Contextual Interact chip (whenever in range of gate/alarm/c4/armory/power/loot)
    this.interactBtn.classList.toggle('az-hidden', !state.canInteract || state.interactKind === 'ladder');
    if (state.canInteract) {
      const iKey = `${state.interactKind}:${state.interactLabel}`;
      if (iKey !== this.lastInteractKey) {
        this.lastInteractKey = iKey;
        const meta = interactMeta(state.interactKind, state.interactLabel);
        this.interactIcon.innerHTML = iconSvg(meta.icon, 18);
        this.interactLabelEl.textContent = meta.label;
      }
    }

    // Go-Codes A / B (Hold to launch & watch Hero live from overhead crane; hold again to re-watch!)
    const showGo =
      isRaid &&
      (state.totalHordeAlive > 0 || state.goACount > 0 || state.goBCount > 0 || Boolean(state.goAHeroClass) || Boolean(state.goBHeroClass));
    this.goABtn.classList.toggle('az-hidden', !showGo);
    this.goBBtn.classList.toggle('az-hidden', !showGo);
    if (showGo) {
      const aWatching = state.craneWatchingSlot === 'A';
      if (this.lastGoAState !== state.goAFired) {
        this.lastGoAState = state.goAFired;
        this.goAIcon.innerHTML = state.goAFired ? `${iconSvg('eye', 16)}<span style="font-size:10px;margin-left:2px;">A</span>` : 'A';
        this.goABtn.classList.toggle('az-pad-emerald', state.goAFired);
        this.goABtn.classList.toggle('az-pad-cyan', !state.goAFired);
      }
      this.goABtn.classList.toggle('az-crane-holding', aWatching);
      this.goAPip.textContent = state.goAFired ? 'CAM' : `${state.goACount}`;
      this.goAPip.classList.toggle('az-hidden', !state.goAFired && state.goACount <= 0);

      const bWatching = state.craneWatchingSlot === 'B';
      if (this.lastGoBState !== state.goBFired) {
        this.lastGoBState = state.goBFired;
        this.goBIcon.innerHTML = state.goBFired ? `${iconSvg('eye', 16)}<span style="font-size:10px;margin-left:2px;">B</span>` : 'B';
      }
      this.goBBtn.classList.toggle('az-crane-holding', bWatching);
      this.goBPip.textContent = state.goBFired ? 'CAM' : `${state.goBCount}`;
      this.goBPip.classList.toggle('az-hidden', !state.goBFired && state.goBCount <= 0);
    }

    // Hold-to-Watch Crane live banner
    if (state.craneWatchingSlot) {
      this.craneBannerEl.textContent = state.goCinematicLabel || `HERO CAM [${state.craneWatchingSlot}] • RELEASE TO RETURN`;
      this.craneBannerEl.classList.remove('az-hidden');
    } else {
      this.craneBannerEl.classList.add('az-hidden');
    }

    // Tactical Pause slot selector pills (ALL / A / B)
    if (isPause) {
      const activeSlot = state.pauseRouteSlot ?? 'all';
      for (const btn of this.pauseSlotBtns) {
        btn.classList.toggle('az-active', btn.dataset.pauseSlot === activeSlot);
      }
    }

    // Floating World-Space Hero Trackers ("Huddle Indicator")
    const trackers = state.heroTrackers ?? [];
    if (trackers.length > 0 && (isRaid || isPause)) {
      this.heroTrackersEl.classList.remove('az-hidden');
      this.heroTrackersEl.innerHTML = trackers
        .map((t) => {
          const pct = Math.round(t.hpRatio * 100);
          const lx = t.offscreen ? Math.max(0.09, Math.min(0.91, t.screenX)) : Math.max(0.07, Math.min(0.93, t.screenX));
          const ly = t.offscreen ? Math.max(0.18, Math.min(0.84, t.screenY)) : Math.max(0.16, Math.min(0.86, t.screenY));
          return `<div class="az-world-tracker ${t.offscreen ? 'az-offscreen' : ''} ${t.staged ? 'az-staged' : ''}" style="left:${(lx * 100).toFixed(2)}%;top:${(ly * 100).toFixed(2)}%;--trk-c:${t.color};">
            <span class="az-trk-slot">${t.slot}</span>
            <span class="az-trk-name">${t.callsign}</span>
            <span class="az-trk-dist az-mono">${t.distanceM}m</span>
            <span class="az-trk-hp"><i style="width:${pct}%;"></i></span>
          </div>`;
        })
        .join('');
    } else {
      this.heroTrackersEl.classList.add('az-hidden');
      if (this.heroTrackersEl.childElementCount > 0) this.heroTrackersEl.innerHTML = '';
    }

    // Scan & Lure (Scout + unlocked) vs Shoot/Weapon (only when armed)
    const showScan = isScout && state.scanUnlocked !== false;
    const showLure = isScout && state.lureUnlocked !== false;
    this.scanBtn.classList.toggle('az-hidden', !showScan);
    this.lureBtn.classList.toggle('az-hidden', !showLure);
    if (!showScan) this.endScanIfActive();

    const hasFirearms = state.unlockedWeapons.some((w) => w !== 'none');
    this.weaponGroup.classList.toggle('az-hidden', !hasFirearms);
    if (hasFirearms) {
      const wIcon: IconName =
        state.equippedWeapon === 'shotgun'
          ? 'shotgun'
          : state.equippedWeapon === 'pistol'
            ? 'pistol'
            : 'bite';
      if (this.lastWeaponIcon !== wIcon) {
        this.lastWeaponIcon = wIcon;
        this.swapBtn.innerHTML = iconSvg(wIcon, 18);
      }
      this.shootBtn.classList.toggle('az-hidden', state.equippedWeapon === 'none');
      this.ammoPip.textContent = `${state.ammo}`;
      const ammoLow = state.equippedWeapon !== 'none' && state.ammo <= 1;
      this.ammoPip.classList.toggle('az-ammo-low', ammoLow);
      this.shootBtn.classList.toggle('az-ammo-low', ammoLow);
      this.shootBtn.disabled = !state.isAiming && state.ammo <= 0;
    }

    // Jump & Extract buttons
    this.jumpBtn.classList.toggle('az-pad-cyan', Boolean(state.isJumping));
    const showExtract = isCaptured || Boolean(state.outpostCaptured);
    this.mapBtn.classList.toggle('az-hidden', !showExtract);
    this.mapBtn.classList.toggle('az-extract-pulse', showExtract);

    const aiming = Boolean(state.isAiming) && state.equippedWeapon !== 'none';
    this.shootBtn.classList.toggle('az-pad-crimson', aiming);
    this.scopeOverlay.classList.toggle('az-hidden', !aiming);
    const lockProg = Math.max(0, Math.min(1, state.aimLockProgress ?? 0));
    this.scopeReticle.style.setProperty('--az-lock', lockProg.toFixed(3));
    this.scopeReticle.classList.toggle('az-locked', Boolean(state.aimLocked));

    // First-person diegetic HUD overlays
    const isFp = Boolean(state.isFirstPerson) && (isScout || isRaid || isCaptured);
    const showRadar = isFp && Boolean(state.radarData) && state.radarUnlocked !== false;
    this.crouchVignette.classList.toggle('az-active', isFp && state.isCrouching);
    this.fpCenterWrap.classList.toggle('az-hidden', !isFp);
    this.radarWrap.classList.toggle('az-hidden', !showRadar);
    if (isFp) {
      this.crosshairEl.classList.toggle('az-hidden', aiming);
      this.crosshairEl.classList.toggle('az-ch-aim', Boolean(state.aimAssistActive));
      this.hitmarkerEl.classList.toggle('az-active', Boolean(state.hitMarkerActive));
      this.hitmarkerEl.classList.toggle('az-hs', Boolean(state.hitMarkerHeadshot));
      this.biteBracketsEl.classList.toggle(
        'az-active',
        state.canBite && !isCaptured && state.biteUnlocked !== false
      );

      if (state.hitAngle != null) {
        const deg = (state.hitAngle * 180) / Math.PI;
        this.dmgArcEl.style.transform = `translate(-50%, -50%) rotate(${deg.toFixed(1)}deg)`;
        this.dmgArcEl.classList.add('az-active');
      } else {
        this.dmgArcEl.classList.remove('az-active');
      }

      const awLvl = state.awarenessLevel ?? 0;
      if (state.awarenessAngle != null && awLvl > 0.08 && !isCaptured) {
        const deg = (state.awarenessAngle * 180) / Math.PI;
        this.awarenessArcEl.style.transform = `translate(-50%, -50%) rotate(${deg.toFixed(1)}deg)`;
        this.awarenessArcEl.style.opacity = `${Math.min(1, 0.35 + awLvl * 0.65).toFixed(2)}`;
        const awColor =
          awLvl >= 0.72 ? '#ef4444' : awLvl >= 0.32 ? '#f59e0b' : '#e2e8f0';
        this.awarenessPathEl.setAttribute('stroke', awColor);
        this.awarenessArcEl.classList.add('az-active');
      } else {
        this.awarenessArcEl.classList.remove('az-active');
      }

      if (showRadar && state.radarData) {
        const now = performance.now();
        if (now - this.lastRadarDrawMs >= 50) {
          this.lastRadarDrawMs = now;
          this.drawRadar(state.radarData);
        }
      }
    } else {
      this.dmgArcEl.classList.remove('az-active');
      this.awarenessArcEl.classList.remove('az-active');
    }

    if (state.callout && isFp) {
      if (state.callout.id !== this.lastCalloutId) {
        this.lastCalloutId = state.callout.id;
        this.calloutEl.className = `az-callout az-callout-${state.callout.tone}`;
        this.calloutEl.textContent = state.callout.text;
        // Reflow-free Web Animations API pop
        this.calloutEl.animate?.(
          [
            { opacity: 0, transform: 'translate(-50%, 6px) scale(0.92)' },
            { opacity: 1, transform: 'translate(-50%, 0) scale(1.03)', offset: 0.25 },
            { opacity: 1, transform: 'translate(-50%, 0) scale(1)' },
          ],
          { duration: 200, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
        );
      }
    } else if (this.lastCalloutId !== -1) {
      this.lastCalloutId = -1;
      this.calloutEl.classList.add('az-hidden');
    }

    const showCenterPrompt = isFp && state.canInteract && state.interactKind !== 'ladder';
    this.centerPromptEl.classList.toggle('az-hidden', !showCenterPrompt);
    if (showCenterPrompt) {
      const pKey = `${state.interactKind}:${state.interactLabel}`;
      if (pKey !== this.lastCenterPromptKey) {
        this.lastCenterPromptKey = pKey;
        const meta = interactMeta(state.interactKind, state.interactLabel);
        this.centerPromptEl.innerHTML = `<span class="az-kbd">E</span><span>${meta.label}</span>`;
      }
    }

    // Crouch / MGSV Dive pad (morphs to DIVE while sprinting!)
    const crouchMode = state.isSprinting ? 'dive' : state.isCrouching ? 'crouch_on' : 'crouch_off';
    if (crouchMode !== this.lastCrouchBtnKey) {
      this.lastCrouchBtnKey = crouchMode;
      this.crouchBtn.classList.toggle('az-pad-cyan', crouchMode === 'dive');
      this.crouchBtn.classList.toggle('az-pad-emerald', crouchMode === 'crouch_on');
      this.crouchIcon.innerHTML = iconSvg(crouchMode === 'dive' ? 'dive' : 'crouch', 20);
      this.crouchLbl.textContent = crouchMode === 'dive' ? 'DIVE' : 'CROUCH';
    }

    // Big Emerald [BITE] Button (hidden during post-capture free-roam or before Predator Instinct unlock)
    const showBite = !isCaptured && state.biteUnlocked !== false;
    this.biteBtn.classList.toggle('az-hidden', !showBite);
    if (showBite) {
      const stealthBite = state.canBite && state.biteIsStealth;
      const combatBite = state.canBite && !state.biteIsStealth;
      this.biteBtn.classList.toggle('az-pad-bite-stealth', stealthBite);
      this.biteBtn.classList.toggle('az-pad-bite-combat', combatBite);
      this.biteBtn.classList.toggle('az-pad-dim', !state.canBite);
      this.biteLbl.textContent = stealthBite ? 'STEALTH' : 'BITE';
    }
  }

  private drawRadar(data: RadarSnapshot): void {
    const ctx = this.radarCtx;
    if (!ctx) return;
    const W = this.radarCanvas.width;
    const H = this.radarCanvas.height;
    const cx = W * 0.5;
    const cy = H * 0.5;
    const R = cx - 4;
    const scale = R / Math.max(8, data.range);

    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.clip();

    // Subtle concentric range rings & crosshair axes
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - R, cy);
    ctx.lineTo(cx + R, cy);
    ctx.moveTo(cx, cy - R);
    ctx.lineTo(cx, cy + R);
    ctx.stroke();

    // Player-up transform: rotate world deltas so camera forward (-Z rotated by playerYaw) points UP (-Y)
    const cosY = Math.cos(data.playerYaw);
    const sinY = Math.sin(data.playerYaw);
    const toRadar = (dx: number, dz: number): [number, number] => {
      const right = dx * cosY + dz * sinY;
      const fwd = dx * sinY - dz * cosY;
      return [cx + right * scale, cy - fwd * scale];
    };

    // Building footprints
    ctx.fillStyle = 'rgba(100, 116, 139, 0.28)';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.42)';
    ctx.lineWidth = 1;
    for (const b of data.buildings) {
      const hw = b.w * 0.5;
      const hd = b.d * 0.5;
      const corners = [
        toRadar(b.x - hw - data.playerX, b.z - hd - data.playerZ),
        toRadar(b.x + hw - data.playerX, b.z - hd - data.playerZ),
        toRadar(b.x + hw - data.playerX, b.z + hd - data.playerZ),
        toRadar(b.x - hw - data.playerX, b.z + hd - data.playerZ),
      ];
      ctx.beginPath();
      ctx.moveTo(corners[0][0], corners[0][1]);
      for (let i = 1; i < 4; i++) ctx.lineTo(corners[i][0], corners[i][1]);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Blips & guard vision wedges
    for (const blip of data.blips) {
      const [rx, ry] = toRadar(blip.dx, blip.dz);
      if (Math.hypot(rx - cx, ry - cy) > R + 4) continue;

      if (
        (blip.kind === 'guard' || blip.kind === 'sniper' || blip.kind === 'nemesis') &&
        blip.yaw !== undefined
      ) {
        // Guard forward in world: (sin(yaw), cos(yaw))
        const gfx = Math.sin(blip.yaw);
        const gfz = Math.cos(blip.yaw);
        const rRight = gfx * cosY + gfz * sinY;
        const rFwd = gfx * sinY - gfz * cosY;
        const screenAngle = Math.atan2(-rFwd, rRight);
        const coneLen = (blip.kind === 'sniper' ? 13 : 9.5) * scale;
        const coneHalf = blip.kind === 'sniper' ? 0.34 : 0.48;
        ctx.fillStyle = blip.alerted
          ? 'rgba(239, 68, 68, 0.36)'
          : blip.suspicious
            ? 'rgba(245, 158, 11, 0.32)'
            : 'rgba(253, 224, 71, 0.16)';
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.arc(rx, ry, coneLen, screenAngle - coneHalf, screenAngle + coneHalf);
        ctx.closePath();
        ctx.fill();
      }

      let color = '#f87171';
      let rad = 3.1;
      if (blip.kind === 'civilian') {
        color = '#34d399';
        rad = 2.6;
      } else if (blip.kind === 'sniper') {
        color = '#fb923c';
        rad = 3.4;
      } else if (blip.kind === 'nemesis') {
        color = '#ef4444';
        rad = 4.2;
      } else if (blip.kind === 'normie') {
        color = '#4ade80';
        rad = 2.4;
      } else if (blip.kind === 'crawler') {
        color = '#38bdf8';
        rad = 2.4;
      } else if (blip.kind === 'skittish') {
        color = '#a78bfa';
        rad = 2.6;
      } else if (blip.kind === 'brute') {
        color = '#f97316';
        rad = 3.0;
      } else if (blip.kind === 'kamikaze') {
        color = '#ef4444';
        rad = 2.9;
      } else if (blip.kind === 'partner') {
        color = blip.alerted ? '#ef4444' : '#38bdf8';
        rad = 3.8;
      } else if (blip.kind === 'ping') {
        color = '#facc15';
        rad = 4.6;
      } else if (blip.kind === 'alarm') {
        color = '#fbbf24';
        rad = 2.8;
      } else if (blip.kind === 'cache') {
        color = '#6ee7b7';
        rad = 2.8;
      } else if (blip.kind === 'beacon') {
        color = '#38bdf8';
        rad = 4.0;
      }

      if (blip.kind === 'beacon' || blip.kind === 'ping') {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(rx, ry, blip.kind === 'ping' ? 5.8 : 5.2, 0, Math.PI * 2);
        ctx.stroke();
      } else if (blip.kind === 'partner') {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(rx, ry - 4.4);
        ctx.lineTo(rx - 3.6, ry + 3.2);
        ctx.lineTo(rx + 3.6, ry + 3.2);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(rx, ry, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Player FOV fan & center emerald arrow pointing UP
    ctx.fillStyle = 'rgba(52, 211, 153, 0.14)';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, R * 0.44, -Math.PI * 0.5 - 0.55, -Math.PI * 0.5 + 0.55);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#34d399';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 5.5);
    ctx.lineTo(cx - 3.8, cy + 4.2);
    ctx.lineTo(cx, cy + 2.0);
    ctx.lineTo(cx + 3.8, cy + 4.2);
    ctx.closePath();
    ctx.fill();

    // True rotating North marker on the radar rim (world North = (0, -1))
    const nx = cx - sinY * (R - 9);
    const ny = cy - cosY * (R - 9);
    ctx.fillStyle = 'rgba(7, 12, 22, 0.88)';
    ctx.beginPath();
    ctx.arc(nx, ny, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.font = '900 8.5px ui-sans-serif, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny + 0.5);

    ctx.restore();
  }

  public dispose(): void {
    if (this.flashTimer !== null) {
      window.clearTimeout(this.flashTimer);
      this.flashTimer = null;
    }
    this.endScanIfActive();
    this.root.remove();
  }

  private triggerScreenFlash(cls: 'az-dmg-flash' | 'az-heal-flash'): void {
    this.screenFlash.classList.remove('az-dmg-flash', 'az-heal-flash');
    this.screenFlash.classList.add(cls);
    this.screenFlash.animate?.([{ opacity: 1 }, { opacity: 0 }], {
      duration: 240,
      easing: 'ease-out',
      fill: 'forwards',
    });
    if (this.flashTimer !== null) {
      window.clearTimeout(this.flashTimer);
    }
    this.flashTimer = window.setTimeout(() => {
      this.screenFlash.classList.remove('az-dmg-flash', 'az-heal-flash');
      this.flashTimer = null;
    }, 260);
  }

  private endScanIfActive(): void {
    if (this.scanHolding) {
      this.scanHolding = false;
      this.scanBtn.classList.remove('az-pad-cyan');
      this.callbacks.onScanEnd();
    }
  }

  private q<T extends Element>(selector: string): T {
    const el = this.root.querySelector<T>(selector);
    if (!el) throw new Error(`RaidHUD missing element: ${selector}`);
    return el;
  }

  private buildMarkup(): string {
    return `
      <div class="az-screen-flash" data-el="screen-flash"></div>
      <div class="az-crouch-vignette" data-el="crouch-vignette"></div>
      <div class="az-radar-wrap az-hidden" data-el="radar-wrap" aria-hidden="true">
        <canvas class="az-radar-canvas" data-el="radar-canvas" width="144" height="144"></canvas>
      </div>
      <div class="az-fp-center az-hidden" data-el="fp-center" aria-hidden="true">
        <div class="az-crosshair" data-el="crosshair">
          <span class="az-ch-tick az-ch-t"></span>
          <span class="az-ch-tick az-ch-r"></span>
          <span class="az-ch-tick az-ch-b"></span>
          <span class="az-ch-tick az-ch-l"></span>
          <span class="az-ch-dot"></span>
        </div>
        <div class="az-hitmarker" data-el="hitmarker">
          <span class="az-hm-t"></span>
          <span class="az-hm-t"></span>
          <span class="az-hm-t"></span>
          <span class="az-hm-t"></span>
        </div>
        <div class="az-bite-brackets" data-el="bite-brackets"></div>
        <div class="az-awareness-arc-wrap" data-el="awareness-arc">
          <svg viewBox="0 0 140 140" width="140" height="140" aria-hidden="true">
            <path data-el="awareness-path" d="M 46 22 A 54 54 0 0 1 94 22" fill="none" stroke="#f59e0b" stroke-width="4" stroke-linecap="round"></path>
          </svg>
        </div>
        <div class="az-dmg-arc-wrap" data-el="dmg-arc">
          <svg viewBox="0 0 180 180" width="180" height="180" aria-hidden="true">
            <path d="M 52 24 A 76 76 0 0 1 128 24" fill="none" stroke="rgba(239,68,68,0.88)" stroke-width="6" stroke-linecap="round"></path>
          </svg>
        </div>
      </div>
      <div class="az-world-trackers az-hidden" data-el="hero-trackers" aria-hidden="true"></div>
      <div class="az-crane-banner az-hidden" data-el="crane-banner"></div>
      <div class="az-callout az-hidden" data-el="callout"></div>
      <div class="az-center-prompt az-hidden" data-el="center-prompt"></div>
      <div data-el="chrome">
        <div class="az-hud-top">
          <!-- TOP-LEFT: Stealth Eye + HP + Roof + Alarms + Interior -->
          <div class="az-hud-tl">
            <div class="az-vital-pill">
              <div class="az-eye-meter">
                <svg class="az-eye-ring" viewBox="0 0 34 34" aria-hidden="true">
                  <circle cx="17" cy="17" r="${RING_RADIUS}" fill="none" stroke="rgba(226,232,240,0.12)" stroke-width="2.6"></circle>
                  <circle data-el="suspicion-arc" cx="17" cy="17" r="${RING_RADIUS}" fill="none" stroke="transparent" stroke-width="2.8" stroke-linecap="round"></circle>
                </svg>
                <div class="az-eye-glyph" data-el="eye-glyph">${iconSvg('eye', 16)}</div>
              </div>
              <div class="az-hp-slim-wrap">
                <div class="az-hp-slim-bar">
                  <div class="az-hp-slim-fill" data-el="hp-fill" style="width:100%;"></div>
                </div>
              </div>
            </div>

            <div class="az-tl-badges">
              <div class="az-alarm-chip az-hidden" data-el="alarm-chip"></div>
              <div class="az-alert-dot az-hidden" data-el="alert-dot" title="Base Alert">!</div>
              <div class="az-building-chip az-hidden" data-el="roof-badge" style="border-color:rgba(56,189,248,0.5);color:var(--az-cyan);">
                ${iconSvg('roof', 12)}<span>ROOF</span>
              </div>
              <div class="az-building-chip az-hidden" data-el="building-chip">
                ${iconSvg('building', 12)}
                <span data-el="building-label"></span>
              </div>
            </div>
            <div class="az-hero-hud-strip az-hidden" data-el="hero-strip"></div>
            <div class="az-coop-hud-bar az-hidden" data-el="coop-bar">
              <span class="az-coop-partner-pill" data-el="coop-partner"></span>
              <button type="button" class="az-coop-hud-btn" data-btn="coop-voice" title="Cycle Voice Mode (OPEN / PTT / MUTE)">
                ${iconSvg('mic', 13)}<span>PTT</span>
              </button>
              <button type="button" class="az-coop-hud-btn az-coop-ptt" data-btn="coop-ptt" title="Hold to Talk">
                HOLD TALK
              </button>
              <button type="button" class="az-coop-hud-btn az-coop-ping" data-btn="coop-ping" title="3D Tactical Ping">
                ${iconSvg('ping', 13)}<span>PING</span>
              </button>
            </div>
          </div>

          <!-- TOP-CENTER: Humans/Civilians/Infected/Horde Pill + Tutorial Hint + Bark -->
          <div class="az-hud-tc">
            <div class="az-count-pill">
              <span class="az-count-group az-mono" style="color:var(--az-lamp);">
                ${iconSvg('skull', 14)}
                <span data-el="humans-count">0/0</span>
              </span>
              <span class="az-count-group az-mono az-hidden" data-el="civ-group" style="color:var(--az-emerald);">
                ${iconSvg('civilian', 14)}
                <span data-el="civ-count">0</span>
              </span>
              <span class="az-count-group az-mono az-hidden" data-el="infected-group" style="color:var(--az-cyan);" title="Infected">
                ${iconSvg('bite', 13)}
                <span data-el="infected-count">+0</span>
              </span>
              <span class="az-count-div"></span>
              <div class="az-count-group" data-el="horde-group" style="gap:8px;"></div>
            </div>
            <div class="az-downed-banner az-hidden" data-el="downed-banner"></div>
            <div class="az-tutorial-pill az-hidden" data-el="tutorial-pill"></div>
            <div class="az-bark-line az-hidden" data-el="bark-line"></div>
          </div>

          <!-- TOP-RIGHT: Map / Pause + Compact Menu -->
          <div class="az-hud-tr">
            <button type="button" class="az-btn az-btn-sm az-btn-brass" data-btn="top-mode" data-mode="blueprint">
              <span data-el="top-mode-content" style="display:inline-flex;align-items:center;gap:5px;">
                ${iconSvg('map', 16)}<span>MAP</span>
              </span>
              <span class="az-kbd">TAB</span>
            </button>
            <button type="button" class="az-btn az-btn-sm az-btn-go az-hidden" data-btn="world-map" aria-label="Extract to Lair" style="padding:0 12px;">
              <span>EXTRACT</span>${iconSvg('play', 13)}
            </button>
            <button type="button" class="az-btn az-btn-sm az-btn-ghost" data-btn="hud-menu" aria-label="Menu" style="padding:0;width:36px;">
              ${iconSvg('menu', 17)}
            </button>
            <div class="az-plate az-hud-menu-pop az-hidden" data-el="menu-pop">
              <button type="button" class="az-btn az-btn-sm az-btn-brass" data-menu-act="retry-bp">RETRY PLAN</button>
              <button type="button" class="az-btn az-btn-sm" data-menu-act="retry-scout">RETRY SCOUT</button>
              <button type="button" class="az-btn az-btn-sm az-btn-danger" data-menu-act="retreat">LAIR</button>
            </div>
          </div>
        </div>
      </div>

      <!-- BOTTOM-RIGHT: Responsive MGSV + Far Cry Two-Thumb Pad -->
      <div class="az-thumb-cluster" data-el="thumb-cluster">
        <!-- Row 1: Contextual Detonate C4, Interact, & Tactical Go-Codes -->
        <div class="az-pad-row">
          <button type="button" class="az-pad az-pad-c4 az-hidden" data-btn="detonate-c4" aria-label="Detonate C4">
            ${iconSvg('detonate', 18)}
            <span style="font-size:10px;font-weight:900;letter-spacing:0.08em;">DETONATE</span>
            <span class="az-mono" data-el="detonate-count" style="font-size:10px;"></span>
            <span class="az-kbd az-pad-kbd">G</span>
          </button>

          <button type="button" class="az-pad az-pad-interact az-hidden" data-btn="interact" aria-label="Interact">
            <span data-el="interact-icon" style="display:flex;">${iconSvg('door_open', 18)}</span>
            <span data-el="interact-label" style="font-size:10px;font-weight:900;letter-spacing:0.08em;">USE</span>
            <span class="az-kbd az-pad-kbd">E</span>
          </button>

          <button type="button" class="az-pad az-pad-sm az-pad-cyan az-hidden" data-btn="go-a" aria-label="Go Code A">
            <span data-el="go-a-icon" style="display:flex;align-items:center;justify-content:center;">A</span>
            <span class="az-pad-pip az-hidden" data-el="go-a-pip">0</span>
            <span class="az-kbd az-pad-kbd">1</span>
          </button>

          <button type="button" class="az-pad az-pad-sm az-pad-orange az-hidden" data-btn="go-b" aria-label="Go Code B">
            <span data-el="go-b-icon" style="display:flex;align-items:center;justify-content:center;">B</span>
            <span class="az-pad-pip az-hidden" data-el="go-b-pip">0</span>
            <span class="az-kbd az-pad-kbd">2</span>
          </button>
        </div>

        <!-- Row 2: Scan / Lure / Firearms / Sprint Toggle -->
        <div class="az-pad-row">
          <button type="button" class="az-pad az-pad-sm" data-btn="scan" aria-label="Scan">
            ${iconSvg('scan', 19)}
            <span class="az-pad-lbl">SCAN</span>
            <span class="az-kbd az-pad-kbd">R</span>
          </button>

          <button type="button" class="az-pad az-pad-sm" data-btn="lure" aria-label="Lure">
            ${iconSvg('lure', 19)}
            <span class="az-pad-lbl">LURE</span>
            <span class="az-kbd az-pad-kbd">Q</span>
          </button>

          <div data-el="weapon-group" class="az-hidden" style="display:flex;align-items:center;gap:8px;pointer-events:none;">
            <button type="button" class="az-pad az-pad-sm" data-btn="swap-weapon" aria-label="Swap Weapon">
              ${iconSvg('pistol', 18)}
            </button>
            <button type="button" class="az-pad az-pad-shoot" data-btn="shoot" aria-label="Shoot">
              ${iconSvg('shoot', 21)}
              <span class="az-pad-pip" data-el="ammo-pip">6</span>
              <span class="az-kbd az-pad-kbd">V</span>
            </button>
          </div>

          <button type="button" class="az-pad az-pad-sm" data-btn="jump" aria-label="Jump">
            ${iconSvg('sprint', 19)}
            <span class="az-pad-lbl">JUMP</span>
            <span class="az-kbd az-pad-kbd">SPC</span>
          </button>
        </div>

        <!-- Row 3: Crouch/Dive + Big Primary Bite Pad -->
        <div class="az-pad-row">
          <button type="button" class="az-pad" data-btn="crouch" aria-label="Crouch or Dive">
            <span data-el="crouch-icon" style="display:flex;">${iconSvg('crouch', 20)}</span>
            <span class="az-pad-lbl" data-el="crouch-lbl">CROUCH</span>
            <span class="az-kbd az-pad-kbd">C</span>
          </button>

          <button type="button" class="az-pad az-pad-lg" data-btn="bite" aria-label="Bite">
            ${iconSvg('bite', 26)}
            <span class="az-pad-lbl" data-el="bite-lbl">BITE</span>
            <span class="az-kbd az-pad-kbd">F</span>
          </button>
        </div>
      </div>

      <!-- GO-CODE THIN CINEMA LETTERBOX -->
      <div class="az-scope-overlay az-hidden" data-el="scope-overlay">
        <div class="az-scope-reticle" data-el="scope-reticle">
          <div class="az-scope-dot"></div>
        </div>
      </div>
      <div class="az-cinematic-overlay az-hidden" data-el="cinematic-overlay">
        <div class="az-letterbox">
          <span class="az-cinematic-tag" data-el="cinematic-tag">GO-A</span>
        </div>
        <div class="az-letterbox az-bottom"></div>
      </div>

      <!-- TACTICAL PAUSE (10% SLOW-MO — BOTTOM-CENTER ZERO OVERLAP) -->
      <div class="az-pause-frame az-hidden" data-el="pause-frame"></div>
      <div class="az-pause-pill az-hidden" data-el="pause-pill">
        <span class="az-pause-label">TAP MAP TO ROUTE:</span>
        <div class="az-pause-slots">
          <button type="button" class="az-pause-slot az-active" data-pause-slot="all">ALL</button>
          <button type="button" class="az-pause-slot" data-pause-slot="A">A</button>
          <button type="button" class="az-pause-slot" data-pause-slot="B">B</button>
        </div>
        <button type="button" class="az-btn az-btn-sm az-btn-go" data-btn="resume-pause" style="border-radius:999px;min-height:32px;padding:0 12px;">
          ${iconSvg('play', 14)}
        </button>
      </div>

      <!-- DEFEAT MODAL -->
      <div class="az-modal-backdrop az-hidden" data-el="defeat-backdrop">
        <div class="az-modal" style="max-width:340px;border-color:rgba(239,68,68,0.55);">
          <div class="az-modal-hdr" style="justify-content:center;">
            <h2 class="az-modal-title" style="color:var(--az-crimson);font-size:18px;letter-spacing:0.2em;">DOWNED</h2>
          </div>
          <div class="az-modal-body">
            <button type="button" class="az-btn az-btn-go" data-defeat-act="retry-bp">RETRY PLAN</button>
            <button type="button" class="az-btn" data-defeat-act="retry-scout">RETRY SCOUT</button>
            <button type="button" class="az-btn az-btn-danger" data-defeat-act="retreat">LAIR</button>
          </div>
        </div>
      </div>
    `;
  }

  private bindEvents(): void {
    this.topModeBtn.addEventListener('click', () => {
      if (this.topModeBtn.dataset.mode === 'blueprint') {
        this.callbacks.onOpenBlueprint();
      } else {
        this.callbacks.onTogglePause();
      }
    });

    this.q<HTMLButtonElement>('[data-btn="hud-menu"]').addEventListener('click', () => {
      this.menuOpen = !this.menuOpen;
      this.menuPop.classList.toggle('az-hidden', !this.menuOpen);
    });

    this.menuRetryBpBtn.addEventListener('click', () => {
      this.menuOpen = false;
      this.menuPop.classList.add('az-hidden');
      this.callbacks.onRetryBlueprint();
    });
    this.q<HTMLButtonElement>('[data-menu-act="retry-scout"]').addEventListener('click', () => {
      this.menuOpen = false;
      this.menuPop.classList.add('az-hidden');
      this.callbacks.onRetryScout();
    });
    this.q<HTMLButtonElement>('[data-menu-act="retreat"]').addEventListener('click', () => {
      this.menuOpen = false;
      this.menuPop.classList.add('az-hidden');
      this.callbacks.onRetreatToLair();
    });

    // Hold-to-Scan
    this.scanBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (!this.scanHolding) {
        this.scanHolding = true;
        this.scanBtn.classList.add('az-pad-cyan');
        this.callbacks.onScanStart();
      }
    });
    const releaseScan = (e: Event) => {
      e.preventDefault();
      this.endScanIfActive();
    };
    this.scanBtn.addEventListener('pointerup', releaseScan);
    this.scanBtn.addEventListener('pointercancel', releaseScan);
    this.scanBtn.addEventListener('pointerleave', releaseScan);

    const bindMultiTouch = (btn: HTMLButtonElement, fn: () => void) => {
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (btn.disabled) return;
        fn();
      });
    };
    const bindLookDragButton = (btn: HTMLButtonElement, fn: () => void) => {
      let activeId: number | null = null;
      let lastX = 0;
      let lastY = 0;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (btn.disabled) return;
        activeId = e.pointerId;
        lastX = e.clientX;
        lastY = e.clientY;
        try {
          btn.setPointerCapture?.(e.pointerId);
        } catch {
          // Ignore capture errors in synthetic test events
        }
        fn();
      });
      btn.addEventListener('pointermove', (e) => {
        if (activeId === null || e.pointerId !== activeId) return;
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;
        if (dx !== 0 || dy !== 0) {
          this.callbacks.onLookDelta?.(dx, dy);
        }
      });
      const endDrag = (e: PointerEvent) => {
        if (e.pointerId === activeId) {
          activeId = null;
        }
      };
      btn.addEventListener('pointerup', endDrag);
      btn.addEventListener('pointercancel', endDrag);
    };

    bindMultiTouch(this.lureBtn, () => this.callbacks.onLure());
    bindMultiTouch(this.interactBtn, () => this.callbacks.onInteract());
    bindMultiTouch(this.detonateBtn, () => this.callbacks.onDetonateC4());
    bindLookDragButton(this.biteBtn, () => this.callbacks.onBite());
    bindMultiTouch(this.crouchBtn, () => this.callbacks.onToggleCrouch());
    bindMultiTouch(this.jumpBtn, () => this.callbacks.onJump());
    const bindHoldCrane = (
      btn: HTMLButtonElement,
      onStart: () => void,
      onEnd: () => void
    ) => {
      let holding = false;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (btn.disabled) return;
        holding = true;
        try {
          btn.setPointerCapture?.(e.pointerId);
        } catch {
          // ignore synthetic event capture issues
        }
        onStart();
      });
      const release = (e: Event) => {
        if (!holding) return;
        holding = false;
        e.preventDefault();
        e.stopPropagation();
        onEnd();
      };
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
    };

    bindHoldCrane(
      this.goABtn,
      () => (this.callbacks.onGoAStart ? this.callbacks.onGoAStart() : this.callbacks.onGoA()),
      () => this.callbacks.onGoAEnd?.()
    );
    bindHoldCrane(
      this.goBBtn,
      () => (this.callbacks.onGoBStart ? this.callbacks.onGoBStart() : this.callbacks.onGoB()),
      () => this.callbacks.onGoBEnd?.()
    );
    for (const slotBtn of this.pauseSlotBtns) {
      slotBtn.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
      });
      slotBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const s = slotBtn.dataset.pauseSlot as 'all' | 'A' | 'B';
        if (s) this.callbacks.onSetPauseSlot?.(s);
      });
    }
    bindMultiTouch(this.swapBtn, () => this.callbacks.onSwapWeapon());
    bindLookDragButton(this.shootBtn, () => this.callbacks.onToggleAim());
    this.mapBtn.addEventListener('click', () => this.callbacks.onOpenWorldMap?.());
    this.coopVoiceBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onCycleVoiceMode?.();
    });
    this.coopPttBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.callbacks.onPttChange?.(true);
    });
    const endPtt = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      this.callbacks.onPttChange?.(false);
    };
    this.coopPttBtn.addEventListener('pointerup', endPtt);
    this.coopPttBtn.addEventListener('pointercancel', endPtt);
    this.coopPttBtn.addEventListener('pointerleave', endPtt);
    this.coopPingBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onCoopPing?.('spot');
    });
    this.cinematicOverlay.addEventListener('click', () => this.callbacks.onSkipCinematic());

    this.q<HTMLButtonElement>('[data-btn="resume-pause"]').addEventListener('click', () => {
      this.callbacks.onTogglePause();
    });
    this.defeatRetryBpBtn.addEventListener('click', () => this.callbacks.onRetryBlueprint());
    this.q<HTMLButtonElement>('[data-defeat-act="retry-scout"]').addEventListener('click', () => {
      this.callbacks.onRetryScout();
    });
    this.q<HTMLButtonElement>('[data-defeat-act="retreat"]').addEventListener('click', () => {
      this.callbacks.onRetreatToLair();
    });
  }
}
