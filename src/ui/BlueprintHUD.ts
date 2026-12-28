import type {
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
  onRemoveOrder: (orderId: string) => void;
  onAutoPlan: () => void;
  onPreviewPlan: () => void;
  onExecuteHeist: () => void;
}

const CLASSES: ZombieClass[] = ['normie', 'crawler', 'skittish', 'brute', 'kamikaze'];

const GO_CODES: Array<{ id: GoCode; label: string; color: string }> = [
  { id: 'start', label: 'NOW', color: '#4ade80' },
  { id: 'A', label: 'A', color: '#38bdf8' },
  { id: 'B', label: 'B', color: '#f97316' },
];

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

export class BlueprintHUD {
  private readonly container: HTMLElement;
  private readonly callbacks: BlueprintHUDCallbacks;
  private readonly intelLayer: HTMLDivElement;
  private readonly root: HTMLDivElement;

  private readonly pinNodes = new Map<string, HTMLButtonElement>();
  private readonly pinData = new Map<string, ScannedIntelPin>();

  private lastState: MissionHUDState | null = null;
  private lastChromeHash = '';
  private visible = false;

  private selection: BlueprintSelection = {
    zombieClass: 'normie',
    goCode: 'start',
  };
  private selectedPinLabel = '';

  constructor(container: HTMLElement, callbacks: BlueprintHUDCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.intelLayer = document.createElement('div');
    this.intelLayer.className = 'az-intel-layer az-hidden';

    this.root = document.createElement('div');
    this.root.className = 'az-bp-root az-hidden';

    this.container.appendChild(this.intelLayer);
    this.container.appendChild(this.root);
  }

  public show(_level: LevelDef, state: MissionHUDState): void {
    this.lastState = state;
    this.visible = true;
    this.selection.targetObstacleId = undefined;
    this.selection.targetPos = undefined;
    this.selectedPinLabel = '';

    this.ensureAvailableClassSelected(state);
    this.callbacks.onSelectionChange({ ...this.selection });

    this.lastChromeHash = '';
    this.syncIntelPins(state.scannedPins);
    this.renderChrome(state);

    this.intelLayer.classList.remove('az-hidden');
    this.root.classList.remove('az-hidden');
  }

  public update(state: MissionHUDState): void {
    this.lastState = state;
    if (!this.visible) return;

    if (state.phase !== 'blueprint') {
      this.hide();
      return;
    }

    const changed = this.ensureAvailableClassSelected(state);
    if (changed) {
      this.callbacks.onSelectionChange({ ...this.selection });
    }

    // Update projected 2D screen positions of scanned intel pins every frame without rebuilding DOM
    this.syncIntelPins(state.scannedPins);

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
    if (!this.selection.targetObstacleId) return;
    this.selection.targetObstacleId = undefined;
    this.selection.targetPos = undefined;
    this.selectedPinLabel = '';
    this.callbacks.onSelectionChange({ ...this.selection });
    if (this.lastState) {
      this.syncIntelPins(this.lastState.scannedPins);
      this.renderChrome(this.lastState);
    }
  }

  public hide(): void {
    this.visible = false;
    this.intelLayer.classList.add('az-hidden');
    this.root.classList.add('az-hidden');
  }

  public dispose(): void {
    this.pinNodes.clear();
    this.pinData.clear();
    this.intelLayer.remove();
    this.root.remove();
  }

