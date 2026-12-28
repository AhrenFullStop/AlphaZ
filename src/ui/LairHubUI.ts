import {
  MAX_HERO_DEPLOY_SOLO,
  ZOMBIE_CLASSES,
  ZOMBIE_CLASS_ORDER,
  getHeroEffectiveStats,
  getHeroMoodMeta,
} from '../data/classes';
import type {
  AlphaUpgradeSpec,
  HordeCounts,
  LairTab,
  LevelDef,
  SaveState,
  WeaponId,
  ZombieClass,
  ZombieClassSpec,
} from '../types';
import { CLASS_COLOR, CLASS_NAME, CLASS_TAG, classIcon, iconSvg } from './icons';

export interface LairHubCallbacks {
  onBackToMenu: () => void;
  onTabChange?: (tab: LairTab) => void;
  onLaunchMission: (levelId: string, squad: HordeCounts) => void;
  onToggleHero: (zClass: ZombieClass) => void;
  onClearSelectedHeroes: () => void;
  onFeedHero: (zClass: ZombieClass) => void;
  onStarveHero: (zClass: ZombieClass) => void;
  onUpgradeHero: (zClass: ZombieClass) => void;
  onUnlockRavenous: (zClass: ZombieClass) => void;
  onBuyUpgrade: (upgradeId: string) => void;
  onEquipWeapon: (weaponId: WeaponId) => void;
  onBuyC4?: () => void;
  onOpenCoop?: () => void;
}

