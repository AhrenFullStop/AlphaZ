import { DEFAULT_HUD_LAYOUT, cloneHudLayout } from '../state/saveStore';
import type {
  CoopPingKind,
  HudButtonId,
  HudLayout,
  MissionHUDState,
  RadarSnapshot,
  ZombieClass,
} from '../types';
import { heroPortraitSvg } from './heroPortraits';
import { triggerHaptic } from './haptics';
import { CLASS_COLOR, iconSvg, type IconName } from './icons';

export interface RaidHUDCallbacks {
  onOpenBlueprint: () => void;
  onTogglePause: () => void;
  onContextAct: () => void;
  onToggleCrouch: () => void;
  onSetProne: (prone: boolean) => void;
  onToggleLens: () => void;
  onCompanionHoldStart: (slot: 'A' | 'B') => void;
  onCompanionRelease: (slot: 'A' | 'B', wasHold: boolean) => void;
  onOpenButtonCustomizer: () => void;
  onSwapWeapon: () => void;
  onSkipCinematic: () => void;
  onRetryBlueprint: () => void;
  onRetryScout: () => void;
  onRetreatToLair: () => void;
  onOpenWorldMap: () => void;
  onSetPauseSlot?: (slot: 'all' | 'A' | 'B') => void;
  onCycleVoiceMode?: () => void;
  onPttChange?: (active: boolean) => void;
  onCoopPing?: (kind: CoopPingKind) => void;
  onToggleReflex?: () => void;
  onTriggerOverdrive?: (slot: 'A' | 'B') => void;
  // Legacy optional fallbacks preserved for keyboard/co-op compatibility
  onGoA?: () => void;
  onGoB?: () => void;
}

const RING_RADIUS = 13;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const HOLD_ORDER_MS = 260;
const HOLD_PRONE_MS = 340;

function iconForAct(kind: MissionHUDState['actKind'], weapon: MissionHUDState['equippedWeapon']): IconName {
  switch (kind) {
    case 'stealth_bite':
    case 'bite':
      return 'bite';
    case 'shoot':
      return weapon === 'shotgun' || weapon === 'flare' ? 'shotgun' : 'pistol';
    case 'detonate':
      return 'detonate';
    case 'interact':
      return 'sabotage';
    case 'lure':
      return 'lure';
    case 'plan':
      return 'map';
    case 'extract':
      return 'play';
    default:
      return 'bite';
  }
}

/**
 * ALPHA Z 8.0 — Exact Two-Thumb Mobile Landscape HUD.
 * - Strictly 7 fixed-slot customizable controls (A, B, Act, Crouch, Lens, Pause, Minimap).
 * - Positions are centres (% of viewport W/H); sizes are diameters (% of viewport H).
 * - State changes alter look/label/opacity ONLY — NEVER a button's position or size.
 */
export class RaidHUD {
  private readonly container: HTMLElement;
  private readonly callbacks: RaidHUDCallbacks;
  private readonly root: HTMLDivElement;

  private layout: HudLayout = cloneHudLayout(DEFAULT_HUD_LAYOUT);
  private visible = false;

  // 7 customizable fixed-slot controls
  private readonly slotEls: Record<HudButtonId, HTMLElement>;
  private readonly compABtn: HTMLButtonElement;
  private readonly compBBtn: HTMLButtonElement;
  private readonly actBtn: HTMLButtonElement;
  private readonly crouchBtn: HTMLButtonElement;
  private readonly lensBtn: HTMLButtonElement;
  private readonly pauseBtn: HTMLButtonElement;
  private readonly minimapBtn: HTMLButtonElement;

  // Inner elements inside the 7 controls
  private readonly compAPortrait: HTMLDivElement;
  private readonly compBPortrait: HTMLDivElement;
  private readonly compAState: HTMLSpanElement;
  private readonly compBState: HTMLSpanElement;
  private readonly actIconEl: HTMLSpanElement;
  private readonly actLabelEl: HTMLSpanElement;
  private readonly actAmmoEl: HTMLSpanElement;
  private readonly crouchIconEl: HTMLSpanElement;
  private readonly crouchLabelEl: HTMLSpanElement;
  private readonly pauseIconEl: HTMLSpanElement;
  private readonly radarCanvas: HTMLCanvasElement;
  private readonly radarCtx: CanvasRenderingContext2D | null;

  // Top-left objective & vital cluster (positioned to the right of Minimap)
  private readonly objCluster: HTMLDivElement;
  private readonly eyeMeterEl: HTMLDivElement;
  private readonly suspicionArc: SVGCircleElement;
  private readonly eyeGlyph: HTMLDivElement;
  private readonly hpFill: HTMLDivElement;
  private readonly objectiveTextEl: HTMLDivElement;
  private readonly weaponChipBtn: HTMLButtonElement;
  private readonly barkLineEl: HTMLDivElement;
  private readonly coopBarEl: HTMLDivElement;
  private readonly coopPartnerEl: HTMLSpanElement;
  private readonly coopVoiceBtn: HTMLButtonElement;
  private readonly coopPttBtn: HTMLButtonElement;
  private readonly coopPingBtn: HTMLButtonElement;
  private readonly downedBannerEl: HTMLDivElement;

  // Overlays (non-blocking)
  private readonly fpCenterWrap: HTMLDivElement;
  private readonly crosshairEl: HTMLDivElement;
  private readonly hitmarkerEl: HTMLDivElement;
  private readonly dmgArcEl: HTMLDivElement;
  private readonly awarenessArcEl: HTMLDivElement;
  private readonly awarenessPathEl: SVGPathElement;
  private readonly lensOverlayEl: HTMLDivElement;
  private readonly lensLabelEl: HTMLSpanElement;
  private readonly scopeOverlayEl: HTMLDivElement;
  private readonly scopeReticleEl: HTMLDivElement;
  private readonly scopeTagEl: HTMLSpanElement;
  private readonly comboBannerEl: HTMLDivElement;
  private readonly aimOrderPillEl: HTMLDivElement;
  private readonly worldTrackersEl: HTMLDivElement;
  private readonly calloutEl: HTMLDivElement;
  private readonly screenFlashEl: HTMLDivElement;
  private readonly crouchVignetteEl: HTMLDivElement;
  private readonly pauseFrameEl: HTMLDivElement;
  private readonly pausePillEl: HTMLDivElement;
  private readonly pauseSlotBtns: HTMLButtonElement[];
  private readonly pauseDrawerEl: HTMLDivElement;
  private readonly defeatModalEl: HTMLDivElement;
  private readonly defeatRetryBpBtn: HTMLButtonElement;
  private readonly reflexBtn: HTMLButtonElement;
  private readonly reflexFillEl: HTMLDivElement;
  private readonly reflexVignetteEl: HTMLDivElement;
  private readonly reflexWpLayerEl: HTMLDivElement;
  private readonly bossCardEl: HTMLDivElement;
  private readonly comicBurstEl: HTMLDivElement;

