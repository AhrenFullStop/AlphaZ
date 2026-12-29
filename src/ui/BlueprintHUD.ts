import type {
  BlueprintHeroPinHUD,
  GoCode,
  LevelDef,
  MissionHUDState,
  ScannedIntelPin,
  Vec2,
  ZombieClass,
} from '../types';
import { CLASS_COLOR, CLASS_NAME, classIcon, iconSvg, type IconName } from './icons';

export interface BlueprintSelection {
  zombieClass: ZombieClass;
  goCode: GoCode;
  targetObstacleId?: string;
  targetPos?: Vec2;
}

export interface BlueprintHUDCallbacks {
  onBackToScout: () => void;
  onSelectionChange: (selection: BlueprintSelection) => void;
  onSelectIntelPin?: (pin: ScannedIntelPin) => void;
  onSetOrderSlot?: (orderId: string, slot: 'A' | 'B') => void;
  onRemoveOrder: (orderId: string) => void;
  onAutoPlan: () => void;
  onPreviewPlan: () => void;
  onExecuteHeist: () => void;
}

const CLASSES: ZombieClass[] = ['normie', 'crawler', 'skittish', 'brute', 'kamikaze'];

function pinIconFor(kind: ScannedIntelPin['kind']): IconName {
  switch (kind) {
    case 'alarm':
      return 'alarm';
    case 'armory':
      return 'armory';
    case 'weak_wall':
      return 'weak_wall';
    case 'gate':
      return 'gate';
    case 'vent':
      return 'vent';
    case 'generator':
      return 'sabotage';
    case 'propane':
      return 'propane';
    case 'campfire':
      return 'campfire';
    case 'ladder':
      return 'ladder';
    case 'sniper':
      return 'sniper';
    case 'nemesis':
    default:
      return 'skull';
  }
}

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * ALPHA Z 7.0 — Interactive Hero-Avatar Blueprint Planner (Strictly Slot A / Slot B — ZERO NOW!).
 * Shows live projected Hero Avatar Pins directly on the 3D outpost map with dashed route lines
 * to their objectives. Tap a Hero Avatar (or A/B card) to select them, tap any objective pin or
 * inside point to set their goal, tap the perimeter to reposition their drop, or 1-tap A/B to swap!
 */
export class BlueprintHUD {
  private readonly container: HTMLElement;
  private readonly callbacks: BlueprintHUDCallbacks;
  private readonly intelLayer: HTMLDivElement;
  private readonly avatarLayer: HTMLDivElement;
  private readonly root: HTMLDivElement;

  private readonly pinNodes = new Map<string, HTMLButtonElement>();
  private readonly pinData = new Map<string, ScannedIntelPin>();

  private lastState: MissionHUDState | null = null;
  private lastChromeHash = '';
  private visible = false;

  private selection: BlueprintSelection = {
    zombieClass: 'normie',
    goCode: 'A',
  };

  constructor(container: HTMLElement, callbacks: BlueprintHUDCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.intelLayer = document.createElement('div');
    this.intelLayer.className = 'az-intel-layer az-hidden';

    this.avatarLayer = document.createElement('div');
    this.avatarLayer.className = 'az-bp-avatar-layer az-hidden';

    this.root = document.createElement('div');
    this.root.className = 'az-bp-root az-hidden';

    this.container.appendChild(this.intelLayer);
    this.container.appendChild(this.avatarLayer);
    this.container.appendChild(this.root);
  }

  public show(_level: LevelDef, state: MissionHUDState): void {
    this.lastState = state;
    this.visible = true;
    this.selection.targetObstacleId = undefined;
    this.selection.targetPos = undefined;

    this.ensureHeroSelected(state);
    this.callbacks.onSelectionChange({ ...this.selection });

    this.lastChromeHash = '';
    this.syncIntelPins(state.scannedPins);
    this.syncHeroAvatars(state.blueprintHeroPins ?? []);
    this.renderChrome(state);

    this.intelLayer.classList.remove('az-hidden');
    this.avatarLayer.classList.remove('az-hidden');
    this.root.classList.remove('az-hidden');
  }

