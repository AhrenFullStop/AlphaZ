import type { MissionHUDState, ZombieClass } from '../types';
import { CLASS_COLOR, iconSvg, type IconName } from './icons';

export interface RaidHUDCallbacks {
  onOpenBlueprint: () => void;
  onTogglePause: () => void;
  onScanStart: () => void;
  onScanEnd: () => void;
  onLure: () => void;
  onSabotage: () => void;
  onBite: () => void;
  onShoot: () => void;
  onSwapWeapon: () => void;
  onGoA: () => void;
  onGoB: () => void;
  onToggleCrouch: () => void;
  onSkipCinematic: () => void;
  onRetryBlueprint: () => void;
  onRetryScout: () => void;
  onRetreatToLair: () => void;
}

const THREE_CLASSES: ZombieClass[] = ['normie', 'crawler', 'brute'];
const RING_RADIUS = 14;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function sabotageIconFor(kind: MissionHUDState['sabotageKind']): IconName {
  switch (kind) {
    case 'cache':
      return 'cache';
    case 'gate':
      return 'gate';
    case 'propane':
      return 'propane';
    case 'generator':
    default:
      return 'sabotage';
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
  private readonly stanceChip: HTMLDivElement;
  private readonly alertDot: HTMLDivElement;
  private readonly buildingChip: HTMLDivElement;
  private readonly buildingLabel: HTMLSpanElement;

  private readonly humansCount: HTMLSpanElement;
  private readonly hordeGroup: HTMLDivElement;
  private readonly barkLine: HTMLDivElement;

  private readonly topModeBtn: HTMLButtonElement;
  private readonly topModeContent: HTMLSpanElement;
  private readonly menuPop: HTMLDivElement;

  private readonly thumbCluster: HTMLDivElement;
  private readonly scoutRowTop: HTMLDivElement;
  private readonly scoutRowBot: HTMLDivElement;
  private readonly raidRowTop: HTMLDivElement;
  private readonly raidRowBot: HTMLDivElement;

  private readonly scanBtn: HTMLButtonElement;
  private readonly scoutPrimaryBtn: HTMLButtonElement;
  private readonly scoutPrimaryIcon: HTMLSpanElement;
  private readonly scoutCrouchBtn: HTMLButtonElement;

  private readonly goABtn: HTMLButtonElement;
  private readonly goAIcon: HTMLSpanElement;
  private readonly goAPip: HTMLSpanElement;
  private readonly goBBtn: HTMLButtonElement;
  private readonly goBIcon: HTMLSpanElement;
  private readonly goBPip: HTMLSpanElement;

  private readonly weaponGroup: HTMLDivElement;
  private readonly swapBtn: HTMLButtonElement;
  private readonly shootBtn: HTMLButtonElement;
  private readonly ammoPip: HTMLSpanElement;

  private readonly raidBiteBtn: HTMLButtonElement;
  private readonly raidBiteIcon: HTMLSpanElement;
  private readonly raidCrouchBtn: HTMLButtonElement;

  private readonly cinematicOverlay: HTMLDivElement;
  private readonly cinematicTag: HTMLSpanElement;
  private readonly pauseFrame: HTMLDivElement;
  private readonly pausePill: HTMLDivElement;
  private readonly defeatBackdrop: HTMLDivElement;

  private visible = false;
  private menuOpen = false;
  private scanHolding = false;

  // Diff keys to avoid unnecessary innerHTML writes at 60fps
  private lastHordeKey = '';
  private lastBarkKey = '';
  private lastStanceCrouch: boolean | null = null;
  private lastTopModeKey = '';
  private lastScoutIconKey = '';
  private lastRaidBiteIconKey = '';
  private lastGoAState: boolean | null = null;
  private lastGoBState: boolean | null = null;
  private lastWeaponSwapIcon = '';
  private lastCanSabotage = false;
  private lastCanBite = false;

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
    this.stanceChip = this.q<HTMLDivElement>('[data-el="stance-chip"]');
    this.alertDot = this.q<HTMLDivElement>('[data-el="alert-dot"]');
    this.buildingChip = this.q<HTMLDivElement>('[data-el="building-chip"]');
    this.buildingLabel = this.q<HTMLSpanElement>('[data-el="building-label"]');

    this.humansCount = this.q<HTMLSpanElement>('[data-el="humans-count"]');
    this.hordeGroup = this.q<HTMLDivElement>('[data-el="horde-group"]');
    this.barkLine = this.q<HTMLDivElement>('[data-el="bark-line"]');

    this.topModeBtn = this.q<HTMLButtonElement>('[data-btn="top-mode"]');
    this.topModeContent = this.q<HTMLSpanElement>('[data-el="top-mode-content"]');
    this.menuPop = this.q<HTMLDivElement>('[data-el="menu-pop"]');

    this.thumbCluster = this.q<HTMLDivElement>('[data-el="thumb-cluster"]');
    this.scoutRowTop = this.q<HTMLDivElement>('[data-el="scout-top"]');
    this.scoutRowBot = this.q<HTMLDivElement>('[data-el="scout-bot"]');
    this.raidRowTop = this.q<HTMLDivElement>('[data-el="raid-top"]');
    this.raidRowBot = this.q<HTMLDivElement>('[data-el="raid-bot"]');

    this.scanBtn = this.q<HTMLButtonElement>('[data-btn="scan"]');
    this.scoutPrimaryBtn = this.q<HTMLButtonElement>('[data-btn="scout-primary"]');
    this.scoutPrimaryIcon = this.q<HTMLSpanElement>('[data-el="scout-primary-icon"]');
    this.scoutCrouchBtn = this.q<HTMLButtonElement>('[data-btn="scout-crouch"]');

    this.goABtn = this.q<HTMLButtonElement>('[data-btn="go-a"]');
    this.goAIcon = this.q<HTMLSpanElement>('[data-el="go-a-icon"]');
    this.goAPip = this.q<HTMLSpanElement>('[data-el="go-a-pip"]');
    this.goBBtn = this.q<HTMLButtonElement>('[data-btn="go-b"]');
    this.goBIcon = this.q<HTMLSpanElement>('[data-el="go-b-icon"]');
    this.goBPip = this.q<HTMLSpanElement>('[data-el="go-b-pip"]');

    this.weaponGroup = this.q<HTMLDivElement>('[data-el="weapon-group"]');
    this.swapBtn = this.q<HTMLButtonElement>('[data-btn="swap-weapon"]');
    this.shootBtn = this.q<HTMLButtonElement>('[data-btn="shoot"]');
    this.ammoPip = this.q<HTMLSpanElement>('[data-el="ammo-pip"]');

    this.raidBiteBtn = this.q<HTMLButtonElement>('[data-btn="raid-bite"]');
    this.raidBiteIcon = this.q<HTMLSpanElement>('[data-el="raid-bite-icon"]');
    this.raidCrouchBtn = this.q<HTMLButtonElement>('[data-btn="raid-crouch"]');

    this.cinematicOverlay = this.q<HTMLDivElement>('[data-el="cinematic-overlay"]');
    this.cinematicTag = this.q<HTMLSpanElement>('[data-el="cinematic-tag"]');
    this.pauseFrame = this.q<HTMLDivElement>('[data-el="pause-frame"]');
    this.pausePill = this.q<HTMLDivElement>('[data-el="pause-pill"]');
    this.defeatBackdrop = this.q<HTMLDivElement>('[data-el="defeat-backdrop"]');

    this.suspicionArc.style.strokeDasharray = `${RING_CIRCUMFERENCE.toFixed(2)}`;
    this.suspicionArc.style.strokeDashoffset = `${RING_CIRCUMFERENCE.toFixed(2)}`;

    this.bindEvents();
  }

  public show(): void {
    this.visible = true;
    this.menuOpen = false;
    this.menuPop.classList.add('az-hidden');
    this.root.classList.remove('az-hidden');
  }

  public hide(): void {
    this.visible = false;
    this.menuOpen = false;
    this.endScanIfActive();
    this.root.classList.add('az-hidden');
  }

  public update(state: MissionHUDState): void {
    if (!this.visible) return;

    const isBlueprint = state.phase === 'blueprint';
    const isScout = state.phase === 'scout';
    const isRaid = state.phase === 'raid';
    const isPause = state.phase === 'tactical_pause';
    const isCinematic = state.phase === 'go_cinematic';
    const isDefeat = state.phase === 'defeat';

    this.chrome.classList.toggle('az-hidden', isBlueprint || isCinematic || isDefeat);
    this.thumbCluster.classList.toggle('az-hidden', !(isScout || isRaid));
    this.cinematicOverlay.classList.toggle('az-hidden', !isCinematic);
    this.pauseFrame.classList.toggle('az-hidden', !isPause);
    this.pausePill.classList.toggle('az-hidden', !isPause);
    this.defeatBackdrop.classList.toggle('az-hidden', !isDefeat);

    if (isCinematic) {
      this.cinematicTag.textContent = state.goCinematicLabel || 'GO';
      return;
    }

    if (isBlueprint || isDefeat) {
      this.endScanIfActive();
      return;
    }

    // 1. Top-Left: Stealth Eye, HP bar, Stance silhouette, Alert !, Building interior chip
    const susp = Math.max(0, Math.min(1, state.suspicion));
    this.suspicionArc.style.strokeDashoffset = `${(RING_CIRCUMFERENCE * (1 - susp)).toFixed(2)}`;
    const eyeColor =
      susp >= 0.72
        ? '#ef4444'
        : susp >= 0.25
          ? '#f59e0b'
          : state.inShadow
            ? '#4ade80'
            : '#cbd5e1';
    this.suspicionArc.style.stroke = susp > 0.04 ? eyeColor : 'transparent';
    this.eyeGlyph.style.color = eyeColor;

    const hpPct =
      state.alphaMaxHp > 0
        ? Math.max(0, Math.min(100, (state.alphaHp / state.alphaMaxHp) * 100))
        : 0;
    this.hpFill.style.width = `${hpPct.toFixed(1)}%`;
    this.hpFill.style.background =
      hpPct <= 25 ? 'var(--az-crimson)' : hpPct <= 50 ? 'var(--az-brass)' : 'var(--az-emerald)';

    if (this.lastStanceCrouch !== state.isCrouching) {
      this.lastStanceCrouch = state.isCrouching;
      this.stanceChip.classList.toggle('az-crouched', state.isCrouching);
      this.stanceChip.innerHTML = iconSvg(state.isCrouching ? 'crouch' : 'stand', 15);
    }

    this.alertDot.classList.toggle('az-hidden', !state.baseAlerted);

    if (state.insideBuildingLabel) {
      this.buildingLabel.textContent = state.insideBuildingLabel;
      this.buildingChip.classList.remove('az-hidden');
    } else {
      this.buildingChip.classList.add('az-hidden');
    }

    // 2. Top-Center: [Skull X/Y | 🟢 🔵 🟠] & Tiny 1-Line Bark
    this.humansCount.textContent = `${state.humansRemaining}/${state.humansTotal}`;
    const hordeKey = `${state.totalHordeAlive}:${state.hordeAlive.normie},${state.hordeAlive.crawler},${state.hordeAlive.brute}`;
    if (hordeKey !== this.lastHordeKey) {
      this.lastHordeKey = hordeKey;
      if (state.totalHordeAlive === 0) {
        this.hordeGroup.innerHTML = `<span style="color:var(--az-cyan);display:flex;">${iconSvg('solo', 14)}</span>`;
      } else {
        this.hordeGroup.innerHTML = THREE_CLASSES.map((cls) => {
          const n = state.hordeAlive[cls];
          if (n <= 0) return '';
          return `<span class="az-count-group az-mono"><span class="az-dot" style="background:${CLASS_COLOR[cls]};"></span>${n}</span>`;
        }).join('');
      }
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

    // 3. Top-Right: Map (Scout) or Pause/Play (Raid/Pause)
    const modeKey = isScout
      ? `scout:${Math.round(state.scoutedPercent)}`
      : isPause
        ? 'pause'
        : 'raid';
    if (modeKey !== this.lastTopModeKey) {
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

    // 4. Bottom-Right Two-Thumb Icon-First Cluster
    this.scoutRowTop.classList.toggle('az-hidden', !isScout);
    this.scoutRowBot.classList.toggle('az-hidden', !isScout);
    this.raidRowTop.classList.toggle('az-hidden', !isRaid);
    this.raidRowBot.classList.toggle('az-hidden', !isRaid);

    this.lastCanSabotage = state.canSabotage;
    this.lastCanBite = state.canBite;

    if (isScout) {
      this.scoutCrouchBtn.classList.toggle('az-pad-emerald', state.isCrouching);
      this.scoutPrimaryBtn.classList.toggle('az-pad-brass', state.canSabotage);
      this.scoutPrimaryBtn.classList.toggle('az-pad-emerald', !state.canSabotage && state.canBite);

      const iconName: IconName = state.canSabotage ? sabotageIconFor(state.sabotageKind) : 'bite';
      if (this.lastScoutIconKey !== iconName) {
        this.lastScoutIconKey = iconName;
        this.scoutPrimaryIcon.innerHTML = iconSvg(iconName, 26);
      }
    } else if (isRaid) {
      this.endScanIfActive();
      this.raidCrouchBtn.classList.toggle('az-pad-emerald', state.isCrouching);

      const useSabotage = state.canSabotage && !state.canBite;
      this.raidBiteBtn.classList.toggle('az-pad-brass', useSabotage);
      this.raidBiteBtn.classList.toggle('az-pad-emerald', state.canBite);

      const biteIcon: IconName = useSabotage ? sabotageIconFor(state.sabotageKind) : 'bite';
      if (this.lastRaidBiteIconKey !== biteIcon) {
        this.lastRaidBiteIconKey = biteIcon;
        this.raidBiteIcon.innerHTML = iconSvg(biteIcon, 26);
      }

      // Tactical A / B circular pads morphing to Rally Flag / Charge Chevrons
      const hasHorde = state.totalHordeAlive > 0 || state.goACount > 0 || state.goBCount > 0;
      this.goABtn.classList.toggle('az-hidden', !hasHorde);
      this.goBBtn.classList.toggle('az-hidden', !hasHorde);

      if (hasHorde) {
        if (this.lastGoAState !== state.goAFired) {
          this.lastGoAState = state.goAFired;
          this.goAIcon.innerHTML = state.goAFired ? iconSvg('rally', 20) : 'A';
          this.goABtn.classList.toggle('az-pad-emerald', state.goAFired);
          this.goABtn.classList.toggle('az-pad-cyan', !state.goAFired);
        }
        this.goAPip.textContent = `${state.goACount}`;
        this.goAPip.classList.toggle('az-hidden', state.goAFired || state.goACount <= 0);

        if (this.lastGoBState !== state.goBFired) {
          this.lastGoBState = state.goBFired;
          this.goBIcon.innerHTML = state.goBFired ? iconSvg('charge', 20) : 'B';
        }
        this.goBPip.textContent = `${state.goBCount}`;
        this.goBPip.classList.toggle('az-hidden', state.goBFired || state.goBCount <= 0);
      }

      // Optional Salvaged Firearms (hidden unless unlocked)
      const hasFirearms = state.unlockedWeapons.some((w) => w !== 'none');
      this.weaponGroup.classList.toggle('az-hidden', !hasFirearms);
      if (hasFirearms) {
        const wIcon: IconName =
          state.equippedWeapon === 'shotgun'
            ? 'shotgun'
            : state.equippedWeapon === 'pistol'
              ? 'pistol'
              : 'bite';
        if (this.lastWeaponSwapIcon !== wIcon) {
          this.lastWeaponSwapIcon = wIcon;
          this.swapBtn.innerHTML = iconSvg(wIcon, 19);
        }
        this.shootBtn.classList.toggle('az-hidden', state.equippedWeapon === 'none');
        this.ammoPip.textContent = `${state.ammo}`;
        this.shootBtn.disabled = state.ammo <= 0;
      }
    }
  }

  public dispose(): void {
    this.endScanIfActive();
    this.root.remove();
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
      <div data-el="chrome">
        <div class="az-hud-top">
          <!-- TOP-LEFT: Stealth Eye + Slim HP + Stance + Alert/Interior -->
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
              <div class="az-stance-chip" data-el="stance-chip">${iconSvg('stand', 15)}</div>
            </div>

            <div class="az-tl-badges">
              <div class="az-alert-dot az-hidden" data-el="alert-dot" title="Base Alert">!</div>
              <div class="az-building-chip az-hidden" data-el="building-chip">
                ${iconSvg('building', 12)}
                <span data-el="building-label"></span>
              </div>
            </div>
          </div>

          <!-- TOP-CENTER: [Skull X/Y | 🟢 🔵 🟠] + Tiny 1-Line Bark -->
          <div class="az-hud-tc">
            <div class="az-count-pill">
              <span class="az-count-group az-mono" style="color:var(--az-lamp);">
                ${iconSvg('skull', 14)}
                <span data-el="humans-count">0/0</span>
              </span>
              <span class="az-count-div"></span>
              <div class="az-count-group" data-el="horde-group" style="gap:8px;"></div>
            </div>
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

      <!-- BOTTOM-RIGHT: Icon-First Circular Two-Thumb Cluster -->
      <div class="az-thumb-cluster" data-el="thumb-cluster">
        <!-- Scout Top Row -->
        <div class="az-pad-row" data-el="scout-top">
          <button type="button" class="az-pad" data-btn="scan" aria-label="Scan">
            ${iconSvg('scan', 22)}
            <span class="az-kbd az-pad-kbd">R</span>
          </button>
          <button type="button" class="az-pad" data-btn="lure" aria-label="Lure">
            ${iconSvg('lure', 22)}
            <span class="az-kbd az-pad-kbd">Q</span>
          </button>
        </div>

        <!-- Scout Bottom Row -->
        <div class="az-pad-row" data-el="scout-bot">
          <button type="button" class="az-pad az-pad-sm" data-btn="scout-crouch" aria-label="Crouch">
            ${iconSvg('crouch', 20)}
            <span class="az-kbd az-pad-kbd">C</span>
          </button>
          <button type="button" class="az-pad az-pad-lg" data-btn="scout-primary" aria-label="Action">
            <span data-el="scout-primary-icon" style="display:flex;">${iconSvg('bite', 26)}</span>
            <span class="az-kbd az-pad-kbd">E</span>
          </button>
        </div>

        <!-- Raid Top Row (Circular Tactical A / B -> Rally / Charge) -->
        <div class="az-pad-row az-hidden" data-el="raid-top">
          <button type="button" class="az-pad az-pad-sm az-pad-cyan" data-btn="go-a" aria-label="Go Code A">
            <span data-el="go-a-icon" style="display:flex;align-items:center;justify-content:center;">A</span>
            <span class="az-pad-pip az-hidden" data-el="go-a-pip">0</span>
            <span class="az-kbd az-pad-kbd">1</span>
          </button>
          <button type="button" class="az-pad az-pad-sm az-pad-orange" data-btn="go-b" aria-label="Go Code B">
            <span data-el="go-b-icon" style="display:flex;align-items:center;justify-content:center;">B</span>
            <span class="az-pad-pip az-hidden" data-el="go-b-pip">0</span>
            <span class="az-kbd az-pad-kbd">2</span>
          </button>
        </div>

        <!-- Raid Bottom Row -->
        <div class="az-pad-row az-hidden" data-el="raid-bot">
          <button type="button" class="az-pad az-pad-sm" data-btn="raid-crouch" aria-label="Crouch">
            ${iconSvg('crouch', 20)}
            <span class="az-kbd az-pad-kbd">C</span>
          </button>
          <div data-el="weapon-group" class="az-hidden" style="display:flex;align-items:center;gap:8px;pointer-events:none;">
            <button type="button" class="az-pad az-pad-sm" data-btn="swap-weapon" aria-label="Swap Weapon">
              ${iconSvg('pistol', 19)}
            </button>
            <button type="button" class="az-pad" data-btn="shoot" aria-label="Shoot" style="border-color:rgba(245,158,11,0.62);color:var(--az-lamp);">
              ${iconSvg('shoot', 22)}
              <span class="az-pad-pip" data-el="ammo-pip">6</span>
              <span class="az-kbd az-pad-kbd">F</span>
            </button>
          </div>
          <button type="button" class="az-pad az-pad-lg" data-btn="raid-bite" aria-label="Bite">
            <span data-el="raid-bite-icon" style="display:flex;">${iconSvg('bite', 26)}</span>
            <span class="az-kbd az-pad-kbd">E</span>
          </button>
        </div>
      </div>

      <!-- GO-CODE THIN CINEMA LETTERBOX -->
      <div class="az-cinematic-overlay az-hidden" data-el="cinematic-overlay">
        <div class="az-letterbox">
          <span class="az-cinematic-tag" data-el="cinematic-tag">GO-A</span>
        </div>
        <div class="az-letterbox az-bottom"></div>
      </div>

      <!-- TACTICAL PAUSE (10% SLOW-MO — BOTTOM-CENTER ZERO OVERLAP) -->
      <div class="az-pause-frame az-hidden" data-el="pause-frame"></div>
      <div class="az-pause-pill az-hidden" data-el="pause-pill">
        <span class="az-pause-label">10% &bull; TAP TO ROUTE</span>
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

    this.q<HTMLButtonElement>('[data-menu-act="retry-bp"]').addEventListener('click', () => {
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

    this.q<HTMLButtonElement>('[data-btn="lure"]').addEventListener('click', () => {
      this.callbacks.onLure();
    });

    this.scoutPrimaryBtn.addEventListener('click', () => {
      if (this.lastCanSabotage) {
        this.callbacks.onSabotage();
      } else {
        this.callbacks.onBite();
      }
    });

    this.scoutCrouchBtn.addEventListener('click', () => this.callbacks.onToggleCrouch());
    this.raidCrouchBtn.addEventListener('click', () => this.callbacks.onToggleCrouch());

    this.raidBiteBtn.addEventListener('click', () => {
      if (this.lastCanSabotage && !this.lastCanBite) {
        this.callbacks.onSabotage();
      } else {
        this.callbacks.onBite();
      }
    });

    this.goABtn.addEventListener('click', () => this.callbacks.onGoA());
    this.goBBtn.addEventListener('click', () => this.callbacks.onGoB());
    this.swapBtn.addEventListener('click', () => this.callbacks.onSwapWeapon());
    this.shootBtn.addEventListener('click', () => this.callbacks.onShoot());
    this.cinematicOverlay.addEventListener('click', () => this.callbacks.onSkipCinematic());

    this.q<HTMLButtonElement>('[data-btn="resume-pause"]').addEventListener('click', () => {
      this.callbacks.onTogglePause();
    });
    this.q<HTMLButtonElement>('[data-defeat-act="retry-bp"]').addEventListener('click', () => {
      this.callbacks.onRetryBlueprint();
    });
    this.q<HTMLButtonElement>('[data-defeat-act="retry-scout"]').addEventListener('click', () => {
      this.callbacks.onRetryScout();
    });
    this.q<HTMLButtonElement>('[data-defeat-act="retreat"]').addEventListener('click', () => {
      this.callbacks.onRetreatToLair();
    });
  }
}
