import { DEFAULT_HUD_LAYOUT, cloneHudLayout } from '../../state/saveStore';
import type { HudButtonId, HudLayout } from '../../types';
import type { ValleyHUDState } from '../engine/ValleySession';

export interface ValleyHUDCallbacks {
  onCompanionHoldStart: (slot: 1 | 2) => void;
  onCompanionRelease: (slot: 1 | 2, wasHold: boolean) => void;
  onContextAct: () => void;
  onToggleCrouch: () => void;
  onSetProne: (prone: boolean) => void;
  onToggleLens: () => void;
  onOpenMap: () => void;
  onCycleWeapon: () => void;
  onRestart: () => void;
  onNextZone?: () => void;
}

const HUD_IDS: HudButtonId[] = ['comp_a', 'comp_b', 'act', 'crouch', 'lens', 'pause', 'minimap'];
const HOLD_MS = 240;
const PRONE_MS = 340;

/**
 * Exact 7-control Mobile Two-Thumb Landscape HUD using Graphic Noir editorial styling.
 * Positions are centres (% viewport W/H); sizes are diameters (% viewport H).
 * State changes NEVER alter a button's position or size (maxDriftPx === 0).
 */
export class ValleyHUD {
  private readonly root: HTMLDivElement;
  private readonly slotEls: Record<HudButtonId, HTMLElement>;
  private readonly compAPortrait: HTMLImageElement;
  private readonly compBPortrait: HTMLImageElement;
  private readonly compATag: HTMLSpanElement;
  private readonly compBTag: HTMLSpanElement;
  private readonly actBtn: HTMLButtonElement;
  private readonly crouchBtn: HTMLButtonElement;
  private readonly lensBtn: HTMLButtonElement;
  private readonly minimapCanvas: HTMLCanvasElement;
  private readonly minimapCtx: CanvasRenderingContext2D | null;

  private readonly objTitle: HTMLDivElement;
  private readonly hitPips: HTMLDivElement;
  private readonly metaTag: HTMLSpanElement;
  private readonly weaponChip: HTMLButtonElement;
  private readonly crossEl: HTMLDivElement;
  private readonly ringSvg: SVGSVGElement;
  private readonly ringArc: SVGCircleElement;
  private readonly ringLabel: HTMLDivElement;
  private readonly coverTag: HTMLDivElement;
  private readonly alertArc: HTMLDivElement;
  private readonly hurtEl: HTMLDivElement;
  private readonly pulseFxEl: HTMLDivElement;
  private readonly subEl: HTMLDivElement;
  private readonly craneBar: HTMLDivElement;
  private readonly outcomeEl: HTMLDivElement;
  private readonly outcomeKicker: HTMLElement;
  private readonly outcomeTitle: HTMLHeadingElement;
  private readonly outcomeStats: HTMLDivElement;
  private readonly nextZoneBtn: HTMLButtonElement;

  private layout: HudLayout;
  private lastPortraitA = '';
  private lastPortraitB = '';
  private lastMiniDraw = 0;