const UNLOCK_LABELS: Record<ZombieClass, string> = {
  normie: 'ESCAPE BLOCK B',
  crawler: 'CLEAR OAKRIDGE',
  skittish: 'CLEAR STRIP MALL',
  brute: 'CLEAR PINECREST',
  kamikaze: 'CLEAR SUBSTATION',
};

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class LairHubUI {
  private readonly container: HTMLElement;
  private readonly callbacks: LairHubCallbacks;
  private readonly root: HTMLDivElement;

  private save: SaveState | null = null;
  private levels: LevelDef[] = [];
  private specMap = new Map<ZombieClass, ZombieClassSpec>();
  private upgrades: AlphaUpgradeSpec[] = [];

  private activeTab: LairTab = 'war_table';
  private selectedLevelId: string | null = null;
  private visible = false;

  constructor(container: HTMLElement, callbacks: LairHubCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.root = document.createElement('div');
    this.root.className = 'az-lair-root az-hidden';
    this.container.appendChild(this.root);
  }

  public show(
    save: SaveState,
    levels: LevelDef[],
    zombieSpecs: ZombieClassSpec[],
    upgrades: AlphaUpgradeSpec[],
    initialTab: LairTab = 'war_table',
    preselectLevelId?: string
  ): void {
    this.save = save;
    this.levels = levels;
    this.upgrades = upgrades;
    this.specMap.clear();
    for (const spec of zombieSpecs) {
      this.specMap.set(spec.id, spec);
    }

    this.activeTab = this.sanitizeTab(initialTab);
    this.visible = true;

    const visibleLevels = this.getVisibleLevels();
    if (preselectLevelId && visibleLevels.some((l) => l.id === preselectLevelId)) {
      this.selectedLevelId = preselectLevelId;
    } else if (!this.selectedLevelId || !visibleLevels.some((l) => l.id === this.selectedLevelId)) {
      const nextUncleared = visibleLevels.find(
        (l) => !l.isStragglerHunt && !save.records[l.id]?.cleared
      );
      this.selectedLevelId = (nextUncleared ?? visibleLevels[0])?.id ?? null;
    }

    this.render();
    this.root.classList.remove('az-hidden');
  }

  public refresh(save: SaveState): void {
    this.save = save;
    this.activeTab = this.sanitizeTab(this.activeTab);
    const visibleLevels = this.getVisibleLevels();
    if (!this.selectedLevelId || !visibleLevels.some((l) => l.id === this.selectedLevelId)) {
      this.selectedLevelId = visibleLevels[0]?.id ?? null;
    }
    if (this.visible) {
      this.render();
    }
  }

  public setTab(tab: LairTab): void {
    this.activeTab = this.sanitizeTab(tab);
    this.callbacks.onTabChange?.(this.activeTab);
    if (this.visible) {
      this.render();
    }
  }

  public hide(): void {
    this.visible = false;
    this.root.classList.add('az-hidden');
  }

  public dispose(): void {
    this.root.remove();
  }

  private sanitizeTab(tab: LairTab): LairTab {
    if (!this.save) return 'war_table';
    if (tab === 'mutagen_bench' && !this.save.unlockedFeatures.lairHub) {
      return 'war_table';
    }
    return tab;
  }

  private getVisibleLevels(): LevelDef[] {
    if (!this.save) return [];
    const records = this.save.records;
    const strongholds = this.levels.filter((l) => !l.isStragglerHunt);

    let maxClearedOrder = -1;
    for (const lvl of strongholds) {
      if (records[lvl.id]?.cleared && lvl.order > maxClearedOrder) {
        maxClearedOrder = lvl.order;
      }
    }
    const maxUnlockedOrder = maxClearedOrder + 1;
    const mission1Cleared = maxClearedOrder >= 1;

    return this.levels.filter((lvl) => {
      if (lvl.isStragglerHunt) {
        return mission1Cleared;
      }
      return Boolean(records[lvl.id]?.cleared) || lvl.order <= maxUnlockedOrder;
    });
  }

  private unlockedHeroClasses(): ZombieClass[] {
    if (!this.save) return [];
    return ZOMBIE_CLASS_ORDER.filter((cls) => Boolean(this.save?.heroes?.[cls]?.unlocked));
  }

  private buildSelectedSquadCounts(): HordeCounts {
    const counts: HordeCounts = { normie: 0, crawler: 0, skittish: 0, brute: 0, kamikaze: 0 };
    if (!this.save) return counts;
    for (const cls of this.save.selectedHeroes.slice(0, MAX_HERO_DEPLOY_SOLO)) {
      if (this.save.heroes[cls]?.unlocked) {
        counts[cls] = 1;
      }
    }
    return counts;
  }

  private colorOf(cls: ZombieClass): string {
    return this.specMap.get(cls)?.color ?? CLASS_COLOR[cls];
  }

  private nameOf(cls: ZombieClass): string {
    return this.specMap.get(cls)?.name ?? CLASS_NAME[cls];
  }

  private render(): void {
    if (!this.save) return;

    const unlockedHeroes = this.unlockedHeroClasses();
    const benchUnlocked =
      this.save.unlockedFeatures.lairHub || this.save.unlockedFeatures.mutagenBench;
    const showC4 = this.save.unlockedFeatures.explosives || this.save.c4Stock > 0;
    const clearedCount = Object.values(this.save.records).filter((r) => r?.cleared).length;
    const playerRank =
      clearedCount === 0 ? 0 : Math.min(6, clearedCount + Math.floor(this.save.upgrades.length / 2));

    this.root.innerHTML = `
      <header class="az-plate az-lair-topbar">
        <div class="az-res-strip">
          <button type="button" class="az-btn az-btn-sm az-btn-ghost" data-action="back-menu" aria-label="Menu" style="padding:0;width:34px;">
            ${iconSvg('menu', 16)}
          </button>
          <div class="az-res-pill az-rank-pill" title="Strain Rank">
            <span class="az-mono">R${playerRank}</span>
          </div>
          <div class="az-res-pill" title="Supplies">
            <span style="color:var(--az-brass);display:flex;">${iconSvg('crate', 14)}</span>
            <span class="az-mono">${this.save.supplies}</span>
          </div>
          <div class="az-res-pill" title="Mutagen">
            <span style="color:var(--az-emerald);display:flex;">${iconSvg('flask', 14)}</span>
            <span class="az-mono">${this.save.mutagen}</span>
          </div>
          <div class="az-res-pill" title="Fresh Meat (Feed Heroes)">
            <span style="color:#f87171;display:flex;">${iconSvg('meat', 14)}</span>
            <span class="az-mono">${this.save.bioFeed}</span>
          </div>
          ${
            showC4
              ? `<div class="az-res-pill" title="C4 Charges">
                  <span style="color:var(--az-orange);display:flex;">${iconSvg('c4', 14)}</span>
                  <span class="az-mono">${this.save.c4Stock}</span>
                </div>`
              : ''
          }
        </div>

        <nav class="az-lair-tabs">
          <button type="button" class="az-tab-btn ${this.activeTab === 'war_table' ? 'az-active' : ''}" data-tab="war_table">
            ${iconSvg('map', 14)}
            <span>MAP</span>
          </button>
          <button type="button" class="az-tab-btn ${this.activeTab === 'roster' ? 'az-active' : ''}" data-tab="roster">
            ${iconSvg('horde', 14)}
            <span>PACK ${unlockedHeroes.length}/5</span>
          </button>
          ${
            benchUnlocked
              ? `<button type="button" class="az-tab-btn ${this.activeTab === 'mutagen_bench' ? 'az-active' : ''}" data-tab="mutagen_bench">
                  ${iconSvg('bench', 14)}
                  <span>MARKET</span>
                </button>`
              : ''
          }
          <button type="button" class="az-tab-btn az-tab-coop" data-action="open-coop" title="2-Player Co-Op + Squad Radio">
            ${iconSvg('coop', 14)}
            <span>CO-OP</span>
          </button>
        </nav>
      </header>

      <main class="az-lair-main">
        ${this.activeTab === 'war_table' ? this.renderWarTable() : ''}
        ${this.activeTab === 'mutagen_bench' ? this.renderMutagenBench() : ''}
        ${this.activeTab === 'roster' ? this.renderPackTab() : ''}
      </main>

      ${
        this.save.lastRadioTicker
          ? `<footer class="az-radio-bar">
              <span style="color:var(--az-brass);display:flex;">${iconSvg('radio', 13)}</span>
              <span class="az-radio-text">${esc(this.save.lastRadioTicker)}</span>
            </footer>`
          : ''
      }
    `;

    this.bindHandlers();
  }

  private renderWarTable(): string {
    if (!this.save) return '';
    const visibleLevels = this.getVisibleLevels();
    const visibleIds = new Set(visibleLevels.map((l) => l.id));
    const selected =
      visibleLevels.find((l) => l.id === this.selectedLevelId) ?? visibleLevels[0] ?? null;

    const allStrongholds = this.levels
      .filter((l) => !l.isStragglerHunt)
      .sort((a, b) => a.order - b.order);
    const unlockedHunts = visibleLevels.filter((l) => Boolean(l.isStragglerHunt));

    const territoryGlows = allStrongholds
      .map((lvl) => {
        const cleared = Boolean(this.save?.records[lvl.id]?.cleared);
        const unlocked = visibleIds.has(lvl.id);
        const fill = cleared
          ? 'rgba(52,211,153,0.16)'
          : unlocked
            ? 'rgba(239,68,68,0.18)'
            : 'rgba(100,116,139,0.09)';
        return `<circle cx="${lvl.mapPin.x}" cy="${lvl.mapPin.y}" r="${unlocked ? 10.5 : 8.5}" fill="${fill}" />`;
      })
      .join('');

    const routeSegments = allStrongholds
      .slice(0, -1)
      .map((fromLvl, idx) => {
        const toLvl = allStrongholds[idx + 1];
        const fromCleared = Boolean(this.save?.records[fromLvl.id]?.cleared);
        const toCleared = Boolean(this.save?.records[toLvl.id]?.cleared);
        const toUnlocked = visibleIds.has(toLvl.id);
        if (fromCleared && toCleared) {
          return `<line x1="${fromLvl.mapPin.x}" y1="${fromLvl.mapPin.y}" x2="${toLvl.mapPin.x}" y2="${toLvl.mapPin.y}" stroke="rgba(52,211,153,0.72)" stroke-width="0.95" />`;
        }
        if (fromCleared && toUnlocked) {
          return `<line class="az-route-active" x1="${fromLvl.mapPin.x}" y1="${fromLvl.mapPin.y}" x2="${toLvl.mapPin.x}" y2="${toLvl.mapPin.y}" stroke="rgba(245,158,11,0.9)" stroke-width="0.95" stroke-dasharray="2.4 1.6" />`;
        }
        return `<line x1="${fromLvl.mapPin.x}" y1="${fromLvl.mapPin.y}" x2="${toLvl.mapPin.x}" y2="${toLvl.mapPin.y}" stroke="rgba(148,163,184,0.34)" stroke-width="0.65" stroke-dasharray="1.2 1.6" />`;
      })
      .join('');

    const strongholdPinsHtml = allStrongholds
      .map((lvl) => {
        const rec = this.save?.records[lvl.id];
        const cleared = Boolean(rec?.cleared);
        const unlocked = visibleIds.has(lvl.id);
        const isSel = selected?.id === lvl.id;
        const label = lvl.shortName || lvl.name;

        if (!unlocked) {
          return `
            <button
              type="button"
              class="az-map-pin az-locked"
              style="left:${lvl.mapPin.x}%;top:${lvl.mapPin.y}%;"
              disabled
              title="Locked — ${esc(lvl.name)}"
            >
              <div class="az-pin-head">
                <span class="az-mono" style="font-size:10px;">${lvl.order}</span>
              </div>
              <span class="az-pin-name">${esc(label)}</span>
            </button>
          `;
        }

        const nodeText = rec?.bestGrade ? rec.bestGrade : `${lvl.order}`;
        return `
          <button
            type="button"
            class="az-map-pin ${cleared ? 'az-cleared' : ''} ${isSel ? 'az-selected' : ''}"
            style="left:${lvl.mapPin.x}%;top:${lvl.mapPin.y}%;"
            data-pin-id="${esc(lvl.id)}"
            title="${esc(lvl.name)}"
          >
            <div class="az-pin-head">
              <span>${esc(nodeText)}</span>
              ${lvl.nemesisId ? `<span class="az-pin-skull">${iconSvg('skull', 10)}</span>` : ''}
            </div>
            <span class="az-pin-name">${esc(label)}</span>
          </button>
        `;
      })
      .join('');

    const huntPinsHtml = unlockedHunts
      .map((lvl) => {
        const rec = this.save?.records[lvl.id];
        const cleared = Boolean(rec?.cleared);
        const isSel = selected?.id === lvl.id;
        const label = lvl.shortName || lvl.name;
        return `
          <button
            type="button"
            class="az-map-pin az-hunt ${cleared ? 'az-cleared' : ''} ${isSel ? 'az-selected' : ''}"
            style="left:${lvl.mapPin.x}%;top:${lvl.mapPin.y}%;"
            data-pin-id="${esc(lvl.id)}"
            title="${esc(lvl.name)}"
          >
            <div class="az-pin-head">
              <span>+</span>
            </div>
            <span class="az-pin-name">${esc(label)}</span>
          </button>
        `;
      })
      .join('');

    return `
      <div class="az-wartable-map">
        <svg class="az-wartable-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <g stroke="rgba(148,163,184,0.08)" stroke-width="0.25">
            <line x1="20" y1="0" x2="20" y2="100" />
            <line x1="40" y1="0" x2="40" y2="100" />
            <line x1="60" y1="0" x2="60" y2="100" />
            <line x1="80" y1="0" x2="80" y2="100" />
            <line x1="0" y1="25" x2="100" y2="25" />
            <line x1="0" y1="50" x2="100" y2="50" />
            <line x1="0" y1="75" x2="100" y2="75" />
          </g>
          <g fill="none" stroke="rgba(226,232,240,0.08)" stroke-width="0.35">
            <ellipse cx="17" cy="24" rx="16" ry="11" />
            <ellipse cx="17" cy="24" rx="10" ry="6.5" />
            <ellipse cx="82" cy="54" rx="15" ry="13" />
            <ellipse cx="82" cy="54" rx="9" ry="7.5" />
            <ellipse cx="52" cy="18" rx="18" ry="8" />
          </g>
          <path d="M 38 100 Q 43 76 50 56 T 60 18 Q 62 8 64 0" fill="none" stroke="rgba(14,76,94,0.52)" stroke-width="4.2" stroke-linecap="round" />
          <path d="M 38 100 Q 43 76 50 56 T 60 18 Q 62 8 64 0" fill="none" stroke="rgba(56,189,248,0.22)" stroke-width="0.8" />
          <g fill="none" stroke="rgba(251,191,36,0.16)" stroke-linecap="round">
            <path d="M 0 86 Q 22 72 34 52 T 66 20 L 100 10" stroke-width="1.2" />
            <path d="M 24 62 Q 46 66 78 52 L 100 50" stroke-width="0.7" />
            <path d="M 21 24 Q 44 26 70 22" stroke-width="0.65" stroke-dasharray="1.8 1.2" />
          </g>
          <path d="M 46 0 Q 44 36 47 64 T 49 100" fill="none" stroke="rgba(239,68,68,0.38)" stroke-width="0.55" stroke-dasharray="2.4 1.8" />
          ${territoryGlows}
          ${routeSegments}
        </svg>

        <svg class="az-compass-rose" viewBox="0 0 40 40" width="38" height="38" aria-hidden="true">
          <circle cx="20" cy="22" r="14" fill="rgba(8,13,22,0.72)" stroke="rgba(253,230,138,0.48)" stroke-width="1.2" />
          <line x1="20" y1="10" x2="20" y2="34" stroke="rgba(253,230,138,0.45)" stroke-width="1.1" />
          <line x1="8" y1="22" x2="32" y2="22" stroke="rgba(253,230,138,0.35)" stroke-width="1.0" />
          <polygon points="20,9 16.5,20 23.5,20" fill="rgba(253,230,138,0.82)" />
          <text x="20" y="6.8" font-size="7.5" font-weight="900" fill="rgba(253,230,138,0.9)" text-anchor="middle">N</text>
        </svg>

        <div class="az-region-stamp" style="left:10px;top:7px;">SEC-1 // QUARANTINE</div>
        <div class="az-region-stamp" style="right:10px;top:7px;color:rgba(249,115,22,0.62);">SEC-2 // CONTAINMENT</div>

        <div class="az-haven-badge" style="left:38%;top:89%;">
          <span class="az-haven-dot"></span>
          <span>HAVEN CREEK</span>
        </div>

        ${strongholdPinsHtml}
        ${huntPinsHtml}
      </div>

      ${selected ? this.renderTargetCard(selected) : ''}
    `;
  }

  private renderTargetCard(level: LevelDef): string {
    if (!this.save) return '';
    const rec = this.save.records[level.id];
    const unlockedHeroes = this.unlockedHeroClasses();
    const forceSolo = Boolean(level.forceSoloStart) || unlockedHeroes.length === 0;
    const selectedList = forceSolo
      ? []
      : this.save.selectedHeroes.filter((c) => this.save?.heroes[c]?.unlocked).slice(0, MAX_HERO_DEPLOY_SOLO);
    const isSolo = selectedList.length === 0;
    const counters = this.save.adaptation.activeCounters;
    const nemesisName =
      level.nemesisId === 'dale' ? 'DALE' : level.nemesisId === 'mara' ? 'MARA' : null;
    const guardCount = level.guards.filter((g) => g.archetype !== 'civilian').length;
    const civCount = level.guards.filter((g) => g.archetype === 'civilian').length;
    const bldgCount = level.buildings.length;
    const alarmCount = level.obstacles.filter((o) => o.kind === 'alarm_post').length;

    const heroPickChips = unlockedHeroes
      .map((cls) => {
        const hero = this.save!.heroes[cls];
        const eff = getHeroEffectiveStats(hero);
        const moodMeta = getHeroMoodMeta(eff.mood);
        const picked = selectedList.includes(cls);
        const slotIdx = selectedList.indexOf(cls);
        const color = this.colorOf(cls);
        const fullLocked = !picked && selectedList.length >= MAX_HERO_DEPLOY_SOLO;

        return `
          <button
            type="button"
            class="az-hero-pick-chip ${picked ? 'az-picked' : ''} ${eff.mood === 'ravenous' ? 'az-ravenous' : ''}"
            data-toggle-hero="${cls}"
            style="border-color:${picked ? color : 'rgba(148,163,184,0.22)'};"
            title="${esc(hero.callsign)} (${esc(this.nameOf(cls))}) • ${moodMeta.label} (${Math.round(hero.hunger)}%)"
          >
            <span class="az-hpc-top">
              <span style="color:${color};display:flex;">${classIcon(cls, 15)}</span>
              <span class="az-hpc-name">${esc(hero.callsign)}</span>
              ${picked ? `<span class="az-hpc-slot az-mono">${slotIdx === 0 ? 'A' : 'B'}</span>` : `<span class="az-hpc-lv az-mono">L${hero.level}</span>`}
            </span>
            <span class="az-hpc-bar">
              <span class="az-hpc-fill" style="width:${Math.round(hero.hunger)}%;background:${moodMeta.color};"></span>
            </span>
            <span class="az-hpc-mood" style="color:${moodMeta.color};">${fullLocked ? 'MAX 2' : moodMeta.label}</span>
          </button>
        `;
      })
      .join('');

    return `
      <aside class="az-plate az-target-card">
        <div class="az-target-body">
          <div>
            <h2 style="margin:0;font-size:15px;font-weight:900;letter-spacing:0.05em;">${esc(level.shortName || level.name)}</h2>
            <div style="display:flex;align-items:center;gap:4px;margin-top:3px;flex-wrap:wrap;">
              <span class="az-tag" style="color:var(--az-brass);border-color:rgba(245,158,11,0.35);">
                ${iconSvg('crate', 10)} +${level.rewardSupplies}
              </span>
              <span class="az-tag" style="color:var(--az-emerald);border-color:rgba(74,222,128,0.35);">
                ${iconSvg('flask', 10)} +${level.rewardMutagen}
              </span>
              ${
                nemesisName
                  ? `<span class="az-tag" style="color:#fecaca;border-color:rgba(239,68,68,0.55);background:rgba(127,29,29,0.45);">${iconSvg('skull', 10)} ${nemesisName}</span>`
                  : ''
              }
              ${
                rec?.bestGrade
                  ? `<span class="az-tag" style="color:var(--az-emerald);border-color:rgba(74,222,128,0.5);">${rec.bestGrade}</span>`
                  : ''
              }
            </div>
          </div>

          ${
            counters.length > 0
              ? `<div style="display:flex;flex-wrap:wrap;gap:3px;">
                  ${counters
                    .map(
                      (c) =>
                        `<span class="az-tag" style="color:#fed7aa;border-color:rgba(249,115,22,0.4);background:rgba(124,45,18,0.36);">${iconSvg('alert', 10)} ${esc(c)}</span>`
                    )
                    .join('')}
                </div>`
              : ''
          }

          <div class="az-recon-strip az-mono" aria-label="Target recon">
            <span class="az-recon-item" style="color:#fca5a5;">${iconSvg('skull', 10)} ${guardCount}</span>
            <span class="az-recon-item" style="color:#6ee7b7;">${iconSvg('civilian', 10)} ${civCount}</span>
            <span class="az-recon-item" style="color:#cbd5e1;">${iconSvg('building', 10)} ${bldgCount}</span>
            <span class="az-recon-item" style="color:#fbbf24;">${iconSvg('alarm', 10)} ${alarmCount}</span>
          </div>

          ${
            !forceSolo
              ? `
                <div style="display:flex;align-items:center;justify-content:space-between;gap:4px;">
                  <span class="az-mono" style="font-size:10px;font-weight:900;color:var(--az-ink-dim);letter-spacing:0.08em;">
                    DEPLOY HEROES (${selectedList.length}/${MAX_HERO_DEPLOY_SOLO})
                  </span>
                  <button type="button" class="az-btn az-btn-sm ${isSolo ? 'az-btn-brass' : 'az-btn-ghost'}" data-action="squad-solo" style="min-height:22px;padding:0 7px;font-size:9px;">
                    ${iconSvg('solo', 11)} SOLO
                  </button>
                </div>
                <div class="az-hero-pick-grid">
                  ${heroPickChips}
                </div>
              `
              : `<div class="az-tag" style="color:var(--az-cyan);border-color:rgba(56,189,248,0.4);justify-content:center;padding:6px;">
                  ${iconSvg('solo', 13)} SOLO INFILTRATION
                </div>`
          }
        </div>

        <div class="az-target-footer">
          <button type="button" class="az-btn az-btn-go" data-action="launch-mission" style="width:100%;">
            ${iconSvg('play', 14)}
            <span>${isSolo ? 'GO SOLO' : `DEPLOY (${selectedList.length}/${MAX_HERO_DEPLOY_SOLO})`}</span>
          </button>
        </div>
      </aside>
    `;
  }

  private renderPackTab(): string {
    if (!this.save) return '';
    const selectedSet = new Set(this.save.selectedHeroes);
    const bioFeed = this.save.bioFeed;

    const cards = ZOMBIE_CLASS_ORDER.map((cls) => {
      const hero = this.save!.heroes[cls];
      const spec = ZOMBIE_CLASSES[cls];
      const color = this.colorOf(cls);

      if (!hero.unlocked) {
        return `
          <div class="az-pack-card az-pack-locked" style="border-top-color:rgba(148,163,184,0.35);">
            <div class="az-pack-hdr">
              <span class="az-tag" style="color:var(--az-ink-muted);border-color:rgba(148,163,184,0.28);">${esc(CLASS_TAG[cls])}</span>
              <span class="az-mono" style="font-size:9px;color:var(--az-ink-muted);">LOCKED</span>
            </div>
            <div class="az-pack-ico" style="color:rgba(148,163,184,0.45);">${classIcon(cls, 28)}</div>
            <div class="az-pack-title">${esc(spec.defaultCallsign)}</div>
            <div class="az-pack-role">${esc(spec.shortTag)}</div>
            <div class="az-pack-unlock">${esc(UNLOCK_LABELS[cls])}</div>
          </div>
        `;
      }

      const eff = getHeroEffectiveStats(hero);
      const moodMeta = getHeroMoodMeta(eff.mood);
      const isSelected = selectedSet.has(cls);
      const upgCost =
        hero.level < 3
          ? {
              supplies: spec.upgradeCostSupplies[hero.level - 1],
              mutagen: spec.upgradeCostMutagen[hero.level - 1],
            }
          : null;
      const canUpgrade =
        upgCost !== null &&
        this.save!.supplies >= upgCost.supplies &&
        this.save!.mutagen >= upgCost.mutagen;
      const canFeed = bioFeed >= 1 && hero.hunger < 100;
      const canStarve = hero.hunger > 10;
      const ravCost = spec.ravenousMutagenCost;
      const canUnlockRav = !hero.ravenousUnlocked && this.save!.mutagen >= ravCost;

      return `
        <div class="az-pack-card ${isSelected ? 'az-pack-active' : ''} ${eff.mood === 'ravenous' ? 'az-pack-ravenous' : ''}" style="border-top-color:${color};">
          <div class="az-pack-hdr">
            <button
              type="button"
              class="az-pack-slot-btn ${isSelected ? 'az-on' : ''}"
              data-toggle-hero="${cls}"
              style="${isSelected ? `border-color:${color};color:${color};` : ''}"
              title="Toggle into 2-Hero Deployment Squad"
            >
              ${isSelected ? 'DEPLOY' : 'BENCH'}
            </button>
            <span class="az-mono az-pack-lv">LV${hero.level}</span>
          </div>

          <div class="az-pack-identity">
            <span style="color:${color};display:flex;">${classIcon(cls, 22)}</span>
            <div style="min-width:0;">
              <div class="az-pack-title">${esc(hero.callsign)}</div>
              <div class="az-pack-role" style="color:${color};">${esc(spec.shortTag)}</div>
            </div>
          </div>

          <div class="az-pack-traits">
            <div class="az-trait-pro">+ ${esc(spec.pros)}</div>
            <div class="az-trait-con">− ${esc(spec.cons)}</div>
          </div>

          <div class="az-pack-hunger">
            <div class="az-pack-hunger-row">
              <span class="az-mono" style="font-size:9px;font-weight:900;color:${moodMeta.color};">${moodMeta.label}</span>
              <span class="az-mono" style="font-size:9px;color:var(--az-ink-dim);">${Math.round(hero.hunger)}%</span>
            </div>
            <div class="az-bar-track" style="height:5px;">
              <div class="az-bar-fill" style="width:${Math.round(hero.hunger)}%;background:${moodMeta.color};"></div>
            </div>
            <div class="az-mono az-pack-stats">
              <span>HP ${eff.maxHp}</span>
              <span>DMG ${eff.damage}</span>
              <span>SPD ${eff.speed.toFixed(1)}</span>
            </div>
          </div>

          <div class="az-pack-actions">
            <button type="button" class="az-pack-btn az-pack-feed" data-feed-hero="${cls}" ${canFeed ? '' : 'disabled'} title="Feed (-1 Meat → +35% Hunger)">
              ${iconSvg('meat', 11)} FEED
            </button>
            <button type="button" class="az-pack-btn az-pack-starve" data-starve-hero="${cls}" ${canStarve ? '' : 'disabled'} title="Withhold rations (-35% Hunger${hero.ravenousUnlocked ? ' → triggers RAVENOUS!' : ''})">
              STARVE
            </button>
          </div>

          <div class="az-pack-actions">
            ${
              upgCost
                ? `<button type="button" class="az-pack-btn az-pack-upg" data-upgrade-hero="${cls}" ${canUpgrade ? '' : 'disabled'} title="Upgrade to LV${hero.level + 1}">
                    LV${hero.level + 1} (${upgCost.supplies}/${upgCost.mutagen})
                  </button>`
                : `<span class="az-pack-max az-mono">MAX LV3</span>`
            }
            ${
              hero.ravenousUnlocked
                ? `<span class="az-pack-rav-on az-mono" title="Starving (<35%) triggers RAVENOUS berserk!">RAVENOUS</span>`
                : `<button type="button" class="az-pack-btn az-pack-rav" data-unlock-ravenous="${cls}" ${canUnlockRav ? '' : 'disabled'} title="Unlock Tyrant Ravenous mutation (${ravCost} Mutagen)">
                    ${iconSvg('flask', 10)} RAV ${ravCost}
                  </button>`
            }
          </div>
        </div>
      `;
    }).join('');

    return `
      <section class="az-plate az-pack-pane">
        <div class="az-pack-topbar">
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="az-mono" style="font-size:11px;font-weight:900;color:var(--az-lamp);letter-spacing:0.08em;">
              SPECIALIST PACK &bull; MAX ${MAX_HERO_DEPLOY_SOLO} DEPLOYED
            </span>
            <span class="az-tag" style="color:#fca5a5;border-color:rgba(248,113,113,0.4);">
              ${iconSvg('meat', 11)} ${bioFeed} MEAT (BITE HUMANS TO FEED)
            </span>
          </div>
          <span style="font-size:10px;color:var(--az-ink-dim);font-weight:700;">
            WELL-FED = 100% &bull; STARVING = WEAK &bull; RAVENOUS = BERSERK GLASS CANNON
          </span>
        </div>

        <div class="az-pack-grid">
          ${cards}
        </div>
      </section>
    `;
  }

  private renderMutagenBench(): string {
    if (!this.save) return '';
    const canBuyC4 = this.save.supplies >= 15 && this.save.c4Stock < 9;
    const showFirearms =
      this.save.unlockedFeatures.firearms ||
      this.save.unlockedWeapons.some((w) => w !== 'none');

    const selectedHeroes = this.save.selectedHeroes
      .filter((cls) => this.save?.heroes[cls]?.unlocked)
      .slice(0, MAX_HERO_DEPLOY_SOLO);

    const duoSummaryHtml =
      selectedHeroes.length > 0
        ? selectedHeroes
            .map((cls) => {
              const hero = this.save!.heroes[cls];
              const eff = getHeroEffectiveStats(hero);
              const moodMeta = getHeroMoodMeta(eff.mood);
              const color = this.colorOf(cls);
              return `
                <div class="az-evo-tile" style="border-top-color:${color};">
                  <div style="display:flex;align-items:center;justify-content:space-between;width:100%;">
                    <span class="az-tag" style="color:${color};border-color:${color};">LV${hero.level}</span>
                    <span class="az-mono" style="font-size:10px;font-weight:800;color:${moodMeta.color};">${moodMeta.label}</span>
                  </div>
                  <div style="color:${color};padding:2px 0;">${classIcon(cls, 28)}</div>
                  <div style="font-size:13px;font-weight:900;letter-spacing:0.08em;">${esc(hero.callsign)}</div>
                  <div class="az-mono" style="font-size:10px;color:var(--az-ink-dim);">HP ${eff.maxHp} &bull; DMG ${eff.damage}</div>
                </div>
              `;
            })
            .join('')
        : `<div style="grid-column:1/-1;display:flex;align-items:center;justify-content:center;color:var(--az-ink-muted);font-size:11px;font-weight:800;">SOLO LOADOUT ACTIVE</div>`;

    const weapons: Array<{ id: WeaponId; label: string; icon: 'bite' | 'pistol' | 'shotgun' }> = [
      { id: 'none', label: 'BITE', icon: 'bite' },
      { id: 'pistol', label: 'PISTOL', icon: 'pistol' },
      { id: 'shotgun', label: 'SHOTGUN', icon: 'shotgun' },
    ];

    const weaponBtns = weapons
      .map((w) => {
        const unlocked = w.id === 'none' || Boolean(this.save?.unlockedWeapons.includes(w.id));
        const equipped = this.save?.equippedWeapon === w.id;
        return `
          <button
            type="button"
            class="az-btn az-btn-sm ${equipped ? 'az-btn-brass' : 'az-btn-ghost'}"
            data-equip-weapon="${w.id}"
            ${unlocked ? '' : 'disabled'}
          >
            ${iconSvg(w.icon, 15)}
            <span>${w.label}</span>
          </button>
        `;
      })
      .join('');

    const upgTiles = this.upgrades
      .map((upg) => {
        const owned = Boolean(this.save?.upgrades.includes(upg.id));
        const reqMet =
          !upg.requiresStrongholdId || Boolean(this.save?.records[upg.requiresStrongholdId]?.cleared);
        const canAfford =
          (this.save?.supplies ?? 0) >= upg.supplyCost &&
          (this.save?.mutagen ?? 0) >= upg.mutagenCost;
        const canBuy = !owned && reqMet && canAfford;

        return `
          <div class="az-upg-tile ${owned ? 'az-owned' : ''}">
            <div>
              <div style="font-size:12px;font-weight:900;letter-spacing:0.04em;">${esc(upg.name)}</div>
              <div style="font-size:10px;font-weight:800;color:${
                upg.category === 'explosive' ? 'var(--az-orange)' : 'var(--az-emerald)'
              };letter-spacing:0.06em;margin-top:2px;">
                ${esc(upg.statTag)}
              </div>
            </div>
            ${
              owned
                ? `<span class="az-tag" style="color:var(--az-emerald);border-color:rgba(74,222,128,0.45);justify-content:center;">OWNED</span>`
                : !reqMet
                  ? `<span class="az-tag" style="color:var(--az-ink-muted);justify-content:center;">LOCKED</span>`
                  : `<button type="button" class="az-btn az-btn-sm ${canBuy ? 'az-btn-brass' : ''}" data-buy-upgrade="${esc(upg.id)}" ${canBuy ? '' : 'disabled'} style="width:100%;">
                      ${upg.supplyCost > 0 ? `<span style="display:inline-flex;align-items:center;gap:3px;">${iconSvg('crate', 12)}${upg.supplyCost}</span>` : ''}
                      ${upg.mutagenCost > 0 ? `<span style="display:inline-flex;align-items:center;gap:3px;">${iconSvg('flask', 12)}${upg.mutagenCost}</span>` : ''}
                    </button>`
            }
          </div>
        `;
      })
      .join('');

    const c4Unlocked = this.save.unlockedFeatures.explosives;

    return `
      <div class="az-bench-layout">
        <section class="az-plate az-bench-pane">
          <div class="az-pane-hdr">
            <span>ACTIVE DUO</span>
            <button type="button" class="az-btn az-btn-sm az-btn-ghost" data-tab="roster" style="min-height:22px;padding:0 8px;font-size:10px;">
              MANAGE PACK
            </button>
          </div>
          <div class="az-evo-grid">${duoSummaryHtml}</div>
        </section>

        <section class="az-plate az-bench-pane">
          <div class="az-pane-hdr" style="padding:5px 10px;">
            <span style="display:inline-flex;align-items:center;gap:7px;">
              <img src="./art/portrait_shopkeeper.jpg" alt="Mags" style="width:24px;height:24px;border-radius:6px;object-fit:cover;border:1.5px solid #f59e0b;" />
              <span>HAVEN CREEK MARKET</span>
            </span>
            ${
              c4Unlocked
                ? `<button type="button" class="az-btn az-btn-sm ${canBuyC4 ? 'az-btn-brass' : 'az-btn-ghost'}" data-buy-c4 ${canBuyC4 ? '' : 'disabled'} style="min-height:24px;padding:0 8px;font-size:10px;">
                    +1 C4 &bull; 15
                  </button>`
                : ''
            }
          </div>
          ${showFirearms ? `<div class="az-weapon-row">${weaponBtns}</div>` : ''}
          <div class="az-upg-grid">
            ${upgTiles}
          </div>
        </section>
      </div>
    `;
  }

  private bindHandlers(): void {
    this.root.querySelector('[data-action="back-menu"]')?.addEventListener('click', () => {
      this.callbacks.onBackToMenu();
    });

    this.root.querySelector('[data-action="open-coop"]')?.addEventListener('click', () => {
      this.callbacks.onOpenCoop?.();
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab as LairTab | undefined;
        if (tab) this.setTab(tab);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-pin-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.pinId;
        if (id) {
          this.selectedLevelId = id;
          this.render();
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-toggle-hero]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cls = btn.dataset.toggleHero as ZombieClass | undefined;
        if (cls) this.callbacks.onToggleHero(cls);
      });
    });

    this.root.querySelector('[data-action="squad-solo"]')?.addEventListener('click', () => {
      this.callbacks.onClearSelectedHeroes();
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-feed-hero]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cls = btn.dataset.feedHero as ZombieClass | undefined;
        if (cls) this.callbacks.onFeedHero(cls);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-starve-hero]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cls = btn.dataset.starveHero as ZombieClass | undefined;
        if (cls) this.callbacks.onStarveHero(cls);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-upgrade-hero]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cls = btn.dataset.upgradeHero as ZombieClass | undefined;
        if (cls) this.callbacks.onUpgradeHero(cls);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-unlock-ravenous]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cls = btn.dataset.unlockRavenous as ZombieClass | undefined;
        if (cls) this.callbacks.onUnlockRavenous(cls);
      });
    });

    this.root.querySelector('[data-action="launch-mission"]')?.addEventListener('click', () => {
      const visible = this.getVisibleLevels();
      const target = visible.find((l) => l.id === this.selectedLevelId) ?? visible[0];
      if (!target) return;
      const squad: HordeCounts = target.forceSoloStart
        ? { normie: 0, crawler: 0, skittish: 0, brute: 0, kamikaze: 0 }
        : this.buildSelectedSquadCounts();
      this.callbacks.onLaunchMission(target.id, squad);
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-buy-upgrade]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.buyUpgrade;
        if (id) this.callbacks.onBuyUpgrade(id);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-equip-weapon]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const wid = btn.dataset.equipWeapon as WeaponId;
        this.callbacks.onEquipWeapon(wid);
      });
    });

    this.root.querySelector('[data-buy-c4]')?.addEventListener('click', () => {
      this.callbacks.onBuyC4?.();
    });
  }
}
