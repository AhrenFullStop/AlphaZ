import type { RaidSummary, WeaponId } from '../types';

export interface DebriefCallbacks {
  onReturnToLair: () => void;
  onReplay: () => void;
}

const WEAPON_DISPLAY: Record<WeaponId, string> = {
  none: 'Unarmed',
  pistol: 'SUPPRESSED PISTOL',
  shotgun: 'TRENCH SHOTGUN',
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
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
    const netSupplies = summary.suppliesEarned - summary.upkeepPaid;
    const outcomeText = summary.victory
      ? 'STRONGHOLD CLEARED'
      : summary.retreated
        ? 'TACTICAL RETREAT'
        : 'RAID FAILED';
    const outcomeColor = summary.victory
      ? 'var(--az-emerald-bright)'
      : summary.retreated
        ? 'var(--az-amber)'
        : 'var(--az-red)';

    const badgesHtml =
      summary.badges.length > 0
        ? `
          <div style="display:flex;flex-wrap:wrap;gap:6px;">
            ${summary.badges
              .map((badge) => {
                const upper = badge.toUpperCase();
                const accent = upper.includes('SOLO')
                  ? 'var(--az-cyan)'
                  : upper.includes('BLAST') || upper.includes('CRAWLER')
                    ? 'var(--az-amber)'
                    : upper.includes('UNSEEN')
                      ? 'var(--az-violet)'
                      : 'var(--az-emerald-bright)';
                return `<span class="az-pill" style="border-color:${accent};color:${accent};">★ ${escapeHtml(badge)}</span>`;
              })
              .join('')}
          </div>
        `
        : '';

    const weaponBanner =
      summary.newlyUnlockedWeapon && summary.newlyUnlockedWeapon !== 'none'
        ? `
          <div class="az-unlock-banner">
            🔫 NEW SALVAGED FIREARM UNLOCKED: ${WEAPON_DISPLAY[summary.newlyUnlockedWeapon]} — EQUIP AT MUTAGEN BENCH
          </div>
        `
        : '';

    const nemesisBanner = summary.nemesisOutcome
      ? `<div class="az-nemesis-box">⚠ ${escapeHtml(summary.nemesisOutcome)}</div>`
      : '';

    const gainedParts: string[] = [];
    if (summary.gainedShamblers > 0) gainedParts.push(`+${summary.gainedShamblers} Shambler`);
    if (summary.gainedCrawlers > 0) gainedParts.push(`+${summary.gainedCrawlers} Crawler`);

    this.root.innerHTML = `
      <section class="az-debrief-card">
        <header class="az-debrief-header">
          <div>
            <div style="font-size:11px;font-weight:900;letter-spacing:0.16em;color:${outcomeColor};">
              ${outcomeText} &bull; <span class="az-mono">${formatDuration(summary.durationSec)}</span>
              ${summary.soloRun ? ' &bull; <span style="color:var(--az-cyan);">SOLO RUN</span>' : ''}
            </div>
            <h2 style="margin:3px 0 0;font-size:20px;font-weight:900;">${escapeHtml(summary.levelName)}</h2>
          </div>
          <div class="az-rank-stamp az-grade-${summary.grade}" aria-label="Rank ${summary.grade}">
            ${summary.grade}
          </div>
        </header>

        <div class="az-debrief-body az-scroll">
          ${badgesHtml}
          ${weaponBanner}
          ${nemesisBanner}

          <div class="az-debrief-cols">
            <!-- Left: Combat & Horde Stats -->
            <div class="az-debrief-box">
              <div class="az-bp-section-title" style="margin:0 0 2px;">RAID TELEMETRY</div>
              <div class="az-stat-line">
                <span style="color:var(--az-text-dim);">Humans Bitten</span>
                <span class="az-mono" style="font-weight:800;color:var(--az-emerald-bright);">${summary.humansBitten}</span>
              </div>
              <div class="az-stat-line">
                <span style="color:var(--az-text-dim);">Humans Shot</span>
                <span class="az-mono" style="font-weight:800;color:var(--az-yellow);">${summary.humansShot}</span>
              </div>
              <div class="az-stat-line">
                <span style="color:var(--az-text-dim);">Blast-Crawlers Created</span>
                <span class="az-mono" style="font-weight:800;color:var(--az-cyan);">${summary.crawlersCreatedFromBlast}</span>
              </div>
              <div class="az-stat-line">
                <span style="color:var(--az-text-dim);">Zombies Lost</span>
                <span class="az-mono" style="font-weight:800;color:${summary.zombiesLost > 0 ? 'var(--az-red)' : 'var(--az-emerald-bright)'};">${summary.zombiesLost}</span>
              </div>
              ${
                gainedParts.length > 0
                  ? `<div class="az-stat-line" style="border-top:1px solid var(--az-border);padding-top:4px;margin-top:2px;">
                      <span style="color:var(--az-text-dim);">New Recruits</span>
                      <span class="az-mono" style="font-weight:800;color:var(--az-emerald-bright);">${escapeHtml(gainedParts.join(', '))}</span>
                    </div>`
                  : ''
              }
            </div>

            <!-- Right: Economy Ledger -->
            <div class="az-debrief-box">
              <div class="az-bp-section-title" style="margin:0 0 2px;">ECONOMY LEDGER</div>
              <div class="az-stat-line">
                <span style="color:var(--az-text-dim);">Supplies Earned</span>
                <span class="az-mono" style="font-weight:800;color:var(--az-amber);">+${summary.suppliesEarned}</span>
              </div>
              <div class="az-stat-line">
                <span style="color:var(--az-text-dim);">Horde Upkeep Paid</span>
                <span class="az-mono" style="font-weight:800;color:#fca5a5;">−${summary.upkeepPaid}</span>
              </div>
              <div class="az-stat-line" style="border-top:1px solid var(--az-border);padding-top:4px;">
                <span style="font-weight:800;">Net Supplies</span>
                <span class="az-mono" style="font-weight:900;color:${netSupplies >= 0 ? 'var(--az-emerald-bright)' : 'var(--az-red)'};">
                  ${netSupplies >= 0 ? '+' : ''}${netSupplies}
                </span>
              </div>
              ${
                summary.unfedLost > 0
                  ? `<div class="az-stat-line">
                      <span style="color:#fca5a5;font-weight:700;">Unfed Wandered Off</span>
                      <span class="az-mono" style="font-weight:900;color:var(--az-red);">−${summary.unfedLost}</span>
                    </div>`
                  : ''
              }
              <div class="az-stat-line">
                <span style="color:var(--az-text-dim);">Mutagen Earned</span>
                <span class="az-mono" style="font-weight:800;color:var(--az-emerald-bright);">+${summary.mutagenEarned} ⚗</span>
              </div>
            </div>
          </div>

          <div class="az-alpha-quote">
            <strong style="color:var(--az-emerald-bright);font-style:normal;">ALPHA Z:</strong>
            “${escapeHtml(summary.alphaDebrief)}”
          </div>

          <div class="az-radio-ticker" style="margin-top:2px;">
            <span class="az-radio-tag">📻 VALLEY RADIO</span>
            <span class="az-radio-msg">${escapeHtml(summary.radioHeadline)}</span>
          </div>
        </div>

        <footer class="az-debrief-footer">
          <button type="button" class="az-btn" data-action="replay">REPLAY</button>
          <button type="button" class="az-btn az-btn-primary" data-action="return-lair">RETURN TO LAIR ▶</button>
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
