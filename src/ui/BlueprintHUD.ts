import type { GoCode, LevelDef, MissionHUDState, ZombieClass } from '../types';
import { CLASS_COLOR, CLASS_NAME, classIcon, iconSvg } from './icons';

export interface BlueprintSelection {
  stagingZoneId: string;
  zombieClass: ZombieClass;
  goCode: GoCode;
}

export interface BlueprintHUDCallbacks {
  onBackToScout: () => void;
  onSelectionChange: (selection: BlueprintSelection) => void;
  onRemoveOrder: (orderId: string) => void;
  onAutoPlan: () => void;
  onPreviewPlan: () => void;
  onExecuteHeist: () => void;
}

const CLASSES: ZombieClass[] = ['normie', 'crawler', 'brute'];

const GO_CODES: Array<{ id: GoCode; label: string; color: string }> = [
  { id: 'start', label: '●', color: '#4ade80' },
  { id: 'A', label: 'A', color: '#38bdf8' },
  { id: 'B', label: 'B', color: '#f97316' },
];

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function shortZoneLabel(label: string): string {
  const clean = label.trim().toUpperCase();
  if (clean.startsWith('NORTH')) return 'N';
  if (clean.startsWith('SOUTH')) return 'S';
  if (clean.startsWith('EAST')) return 'E';
  if (clean.startsWith('WEST')) return 'W';
  return clean.slice(0, 4);
}

export class BlueprintHUD {
  private readonly container: HTMLElement;
  private readonly callbacks: BlueprintHUDCallbacks;
  private readonly root: HTMLDivElement;

  private level: LevelDef | null = null;
  private lastState: MissionHUDState | null = null;
  private lastRenderHash = '';
  private visible = false;

  private selection: BlueprintSelection = {
    stagingZoneId: '',
    zombieClass: 'normie',
    goCode: 'start',
  };

  constructor(container: HTMLElement, callbacks: BlueprintHUDCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.root = document.createElement('div');
    this.root.className = 'az-bp-root az-hidden';
    this.container.appendChild(this.root);
  }

  public show(level: LevelDef, state: MissionHUDState): void {
    this.level = level;
    this.lastState = state;
    this.visible = true;

    if (
      !this.selection.stagingZoneId ||
      !level.stagingZones.some((z) => z.id === this.selection.stagingZoneId)
    ) {
      this.selection.stagingZoneId = level.stagingZones[0]?.id ?? '';
    }

    this.ensureAvailableClassSelected(state);
    this.callbacks.onSelectionChange({ ...this.selection });

    this.lastRenderHash = '';
    this.render(state);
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

    const hash = this.computeHash(state);
    if (hash !== this.lastRenderHash) {
      this.lastRenderHash = hash;
      this.render(state);
    }
  }

  public getSelection(): BlueprintSelection {
    return { ...this.selection };
  }

  public hide(): void {
    this.visible = false;
    this.root.classList.add('az-hidden');
  }