  constructor(container: HTMLElement, callbacks: ValleyHUDCallbacks, initialLayout?: HudLayout) {
    this.layout = cloneHudLayout(initialLayout ?? DEFAULT_HUD_LAYOUT);

    this.root = document.createElement('div');
    this.root.className = 'v12-hud v12-hidden';
    this.root.innerHTML = `
      <button type="button" class="v12-hud-slot v12-comp-btn" data-hud-btn="comp_a" style="--c:var(--rust)" aria-label="Companion A">
        <img data-el="img-a" alt="A" />
        <span class="v12-comp-badge">A</span>
        <span class="v12-comp-tag" data-el="tag-a">HOLD</span>
      </button>
      <button type="button" class="v12-hud-slot v12-comp-btn" data-hud-btn="comp_b" style="--c:var(--cold)" aria-label="Companion B">
        <img data-el="img-b" alt="B" />
        <span class="v12-comp-badge">B</span>
        <span class="v12-comp-tag" data-el="tag-b">HOLD</span>
      </button>
      <button type="button" class="v12-hud-slot v12-act-btn" data-hud-btn="act" aria-label="Action">JUMP</button>
      <button type="button" class="v12-hud-slot v12-round-btn" data-hud-btn="crouch" aria-label="Crouch">STD</button>
      <button type="button" class="v12-hud-slot v12-round-btn" data-hud-btn="lens" aria-label="ADS or Pulse">PULSE</button>
      <button type="button" class="v12-hud-slot v12-round-btn" data-hud-btn="pause" aria-label="Map and Pause">II</button>
      <button type="button" class="v12-hud-slot v12-minimap-btn" data-hud-btn="minimap" aria-label="Tactical Map">
        <canvas width="128" height="128" data-el="minimap"></canvas>
      </button>

      <div class="v12-obj-strip">
        <div class="v12-obj-title" data-el="obj">Containment Wing</div>
        <div class="v12-vitals-row">
          <div class="v12-hit-pips" data-el="pips"></div>
          <span class="v12-meta-tag" data-el="meta">SHADE</span>
        </div>
      </div>

      <button type="button" class="v12-weapon-chip" data-el="weapon">CLAWS</button>

      <div class="v12-cross" data-el="cross">
        <div class="v12-cross-dot"></div>
        <div class="v12-cross-bar h"></div>
        <div class="v12-cross-bar v"></div>
      </div>
      <svg class="v12-progress-ring" data-el="ring" viewBox="0 0 56 56">
        <circle cx="28" cy="28" r="24" fill="none" stroke="rgba(239,232,216,0.22)" stroke-width="3" />
        <circle data-el="ring-arc" cx="28" cy="28" r="24" fill="none" stroke="#d93829" stroke-width="3.5" stroke-dasharray="150.8" stroke-dashoffset="150.8" transform="rotate(-90 28 28)" />
      </svg>
      <div class="v12-progress-ring-label" data-el="ring-label"></div>
      <div class="v12-cover-tag" data-el="cover">COVER</div>
      <div class="v12-alert-arc" data-el="alert"></div>
      <div class="v12-hurt" data-el="hurt"></div>
      <div class="v12-pulse-fx" data-el="pulse"></div>
      <div class="v12-sub" data-el="sub"></div>
      <div class="v12-crane-bar" data-el="crane"></div>

      <div class="v12-outcome v12-hidden" data-el="outcome">
        <div class="v12-outcome-card">
          <small data-el="out-kicker">HAVEN VALLEY</small>
          <h2 data-el="out-title">SECURED</h2>
          <div class="v12-outcome-stats" data-el="out-stats"></div>
          <div style="display:flex;gap:8px;width:100%">
            <button type="button" class="v12-btn-primary" data-action="next-zone" style="flex:1">NEXT ZONE →</button>
            <button type="button" class="v12-btn-ghost" data-action="restart" style="flex:1">REPLAY</button>
          </div>
        </div>
      </div>
    `;
    container.appendChild(this.root);

    this.slotEls = {
      comp_a: this.root.querySelector('[data-hud-btn="comp_a"]')!,
      comp_b: this.root.querySelector('[data-hud-btn="comp_b"]')!,
      act: this.root.querySelector('[data-hud-btn="act"]')!,
      crouch: this.root.querySelector('[data-hud-btn="crouch"]')!,
      lens: this.root.querySelector('[data-hud-btn="lens"]')!,
      pause: this.root.querySelector('[data-hud-btn="pause"]')!,
      minimap: this.root.querySelector('[data-hud-btn="minimap"]')!,
    };
    this.compAPortrait = this.root.querySelector('[data-el="img-a"]')!;
    this.compBPortrait = this.root.querySelector('[data-el="img-b"]')!;
    this.compATag = this.root.querySelector('[data-el="tag-a"]')!;
    this.compBTag = this.root.querySelector('[data-el="tag-b"]')!;
    this.actBtn = this.slotEls.act as HTMLButtonElement;
    this.crouchBtn = this.slotEls.crouch as HTMLButtonElement;
    this.lensBtn = this.slotEls.lens as HTMLButtonElement;
    this.minimapCanvas = this.root.querySelector('[data-el="minimap"]')!;
    this.minimapCtx = this.minimapCanvas.getContext('2d');

    this.objTitle = this.root.querySelector('[data-el="obj"]')!;
    this.hitPips = this.root.querySelector('[data-el="pips"]')!;
    this.metaTag = this.root.querySelector('[data-el="meta"]')!;
    this.weaponChip = this.root.querySelector('[data-el="weapon"]')!;
    this.crossEl = this.root.querySelector('[data-el="cross"]')!;
    this.ringSvg = this.root.querySelector('[data-el="ring"]')!;
    this.ringArc = this.root.querySelector('[data-el="ring-arc"]')!;
    this.ringLabel = this.root.querySelector('[data-el="ring-label"]')!;
    this.coverTag = this.root.querySelector('[data-el="cover"]')!;
    this.alertArc = this.root.querySelector('[data-el="alert"]')!;
    this.hurtEl = this.root.querySelector('[data-el="hurt"]')!;
    this.pulseFxEl = this.root.querySelector('[data-el="pulse"]')!;
    this.subEl = this.root.querySelector('[data-el="sub"]')!;
    this.craneBar = this.root.querySelector('[data-el="crane"]')!;
    this.outcomeEl = this.root.querySelector('[data-el="outcome"]')!;
    this.outcomeKicker = this.root.querySelector('[data-el="out-kicker"]')!;
    this.outcomeTitle = this.root.querySelector('[data-el="out-title"]')!;
    this.outcomeStats = this.root.querySelector('[data-el="out-stats"]')!;
    this.nextZoneBtn = this.root.querySelector('[data-action="next-zone"]')!;

    this.applyLayout(this.layout);
    this.bindEvents(callbacks);
  }

