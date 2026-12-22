import type { GoCode, LevelDef, MissionHUDState, ZombieClass } from '../types';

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

const ZOMBIE_CLASSES: Array<{ id: ZombieClass; label: string; color: string; icon: string }> = [
  { id: 'shambler', label: 'Shambler', color: '#22c55e', icon: '🧟' },
  { id: 'runner', label: 'Runner', color: '#facc15', icon: '⚡' },
  { id: 'brute', label: 'Brute', color: '#f97316', icon: '🧱' },
  { id: 'crawler', label: 'Crawler', color: '#38bdf8', icon: '🕳' },
  { id: 'screamer', label: 'Screamer', color: '#c084fc', icon: '🔊' },
];

const GO_CODES: Array<{ id: GoCode; label: string; color: string }> = [
  { id: 'start', label: 'START', color: '#22c55e' },
  { id: 'A', label: 'GO-A', color: '#38bdf8' },
  { id: 'B', label: 'GO-B', color: '#f97316' },
];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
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
    zombieClass: 'shambler',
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

    // Default staging zone to first defined zone if unset or mismatched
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

    const changedClass = this.ensureAvailableClassSelected(state);
    if (changedClass) {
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
    const nextAvail = ZOMBIE_CLASSES.find((c) => state.stagedUnassigned[c.id] > 0);
    if (nextAvail && nextAvail.id !== this.selection.zombieClass) {
      this.selection.zombieClass = nextAvail.id;
      return true;
    }
    return false;
  }

  private computeHash(state: MissionHUDState): string {
    const u = state.stagedUnassigned;
    const ord = state.orders.map((o) => `${o.id}:${o.zombieClass}:${o.count}:${o.goCode}`).join(',');
    return `${Math.round(state.scoutedPercent)}|${state.baseAlerted}|${u.shambler},${u.runner},${u.brute},${u.crawler},${u.screamer}|${ord}|${this.selection.stagingZoneId}|${this.selection.zombieClass}|${this.selection.goCode}`;
  }

  private render(state: MissionHUDState): void {
    const zones = this.level?.stagingZones ?? [];
    const totalUnassigned =
      state.stagedUnassigned.shambler +
      state.stagedUnassigned.runner +
      state.stagedUnassigned.brute +
      state.stagedUnassigned.crawler +
      state.stagedUnassigned.screamer;

    const isSoloReady = totalUnassigned === 0 && state.orders.length === 0;
    const activeMeta =
      ZOMBIE_CLASSES.find((c) => c.id === this.selection.zombieClass) ?? ZOMBIE_CLASSES[0];

    const zonesHtml = zones
      .map((z) => {
        const active = this.selection.stagingZoneId === z.id;
        return `
          <button type="button" class="az-bp-chip ${active ? 'az-active' : ''}" data-zone-id="${escapeHtml(z.id)}" style="justify-content:center;">
            ${escapeHtml(z.label)}
          </button>
        `;
      })
      .join('');

    const classesHtml = ZOMBIE_CLASSES.map((c) => {
      const avail = state.stagedUnassigned[c.id];
      const active = this.selection.zombieClass === c.id;
      return `
        <button
          type="button"
          class="az-bp-chip ${active ? 'az-active' : ''}"
          data-class-id="${c.id}"
          style="border-left:3px solid ${c.color};${avail <= 0 ? 'opacity:0.42;' : ''}"
          ${avail <= 0 ? 'disabled' : ''}
        >
          <span>${c.icon} ${c.label}</span>
          <span class="az-mono" style="color:${avail > 0 ? c.color : 'var(--az-text-muted)'};">${avail}</span>
        </button>
      `;
    }).join('');

    const goCodesHtml = GO_CODES.map((g) => {
      const active = this.selection.goCode === g.id;
      return `
        <button
          type="button"
          class="az-bp-chip ${active ? 'az-active' : ''}"
          data-gocode="${g.id}"
          style="justify-content:center;${active ? `border-color:${g.color};color:${g.color};` : ''}"
        >
          ${g.label}
        </button>
      `;
    }).join('');

    const ordersHtml =
      state.orders.length === 0
        ? `<span style="font-size:11px;color:var(--az-text-muted);white-space:nowrap;">
            ${isSoloReady ? 'SOLO GHOST RUN — No horde assigned (ready to execute!)' : 'Tap compound map to drop an order arrow'}
          </span>`
        : state.orders
            .map((order) => {
              const meta =
                ZOMBIE_CLASSES.find((c) => c.id === order.zombieClass) ?? ZOMBIE_CLASSES[0];
              const goTag = order.goCode === 'start' ? 'START' : `GO-${order.goCode}`;
              const goColor =
                order.goCode === 'A'
                  ? 'var(--az-cyan)'
                  : order.goCode === 'B'
                    ? 'var(--az-amber)'
                    : 'var(--az-emerald-bright)';
              return `
                <div class="az-order-chip" style="border-color:${meta.color};">
                  <span class="az-dot" style="background:${meta.color};"></span>
                  <span>${meta.label} ×${order.count}</span>
                  <span style="color:${goColor};font-size:10px;">${goTag}</span>
                  <button type="button" class="az-order-remove" data-remove-order="${escapeHtml(order.id)}" aria-label="Remove order">×</button>
                </div>
              `;
            })
            .join('');

    this.root.innerHTML = `
      <!-- TOP BAR -->
      <div class="az-bp-top">
        <div class="az-bp-top-left">
          <button type="button" class="az-btn az-btn-sm" data-action="back-scout">
            ← BACK TO SCOUT <span class="az-kbd">TAB</span>
          </button>
          <div class="az-panel" style="display:flex;align-items:center;gap:8px;padding:6px 12px;">
            <span style="font-size:12px;font-weight:900;letter-spacing:0.12em;">HEIST BLUEPRINT</span>
            <span class="az-pill az-mono" style="border-color:var(--az-emerald);color:var(--az-emerald-bright);">
              SCOUTED ${Math.round(state.scoutedPercent)}%
            </span>
          </div>
          ${
            state.baseAlerted
              ? `<div class="az-alert-badge">⚠ ALERT: PATROLS SHUFFLED</div>`
              : ''
          }
        </div>

        <div class="az-bp-top-right">
          <div class="az-panel" style="padding:6px 10px;font-size:11px;font-weight:700;color:var(--az-moonlight);">
            ${
              totalUnassigned > 0
                ? `TAP MAP → ASSIGN <span style="color:${activeMeta.color};">${activeMeta.label.toUpperCase()}</span> (${
                    this.selection.goCode === 'start' ? 'START' : `GO-${this.selection.goCode}`
                  })`
                : isSoloReady
                  ? 'SOLO GHOST MODE READY'
                  : 'ALL SQUADS ASSIGNED'
            }
          </div>
        </div>
      </div>

      <!-- LEFT COMPACT DRAWER -->
      <aside class="az-panel az-bp-drawer az-scroll">
        <div>
          <div class="az-bp-section-title">1. STAGING ZONE</div>
          <div class="az-bp-zone-grid">${zonesHtml}</div>
        </div>

        <div>
          <div class="az-bp-section-title">2. ZOMBIE CLASS (${totalUnassigned} LEFT)</div>
          <div class="az-bp-class-list">${classesHtml}</div>
        </div>

        <div>
          <div class="az-bp-section-title">3. GO-CODE TRIGGER</div>
          <div class="az-bp-gocode-row">${goCodesHtml}</div>
        </div>
      </aside>

      <!-- BOTTOM BAR -->
      <div class="az-panel az-bp-bottom">
        <div class="az-bp-orders-strip">
          ${ordersHtml}
        </div>

        <div class="az-bp-actions">
          <button type="button" class="az-btn az-btn-sm az-btn-cyan" data-action="auto-plan" ${
            totalUnassigned === 0 && state.orders.length === 0 ? 'disabled' : ''
          }>
            AUTO-PLAN
          </button>
          <button type="button" class="az-btn az-btn-sm" data-action="preview" ${
            state.orders.length === 0 ? 'disabled' : ''
          }>
            3s PREVIEW
          </button>
          <button type="button" class="az-btn az-btn-primary" data-action="execute">
            ${isSoloReady ? 'EXECUTE SOLO ▶' : 'EXECUTE HEIST ▶'}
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
        const orderId = btn.dataset.removeOrder;
        if (orderId) {
          this.callbacks.onRemoveOrder(orderId);
        }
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