  public dispose(): void {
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

  private computeHash(state: MissionHUDState): string {
    const u = state.stagedUnassigned;
    const ord = state.orders.map((o) => `${o.id}:${o.zombieClass}:${o.count}:${o.goCode}`).join(',');
    return `${Math.round(state.scoutedPercent)}|${state.baseAlerted}|${u.normie},${u.crawler},${u.brute}|${ord}|${this.selection.stagingZoneId}|${this.selection.zombieClass}|${this.selection.goCode}`;
  }

  private render(state: MissionHUDState): void {
    const zones = this.level?.stagingZones ?? [];
    const totalUnassigned =
      state.stagedUnassigned.normie +
      state.stagedUnassigned.crawler +
      state.stagedUnassigned.brute;
    const hasHordeAtAll = totalUnassigned > 0 || state.orders.length > 0;

    const zonesHtml = zones
      .map((z) => {
        const active = this.selection.stagingZoneId === z.id;
        return `
          <button type="button" class="az-dock-chip ${active ? 'az-active' : ''}" data-zone-id="${esc(z.id)}" title="${esc(z.label)}">
            ${esc(shortZoneLabel(z.label))}
          </button>
        `;
      })
      .join('');

    const classesHtml = CLASSES.map((cls) => {
      const avail = state.stagedUnassigned[cls];
      const active = this.selection.zombieClass === cls;
      const color = CLASS_COLOR[cls];
      return `
        <button
          type="button"
          class="az-dock-chip ${active ? 'az-active' : ''}"
          data-class-id="${cls}"
          title="${CLASS_NAME[cls]}"
          style="${active ? `border-color:${color};color:${color};` : `color:${color};`}"
          ${avail <= 0 ? 'disabled' : ''}
        >
          ${classIcon(cls, 17)}
          <span class="az-mono">${avail}</span>
        </button>
      `;
    }).join('');

    const goCodesHtml = GO_CODES.map((g) => {
      const active = this.selection.goCode === g.id;
      return `
        <button
          type="button"
          class="az-dock-chip ${active ? 'az-active' : ''}"
          data-gocode="${g.id}"
          title="${g.id === 'start' ? 'On Start' : `Go-Code ${g.id}`}"
          style="${active ? `border-color:${g.color};color:${g.color};background:rgba(255,255,255,0.08);` : ''}"
        >
          ${g.label}
        </button>
      `;
    }).join('');

    const ordersHtml = state.orders
      .map((order) => {
        const color = CLASS_COLOR[order.zombieClass];
        const codeTag = order.goCode === 'start' ? '●' : order.goCode;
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
            <span style="color:${codeColor};">${codeTag}</span>
            <button type="button" class="az-order-x" data-remove-order="${esc(order.id)}" aria-label="Remove">
              ${iconSvg('close', 11)}
            </button>
          </div>
        `;
      })
      .join('');

    this.root.innerHTML = `
      <!-- SLIM TOP BAR (90% viewport unobstructed) -->
      <div class="az-bp-top">
        <div class="az-bp-top-group">
          <button type="button" class="az-btn az-btn-sm az-btn-ghost" data-action="back-scout" aria-label="Back to Scout" style="padding:0 10px;">
            ${iconSvg('back', 17)}
            <span class="az-kbd">TAB</span>
          </button>
          <span class="az-plate az-mono" style="display:inline-flex;align-items:center;gap:5px;padding:6px 10px;font-size:11px;font-weight:800;color:var(--az-emerald);">
            ${iconSvg('eye', 14)} ${Math.round(state.scoutedPercent)}%
          </span>
          ${
            state.baseAlerted
              ? `<span class="az-alert-dot" title="Alert: Patrols Shuffled">!</span>`
              : ''
          }
        </div>
      </div>

      <!-- SLIM FLOATING BOTTOM DOCK + TINY ORDER PILLS -->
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
                <div class="az-dock-seg">${zonesHtml}</div>
                <span class="az-dock-div"></span>
                <div class="az-dock-seg">${classesHtml}</div>
                <span class="az-dock-div"></span>
                <div class="az-dock-seg">${goCodesHtml}</div>
                <span class="az-dock-div"></span>
                <div class="az-dock-seg">
                  <button type="button" class="az-dock-chip" data-action="auto-plan" title="Auto-Plan" style="color:var(--az-lamp);">
                    ${iconSvg('auto', 16)}
                  </button>
                  <button type="button" class="az-dock-chip" data-action="preview" title="3s Preview" ${state.orders.length === 0 ? 'disabled' : ''}>
                    ${iconSvg('preview', 16)}
                  </button>
                </div>
                <span class="az-dock-div"></span>
              `
              : `<span class="az-tag" style="color:var(--az-cyan);border-color:rgba(56,189,248,0.4);margin-right:4px;">${iconSvg('solo', 13)} SOLO</span>`
          }

          <button type="button" class="az-btn az-btn-sm az-btn-go" data-action="execute" style="min-height:38px;padding:0 14px;">
            ${iconSvg('play', 14)}
            <span>GO</span>
          </button>
        </div>
      </div>
    `;

    this.bindEvents();
  }

  private bindEvents(): void {
    this.root.querySelector('[data-action="back-scout"]')?.addEventListener('click', () => {
      this.callbacks.onBackToScout();
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-zone-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const zoneId = btn.dataset.zoneId;
        if (zoneId && zoneId !== this.selection.stagingZoneId) {
          this.selection.stagingZoneId = zoneId;
          this.callbacks.onSelectionChange({ ...this.selection });
          if (this.lastState) this.render(this.lastState);
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-class-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cls = btn.dataset.classId as ZombieClass | undefined;
        if (cls && cls !== this.selection.zombieClass) {
          this.selection.zombieClass = cls;
          this.callbacks.onSelectionChange({ ...this.selection });
          if (this.lastState) this.render(this.lastState);
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-gocode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const code = btn.dataset.gocode as GoCode | undefined;
        if (code && code !== this.selection.goCode) {
          this.selection.goCode = code;
          this.callbacks.onSelectionChange({ ...this.selection });
          if (this.lastState) this.render(this.lastState);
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