  public applyLayout(layout: HudLayout): void {
    this.layout = cloneHudLayout(layout);
    for (const id of HUD_IDS) {
      const slot = this.layout[id];
      const el = this.slotEls[id];
      el.style.left = `${slot.xPct}%`;
      el.style.top = `${slot.yPct}%`;
      el.style.width = `${slot.sizePct}vh`;
      el.style.height = `${slot.sizePct}vh`;
    }
  }

  private bindEvents(cb: ValleyHUDCallbacks): void {
    const bindCompanion = (btn: HTMLElement, slot: 1 | 2) => {
      let timer = 0;
      let held = false;
      btn.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        held = false;
        timer = window.setTimeout(() => {
          held = true;
          cb.onCompanionHoldStart(slot);
        }, HOLD_MS);
      });
      const finish = (e: PointerEvent) => {
        e.stopPropagation();
        if (timer) {
          window.clearTimeout(timer);
          timer = 0;
        }
        cb.onCompanionRelease(slot, held);
        held = false;
      };
      btn.addEventListener('pointerup', finish);
      btn.addEventListener('pointercancel', finish);
    };
    bindCompanion(this.slotEls.comp_a, 1);
    bindCompanion(this.slotEls.comp_b, 2);

    this.actBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      cb.onContextAct();
    });

    // Crouch: tap toggles crouch, hold goes prone
    let proneTimer = 0;
    let wentProne = false;
    this.crouchBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      wentProne = false;
      proneTimer = window.setTimeout(() => {
        wentProne = true;
        cb.onSetProne(true);
      }, PRONE_MS);
    });
    const endCrouch = (e: PointerEvent) => {
      e.stopPropagation();
      if (proneTimer) {
        window.clearTimeout(proneTimer);
        proneTimer = 0;
      }
      if (!wentProne) cb.onToggleCrouch();
    };
    this.crouchBtn.addEventListener('pointerup', endCrouch);
    this.crouchBtn.addEventListener('pointercancel', endCrouch);

    this.lensBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      cb.onToggleLens();
    });
    this.slotEls.pause.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      cb.onOpenMap();
    });
    this.slotEls.minimap.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      cb.onOpenMap();
    });
    this.weaponChip.addEventListener('click', (e) => {
      e.stopPropagation();
      cb.onCycleWeapon();
    });
    this.outcomeEl.querySelector('[data-action="restart"]')!.addEventListener('click', cb.onRestart);
    this.nextZoneBtn.addEventListener('click', () => {
      if (cb.onNextZone) cb.onNextZone();
      else cb.onOpenMap();
    });
  }

  public show(): void {
    this.root.classList.remove('v12-hidden');
  }

  public hide(): void {
    this.root.classList.add('v12-hidden');
  }

  public update(st: ValleyHUDState): void {
    // Companion slots
    const [a, b] = st.companions;
    if (this.lastPortraitA !== a.portrait) {
      this.compAPortrait.src = a.portrait;
      this.lastPortraitA = a.portrait;
    }
    if (this.lastPortraitB !== b.portrait) {
      this.compBPortrait.src = b.portrait;
      this.lastPortraitB = b.portrait;
    }
    this.compATag.textContent = a.statusTag;
    this.compBTag.textContent = b.statusTag;
    this.slotEls.comp_a.classList.toggle('sync', a.syncArmed);
    this.slotEls.comp_a.classList.toggle('down', !a.alive);
    this.slotEls.comp_b.classList.toggle('sync', b.syncArmed);
    this.slotEls.comp_b.classList.toggle('down', !b.alive);

    // Act button (look only — NEVER position or size!)
    this.actBtn.textContent = st.actLabel;
    this.actBtn.classList.toggle('ready', st.actEnabled && st.actKind !== 'sync_bite' && st.actKind !== 'climb');
    this.actBtn.classList.toggle('hot', st.actKind === 'sync_bite' || st.actKind === 'climb' || (st.adsActive && st.headLocked));

    // Crouch / Prone look
    this.crouchBtn.textContent = st.stance === 'prone' ? 'PRONE' : st.stance === 'crouch' ? 'LOW' : 'STD';
    this.crouchBtn.classList.toggle('active', st.stance !== 'stand');
    this.crouchBtn.classList.toggle('lean', st.coverLeanActive);

    // Lens / ADS look
    this.lensBtn.textContent = st.lensLabel;
    this.lensBtn.classList.toggle('active', st.adsActive || st.pulseActive);

    // Objective + 3–4 hit pips + light exposure + supply balance
    this.objTitle.textContent = st.objective;
    let pipsHtml = '';
    for (let i = 0; i < st.maxHits; i++) {
      pipsHtml += `<div class="v12-pip${i >= st.maxHits - st.hits ? ' lost' : ''}"></div>`;
    }
    this.hitPips.innerHTML = pipsHtml;
    const expLabel = st.shine < 0.36 ? 'SHADE' : st.shine < 0.68 ? 'DIM' : 'LIT';
    this.metaTag.textContent = `${expLabel} · ${st.guardsAlive}/${st.guardsTotal} · ${st.supply} SUP`;

    // Weapon / Gadget chip
    const wName = st.weapon === 'none' ? 'CLAWS' : st.weapon.toUpperCase();
    const showAmmo = st.weapon === 'pistol' || st.weapon === 'rifle' || st.weapon === 'stone' || st.weapon === 'c4';
    const wAmmo = showAmmo ? `<em>${st.ammo}</em>` : '';
    const inst = st.instinctUnlocked && (st.weapon === 'pistol' || st.weapon === 'rifle') ? ' · INS' : '';
    this.weaponChip.innerHTML = `${wName}${wAmmo}${inst}`;

    // Crosshair + Instinct Head-Lock + 1.4s Bite arc
    this.crossEl.classList.toggle('ads', st.adsActive);
    this.crossEl.classList.toggle('locked', st.headLocked);
    const showRing = st.biteActive || (st.adsActive && st.instinctUnlocked && st.headLockProgress > 0.05);
    this.ringSvg.classList.toggle('show', showRing);
    this.ringLabel.classList.toggle('show', showRing);
    if (showRing) {
      const p = st.biteActive ? st.biteProgress : st.headLockProgress;
      this.ringArc.setAttribute('stroke-dashoffset', String(150.8 * (1 - p)));
      this.ringLabel.textContent = st.biteActive ? 'BITE' : 'INSTINCT';
    }
    this.coverTag.classList.toggle('show', st.coverLeanActive || (st.coverNear && !st.adsActive));
    this.coverTag.textContent = st.coverLeanActive ? 'LEAN' : 'COVER';

    // Directional alert arc
    this.alertArc.classList.toggle('show', st.alertVisible);
    this.alertArc.classList.toggle('hot', st.suspicionMax >= 0.95);
    if (st.alertVisible) {
      this.alertArc.style.transform = `rotate(${(st.alertYawRelRad * 180) / Math.PI}deg)`;
    }

    // Hurt & Acoustic Pulse vignettes
    this.hurtEl.style.opacity = String(Math.max(st.hurtFlash * 0.85, st.hits >= st.maxHits - 1 ? 0.35 : 0));
    this.pulseFxEl.classList.toggle('on', st.pulseActive);

    // Subtitle
    this.subEl.innerHTML = st.subtitle ? `<b>${st.subtitleSpeaker}</b>${st.subtitle}` : '';

    // Hold-A / Hold-B Crane bar
    const inCrane = st.mode === 'crane_hold' && st.craneSlot !== null;
    this.craneBar.classList.toggle('show', inCrane);
    if (inCrane) {
      const nm = st.craneSlot === 1 ? a.name : b.name;
      this.craneBar.textContent = st.craneTargetLabel
        ? `${nm} → ${st.craneTargetLabel} · RELEASE TO SEND`
        : `${nm} · DRAG TO TARGET`;
    }

    // Outcome overlay
    const showOut = st.mode === 'victory' || st.mode === 'defeat';
    this.outcomeEl.classList.toggle('v12-hidden', !showOut);
    if (showOut) {
      this.outcomeKicker.textContent = st.zoneTitle;
      this.outcomeTitle.textContent = st.mode === 'victory' ? 'SECURED' : 'DOWN';
      this.nextZoneBtn.classList.toggle('v12-hidden', st.mode !== 'victory');
      this.outcomeStats.innerHTML = `
        <div><span>GUARDS</span>${st.guardsTotal - st.guardsAlive}/${st.guardsTotal}</div>
        <div><span>PULLED</span>${st.pulledCount}</div>
        <div><span>SUPPLY</span>${st.supply}</div>
      `;
    }

    // Throttled minimap render (15 Hz)
    const now = performance.now();
    if (now - this.lastMiniDraw > 65) {
      this.lastMiniDraw = now;
      this.drawMinimap(st);
    }
  }

  private drawMinimap(st: ValleyHUDState): void {
    const ctx = this.minimapCtx;
    if (!ctx) return;
    const S = 128;
    ctx.clearRect(0, 0, S, S);
    ctx.fillStyle = '#0f1012';
    ctx.fillRect(0, 0, S, S);

    const scale = 1.95;
    const cx = S / 2;
    const cy = S / 2;
    const toX = (wx: number) => cx + (wx - st.playerX) * scale;
    const toY = (wz: number) => cy + (wz - st.playerZ) * scale;

    // Dynamic zone buildings & yard outlines
    ctx.strokeStyle = 'rgba(239,232,216,0.38)';
    ctx.lineWidth = 1.3;
    for (const r of st.mapOutlineRects) {
      ctx.fillStyle = r.fill ?? '#1b1d20';
      ctx.fillRect(toX(r.x0), toY(r.z0), (r.x1 - r.x0) * scale, (r.z1 - r.z0) * scale);
      ctx.strokeRect(toX(r.x0), toY(r.z0), (r.x1 - r.x0) * scale, (r.z1 - r.z0) * scale);
    }

    // Climbable windows (subtle newsprint/cyan pips)
    for (const w of st.radarWindows) {
      if (w.kind !== 'window') continue;
      ctx.fillStyle = w.broken ? 'rgba(239,232,216,0.45)' : '#66b8de';
      ctx.fillRect(toX(w.x) - 2, toY(w.z) - 2, 4, 4);
    }

    // Gear markers (selective crimson for primary objectives & rescues!)
    for (const g of st.radarGear) {
      if (g.used) continue;
      ctx.fillStyle = g.kind === 'radio' || g.kind === 'hero_rescue' || g.kind === 'c4_pickup' ? '#d93829' : '#66b8de';
      ctx.fillRect(toX(g.x) - 2.5, toY(g.z) - 2.5, 5, 5);
    }

    // Guards
    for (const g of st.radarGuards) {
      if (!g.alive) continue;
      const d = Math.hypot(g.x - st.playerX, g.z - st.playerZ);
      if (!g.pulsed && g.state !== 'fight' && d > 13) continue;
      ctx.fillStyle = g.state === 'fight' || g.pulsed ? '#d93829' : 'rgba(239,232,216,0.85)';
      ctx.beginPath();
      ctx.arc(toX(g.x), toY(g.z), 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Companions A & B
    for (const c of st.companions) {
      if (!c.alive) continue;
      ctx.fillStyle = c.slot === 1 ? '#e86a24' : '#66b8de';
      ctx.beginPath();
      ctx.arc(toX(c.x), toY(c.z), 3.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player cone
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-st.playerYawRad + Math.PI);
    ctx.fillStyle = 'rgba(239,232,216,0.18)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-10, -24);
    ctx.lineTo(10, -24);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#efe8d8';
    ctx.beginPath();
    ctx.moveTo(0, -5);
    ctx.lineTo(-4, 4);
    ctx.lineTo(4, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
