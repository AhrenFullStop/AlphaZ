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

export interface LairHubCallbacks {
  onBackToMenu: () => void;
  onTabChange?: (tab: LairTab) => void;
  onLaunchMission: (levelId: string, squad: HordeCounts) => void;
  onEvolveZombie: (targetClass: Exclude<ZombieClass, 'shambler'>) => void;
  onBuyUpgrade: (upgradeId: string) => void;
  onEquipWeapon: (weaponId: WeaponId) => void;
  onDismissZombie: (zombieClass: ZombieClass) => void;
}

const ALL_CLASSES: ZombieClass[] = ['shambler', 'runner', 'brute', 'crawler', 'screamer'];
const EVOLVABLE_CLASSES: Array<Exclude<ZombieClass, 'shambler'>> = [
  'runner',
  'brute',
  'crawler',
  'screamer',
];

const FALLBACK_COLORS: Record<ZombieClass, string> = {
  shambler: '#22c55e',
  runner: '#facc15',
  brute: '#f97316',
  crawler: '#38bdf8',
  screamer: '#c084fc',
};

const FALLBACK_NAMES: Record<ZombieClass, string> = {
  shambler: 'Shambler',
  runner: 'Runner',
  brute: 'Brute',
  crawler: 'Crawler (Legless)',
  screamer: 'Screamer',
};

const CLASS_GLYPHS: Record<ZombieClass, string> = {
  shambler: '🧟',
  runner: '⚡',
  brute: '🧱',
  crawler: '🕳',
  screamer: '🔊',
};

const WEAPON_LABELS: Record<WeaponId, { name: string; note: string }> = {
  none: { name: 'UNARMED', note: 'Silent Bite Only' },
  pistol: { name: 'SUPPRESSED PISTOL', note: 'Quiet Precision' },
  shotgun: { name: 'TRENCH SHOTGUN', note: 'Loud Close Blast' },
};

