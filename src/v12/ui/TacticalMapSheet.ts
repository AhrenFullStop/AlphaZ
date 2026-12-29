import { HERO_ROLE_STATS, type HeroClassId } from '../sim/CompanionAI';
import type { ValleyHUDState } from '../engine/ValleySession';
import type { SkyMood } from '../assets/AssetLoader';

export interface TacticalMapCallbacks {
  onClose: () => void;
  onAssignTarget: (slot: 1 | 2, targetId: string) => void;
  onSwapCompanion: (slot: 1 | 2, cls: HeroClassId) => void;
  onToggleMood: (mood: SkyMood) => void;
  onOpenCoop: () => void;
  onOpenCustomizer: () => void;
  onToggleSound: () => void;
  onRestart: () => void;
}

const ALL_CLASSES: HeroClassId[] = ['normie', 'brute', 'crawler', 'skittish', 'kamikaze'];

export class TacticalMapSheet {
  private readonly root: HTMLDivElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly objEl: HTMLHeadingElement;
  private readonly slotABtn: HTMLButtonElement;
  private readonly slotBBtn: HTMLButtonElement;
  private readonly packGrid: HTMLDivElement;
  private readonly moodBtn: HTMLButtonElement;
  private readonly soundBtn: HTMLButtonElement;

  private activeSlot: 1 | 2 = 1;
  private lastState: ValleyHUDState | null = null;
  private soundOn = true;
  private visible = false;

  private readonly bounds = { x0: -38, x1: 36, z0: -26, z1: 68 };

  constructor(container: HTMLElement, private readonly cb: TacticalMapCallbacks) {
    this.root = document.createElement('div');
    this.root.className = 'v12-sheet v12-hidden';
    this.root.innerHTML = `
      <div class="v12-map-wrap">
        <canvas data-el="map"></canvas>
        <div class="v12-map-hint">Tap guard, fence, car alarm, or generator to assign selected companion</div>
      </div>
      <div class="v12-side">
        <h2 data-el="obj">HAVEN ROAD</h2>
        <div class="v12-side-label">Command Slot</div>
        <div class="v12-slot-toggle">
          <button type="button" data-slot="1" class="sel-a">A · BRUCE</button>
          <button type="button" data-slot="2">B · TWITCH</button>
        </div>
        <div class="v12-side-label">Pack Loadout (2 Active)</div>
        <div class="v12-pack-grid" data-el="pack"></div>
        <div class="v12-side-actions">
          <button type="button" class="v12-side-btn" data-act="mood"><span>TIME</span><b data-el="mood-lbl">DAWN</b></button>
          <button type="button" class="v12-side-btn" data-act="coop"><span>CO-OP RADIO</span><b>2P</b></button>
          <button type="button" class="v12-side-btn" data-act="buttons"><span>MOVE BUTTONS</span><b>HUD</b></button>
          <button type="button" class="v12-side-btn" data-act="sound"><span>AUDIO</span><b data-el="snd-lbl">ON</b></button>
          <button type="button" class="v12-side-btn" data-act="restart"><span>RESTART</span><b>↺</b></button>
          <button type="button" class="v12-side-btn primary" data-act="close">RESUME</button>
        </div>
      </div>
    `;
    container.appendChild(this.root);

    this.canvas = this.root.querySelector('[data-el="map"]')!;
    this.ctx = this.canvas.getContext('2d');
    this.objEl = this.root.querySelector('[data-el="obj"]')!;
    this.slotABtn = this.root.querySelector('[data-slot="1"]')!;
    this.slotBBtn = this.root.querySelector('[data-slot="2"]')!;
    this.packGrid = this.root.querySelector('[data-el="pack"]')!;
    this.moodBtn = this.root.querySelector('[data-act="mood"]')!;
    this.soundBtn = this.root.querySelector('[data-act="sound"]')!;

    this.slotABtn.addEventListener('click', () => {
      this.activeSlot = 1;
      this.refreshSidebar();
    });
    this.slotBBtn.addEventListener('click', () => {
      this.activeSlot = 2;
      this.refreshSidebar();
    });
    this.moodBtn.addEventListener('click', () => {
      const next: SkyMood = this.lastState?.mood === 'dawn' ? 'night' : 'dawn';
      this.cb.onToggleMood(next);
    });
    this.root.querySelector('[data-act="coop"]')!.addEventListener('click', this.cb.onOpenCoop);
    this.root.querySelector('[data-act="buttons"]')!.addEventListener('click', this.cb.onOpenCustomizer);
    this.soundBtn.addEventListener('click', () => {
      this.soundOn = !this.soundOn;
      this.root.querySelector('[data-el="snd-lbl"]')!.textContent = this.soundOn ? 'ON' : 'OFF';
      this.cb.onToggleSound();
    });
    this.root.querySelector('[data-act="restart"]')!.addEventListener('click', this.cb.onRestart);
    this.root.querySelector('[data-act="close"]')!.addEventListener('click', this.cb.onClose);

    this.canvas.addEventListener('pointerdown', (e) => this.handleCanvasTap(e));
    this.buildPackGrid();
  }

