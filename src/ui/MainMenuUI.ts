import type { GameSettings, GraphicsQuality, LevelDef, SaveState } from '../types';
import { iconSvg } from './icons';
import { ensureOrientationBanner } from './TouchControls';

export interface MainMenuCallbacks {
  onContinue: () => void;
  onNewCampaign: () => void;
  onSelectArchiveLevel: (levelId: string) => void;
  onUpdateSettings: (settings: GameSettings) => void;
  onOpenCoop?: () => void;
  onOpenButtonCustomizer?: () => void;
}

type ActiveModal = 'none' | 'settings' | 'archive' | 'confirm_new';

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class MainMenuUI {
  private readonly container: HTMLElement;
  private readonly callbacks: MainMenuCallbacks;
  private readonly root: HTMLDivElement;
  private readonly modalLayer: HTMLDivElement;

  private save: SaveState | null = null;
  private levels: LevelDef[] = [];
  private activeModal: ActiveModal = 'none';
  private visible = false;

  constructor(container: HTMLElement, callbacks: MainMenuCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    ensureOrientationBanner(container.parentElement ?? document.body);

    this.root = document.createElement('div');
    this.root.className = 'az-menu-root az-hidden';

    this.modalLayer = document.createElement('div');
    this.modalLayer.className = 'az-modal-backdrop az-hidden';
    this.modalLayer.addEventListener('click', (e) => {
      if (e.target === this.modalLayer) {
        this.closeModal();
      }
    });

    this.container.appendChild(this.root);
    this.container.appendChild(this.modalLayer);
  }

  public show(save: SaveState, levels: LevelDef[]): void {
    this.save = save;
    this.levels = levels;
    this.activeModal = 'none';
    this.visible = true;
    this.renderMain();
    this.renderModal();
    this.root.classList.remove('az-hidden');
  }

  public hide(): void {
    this.visible = false;
    this.activeModal = 'none';
    this.root.classList.add('az-hidden');
    this.modalLayer.classList.add('az-hidden');
  }

  public updateSettings(settings: GameSettings): void {
    if (this.save) {
      this.save = { ...this.save, settings: { ...settings } };
      if (this.visible && this.activeModal === 'settings') {
        this.renderModal();
      }
    }
  }

  public dispose(): void {
    this.root.remove();
    this.modalLayer.remove();
  }

  private openModal(modal: ActiveModal): void {
    this.activeModal = modal;
    this.renderModal();
  }

  private closeModal(): void {
    this.activeModal = 'none';
    this.renderModal();
  }

  private renderMain(): void {
    const introSeen = Boolean(this.save?.introSeen);
    const anyCleared = this.save
      ? Object.values(this.save.records).some((r) => r.cleared)
      : false;
    const clearedStrongholds = this.save
      ? this.levels.filter((l) => !l.isStragglerHunt && this.save?.records[l.id]?.cleared).length
      : 0;
    const totalStrongholds = this.levels.filter((l) => !l.isStragglerHunt).length;

    // Brand new player: START STORY + CO-OP 2P; returning player: CONTINUE + CO-OP 2P + NEW + ARCHIVE
    const coopBtnHtml = `
        <button type="button" class="az-btn az-btn-coop" data-action="open-coop">
          <span style="display:inline-flex;align-items:center;gap:8px;">
            ${iconSvg('coop', 15)}
            <span>CO-OP 2P</span>
          </span>
          <span class="az-mono" style="font-size:10px;opacity:0.85;">VOICE</span>
        </button>
    `;

    const buttonsHtml = !introSeen
      ? `
        <button type="button" class="az-btn az-btn-go" data-action="continue" style="min-height:50px;">
          <span style="display:inline-flex;align-items:center;gap:8px;">
            <span>START STORY</span>
          </span>
          ${iconSvg('play', 16)}
        </button>
        ${coopBtnHtml}
      `
      : `
        <button type="button" class="az-btn az-btn-go" data-action="continue">
          <span style="display:inline-flex;align-items:center;gap:8px;">
            ${iconSvg('play', 15)}
            <span>CONTINUE</span>
          </span>
          ${
            totalStrongholds > 0
              ? `<span class="az-mono" style="font-size:11px;opacity:0.85;">${clearedStrongholds}/${totalStrongholds}</span>`
              : ''
          }
        </button>
        ${coopBtnHtml}

        <button type="button" class="az-btn" data-action="new">
          <span>NEW</span>
          <span style="font-size:10px;color:var(--az-ink-muted);">RESET</span>
        </button>

        ${
          anyCleared
            ? `<button type="button" class="az-btn az-btn-ghost" data-action="archive">
                <span style="display:inline-flex;align-items:center;gap:8px;">
                  ${iconSvg('archive', 16)}
                  <span>ARCHIVE</span>
                </span>
              </button>`
            : ''
        }
      `;

    this.root.innerHTML = `
      <div class="az-menu-topbar">
        <div class="az-stencil-mark">
          <div class="az-eye-glint" aria-hidden="true">
            <span></span>
            <span></span>
          </div>
          <h1 class="az-menu-title">ALPHA <span>Z</span></h1>
        </div>
        <button type="button" class="az-btn az-btn-icon az-btn-ghost" data-action="settings" aria-label="Settings">
          ${iconSvg('gear', 20)}
        </button>
      </div>

      <div class="az-menu-rail">
        ${buttonsHtml}
      </div>
    `;

    this.root.querySelector('[data-action="continue"]')?.addEventListener('click', () => {
      this.callbacks.onContinue();
    });
    this.root.querySelector('[data-action="open-coop"]')?.addEventListener('click', () => {
      this.callbacks.onOpenCoop?.();
    });
    this.root.querySelector('[data-action="new"]')?.addEventListener('click', () => {
      this.openModal('confirm_new');
    });
    this.root.querySelector('[data-action="archive"]')?.addEventListener('click', () => {
      this.openModal('archive');
    });
    this.root.querySelector('[data-action="settings"]')?.addEventListener('click', () => {
      this.openModal('settings');
    });
  }

  private renderModal(): void {
    if (this.activeModal === 'none' || !this.save) {
      this.modalLayer.classList.add('az-hidden');
      this.modalLayer.innerHTML = '';
      return;
    }

    this.modalLayer.classList.remove('az-hidden');

    if (this.activeModal === 'confirm_new') {
      this.modalLayer.innerHTML = `
        <div class="az-modal" style="max-width:340px;">
          <div class="az-modal-hdr">
            <h2 class="az-modal-title" style="color:var(--az-crimson);">RESET SAVE?</h2>
            <button type="button" class="az-btn az-btn-sm az-btn-ghost" data-close aria-label="Close">
              ${iconSvg('close', 16)}
            </button>
          </div>
          <div class="az-modal-body" style="flex-direction:row;justify-content:flex-end;">
            <button type="button" class="az-btn az-btn-ghost" data-close>CANCEL</button>
            <button type="button" class="az-btn az-btn-danger" data-confirm-new>RESET</button>
          </div>
        </div>
      `;
      this.modalLayer.querySelectorAll('[data-close]').forEach((el) => {
        el.addEventListener('click', () => this.closeModal());
      });
      this.modalLayer.querySelector('[data-confirm-new]')?.addEventListener('click', () => {
        this.closeModal();
        this.callbacks.onNewCampaign();
      });
      return;
    }

    if (this.activeModal === 'settings') {
      const s = this.save.settings;
      const qualities: GraphicsQuality[] = ['low', 'medium', 'high'];

      this.modalLayer.innerHTML = `
        <div class="az-modal">
          <div class="az-modal-hdr">
            <h2 class="az-modal-title">SETTINGS</h2>
            <button type="button" class="az-btn az-btn-sm az-btn-ghost" data-close aria-label="Close">
              ${iconSvg('close', 16)}
            </button>
          </div>
          <div class="az-modal-body az-scroll">
            <div class="az-setting-row">
              <span class="az-setting-name">GRAPHICS</span>
              <div class="az-seg" data-setting="quality">
                ${qualities
                  .map(
                    (q) =>
                      `<button type="button" class="${s.quality === q ? 'az-active' : ''}" data-val="${q}">${
                        q === 'medium' ? 'MED' : q
                      }</button>`
                  )
                  .join('')}
              </div>
            </div>

            <div class="az-setting-row">
              <span class="az-setting-name">AUDIO</span>
              <div class="az-seg" data-setting="soundEnabled">
                <button type="button" class="${s.soundEnabled ? 'az-active' : ''}" data-val="true">ON</button>
                <button type="button" class="${!s.soundEnabled ? 'az-active' : ''}" data-val="false">OFF</button>
              </div>
            </div>

            <div class="az-setting-row">
              <span class="az-setting-name">AUTO-SKIP CUTS</span>
              <div class="az-seg" data-setting="autoSkipCinematics">
                <button type="button" class="${s.autoSkipCinematics ? 'az-active' : ''}" data-val="true">ON</button>
                <button type="button" class="${!s.autoSkipCinematics ? 'az-active' : ''}" data-val="false">OFF</button>
              </div>
            </div>

            <div class="az-setting-row">
              <span class="az-setting-name">INVERT CAM X</span>
              <div class="az-seg" data-setting="invertCameraX">
                <button type="button" class="${s.invertCameraX ? 'az-active' : ''}" data-val="true">ON</button>
                <button type="button" class="${!s.invertCameraX ? 'az-active' : ''}" data-val="false">OFF</button>
              </div>
            </div>

            <div class="az-setting-row">
              <span class="az-setting-name">TOUCH CONTROLS</span>
              <button type="button" class="az-btn az-btn-sm az-btn-brass" data-action="move-buttons">
                MOVE THE BUTTONS
              </button>
            </div>
          </div>
        </div>
      `;

      this.modalLayer.querySelector('[data-action="move-buttons"]')?.addEventListener('click', () => {
        this.closeModal();
        this.callbacks.onOpenButtonCustomizer?.();
      });

      this.modalLayer.querySelector('[data-close]')?.addEventListener('click', () => this.closeModal());

      const bindSetting = (key: keyof GameSettings) => {
        const group = this.modalLayer.querySelector(`[data-setting="${key}"]`);
        group?.querySelectorAll<HTMLButtonElement>('button').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (!this.save) return;
            const raw = btn.dataset.val;
            const next: GameSettings = { ...this.save.settings };
            if (key === 'quality' && (raw === 'low' || raw === 'medium' || raw === 'high')) {
              next.quality = raw;
            } else if (key === 'soundEnabled') {
              next.soundEnabled = raw === 'true';
            } else if (key === 'autoSkipCinematics') {
              next.autoSkipCinematics = raw === 'true';
            } else if (key === 'invertCameraX') {
              next.invertCameraX = raw === 'true';
            }
            this.save = { ...this.save, settings: next };
            this.callbacks.onUpdateSettings(next);
            this.renderModal();
          });
        });
      };

      bindSetting('quality');
      bindSetting('soundEnabled');
      bindSetting('autoSkipCinematics');
      bindSetting('invertCameraX');
      return;
    }

    if (this.activeModal === 'archive') {
      const unlockedLevels = this.levels
        .filter((l) => Boolean(this.save?.records[l.id]?.cleared))
        .sort((a, b) => {
          if (Boolean(a.isStragglerHunt) !== Boolean(b.isStragglerHunt)) {
            return a.isStragglerHunt ? 1 : -1;
          }
          return a.order - b.order;
        });

      this.modalLayer.innerHTML = `
        <div class="az-modal" style="width:min(620px, 100%);">
          <div class="az-modal-hdr">
            <h2 class="az-modal-title">ARCHIVE</h2>
            <button type="button" class="az-btn az-btn-sm az-btn-ghost" data-close aria-label="Close">
              ${iconSvg('close', 16)}
            </button>
          </div>
          <div class="az-modal-body az-scroll">
            <div class="az-archive-grid">
              ${unlockedLevels
                .map((lvl) => {
                  const rec = this.save?.records[lvl.id];
                  const grade = rec?.bestGrade;
                  const label = lvl.shortName || lvl.name;
                  return `
                    <div class="az-archive-tile az-cleared">
                      <div style="display:flex;align-items:center;justify-content:space-between;gap:4px;">
                        <span class="az-mono" style="font-size:10px;font-weight:800;color:${
                          lvl.isStragglerHunt ? 'var(--az-lamp)' : 'var(--az-ink-muted)'
                        };">${lvl.isStragglerHunt ? 'HUNT' : `R${lvl.region}•0${lvl.order}`}</span>
                        <div style="display:flex;align-items:center;gap:4px;">
                          ${rec?.soloCleared ? `<span style="color:var(--az-cyan);" title="Solo">${iconSvg('solo', 14)}</span>` : ''}
                          ${
                            grade
                              ? `<span class="az-tag" style="border-color:var(--az-emerald);color:var(--az-emerald);">${grade}</span>`
                              : ''
                          }
                        </div>
                      </div>
                      <div style="font-size:13px;font-weight:900;letter-spacing:0.04em;">${esc(label)}</div>
                      <button type="button" class="az-btn az-btn-sm az-btn-brass" data-archive-id="${esc(lvl.id)}">
                        ${iconSvg('play', 13)} GO
                      </button>
                    </div>
                  `;
                })
                .join('')}
            </div>
          </div>
        </div>
      `;

      this.modalLayer.querySelector('[data-close]')?.addEventListener('click', () => this.closeModal());
      this.modalLayer.querySelectorAll<HTMLButtonElement>('[data-archive-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const levelId = btn.dataset.archiveId;
          if (levelId) {
            this.closeModal();
            this.callbacks.onSelectArchiveLevel(levelId);
          }
        });
      });
    }
  }
}