function escapeHtml(text: string): string {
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
  private selectedSquad: HordeCounts = {
    shambler: 0,
    runner: 0,
    brute: 0,
    crawler: 0,
    screamer: 0,
  };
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

    this.activeTab = initialTab;
    this.visible = true;

    if (preselectLevelId && levels.some((l) => l.id === preselectLevelId)) {
      this.selectedLevelId = preselectLevelId;
    } else if (!this.selectedLevelId || !levels.some((l) => l.id === this.selectedLevelId)) {
      const nextUncleared = levels.find((l) => !l.isStragglerHunt && !save.records[l.id]?.cleared);
      this.selectedLevelId = (nextUncleared ?? levels[0])?.id ?? null;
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
    this.clampSquadToRoster();
    if (this.visible) {
      this.render();
    }
  }

  public setTab(tab: LairTab): void {
    this.activeTab = tab;
    this.callbacks.onTabChange?.(tab);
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

  private clampSquadToRoster(): void {
    if (!this.save) return;
    for (const cls of ALL_CLASSES) {
      this.selectedSquad[cls] = Math.max(
        0,
        Math.min(this.save.roster[cls], this.selectedSquad[cls])
      );
    }
  }

  private getTotalHorde(counts: HordeCounts): number {
    return (
      counts.shambler + counts.runner + counts.brute + counts.crawler + counts.screamer
    );
  }

  private getUpkeepFor(counts: HordeCounts): number {
    let total = 0;
    for (const cls of ALL_CLASSES) {
      const unitUpkeep = this.specMap.get(cls)?.upkeep ?? 1;
      total += counts[cls] * unitUpkeep;
    }
    return total;
  }

  private getClassColor(cls: ZombieClass): string {
    return this.specMap.get(cls)?.color ?? FALLBACK_COLORS[cls];
  }

  private getClassName(cls: ZombieClass): string {
    return this.specMap.get(cls)?.name ?? FALLBACK_NAMES[cls];
  }

  private render(): void {
    if (!this.save) return;

    const totalHorde = this.getTotalHorde(this.save.roster);
    const totalUpkeep = this.getUpkeepFor(this.save.roster);
    const upkeepDanger = totalUpkeep > this.save.supplies;

    this.root.innerHTML = `
      <div class="az-panel az-lair-topbar">
        <div style="display:flex;align-items:center;gap:8px;min-width:0;">
          <button type="button" class="az-btn az-btn-sm az-btn-ghost" data-action="back-menu">← MENU</button>
          <div class="az-lair-resources">
            <div class="az-res-chip" title="Supplies">
              <span style="color:var(--az-amber);">▣</span>
              <span class="az-mono">${this.save.supplies}</span>
              <span style="font-size:10px;color:var(--az-text-muted);">SUP</span>
            </div>
            <div class="az-res-chip" title="Mutagen">
              <span style="color:var(--az-emerald-bright);">⚗</span>
              <span class="az-mono">${this.save.mutagen}</span>
              <span style="font-size:10px;color:var(--az-text-muted);">MUT</span>
            </div>
            <div class="az-res-chip" title="Total Horde Roster">
              <span style="color:var(--az-cyan);">☠</span>
              <span class="az-mono">${totalHorde}</span>
              <span style="font-size:10px;color:var(--az-text-muted);">HORDE</span>
            </div>
            <div class="az-res-chip ${upkeepDanger ? 'az-warn' : ''}" title="Supplies consumed per raid">
              <span>🍖</span>
              <span class="az-mono">${totalUpkeep}/RAID</span>
            </div>
          </div>
        </div>

        <div class="az-lair-tabs">
          <button type="button" class="az-tab-btn ${this.activeTab === 'war_table' ? 'az-active' : ''}" data-tab="war_table">
            WAR TABLE
          </button>
          <button type="button" class="az-tab-btn ${this.activeTab === 'mutagen_bench' ? 'az-active' : ''}" data-tab="mutagen_bench">
            MUTAGEN BENCH
          </button>
          <button type="button" class="az-tab-btn ${this.activeTab === 'roster' ? 'az-active' : ''}" data-tab="roster">
            ROSTER &amp; UPKEEP
          </button>
        </div>
      </div>

      <div class="az-lair-content">
        ${this.activeTab === 'war_table' ? this.renderWarTable() : ''}
        ${this.activeTab === 'mutagen_bench' ? this.renderMutagenBench() : ''}
        ${this.activeTab === 'roster' ? this.renderRosterTab() : ''}
      </div>

      <div class="az-radio-ticker">
        <span class="az-radio-tag">📻 VALLEY RADIO</span>
        <span class="az-radio-msg">${escapeHtml(this.save.lastRadioTicker || 'Static on the emergency frequency. The suburbs are quiet... for now.')}</span>
      </div>
    `;

    this.bindHandlers();
  }

  private renderWarTable(): string {
    if (!this.save) return '';
    const selectedLevel =
      this.levels.find((l) => l.id === this.selectedLevelId) ?? this.levels[0] ?? null;

    const strongholds = this.levels.filter((l) => !l.isStragglerHunt).sort((a, b) => a.order - b.order);
    const roadPoints = strongholds.map((l) => `${l.mapPin.x},${l.mapPin.y}`).join(' ');

    const pinsHtml = this.levels
      .map((lvl) => {
        const rec = this.save?.records[lvl.id];
        const cleared = Boolean(rec?.cleared);
        const isSelected = selectedLevel?.id === lvl.id;
        const isHunt = Boolean(lvl.isStragglerHunt);
        const label = isHunt ? 'HUNT' : rec?.bestGrade ? rec.bestGrade : `${lvl.order}`;
        return `
          <button
            type="button"
            class="az-map-pin ${isHunt ? 'az-hunt' : ''} ${cleared ? 'az-cleared' : ''} ${isSelected ? 'az-selected' : ''}"
            style="left:${lvl.mapPin.x}%;top:${lvl.mapPin.y}%;"
            data-pin-id="${escapeHtml(lvl.id)}"
            title="${escapeHtml(lvl.name)}"
          >
            <div class="az-pin-node">
              <span>${escapeHtml(label)}</span>
              ${lvl.nemesisId ? `<span class="az-pin-nemesis" title="Nemesis Commander">!</span>` : ''}
            </div>
            <span class="az-pin-label">${escapeHtml(lvl.name)}</span>
          </button>
        `;
      })
      .join('');

    return `
      <div class="az-wartable-map">
        <svg class="az-wartable-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path d="M 0 64 Q 28 54 52 50 T 100 32" fill="none" stroke="rgba(56,189,248,0.22)" stroke-width="2.4" />
          <line x1="50" y1="0" x2="50" y2="100" stroke="rgba(148,163,184,0.18)" stroke-width="0.4" stroke-dasharray="2 2" />
          ${
            roadPoints
              ? `<polyline points="${roadPoints}" fill="none" stroke="rgba(245,158,11,0.38)" stroke-width="0.7" stroke-dasharray="1.8 1.4" />`
              : ''
          }
        </svg>
        <div class="az-region-label" style="left:12px;top:10px;">REGION 1 // SUBURBAN FRINGE</div>
        <div class="az-region-label" style="right:12px;top:10px;color:rgba(249,115,22,0.72);">REGION 2 // FORTIFIED VALLEY</div>
        ${pinsHtml}
      </div>

      ${selectedLevel ? this.renderBriefingDrawer(selectedLevel) : ''}
    `;
  }

  private renderBriefingDrawer(level: LevelDef): string {
    if (!this.save) return '';

    const rec = this.save.records[level.id];
    const counters = this.save.adaptation.activeCounters;
    const deployTotal = this.getTotalHorde(this.selectedSquad);
    const isSoloSelected = deployTotal === 0;

    let nemesisHtml = '';
    if (level.nemesisId === 'dale') {
      const status = this.save.adaptation.daleStatus;
      nemesisHtml = `
        <div class="az-nemesis-box">
          ⚠ NEMESIS: DALE VANCE (NEIGHBORHOOD WATCH CAPTAIN) —
          ${status === 'bitten' ? 'INFECTED' : status === 'escaped' ? 'ESCAPED & FORTIFIED' : 'ON PATROL'}
        </div>
      `;
    } else if (level.nemesisId === 'mara') {
      const status = this.save.adaptation.maraStatus;
      nemesisHtml = `
        <div class="az-nemesis-box">
          ⚠ NEMESIS: LT. MARA KESS (VALLEY TACTICAL COMMAND) —
          ${status === 'bitten' ? 'INFECTED' : 'HIGH ALERT'}
        </div>
      `;
    }

    const recommendedHtml = level.recommendedClasses
      .map((cls) => {
        const color = this.getClassColor(cls);
        return `<span class="az-pill" style="border-color:${color};color:${color};font-size:10px;">${CLASS_GLYPHS[cls]} ${escapeHtml(this.getClassName(cls))}</span>`;
      })
      .join('');

    const countersHtml =
      counters.length > 0
        ? `
          <div>
            <div class="az-bp-section-title" style="color:var(--az-amber);">HUMANS LEARNED // ACTIVE COUNTERS</div>
            <div style="display:flex;flex-wrap:wrap;gap:4px;">
              ${counters.map((c) => `<span class="az-counter-pill">${escapeHtml(c)}</span>`).join('')}
            </div>
          </div>
        `
        : '';

    const squadRowsHtml = ALL_CLASSES.map((cls) => {
      const owned = this.save?.roster[cls] ?? 0;
      const chosen = this.selectedSquad[cls];
      const color = this.getClassColor(cls);
      return `
        <div class="az-squad-row">
          <div style="display:flex;align-items:center;gap:6px;min-width:0;">
            <span class="az-dot" style="background:${color};"></span>
            <span style="font-size:12px;font-weight:700;color:${owned > 0 ? 'var(--az-text)' : 'var(--az-text-muted)'};">
              ${escapeHtml(this.getClassName(cls))}
            </span>
          </div>
          <div class="az-stepper">
            <button type="button" class="az-stepper-btn" data-sq-dec="${cls}" ${chosen <= 0 ? 'disabled' : ''}>−</button>
            <span class="az-mono" style="min-width:40px;text-align:center;font-size:12px;font-weight:800;">${chosen}/${owned}</span>
            <button type="button" class="az-stepper-btn" data-sq-inc="${cls}" ${chosen >= owned ? 'disabled' : ''}>+</button>
          </div>
        </div>
      `;
    }).join('');

    return `
      <aside class="az-panel az-briefing-drawer">
        <div class="az-briefing-body az-scroll">
          <div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;">
              <span style="font-size:10px;font-weight:800;letter-spacing:0.1em;color:${
                level.isStragglerHunt ? 'var(--az-yellow)' : 'var(--az-moonlight)'
              };">
                ${level.isStragglerHunt ? 'STRAGGLER AMBUSH HUNT' : `REGION ${level.region} • ${escapeHtml(level.regionName)}`}
              </span>
              <div style="display:flex;gap:4px;">
                ${level.soloFriendly ? `<span class="az-pill" style="border-color:var(--az-cyan);color:var(--az-cyan);font-size:9px;">SOLO-FRIENDLY</span>` : ''}
                ${rec?.bestGrade ? `<span class="az-pill" style="border-color:var(--az-emerald);color:var(--az-emerald-bright);font-size:9px;">BEST ${rec.bestGrade}</span>` : ''}
              </div>
            </div>
            <h2 style="margin:4px 0 2px;font-size:16px;font-weight:900;">${escapeHtml(level.name)}</h2>
            <div style="font-size:12px;color:var(--az-text-muted);">${escapeHtml(level.subtitle)}</div>
          </div>

          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <span class="az-pill" style="color:var(--az-amber);border-color:rgba(249,115,22,0.45);">+${level.rewardSupplies} SUPPLIES</span>
            <span class="az-pill" style="color:var(--az-emerald-bright);border-color:rgba(34,197,94,0.45);">+${level.rewardMutagen} MUTAGEN</span>
            ${
              level.unlocksWeaponNote
                ? `<span class="az-pill" style="color:var(--az-yellow);border-color:rgba(250,204,21,0.45);">🔫 ${escapeHtml(level.unlocksWeaponNote)}</span>`
                : ''
            }
          </div>

          ${nemesisHtml}
          ${countersHtml}

          <div style="font-size:12px;color:var(--az-text-dim);">${escapeHtml(level.briefingLine)}</div>

          <div class="az-alpha-quote">
            <strong style="color:var(--az-emerald-bright);font-style:normal;">ALPHA Z:</strong>
            “${escapeHtml(level.alphaComment)}”
          </div>

          <div>
            <div class="az-bp-section-title">RECOMMENDED SPECIALISTS</div>
            <div style="display:flex;flex-wrap:wrap;gap:5px;">${recommendedHtml}</div>
          </div>

          <div class="az-squad-picker">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
              <span class="az-bp-section-title" style="margin:0;">DEPLOY SQUAD (${deployTotal})</span>
              <div style="display:flex;gap:5px;">
                <button type="button" class="az-btn az-btn-sm az-btn-ghost" data-action="squad-all" style="min-height:30px;padding:0 8px;font-size:10px;">
                  MAX
                </button>
                <button type="button" class="az-btn az-btn-sm ${isSoloSelected ? 'az-btn-cyan' : 'az-btn-ghost'}" data-action="squad-solo" style="min-height:30px;padding:0 8px;font-size:10px;">
                  DEPLOY SOLO (0 ZOMBIES)
                </button>
              </div>
            </div>
            ${squadRowsHtml}
          </div>
        </div>

        <div class="az-briefing-footer">
          <button type="button" class="az-btn az-btn-primary" data-action="launch-mission" style="width:100%;">
            ${isSoloSelected ? 'APPROACH BASE SOLO ▶' : `APPROACH BASE (${deployTotal} HORDE) ▶`}
          </button>
        </div>
      </aside>
    `;
  }

  private renderMutagenBench(): string {
    if (!this.save) return '';

    const shamblers = this.save.roster.shambler;

    const evoCards = EVOLVABLE_CLASSES.map((cls) => {
      const spec = this.specMap.get(cls);
      const color = this.getClassColor(cls);
      const name = this.getClassName(cls);
      const cost = spec?.evolveMutagenCost ?? 2;
      const upkeep = spec?.upkeep ?? 1;
      const role = spec?.role ?? '';
      const quirk = spec?.quirk ?? '';
      const owned = this.save?.roster[cls] ?? 0;
      const canEvolve = shamblers >= 1 && (this.save?.mutagen ?? 0) >= cost;

      return `
        <div class="az-evo-card" style="border-left-color:${color};">
          <div style="min-width:0;flex:1;">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              <span style="font-size:14px;">${CLASS_GLYPHS[cls]}</span>
              <span style="font-weight:900;font-size:13px;color:${color};">${escapeHtml(name)}</span>
              <span class="az-pill" style="font-size:10px;">OWNED: ${owned}</span>
              <span class="az-pill" style="font-size:10px;color:var(--az-amber);">🍖 ${upkeep}/RAID</span>
            </div>
            <div style="font-size:11px;color:var(--az-text);margin-top:3px;font-weight:600;">${escapeHtml(role)}</div>
            ${quirk ? `<div style="font-size:11px;color:var(--az-text-muted);margin-top:2px;">${escapeHtml(quirk)}</div>` : ''}
          </div>
          <button
            type="button"
            class="az-btn az-btn-sm ${canEvolve ? 'az-btn-primary' : ''}"
            data-evolve="${cls}"
            ${canEvolve ? '' : 'disabled'}
            style="flex-shrink:0;"
          >
            EVOLVE (${cost} ⚗)
          </button>
        </div>
      `;
    }).join('');

    const weapons: WeaponId[] = ['none', 'pistol', 'shotgun'];
    const firearmStrip = weapons
      .map((wid) => {
        const unlocked = wid === 'none' || Boolean(this.save?.unlockedWeapons.includes(wid));
        const equipped = this.save?.equippedWeapon === wid;
        const info = WEAPON_LABELS[wid];
        return `
          <button
            type="button"
            class="az-btn az-btn-sm ${equipped ? 'az-btn-primary' : unlocked ? 'az-btn-cyan' : 'az-btn-ghost'}"
            data-equip-weapon="${wid}"
            ${unlocked ? '' : 'disabled'}
            style="flex:1;min-width:120px;flex-direction:column;gap:1px;padding:4px 8px;"
          >
            <span>${equipped ? '✓ ' : ''}${info.name}</span>
            <span style="font-size:9px;opacity:0.8;">${unlocked ? info.note : 'LOCKED'}</span>
          </button>
        `;
      })
      .join('');

    const upgradeCards = this.upgrades
      .map((upg) => {
        const owned = Boolean(this.save?.upgrades.includes(upg.id));
        const reqMet =
          !upg.requiresStrongholdId || Boolean(this.save?.records[upg.requiresStrongholdId]?.cleared);
        const canAfford =
          (this.save?.supplies ?? 0) >= upg.supplyCost &&
          (this.save?.mutagen ?? 0) >= upg.mutagenCost;
        const canBuy = !owned && reqMet && canAfford;

        const catColor =
          upg.category === 'firearm'
            ? 'var(--az-amber)'
            : upg.category === 'optics'
              ? 'var(--az-cyan)'
              : upg.category === 'stealth'
                ? 'var(--az-violet)'
                : 'var(--az-emerald)';

        const costParts: string[] = [];
        if (upg.supplyCost > 0) costParts.push(`${upg.supplyCost} SUP`);
        if (upg.mutagenCost > 0) costParts.push(`${upg.mutagenCost} MUT`);

        return `
          <div class="az-upg-card" style="border-left-color:${catColor};">
            <div style="min-width:0;flex:1;">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                <span style="font-weight:800;font-size:13px;">${escapeHtml(upg.name)}</span>
                <span class="az-pill" style="font-size:9px;color:${catColor};border-color:${catColor};">${escapeHtml(upg.category)}</span>
              </div>
              <div style="font-size:11px;color:var(--az-text-muted);margin-top:3px;">${escapeHtml(upg.description)}</div>
            </div>
            ${
              owned
                ? `<span class="az-pill" style="border-color:var(--az-emerald);color:var(--az-emerald-bright);">OWNED ✓</span>`
                : !reqMet
                  ? `<span class="az-pill" style="color:var(--az-text-muted);">LOCKED</span>`
                  : `<button type="button" class="az-btn az-btn-sm ${canBuy ? 'az-btn-cyan' : ''}" data-buy-upgrade="${escapeHtml(upg.id)}" ${canBuy ? '' : 'disabled'}>
                      ${costParts.join(' + ') || 'FREE'}
                    </button>`
            }
          </div>
        `;
      })
      .join('');

    return `
      <div class="az-bench-grid">
        <section class="az-panel az-bench-col">
          <div class="az-section-hdr">
            <span>EVOLVE SHAMBLERS</span>
            <span class="az-mono" style="color:var(--az-emerald-bright);">BASE SHAMBLERS: ${shamblers}</span>
          </div>
          <div class="az-card-list az-scroll">
            ${evoCards}
          </div>
        </section>

        <section class="az-panel az-bench-col">
          <div class="az-section-hdr">
            <span>ALPHA Z UPGRADES &amp; SALVAGED FIREARMS</span>
          </div>
          <div class="az-firearm-strip">
            ${firearmStrip}
          </div>
          <div class="az-card-list az-scroll">
            ${upgradeCards || '<div style="color:var(--az-text-muted);font-size:12px;">No upgrades configured.</div>'}
          </div>
        </section>
      </div>
    `;
  }

  private renderRosterTab(): string {
    if (!this.save) return '';

    const totalUpkeep = this.getUpkeepFor(this.save.roster);
    const supplies = this.save.supplies;
    const ratio = supplies <= 0 ? (totalUpkeep > 0 ? 100 : 0) : Math.min(100, Math.round((totalUpkeep / supplies) * 100));
    const overCap = totalUpkeep > supplies;

    const rows = ALL_CLASSES.map((cls) => {
      const count = this.save?.roster[cls] ?? 0;
      const spec = this.specMap.get(cls);
      const upkeep = spec?.upkeep ?? 1;
      const color = this.getClassColor(cls);
      const name = this.getClassName(cls);

      return `
        <div class="az-roster-row" style="border-left-color:${color};">
          <div style="min-width:0;flex:1;">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span style="font-size:15px;">${CLASS_GLYPHS[cls]}</span>
              <span style="font-weight:900;font-size:14px;color:${color};">${escapeHtml(name)}</span>
              <span class="az-pill az-mono" style="font-size:12px;">×${count}</span>
              <span style="font-size:11px;color:var(--az-text-muted);">
                ${upkeep} SUP/unit &bull; Subtotal: <strong style="color:var(--az-amber);">${count * upkeep} SUP/raid</strong>
              </span>
            </div>
            ${spec?.role ? `<div style="font-size:11px;color:var(--az-text-muted);margin-top:2px;">${escapeHtml(spec.role)}</div>` : ''}
          </div>
          <button
            type="button"
            class="az-btn az-btn-sm az-btn-danger"
            data-dismiss="${cls}"
            ${count <= 0 ? 'disabled' : ''}
          >
            DISMISS (-1)
          </button>
        </div>
      `;
    }).join('');

    return `
      <section class="az-panel az-roster-wrap">
        <div class="az-upkeep-banner">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <span style="font-size:12px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;">
              HORDE UPKEEP PER RAID: <span class="az-mono" style="color:${overCap ? 'var(--az-red)' : 'var(--az-emerald-bright)'};">${totalUpkeep}</span> / ${supplies} SUPPLIES ON HAND
            </span>
            <span class="az-pill" style="border-color:${overCap ? 'var(--az-red)' : 'var(--az-emerald)'};color:${overCap ? '#fca5a5' : 'var(--az-emerald-bright)'};">
              ${overCap ? '⚠ OVER-CAP: UNFED ZOMBIES MAY WANDER OFF' : '✓ SUSTAINABLE HORDE'}
            </span>
          </div>
          <div class="az-progress-track">
            <div class="az-progress-fill" style="width:${ratio}%;background:${
              overCap ? 'var(--az-red)' : ratio > 75 ? 'var(--az-amber)' : 'var(--az-emerald)'
            };"></div>
          </div>
        </div>

        <div class="az-card-list az-scroll">
          ${rows}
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
        if (tab) {
          this.setTab(tab);
        }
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
      this.selectedSquad = { shambler: 0, runner: 0, brute: 0, crawler: 0, screamer: 0 };
      this.render();
    });

    this.root.querySelector('[data-action="squad-all"]')?.addEventListener('click', () => {
      if (!this.save) return;
      this.selectedSquad = { ...this.save.roster };
      this.render();
    });

    this.root.querySelector('[data-action="launch-mission"]')?.addEventListener('click', () => {
      const levelId = this.selectedLevelId ?? this.levels[0]?.id;
      if (levelId) {
        this.callbacks.onLaunchMission(levelId, { ...this.selectedSquad });
      }
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-evolve]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cls = btn.dataset.evolve as Exclude<ZombieClass, 'shambler'>;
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

    this.root.querySelectorAll<HTMLButtonElement>('[data-dismiss]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cls = btn.dataset.dismiss as ZombieClass;
        this.callbacks.onDismissZombie(cls);
      });
    });
  }
}
