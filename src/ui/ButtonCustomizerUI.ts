import { DEFAULT_HUD_LAYOUT, cloneHudLayout } from '../state/saveStore';
import type { HudButtonId, HudLayout } from '../types';
import { heroPortraitSvg } from './heroPortraits';
import { iconSvg } from './icons';

export interface ButtonCustomizerCallbacks {
  onSave: (layout: HudLayout) => void;
  onClose: () => void;
}

const BUTTON_META: Array<{ id: HudButtonId; label: string; badge?: string; color: string }> = [
  { id: 'comp_a', label: 'A', badge: 'A', color: '#38bdf8' },
  { id: 'comp_b', label: 'B', badge: 'B', color: '#f97316' },
  { id: 'act', label: 'ACT', color: '#4ade80' },
  { id: 'crouch', label: 'CROUCH', color: '#e2e8f0' },
  { id: 'lens', label: 'LENS', color: '#f59e0b' },
  { id: 'pause', label: 'PAUSE', color: '#94a3b8' },
  { id: 'minimap', label: 'MINIMAP', color: '#38bdf8' },
];

/**
 * Interactive "Options > Move the buttons" visual editor.
 * Every mobile HUD control can be dragged anywhere and resized (% of screen height),
 * then saved into SaveState.settings.hudLayout and applied in every game state.
 */
export class ButtonCustomizerUI {
  private readonly container: HTMLElement;
  private readonly callbacks: ButtonCustomizerCallbacks;
  private readonly root: HTMLDivElement;

  private draft: HudLayout = cloneHudLayout();
  private selectedId: HudButtonId = 'act';
  private visible = false;

  constructor(container: HTMLElement, callbacks: ButtonCustomizerCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.root = document.createElement('div');
    this.root.className = 'az-btn-ed-root az-hidden';
    this.container.appendChild(this.root);
  }

  public show(current: HudLayout): void {
    this.draft = cloneHudLayout(current);
    this.selectedId = 'act';
    this.visible = true;
    this.render();
    this.root.classList.remove('az-hidden');
  }

  public hide(): void {
    this.visible = false;
    this.root.classList.add('az-hidden');
  }

  public isVisible(): boolean {
    return this.visible;
  }

  private render(): void {
    const sel = this.draft[this.selectedId];
    const selMeta = BUTTON_META.find((b) => b.id === this.selectedId)!;

    const nodesHtml = BUTTON_META.map((b) => {
      const slot = this.draft[b.id];
      const active = b.id === this.selectedId;
      let inner = `<span>${b.label}</span>`;
      if (b.id === 'comp_a') {
        inner = `<div class="az-m-portrait">${heroPortraitSvg('normie', 42)}</div><span class="az-m-badge" style="background:#38bdf8;color:#04121d;">A</span>`;
      } else if (b.id === 'comp_b') {
        inner = `<div class="az-m-portrait">${heroPortraitSvg('brute', 42)}</div><span class="az-m-badge" style="background:#f97316;color:#1a0a02;">B</span>`;
      } else if (b.id === 'act') {
        inner = `${iconSvg('bite', 20)}<span class="az-m-lbl">ACT</span>`;
      } else if (b.id === 'crouch') {
        inner = `${iconSvg('crouch', 19)}<span class="az-m-lbl">CROUCH</span>`;
      } else if (b.id === 'lens') {
        inner = `${iconSvg('eye', 19)}<span class="az-m-lbl">LENS</span>`;
      } else if (b.id === 'pause') {
        inner = `${iconSvg('pause', 16)}`;
      } else if (b.id === 'minimap') {
        inner = `<span class="az-m-lbl" style="font-size:10px;opacity:0.9;">MINIMAP</span>`;
      }

      return `
        <div
          class="az-btn-ed-item ${active ? 'az-ed-sel' : ''}"
          data-ed-id="${b.id}"
          style="left:${slot.xPct}%;top:${slot.yPct}%;width:calc(${slot.sizePct} * 1vh);height:calc(${slot.sizePct} * 1vh);--ed-c:${b.color};"
        >
          ${inner}
        </div>
      `;
    }).join('');

    this.root.innerHTML = `
      <div class="az-btn-ed-grid" aria-hidden="true"></div>
      ${nodesHtml}
      <div class="az-btn-ed-bar">
        <div class="az-ed-info">
          <span class="az-ed-tag" style="color:${selMeta.color};">${selMeta.label}</span>
          <span class="az-mono az-ed-coords" data-ed="coords">
            X ${sel.xPct.toFixed(1)}% · Y ${sel.yPct.toFixed(1)}% · Ø ${sel.sizePct.toFixed(1)}%
          </span>
        </div>
        <label class="az-ed-slider-wrap">
          <span>SIZE</span>
          <input type="range" min="8" max="42" step="0.2" value="${sel.sizePct}" data-ed="size" />
        </label>
        <div class="az-ed-actions">
          <button type="button" class="az-btn az-btn-sm az-btn-ghost" data-ed-act="reset">RESET</button>
          <button type="button" class="az-btn az-btn-sm az-btn-ghost" data-ed-act="cancel">CANCEL</button>
          <button type="button" class="az-btn az-btn-sm az-btn-go" data-ed-act="save">SAVE</button>
        </div>
      </div>
    `;

    this.bindHandlers();
  }