  private ensureAvailableClassSelected(state: MissionHUDState): boolean {
    if (state.stagedUnassigned[this.selection.zombieClass] > 0) {
      return false;
    }
    const nextAvail = CLASSES.find((cls) => state.stagedUnassigned[cls] > 0);
    if (nextAvail && nextAvail !== this.selection.zombieClass) {
      this.selection.zombieClass = nextAvail;
      return true;
    }
    return false;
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
          y: Math.max(0.13, Math.min(0.72, pin.screenY)),
        });
      }
    }

    // 3-pass 2D separation solver so overlapping Blueprint intel pins stay cleanly readable
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < layout.length; i++) {
        for (let j = i + 1; j < layout.length; j++) {
          const a = layout[i];
          const b = layout[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const minX = 0.14;
          const minY = 0.08;
          if (Math.abs(dx) < minX && Math.abs(dy) < minY) {
            const pushY = (minY - Math.abs(dy)) * 0.55;
            const signY = dy >= 0 ? 1 : -1;
            a.y = Math.max(0.13, Math.min(0.72, a.y - signY * pushY));
            b.y = Math.max(0.13, Math.min(0.72, b.y + signY * pushY));
            if (Math.abs(dx) < 0.06) {
              const pushX = (0.06 - Math.abs(dx)) * 0.35;
              const signX = dx >= 0 ? 1 : -1;
              a.x = Math.max(0.08, Math.min(0.92, a.x - signX * pushX));
              b.x = Math.max(0.08, Math.min(0.92, b.x + signX * pushX));
            }
          }
        }
      }
    }

    const posMap = new Map(layout.map((l) => [l.pin.id, l]));

    for (const pin of pins) {
      let btn = this.pinNodes.get(pin.id);
      if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.intelId = pin.id;
        btn.innerHTML = `${iconSvg(pinIconFor(pin.kind), 12)}<span>${esc(pin.label)}</span>`;
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const currentPin = this.pinData.get(pin.id);
          if (!currentPin || currentPin.disabled) return;
          this.handlePinClick(currentPin);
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

      const isTargeted = this.selection.targetObstacleId === pin.id;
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

  private handlePinClick(pin: ScannedIntelPin): void {
    if (this.selection.targetObstacleId === pin.id) {
      this.selection.targetObstacleId = undefined;
      this.selection.targetPos = undefined;
      this.selectedPinLabel = '';
    } else {
      this.selection.targetObstacleId = pin.id;
      this.selection.targetPos = { x: pin.x, z: pin.z };
      this.selectedPinLabel = pin.label;
    }

    this.callbacks.onSelectionChange({ ...this.selection });
    this.callbacks.onSelectIntelPin?.(pin);

    if (this.lastState) {
      this.syncIntelPins(this.lastState.scannedPins);
      this.lastChromeHash = '';
      this.renderChrome(this.lastState);
    }
  }

  private computeChromeHash(state: MissionHUDState): string {
    const u = state.stagedUnassigned;
    const ord = state.orders
      .map((o) => `${o.id}:${o.zombieClass}:${o.count}:${o.goCode}:${o.targetLabel ?? ''}`)
      .join(',');
    return `${Math.round(state.scoutedPercent)}|${state.baseAlerted}|${u.normie},${u.crawler},${u.skittish},${u.brute},${u.kamikaze}|${ord}|${this.selection.zombieClass}|${this.selection.goCode}|${this.selection.targetObstacleId ?? ''}`;
  }

  private renderChrome(state: MissionHUDState): void {
    const totalUnassigned =
      state.stagedUnassigned.normie +
      state.stagedUnassigned.crawler +
      state.stagedUnassigned.skittish +
      state.stagedUnassigned.brute +
      state.stagedUnassigned.kamikaze;
    const hasHordeAtAll = totalUnassigned > 0 || state.orders.length > 0;

    const deployedClasses = CLASSES.filter(
      (cls) =>
        (state.stagedUnassigned[cls] ?? 0) > 0 ||
        state.orders.some((o) => o.zombieClass === cls)
    );

    const classesHtml = deployedClasses
      .map((cls) => {
        const avail = state.stagedUnassigned[cls] ?? 0;
        const active = this.selection.zombieClass === cls;
        const color = CLASS_COLOR[cls];
        return `
          <button
            type="button"
            class="az-dock-chip ${active ? 'az-active' : ''}"
            data-class-id="${cls}"
            title="${CLASS_NAME[cls]}"
            style="${active ? `border-color:${color};color:${color};background:rgba(255,255,255,0.08);` : `color:${color};`}"
            ${avail <= 0 ? 'disabled' : ''}
          >
            ${classIcon(cls, 16)}
            <span class="az-mono" style="font-size:10px;">${CLASS_NAME[cls]}</span>
            <span class="az-mono">${avail}</span>
          </button>
        `;
      })
      .join('');

    const goCodesHtml = GO_CODES.map((g) => {
      const active = this.selection.goCode === g.id;
      return `
        <button
          type="button"
          class="az-dock-chip ${active ? 'az-active' : ''}"
          data-gocode="${g.id}"
          style="${active ? `border-color:${g.color};color:${g.color};background:rgba(255,255,255,0.08);` : ''}"
        >
          ${g.label}
        </button>
      `;
    }).join('');

    const ordersHtml = state.orders
      .map((order) => {
        const color = CLASS_COLOR[order.zombieClass];
        const codeTag = order.goCode === 'start' ? 'NOW' : order.goCode;
        const codeColor =
          order.goCode === 'A'
            ? 'var(--az-cyan)'
            : order.goCode === 'B'
              ? 'var(--az-orange)'
              : 'var(--az-emerald)';
        return `
          <div class="az-order-pill" style="border-color:${color};">
            <span style="color:${color};display:flex;">${classIcon(order.zombieClass, 13)}</span>
            <span class="az-mono">×${order.count}</span>
            ${
              order.targetLabel
                ? `<span style="color:var(--az-lamp);max-width:68px;overflow:hidden;text-overflow:ellipsis;">→${esc(order.targetLabel.split(' ')[0].slice(0, 10))}</span>`
                : ''
            }
            <span style="color:${codeColor};">${codeTag}</span>
            <button type="button" class="az-order-x" data-remove-order="${esc(order.id)}" aria-label="Remove">
              ${iconSvg('close', 11)}
            </button>
          </div>
        `;
      })
      .join('');

    const topHintHtml = this.selection.targetObstacleId
      ? `
        <div class="az-plate" style="display:inline-flex;align-items:center;gap:6px;padding:4px 8px 4px 10px;border-color:rgba(74,222,128,0.6);">
          <span style="font-size:10px;font-weight:900;letter-spacing:0.08em;color:var(--az-emerald);">
            TARGET: ${esc(this.selectedPinLabel)} &bull; TAP EDGE
          </span>
          <button type="button" class="az-order-x" data-action="clear-target" aria-label="Clear target">
            ${iconSvg('close', 11)}
          </button>
        </div>
      `
      : hasHordeAtAll && totalUnassigned > 0
        ? `<div class="az-plate" style="padding:5px 10px;font-size:10px;font-weight:800;letter-spacing:0.08em;color:var(--az-lamp);">
            TAP ANY EDGE TO DROP &bull; TAP PIN TO TARGET
          </div>`
        : '';

    this.root.innerHTML = `
      <!-- SLIM TOP BAR -->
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
          ${
            state.baseAlerted
              ? `<span class="az-alert-dot" title="Base Alert">!</span>`
              : ''
          }
        </div>

        <div class="az-bp-top-group">
          ${topHintHtml}
        </div>
      </div>

      <!-- SLIM FLOATING BOTTOM DOCK (NO STAGING ZONES — CLASH-OF-CLANS 360° DROP) -->
      <div class="az-bp-bottom-wrap">
        ${
          ordersHtml
            ? `<div class="az-bp-orders az-hscroll-clean">${ordersHtml}</div>`
            : ''
        }

        <div class="az-plate az-bp-dock az-hscroll-clean">
          ${
            hasHordeAtAll
              ? `
                <div class="az-dock-seg">${classesHtml}</div>
                <span class="az-dock-div"></span>
                <div class="az-dock-seg">${goCodesHtml}</div>
                <span class="az-dock-div"></span>
                <div class="az-dock-seg">
                  <button type="button" class="az-dock-chip" data-action="auto-plan" title="Auto-Plan" style="color:var(--az-lamp);">
                    ${iconSvg('auto', 15)}
                    <span>AUTO</span>
                  </button>
                  <button type="button" class="az-dock-chip" data-action="preview" title="3s Preview" ${state.orders.length === 0 ? 'disabled' : ''}>
                    ${iconSvg('preview', 16)}
                  </button>
                </div>
                <span class="az-dock-div"></span>
              `
              : `<span class="az-tag" style="color:var(--az-cyan);border-color:rgba(56,189,248,0.4);margin-right:4px;">${iconSvg('solo', 13)} SOLO</span>`
          }

          <button type="button" class="az-btn az-btn-sm az-btn-go" data-action="execute" style="min-height:38px;padding:0 15px;">
            ${iconSvg('play', 14)}
            <span>GO</span>
          </button>
        </div>
      </div>
    `;

    this.bindChromeEvents();
  }

  private bindChromeEvents(): void {
    this.root.querySelector('[data-action="back-scout"]')?.addEventListener('click', () => {
      this.callbacks.onBackToScout();
    });

    this.root.querySelector('[data-action="clear-target"]')?.addEventListener('click', () => {
      this.clearTarget();
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-class-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cls = btn.dataset.classId as ZombieClass | undefined;
        if (cls && cls !== this.selection.zombieClass) {
          this.selection.zombieClass = cls;
          this.callbacks.onSelectionChange({ ...this.selection });
          if (this.lastState) {
            this.lastChromeHash = '';
            this.renderChrome(this.lastState);
          }
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-gocode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const code = btn.dataset.gocode as GoCode | undefined;
        if (code && code !== this.selection.goCode) {
          this.selection.goCode = code;
          this.callbacks.onSelectionChange({ ...this.selection });
          if (this.lastState) {
            this.lastChromeHash = '';
            this.renderChrome(this.lastState);
          }
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-remove-order]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.removeOrder;
        if (id) this.callbacks.onRemoveOrder(id);
      });
    });

    this.root.querySelector('[data-action="auto-plan"]')?.addEventListener('click', () => {
      this.callbacks.onAutoPlan();
    });

    this.root.querySelector('[data-action="preview"]')?.addEventListener('click', () => {
      this.callbacks.onPreviewPlan();
    });

    this.root.querySelector('[data-action="execute"]')?.addEventListener('click', () => {
      this.callbacks.onExecuteHeist();
    });
  }
}
