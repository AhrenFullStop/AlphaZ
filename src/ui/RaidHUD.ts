import type { MissionHUDState, ZombieClass } from '../types';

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

const CLASS_META: Array<{ id: ZombieClass; short: string; color: string }> = [
  { id: 'shambler', short: 'S', color: '#22c55e' },
  { id: 'runner', short: 'R', color: '#facc15' },
  { id: 'brute', short: 'B', color: '#f97316' },
  { id: 'crawler', short: 'C', color: '#38bdf8' },
  { id: 'screamer', short: 'V', color: '#c084fc' },
];

const RING_RADIUS = 16;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export class RaidHUD {
  private readonly container: HTMLElement;
  private readonly callbacks: RaidHUDCallbacks;
  private readonly root: HTMLDivElement;

  // Cached DOM references for smooth 60fps updates
  private readonly hudChrome: HTMLDivElement;
  private readonly hpText: HTMLSpanElement;
  private readonly hpFill: HTMLDivElement;
  private readonly stealthPill: HTMLSpanElement;
  private readonly suspicionArc: SVGCircleElement;
  private readonly suspicionEye: SVGSVGElement;
  private readonly alertBadge: HTMLDivElement;
  private readonly countersRow: HTMLDivElement;

  private readonly humansText: HTMLSpanElement;
  private readonly hordeDots: HTMLDivElement;
  private readonly barkToast: HTMLDivElement;
  private readonly barkSpeaker: HTMLDivElement;
  private readonly barkText: HTMLDivElement;

  private readonly topModeBtn: HTMLButtonElement;
  private readonly topModeLabel: HTMLSpanElement;
  private readonly topModeSub: HTMLSpanElement;
  private readonly menuPop: HTMLDivElement;

  private readonly thumbCluster: HTMLDivElement;
  private readonly scoutRowTop: HTMLDivElement;
  private readonly scoutRowBottom: HTMLDivElement;
  private readonly raidRowTop: HTMLDivElement;
  private readonly raidRowBottom: HTMLDivElement;

  private readonly scanBtn: HTMLButtonElement;
  private readonly scoutPrimaryBtn: HTMLButtonElement;
  private readonly scoutPrimaryLabel: HTMLSpanElement;
  private readonly scoutCrouchBtn: HTMLButtonElement;

  private readonly goABtn: HTMLButtonElement;
  private readonly goALabel: HTMLSpanElement;
  private readonly goABadge: HTMLSpanElement;
  private readonly goBBtn: HTMLButtonElement;
  private readonly goBLabel: HTMLSpanElement;
  private readonly goBBadge: HTMLSpanElement;

  private readonly weaponGroup: HTMLDivElement;
  private readonly swapWeaponBtn: HTMLButtonElement;
  private readonly shootBtn: HTMLButtonElement;
  private readonly ammoBadge: HTMLSpanElement;

  private readonly raidBiteBtn: HTMLButtonElement;
  private readonly raidBiteLabel: HTMLSpanElement;
  private readonly raidCrouchBtn: HTMLButtonElement;

  private readonly cinematicOverlay: HTMLDivElement;
  private readonly cinematicText: HTMLSpanElement;
  private readonly pauseVignette: HTMLDivElement;
  private readonly pauseBanner: HTMLDivElement;
  private readonly defeatBackdrop: HTMLDivElement;

  private visible = false;
  private menuOpen = false;
  private scanHolding = false;
  private lastCountersKey = '';
  private lastHordeKey = '';
  private lastBarkKey = '';
  private lastCanSabotage = false;

  constructor(container: HTMLElement, callbacks: RaidHUDCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.root = document.createElement('div');
    this.root.className = 'az-hud-root az-hidden';
    this.root.innerHTML = this.buildMarkup();
    this.container.appendChild(this.root);

    this.hudChrome = this.q<HTMLDivElement>('[data-el="chrome"]');
    this.hpText = this.q<HTMLSpanElement>('[data-el="hp-text"]');
    this.hpFill = this.q<HTMLDivElement>('[data-el="hp-fill"]');
    this.stealthPill = this.q<HTMLSpanElement>('[data-el="stealth-pill"]');
    this.suspicionArc = this.q<SVGCircleElement>('[data-el="suspicion-arc"]');
    this.suspicionEye = this.q<SVGSVGElement>('[data-el="suspicion-eye"]');
    this.alertBadge = this.q<HTMLDivElement>('[data-el="alert-badge"]');
    this.countersRow = this.q<HTMLDivElement>('[data-el="counters-row"]');

    this.humansText = this.q<HTMLSpanElement>('[data-el="humans-text"]');
    this.hordeDots = this.q<HTMLDivElement>('[data-el="horde-dots"]');
    this.barkToast = this.q<HTMLDivElement>('[data-el="bark-toast"]');
    this.barkSpeaker = this.q<HTMLDivElement>('[data-el="bark-speaker"]');
    this.barkText = this.q<HTMLDivElement>('[data-el="bark-text"]');

    this.topModeBtn = this.q<HTMLButtonElement>('[data-btn="top-mode"]');
    this.topModeLabel = this.q<HTMLSpanElement>('[data-el="top-mode-label"]');
    this.topModeSub = this.q<HTMLSpanElement>('[data-el="top-mode-sub"]');
    this.menuPop = this.q<HTMLDivElement>('[data-el="menu-pop"]');

    this.thumbCluster = this.q<HTMLDivElement>('[data-el="thumb-cluster"]');
    this.scoutRowTop = this.q<HTMLDivElement>('[data-el="scout-row-top"]');
    this.scoutRowBottom = this.q<HTMLDivElement>('[data-el="scout-row-bottom"]');
    this.raidRowTop = this.q<HTMLDivElement>('[data-el="raid-row-top"]');
    this.raidRowBottom = this.q<HTMLDivElement>('[data-el="raid-row-bottom"]');

    this.scanBtn = this.q<HTMLButtonElement>('[data-btn="scan"]');
    this.scoutPrimaryBtn = this.q<HTMLButtonElement>('[data-btn="scout-primary"]');
    this.scoutPrimaryLabel = this.q<HTMLSpanElement>('[data-el="scout-primary-label"]');
    this.scoutCrouchBtn = this.q<HTMLButtonElement>('[data-btn="scout-crouch"]');

    this.goABtn = this.q<HTMLButtonElement>('[data-btn="go-a"]');
    this.goALabel = this.q<HTMLSpanElement>('[data-el="go-a-label"]');
    this.goABadge = this.q<HTMLSpanElement>('[data-el="go-a-badge"]');
    this.goBBtn = this.q<HTMLButtonElement>('[data-btn="go-b"]');
    this.goBLabel = this.q<HTMLSpanElement>('[data-el="go-b-label"]');
    this.goBBadge = this.q<HTMLSpanElement>('[data-el="go-b-badge"]');

    this.weaponGroup = this.q<HTMLDivElement>('[data-el="weapon-group"]');
    this.swapWeaponBtn = this.q<HTMLButtonElement>('[data-btn="swap-weapon"]');
    this.shootBtn = this.q<HTMLButtonElement>('[data-btn="shoot"]');
    this.ammoBadge = this.q<HTMLSpanElement>('[data-el="ammo-badge"]');

    this.raidBiteBtn = this.q<HTMLButtonElement>('[data-btn="raid-bite"]');
    this.raidBiteLabel = this.q<HTMLSpanElement>('[data-el="raid-bite-label"]');
    this.raidCrouchBtn = this.q<HTMLButtonElement>('[data-btn="raid-crouch"]');

    this.cinematicOverlay = this.q<HTMLDivElement>('[data-el="cinematic-overlay"]');
    this.cinematicText = this.q<HTMLSpanElement>('[data-el="cinematic-text"]');
    this.pauseVignette = this.q<HTMLDivElement>('[data-el="pause-vignette"]');
    this.pauseBanner = this.q<HTMLDivElement>('[data-el="pause-banner"]');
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

    // Blueprint phase is rendered by BlueprintHUD; keep RaidHUD out of the way
    this.hudChrome.classList.toggle('az-hidden', isBlueprint || isCinematic || isDefeat);
    this.thumbCluster.classList.toggle('az-hidden', !(isScout || isRaid));
    this.cinematicOverlay.classList.toggle('az-hidden', !isCinematic);
    this.pauseVignette.classList.toggle('az-hidden', !isPause);
    this.pauseBanner.classList.toggle('az-hidden', !isPause);
    this.defeatBackdrop.classList.toggle('az-hidden', !isDefeat);

    if (isCinematic) {
      const label = state.goCinematicLabel || 'GO-CODE';
      this.cinematicText.textContent = `EXECUTING ${label} — TAP TO SKIP`;
      return;
    }

    if (isBlueprint || isDefeat) {
      this.endScanIfActive();
      return;
    }

    // 1. Alpha Z HP & Shadow
    const hpPct = state.alphaMaxHp > 0 ? Math.max(0, Math.min(100, (state.alphaHp / state.alphaMaxHp) * 100)) : 0;
    this.hpText.textContent = `${Math.ceil(state.alphaHp)}/${state.alphaMaxHp}`;
    this.hpFill.style.width = `${hpPct.toFixed(1)}%`;
    this.hpFill.style.background =
      hpPct <= 25 ? 'var(--az-red)' : hpPct <= 50 ? 'var(--az-amber)' : 'var(--az-emerald)';

    if (state.inShadow) {
      this.stealthPill.textContent = state.isCrouching ? 'SHADOW • SNEAK' : 'SHADOW';
      this.stealthPill.style.color = 'var(--az-emerald-bright)';
      this.stealthPill.style.borderColor = 'rgba(34,197,94,0.55)';
    } else {
      this.stealthPill.textContent = state.isCrouching ? 'LIT • CROUCH' : 'EXPOSED';
      this.stealthPill.style.color = 'var(--az-yellow)';
      this.stealthPill.style.borderColor = 'rgba(250,204,21,0.55)';
    }

    // 2. Suspicion Eye Ring
    const susp = Math.max(0, Math.min(1, state.suspicion));
    const offset = RING_CIRCUMFERENCE * (1 - susp);
    this.suspicionArc.style.strokeDashoffset = `${offset.toFixed(2)}`;
    const suspColor =
      susp >= 0.72 ? '#ef4444' : susp >= 0.3 ? '#facc15' : state.inShadow ? '#22c55e' : '#7dd3fc';
    this.suspicionArc.style.stroke = suspColor;
    this.suspicionEye.style.color = suspColor;

    // 3. Base Alert & Active Counter-Tactics
    this.alertBadge.classList.toggle('az-hidden', !state.baseAlerted);
    const countersKey = state.activeCounters.join('|');
    if (countersKey !== this.lastCountersKey) {
      this.lastCountersKey = countersKey;
      this.countersRow.innerHTML = '';
      for (const counter of state.activeCounters) {
        const pill = document.createElement('span');
        pill.className = 'az-counter-pill';
        pill.textContent = counter;
        this.countersRow.appendChild(pill);
      }
    }

    // 4. Humans Remaining & Horde Alive pills
    this.humansText.textContent = `☠ ${state.humansRemaining}/${state.humansTotal} HUMANS`;
    const hordeKey = `${state.totalHordeAlive}:${state.hordeAlive.shambler},${state.hordeAlive.runner},${state.hordeAlive.brute},${state.hordeAlive.crawler},${state.hordeAlive.screamer}`;
    if (hordeKey !== this.lastHordeKey) {
      this.lastHordeKey = hordeKey;
      this.hordeDots.innerHTML = '';
      if (state.totalHordeAlive === 0) {
        const solo = document.createElement('span');
        solo.style.color = 'var(--az-cyan)';
        solo.textContent = 'SOLO';
        this.hordeDots.appendChild(solo);
      } else {
        for (const meta of CLASS_META) {
          const cnt = state.hordeAlive[meta.id];
          if (cnt <= 0) continue;
          const item = document.createElement('span');
          item.className = 'az-horde-dot-item';
          item.innerHTML = `<span class="az-dot" style="background:${meta.color};"></span><span>${cnt}</span>`;
          this.hordeDots.appendChild(item);
        }
      }
    }

    // 5. Dry Comedy Bark Toast
    if (state.activeBark) {
      const bKey = `${state.activeBark.tone}:${state.activeBark.speaker}:${state.activeBark.text}`;
      if (bKey !== this.lastBarkKey) {
        this.lastBarkKey = bKey;
        this.barkToast.className = `az-bark-toast az-tone-${state.activeBark.tone}`;
        this.barkSpeaker.textContent = state.activeBark.speaker;
        this.barkText.textContent = state.activeBark.text;
      }
      this.barkToast.classList.remove('az-hidden');
    } else if (this.lastBarkKey !== '') {
      this.lastBarkKey = '';
      this.barkToast.classList.add('az-hidden');
    } else {
      this.barkToast.classList.add('az-hidden');
    }

    // 6. Top-Right Mode Button (Blueprint vs Pause Map)
    if (isScout) {
      this.topModeLabel.textContent = 'BLUEPRINT ⤢';
      this.topModeSub.textContent = `${Math.round(state.scoutedPercent)}%`;
      this.topModeBtn.classList.remove('az-btn-slowmo');
      this.topModeBtn.classList.add('az-btn-primary');
      this.topModeBtn.dataset.mode = 'blueprint';
    } else {
      this.topModeLabel.textContent = isPause ? 'RESUME ▶' : 'PAUSE MAP ⤢';
      this.topModeSub.textContent = isPause ? '10%' : '';
      this.topModeBtn.classList.remove('az-btn-primary');
      this.topModeBtn.classList.toggle('az-btn-slowmo', state.slowMoActive || isPause);
      this.topModeBtn.dataset.mode = 'pause';
    }

    // 7. Bottom-Right Two-Thumb Cluster
    this.scoutRowTop.classList.toggle('az-hidden', !isScout);
    this.scoutRowBottom.classList.toggle('az-hidden', !isScout);
    this.raidRowTop.classList.toggle('az-hidden', !isRaid);
    this.raidRowBottom.classList.toggle('az-hidden', !isRaid);

    this.lastCanSabotage = state.canSabotage;

    if (isScout) {
      this.scoutCrouchBtn.classList.toggle('az-pad-active-emerald', state.isCrouching);
      this.scoutPrimaryBtn.classList.toggle('az-pad-ready-sabotage', state.canSabotage);
      this.scoutPrimaryBtn.classList.toggle('az-pad-ready-bite', !state.canSabotage && state.canBite);

      if (state.canSabotage) {
        this.scoutPrimaryLabel.textContent = state.sabotageLabel || 'SABOTAGE';
      } else {
        this.scoutPrimaryLabel.textContent = 'BITE';
      }
    } else if (isRaid) {
      this.endScanIfActive();
      this.raidCrouchBtn.classList.toggle('az-pad-active-emerald', state.isCrouching);

      // Primary Bite / contextual Sabotage
      this.raidBiteBtn.classList.toggle('az-pad-ready-sabotage', state.canSabotage && !state.canBite);
      this.raidBiteBtn.classList.toggle('az-pad-ready-bite', state.canBite);
      this.raidBiteLabel.textContent = state.canSabotage && !state.canBite
        ? state.sabotageLabel || 'SABOTAGE'
        : 'BITE';

      // Go-Code A / B morphing into RALLY / CHARGE once fired
      const hasHordeOrQueued =
        state.totalHordeAlive > 0 || state.goACount > 0 || state.goBCount > 0;
      this.goABtn.classList.toggle('az-hidden', !hasHordeOrQueued);
      this.goBBtn.classList.toggle('az-hidden', !hasHordeOrQueued);

      if (hasHordeOrQueued) {
        if (state.goAFired) {
          this.goALabel.textContent = 'RALLY';
          this.goABadge.classList.add('az-hidden');
          this.goABtn.classList.add('az-pad-active-emerald');
          this.goABtn.classList.remove('az-pad-go-a');
        } else {
          this.goALabel.textContent = 'GO-A';
          this.goABadge.textContent = `${state.goACount}`;
          this.goABadge.classList.toggle('az-hidden', state.goACount <= 0);
          this.goABtn.classList.add('az-pad-go-a');
          this.goABtn.classList.remove('az-pad-active-emerald');
        }

        if (state.goBFired) {
          this.goBLabel.textContent = 'CHARGE';
          this.goBBadge.classList.add('az-hidden');
        } else {
          this.goBLabel.textContent = 'GO-B';
          this.goBBadge.textContent = `${state.goBCount}`;
          this.goBBadge.classList.toggle('az-hidden', state.goBCount <= 0);
        }
      }

      // Salvaged Firearms (only visible if unlocked)
      const unlockedFirearms = state.unlockedWeapons.filter((w) => w !== 'none');
      const hasFirearms = unlockedFirearms.length > 0;
      this.weaponGroup.classList.toggle('az-hidden', !hasFirearms);
      if (hasFirearms) {
        const wLabel =
          state.equippedWeapon === 'shotgun'
            ? 'SHOTGUN'
            : state.equippedWeapon === 'pistol'
              ? 'PISTOL'
              : 'UNARMED';
        this.swapWeaponBtn.textContent = wLabel;
        this.shootBtn.classList.toggle('az-hidden', state.equippedWeapon === 'none');
        this.ammoBadge.textContent = `${state.ammo}/${state.maxAmmo}`;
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
      this.scanBtn.classList.remove('az-pad-active-cyan');
      this.callbacks.onScanEnd();
    }
  }

  private q<T extends Element>(selector: string): T {
    const el = this.root.querySelector<T>(selector);
    if (!el) {
      throw new Error(`RaidHUD missing element: ${selector}`);
    }
    return el;
  }

  private buildMarkup(): string {
    return `
      <div data-el="chrome">
        <div class="az-hud-top">
          <!-- TOP-LEFT: Alpha Z Status, Shadow & Suspicion Ring -->
          <div class="az-hud-tl">
            <div class="az-status-card">
              <div class="az-suspicion-ring" title="Guard Suspicion">
                <svg viewBox="0 0 40 40" aria-hidden="true">
                  <circle cx="20" cy="20" r="${RING_RADIUS}" fill="none" stroke="rgba(148,163,184,0.22)" stroke-width="3.5"></circle>
                  <circle data-el="suspicion-arc" cx="20" cy="20" r="${RING_RADIUS}" fill="none" stroke="#22c55e" stroke-width="3.5" stroke-linecap="round"></circle>
                </svg>
                <svg data-el="suspicion-eye" class="az-suspicion-eye" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z"></path>
                  <circle cx="12" cy="12" r="2.6"></circle>
                </svg>
              </div>
              <div class="az-hp-block">
                <div class="az-hp-row">
                  <span style="color:var(--az-emerald-bright);">ALPHA Z</span>
                  <span class="az-mono" data-el="hp-text">100/100</span>
                </div>
                <div class="az-hp-bar">
                  <div class="az-hp-fill" data-el="hp-fill" style="width:100%;"></div>
                </div>
                <span class="az-pill" data-el="stealth-pill" style="font-size:9px;padding:1px 6px;width:fit-content;">SHADOW</span>
              </div>
            </div>
            <div class="az-alert-badge az-hidden" data-el="alert-badge">⚠ BASE ALERT</div>
            <div class="az-counters-row" data-el="counters-row"></div>
          </div>

          <!-- TOP-CENTER: Humans Counter, Horde Alive & Bark Toast -->
          <div class="az-hud-tc">
            <div class="az-combat-strip">
              <span data-el="humans-text" style="color:#fef08a;">☠ 0/0 HUMANS</span>
              <div class="az-horde-dots" data-el="horde-dots"></div>
            </div>
            <div class="az-bark-toast az-tone-alpha az-hidden" data-el="bark-toast">
              <div class="az-bark-speaker" data-el="bark-speaker">ALPHA Z</div>
              <div class="az-bark-text" data-el="bark-text"></div>
            </div>
          </div>

          <!-- TOP-RIGHT: Blueprint / Tactical Pause & Quick Menu -->
          <div class="az-hud-tr">
            <button type="button" class="az-btn az-btn-primary" data-btn="top-mode" data-mode="blueprint">
              <span data-el="top-mode-label">BLUEPRINT ⤢</span>
              <span class="az-mono" data-el="top-mode-sub" style="font-size:11px;opacity:0.9;">0%</span>
              <span class="az-kbd">TAB</span>
            </button>
            <button type="button" class="az-btn az-btn-ghost" data-btn="hud-menu" aria-label="Mission Menu">☰</button>
            <div class="az-panel az-hud-menu-pop az-hidden" data-el="menu-pop">
              <button type="button" class="az-btn az-btn-sm az-btn-cyan" data-menu-act="retry-bp">RETRY BLUEPRINT</button>
              <button type="button" class="az-btn az-btn-sm" data-menu-act="retry-scout">RETRY SCOUT</button>
              <button type="button" class="az-btn az-btn-sm az-btn-danger" data-menu-act="retreat">RETREAT TO LAIR</button>
            </div>
          </div>
        </div>
      </div>

      <!-- BOTTOM-RIGHT: Two-Thumb Ergonomic Action Cluster -->
      <div class="az-thumb-cluster" data-el="thumb-cluster">
        <!-- Scout Top Row -->
        <div class="az-action-row" data-el="scout-row-top">
          <button type="button" class="az-pad" data-btn="scan">
            <span>SCAN</span>
            <span class="az-kbd">R</span>
          </button>
          <button type="button" class="az-pad" data-btn="lure">
            <span style="color:var(--az-violet);">LURE</span>
            <span class="az-kbd">Q</span>
          </button>
        </div>
        <!-- Scout Bottom Row -->
        <div class="az-action-row" data-el="scout-row-bottom">
          <button type="button" class="az-pad az-pad-sm" data-btn="scout-crouch">
            <span>CROUCH</span>
            <span class="az-kbd">C</span>
          </button>
          <button type="button" class="az-pad az-pad-lg" data-btn="scout-primary">
            <span data-el="scout-primary-label">BITE</span>
            <span class="az-kbd">E</span>
          </button>
        </div>

        <!-- Raid Top Row (Go-Codes / Rally-Charge + Optional Weapon Swap) -->
        <div class="az-action-row az-hidden" data-el="raid-row-top">
          <button type="button" class="az-pad az-pad-chip az-pad-go-a" data-btn="go-a">
            <span data-el="go-a-label">GO-A</span>
            <span class="az-kbd">1</span>
            <span class="az-pad-badge" data-el="go-a-badge">0</span>
          </button>
          <button type="button" class="az-pad az-pad-chip az-pad-go-b" data-btn="go-b">
            <span data-el="go-b-label">GO-B</span>
            <span class="az-kbd">2</span>
            <span class="az-pad-badge" data-el="go-b-badge">0</span>
          </button>
        </div>

        <!-- Raid Bottom Row (Crouch + Firearms + Bite) -->
        <div class="az-action-row az-hidden" data-el="raid-row-bottom">
          <button type="button" class="az-pad az-pad-sm" data-btn="raid-crouch">
            <span>CROUCH</span>
            <span class="az-kbd">C</span>
          </button>
          <div data-el="weapon-group" class="az-hidden" style="display:flex;align-items:center;gap:8px;pointer-events:none;">
            <button type="button" class="az-pad az-pad-sm" data-btn="swap-weapon" style="font-size:8px;width:52px;border-radius:12px;">
              PISTOL
            </button>
            <button type="button" class="az-pad" data-btn="shoot" style="border-color:rgba(250,204,21,0.65);">
              <span style="color:var(--az-yellow);">SHOOT</span>
              <span class="az-kbd">F</span>
              <span class="az-pad-badge" data-el="ammo-badge">6/6</span>
            </button>
          </div>
          <button type="button" class="az-pad az-pad-lg" data-btn="raid-bite">
            <span data-el="raid-bite-label">BITE</span>
            <span class="az-kbd">E</span>
          </button>
        </div>
      </div>

      <!-- GO-CODE CINEMATIC LETTERBOX -->
      <div class="az-cinematic-overlay az-hidden" data-el="cinematic-overlay">
        <div class="az-letterbox-bar">
          <div class="az-cinematic-label">
            <span data-el="cinematic-text">EXECUTING GO-CODE A — TAP TO SKIP</span>
          </div>
        </div>
        <div class="az-letterbox-bar az-bottom">
          <span style="font-size:11px;font-weight:800;letter-spacing:0.14em;color:var(--az-text-muted);">TAP ANYWHERE TO SKIP</span>
        </div>
      </div>

      <!-- TACTICAL PAUSE (10% SLOW-MO) -->
      <div class="az-pause-vignette az-hidden" data-el="pause-vignette"></div>
      <div class="az-pause-banner az-hidden" data-el="pause-banner">
        <span class="az-pause-text">TACTICAL PAUSE (10% SPEED) — TAP MAP TO RE-ROUTE HORDE</span>
        <button type="button" class="az-btn az-btn-sm az-btn-cyan" data-btn="resume-pause">RESUME ▶</button>
      </div>

      <!-- DEFEAT OVERLAY -->
      <div class="az-modal-backdrop az-hidden" data-el="defeat-backdrop">
        <div class="az-panel az-defeat-modal">
          <div style="font-size:11px;font-weight:900;letter-spacing:0.18em;color:var(--az-red);">RAID INTERRUPTED</div>
          <h2 style="margin:0;font-size:26px;font-weight:900;letter-spacing:0.08em;">ALPHA Z DOWNED</h2>
          <p style="margin:0;font-size:12px;color:var(--az-text-muted);">
            The idiots are wandering in circles without adult supervision.
          </p>
          <div style="display:flex;flex-direction:column;gap:8px;margin-top:6px;">
            <button type="button" class="az-btn az-btn-primary" data-defeat-act="retry-bp">RETRY BLUEPRINT</button>
            <button type="button" class="az-btn" data-defeat-act="retry-scout">RETRY SCOUT</button>
            <button type="button" class="az-btn az-btn-danger" data-defeat-act="retreat">RETREAT TO LAIR (KEEP SURVIVORS)</button>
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

    // Hold-to-Scan tactile button
    this.scanBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (!this.scanHolding) {
        this.scanHolding = true;
        this.scanBtn.classList.add('az-pad-active-cyan');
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

    this.scoutCrouchBtn.addEventListener('click', () => {
      this.callbacks.onToggleCrouch();
    });

    this.raidCrouchBtn.addEventListener('click', () => {
      this.callbacks.onToggleCrouch();
    });

    this.raidBiteBtn.addEventListener('click', () => {
      if (this.lastCanSabotage && !this.raidBiteBtn.classList.contains('az-pad-ready-bite')) {
        this.callbacks.onSabotage();
      } else {
        this.callbacks.onBite();
      }
    });

    this.goABtn.addEventListener('click', () => {
      this.callbacks.onGoA();
    });
    this.goBBtn.addEventListener('click', () => {
      this.callbacks.onGoB();
    });

    this.swapWeaponBtn.addEventListener('click', () => {
      this.callbacks.onSwapWeapon();
    });
    this.shootBtn.addEventListener('click', () => {
      this.callbacks.onShoot();
    });

    this.cinematicOverlay.addEventListener('click', () => {
      this.callbacks.onSkipCinematic();
    });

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