  private bindHandlers(): void {
    const coordsEl = this.root.querySelector<HTMLElement>('[data-ed="coords"]');
    const sizeInput = this.root.querySelector<HTMLInputElement>('[data-ed="size"]');

    const updateReadout = (): void => {
      const slot = this.draft[this.selectedId];
      if (coordsEl) {
        coordsEl.textContent = `X ${slot.xPct.toFixed(1)}% · Y ${slot.yPct.toFixed(1)}% · Ø ${slot.sizePct.toFixed(1)}%`;
      }
    };

    this.root.querySelectorAll<HTMLElement>('[data-ed-id]').forEach((el) => {
      const id = el.dataset.edId as HudButtonId;
      let dragging = false;
      let startX = 0;
      let startY = 0;
      let origXPct = 0;
      let origYPct = 0;

      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (this.selectedId !== id) {
          this.selectedId = id;
          this.render();
          // Re-acquire after re-render isn't needed for tap select, drag starts immediately below if already selected
          return;
        }
        dragging = true;
        startX = e.clientX;
        startY = e.clientY;
        origXPct = this.draft[id].xPct;
        origYPct = this.draft[id].yPct;
        el.setPointerCapture(e.pointerId);
      });

      el.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const w = Math.max(1, window.innerWidth);
        const h = Math.max(1, window.innerHeight);
        const nx = Math.max(4, Math.min(96, origXPct + ((e.clientX - startX) / w) * 100));
        const ny = Math.max(6, Math.min(94, origYPct + ((e.clientY - startY) / h) * 100));
        this.draft[id].xPct = Number(nx.toFixed(1));
        this.draft[id].yPct = Number(ny.toFixed(1));
        el.style.left = `${this.draft[id].xPct}%`;
        el.style.top = `${this.draft[id].yPct}%`;
        updateReadout();
      });

      const endDrag = (): void => {
        dragging = false;
      };
      el.addEventListener('pointerup', endDrag);
      el.addEventListener('pointercancel', endDrag);
    });

    sizeInput?.addEventListener('input', () => {
      const val = Number(sizeInput.value);
      if (!Number.isFinite(val)) return;
      this.draft[this.selectedId].sizePct = Number(val.toFixed(1));
      const el = this.root.querySelector<HTMLElement>(`[data-ed-id="${this.selectedId}"]`);
      if (el) {
        el.style.width = `calc(${val} * 1vh)`;
        el.style.height = `calc(${val} * 1vh)`;
      }
      updateReadout();
    });

    this.root.querySelector('[data-ed-act="reset"]')?.addEventListener('click', () => {
      this.draft = cloneHudLayout(DEFAULT_HUD_LAYOUT);
      this.render();
    });
    this.root.querySelector('[data-ed-act="cancel"]')?.addEventListener('click', () => {
      this.hide();
      this.callbacks.onClose();
    });
    this.root.querySelector('[data-ed-act="save"]')?.addEventListener('click', () => {
      const out = cloneHudLayout(this.draft);
      this.hide();
      this.callbacks.onSave(out);
    });
  }

  public dispose(): void {
    this.root.remove();
  }
}
