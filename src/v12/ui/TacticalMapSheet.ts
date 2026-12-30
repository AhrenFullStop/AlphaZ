import type { SkyMood } from '../assets/AssetLoader';
import type { ValleyHUDState } from '../engine/ValleySession';
import type { RenderStyleId } from '../render/StylizedPostFX';
import { HERO_ROLE_STATS, type HeroClassId } from '../sim/CompanionAI';
import {
  CAMPAIGN_ZONES,
  SKILL_CATALOG,
  campaignStore,
  type CampaignZoneId,
  type SkillUnlockId,
} from '../state/CampaignStore';

export type DossierTab = 'map' | 'campaign' | 'skills';

export interface TacticalMapCallbacks {
  onClose: () => void;
  onAssignTarget: (slot: 1 | 2, targetId: string) => void;
  onSwapCompanion: (slot: 1 | 2, cls: HeroClassId) => void;
  onSelectZone: (zoneId: CampaignZoneId) => void;
  onBuySkill: (skill: SkillUnlockId) => void;
  onUpgradeHero: (cls: HeroClassId) => void;
  onCycleRenderStyle: () => RenderStyleId;
  onToggleMood: (mood: SkyMood) => void;
  onOpenCoop: () => void;
  onOpenCustomizer: () => void;
  onToggleSound: () => void;
  onRestart: () => void;
}

const ALL_CLASSES: HeroClassId[] = ['brute', 'skittish', 'crawler', 'normie', 'kamikaze'];

const STYLE_LABELS: Record<RenderStyleId, string> = {
  graphic_noir: 'NOIR',
  painterly: 'PAINT',
  pulp_cel: 'CEL',
  analog_tape: 'TAPE',
  crimson_dusk: 'DUSK',
  none: 'RAW',
};

export class TacticalMapSheet {
  private readonly root: HTMLDivElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly mapPane: HTMLDivElement;
  private readonly campaignPane: HTMLDivElement;
  private readonly skillsPane: HTMLDivElement;
  private readonly objEl: HTMLHeadingElement;
  private readonly supplyEl: HTMLSpanElement;
  private readonly slotABtn: HTMLButtonElement;
  private readonly slotBBtn: HTMLButtonElement;
  private readonly packGrid: HTMLDivElement;
  private readonly moodBtn: HTMLButtonElement;
  private readonly styleBtn: HTMLButtonElement;
  private readonly soundBtn: HTMLButtonElement;

  private activeTab: DossierTab = 'map';
  private activeSlot: 1 | 2 = 1;
  private lastState: ValleyHUDState | null = null;
  private soundOn = true;
  private visible = false;

