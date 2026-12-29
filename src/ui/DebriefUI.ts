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
  syringe: { label: 'SYRINGE', icon: 'pistol' },
  crossbow: { label: 'CROSSBOW', icon: 'pistol' },
  flare: { label: 'FLARE GUN', icon: 'shotgun' },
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

    const heroUnlockHtml = summary.unlockedHeroClass
      ? `<div class="az-tag" style="padding:3px 7px;font-size:9.5px;border-color:var(--az-cyan);color:var(--az-cyan);background:rgba(12,74,110,0.42);gap:5px;">
          ${classIcon(summary.unlockedHeroClass, 13)}
          <span>HERO: ${esc(summary.unlockedHeroClass.toUpperCase())}</span>
        </div>`
      : '';

    const traitHtml = summary.capturedTrait
      ? `<div class="az-tag" style="padding:3px 7px;font-size:9.5px;border-color:#facc15;color:#fde047;background:rgba(113,63,18,0.42);gap:5px;">
          ${iconSvg('auto', 11)}
          <span>TRAIT: ${esc(summary.capturedTrait.replace(/_/g, ' ').toUpperCase())}</span>
        </div>`
      : '';

    const logHtml = summary.discoveredLogTitle
      ? `<div class="az-tag" style="padding:3px 7px;font-size:9.5px;border-color:var(--az-cyan);color:#bae6fd;background:rgba(12,74,110,0.38);gap:5px;">
          ${iconSvg('radio', 11)}
          <span>LOG: ${esc(summary.discoveredLogTitle)}</span>
        </div>`
      : '';

    const md = summary.masteryDelta;
    const masteryStripHtml = md
      ? `<div class="az-debrief-mastery az-mono">
          <span>PREDATOR <b>+${md.predator} XP</b></span>
          <span>MARKSMAN <b>+${md.marksman} XP</b></span>
          <span>PACK ALPHA <b>+${md.packAlpha} XP</b></span>
          ${summary.baseJobSupplies || summary.baseJobMutagen ? `<span style="color:#4ade80;">BASE +${summary.baseJobSupplies ?? 0}/+${summary.baseJobMutagen ?? 0}</span>` : ''}
          ${summary.factionAlignment && summary.factionAlignment !== 'neutral' ? `<span style="color:#f59e0b;">${summary.factionAlignment === 'elena_alliance' ? 'ELENA ALLIANCE' : 'APEX DOMINION'}</span>` : ''}
        </div>`
      : '';

    const unlockChips = [heroUnlockHtml, traitHtml, logHtml, featureUnlockHtml, weaponUnlockHtml].filter(Boolean);
    const unlockRowHtml = unlockChips.length
      ? `<div style="display:flex;flex-wrap:wrap;gap:5px;align-items:center;">${unlockChips.join('')}</div>`
      : '';

    const bioFeed = summary.bioFeedGained ?? 0;
    const recruitChips: string[] = [];
    if (bioFeed > 0) {
      recruitChips.push(
        `<span class="az-tag az-mono" style="color:#fca5a5;border-color:rgba(248,113,113,0.45);">${iconSvg('meat', 12)} +${bioFeed} MEAT</span>`
      );
    }
    if (summary.bonusSuppliesLooted > 0) {
      recruitChips.push(
        `<span class="az-tag az-mono" style="color:var(--az-lamp);border-color:rgba(245,158,11,0.4);">${iconSvg('cache', 12)} +${summary.bonusSuppliesLooted}</span>`
      );
    }

    const totalTurned = summary.humansBitten;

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
            <h2 style="margin:2px 0 0;font-size:16px;font-weight:900;letter-spacing:0.04em;">${esc(summary.levelName)}</h2>
          </div>
          <div class="az-grade-stamp az-${summary.grade}" aria-label="Grade ${summary.grade}">
            ${summary.grade}
          </div>
        </header>

        <div class="az-debrief-body">
          ${badgesHtml}
          ${unlockRowHtml}
          ${masteryStripHtml}

          <!-- Minimal Icon Telemetry Grid -->
          <div class="az-stat-grid">
            <div class="az-stat-tile">
              <span style="color:var(--az-emerald);">${iconSvg('bite', 18)}</span>
              <span class="az-stat-val az-mono">${totalTurned}</span>
              <span class="az-stat-lbl">BITTEN</span>
            </div>
            <div class="az-stat-tile">
              <span style="color:var(--az-lamp);">${iconSvg('shoot', 18)}</span>
              <span class="az-stat-val az-mono">${summary.humansShot}</span>
              <span class="az-stat-lbl">SHOT</span>
            </div>
            <div class="az-stat-tile">
              <span style="color:#f87171;">${iconSvg('meat', 18)}</span>
              <span class="az-stat-val az-mono">+${bioFeed}</span>
              <span class="az-stat-lbl">MEAT</span>
            </div>
            <div class="az-stat-tile">
              <span style="color:${summary.zombiesLost > 0 ? 'var(--az-crimson)' : 'var(--az-ink-muted)'};">${iconSvg('skull', 18)}</span>
              <span class="az-stat-val az-mono">${summary.zombiesLost}</span>
              <span class="az-stat-lbl">KO'D</span>
            </div>
          </div>

          <!-- Visual Supply + Mutagen Ledger Bar -->
          <div class="az-ledger-bar">
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
              <span class="az-mono" style="display:inline-flex;align-items:center;gap:4px;font-weight:800;color:var(--az-brass);">
                ${iconSvg('crate', 15)} +${summary.suppliesEarned}
              </span>
              ${
                summary.upkeepPaid > 0
                  ? `<span class="az-mono" style="font-weight:800;color:#fca5a5;">−${summary.upkeepPaid}</span>
                     <span class="az-mono" style="font-weight:900;color:${net >= 0 ? 'var(--az-emerald)' : 'var(--az-crimson)'};">= ${net >= 0 ? '+' : ''}${net}</span>`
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