  private buildPackGrid(): void {
    this.packGrid.innerHTML = '';
    for (const cls of ALL_CLASSES) {
      const st = HERO_ROLE_STATS[cls];
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'v12-pack-pick';
      b.dataset.cls = cls;
      b.title = st.name;
      b.innerHTML = `<img src="${st.portrait}" alt="${st.name}" />`;
      b.addEventListener('click', () => {
        this.cb.onSwapCompanion(this.activeSlot, cls);
      });
      this.packGrid.appendChild(b);
    }
  }

  public show(st: ValleyHUDState): void {
    this.visible = true;
    this.lastState = st;
    this.root.classList.remove('v12-hidden');
    this.refreshSidebar();
    this.draw();
  }

  public hide(): void {
    this.visible = false;
    this.root.classList.add('v12-hidden');
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public update(st: ValleyHUDState): void {
    this.lastState = st;
    if (!this.visible) return;
    this.refreshSidebar();
    this.draw();
  }

  private refreshSidebar(): void {
    const st = this.lastState;
    if (!st) return;
    this.objEl.textContent = st.objective;
    this.slotABtn.textContent = `A · ${st.companions[0].name}`;
    this.slotBBtn.textContent = `B · ${st.companions[1].name}`;
    this.slotABtn.classList.toggle('sel-a', this.activeSlot === 1);
    this.slotBBtn.classList.toggle('sel-b', this.activeSlot === 2);
    this.root.querySelector('[data-el="mood-lbl"]')!.textContent = st.mood.toUpperCase();

    this.packGrid.querySelectorAll<HTMLButtonElement>('.v12-pack-pick').forEach((el) => {
      el.classList.toggle('is-a', el.dataset.cls === st.companions[0].cls);
      el.classList.toggle('is-b', el.dataset.cls === st.companions[1].cls);
    });
  }

  private mapTransform(w: number, h: number) {
    const bw = this.bounds.x1 - this.bounds.x0;
    const bh = this.bounds.z1 - this.bounds.z0;
    const scale = Math.min((w - 32) / bw, (h - 32) / bh);
    const ox = (w - bw * scale) / 2 - this.bounds.x0 * scale;
    const oz = (h - bh * scale) / 2 - this.bounds.z0 * scale;
    return { scale, ox, oz };
  }

  private handleCanvasTap(e: PointerEvent): void {
    if (!this.lastState) return;
    const rect = this.canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const { scale, ox, oz } = this.mapTransform(rect.width, rect.height);
    const wx = (px - ox) / scale;
    const wz = (py - oz) / scale;

    let bestId: string | null = null;
    let bestD = 7.5;
    for (const g of this.lastState.radarGuards) {
      if (!g.alive || g.role === 'tower') continue;
      const d = Math.hypot(g.x - wx, g.z - wz);
      if (d < bestD) {
        bestD = d;
        bestId = g.id;
      }
    }
    for (const g of this.lastState.radarGear) {
      if (g.used) continue;
      const d = Math.hypot(g.x - wx, g.z - wz);
      if (d < bestD) {
        bestD = d;
        bestId = g.id;
      }
    }
    for (const d of this.lastState.radarDoors) {
      if (d.broken || d.open) continue;
      const dd = Math.hypot(d.x - wx, d.z - wz);
      if (dd < bestD) {
        bestD = dd;
        bestId = d.id;
      }
    }
    if (bestId) {
      this.cb.onAssignTarget(this.activeSlot, bestId);
    }
  }

  private draw(): void {
    const st = this.lastState;
    const ctx = this.ctx;
    if (!st || !ctx) return;

    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(100, Math.round(rect.width));
    const h = Math.max(100, Math.round(rect.height));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }

    const { scale, ox, oz } = this.mapTransform(w, h);
    const tx = (x: number) => ox + x * scale;
    const tz = (z: number) => oz + z * scale;

    ctx.fillStyle = '#0e110f';
    ctx.fillRect(0, 0, w, h);

    // Asphalt Haven Road
    ctx.strokeStyle = '#252926';
    ctx.lineWidth = 6 * scale;
    ctx.beginPath();
    ctx.moveTo(tx(6), tz(14));
    ctx.lineTo(tx(6), tz(65));
    ctx.stroke();

    // Compound yard & barracks
    ctx.fillStyle = '#181c19';
    ctx.fillRect(tx(-28), tz(-22), 54 * scale, 36 * scale);
    ctx.strokeStyle = 'rgba(228,220,203,0.45)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(tx(-28), tz(-22), 54 * scale, 36 * scale);
    ctx.fillStyle = '#222623';
    ctx.fillRect(tx(-22), tz(-18), 14 * scale, 12 * scale);
    ctx.strokeRect(tx(-22), tz(-18), 14 * scale, 12 * scale);

    ctx.font = '600 10px "IBM Plex Mono", monospace';
    ctx.fillStyle = 'rgba(228,220,203,0.45)';
    ctx.fillText('BARRACKS', tx(-21.2), tz(-19.5));
    ctx.fillText('COMPOUND', tx(-2), tz(2));
    ctx.fillText('ROADBLOCK', tx(12.5), tz(30.5));
    ctx.fillText('CAMP', tx(10.5), tz(58));

    // Weak doors / gates
    for (const d of st.radarDoors) {
      if (d.broken) continue;
      ctx.fillStyle = '#e2762b';
      ctx.fillRect(tx(d.x) - 5, tz(d.z) - 5, 10, 10);
    }

    // Sabotage gear with clean non-overlapping label placement
    for (const g of st.radarGear) {
      if (g.used) continue;
      ctx.fillStyle = g.kind === 'radio' ? '#e2762b' : '#8dbbdc';
      ctx.beginPath();
      ctx.arc(tx(g.x), tz(g.z), 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e4dccb';
      if (g.id === 'rifle_pickup') {
        ctx.fillText('RIFLE (4)', tx(g.x) + 8, tz(g.z) - 4);
      } else if (g.id === 'command_radio') {
        ctx.textAlign = 'right';
        ctx.fillText('RADIO', tx(g.x) - 8, tz(g.z) + 4);
        ctx.textAlign = 'left';
      } else if (g.id === 'car_alarm') {
        ctx.textAlign = 'right';
        ctx.fillText(g.label, tx(g.x) - 8, tz(g.z) + 3);
        ctx.textAlign = 'left';
      } else {
        ctx.fillText(g.label, tx(g.x) + 8, tz(g.z) + 3);
      }
    }

    // Guards
    for (const g of st.radarGuards) {
      if (!g.alive) continue;
      ctx.fillStyle = g.state === 'fight' ? '#ff4d36' : '#e2762b';
      ctx.beginPath();
      ctx.arc(tx(g.x), tz(g.z), 5.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Companions A & B
    for (const c of st.companions) {
      if (!c.alive) continue;
      ctx.fillStyle = c.slot === 1 ? '#e2762b' : '#8dbbdc';
      ctx.strokeStyle = '#e4dccb';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(tx(c.x), tz(c.z), 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#0d0e0d';
      ctx.fillText(c.slot === 1 ? 'A' : 'B', tx(c.x) - 3, tz(c.z) + 3.5);
    }

    // Player
    ctx.fillStyle = '#e4dccb';
    ctx.beginPath();
    ctx.arc(tx(st.playerX), tz(st.playerZ), 6, 0, Math.PI * 2);
    ctx.fill();
  }
}