  public update(state: MissionHUDState): void {
    this.lastState = state;
    if (!this.visible) return;

    if (state.phase !== 'blueprint') {
      this.hide();
      return;
    }

    if (this.ensureHeroSelected(state)) {
      this.callbacks.onSelectionChange({ ...this.selection });
    }

    this.syncIntelPins(state.scannedPins);
    this.syncHeroAvatars(state.blueprintHeroPins ?? []);

    const hash = this.computeChromeHash(state);
    if (hash !== this.lastChromeHash) {
      this.lastChromeHash = hash;
      this.renderChrome(state);
    }
  }

  public getSelection(): BlueprintSelection {
    return { ...this.selection };
  }

  public clearTarget(): void {
    this.selection.targetObstacleId = undefined;
    this.selection.targetPos = undefined;
    this.callbacks.onSelectionChange({ ...this.selection });
  }

  public hide(): void {
    this.visible = false;
    this.intelLayer.classList.add('az-hidden');
    this.avatarLayer.classList.add('az-hidden');
    this.root.classList.add('az-hidden');
  }

  public dispose(): void {
    this.pinNodes.clear();
    this.pinData.clear();
    this.intelLayer.remove();
    this.avatarLayer.remove();
    this.root.remove();
  }

  private ensureHeroSelected(state: MissionHUDState): boolean {
    const deployed = CLASSES.filter(
      (cls) => (state.stagedUnassigned[cls] ?? 0) > 0 || state.orders.some((o) => o.zombieClass === cls)
    );
    if (deployed.length === 0) return false;
    if (!deployed.includes(this.selection.zombieClass)) {
      this.selection.zombieClass = deployed[0];
      const ord = state.orders.find((o) => o.zombieClass === this.selection.zombieClass);
      this.selection.goCode = ord?.goCode === 'B' ? 'B' : 'A';
      return true;
    }
    const ord = state.orders.find((o) => o.zombieClass === this.selection.zombieClass);
    if (ord) {
      const slot: 'A' | 'B' = ord.goCode === 'B' ? 'B' : 'A';
      if (this.selection.goCode !== slot) {
        this.selection.goCode = slot;
        return true;
      }
    }
    return false;
  }

