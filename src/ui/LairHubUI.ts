import {
  HERO_COSMETICS,
  HERO_SKILL_TREES,
  MAX_HERO_DEPLOY_SOLO,
  ZOMBIE_CLASSES,
  ZOMBIE_CLASS_ORDER,
  getHeroEffectiveStats,
  getHeroMoodMeta,
  getHeroXpProgress,
} from '../data/classes';
import { STRAIN_COLOR, STRAIN_TYPE_BY_CLASS } from '../data/colosseumMoves';
import { heroPortraitSvg } from './heroPortraits';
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
  onUnlockSkill?: (zClass: ZombieClass, nodeId: string) => void;
  onBuyCosmetic?: (zClass: ZombieClass, cosmeticId: string) => void;
  /** Hero Lab 3D turntable focus (null when the lab is not showing). */
  onHeroLabFocus?: (zClass: ZombieClass | null, cosmeticId: string) => void;
  /** Drag-rotate the 3D Hero showcase (radians). */
  onOrbitHero?: (dxRad: number) => void;
  /** Enter The Pit turn-based Zombie Colosseum. */
  onEnterColosseum?: () => void;
  /** Persist Cole's traveled route node on the Region World Map. */
  onMoveWorldNode?: (nodeId: string) => void;
  /** Open Options > Move the buttons customizer. */
  onOpenButtonCustomizer?: () => void;
  /** Click/tap directly on the 3D garage canvas (NDC -1..1) to pick a station. */
  onPickGarageCanvas?: (ndcX: number, ndcY: number) => void;
}

