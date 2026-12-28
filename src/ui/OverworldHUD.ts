import type { OverworldHUDState } from '../engine/OverworldSession';
import { classIcon, iconSvg } from './icons';

export interface OverworldHUDCallbacks {
  onInteract: () => void;
  onBite: () => void;
  onToggleCrouch: () => void;
  onToggleSprint: () => void;
  onJump: () => void;
  onEnterGarage: () => void;
  onOpenCoop: () => void;
  onBackToMenu: () => void;
  onFastTravel: (destId: string) => void;
  onCloseSignpost: () => void;
}

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class OverworldHUD {
  private readonly container: HTMLElement;
  private readonly callbacks: OverworldHUDCallbacks;
  private readonly root: HTMLDivElement;

  private markersEl!: HTMLDivElement;
  private compassTrackEl!: HTMLDivElement;
  private zoneResEl!: HTMLDivElement;
  private packStripEl!: HTMLDivElement;
  private calloutEl!: HTMLDivElement;
  private interactBtn!: HTMLButtonElement;
  private interactLabel!: HTMLSpanElement;
  private biteBtn!: HTMLButtonElement;
  private crouchBtn!: HTMLButtonElement;
  private sprintBtn!: HTMLButtonElement;
  private signpostModal!: HTMLDivElement;
  private signpostList!: HTMLDivElement;

  private lastCalloutId = -1;
  private lastSignpostKey = '';
  private lastPackKey = '';
  private lastResKey = '';
  private calloutHideTimer = 0;

  constructor(container: HTMLElement, callbacks: OverworldHUDCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.root = document.createElement('div');
    this.root.className = 'az-ow-root az-hidden';
    this.root.innerHTML = `
      <div class="az-ow-markers" data-el="markers" aria-hidden="true"></div>
      <div class="az-ow-top">
        <div class="az-ow-tl">
          <div class="az-plate az-ow-zone">
            <span class="az-ow-dot"></span>
            <span class="az-mono">HAVEN VALLEY</span>
          </div>
          <div class="az-ow-res" data-el="res"></div>
          <div class="az-ow-pack" data-el="pack"></div>
        </div>

        <div class="az-ow-compass">
          <div class="az-ow-compass-track" data-el="compass"></div>
          <div class="az-ow-compass-tick"></div>
        </div>

        <div class="az-ow-tr">
          <button type="button" class="az-btn az-btn-sm az-btn-brass" data-act="garage">
            ${iconSvg('building', 14)}<span>BASE</span>
          </button>
          <button type="button" class="az-btn az-btn-sm az-tab-coop" data-act="coop">
            ${iconSvg('coop', 14)}
          </button>
          <button type="button" class="az-btn az-btn-sm az-btn-ghost" data-act="menu" aria-label="Menu">
            ${iconSvg('menu', 15)}
          </button>
        </div>
      </div>

      <div class="az-ow-callout az-hidden" data-el="callout"></div>

      <div class="az-ow-controls">
        <button type="button" class="az-ow-prompt az-hidden" data-act="interact">
          <span class="az-ow-prompt-key">E</span>
          <span data-el="interact-label">INTERACT</span>
        </button>
        <button type="button" class="az-pad-btn az-ow-bite az-hidden" data-act="bite" aria-label="Bite">
          ${iconSvg('bite', 20)}<span>BITE</span>
        </button>
        <div class="az-ow-pad-row">
          <button type="button" class="az-pad-btn az-ow-mini" data-act="sprint" aria-label="Sprint">
            ${iconSvg('sprint', 17)}
          </button>
          <button type="button" class="az-pad-btn az-ow-mini" data-act="crouch" aria-label="Crouch">
            ${iconSvg('crouch', 17)}
          </button>
          <button type="button" class="az-pad-btn az-ow-mini" data-act="jump" aria-label="Jump">
            ${iconSvg('dive', 17)}
          </button>
        </div>
      </div>

      <div class="az-ow-modal-bg az-hidden" data-el="signpost-modal">
        <div class="az-plate az-ow-modal">
          <div class="az-ow-modal-hdr">
            <span>FAST TRAVEL</span>
            <button type="button" class="az-btn az-btn-sm az-btn-ghost" data-act="close-signpost" style="min-height:26px;padding:0 8px;">✕</button>
          </div>
          <div class="az-ow-dest-grid" data-el="signpost-list"></div>
        </div>
      </div>
    `;

    this.container.appendChild(this.root);

    this.markersEl = this.q('[data-el="markers"]');
    this.compassTrackEl = this.q('[data-el="compass"]');
    this.zoneResEl = this.q('[data-el="res"]');
    this.packStripEl = this.q('[data-el="pack"]');
    this.calloutEl = this.q('[data-el="callout"]');
    this.interactBtn = this.q('[data-act="interact"]');
    this.interactLabel = this.q('[data-el="interact-label"]');
    this.biteBtn = this.q('[data-act="bite"]');
    this.crouchBtn = this.q('[data-act="crouch"]');
    this.sprintBtn = this.q('[data-act="sprint"]');
    this.signpostModal = this.q('[data-el="signpost-modal"]');
    this.signpostList = this.q('[data-el="signpost-list"]');

    this.bindEvents();
  }

  private q<T extends HTMLElement>(sel: string): T {
    return this.root.querySelector(sel) as T;
  }

  private bindEvents(): void {
    this.root.querySelector('[data-act="garage"]')?.addEventListener('click', () => this.callbacks.onEnterGarage());
    this.root.querySelector('[data-act="coop"]')?.addEventListener('click', () => this.callbacks.onOpenCoop());
    this.root.querySelector('[data-act="menu"]')?.addEventListener('click', () => this.callbacks.onBackToMenu());
    this.interactBtn.addEventListener('click', () => this.callbacks.onInteract());
    this.biteBtn.addEventListener('click', () => this.callbacks.onBite());
    this.crouchBtn.addEventListener('click', () => this.callbacks.onToggleCrouch());
    this.sprintBtn.addEventListener('click', () => this.callbacks.onToggleSprint());
    this.root.querySelector('[data-act="jump"]')?.addEventListener('click', () => this.callbacks.onJump());
    this.root.querySelector('[data-act="close-signpost"]')?.addEventListener('click', () => this.callbacks.onCloseSignpost());
    this.signpostModal.addEventListener('click', (e) => {
      if (e.target === this.signpostModal) this.callbacks.onCloseSignpost();
    });
  }

  public show(): void {
    this.root.classList.remove('az-hidden');
  }

  public hide(): void {
    this.root.classList.add('az-hidden');
    if (this.calloutHideTimer) {
      window.clearTimeout(this.calloutHideTimer);
      this.calloutHideTimer = 0;
    }
  }

  public update(state: OverworldHUDState): void {
    // 1. Resources & Pack
    const resKey = `${state.supplies}:${state.mutagen}:${state.bioFeed}`;
    if (resKey !== this.lastResKey) {
      this.lastResKey = resKey;
      this.zoneResEl.innerHTML = `
        <span class="az-ow-rpill az-mono" style="color:var(--az-brass);">${iconSvg('crate', 11)}${state.supplies}</span>
        <span class="az-ow-rpill az-mono" style="color:var(--az-emerald);">${iconSvg('flask', 11)}${state.mutagen}</span>
        <span class="az-ow-rpill az-mono" style="color:#f87171;">${iconSvg('meat', 11)}${state.bioFeed}</span>
      `;
    }

    const packKey = state.selectedHeroes.map((h) => `${h.id}:${h.callsign}`).join(',');
    if (packKey !== this.lastPackKey) {
      this.lastPackKey = packKey;
      this.packStripEl.innerHTML = state.selectedHeroes
        .map(
          (h, i) => `
          <span class="az-ow-hero" style="border-color:${h.color};color:${h.color};">
            ${classIcon(h.id, 12)}<b>${i === 0 ? 'A' : 'B'}</b><span>${esc(h.callsign)}</span>
          </span>`
        )
        .join('');
    }

    // 2. Compass Ribbon (cardinals + pips within ±100°)
    const cardinals: Array<{ label: string; worldAng: number }> = [
      { label: 'N', worldAng: 0 },
      { label: 'E', worldAng: Math.PI * 0.5 },
      { label: 'S', worldAng: Math.PI },
      { label: 'W', worldAng: -Math.PI * 0.5 },
    ];
    const items: string[] = [];
    for (const c of cardinals) {
      let rel = c.worldAng - state.playerYaw;
      while (rel > Math.PI) rel -= Math.PI * 2;
      while (rel < -Math.PI) rel += Math.PI * 2;
      if (Math.abs(rel) < 1.55) {
        const pct = 50 + (rel / 1.55) * 48;
        items.push(`<span class="az-ow-card" style="left:${pct.toFixed(1)}%;">${c.label}</span>`);
      }
    }
    for (const pip of state.compassPips) {
      if (Math.abs(pip.bearing) > 1.5) continue;
      const pct = 50 + (pip.bearing / 1.55) * 48;
      const sym = pip.kind === 'hero' ? '★' : pip.kind === 'garage' ? '⌂' : pip.kind === 'signpost' ? '◆' : pip.cleared ? '✓' : '▲';
      const cls = pip.kind === 'hero' ? 'az-ow-pip-hero' : '';
      items.push(
        `<span class="az-ow-pip ${cls}" style="left:${pct.toFixed(1)}%;color:${pip.color};" title="${esc(pip.label)} ${pip.distanceM}m">${sym}</span>`
      );
    }
    this.compassTrackEl.innerHTML = items.join('');

    // 3. World-space 3D markers
    this.markersEl.innerHTML = state.worldMarkers
      .map(
        (m) => `
        <div class="az-ow-marker az-mk-${m.kind}" style="left:${(m.screenX * 100).toFixed(2)}%;top:${(m.screenY * 100).toFixed(2)}%;--mk-c:${m.color};">
          <b>${esc(m.label)}</b>
          <span class="az-mono">${esc(m.sublabel)} · ${m.distanceM}m</span>
        </div>`
      )
      .join('');

    // 4. Contextual prompt & controls
    if (state.promptLabel) {
      this.interactBtn.classList.remove('az-hidden');
      this.interactBtn.classList.toggle('az-locked', state.promptKind === 'locked');
      this.interactBtn.classList.toggle('az-hero', state.promptKind === 'hero');
      this.interactLabel.textContent = state.promptLabel;
    } else {
      this.interactBtn.classList.add('az-hidden');
    }

    this.biteBtn.classList.toggle('az-hidden', !state.canBite);
    this.crouchBtn.classList.toggle('az-pad-emerald', state.isCrouching);
    this.sprintBtn.classList.toggle('az-pad-cyan', state.isSprinting);

    // 5. Callout banner
    if (state.callout && state.callout.id !== this.lastCalloutId) {
      this.lastCalloutId = state.callout.id;
      this.calloutEl.className = `az-ow-callout az-ow-tone-${state.callout.tone}`;
      this.calloutEl.textContent = state.callout.text;
      this.calloutEl.classList.remove('az-hidden');
      if (this.calloutHideTimer) window.clearTimeout(this.calloutHideTimer);
      this.calloutHideTimer = window.setTimeout(() => {
        this.calloutEl.classList.add('az-hidden');
      }, 2800);
    }

    // 6. Fast-Travel Signpost modal
    this.signpostModal.classList.toggle('az-hidden', !state.signpostOpen);
    if (state.signpostOpen) {
      const sk = state.signpostDestinations.map((d) => `${d.id}:${d.unlocked}:${d.cleared}`).join('|');
      if (sk !== this.lastSignpostKey) {
        this.lastSignpostKey = sk;
        this.signpostList.innerHTML = state.signpostDestinations
          .map(
            (d) => `
            <button type="button" class="az-ow-dest ${d.cleared ? 'az-cleared' : ''}" data-ft="${esc(d.id)}" ${d.unlocked ? '' : 'disabled'}>
              <strong>${esc(d.label)}</strong>
              <span>${esc(d.sublabel)}</span>
            </button>`
          )
          .join('');
        this.signpostList.querySelectorAll<HTMLButtonElement>('[data-ft]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const id = btn.dataset.ft;
            if (id) this.callbacks.onFastTravel(id);
          });
        });
      }
    }
  }

  public dispose(): void {
    this.hide();
    this.root.remove();
  }
}