  constructor(container: HTMLElement, private readonly cb: TacticalMapCallbacks) {
    this.root = document.createElement('div');
    this.root.className = 'v12-sheet v12-hidden';
    this.root.innerHTML = `
      <div class="v12-dossier-left">
        <div class="v12-dossier-tabs">
          <button type="button" data-tab="map" class="active">TACTICAL MAP</button>
          <button type="button" data-tab="campaign">6 ZONES</button>
          <button type="button" data-tab="skills">SKILLS &amp; PACK</button>
          <span class="v12-supply-pill" data-el="supply">25 SUP</span>
        </div>

        <div class="v12-map-wrap" data-pane="map">
          <canvas data-el="map"></canvas>
          <div class="v12-map-hint">Tap guard, fence, alarm, or generator to order selected companion · Blue ticks = climbable windows</div>
        </div>

        <div class="v12-pane-scroll v12-hidden" data-pane="campaign"></div>
        <div class="v12-pane-scroll v12-hidden" data-pane="skills"></div>
      </div>

      <div class="v12-side">
        <h2 data-el="obj">CONTAINMENT WING</h2>
        <div class="v12-side-label">Command Slot</div>
        <div class="v12-slot-toggle">
          <button type="button" data-slot="1" class="sel-a">A · BRUCE</button>
          <button type="button" data-slot="2">B · TWITCH</button>
        </div>
        <div class="v12-side-label">Active Pack (2 Slots)</div>
        <div class="v12-pack-grid" data-el="pack"></div>
        <div class="v12-side-actions">
          <button type="button" class="v12-side-btn" data-act="style"><span>RENDER</span><b data-el="style-lbl">NOIR</b></button>
          <button type="button" class="v12-side-btn" data-act="mood"><span>TIME</span><b data-el="mood-lbl">DAWN</b></button>
          <button type="button" class="v12-side-btn" data-act="coop"><span>CO-OP</span><b>2P</b></button>
          <button type="button" class="v12-side-btn" data-act="buttons"><span>HUD</span><b>MOVE</b></button>
          <button type="button" class="v12-side-btn" data-act="sound"><span>AUDIO</span><b data-el="snd-lbl">ON</b></button>
          <button type="button" class="v12-side-btn" data-act="restart"><span>RESTART</span><b>↺</b></button>
          <button type="button" class="v12-side-btn primary" data-act="close">RESUME</button>
        </div>
      </div>
    `;
    container.appendChild(this.root);

    this.canvas = this.root.querySelector('[data-el="map"]')!;
    this.ctx = this.canvas.getContext('2d');
    this.mapPane = this.root.querySelector('[data-pane="map"]')!;
    this.campaignPane = this.root.querySelector('[data-pane="campaign"]')!;
    this.skillsPane = this.root.querySelector('[data-pane="skills"]')!;
    this.objEl = this.root.querySelector('[data-el="obj"]')!;
    this.supplyEl = this.root.querySelector('[data-el="supply"]')!;
    this.slotABtn = this.root.querySelector('[data-slot="1"]')!;
    this.slotBBtn = this.root.querySelector('[data-slot="2"]')!;
    this.packGrid = this.root.querySelector('[data-el="pack"]')!;
    this.moodBtn = this.root.querySelector('[data-act="mood"]')!;
    this.styleBtn = this.root.querySelector('[data-act="style"]')!;
    this.soundBtn = this.root.querySelector('[data-act="sound"]')!;

    this.root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setTab(btn.dataset.tab as DossierTab);
      });
    });

    this.slotABtn.addEventListener('click', () => {
      this.activeSlot = 1;
      this.refreshSidebar();
    });
    this.slotBBtn.addEventListener('click', () => {
      this.activeSlot = 2;
      this.refreshSidebar();
    });
    this.styleBtn.addEventListener('click', () => {
      const next = this.cb.onCycleRenderStyle();
      this.root.querySelector('[data-el="style-lbl"]')!.textContent = STYLE_LABELS[next] ?? 'NOIR';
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

  public setTab(tab: DossierTab): void {
    this.activeTab = tab;
    this.root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === tab);
    });
    this.mapPane.classList.toggle('v12-hidden', tab !== 'map');
    this.campaignPane.classList.toggle('v12-hidden', tab !== 'campaign');
    this.skillsPane.classList.toggle('v12-hidden', tab !== 'skills');
    if (tab === 'map') this.draw();
    else if (tab === 'campaign') this.renderCampaignTab();
    else this.renderSkillsTab();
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
        if (!campaignStore.getState().unlockedHeroes.includes(cls)) return;
        this.cb.onSwapCompanion(this.activeSlot, cls);
      });
      this.packGrid.appendChild(b);
    }
  }

  public show(st: ValleyHUDState, tab: DossierTab = 'map'): void {
    this.visible = true;
    this.lastState = st;
    this.root.classList.remove('v12-hidden');
    this.setTab(tab);
    this.refreshSidebar();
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
    if (this.activeTab === 'map') this.draw();
  }

  private refreshSidebar(): void {
    const st = this.lastState;
    const save = campaignStore.getState();
    this.supplyEl.textContent = `${save.supply} SUP`;
    this.root.querySelector('[data-el="style-lbl"]')!.textContent = STYLE_LABELS[save.renderStyle] ?? 'NOIR';
    if (!st) return;

    this.objEl.textContent = st.zoneTitle;
    this.slotABtn.textContent = `A · ${st.companions[0].name}`;
    this.slotBBtn.textContent = `B · ${st.companions[1].name}`;
    this.slotABtn.classList.toggle('sel-a', this.activeSlot === 1);
    this.slotBBtn.classList.toggle('sel-b', this.activeSlot === 2);
    this.root.querySelector('[data-el="mood-lbl"]')!.textContent = st.mood.toUpperCase();

    this.packGrid.querySelectorAll<HTMLButtonElement>('.v12-pack-pick').forEach((el) => {
      const cls = el.dataset.cls as HeroClassId;
      const unlocked = save.unlockedHeroes.includes(cls);
      el.classList.toggle('locked', !unlocked);
      el.classList.toggle('is-a', st.companions[0].alive && cls === st.companions[0].cls);
      el.classList.toggle('is-b', st.companions[1].alive && cls === st.companions[1].cls);
    });
  }

  private renderCampaignTab(): void {
    const save = campaignStore.getState();
    const curId = this.lastState?.zoneId ?? save.activeZoneId;
    this.campaignPane.innerHTML = `<div class="v12-zone-grid">${CAMPAIGN_ZONES.map((z) => {
      const unlocked = save.unlockedZones.includes(z.id);
      const captured = save.capturedZones.includes(z.id);
      const active = z.id === curId;
      const tag = captured ? 'SECURED' : active ? 'ACTIVE' : unlocked ? 'OPEN' : 'LOCKED';
      const rescue = z.rescueHero ? HERO_ROLE_STATS[z.rescueHero].name : '';
      return `
        <div class="v12-zone-card${active ? ' active' : ''}${captured ? ' captured' : ''}${!unlocked ? ' locked' : ''}">
          <div class="v12-zone-top">
            <span class="v12-zone-num">0${z.order}</span>
            <span class="v12-zone-tag">${tag}</span>
          </div>
          <h3>${z.name}</h3>
          <p>${z.brief}</p>
          <div class="v12-zone-foot">
            <span>+${z.supplyReward} SUP${rescue ? ` · ${rescue}` : ''}</span>
            <button type="button" class="v12-mini-btn" data-deploy="${z.id}" ${unlocked ? '' : 'disabled'}>
              ${active ? 'CURRENT' : unlocked ? 'DEPLOY' : 'LOCKED'}
            </button>
          </div>
        </div>
      `;
    }).join('')}</div>`;

    this.campaignPane.querySelectorAll<HTMLButtonElement>('[data-deploy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.deploy as CampaignZoneId;
        if (!id || !campaignStore.getState().unlockedZones.includes(id)) return;
        this.cb.onSelectZone(id);
      });
    });
  }

  private renderSkillsTab(): void {
    const save = campaignStore.getState();
    const skillCards = SKILL_CATALOG.map((sk) => {
      const owned = save.unlockedSkills[sk.id];
      const canBuy = !owned && save.supply >= sk.cost;
      return `
        <div class="v12-skill-row${owned ? ' owned' : ''}">
          <div>
            <strong>${sk.name}</strong>
            <small>${sk.desc}</small>
          </div>
          <button type="button" class="v12-mini-btn${canBuy ? ' hot' : ''}" data-buy-skill="${sk.id}" ${owned || !canBuy ? 'disabled' : ''}>
            ${owned ? 'OWNED' : `${sk.cost} SUP`}
          </button>
        </div>
      `;
    }).join('');

    const heroCards = ALL_CLASSES.map((cls) => {
      const st = HERO_ROLE_STATS[cls];
      const unlocked = save.unlockedHeroes.includes(cls);
      const rank = save.heroRanks[cls] ?? 1;
      const cost = campaignStore.getUpgradeCost(cls);
      const canUp = unlocked && rank < 4 && save.supply >= cost;
      return `
        <div class="v12-skill-row${!unlocked ? ' locked' : ''}">
          <div style="display:flex;align-items:center;gap:8px">
            <img src="${st.portrait}" alt="${st.name}" class="v12-skill-ava" />
            <div>
              <strong>${st.name} · RANK ${'I'.repeat(rank)}</strong>
              <small>${unlocked ? `HP ${Math.round(st.maxHp * (1 + (rank - 1) * 0.2))} · SPD ${(st.speed * (1 + (rank - 1) * 0.1)).toFixed(1)}` : 'Rescue in campaign to unlock'}</small>
            </div>
          </div>
          <button type="button" class="v12-mini-btn${canUp ? ' hot' : ''}" data-up-hero="${cls}" ${!canUp ? 'disabled' : ''}>
            ${!unlocked ? 'LOCKED' : rank >= 4 ? 'MAX' : `UP · ${cost}`}
          </button>
        </div>
      `;
    }).join('');

    this.skillsPane.innerHTML = `
      <div class="v12-dossier-cols">
        <div>
          <div class="v12-side-label" style="margin-bottom:6px">COLE · SKILLS &amp; PERKS</div>
          ${skillCards}
        </div>
        <div>
          <div class="v12-side-label" style="margin-bottom:6px">PACK · HERO UPGRADES</div>
          ${heroCards}
        </div>
      </div>
    `;

    this.skillsPane.querySelectorAll<HTMLButtonElement>('[data-buy-skill]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onBuySkill(btn.dataset.buySkill as SkillUnlockId);
        this.refreshSidebar();
        this.renderSkillsTab();
      });
    });
    this.skillsPane.querySelectorAll<HTMLButtonElement>('[data-up-hero]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onUpgradeHero(btn.dataset.upHero as HeroClassId);
        this.refreshSidebar();
        this.renderSkillsTab();
      });
    });
  }

  private getMapBounds() {
    return this.lastState?.worldBounds ?? { x0: -38, x1: 36, z0: -26, z1: 68 };
  }

  private mapTransform(w: number, h: number) {
    const b = this.getMapBounds();
    const bw = b.x1 - b.x0;
    const bh = b.z1 - b.z0;
    const scale = Math.min((w - 28) / bw, (h - 28) / bh);
    const ox = (w - bw * scale) / 2 - b.x0 * scale;
    const oz = (h - bh * scale) / 2 - b.z0 * scale;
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

    ctx.fillStyle = '#0f1012';
    ctx.fillRect(0, 0, w, h);

    // Subtle noir drafting grid
    ctx.strokeStyle = 'rgba(239,232,216,0.05)';
    ctx.lineWidth = 1;
    for (let gx = -40; gx <= 40; gx += 10) {
      ctx.beginPath();
      ctx.moveTo(tx(gx), 0);
      ctx.lineTo(tx(gx), h);
      ctx.stroke();
    }
    for (let gz = -40; gz <= 70; gz += 10) {
      ctx.beginPath();
      ctx.moveTo(0, tz(gz));
      ctx.lineTo(w, tz(gz));
      ctx.stroke();
    }

    // Dynamic zone buildings & yard rectangles
    ctx.font = '600 9px "IBM Plex Mono", monospace';
    for (const r of st.mapOutlineRects) {
      ctx.fillStyle = r.fill ?? '#1b1d20';
      ctx.fillRect(tx(r.x0), tz(r.z0), (r.x1 - r.x0) * scale, (r.z1 - r.z0) * scale);
      ctx.strokeStyle = 'rgba(239,232,216,0.45)';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(tx(r.x0), tz(r.z0), (r.x1 - r.x0) * scale, (r.z1 - r.z0) * scale);
      if (r.label) {
        ctx.fillStyle = 'rgba(239,232,216,0.42)';
        ctx.fillText(r.label, tx(r.x0) + 4, tz(r.z0) + 11);
      }
    }

    // Climbable windows
    for (const win of st.radarWindows) {
      if (win.kind !== 'window') continue;
      ctx.fillStyle = win.broken ? 'rgba(239,232,216,0.4)' : '#66b8de';
      ctx.fillRect(tx(win.x) - 3, tz(win.z) - 3, 6, 6);
    }

    // Destructible fences & gate
    for (const d of st.radarDoors) {
      if (d.broken || d.open) continue;
      ctx.strokeStyle = '#d93829';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(tx(d.x), tz(d.z), 5.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Gear targets
    for (const g of st.radarGear) {
      if (g.used) continue;
      ctx.fillStyle = g.kind === 'radio' || g.kind === 'hero_rescue' || g.kind === 'c4_pickup' ? '#d93829' : '#66b8de';
      ctx.fillRect(tx(g.x) - 4, tz(g.z) - 4, 8, 8);
      ctx.fillStyle = '#efe8d8';
      ctx.fillText(g.label, tx(g.x) + 7, tz(g.z) + 3);
    }

    // Guards
    for (const g of st.radarGuards) {
      if (!g.alive) continue;
      ctx.fillStyle = g.state === 'fight' ? '#d93829' : '#efe8d8';
      ctx.beginPath();
      ctx.arc(tx(g.x), tz(g.z), 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Companions A & B
    for (const c of st.companions) {
      if (!c.alive) continue;
      ctx.fillStyle = c.slot === 1 ? '#e86a24' : '#66b8de';
      ctx.beginPath();
      ctx.arc(tx(c.x), tz(c.z), 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f1012';
      ctx.font = '700 9px "IBM Plex Mono", monospace';
      ctx.fillText(c.slot === 1 ? 'A' : 'B', tx(c.x) - 3, tz(c.z) + 3);
    }

    // Cole
    ctx.fillStyle = '#efe8d8';
    ctx.beginPath();
    ctx.arc(tx(st.playerX), tz(st.playerZ), 5, 0, Math.PI * 2);
    ctx.fill();
  }
}
