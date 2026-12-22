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
  onEvolveZombie: (targetClass: 'crawler' | 'brute') => void;
  onBuyUpgrade: (upgradeId: string) => void;
  onEquipWeapon: (weaponId: WeaponId) => void;
  onDismissZombie: (zombieClass: ZombieClass) => void;
  onBuyC4?: () => void;
}

const ALL_CLASSES: ZombieClass[] = ['normie', 'crawler', 'brute'];
const EVOLVABLE_CLASSES: Array<'crawler' | 'brute'> = ['crawler', 'brute'];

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
  private selectedSquad: HordeCounts = { normie: 0, crawler: 0, brute: 0 };
  private squadInitialized = false;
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

    if (!this.squadInitialized) {
      this.selectedSquad = { ...save.roster };
      this.squadInitialized = true;
    } else {
      this.clampSquadToRoster();
    }

    this.render();
    this.root.classList.remove('az-hidden');
  }

  public refresh(save: SaveState): void {
    this.save = save;
    this.activeTab = this.sanitizeTab(this.activeTab);
    this.clampSquadToRoster();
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
    if (tab === 'mutagen_bench' && !this.save.unlockedFeatures.mutagenBench) {
      return 'war_table';
    }
    if (tab === 'roster' && this.totalOf(this.save.roster) <= 0) {
      return 'war_table';
    }
    return tab;
  }

  /**
   * Organic valley progression: show only cleared strongholds + the next frontier stronghold,
   * and show Straggler Hunts once Mission 1 is cleared.
   */
  private getVisibleLevels(): LevelDef[] {
    if (!this.save) return [];
    const records = this.save.records;
    const strongholds = this.levels.filter((l) => !l.isStragglerHunt);

    let maxClearedOrder = 0;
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

  private clampSquadToRoster(): void {
    if (!this.save) return;
    for (const cls of ALL_CLASSES) {
      this.selectedSquad[cls] = Math.max(
        0,
        Math.min(this.save.roster[cls], this.selectedSquad[cls])
      );
    }
  }

  private totalOf(counts: HordeCounts): number {
    return counts.normie + counts.crawler + counts.brute;
  }

  private upkeepOf(counts: HordeCounts): number {
    let sum = 0;
    for (const cls of ALL_CLASSES) {
      sum += counts[cls] * (this.specMap.get(cls)?.upkeep ?? 1);
    }
    return sum;
  }

  private colorOf(cls: ZombieClass): string {
    return this.specMap.get(cls)?.color ?? CLASS_COLOR[cls];
  }

  private nameOf(cls: ZombieClass): string {
    return this.specMap.get(cls)?.name ?? CLASS_NAME[cls];
  }

  private tagOf(cls: ZombieClass): string {
    return this.specMap.get(cls)?.shortTag ?? CLASS_TAG[cls];
  }

  private render(): void {
    if (!this.save) return;

    const totalHorde = this.totalOf(this.save.roster);
    const totalUpkeep = this.upkeepOf(this.save.roster);
    const overCap = totalUpkeep > this.save.supplies;
    const benchUnlocked = this.save.unlockedFeatures.mutagenBench;
    const showHordeTab = totalHorde > 0;
    const showC4 = this.save.unlockedFeatures.explosives || this.save.c4Stock > 0;

    this.root.innerHTML = `
      <header class="az-plate az-lair-topbar">
        <div class="az-res-strip">
          <button type="button" class="az-btn az-btn-sm az-btn-ghost" data-action="back-menu" aria-label="Menu" style="padding:0;width:36px;">
            ${iconSvg('menu', 17)}
          </button>
          <div class="az-res-pill" title="Supplies">
            <span style="color:var(--az-brass);display:flex;">${iconSvg('crate', 15)}</span>
            <span class="az-mono">${this.save.supplies}</span>
          </div>
          <div class="az-res-pill" title="Mutagen">
            <span style="color:var(--az-emerald);display:flex;">${iconSvg('flask', 15)}</span>
            <span class="az-mono">${this.save.mutagen}</span>
          </div>
          ${
            showC4
              ? `<div class="az-res-pill" title="C4 Charges">
                  <span style="color:var(--az-orange);display:flex;">${iconSvg('c4', 15)}</span>
                  <span class="az-mono">${this.save.c4Stock}</span>
                </div>`
              : ''
          }
          <div class="az-res-pill ${overCap ? 'az-warn' : ''}" title="Horde &amp; Upkeep">
            <span style="color:var(--az-ink-dim);display:flex;">${iconSvg('horde', 15)}</span>
            <span class="az-mono">${totalHorde}</span>
            ${
              totalHorde > 0
                ? `<span class="az-mono" style="font-size:10px;opacity:0.78;">-${totalUpkeep}/raid</span>`
                : ''
            }
          </div>
        </div>

        <nav class="az-lair-tabs">
          <button type="button" class="az-tab-btn ${this.activeTab === 'war_table' ? 'az-active' : ''}" data-tab="war_table">
            ${iconSvg('map', 15)}
            <span>MAP</span>
          </button>
          ${
            benchUnlocked
              ? `<button type="button" class="az-tab-btn ${this.activeTab === 'mutagen_bench' ? 'az-active' : ''}" data-tab="mutagen_bench">
                  ${iconSvg('bench', 15)}
                  <span>MARKET</span>
                </button>`
              : ''
          }
          ${
            showHordeTab
              ? `<button type="button" class="az-tab-btn ${this.activeTab === 'roster' ? 'az-active' : ''}" data-tab="roster">
                  ${iconSvg('horde', 15)}
                  <span>HORDE</span>
                </button>`
              : ''
          }
        </nav>
      </header>

      <main class="az-lair-main">
        ${this.activeTab === 'war_table' ? this.renderWarTable() : ''}
        ${this.activeTab === 'mutagen_bench' ? this.renderMutagenBench() : ''}
        ${this.activeTab === 'roster' ? this.renderHordeTab() : ''}
      </main>

      ${
        this.save.lastRadioTicker
          ? `<footer class="az-radio-bar">
              <span style="color:var(--az-brass);display:flex;">${iconSvg('radio', 14)}</span>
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
    const selected =
      visibleLevels.find((l) => l.id === this.selectedLevelId) ?? visibleLevels[0] ?? null;

    const strongholds = visibleLevels
      .filter((l) => !l.isStragglerHunt)
      .sort((a, b) => a.order - b.order);
    const yarnPoints = strongholds.map((l) => `${l.mapPin.x},${l.mapPin.y}`).join(' ');
    const hasRegion2 = visibleLevels.some((l) => l.region === 2);

    const pinsHtml = visibleLevels
      .map((lvl) => {
        const rec = this.save?.records[lvl.id];
        const cleared = Boolean(rec?.cleared);
        const isSel = selected?.id === lvl.id;
        const isHunt = Boolean(lvl.isStragglerHunt);
        const nodeText = isHunt ? '+' : rec?.bestGrade ? rec.bestGrade : `${lvl.order}`;
        const label = lvl.shortName || lvl.name;

        return `
          <button
            type="button"
            class="az-map-pin ${isHunt ? 'az-hunt' : ''} ${cleared ? 'az-cleared' : ''} ${isSel ? 'az-selected' : ''}"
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

    return `
      <div class="az-wartable-map">
        <svg class="az-wartable-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path d="M 0 68 Q 30 56 54 50 T 100 30" fill="none" stroke="rgba(148,163,184,0.14)" stroke-width="2.2" />
          <line x1="50" y1="0" x2="50" y2="100" stroke="rgba(226,232,240,0.08)" stroke-width="0.4" stroke-dasharray="2 2" />
          ${
            yarnPoints
              ? `<polyline points="${yarnPoints}" fill="none" stroke="rgba(239,68,68,0.48)" stroke-width="0.7" stroke-dasharray="1.6 1.2" />`
              : ''
          }
        </svg>
        <div class="az-region-stamp" style="left:12px;top:9px;">R1 // FRINGE</div>
        ${
          hasRegion2
            ? `<div class="az-region-stamp" style="right:12px;top:9px;color:rgba(249,115,22,0.52);">R2 // VALLEY</div>`
            : ''
        }
        ${pinsHtml}
      </div>

      ${selected ? this.renderTargetCard(selected) : ''}
    `;
  }

  private renderTargetCard(level: LevelDef): string {
    if (!this.save) return '';
    const rec = this.save.records[level.id];
    const totalOwned = this.totalOf(this.save.roster);
    const forceSolo = Boolean(level.forceSoloStart) || totalOwned === 0;
    const deployTotal = forceSolo ? 0 : this.totalOf(this.selectedSquad);
    const isSolo = deployTotal === 0;
    const counters = this.save.adaptation.activeCounters;
    const nemesisName =
      level.nemesisId === 'dale' ? 'DALE' : level.nemesisId === 'mara' ? 'MARA' : null;

    const deployCells = ALL_CLASSES.map((cls) => {
      const owned = this.save?.roster[cls] ?? 0;
      const chosen = forceSolo ? 0 : this.selectedSquad[cls];
      const color = this.colorOf(cls);
      return `
        <div class="az-deploy-cell" style="border-top:2px solid ${color};">
          <span style="color:${color};display:flex;">${classIcon(cls, 20)}</span>
          <span class="az-mono" style="font-size:11px;font-weight:800;">${chosen}/${owned}</span>
          <div class="az-mini-step">
            <button type="button" data-sq-dec="${cls}" ${chosen <= 0 || forceSolo ? 'disabled' : ''}>−</button>
            <button type="button" data-sq-inc="${cls}" ${chosen >= owned || forceSolo ? 'disabled' : ''}>+</button>
          </div>
        </div>
      `;
    }).join('');

    return `
      <aside class="az-plate az-target-card">
        <div class="az-target-body">
          <div>
            <h2 style="margin:0;font-size:16px;font-weight:900;letter-spacing:0.05em;">${esc(level.shortName || level.name)}</h2>
            <div style="display:flex;align-items:center;gap:5px;margin-top:4px;flex-wrap:wrap;">
              <span class="az-tag" style="color:var(--az-brass);border-color:rgba(245,158,11,0.35);">
                ${iconSvg('crate', 11)} +${level.rewardSupplies}
              </span>
              <span class="az-tag" style="color:var(--az-emerald);border-color:rgba(74,222,128,0.35);">
                ${iconSvg('flask', 11)} +${level.rewardMutagen}
              </span>
              ${
                level.startingC4 && level.startingC4 > 0
                  ? `<span class="az-tag" style="color:var(--az-orange);border-color:rgba(249,115,22,0.4);">${iconSvg('c4', 11)} ${level.startingC4}</span>`
                  : ''
              }
              ${
                level.soloFriendly
                  ? `<span class="az-tag" style="color:var(--az-cyan);border-color:rgba(56,189,248,0.35);" title="Solo-Friendly">${iconSvg('solo', 11)}</span>`
                  : ''
              }
              ${
                nemesisName
                  ? `<span class="az-tag" style="color:#fecaca;border-color:rgba(239,68,68,0.55);background:rgba(127,29,29,0.45);">${iconSvg('skull', 11)} ${nemesisName}</span>`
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
              ? `<div style="display:flex;flex-wrap:wrap;gap:4px;">
                  ${counters
                    .map(
                      (c) =>
                        `<span class="az-tag" style="color:#fed7aa;border-color:rgba(249,115,22,0.4);background:rgba(124,45,18,0.36);">${iconSvg('alert', 10)} ${esc(c)}</span>`
                    )
                    .join('')}
                </div>`
              : ''
          }

          <div style="font-size:11px;color:var(--az-ink-dim);line-height:1.35;">
            ${esc(level.briefingLine)}
          </div>

          ${
            !forceSolo
              ? `
                <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:2px;">
                  <div style="display:flex;align-items:center;gap:4px;">
                    ${level.recommendedClasses
                      .map(
                        (cls) =>
                          `<span style="color:${this.colorOf(cls)};display:flex;" title="${esc(this.nameOf(cls))}">${classIcon(cls, 15)}</span>`
                      )
                      .join('')}
                  </div>
                  <div style="display:flex;gap:4px;">
                    <button type="button" class="az-btn az-btn-sm ${isSolo ? 'az-btn-brass' : 'az-btn-ghost'}" data-action="squad-solo" style="min-height:28px;padding:0 8px;font-size:10px;">
                      ${iconSvg('solo', 12)} SOLO
                    </button>
                    <button type="button" class="az-btn az-btn-sm az-btn-ghost" data-action="squad-all" style="min-height:28px;padding:0 8px;font-size:10px;">
                      ALL
                    </button>
                  </div>
                </div>
                <div class="az-deploy-grid">
                  ${deployCells}
                </div>
              `
              : `<div class="az-tag" style="color:var(--az-cyan);border-color:rgba(56,189,248,0.4);justify-content:center;padding:6px;">
                  ${iconSvg('solo', 13)} SOLO INFILTRATION
                </div>`
          }
        </div>

        <div class="az-target-footer">
          <button type="button" class="az-btn az-btn-go" data-action="launch-mission" style="width:100%;">
            ${iconSvg('play', 15)}
            <span>${isSolo ? 'GO SOLO' : `GO (${deployTotal})`}</span>
          </button>
        </div>
      </aside>
    `;
  }

  private renderMutagenBench(): string {
    if (!this.save) return '';
    const canBuyC4 = this.save.supplies >= 15 && this.save.c4Stock < 9;
    const normies = this.save.roster.normie;
    const showFirearms =
      this.save.unlockedFeatures.firearms ||
      this.save.unlockedWeapons.some((w) => w !== 'none');

    const evoTiles = EVOLVABLE_CLASSES.map((cls) => {
      const spec = this.specMap.get(cls);
      const color = this.colorOf(cls);
      const cost = spec?.evolveMutagenCost ?? (cls === 'crawler' ? 20 : 30);
      const owned = this.save?.roster[cls] ?? 0;
      const canEvolve = normies >= 1 && (this.save?.mutagen ?? 0) >= cost;

      return `
        <div class="az-evo-tile" style="border-top-color:${color};">
          <div style="display:flex;align-items:center;justify-content:space-between;width:100%;">
            <span class="az-tag" style="color:${color};border-color:${color};">${esc(this.tagOf(cls))}</span>
            <span class="az-mono" style="font-size:11px;font-weight:800;color:var(--az-ink-dim);">×${owned}</span>
          </div>
          <div style="color:${color};padding:4px 0;">${classIcon(cls, 32)}</div>
          <div style="font-size:13px;font-weight:900;letter-spacing:0.08em;text-transform:uppercase;">${esc(this.nameOf(cls))}</div>
          <button
            type="button"
            class="az-btn az-btn-sm ${canEvolve ? 'az-btn-go' : ''}"
            data-evolve="${cls}"
            ${canEvolve ? '' : 'disabled'}
            style="width:100%;"
          >
            ${iconSvg('flask', 13)} ${cost}
          </button>
        </div>
      `;
    }).join('');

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

    return `
      <div class="az-bench-layout">
        <section class="az-plate az-bench-pane">
          <div class="az-pane-hdr">
            <span>EVOLVE</span>
            <span class="az-mono" style="display:inline-flex;align-items:center;gap:5px;color:var(--az-emerald);">
              ${classIcon('normie', 14)} ${normies}
            </span>
          </div>
          <div class="az-evo-grid">
            ${evoTiles}
          </div>
        </section>

        <section class="az-plate az-bench-pane">
          <div class="az-pane-hdr" style="padding:5px 10px;">
            <span style="display:inline-flex;align-items:center;gap:7px;">
              <img src="./art/portrait_shopkeeper.jpg" alt="Mags" style="width:24px;height:24px;border-radius:6px;object-fit:cover;border:1.5px solid #f59e0b;" />
              <span>HAVEN CREEK MARKET</span>
            </span>
            <button type="button" class="az-btn az-btn-sm ${canBuyC4 ? 'az-btn-brass' : 'az-btn-ghost'}" data-buy-c4 ${canBuyC4 ? '' : 'disabled'} style="min-height:24px;padding:0 8px;font-size:10px;">
              +1 C4 &bull; 15
            </button>
          </div>
          ${showFirearms ? `<div class="az-weapon-row">${weaponBtns}</div>` : ''}
          <div class="az-upg-grid">
            ${upgTiles}
          </div>
        </section>
      </div>
    `;
  }

  private renderHordeTab(): string {
    if (!this.save) return '';
    const upkeep = this.upkeepOf(this.save.roster);
    const supplies = this.save.supplies;
    const overCap = upkeep > supplies;
    const pct =
      supplies <= 0 ? (upkeep > 0 ? 100 : 0) : Math.min(100, Math.round((upkeep / supplies) * 100));

    const cards = ALL_CLASSES.map((cls) => {
      const count = this.save?.roster[cls] ?? 0;
      const spec = this.specMap.get(cls);
      const unitUpkeep = spec?.upkeep ?? 1;
      const subUpkeep = count * unitUpkeep;
      const color = this.colorOf(cls);
      const pipCount = Math.min(12, subUpkeep);
      const pips = Array.from({ length: pipCount }, () => '<span class="az-pip"></span>').join('');

      return `
        <div class="az-horde-card" style="border-top-color:${color};">
          <span class="az-tag" style="color:${color};border-color:${color};">${esc(this.tagOf(cls))}</span>
          <div style="color:${color};">${classIcon(cls, 30)}</div>
          <div>
            <div style="font-size:13px;font-weight:900;letter-spacing:0.08em;text-transform:uppercase;">${esc(this.nameOf(cls))}</div>
            <div class="az-mono" style="font-size:18px;font-weight:900;margin-top:1px;">×${count}</div>
          </div>
          <div style="width:100%;">
            <div class="az-pip-row" title="Upkeep ${subUpkeep}/raid">
              ${pips || '<span style="font-size:10px;color:var(--az-ink-muted);">0</span>'}
            </div>
            <div class="az-mono" style="font-size:10px;color:var(--az-brass);margin-top:4px;">-${subUpkeep} / RAID</div>
          </div>
          <button type="button" class="az-btn az-btn-sm az-btn-danger" data-dismiss="${cls}" ${count <= 0 ? 'disabled' : ''} style="width:100%;">
            −1
          </button>
        </div>
      `;
    }).join('');

    return `
      <section class="az-plate az-horde-pane">
        <div class="az-upkeep-strip">
          <span class="az-mono" style="display:inline-flex;align-items:center;gap:5px;font-weight:800;color:${
            overCap ? 'var(--az-crimson)' : 'var(--az-lamp)'
          };">
            ${iconSvg('crate', 15)} ${upkeep} / ${supplies}
          </span>
          <div class="az-bar-track">
            <div class="az-bar-fill" style="width:${pct}%;background:${
              overCap ? 'var(--az-crimson)' : pct > 75 ? 'var(--az-brass)' : 'var(--az-emerald)'
            };"></div>
          </div>
          ${
            overCap
              ? `<span class="az-tag" style="color:#fecaca;border-color:var(--az-crimson);">${iconSvg('alert', 11)} OVER</span>`
              : `<span class="az-tag" style="color:var(--az-emerald);border-color:rgba(74,222,128,0.45);">OK</span>`
          }
        </div>

        <div class="az-horde-cards">
          ${cards}
        </div>
      </section>
    `;
  }

  private bindHandlers(): void {
    this.root.querySelector('[data-action="back-menu"]')?.addEventListener('click', () => {
      this.callbacks.onBackToMenu();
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

    this.root.querySelectorAll<HTMLButtonElement>('[data-sq-dec]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cls = btn.dataset.sqDec as ZombieClass;
        this.selectedSquad[cls] = Math.max(0, this.selectedSquad[cls] - 1);
        this.render();
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-sq-inc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!this.save) return;
        const cls = btn.dataset.sqInc as ZombieClass;
        this.selectedSquad[cls] = Math.min(this.save.roster[cls], this.selectedSquad[cls] + 1);
        this.render();
      });
    });

    this.root.querySelector('[data-action="squad-solo"]')?.addEventListener('click', () => {
      this.selectedSquad = { normie: 0, crawler: 0, brute: 0 };
      this.render();
    });

    this.root.querySelector('[data-action="squad-all"]')?.addEventListener('click', () => {
      if (!this.save) return;
      this.selectedSquad = { ...this.save.roster };
      this.render();
    });

    this.root.querySelector('[data-action="launch-mission"]')?.addEventListener('click', () => {
      const visible = this.getVisibleLevels();
      const target = visible.find((l) => l.id === this.selectedLevelId) ?? visible[0];
      if (!target) return;
      const squad: HordeCounts = target.forceSoloStart
        ? { normie: 0, crawler: 0, brute: 0 }
        : { ...this.selectedSquad };
      this.callbacks.onLaunchMission(target.id, squad);
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-evolve]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cls = btn.dataset.evolve as 'crawler' | 'brute';
        this.callbacks.onEvolveZombie(cls);
      });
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

    this.root.querySelectorAll<HTMLButtonElement>('[data-dismiss]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cls = btn.dataset.dismiss as ZombieClass;
        this.callbacks.onDismissZombie(cls);
      });
    });
  }
}