  // Diff-caches to minimize DOM churn at 60fps
  private lastHeroA: ZombieClass | null = null;
  private lastHeroB: ZombieClass | null = null;
  private lastActKey = '';
  private lastCrouchKey = '';
  private lastSuspKey = '';
  private lastHpPct = -1;
  private lastObjText = '';
  private lastWeaponKey = '';
  private lastBarkKey = '';
  private lastCoopKey = '';
  private lastCalloutId = -1;
  private lastComboBannerId = -1;
  private lastBossCardId = -1;
  private lastComicBurstId = -1;
  private lastAimOrderLocked = false;
  private lastScopeHeadLocked = false;
  private lastLensBtnKey = '';
  private lastAlphaHp = -1;
  private lastRadarDrawMs = 0;
  private calloutHideTimer = 0;
  private pauseDrawerOpen = false;
  private lastState: MissionHUDState | null = null;

  constructor(container: HTMLElement, callbacks: RaidHUDCallbacks, initialLayout?: HudLayout) {
    this.container = container;
    this.callbacks = callbacks;
    this.layout = cloneHudLayout(initialLayout ?? DEFAULT_HUD_LAYOUT);

    this.root = document.createElement('div');
    this.root.className = 'az-raid-root az-hidden';
    this.root.innerHTML = this.buildMarkup();
    this.container.appendChild(this.root);

    this.compABtn = this.q('[data-hud-btn="comp_a"]');
    this.compBBtn = this.q('[data-hud-btn="comp_b"]');
    this.actBtn = this.q('[data-hud-btn="act"]');
    this.crouchBtn = this.q('[data-hud-btn="crouch"]');
    this.lensBtn = this.q('[data-hud-btn="lens"]');
    this.pauseBtn = this.q('[data-hud-btn="pause"]');
    this.minimapBtn = this.q('[data-hud-btn="minimap"]');

    this.slotEls = {
      comp_a: this.compABtn,
      comp_b: this.compBBtn,
      act: this.actBtn,
      crouch: this.crouchBtn,
      lens: this.lensBtn,
      pause: this.pauseBtn,
      minimap: this.minimapBtn,
    };

    this.compAPortrait = this.q('[data-el="comp-a-portrait"]');
    this.compBPortrait = this.q('[data-el="comp-b-portrait"]');
    this.compAState = this.q('[data-el="comp-a-state"]');
    this.compBState = this.q('[data-el="comp-b-state"]');
    this.actIconEl = this.q('[data-el="act-icon"]');
    this.actLabelEl = this.q('[data-el="act-label"]');
    this.actAmmoEl = this.q('[data-el="act-ammo"]');
    this.crouchIconEl = this.q('[data-el="crouch-icon"]');
    this.crouchLabelEl = this.q('[data-el="crouch-label"]');
    this.pauseIconEl = this.q('[data-el="pause-icon"]');
    this.radarCanvas = this.q('[data-el="radar-canvas"]');
    this.radarCtx = this.radarCanvas.getContext('2d');

    this.objCluster = this.q('[data-el="obj-cluster"]');
    this.eyeMeterEl = this.q('[data-el="eye-meter"]');
    this.suspicionArc = this.q('[data-el="suspicion-arc"]');
    this.eyeGlyph = this.q('[data-el="eye-glyph"]');
    this.hpFill = this.q('[data-el="hp-fill"]');
    this.objectiveTextEl = this.q('[data-el="objective-text"]');
    this.weaponChipBtn = this.q('[data-btn="weapon-chip"]');
    this.barkLineEl = this.q('[data-el="bark-line"]');
    this.coopBarEl = this.q('[data-el="coop-bar"]');
    this.coopPartnerEl = this.q('[data-el="coop-partner"]');
    this.coopVoiceBtn = this.q('[data-btn="coop-voice"]');
    this.coopPttBtn = this.q('[data-btn="coop-ptt"]');
    this.coopPingBtn = this.q('[data-btn="coop-ping"]');
    this.downedBannerEl = this.q('[data-el="downed-banner"]');

    this.fpCenterWrap = this.q('[data-el="fp-center"]');
    this.crosshairEl = this.q('[data-el="crosshair"]');
    this.hitmarkerEl = this.q('[data-el="hitmarker"]');
    this.dmgArcEl = this.q('[data-el="dmg-arc"]');
    this.awarenessArcEl = this.q('[data-el="awareness-arc"]');
    this.awarenessPathEl = this.q('[data-el="awareness-path"]');
    this.lensOverlayEl = this.q('[data-el="lens-overlay"]');
    this.lensLabelEl = this.q('[data-el="lens-label"]');
    this.scopeOverlayEl = this.q('[data-el="scope-overlay"]');
    this.scopeReticleEl = this.q('[data-el="scope-reticle"]');
    this.scopeTagEl = this.q('[data-el="scope-tag"]');
    this.comboBannerEl = this.q('[data-el="combo-banner"]');
    this.aimOrderPillEl = this.q('[data-el="aim-order-pill"]');
    this.worldTrackersEl = this.q('[data-el="hero-trackers"]');
    this.calloutEl = this.q('[data-el="callout"]');
    this.screenFlashEl = this.q('[data-el="screen-flash"]');
    this.crouchVignetteEl = this.q('[data-el="crouch-vignette"]');
    this.pauseFrameEl = this.q('[data-el="pause-frame"]');
    this.pausePillEl = this.q('[data-el="pause-pill"]');
    this.pauseSlotBtns = Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-pause-slot]'));
    this.pauseDrawerEl = this.q('[data-el="pause-drawer"]');
    this.defeatModalEl = this.q('[data-el="defeat-modal"]');
    this.defeatRetryBpBtn = this.q('[data-btn="defeat-retry-bp"]');
    this.reflexBtn = this.q('[data-btn="reflex"]');
    this.reflexFillEl = this.q('[data-el="reflex-fill"]');
    this.reflexVignetteEl = this.q('[data-el="reflex-vignette"]');
    this.reflexWpLayerEl = this.q('[data-el="reflex-wp-layer"]');
    this.bossCardEl = this.q('[data-el="boss-card"]');
    this.comicBurstEl = this.q('[data-el="comic-burst"]');

    this.suspicionArc.style.strokeDasharray = `${RING_CIRCUMFERENCE.toFixed(2)}`;
    this.suspicionArc.style.strokeDashoffset = `${RING_CIRCUMFERENCE.toFixed(2)}`;

