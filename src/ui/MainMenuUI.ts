import type { GameSettings, GraphicsQuality, LevelDef, SaveState } from '../types';
import { ensureOrientationBanner } from './TouchControls';

export interface MainMenuCallbacks {
  onContinue: () => void;
  onNewCampaign: () => void;
  onSelectArchiveLevel: (levelId: string) => void;
  onUpdateSettings: (settings: GameSettings) => void;
}

type ActiveModal = 'none' | 'settings' | 'archive' | 'confirm_new';

function escapeHtml(text: string): string {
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

  private hasCampaignProgress(): boolean {
    if (!this.save) return false;
    const anyCleared = Object.values(this.save.records).some((r) => r.cleared);
    if (anyCleared) return true;
    if (this.save.upgrades.length > 0) return true;
    const evolved =
      this.save.roster.runner +
      this.save.roster.brute +
      this.save.roster.crawler +
      this.save.roster.screamer;
    return evolved > 0;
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
    const hasProgress = this.hasCampaignProgress();
    const clearedCount = this.save
      ? this.levels.filter((l) => !l.isStragglerHunt && this.save?.records[l.id]?.cleared).length
      : 0;
    const totalStrongholds = this.levels.filter((l) => !l.isStragglerHunt).length;

    this.root.innerHTML = `
      <div>
        <div class="az-menu-hero">
          <div class="az-menu-eyebrow">
            <span class="az-eye-pair" aria-hidden="true">
              <span class="az-eye-dot"></span>
              <span class="az-eye-dot"></span>
            </span>
            <span>STEALTH HEIST &amp; HORDE TACTICS</span>
          </div>
          <h1 class="az-menu-title">ALPHA <span>Z</span></h1>
          <p class="az-menu-subtitle">LEAD THE IDIOTS. TAKE THE VALLEY.</p>
        </div>

        <div class="az-menu-actions">
          <button type="button" class="az-btn az-btn-primary" data-action="continue">
            <span>${hasProgress ? 'CONTINUE CAMPAIGN' : 'START CAMPAIGN'}</span>
            <span>${hasProgress && totalStrongholds > 0 ? `${clearedCount}/${totalStrongholds} ▶` : '▶'}</span>
          </button>
          ${
            hasProgress
              ? `<button type="button" class="az-btn" data-action="new">
                  <span>NEW CAMPAIGN</span>
                  <span style="color:var(--az-text-muted);font-size:11px;">RESET</span>
                </button>`
              : ''
          }
          <button type="button" class="az-btn" data-action="archive">
            <span>RAID ARCHIVE</span>
            <span style="color:var(--az-cyan);font-size:11px;">REPLAY</span>
          </button>
          <button type="button" class="az-btn az-btn-ghost" data-action="settings">
            <span>SETTINGS</span>
            <span style="color:var(--az-text-muted);font-size:11px;">⚙</span>
          </button>
        </div>
      </div>

      <div class="az-menu-footer">
        <span>TWO-THUMB TOUCH &bull; WASD + MOUSE PARITY</span>
        <span class="az-mono">ALPHA Z // VALLEY BUILD</span>
      </div>
    `;

    this.root.querySelector('[data-action="continue"]')?.addEventListener('click', () => {
      this.callbacks.onContinue();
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
        <div class="az-modal" style="max-width:420px;">
          <div class="az-modal-header">
            <h2 class="az-modal-title" style="color:var(--az-red);">WIPE CAMPAIGN SAVE?</h2>
            <button type="button" class="az-btn az-btn-sm az-btn-ghost" data-close>✕</button>
          </div>
          <div class="az-modal-body">
            <p style="margin:0;color:var(--az-text-dim);font-size:13px;">
              Starting a new campaign resets your Lair roster, Mutagen evolutions, salvaged firearms, and cleared strongholds.
            </p>
            <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:6px;">
              <button type="button" class="az-btn az-btn-ghost" data-close>CANCEL</button>
              <button type="button" class="az-btn az-btn-danger" data-confirm-new>RESET &amp; START NEW</button>
            </div>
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
          <div class="az-modal-header">
            <h2 class="az-modal-title">SETTINGS</h2>
            <button type="button" class="az-btn az-btn-sm az-btn-ghost" data-close>✕</button>
          </div>
          <div class="az-modal-body az-scroll">
            <div class="az-setting-row">
              <div>
                <div class="az-setting-label">Graphics Quality</div>
                <div class="az-setting-sub">Shadow map &amp; volumetric light budget</div>
              </div>
              <div class="az-segmented" data-setting="quality">
                ${qualities
                  .map(
                    (q) =>
                      `<button type="button" class="${s.quality === q ? 'az-active' : ''}" data-val="${q}">${q}</button>`
                  )
                  .join('')}
              </div>
            </div>

            <div class="az-setting-row">
              <div>
                <div class="az-setting-label">Sound FX &amp; Ambience</div>
                <div class="az-setting-sub">Procedural WebAudio stealth &amp; horde cues</div>
              </div>
              <div class="az-segmented" data-setting="soundEnabled">
                <button type="button" class="${s.soundEnabled ? 'az-active' : ''}" data-val="true">ON</button>
                <button type="button" class="${!s.soundEnabled ? 'az-active' : ''}" data-val="false">OFF</button>
              </div>
            </div>

            <div class="az-setting-row">
              <div>
                <div class="az-setting-label">Auto-Skip Go-Code Cuts</div>
                <div class="az-setting-sub">Stay in continuous raid view on breach</div>
              </div>
              <div class="az-segmented" data-setting="autoSkipCinematics">
                <button type="button" class="${s.autoSkipCinematics ? 'az-active' : ''}" data-val="true">ON</button>
                <button type="button" class="${!s.autoSkipCinematics ? 'az-active' : ''}" data-val="false">OFF</button>
              </div>
            </div>

            <div class="az-setting-row">
              <div>
                <div class="az-setting-label">Invert Camera X</div>
                <div class="az-setting-sub">Reverse horizontal touch/mouse orbit</div>
              </div>
              <div class="az-segmented" data-setting="invertCameraX">
                <button type="button" class="${s.invertCameraX ? 'az-active' : ''}" data-val="true">ON</button>
                <button type="button" class="${!s.invertCameraX ? 'az-active' : ''}" data-val="false">OFF</button>
              </div>
            </div>
          </div>
        </div>
      `;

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
      const sorted = [...this.levels].sort((a, b) => {
        if (Boolean(a.isStragglerHunt) !== Boolean(b.isStragglerHunt)) {
          return a.isStragglerHunt ? 1 : -1;
        }
        return a.order - b.order;
      });

      this.modalLayer.innerHTML = `
        <div class="az-modal" style="width:min(680px, 100%);">
          <div class="az-modal-header">
            <h2 class="az-modal-title">RAID ARCHIVE</h2>
            <button type="button" class="az-btn az-btn-sm az-btn-ghost" data-close>✕</button>
          </div>
          <div class="az-modal-body az-scroll">
            <div class="az-archive-grid">
              ${sorted
                .map((lvl) => {
                  const rec = this.save?.records[lvl.id];
                  const cleared = Boolean(rec?.cleared);
                  const grade = rec?.bestGrade;
                  const tag = lvl.isStragglerHunt ? 'AMBUSH HUNT' : `REGION ${lvl.region} • #${lvl.order}`;
                  return `
                    <div class="az-archive-card ${cleared ? 'az-cleared' : ''}">
                      <div>
                        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
                          <span style="font-size:10px;font-weight:800;letter-spacing:0.08em;color:${
                            lvl.isStragglerHunt ? 'var(--az-yellow)' : 'var(--az-moonlight)'
                          };">${tag}</span>
                          ${
                            grade
                              ? `<span class="az-pill" style="border-color:var(--az-emerald);color:var(--az-emerald-bright);">RANK ${grade}</span>`
                              : `<span class="az-pill" style="color:var(--az-text-muted);">UNCLAIMED</span>`
                          }
                        </div>
                        <div style="font-size:13px;font-weight:800;margin-top:4px;">${escapeHtml(lvl.name)}</div>
                        <div style="font-size:11px;color:var(--az-text-muted);">${escapeHtml(lvl.subtitle)}</div>
                        <div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:6px;">
                          ${rec?.soloCleared ? '<span class="az-pill" style="color:var(--az-cyan);border-color:rgba(56,189,248,0.45);">SOLO GHOST</span>' : ''}
                          ${rec?.zeroLossCleared ? '<span class="az-pill" style="color:var(--az-emerald-bright);border-color:rgba(34,197,94,0.45);">0 LOSSES</span>' : ''}
                        </div>
                      </div>
                      <button type="button" class="az-btn az-btn-sm ${cleared ? 'az-btn-cyan' : 'az-btn-primary'}" data-archive-id="${escapeHtml(lvl.id)}">
                        DEPLOY TO BASE ▶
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