  private syncHeroAvatars(pins: BlueprintHeroPinHUD[]): void {
    if (pins.length === 0) {
      if (this.avatarLayer.childElementCount > 0) this.avatarLayer.innerHTML = '';
      return;
    }

    const linesSvg = pins
      .map((p) => {
        const selected = this.selection.zombieClass === p.zombieClass;
        const slotColor = p.slot === 'A' ? '#38bdf8' : '#f59e0b';
        return `<line x1="${(p.dropScreenX * 100).toFixed(2)}%" y1="${(p.dropScreenY * 100).toFixed(2)}%" x2="${(p.targetScreenX * 100).toFixed(2)}%" y2="${(p.targetScreenY * 100).toFixed(2)}%" stroke="${slotColor}" stroke-width="${selected ? 3 : 2}" stroke-dasharray="6 4" stroke-opacity="${selected ? 0.95 : 0.7}" />`;
      })
      .join('');

    const avatarsHtml = pins
      .map((p) => {
        const selected = this.selection.zombieClass === p.zombieClass;
        const slotColor = p.slot === 'A' ? '#38bdf8' : '#f59e0b';
        return `
          <button
            type="button"
            class="az-bp-avatar ${selected ? 'az-selected' : ''}"
            data-bp-avatar="${p.zombieClass}"
            style="left:${(p.dropScreenX * 100).toFixed(2)}%;top:${(p.dropScreenY * 100).toFixed(2)}%;--av-c:${slotColor};--slot-c:${slotColor};"
            title="Select ${esc(p.callsign)} (Slot ${p.slot})"
          >
            <span class="az-bp-av-slot">${p.slot}</span>
            <span class="az-bp-av-ico">${classIcon(p.zombieClass, 18)}</span>
            <span class="az-bp-av-name">${esc(p.callsign)}</span>
          </button>
          <div
            class="az-bp-target-dot ${selected ? 'az-selected' : ''}"
            style="left:${(p.targetScreenX * 100).toFixed(2)}%;top:${(p.targetScreenY * 100).toFixed(2)}%;--av-c:${slotColor};"
          >
            <span>${esc(p.targetLabel ?? 'TARGET')}</span>
          </div>
        `;
      })
      .join('');

    this.avatarLayer.innerHTML = `<svg class="az-bp-lines-svg" width="100%" height="100%" aria-hidden="true">${linesSvg}</svg>${avatarsHtml}`;

    this.avatarLayer.querySelectorAll<HTMLButtonElement>('[data-bp-avatar]').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => e.stopPropagation());
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const cls = btn.dataset.bpAvatar as ZombieClass;
        if (!cls) return;
        this.selection.zombieClass = cls;
        const ord = this.lastState?.orders.find((o) => o.zombieClass === cls);
        this.selection.goCode = ord?.goCode === 'B' ? 'B' : 'A';
        this.callbacks.onSelectionChange({ ...this.selection });
        this.lastChromeHash = '';
        if (this.lastState) {
          this.syncHeroAvatars(this.lastState.blueprintHeroPins ?? []);
          this.renderChrome(this.lastState);
        }
      });
    });
  }

  private syncIntelPins(pins: ScannedIntelPin[]): void {
    const seen = new Set<string>();
    const layout: Array<{ pin: ScannedIntelPin; x: number; y: number }> = [];

    for (const pin of pins) {
      seen.add(pin.id);
      this.pinData.set(pin.id, pin);
      const offscreen =
        pin.screenX < -0.05 || pin.screenX > 1.05 || pin.screenY < -0.05 || pin.screenY > 1.05;
      if (!offscreen) {
        layout.push({
          pin,
          x: Math.max(0.08, Math.min(0.92, pin.screenX)),
          y: Math.max(0.14, Math.min(0.72, pin.screenY)),
        });
      }
    }

    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < layout.length; i++) {
        for (let j = i + 1; j < layout.length; j++) {
          const a = layout[i];
          const b = layout[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          if (Math.abs(dx) < 0.14 && Math.abs(dy) < 0.08) {
            const pushY = (0.08 - Math.abs(dy)) * 0.55;
            const signY = dy >= 0 ? 1 : -1;
            a.y = Math.max(0.14, Math.min(0.72, a.y - signY * pushY));
            b.y = Math.max(0.14, Math.min(0.72, b.y + signY * pushY));
          }
        }
      }
    }

    const posMap = new Map(layout.map((l) => [l.pin.id, l]));
    const selectedOrder = this.lastState?.orders.find((o) => o.zombieClass === this.selection.zombieClass);

    for (const pin of pins) {
      let btn = this.pinNodes.get(pin.id);
      if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.intelId = pin.id;
        btn.innerHTML = `${iconSvg(pinIconFor(pin.kind), 12)}<span>${esc(pin.label)}</span>`;
        btn.addEventListener('pointerdown', (e) => e.stopPropagation());
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const currentPin = this.pinData.get(pin.id);
          if (!currentPin || currentPin.disabled) return;
          this.selection.targetObstacleId = currentPin.id;
          this.selection.targetPos = { x: currentPin.x, z: currentPin.z };
          this.callbacks.onSelectionChange({ ...this.selection });
          this.callbacks.onSelectIntelPin?.(currentPin);
        });
        this.pinNodes.set(pin.id, btn);
        this.intelLayer.appendChild(btn);
      }

      const placed = posMap.get(pin.id);
      btn.style.display = placed ? 'inline-flex' : 'none';
      if (placed) {
        btn.style.left = `${(placed.x * 100).toFixed(2)}%`;
        btn.style.top = `${(placed.y * 100).toFixed(2)}%`;
      }
      const isTargeted = selectedOrder?.targetObstacleId === pin.id;
      btn.className = `az-intel-pin az-k-${pin.kind}${pin.disabled ? ' az-disabled' : ''}${
        isTargeted ? ' az-targeted' : ''
      }`;
    }

    for (const [id, node] of this.pinNodes) {
      if (!seen.has(id)) {
        node.remove();
        this.pinNodes.delete(id);
        this.pinData.delete(id);
      }
    }
  }

  private computeChromeHash(state: MissionHUDState): string {
    const ord = state.orders
      .map((o) => `${o.id}:${o.zombieClass}:${o.goCode}:${o.targetLabel ?? ''}`)
      .join(',');
    return `${Math.round(state.scoutedPercent)}|${state.baseAlerted}|${ord}|${this.selection.zombieClass}|${this.selection.goCode}`;
  }

  private renderChrome(state: MissionHUDState): void {
    const activeHeroOrder = state.orders.find((o) => o.zombieClass === this.selection.zombieClass);
    const activeHeroName = CLASS_NAME[this.selection.zombieClass];

    const heroCardsHtml = state.orders
      .map((ord) => {
        const color = CLASS_COLOR[ord.zombieClass];
        const selected = this.selection.zombieClass === ord.zombieClass;
        const slot: 'A' | 'B' = ord.goCode === 'B' ? 'B' : 'A';
        return `
          <div class="az-bp-hero-card ${selected ? 'az-selected' : ''}" data-select-hero="${ord.zombieClass}" style="--hc:${color};">
            <span class="az-bp-hc-ico" style="color:${color};">${classIcon(ord.zombieClass, 17)}</span>
            <div class="az-bp-hc-meta">
              <strong>${esc(CLASS_NAME[ord.zombieClass])}</strong>
              <span>→ ${esc(ord.targetLabel ?? 'TAP OBJECTIVE')}</span>
            </div>
            <div class="az-bp-slot-toggle">
              <button type="button" class="az-bp-slot-btn ${slot === 'A' ? 'az-on-a' : ''}" data-slot-order="${esc(ord.id)}" data-slot-val="A">A</button>
              <button type="button" class="az-bp-slot-btn ${slot === 'B' ? 'az-on-b' : ''}" data-slot-order="${esc(ord.id)}" data-slot-val="B">B</button>
            </div>
          </div>
        `;
      })
      .join('');

    this.root.innerHTML = `
      <div class="az-bp-top">
        <div class="az-bp-top-group">
          <button type="button" class="az-btn az-btn-sm az-btn-ghost" data-action="back-scout" aria-label="Back to Scout">
            ${iconSvg('back', 16)}
            <span>SCOUT</span>
            <span class="az-kbd">TAB</span>
          </button>
          <span class="az-plate az-mono" style="display:inline-flex;align-items:center;gap:5px;padding:6px 10px;font-size:11px;font-weight:800;color:var(--az-emerald);">
            ${iconSvg('eye', 14)} ${Math.round(state.scoutedPercent)}%
          </span>
          ${state.baseAlerted ? `<span class="az-alert-dot" title="Base Alert">!</span>` : ''}
        </div>
        <div class="az-bp-top-group">
          ${
            activeHeroOrder
              ? `<div class="az-plate" style="padding:5px 10px;font-size:10px;font-weight:800;letter-spacing:0.06em;color:var(--az-lamp);">
                  ${esc(activeHeroName)} [SLOT ${activeHeroOrder.goCode === 'B' ? 'B' : 'A'}]: TAP PIN TO AIM &bull; TAP EDGE TO MOVE
                </div>`
              : ''
          }
        </div>
      </div>

      <div class="az-bp-dock-wrap">
        <div class="az-bp-dock az-bp-dock-v7">
          <div class="az-bp-hero-cards">
            ${heroCardsHtml || `<span style="font-size:11px;font-weight:800;color:var(--az-muted);padding:0 10px;">SOLO INFILTRATION</span>`}
          </div>
          <div class="az-bp-dock-group">
            ${
              state.orders.length > 0
                ? `<button type="button" class="az-btn az-btn-sm" data-action="auto-plan" title="Re-Plot Smart Routes">
                    ${iconSvg('auto', 15)}<span>AUTO</span>
                  </button>`
                : ''
            }
            <button type="button" class="az-btn az-btn-sm az-btn-go" data-action="execute">
              ${iconSvg('play', 15)}
              <span>RAID</span>
            </button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('[data-action="back-scout"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onBackToScout();
    });
    this.root.querySelector('[data-action="auto-plan"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onAutoPlan();
    });
    this.root.querySelector('[data-action="execute"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onExecuteHeist();
    });

    this.root.querySelectorAll<HTMLElement>('[data-select-hero]').forEach((card) => {
      card.addEventListener('click', (e) => {
        e.stopPropagation();
        const cls = card.dataset.selectHero as ZombieClass;
        if (!cls) return;
        this.selection.zombieClass = cls;
        const ord = state.orders.find((o) => o.zombieClass === cls);
        this.selection.goCode = ord?.goCode === 'B' ? 'B' : 'A';
        this.callbacks.onSelectionChange({ ...this.selection });
        this.lastChromeHash = '';
        this.syncHeroAvatars(state.blueprintHeroPins ?? []);
        this.renderChrome(state);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-slot-order]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const orderId = btn.dataset.slotOrder;
        const slot = btn.dataset.slotVal as 'A' | 'B';
        if (orderId && slot) {
          this.callbacks.onSetOrderSlot?.(orderId, slot);
        }
      });
    });
  }
}