    this.applyHudLayout(this.layout);
    this.bindEvents();
  }

  private q<T extends Element>(sel: string): T {
    return this.root.querySelector(sel) as T;
  }

  /**
   * Applies saved percentages directly to every fixed-slot HUD control.
   * Called on init and when "Options > Move the buttons" saves.
   * State changes NEVER modify left/top/width/height.
   */
  public applyHudLayout(layout: HudLayout): void {
    this.layout = cloneHudLayout(layout);
    (Object.keys(this.slotEls) as HudButtonId[]).forEach((id) => {
      const el = this.slotEls[id];
      const slot = this.layout[id];
      el.style.left = `${slot.xPct}%`;
      el.style.top = `${slot.yPct}%`;
      el.style.width = `calc(${slot.sizePct} * 1vh)`;
      el.style.height = `calc(${slot.sizePct} * 1vh)`;
    });

    // Place Objective + Vitals cleanly to the right of Minimap top-left
    const mm = this.layout.minimap;
    this.objCluster.style.left = `calc(${mm.xPct}% + ${mm.sizePct * 0.5}vh + 10px)`;
    this.objCluster.style.top = `max(8px, calc(${mm.yPct}% - ${mm.sizePct * 0.42}vh))`;
  }

  public show(): void {
    this.visible = true;
    this.pauseDrawerOpen = false;
    this.lastBossCardId = -1;
    this.lastComicBurstId = -1;
    this.lastComboBannerId = -1;
    this.lastCalloutId = -1;
    this.bossCardEl.classList.add('az-hidden');
    this.comicBurstEl.classList.add('az-hidden');
    this.comboBannerEl.classList.add('az-hidden');
    this.pauseDrawerEl.classList.add('az-hidden');
    this.root.classList.remove('az-hidden');
  }

  public hide(): void {
    this.visible = false;
    this.pauseDrawerOpen = false;
    this.lastBossCardId = -1;
    this.lastComicBurstId = -1;
    this.lastComboBannerId = -1;
    this.bossCardEl.classList.add('az-hidden');
    this.comicBurstEl.classList.add('az-hidden');
    this.comboBannerEl.classList.add('az-hidden');
    this.root.classList.add('az-hidden');
    if (this.calloutHideTimer) {
      window.clearTimeout(this.calloutHideTimer);
      this.calloutHideTimer = 0;
    }
  }

  public update(state: MissionHUDState): void {
    if (!this.visible) return;
    this.lastState = state;

    const isPause = state.phase === 'tactical_pause';
    const isDefeat = state.phase === 'defeat';
    const isCaptured = state.phase === 'captured';
    const isFp = Boolean(state.isFirstPerson) && !isPause && !isDefeat;

    // Damage / Heal tactile edge flash
    if (this.lastAlphaHp >= 0 && state.alphaHp !== this.lastAlphaHp) {
      const delta = state.alphaHp - this.lastAlphaHp;
      if (delta < -1.5) this.triggerScreenFlash('az-dmg-flash');
      else if (delta > 3) this.triggerScreenFlash('az-heal-flash');
    }
    this.lastAlphaHp = state.alphaHp;

    // 1. Stealth Eye + HP + Objective text (right of minimap, top-left)
    const susp = Math.max(0, Math.min(1, state.suspicion));
    const eyeColor =
      susp >= 0.72 ? '#ef4444' : susp >= 0.25 ? '#f59e0b' : state.inShadow ? '#4ade80' : '#cbd5e1';
    const suspKey = `${Math.round(susp * 100)}:${eyeColor}`;
    if (suspKey !== this.lastSuspKey) {
      this.lastSuspKey = suspKey;
      this.suspicionArc.style.strokeDashoffset = `${(RING_CIRCUMFERENCE * (1 - susp)).toFixed(2)}`;
      this.suspicionArc.style.stroke = susp > 0.04 ? eyeColor : 'transparent';
      this.eyeGlyph.style.color = eyeColor;
    }
    const illum = state.illumination ?? (state.inShadow ? 0.2 : 0.5);
    this.eyeMeterEl.classList.toggle('az-lit-shadow', illum < 0.34);
    this.eyeMeterEl.classList.toggle('az-lit-dim', illum >= 0.34 && illum < 0.68);
    this.eyeMeterEl.classList.toggle('az-lit-exposed', illum >= 0.68);

    const hpPct =
      state.alphaMaxHp > 0
        ? Math.max(0, Math.min(100, Math.round((state.alphaHp / state.alphaMaxHp) * 100)))
        : 0;
    if (hpPct !== this.lastHpPct) {
      this.lastHpPct = hpPct;
      this.hpFill.style.width = `${hpPct}%`;
      this.hpFill.classList.toggle('az-hp-low', hpPct <= 35);
    }

    const objText =
      state.activeObjectiveLabel ||
      state.objectiveText ||
      (isCaptured ? 'OUTPOST CAPTURED • EXTRACT' : `${state.humansRemaining}/${state.humansTotal} HOSTILES`);
    if (objText !== this.lastObjText) {
      this.lastObjText = objText;
      this.objectiveTextEl.textContent = objText;
    }

    // Compact weapon swap chip next to objective only if firearms unlocked
    const hasFirearms = state.unlockedWeapons.length > 1;
    this.weaponChipBtn.classList.toggle('az-hidden', !hasFirearms);
    if (hasFirearms) {
      const wKey = `${state.equippedWeapon}:${state.ammo}`;
      if (wKey !== this.lastWeaponKey) {
        this.lastWeaponKey = wKey;
        const wIco: IconName =
          state.equippedWeapon === 'shotgun' || state.equippedWeapon === 'flare'
            ? 'shotgun'
            : state.equippedWeapon === 'pistol' ||
                state.equippedWeapon === 'syringe' ||
                state.equippedWeapon === 'crossbow'
              ? 'pistol'
              : 'bite';
        const ammoStr = state.equippedWeapon === 'none' ? 'CLAWS' : `${state.ammo}/${state.maxAmmo}`;
        this.weaponChipBtn.innerHTML = `${iconSvg(wIco, 13)}<span class="az-mono">${ammoStr}</span>`;
        this.weaponChipBtn.classList.toggle('az-ammo-low', state.equippedWeapon !== 'none' && state.ammo <= 1);
      }
    }

    // Active dialogue bark
    if (state.activeBark) {
      const bKey = `${state.activeBark.tone}:${state.activeBark.text}`;
      if (bKey !== this.lastBarkKey) {
        this.lastBarkKey = bKey;
        this.barkLineEl.className = `az-bark-line az-tone-${state.activeBark.tone}`;
        this.barkLineEl.textContent = state.activeBark.text;
      }
      this.barkLineEl.classList.remove('az-hidden');
    } else {
      this.lastBarkKey = '';
      this.barkLineEl.classList.add('az-hidden');
    }

    // 2. Co-Op Partner + Voice Comms bar
    const coop = state.coop;
    if (coop && coop.active) {
      this.coopBarEl.classList.remove('az-hidden');
      const pttOn = Boolean(coop.pttActive);
      const cKey = `${coop.partnerConnected}:${coop.partnerCallsign}:${coop.partnerHp}:${coop.partnerDowned}:${coop.voiceMode}:${coop.localSpeaking}:${coop.partnerSpeaking}:${pttOn}`;
      if (cKey !== this.lastCoopKey) {
        this.lastCoopKey = cKey;
        const pStatus = !coop.partnerConnected
          ? 'WAIT'
          : coop.partnerDowned
            ? `DOWN ${coop.partnerDownedTimer}s`
            : `${coop.partnerHp}HP`;
        this.coopPartnerEl.innerHTML = `<span class="az-coop-dot ${coop.partnerSpeaking ? 'az-talk' : ''} ${coop.partnerDowned ? 'az-down' : ''}"></span><span class="az-mono">${coop.partnerCallsign} ${pStatus}</span>`;
        const vLbl = coop.voiceMode === 'open' ? 'OPEN' : coop.voiceMode === 'ptt' ? 'PTT' : 'MUTE';
        this.coopVoiceBtn.innerHTML = `${iconSvg(coop.voiceMode === 'muted' ? 'mic_off' : 'mic', 12)}<span>${vLbl}</span>`;
        this.coopVoiceBtn.classList.toggle('az-talk', coop.localSpeaking);
        this.coopPttBtn.classList.toggle('az-hidden', coop.voiceMode !== 'ptt');
        this.coopPttBtn.classList.toggle('az-on', pttOn);
      }
      this.downedBannerEl.classList.toggle('az-hidden', !coop.localDowned);
      if (coop.localDowned) {
        this.downedBannerEl.textContent = `DOWNED (${coop.partnerDownedTimer}s) • WAIT FOR ${coop.partnerCallsign}`;
      }
    } else {
      this.coopBarEl.classList.add('az-hidden');
      this.downedBannerEl.classList.add('az-hidden');
    }

    // 3. Companion A & B buttons (portraits inside, cyan/orange ring, A/B top-left badge; NEVER moved or resized!)
    const deployed = state.deployedHeroes ?? [];
    const heroA = deployed.find((h) => h.slot === 'A') ?? deployed[0] ?? null;
    const heroB = deployed.find((h) => h.slot === 'B') ?? deployed[1] ?? null;

    const clsA = heroA?.id ?? state.goAHeroClass ?? null;
    if (clsA !== this.lastHeroA) {
      this.lastHeroA = clsA;
      this.compAPortrait.innerHTML = clsA
        ? heroPortraitSvg(clsA, 54)
        : `<span class="az-m-empty">—</span>`;
    }
    this.compABtn.classList.toggle('az-m-empty-slot', !clsA);
    this.compABtn.classList.toggle('az-m-aiming', state.aimOrderSlot === 'A');
    this.compABtn.classList.toggle('az-m-ko', Boolean(heroA && !heroA.alive));
    this.compABtn.classList.toggle('az-od-ready', Boolean(state.overdriveReadyA && heroA?.alive));
    this.compAState.textContent = !clsA
      ? ''
      : heroA && !heroA.alive
        ? 'KO'
        : state.overdriveReadyA
          ? 'OD!'
          : state.goAFired
            ? 'LIVE'
            : 'WAIT';

    const clsB = heroB?.id ?? state.goBHeroClass ?? null;
    if (clsB !== this.lastHeroB) {
      this.lastHeroB = clsB;
      this.compBPortrait.innerHTML = clsB
        ? heroPortraitSvg(clsB, 54)
        : `<span class="az-m-empty">—</span>`;
    }
    this.compBBtn.classList.toggle('az-m-empty-slot', !clsB);
    this.compBBtn.classList.toggle('az-m-aiming', state.aimOrderSlot === 'B');
    this.compBBtn.classList.toggle('az-m-ko', Boolean(heroB && !heroB.alive));
    this.compBBtn.classList.toggle('az-od-ready', Boolean(state.overdriveReadyB && heroB?.alive));
    this.compBState.textContent = !clsB
      ? ''
      : heroB && !heroB.alive
        ? 'KO'
        : state.overdriveReadyB
          ? 'OD!'
          : state.goBFired
            ? 'LIVE'
            : 'WAIT';

    // 4. Unified Act context button (look changes with context, NEVER place or size!)
    const actKind = state.actKind ?? 'bite';
    const actLabel = state.actLabel ?? 'STRIKE';
    const actKey = `${actKind}:${actLabel}:${state.equippedWeapon}:${state.ammo}`;
    if (actKey !== this.lastActKey) {
      this.lastActKey = actKey;
      this.actIconEl.innerHTML = iconSvg(iconForAct(actKind, state.equippedWeapon), 22);
      this.actLabelEl.textContent = actLabel;
      this.actBtn.dataset.actKind = actKind;
      const showAmmo = actKind === 'shoot' && state.equippedWeapon !== 'none';
      this.actAmmoEl.classList.toggle('az-hidden', !showAmmo);
      if (showAmmo) {
        this.actAmmoEl.textContent = `${state.ammo}`;
        this.actAmmoEl.classList.toggle('az-ammo-low', state.ammo <= 1);
      }
    }

    // 5. Crouch / Prone button (tap crouch, hold prone; NEVER changes place or size!)
    const stance = state.isProne ? 'prone' : state.isCrouching ? 'crouch' : 'stand';
    if (stance !== this.lastCrouchKey) {
      if (this.lastCrouchKey !== '') triggerHaptic('stance');
      this.lastCrouchKey = stance;
      this.crouchBtn.dataset.stance = stance;
      this.crouchIconEl.innerHTML = iconSvg(stance === 'stand' ? 'crouch' : 'stand', 20);
      this.crouchLabelEl.textContent = stance === 'prone' ? 'PRONE' : 'CROUCH';
    }
    this.crouchVignetteEl.classList.toggle('az-active', (state.isCrouching || Boolean(state.isProne)) && isFp);

    // 6. Context-smart Lens / ADS button (LOOK changes, place/size NEVER change!)
    const armedNow = state.equippedWeapon !== 'none';
    const aimingNow = Boolean(state.isAiming) && armedNow && !isCaptured;
    const lensOn = Boolean(state.isLensActive) && !aimingNow;
    const lensKey = `${armedNow}:${aimingNow}:${lensOn}`;
    if (lensKey !== this.lastLensBtnKey) {
      this.lastLensBtnKey = lensKey;
      this.lensLabelEl.textContent = lensOn ? 'LENS' : armedNow ? 'ADS' : 'LENS';
      this.lensBtn.classList.toggle('az-m-active', aimingNow || lensOn);
      this.lensBtn.classList.toggle('az-m-ads', armedNow && !lensOn);
    }
    this.lensOverlayEl.classList.toggle('az-hidden', !lensOn || !isFp);

    // 6a. Restored ADS Scope Reticle + Head-Lock Auto-Fire Indicator
    this.scopeOverlayEl.classList.toggle('az-hidden', !aimingNow || !isFp);
    if (aimingNow && isFp) {
      const lockProg = Math.max(0, Math.min(1, state.aimLockProgress ?? 0));
      const headLocked = Boolean(state.aimHeadLocked);
      const locked = Boolean(state.aimLocked);
      if (headLocked && !this.lastScopeHeadLocked) triggerHaptic('lock');
      this.lastScopeHeadLocked = headLocked;
      this.scopeReticleEl.style.setProperty('--az-lock', lockProg.toFixed(3));
      this.scopeReticleEl.classList.toggle('az-locked', locked);
      this.scopeReticleEl.classList.toggle('az-head-locked', headLocked);
      this.scopeTagEl.textContent = headLocked ? 'HEAD LOCK • AUTO-FIRE' : locked ? 'LOCKED • AUTO-FIRE' : 'ADS • AIM HEAD';
      this.scopeTagEl.classList.toggle('az-head-locked', headLocked);
    } else {
      this.lastScopeHeadLocked = false;
    }

    // 6b. Non-blocking Tag-Team Combo Banner
    if (this.comboBannerEl) {
      const cb = state.activeComboBanner;
      if (cb) {
        this.comboBannerEl.classList.remove('az-hidden');
        this.comboBannerEl.style.setProperty('--cc', cb.color);
        if (cb.id !== this.lastComboBannerId) {
          this.lastComboBannerId = cb.id;
          this.comboBannerEl.innerHTML = `<strong>${cb.title}</strong><span>${cb.subtitle}</span>`;
        }
      } else {
        this.comboBannerEl.classList.add('az-hidden');
      }
    }

    // 6c. Fallout V.A.T.S.-style Alpha Reflex gauge + slow-mo weakpoint labels
    const reflexPct = Math.max(0, Math.min(100, Math.round(state.reflexGauge ?? 100)));
    const reflexOn = Boolean(state.reflexActive) && isFp;
    this.reflexBtn.classList.toggle('az-on', reflexOn);
    this.reflexBtn.classList.toggle('az-hidden', !isFp || isCaptured || isPause);
    this.reflexFillEl.style.width = `${reflexPct}%`;
    this.reflexVignetteEl.classList.toggle('az-active', reflexOn);
    const wps = reflexOn ? (state.reflexWeakpoints ?? []) : [];
    if (wps.length > 0) {
      this.reflexWpLayerEl.classList.remove('az-hidden');
      this.reflexWpLayerEl.innerHTML = wps
        .map(
          (w) =>
            `<span class="az-reflex-wp" style="left:${(w.screenX * 100).toFixed(1)}%;top:${(w.screenY * 100).toFixed(1)}%;">${w.label}</span>`
        )
        .join('');
    } else {
      this.reflexWpLayerEl.classList.add('az-hidden');
      if (this.reflexWpLayerEl.childElementCount > 0) this.reflexWpLayerEl.innerHTML = '';
    }

    // 6d. Borderlands Boss / Rare Field Target Title Card
    const bc = state.bossTitleCard;
    if (bc) {
      this.bossCardEl.classList.remove('az-hidden');
      this.bossCardEl.style.setProperty('--bc', bc.color);
      if (bc.id !== this.lastBossCardId) {
        this.lastBossCardId = bc.id;
        this.bossCardEl.innerHTML = `<strong>${bc.name}</strong><span>${bc.title}</span>`;
      }
    } else {
      this.bossCardEl.classList.add('az-hidden');
    }

    // 6e. Comic Impact Word Burst (HEADSHOT!, SMASH!, BERSERK!, DFA!)
    const burst = state.comicBurst;
    if (burst) {
      this.comicBurstEl.classList.remove('az-hidden');
      this.comicBurstEl.style.setProperty('--cc', burst.color);
      this.comicBurstEl.style.left = `${(Math.max(0.14, Math.min(0.86, burst.screenX)) * 100).toFixed(1)}%`;
      this.comicBurstEl.style.top = `${(Math.max(0.16, Math.min(0.76, burst.screenY)) * 100).toFixed(1)}%`;
      if (burst.id !== this.lastComicBurstId) {
        this.lastComicBurstId = burst.id;
        this.comicBurstEl.textContent = burst.text;
      }
    } else {
      this.comicBurstEl.classList.add('az-hidden');
    }

    // 7. Pause button look
    this.pauseBtn.classList.toggle('az-m-active', isPause || this.pauseDrawerOpen);
    this.pauseIconEl.innerHTML = iconSvg(isPause ? 'play' : 'pause', 16);

    // 8. Minimap radar draw
    this.minimapBtn.classList.toggle('az-m-map-ready', Boolean(state.blueprintUnlocked));
    if (state.radarData) {
      const now = performance.now();
      if (now - this.lastRadarDrawMs >= 55) {
        this.lastRadarDrawMs = now;
        this.drawRadar(state.radarData);
      }
    } else {
      this.drawStandbyRadar(state);
    }

    // 9. Center crosshair, hitmarker, directional damage & awareness arcs, live Hold-to-Order prompt
    this.fpCenterWrap.classList.toggle('az-hidden', !isFp);
    if (isFp) {
      this.crosshairEl.classList.toggle('az-has-bite', state.canBite && state.biteIsStealth);
      this.crosshairEl.classList.toggle('az-armed', state.equippedWeapon !== 'none');
      this.crosshairEl.classList.toggle('az-ads-hide', Boolean(state.isAiming) && state.equippedWeapon !== 'none');
      this.hitmarkerEl.classList.toggle('az-active', Boolean(state.hitMarkerActive));
      this.hitmarkerEl.classList.toggle('az-hs', Boolean(state.hitMarkerHeadshot));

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
        const awColor = awLvl >= 0.72 ? '#ef4444' : awLvl >= 0.32 ? '#f59e0b' : '#e2e8f0';
        this.awarenessPathEl.setAttribute('stroke', awColor);
        this.awarenessArcEl.classList.add('az-active');
      } else {
        this.awarenessArcEl.classList.remove('az-active');
      }
    } else {
      this.dmgArcEl.classList.remove('az-active');
      this.awarenessArcEl.classList.remove('az-active');
    }

    if (state.aimOrderSlot) {
      const lockedNow = Boolean(state.aimOrderLabel && state.aimOrderLabel !== 'WAYPOINT');
      if (lockedNow && !this.lastAimOrderLocked) triggerHaptic('lock');
      this.lastAimOrderLocked = lockedNow;
      this.aimOrderPillEl.textContent = `ORDER [${state.aimOrderSlot}] → ${state.aimOrderLabel || 'TARGET'} • RELEASE TO SEND`;
      this.aimOrderPillEl.dataset.slot = state.aimOrderSlot;
      this.aimOrderPillEl.classList.remove('az-hidden');
    } else {
      this.lastAimOrderLocked = false;
      this.aimOrderPillEl.classList.add('az-hidden');
    }

    // 10. Floating World-Space Hero Trackers (clamped safely inside viewport)
    const trackers = state.heroTrackers ?? [];
    if (trackers.length > 0 && (state.phase === 'raid' || isPause)) {
      this.worldTrackersEl.classList.remove('az-hidden');
      this.worldTrackersEl.innerHTML = trackers
        .map((t) => {
          const pct = Math.round(t.hpRatio * 100);
          const lx = Math.max(0.09, Math.min(0.91, t.screenX));
          const ly = Math.max(0.18, Math.min(0.84, t.screenY));
          return `<div class="az-world-tracker ${t.offscreen ? 'az-offscreen' : ''} ${t.staged ? 'az-staged' : ''}" style="left:${(lx * 100).toFixed(2)}%;top:${(ly * 100).toFixed(2)}%;--trk-c:${t.color};">
            <span class="az-trk-slot">${t.slot}</span>
            <span class="az-trk-name">${t.callsign}</span>
            <span class="az-trk-dist az-mono">${t.distanceM}m</span>
            <span class="az-trk-hp"><i style="width:${pct}%;"></i></span>
          </div>`;
        })
        .join('');
    } else {
      this.worldTrackersEl.classList.add('az-hidden');
      if (this.worldTrackersEl.childElementCount > 0) this.worldTrackersEl.innerHTML = '';
    }

    // 11. Callout banner
    if (state.callout && state.callout.id !== this.lastCalloutId) {
      this.lastCalloutId = state.callout.id;
      this.calloutEl.className = `az-callout az-tone-${state.callout.tone}`;
      this.calloutEl.textContent = state.callout.text;
      this.calloutEl.classList.remove('az-hidden');
      if (this.calloutHideTimer) window.clearTimeout(this.calloutHideTimer);
      this.calloutHideTimer = window.setTimeout(() => {
        this.calloutEl.classList.add('az-hidden');
      }, 2400);
    }

    // 12. Tactical Pause controls
    this.pauseFrameEl.classList.toggle('az-hidden', !isPause);
    this.pausePillEl.classList.toggle('az-hidden', !isPause);
    if (isPause) {
      const activeSlot = state.pauseRouteSlot ?? 'all';
      for (const btn of this.pauseSlotBtns) {
        btn.classList.toggle('az-active', btn.dataset.pauseSlot === activeSlot);
      }
    }

    // 13. Defeat modal
    this.defeatModalEl.classList.toggle('az-hidden', !isDefeat);
    if (isDefeat) {
      this.defeatRetryBpBtn.classList.toggle('az-hidden', !state.blueprintUnlocked);
    }
  }

  private triggerScreenFlash(cls: string): void {
    this.screenFlashEl.classList.remove('az-dmg-flash', 'az-heal-flash');
    void this.screenFlashEl.offsetWidth;
    this.screenFlashEl.classList.add(cls);
  }

  private drawStandbyRadar(state: MissionHUDState): void {
    const ctx = this.radarCtx;
    if (!ctx) return;
    const w = this.radarCanvas.width;
    const h = this.radarCanvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const r = cx - 4;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(7, 13, 21, 0.86)';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.55, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#4ade80';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 6);
    ctx.lineTo(cx + 4.5, cy + 5);
    ctx.lineTo(cx - 4.5, cy + 5);
    ctx.closePath();
    ctx.fill();
    if (state.blueprintUnlocked) {
      ctx.fillStyle = 'rgba(253, 230, 138, 0.85)';
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('TAP MAP', cx, h - 10);
    }
  }

  private drawRadar(data: RadarSnapshot): void {
    const ctx = this.radarCtx;
    if (!ctx) return;
    const w = this.radarCanvas.width;
    const h = this.radarCanvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const r = cx - 4;
    const scale = r / Math.max(8, data.range);

    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = 'rgba(6, 12, 20, 0.88)';
    ctx.fillRect(0, 0, w, h);

    // Subtle concentric range rings
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 1;
    for (const frac of [0.35, 0.7]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r * frac, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Rotate relative to player facing yaw (player always looks UP)
    const cosY = Math.cos(data.playerYaw);
    const sinY = Math.sin(data.playerYaw);
    const toRadarDelta = (dx: number, dz: number): [number, number] => {
      const rx = dx * cosY + dz * sinY;
      const rz = -dx * sinY + dz * cosY;
      return [cx + rx * scale, cy + rz * scale];
    };

    // Building footprints on radar
    if (data.buildings?.length) {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.34)';
      ctx.lineWidth = 1;
      for (const bld of data.buildings) {
        const [bx, by] = toRadarDelta(bld.x - data.playerX, bld.z - data.playerZ);
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(-data.playerYaw);
        const bw = bld.w * scale;
        const bd = bld.d * scale;
        ctx.fillRect(-bw * 0.5, -bd * 0.5, bw, bd);
        ctx.strokeRect(-bw * 0.5, -bd * 0.5, bw, bd);
        ctx.restore();
      }
    }

    // Blips (guards, civilians, alarms, companions, partner, pings, beacons)
    for (const b of data.blips) {
      const [bx, by] = toRadarDelta(b.dx, b.dz);
      if (Math.hypot(bx - cx, by - cy) > r - 2) continue;

      if (b.kind === 'guard' || b.kind === 'sniper' || b.kind === 'nemesis') {
        if (b.yaw != null) {
          const relYaw = b.yaw - data.playerYaw;
          const vx = Math.sin(relYaw);
          const vy = Math.cos(relYaw);
          ctx.fillStyle = b.alerted
            ? 'rgba(239,68,68,0.24)'
            : b.suspicious
              ? 'rgba(249,115,22,0.2)'
              : 'rgba(251,191,36,0.16)';
          ctx.beginPath();
          ctx.moveTo(bx, by);
          const ang = Math.atan2(vy, vx);
          ctx.arc(bx, by, 16, ang - 0.45, ang + 0.45);
          ctx.closePath();
          ctx.fill();
        }
        ctx.fillStyle = b.alerted ? '#ef4444' : b.kind === 'nemesis' ? '#f97316' : '#fbbf24';
        ctx.beginPath();
        ctx.arc(bx, by, b.kind === 'nemesis' ? 4 : 3, 0, Math.PI * 2);
        ctx.fill();
      } else if (b.kind === 'civilian') {
        ctx.fillStyle = '#34d399';
        ctx.beginPath();
        ctx.arc(bx, by, 2.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (
        b.kind === 'normie' ||
        b.kind === 'crawler' ||
        b.kind === 'skittish' ||
        b.kind === 'brute' ||
        b.kind === 'kamikaze'
      ) {
        ctx.fillStyle = CLASS_COLOR[b.kind] ?? '#38bdf8';
        ctx.beginPath();
        ctx.arc(bx, by, 3.4, 0, Math.PI * 2);
        ctx.fill();
      } else if (b.kind === 'partner') {
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(bx, by, 4, 0, Math.PI * 2);
        ctx.fill();
      } else if (b.kind === 'alarm') {
        ctx.fillStyle = '#f43f5e';
        ctx.fillRect(bx - 2.5, by - 2.5, 5, 5);
      } else if (b.kind === 'cache') {
        ctx.fillStyle = '#fde047';
        ctx.fillRect(bx - 2.2, by - 2.2, 4.4, 4.4);
      } else if (b.kind === 'beacon' || b.kind === 'ping') {
        ctx.strokeStyle = b.kind === 'ping' ? '#38bdf8' : '#4ade80';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(bx, by, 4.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Player chevron at centre pointing north
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 6);
    ctx.lineTo(cx + 4.5, cy + 5);
    ctx.lineTo(cx, cy + 2.5);
    ctx.lineTo(cx - 4.5, cy + 5);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  private buildMarkup(): string {
    return `
      <div class="az-screen-flash" data-el="screen-flash" aria-hidden="true"></div>
      <div class="az-crouch-vignette" data-el="crouch-vignette" aria-hidden="true"></div>
      <div class="az-reflex-vignette" data-el="reflex-vignette" aria-hidden="true"></div>
      <div class="az-reflex-wp-layer az-hidden" data-el="reflex-wp-layer" aria-hidden="true"></div>
      <div class="az-combo-banner az-hidden" data-el="combo-banner" aria-live="polite"></div>
      <div class="az-boss-card az-hidden" data-el="boss-card" aria-live="polite"></div>
      <div class="az-comic-burst az-hidden" data-el="comic-burst" aria-hidden="true"></div>
      <button type="button" class="az-reflex-pill" data-btn="reflex" aria-label="Toggle Alpha Reflex Slow-Mo">
        <span>REFLEX</span>
        <span class="az-reflex-bar"><div data-el="reflex-fill" style="width:60%;"></div></span>
      </button>

      <!-- BINOCULARS / LENS OPTIC OVERLAY -->
      <div class="az-lens-overlay az-hidden" data-el="lens-overlay" aria-hidden="true">
        <div class="az-lens-ring"></div>
        <div class="az-lens-tag az-mono">RECON OPTICS • AUTO-TAGGING • ACT = LURE</div>
      </div>

      <!-- RESTORED ADS SCOPE OVERLAY (Auto-Fire on Head Aim) -->
      <div class="az-scope-overlay az-hidden" data-el="scope-overlay" aria-hidden="true">
        <div class="az-scope-reticle" data-el="scope-reticle">
          <span class="az-scope-dot"></span>
          <span class="az-scope-tick az-st-t"></span><span class="az-scope-tick az-st-b"></span>
          <span class="az-scope-tick az-st-l"></span><span class="az-scope-tick az-st-r"></span>
        </div>
        <span class="az-scope-tag az-mono" data-el="scope-tag">ADS • AIM HEAD</span>
      </div>

      <!-- FIRST-PERSON RETICLE + DAMAGE / AWARENESS ARCS -->
      <div class="az-fp-center" data-el="fp-center" aria-hidden="true">
        <div class="az-crosshair" data-el="crosshair">
          <span class="az-ch-t"></span><span class="az-ch-b"></span>
          <span class="az-ch-l"></span><span class="az-ch-r"></span>
          <span class="az-ch-dot"></span>
        </div>
        <div class="az-hitmarker" data-el="hitmarker">
          <span class="az-hm-tl"></span><span class="az-hm-tr"></span>
          <span class="az-hm-bl"></span><span class="az-hm-br"></span>
        </div>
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
      <div class="az-aim-order-pill az-hidden" data-el="aim-order-pill"></div>
      <div class="az-callout az-hidden" data-el="callout"></div>

      <!-- OBJECTIVE + VITALS (to the right of Minimap, top-left) -->
      <div class="az-obj-cluster" data-el="obj-cluster">
        <div class="az-obj-row">
          <div class="az-eye-meter" data-el="eye-meter">
            <svg class="az-eye-ring" viewBox="0 0 34 34" aria-hidden="true">
              <circle cx="17" cy="17" r="${RING_RADIUS}" fill="none" stroke="rgba(226,232,240,0.14)" stroke-width="2.6"></circle>
              <circle data-el="suspicion-arc" cx="17" cy="17" r="${RING_RADIUS}" fill="none" stroke="transparent" stroke-width="2.8" stroke-linecap="round"></circle>
            </svg>
            <div class="az-eye-glyph" data-el="eye-glyph">${iconSvg('eye', 14)}</div>
          </div>
          <div class="az-obj-meta">
            <div class="az-obj-text" data-el="objective-text">SCOUT OUTPOST</div>
            <div class="az-hp-slim-bar"><div class="az-hp-slim-fill" data-el="hp-fill" style="width:100%;"></div></div>
          </div>
          <button type="button" class="az-weapon-chip az-hidden" data-btn="weapon-chip" title="Switch Weapon"></button>
        </div>
        <div class="az-downed-banner az-hidden" data-el="downed-banner"></div>
        <div class="az-bark-line az-hidden" data-el="bark-line"></div>
        <div class="az-coop-hud-bar az-hidden" data-el="coop-bar">
          <span class="az-coop-partner-pill" data-el="coop-partner"></span>
          <button type="button" class="az-coop-hud-btn" data-btn="coop-voice">${iconSvg('mic', 12)}<span>PTT</span></button>
          <button type="button" class="az-coop-hud-btn az-coop-ptt" data-btn="coop-ptt">TALK</button>
          <button type="button" class="az-coop-hud-btn az-coop-ping" data-btn="coop-ping">${iconSvg('ping', 12)}<span>PING</span></button>
        </div>
      </div>

      <!-- ================================================================
           7 FIXED-SLOT CUSTOMIZABLE MOBILE CONTROLS (NEVER MOVE ON STATE)
           ================================================================ -->

      <!-- 1. MINIMAP (9%, 19%, 34% H) — Tap opens full Tactical Map -->
      <button type="button" class="az-hud-slot az-minimap-btn" data-hud-btn="minimap" aria-label="Tactical Minimap">
        <canvas class="az-radar-canvas" data-el="radar-canvas" width="140" height="140"></canvas>
        <span class="az-minimap-ring" aria-hidden="true"></span>
      </button>

      <!-- 2. COMPANION A (13.8%, 54.7%, 13.6% H) — Portrait + Cyan Ring + A badge -->
      <button type="button" class="az-hud-slot az-m-btn az-m-comp az-m-comp-a" data-hud-btn="comp_a" aria-label="Companion A">
        <div class="az-m-portrait" data-el="comp-a-portrait"></div>
        <span class="az-m-badge az-m-badge-a">A</span>
        <span class="az-m-state az-mono" data-el="comp-a-state"></span>
      </button>

      <!-- 3. COMPANION B (22.9%, 62.8%, 12.2% H) — Portrait + Amber Ring + B badge -->
      <button type="button" class="az-hud-slot az-m-btn az-m-comp az-m-comp-b" data-hud-btn="comp_b" aria-label="Companion B">
        <div class="az-m-portrait" data-el="comp-b-portrait"></div>
        <span class="az-m-badge az-m-badge-b">B</span>
        <span class="az-m-state az-mono" data-el="comp-b-state"></span>
      </button>

      <!-- 4. ACT CONTEXT BUTTON (71.9%, 67.8%, 15.8% H) — Single dynamic context button -->
      <button type="button" class="az-hud-slot az-m-btn az-m-act" data-hud-btn="act" aria-label="Action">
        <span class="az-m-ico" data-el="act-icon">${iconSvg('bite', 22)}</span>
        <span class="az-m-lbl" data-el="act-label">STRIKE</span>
        <span class="az-m-ammo az-mono az-hidden" data-el="act-ammo">4</span>
      </button>

      <!-- 5. CROUCH / PRONE (66.5%, 90.8%, 16.1% H) — Tap crouch, hold prone -->
      <button type="button" class="az-hud-slot az-m-btn az-m-crouch" data-hud-btn="crouch" aria-label="Crouch or Hold Prone">
        <span class="az-m-ico" data-el="crouch-icon">${iconSvg('crouch', 20)}</span>
        <span class="az-m-lbl" data-el="crouch-label">CROUCH</span>
      </button>

      <!-- 6. LENS / BINOCULARS (92.1%, 51.1%, 13.9% H) — Far Cry 3 Recon Optics -->
      <button type="button" class="az-hud-slot az-m-btn az-m-lens" data-hud-btn="lens" aria-label="Binoculars Lens">
        <span class="az-m-ico">${iconSvg('eye', 20)}</span>
        <span class="az-m-lbl" data-el="lens-label">LENS</span>
      </button>

      <!-- 7. PAUSE (89%, 10%, 12% H) -->
      <button type="button" class="az-hud-slot az-m-btn az-m-pause" data-hud-btn="pause" aria-label="Pause and Options">
        <span data-el="pause-icon" style="display:flex;">${iconSvg('pause', 16)}</span>
      </button>

      <!-- PAUSE OPTIONS DRAWER (Top-Right under Pause button) -->
      <div class="az-plate az-pause-drawer az-hidden" data-el="pause-drawer">
        <button type="button" class="az-btn az-btn-sm az-btn-go" data-pact="resume">RESUME</button>
        <button type="button" class="az-btn az-btn-sm az-btn-brass" data-pact="move-btns">MOVE BUTTONS</button>
        <button type="button" class="az-btn az-btn-sm" data-pact="retry-bp">RETRY PLAN</button>
        <button type="button" class="az-btn az-btn-sm" data-pact="retry-scout">RETRY SCOUT</button>
        <button type="button" class="az-btn az-btn-sm az-btn-danger" data-pact="retreat">BOARDROOM</button>
      </div>

      <!-- TACTICAL PAUSE BOTTOM-CENTER ROUTING PILL -->
      <div class="az-pause-frame az-hidden" data-el="pause-frame"></div>
      <div class="az-pause-pill az-hidden" data-el="pause-pill">
        <span class="az-pause-label">TAP MAP TO ROUTE:</span>
        <div class="az-pause-slots">
          <button type="button" class="az-pause-slot az-active" data-pause-slot="all">ALL</button>
          <button type="button" class="az-pause-slot" data-pause-slot="A">A</button>
          <button type="button" class="az-pause-slot" data-pause-slot="B">B</button>
        </div>
        <button type="button" class="az-btn az-btn-sm az-btn-go" data-btn="resume-pause" style="border-radius:999px;min-height:30px;padding:0 12px;">
          ${iconSvg('play', 14)}
        </button>
      </div>

      <!-- DEFEAT MODAL -->
      <div class="az-defeat-backdrop az-hidden" data-el="defeat-modal">
        <div class="az-plate az-defeat-card">
          <div class="az-stamp az-stamp-crimson">ALPHA DOWN</div>
          <p class="az-defeat-sub">Outmaneuvered by outpost security. Regroup and adjust your plan.</p>
          <div class="az-defeat-actions">
            <button type="button" class="az-btn az-btn-brass" data-btn="defeat-retry-bp">RETRY PLAN</button>
            <button type="button" class="az-btn" data-btn="defeat-retry-scout">RETRY SCOUT</button>
            <button type="button" class="az-btn az-btn-ghost" data-btn="defeat-retreat">BOARDROOM</button>
          </div>
        </div>
      </div>
    `;
  }

  private bindCompanionButton(btn: HTMLButtonElement, slot: 'A' | 'B'): void {
    let down = false;
    let held = false;
    let timer = 0;

    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (down) return;
      down = true;
      held = false;
      timer = window.setTimeout(() => {
        if (!down) return;
        held = true;
        this.callbacks.onCompanionHoldStart(slot);
      }, HOLD_ORDER_MS);
    });

    const release = (e: PointerEvent): void => {
      if (!down) return;
      e.preventDefault();
      e.stopPropagation();
      down = false;
      window.clearTimeout(timer);
      const odReady = slot === 'A' ? Boolean(this.lastState?.overdriveReadyA) : Boolean(this.lastState?.overdriveReadyB);
      if (!held && odReady && this.callbacks.onTriggerOverdrive) {
        triggerHaptic('lock');
        this.callbacks.onTriggerOverdrive(slot);
      } else {
        this.callbacks.onCompanionRelease(slot, held);
      }
      held = false;
    };
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
  }

  private bindEvents(): void {
    // 1. Minimap tap -> opens full Tactical Blueprint Map
    this.minimapBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      triggerHaptic('tick');
      this.callbacks.onOpenBlueprint();
    });

    // 2. Companion A & B: tap = send to planned target (or trigger Overdrive if ready); hold + look + release = new live order!
    this.bindCompanionButton(this.compABtn, 'A');
    this.bindCompanionButton(this.compBBtn, 'B');

    // 2b. Alpha Reflex (V.A.T.S.-style slow-mo weakpoint pill)
    this.reflexBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      triggerHaptic('tick');
      this.callbacks.onToggleReflex?.();
    });

    // 3. Unified Act button
    this.actBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.callbacks.onContextAct();
    });

    // 4. Crouch button: tap toggles crouch, hold goes PRONE!
    let crouchDown = false;
    let proneTriggered = false;
    let crouchTimer = 0;
    this.crouchBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      crouchDown = true;
      proneTriggered = false;
      crouchTimer = window.setTimeout(() => {
        if (!crouchDown) return;
        proneTriggered = true;
        const currentlyProne = Boolean(this.lastState?.isProne);
        this.callbacks.onSetProne(!currentlyProne);
      }, HOLD_PRONE_MS);
    });
    const endCrouch = (e: PointerEvent): void => {
      if (!crouchDown) return;
      e.preventDefault();
      e.stopPropagation();
      crouchDown = false;
      window.clearTimeout(crouchTimer);
      if (!proneTriggered) {
        this.callbacks.onToggleCrouch();
      }
    };
    this.crouchBtn.addEventListener('pointerup', endCrouch);
    this.crouchBtn.addEventListener('pointercancel', endCrouch);

    // 5. Lens / Binoculars button
    this.lensBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      triggerHaptic('tick');
      this.callbacks.onToggleLens();
    });

    // 6. Pause button -> toggles Tactical Pause + Pause Options Drawer
    this.pauseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      triggerHaptic('tick');
      this.callbacks.onTogglePause();
      this.pauseDrawerOpen = !this.pauseDrawerOpen;
      this.pauseDrawerEl.classList.toggle('az-hidden', !this.pauseDrawerOpen);
    });

    // Weapon swap chip
    this.weaponChipBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onSwapWeapon();
    });

    // Pause drawer items
    this.root.querySelector('[data-pact="resume"]')?.addEventListener('click', () => {
      this.pauseDrawerOpen = false;
      this.pauseDrawerEl.classList.add('az-hidden');
      if (this.lastState?.phase === 'tactical_pause') this.callbacks.onTogglePause();
    });
    this.root.querySelector('[data-pact="move-btns"]')?.addEventListener('click', () => {
      this.pauseDrawerOpen = false;
      this.pauseDrawerEl.classList.add('az-hidden');
      this.callbacks.onOpenButtonCustomizer();
    });
    this.root.querySelector('[data-pact="retry-bp"]')?.addEventListener('click', () => {
      this.pauseDrawerOpen = false;
      this.pauseDrawerEl.classList.add('az-hidden');
      this.callbacks.onRetryBlueprint();
    });
    this.root.querySelector('[data-pact="retry-scout"]')?.addEventListener('click', () => {
      this.pauseDrawerOpen = false;
      this.pauseDrawerEl.classList.add('az-hidden');
      this.callbacks.onRetryScout();
    });
    this.root.querySelector('[data-pact="retreat"]')?.addEventListener('click', () => {
      this.pauseDrawerOpen = false;
      this.pauseDrawerEl.classList.add('az-hidden');
      this.callbacks.onRetreatToLair();
    });

    // Tactical Pause bottom-center slot selector & resume
    for (const btn of this.pauseSlotBtns) {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const s = btn.dataset.pauseSlot as 'all' | 'A' | 'B' | undefined;
        if (s) this.callbacks.onSetPauseSlot?.(s);
      });
    }
    this.root.querySelector('[data-btn="resume-pause"]')?.addEventListener('click', () => {
      this.pauseDrawerOpen = false;
      this.pauseDrawerEl.classList.add('az-hidden');
      this.callbacks.onTogglePause();
    });

    // Co-Op Voice & Ping
    this.coopVoiceBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onCycleVoiceMode?.();
    });
    this.coopPttBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.callbacks.onPttChange?.(true);
    });
    const endPtt = (e: PointerEvent): void => {
      e.preventDefault();
      e.stopPropagation();
      this.callbacks.onPttChange?.(false);
    };
    this.coopPttBtn.addEventListener('pointerup', endPtt);
    this.coopPttBtn.addEventListener('pointercancel', endPtt);
    this.coopPingBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onCoopPing?.('spot');
    });

    // Defeat modal buttons
    this.defeatRetryBpBtn.addEventListener('click', () => this.callbacks.onRetryBlueprint());
    this.root.querySelector('[data-btn="defeat-retry-scout"]')?.addEventListener('click', () => this.callbacks.onRetryScout());
    this.root.querySelector('[data-btn="defeat-retreat"]')?.addEventListener('click', () => this.callbacks.onRetreatToLair());
  }

  public dispose(): void {
    this.hide();
    this.root.remove();
  }
}

// Re-export CLASS_COLOR reference guard
void CLASS_COLOR;
