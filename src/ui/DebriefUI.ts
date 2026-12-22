import type { RaidSummary, WeaponId } from '../types';
import { classIcon, iconSvg } from './icons';

export interface DebriefCallbacks {
  onReturnToLair: () => void;
  onReplay: () => void;
}

const WEAPON_META: Record<WeaponId, { label: string; icon: 'bite' | 'pistol' | 'shotgun' }> = {
  none: { label: 'UNARMED', icon: 'bite' },
  pistol: { label: 'PISTOL', icon: 'pistol' },
  shotgun: { label: 'SHOTGUN', icon: 'shotgun' },
};

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtTime(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, '0')}`;
}

export class DebriefUI {
  private readonly container: HTMLElement;
  private readonly callbacks: DebriefCallbacks;
  private readonly root: HTMLDivElement;

  constructor(container: HTMLElement, callbacks: DebriefCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.root = document.createElement('div');
    this.root.className = 'az-debrief-root az-hidden';
    this.container.appendChild(this.root);
  }

  public show(summary: RaidSummary): void {
    const net = summary.suppliesEarned - summary.upkeepPaid;
    const statusLabel = summary.victory ? 'CLEARED' : summary.retreated ? 'RETREAT' : 'FAILED';
    const statusColor = summary.victory
      ? 'var(--az-emerald)'
      : summary.retreated
        ? 'var(--az-brass)'
        : 'var(--az-crimson)';

    const badgesHtml =
      summary.badges.length > 0
        ? `<div style="display:flex;flex-wrap:wrap;gap:5px;">
            ${summary.badges
              .map(
                (b) =>
                  `<span class="az-tag" style="border-color:rgba(245,158,11,0.45);color:var(--az-lamp);">${esc(b)}</span>`
              )
              .join('')}
          </div>`
        : '';

    const featureUnlockHtml = summary.newlyUnlockedFeature
      ? `<div class="az-tag" style="padding:6px 10px;border-color:var(--az-brass);color:var(--az-lamp);background:rgba(120,53,15,0.34);gap:7px;">
          ${iconSvg('auto', 15)}
          <span>UNLOCKED: ${esc(summary.newlyUnlockedFeature)}</span>
        </div>`
      : '';

    const weaponUnlockHtml =
      summary.newlyUnlockedWeapon && summary.newlyUnlockedWeapon !== 'none'
        ? `<div class="az-tag" style="padding:6px 10px;border-color:var(--az-emerald);color:var(--az-emerald);background:rgba(20,83,45,0.34);gap:7px;">
            ${iconSvg(WEAPON_META[summary.newlyUnlockedWeapon].icon, 16)}
            <span>UNLOCKED: ${WEAPON_META[summary.newlyUnlockedWeapon].label}</span>
          </div>`
        : '';

    const recruitChips: string[] = [];
    if (summary.gainedNormies > 0) {
      recruitChips.push(
        `<span class="az-tag az-mono" style="color:var(--az-emerald);border-color:rgba(74,222,128,0.4);">${classIcon('normie', 12)} +${summary.gainedNormies}</span>`
      );
    }
    if (summary.gainedCrawlers > 0) {
      recruitChips.push(
        `<span class="az-tag az-mono" style="color:var(--az-cyan);border-color:rgba(56,189,248,0.4);">${classIcon('crawler', 12)} +${summary.gainedCrawlers}</span>`
      );
    }
    if (summary.bonusSuppliesLooted > 0) {
      recruitChips.push(
        `<span class="az-tag az-mono" style="color:var(--az-lamp);border-color:rgba(245,158,11,0.4);">${iconSvg('cache', 12)} +${summary.bonusSuppliesLooted}</span>`
      );
    }

    const totalTurned = summary.humansBitten + summary.civiliansTurned;

    this.root.innerHTML = `
      <section class="az-debrief-card">
        <header class="az-debrief-hdr">
          <div>
            <div style="display:flex;align-items:center;gap:8px;font-size:10px;font-weight:900;letter-spacing:0.14em;color:${statusColor};">
              <span>${statusLabel}</span>
              <span class="az-mono" style="color:var(--az-ink-muted);">${fmtTime(summary.durationSec)}</span>
              ${summary.soloRun ? `<span style="color:var(--az-cyan);display:inline-flex;align-items:center;gap:3px;">${iconSvg('solo', 12)} SOLO</span>` : ''}
              ${summary.alarmTriggered ? `<span style="color:var(--az-crimson);display:inline-flex;align-items:center;gap:3px;">${iconSvg('alarm', 12)}</span>` : ''}
            </div>
            <h2 style="margin:3px 0 0;font-size:18px;font-weight:900;letter-spacing:0.04em;">${esc(summary.levelName)}</h2>
          </div>
          <div class="az-grade-stamp az-${summary.grade}" aria-label="Grade ${summary.grade}">
            ${summary.grade}
          </div>
        </header>

        <div class="az-debrief-body az-scroll">
          ${badgesHtml}
          ${featureUnlockHtml}
          ${weaponUnlockHtml}

          <!-- Minimal Icon Telemetry Grid -->
          <div class="az-stat-grid">
            <div class="az-stat-tile">
              <span style="color:var(--az-emerald);">${iconSvg('bite', 18)}</span>
              <span class="az-stat-val az-mono">${totalTurned}</span>
              <span class="az-stat-lbl">TURNED</span>
            </div>
            <div class="az-stat-tile">
              <span style="color:var(--az-lamp);">${iconSvg('shoot', 18)}</span>
              <span class="az-stat-val az-mono">${summary.humansShot}</span>
              <span class="az-stat-lbl">SHOT</span>
            </div>
            <div class="az-stat-tile">
              <span style="color:var(--az-cyan);">${classIcon('crawler', 18)}</span>
              <span class="az-stat-val az-mono">${summary.crawlersCreatedFromBlast}</span>
              <span class="az-stat-lbl">BLAST</span>
            </div>
            <div class="az-stat-tile">
              <span style="color:${summary.zombiesLost > 0 ? 'var(--az-crimson)' : 'var(--az-ink-muted)'};">${iconSvg('skull', 18)}</span>
              <span class="az-stat-val az-mono">${summary.zombiesLost}</span>
              <span class="az-stat-lbl">LOST</span>
            </div>
          </div>

          <!-- Visual Supply - Upkeep Ledger Bar -->
          <div class="az-ledger-bar">
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
              <span class="az-mono" style="display:inline-flex;align-items:center;gap:4px;font-weight:800;color:var(--az-brass);">
                ${iconSvg('crate', 15)} +${summary.suppliesEarned}
              </span>
              <span class="az-mono" style="font-weight:800;color:#fca5a5;">−${summary.upkeepPaid}</span>
              <span class="az-mono" style="font-weight:900;color:${net >= 0 ? 'var(--az-emerald)' : 'var(--az-crimson)'};">
                = ${net >= 0 ? '+' : ''}${net}
              </span>
              ${
                summary.unfedLost > 0
                  ? `<span class="az-tag az-mono" style="color:#fecaca;border-color:var(--az-crimson);">−${summary.unfedLost} UNFED</span>`
                  : ''
              }
            </div>

            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              ${recruitChips.join('')}
              <span class="az-mono" style="display:inline-flex;align-items:center;gap:4px;font-weight:900;color:var(--az-emerald);">
                ${iconSvg('flask', 15)} +${summary.mutagenEarned}
              </span>
            </div>
          </div>

          ${
            summary.alphaDebrief
              ? `<div class="az-alpha-line">“${esc(summary.alphaDebrief)}”</div>`
              : ''
          }
        </div>

        <footer class="az-debrief-ftr">
          <button type="button" class="az-btn az-btn-ghost" data-action="replay">REPLAY</button>
          <button type="button" class="az-btn az-btn-go" data-action="return-lair">
            <span>LAIR</span>
            ${iconSvg('play', 14)}
          </button>
        </footer>
      </section>
    `;

    this.root.querySelector('[data-action="replay"]')?.addEventListener('click', () => {
      this.callbacks.onReplay();
    });
    this.root.querySelector('[data-action="return-lair"]')?.addEventListener('click', () => {
      this.callbacks.onReturnToLair();
    });

    this.root.classList.remove('az-hidden');
  }

  public hide(): void {
    this.root.classList.add('az-hidden');
  }

  public dispose(): void {
    this.root.remove();
  }
}