const UNLOCK_LABELS: Record<ZombieClass, string> = {
  normie: 'ESCAPE BLOCK B',
  crawler: 'OUTPOST ZERO OR THE PIT T1',
  skittish: 'MILLBROOK OR THE PIT T2',
  brute: 'PINECREST OR THE PIT T3',
  kamikaze: 'SUBSTATION OR THE PIT T3',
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
  private labHero: ZombieClass | null = null;
  private labTab: 'skills' | 'look' | 'care' = 'skills';
  private labNode: string | null = null;
  private labCosmetic: string | null = null;
  private selectedLevelId: string | null = null;
  private activeWorldNode: string = 'haven_base';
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
    this.activeWorldNode = save.worldMapNodeId ?? 'haven_base';
    if (preselectLevelId && visibleLevels.some((l) => l.id === preselectLevelId)) {
      this.selectedLevelId = preselectLevelId;
      this.activeWorldNode = preselectLevelId;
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
    this.callbacks.onHeroLabFocus?.(null, 'default');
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
          <button type="button" class="az-tab-btn ${this.activeTab === 'war_table' ? 'az-active' : ''}" data-tab="war_table" title="Haven Valley Region World Map">
            ${iconSvg('map', 14)}
            <span>WORLD MAP</span>
          </button>
          <button type="button" class="az-tab-btn ${this.activeTab === 'garage' ? 'az-active' : ''}" data-tab="garage" title="3D Boardroom & Garage">
            ${iconSvg('building', 14)}
            <span>BASE</span>
          </button>
          <button type="button" class="az-tab-btn ${this.activeTab === 'roster' ? 'az-active' : ''}" data-tab="roster" title="3D Zombie Squad Lab">
            ${iconSvg('horde', 14)}
            <span>PACK ${unlockedHeroes.length}/5</span>
          </button>
          ${
            this.callbacks.onEnterColosseum
              ? `<button type="button" class="az-tab-btn az-tab-pit" data-action="enter-colosseum" title="The Pit — Turn-Based Zombie Colosseum">
                  ${iconSvg('skull', 14)}
                  <span>THE PIT</span>
                </button>`
              : ''
          }
          ${
            benchUnlocked
              ? `<button type="button" class="az-tab-btn ${this.activeTab === 'mutagen_bench' ? 'az-active' : ''}" data-tab="mutagen_bench">
                  ${iconSvg('bench', 14)}
                  <span>GEAR</span>
                </button>`
              : ''
          }
          <button type="button" class="az-tab-btn az-tab-coop" data-action="open-coop" title="2-Player Co-Op + Squad Radio">
            ${iconSvg('coop', 14)}
            <span>CO-OP</span>
          </button>
          ${
            this.callbacks.onOpenButtonCustomizer
              ? `<button type="button" class="az-tab-btn" data-action="move-buttons" title="Options > Move the buttons" style="padding:0 8px;">
                  ${iconSvg('gear', 14)}
                </button>`
              : ''
          }
        </nav>
      </header>

      <main class="az-lair-main">
        ${this.activeTab === 'garage' ? this.renderGarageStage() : ''}
        ${this.activeTab === 'war_table' ? this.renderWarTable() : ''}
        ${this.activeTab === 'mutagen_bench' ? this.renderMutagenBench() : ''}
        ${this.activeTab === 'roster' ? this.renderPackTab() : ''}
      </main>

      ${
        this.activeTab !== 'garage' && this.save.lastRadioTicker
          ? `<footer class="az-radio-bar">
              <span style="color:var(--az-brass);display:flex;">${iconSvg('radio', 13)}</span>
              <span class="az-radio-text">${esc(this.save.lastRadioTicker)}</span>
            </footer>`
          : ''
      }
    `;

    this.root.classList.toggle('az-lab-mode', this.activeTab === 'roster');
    this.root.classList.toggle('az-garage-mode', this.activeTab === 'garage');
    this.bindHandlers();
    this.bindLabHandlers();
    this.bindGarageHandlers();
    if (this.activeTab === 'roster' && this.labHero) {
      const eq = this.labCosmetic ?? this.save.heroes[this.labHero]?.equippedCosmetic ?? 'default';
      this.callbacks.onHeroLabFocus?.(this.labHero, eq);
    } else {
      this.callbacks.onHeroLabFocus?.(null, 'default');
    }
  }

  private renderGarageStage(): string {
    return `
      <div class="az-garage-stage" data-garage-stage>
        <button type="button" class="az-station-tag" data-station-tag="war_table" style="--st-c:#f59e0b;left:28%;top:58%;">
          ${iconSvg('map', 12)}<span>WAR TABLE</span>
        </button>
        <button type="button" class="az-station-tag" data-station-tag="heroes" style="--st-c:#4ade80;left:54%;top:36%;">
          ${iconSvg('horde', 12)}<span>HERO LAB</span>
        </button>
        <button type="button" class="az-station-tag" data-station-tag="workbench" style="--st-c:#38bdf8;left:78%;top:48%;">
          ${iconSvg('bench', 12)}<span>WORKBENCH</span>
        </button>
        <button type="button" class="az-station-tag" data-station-tag="colosseum" style="--st-c:#f97316;left:58%;top:22%;">
          ${iconSvg('skull', 12)}<span>THE PIT ARENA</span>
        </button>
        <div class="az-garage-hint">BOARDROOM HUB • TAP ANY 3D STATION</div>
      </div>
    `;
  }

  public updateStationTags(
    points: Array<{ id: 'heroes' | 'war_table' | 'workbench' | 'colosseum'; x: number; y: number; visible: boolean }>
  ): void {
    if (!this.visible || this.activeTab !== 'garage') return;
    const stage = this.root.querySelector<HTMLElement>('[data-garage-stage]');
    if (!stage) return;
    const rect = this.root.getBoundingClientRect();
    const sRect = stage.getBoundingClientRect();
    for (const pt of points) {
      const el = stage.querySelector<HTMLButtonElement>(`[data-station-tag="${pt.id}"]`);
      if (!el) continue;
      if (!pt.visible) {
        el.style.display = 'none';
        continue;
      }
      el.style.display = 'inline-flex';
      const px = rect.left + pt.x * rect.width - sRect.left;
      const py = rect.top + pt.y * rect.height - sRect.top;
      el.style.left = `${Math.max(46, Math.min(sRect.width - 46, px)).toFixed(1)}px`;
      el.style.top = `${Math.max(28, Math.min(sRect.height - 28, py)).toFixed(1)}px`;
    }
  }

  private bindGarageHandlers(): void {
    const stage = this.root.querySelector<HTMLElement>('[data-garage-stage]');
    if (!stage) return;
    stage.querySelectorAll<HTMLButtonElement>('[data-station-tag]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const st = btn.dataset.stationTag;
        if (st === 'war_table') this.setTab('war_table');
        else if (st === 'heroes') this.setTab('roster');
        else if (st === 'workbench') {
          if (this.save?.unlockedFeatures.lairHub || this.save?.unlockedFeatures.mutagenBench) {
            this.setTab('mutagen_bench');
          }
        } else if (st === 'colosseum') {
          this.callbacks.onEnterColosseum?.();
        }
      });
    });
    stage.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('button')) return;
      const ndcX = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ndcY = -(e.clientY / Math.max(1, window.innerHeight)) * 2 + 1;
      this.callbacks.onPickGarageCanvas?.(ndcX, ndcY);
    });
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
          <line x1="38" y1="87" x2="64" y2="87" stroke="rgba(249,115,22,0.75)" stroke-width="0.95" stroke-dasharray="2.0 1.4" />
          <line x1="38" y1="87" x2="21" y2="66" stroke="rgba(74,222,128,0.65)" stroke-width="0.9" />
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

        <button
          type="button"
          class="az-map-pin az-pin-base ${this.activeWorldNode === 'haven_base' ? 'az-selected' : ''}"
          style="left:38%;top:87%;"
          data-world-node="haven_base"
          title="Haven Creek Boardroom (Home Base)"
        >
          <div class="az-pin-head">${iconSvg('building', 12)}</div>
          <span class="az-pin-name">BOARDROOM</span>
        </button>

        <button
          type="button"
          class="az-map-pin az-pin-pit ${this.activeWorldNode === 'the_pit' ? 'az-selected' : ''}"
          style="left:64%;top:87%;"
          data-world-node="the_pit"
          title="The Pit — Turn-Based Zombie Colosseum"
        >
          <div class="az-pin-head">${iconSvg('skull', 12)}</div>
          <span class="az-pin-name">THE PIT</span>
        </button>

        ${strongholdPinsHtml}
        ${huntPinsHtml}

        ${this.renderColePawn(allStrongholds, unlockedHunts)}
      </div>

      ${
        this.activeWorldNode === 'the_pit'
          ? this.renderColosseumDossier()
          : this.activeWorldNode === 'haven_base'
            ? this.renderBoardroomDossier()
            : selected
              ? this.renderTargetCard(selected)
              : ''
      }
    `;
  }

  private renderColePawn(strongholds: LevelDef[], hunts: LevelDef[]): string {
    let px = 38;
    let py = 87;
    if (this.activeWorldNode === 'the_pit') {
      px = 64;
      py = 87;
    } else if (this.activeWorldNode !== 'haven_base') {
      const found =
        strongholds.find((l) => l.id === this.activeWorldNode) ??
        hunts.find((l) => l.id === this.activeWorldNode);
      if (found) {
        px = found.mapPin.x;
        py = found.mapPin.y;
      }
    }
    return `
      <div class="az-wm-pawn" style="left:${px}%;top:${py}%;" aria-hidden="true">
        <img src="./art/portrait_cole.jpg" alt="Cole" />
        <span>COLE</span>
      </div>
    `;
  }

  private renderColosseumDossier(): string {
    if (!this.save) return '';
    const tier = Math.min(4, (this.save.colosseumTier ?? 0) + 1);
    const wins = this.save.colosseumWins ?? 0;
    const picks = this.save.selectedHeroes.filter((c) => this.save?.heroes[c]?.unlocked).slice(0, MAX_HERO_DEPLOY_SOLO);
    return `
      <aside class="az-plate az-target-card az-dossier-pit">
        <div class="az-target-body">
          <div class="az-dossier-kicker" style="color:#fb923c;">TURN-BASED BIO-ARENA</div>
          <h2 style="margin:0;font-size:17px;font-weight:900;letter-spacing:0.06em;">THE PIT COLOSSEUM</h2>
          <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:4px;">
            <span class="az-tag" style="color:#fb923c;border-color:rgba(249,115,22,0.5);">TIER ${tier}/4</span>
            <span class="az-tag" style="color:#4ade80;border-color:rgba(74,222,128,0.45);">${wins} WINS</span>
          </div>
          <p class="az-dossier-desc">Command your 2-Zombie squad from the stands in Pokémon-style turn-based bouts. Earn Battle XP, level up fighters (Lv 1→5), and DOMINATE weakened wild specialists to recruit them!</p>
          <div class="az-pit-mini-squad">
            ${picks
              .map((cls) => {
                const h = this.save!.heroes[cls];
                const xp = getHeroXpProgress(h);
                const col = STRAIN_COLOR[STRAIN_TYPE_BY_CLASS[cls]];
                return `<div class="az-pms-chip" style="border-color:${col};">
                  ${heroPortraitSvg(cls, 28)}
                  <div><b>${esc(h.callsign)}</b> <span class="az-mono">LV${h.level}</span><div class="az-pms-xp"><i style="width:${Math.round(xp.ratio * 100)}%;background:${col};"></i></div></div>
                </div>`;
              })
              .join('')}
          </div>
        </div>
        <button type="button" class="az-btn az-btn-go az-launch-btn" data-action="enter-colosseum" style="width:100%;">
          ${iconSvg('skull', 16)}<span>ENTER THE PIT</span>
        </button>
      </aside>
    `;
  }

  private renderBoardroomDossier(): string {
    if (!this.save) return '';
    const unlocked = this.unlockedHeroClasses();
    return `
      <aside class="az-plate az-target-card az-dossier-base">
        <div class="az-target-body">
          <div class="az-dossier-kicker" style="color:#4ade80;">HOME BASE • SAFE ZONE</div>
          <h2 style="margin:0;font-size:17px;font-weight:900;letter-spacing:0.06em;">HAVEN BOARDROOM</h2>
          <p class="az-dossier-desc">Inspect your 3D Zombie Squad on the turntable, unlock branching skill trees & 3D cosmetics, stock gear at Mags' market, or tap any destination on the Region Map to travel.</p>
          <div class="az-pit-mini-squad">
            ${unlocked
              .slice(0, 3)
              .map((cls) => {
                const h = this.save!.heroes[cls];
                const col = STRAIN_COLOR[STRAIN_TYPE_BY_CLASS[cls]];
                return `<div class="az-pms-chip" style="border-color:${col};">${heroPortraitSvg(cls, 26)}<div><b>${esc(h.callsign)}</b> <span class="az-mono">LV${h.level}</span></div></div>`;
              })
              .join('')}
          </div>
        </div>
        <div style="display:flex;gap:6px;">
          <button type="button" class="az-btn az-btn-brass" data-tab="roster" style="flex:1;">HERO LAB</button>
          <button type="button" class="az-btn az-btn-go" data-tab="garage" style="flex:1;">3D BASE</button>
        </div>
      </aside>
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
    const save = this.save;
    const unlocked = this.unlockedHeroClasses();
    if (!this.labHero || !save.heroes[this.labHero]?.unlocked) {
      this.labHero = save.selectedHeroes[0] ?? unlocked[0] ?? null;
      this.labNode = null;
      this.labCosmetic = null;
    }
    const selectedSet = save.selectedHeroes;

    const strip = ZOMBIE_CLASS_ORDER.map((cls) => {
      const hero = save.heroes[cls];
      const color = this.colorOf(cls);
      const active = this.labHero === cls;
      const slotIdx = selectedSet.indexOf(cls);
      if (!hero.unlocked) {
        return `
          <button type="button" class="az-lab-av az-lab-av-locked" data-lab-hero="${cls}" title="${esc(UNLOCK_LABELS[cls])}">
            <span class="az-lab-av-lock">?</span>
          </button>`;
      }
      return `
        <button type="button" class="az-lab-av ${active ? 'az-on' : ''}" data-lab-hero="${cls}" style="--hc:${color};" title="${esc(hero.callsign)}">
          <span class="az-lab-av-ico">${heroPortraitSvg(cls, 36)}</span>
          ${slotIdx >= 0 ? `<span class="az-lab-av-slot az-mono">${slotIdx === 0 ? 'A' : 'B'}</span>` : ''}
        </button>`;
    }).join('');

    if (!this.labHero) {
      return `
        <div class="az-lab">
          <div class="az-lab-stage"><div class="az-lab-strip">${strip}</div></div>
          <aside class="az-plate az-lab-drawer"><div class="az-lab-empty">NO HEROES YET<br/><span>FREE THEM IN THE VALLEY</span></div></aside>
        </div>`;
    }

    const cls = this.labHero;
    const hero = save.heroes[cls];
    const spec = ZOMBIE_CLASSES[cls];
    const color = this.colorOf(cls);
    const eff = getHeroEffectiveStats(hero);
    const moodMeta = getHeroMoodMeta(eff.mood);
    const deployed = selectedSet.includes(cls);
    const slotIdx = selectedSet.indexOf(cls);

    const tabBtn = (id: 'skills' | 'look' | 'care', label: string): string =>
      `<button type="button" class="az-lab-tab ${this.labTab === id ? 'az-on' : ''}" data-lab-tab="${id}">${label}</button>`;

    let body = '';
    let footer = '';

    if (this.labTab === 'skills') {
      const nodes = HERO_SKILL_TREES[cls];
      const owned = new Set(hero.unlockedSkills);
      const stateOf = (n: (typeof nodes)[number]): 'owned' | 'open' | 'locked' =>
        owned.has(n.id) ? 'owned' : n.requires.every((r) => owned.has(r)) ? 'open' : 'locked';
      const lines = nodes
        .flatMap((n) =>
          n.requires.map((r) => {
            const from = nodes.find((x) => x.id === r);
            if (!from) return '';
            const on = owned.has(r) && owned.has(n.id);
            const live = owned.has(r) && !owned.has(n.id);
            return `<line x1="${from.treeX}" y1="${from.treeY}" x2="${n.treeX}" y2="${n.treeY}" class="${on ? 'az-ln-on' : live ? 'az-ln-live' : ''}" />`;
          }),
        )
        .join('');
      const nodeBtns = nodes
        .map((n) => {
          const st = stateOf(n);
          const sel = this.labNode === n.id;
          return `
            <button type="button" class="az-sk-node az-sk-${st} ${sel ? 'az-sel' : ''}" data-sk-node="${n.id}" style="left:${n.treeX}%;top:${n.treeY}%;--hc:${color};">
              <span class="az-sk-ring">${st === 'owned' ? '✓' : ['I', 'II', 'III'][n.tier]}</span>
              <span class="az-sk-name">${esc(n.name)}</span>
            </button>`;
        })
        .join('');
      body = `
        <div class="az-sk-tree">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" class="az-sk-lines" style="--hc:${color};">${lines}</svg>
          ${nodeBtns}
        </div>`;
      const sel = nodes.find((n) => n.id === this.labNode);
      if (sel) {
        const st = stateOf(sel);
        const afford = save.supplies >= sel.supplyCost && save.mutagen >= sel.mutagenCost;
        footer = `
          <div class="az-lab-detail">
            <div class="az-lab-detail-txt"><b>${esc(sel.name)}</b><span>${esc(sel.shortDesc)}</span></div>
            ${
              st === 'owned'
                ? `<span class="az-tag" style="color:var(--az-emerald);">OWNED</span>`
                : st === 'locked'
                  ? `<span class="az-tag" style="color:var(--az-ink-muted);">LOCKED</span>`
                  : `<button type="button" class="az-btn az-btn-sm ${afford ? 'az-btn-brass' : ''}" data-sk-buy="${sel.id}" ${afford ? '' : 'disabled'}>
                      ${iconSvg('crate', 11)}${sel.supplyCost} ${iconSvg('flask', 11)}${sel.mutagenCost}
                    </button>`
            }
          </div>`;
      } else {
        footer = `<div class="az-lab-detail az-lab-hint">TAP A NODE</div>`;
      }
    } else if (this.labTab === 'look') {
      const cosmetics = HERO_COSMETICS[cls];
      const preview = this.labCosmetic ?? hero.equippedCosmetic;
      body = `
        <div class="az-look-grid">
          ${cosmetics
            .map((c) => {
              const own = hero.unlockedCosmetics.includes(c.id);
              const eq = hero.equippedCosmetic === c.id;
              const sel = preview === c.id;
              return `
                <button type="button" class="az-look-card ${sel ? 'az-sel' : ''} ${eq ? 'az-eq' : ''}" data-look="${c.id}" style="--ac:${c.accentHex};">
                  <span class="az-look-swatch"></span>
                  <span class="az-look-name">${esc(c.name)}</span>
                  <span class="az-look-tag">${eq ? 'EQUIPPED' : own ? 'OWNED' : `${c.supplyCost} SUP`}</span>
                </button>`;
            })
            .join('')}
        </div>`;
      const c = cosmetics.find((x) => x.id === preview) ?? cosmetics[0];
      const own = hero.unlockedCosmetics.includes(c.id);
      const eq = hero.equippedCosmetic === c.id;
      const afford = save.supplies >= c.supplyCost;
      footer = `
        <div class="az-lab-detail">
          <div class="az-lab-detail-txt"><b>${esc(c.name)}</b><span>${esc(c.tagline)}</span></div>
          ${
            eq
              ? `<span class="az-tag" style="color:var(--az-emerald);">EQUIPPED</span>`
              : `<button type="button" class="az-btn az-btn-sm ${own || afford ? 'az-btn-brass' : ''}" data-look-buy="${c.id}" ${own || afford ? '' : 'disabled'}>
                  ${own ? 'EQUIP' : `${iconSvg('crate', 11)}${c.supplyCost} BUY`}
                </button>`
          }
        </div>`;
    } else {
      const upgCost =
        hero.level < 3
          ? { supplies: spec.upgradeCostSupplies[hero.level - 1], mutagen: spec.upgradeCostMutagen[hero.level - 1] }
          : null;
      const canUpgrade = upgCost !== null && save.supplies >= upgCost.supplies && save.mutagen >= upgCost.mutagen;
      const canFeed = save.bioFeed >= 1 && hero.hunger < 100;
      const canStarve = hero.hunger > 10;
      const ravCost = spec.ravenousMutagenCost;
      const canRav = !hero.ravenousUnlocked && save.mutagen >= ravCost;
      body = `
        <div class="az-care">
          <div class="az-care-stats az-mono">
            <span>HP <b>${eff.maxHp}</b></span><span>DMG <b>${eff.damage}</b></span><span>SPD <b>${eff.speed.toFixed(1)}</b></span><span>LV <b>${hero.level}</b></span>
          </div>
          <div class="az-care-hunger">
            <span class="az-mono" style="color:${moodMeta.color};font-weight:900;">${moodMeta.label}</span>
            <div class="az-bar-track" style="height:6px;flex:1;"><div class="az-bar-fill" style="width:${Math.round(hero.hunger)}%;background:${moodMeta.color};"></div></div>
            <span class="az-mono">${Math.round(hero.hunger)}%</span>
          </div>
          <div class="az-care-pros"><span class="az-trait-pro">+ ${esc(spec.pros)}</span><span class="az-trait-con">− ${esc(spec.cons)}</span></div>
          <div class="az-care-btns">
            <button type="button" class="az-pack-btn az-pack-feed" data-feed-hero="${cls}" ${canFeed ? '' : 'disabled'}>${iconSvg('meat', 11)} FEED ${save.bioFeed}</button>
            <button type="button" class="az-pack-btn az-pack-starve" data-starve-hero="${cls}" ${canStarve ? '' : 'disabled'}>STARVE</button>
            ${
              upgCost
                ? `<button type="button" class="az-pack-btn az-pack-upg" data-upgrade-hero="${cls}" ${canUpgrade ? '' : 'disabled'}>LV${hero.level + 1} · ${upgCost.supplies}/${upgCost.mutagen}</button>`
                : `<span class="az-pack-max az-mono">MAX LV3</span>`
            }
            ${
              hero.ravenousUnlocked
                ? `<span class="az-pack-rav-on az-mono">RAVENOUS</span>`
                : `<button type="button" class="az-pack-btn az-pack-rav" data-unlock-ravenous="${cls}" ${canRav ? '' : 'disabled'}>${iconSvg('flask', 10)} RAV ${ravCost}</button>`
            }
          </div>
        </div>`;
    }

    return `
      <div class="az-lab">
        <div class="az-lab-stage" data-lab-stage>
          <div class="az-lab-strip">${strip}</div>
          <div class="az-lab-nameplate" style="--hc:${color};">
            <div class="az-lab-nm">${esc(hero.callsign)} <span class="az-mono">LV${hero.level}</span> <span class="az-strain-pill" style="background:${STRAIN_COLOR[STRAIN_TYPE_BY_CLASS[cls]]};">${STRAIN_TYPE_BY_CLASS[cls]}</span></div>
            <div class="az-lab-role" style="color:${color};">${esc(spec.shortTag)} &bull; ${Math.round(getHeroXpProgress(hero).ratio * 100)}% XP</div>
            <button type="button" class="az-lab-deploy ${deployed ? 'az-on' : ''}" data-toggle-hero="${cls}" style="--hc:${color};">
              ${deployed ? `DEPLOYED · SLOT ${slotIdx === 0 ? 'A' : 'B'}` : 'BENCHED · TAP TO DEPLOY'}
            </button>
          </div>
          <div class="az-lab-drag-hint">DRAG TO ROTATE</div>
        </div>
        <aside class="az-plate az-lab-drawer">
          <div class="az-lab-tabs">${tabBtn('skills', 'SKILLS')}${tabBtn('look', 'LOOK')}${tabBtn('care', 'CARE')}</div>
          <div class="az-lab-body">${body}</div>
          ${footer}
        </aside>
      </div>`;
  }

  private bindLabHandlers(): void {
    this.root.querySelectorAll<HTMLButtonElement>('[data-lab-hero]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cls = btn.dataset.labHero as ZombieClass | undefined;
        if (!cls || !this.save?.heroes[cls]?.unlocked) return;
        this.labHero = cls;
        this.labNode = null;
        this.labCosmetic = null;
        this.render();
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-lab-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.labTab = btn.dataset.labTab as 'skills' | 'look' | 'care';
        if (this.labTab !== 'look') this.labCosmetic = null;
        this.render();
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-sk-node]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.labNode = btn.dataset.skNode ?? null;
        this.render();
      });
    });
    this.root.querySelector<HTMLButtonElement>('[data-sk-buy]')?.addEventListener('click', (e) => {
      const id = (e.currentTarget as HTMLElement).dataset.skBuy;
      if (id && this.labHero) this.callbacks.onUnlockSkill?.(this.labHero, id);
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-look]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.labCosmetic = btn.dataset.look ?? null;
        this.render();
      });
    });
    this.root.querySelector<HTMLButtonElement>('[data-look-buy]')?.addEventListener('click', (e) => {
      const id = (e.currentTarget as HTMLElement).dataset.lookBuy;
      if (id && this.labHero) {
        this.callbacks.onBuyCosmetic?.(this.labHero, id);
        this.labCosmetic = id;
      }
    });

    // Drag-to-rotate the 3D Hero on the stage area (not on buttons)
    const stage = this.root.querySelector<HTMLElement>('[data-lab-stage]');
    if (stage) {
      let lastX: number | null = null;
      stage.addEventListener('pointerdown', (e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        lastX = e.clientX;
        stage.setPointerCapture(e.pointerId);
      });
      stage.addEventListener('pointermove', (e) => {
        if (lastX === null) return;
        const dx = e.clientX - lastX;
        lastX = e.clientX;
        this.callbacks.onOrbitHero?.(dx * 0.012);
      });
      const end = (): void => {
        lastX = null;
      };
      stage.addEventListener('pointerup', end);
      stage.addEventListener('pointercancel', end);
    }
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

    this.root.querySelectorAll('[data-action="enter-colosseum"]').forEach((el) => {
      el.addEventListener('click', () => this.callbacks.onEnterColosseum?.());
    });
    this.root.querySelector('[data-action="move-buttons"]')?.addEventListener('click', () => {
      this.callbacks.onOpenButtonCustomizer?.();
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-world-node]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nid = btn.dataset.worldNode;
        if (!nid) return;
        this.activeWorldNode = nid;
        this.callbacks.onMoveWorldNode?.(nid);
        this.render();
      });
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
          this.activeWorldNode = id;
          this.callbacks.onMoveWorldNode?.(id);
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
