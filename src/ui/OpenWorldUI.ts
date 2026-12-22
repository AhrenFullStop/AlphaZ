import { ALPHA_UPGRADES, ZOMBIE_CLASSES } from '../data/classes';
import { ALL_LEVELS } from '../data/levels';
import type { SaveState, StoryBeat, Vec2, ZombieClass } from '../types';
import { iconSvg } from './icons';

export interface WorldLandmark {
  id: string;
  name: string;
  kind: 'base' | 'town' | 'outpost';
  levelId?: string;
  pos: Vec2;
  /** Normalized 0..100 coordinates on the Valley Map */
  mapX: number;
  mapY: number;
  description: string;
}

export const WORLD_LANDMARKS: WorldLandmark[] = [
  {
    id: 'base',
    name: 'LAIR BASE',
    kind: 'base',
    pos: { x: -58, z: 58 },
    mapX: 18,
    mapY: 78,
    description: 'Your compound. Walk to zombie pens to evolve classes & use the War Table.',
  },
  {
    id: 'town',
    name: 'HAVEN CREEK',
    kind: 'town',
    pos: { x: 0, z: 16 },
    mapX: 48,
    mapY: 56,
    description: 'Neutral survivor town. Friendly locals & Mags’ personal upgrade shop.',
  },
  {
    id: 'outpost_oakridge',
    name: 'OUTPOST ZERO',
    kind: 'outpost',
    levelId: 'r1_s1_oakridge',
    pos: { x: -46, z: -8 },
    mapX: 25,
    mapY: 46,
    description: 'Oakridge Checkpoint — campfire civilians & stealable Suppressed Pistol.',
  },
  {
    id: 'outpost_millbrook',
    name: 'MILLBROOK MALL',
    kind: 'outpost',
    levelId: 'r1_s2_strip_mall',
    pos: { x: 52, z: 18 },
    mapX: 74,
    mapY: 58,
    description: 'Strip Mall Depot — crawl vents, rooftop snipers & locked lot gate.',
  },
  {
    id: 'outpost_pinecrest',
    name: 'PINECREST MILL',
    kind: 'outpost',
    levelId: 'r1_s3_pinecrest_hoa',
    pos: { x: -34, z: -60 },
    mapX: 30,
    mapY: 22,
    description: 'Capt. Dale Vance’s fortified timber & watch compound.',
  },
  {
    id: 'outpost_substation',
    name: 'SUBSTATION 4',
    kind: 'outpost',
    levelId: 'r2_s1_substation',
    pos: { x: 54, z: -48 },
    mapX: 76,
    mapY: 28,
    description: 'Searchlight power yard — breakers & Trench Shotgun.',
  },
  {
    id: 'outpost_hq',
    name: 'CIVIC HQ',
    kind: 'outpost',
    levelId: 'r2_s3_civic_hq',
    pos: { x: 8, z: -78 },
    mapX: 54,
    mapY: 14,
    description: 'Maj. Mara Kess’s fortress — Elena’s evacuation rooftop.',
  },
];

export interface OpenWorldUICallbacks {
  onFastTravel: (landmark: WorldLandmark) => void;
  onEnterOutpost: (levelId: string) => void;
  onEvolveZombie: (targetClass: Exclude<ZombieClass, 'normie'>) => void;
  onBuyUpgrade: (upgradeId: string) => void;
  onBuyC4: () => void;
  onShowDialogue: (beats: StoryBeat[]) => void;
  onClose: () => void;
}

export class OpenWorldUI {
  private readonly root: HTMLDivElement;
  private readonly callbacks: OpenWorldUICallbacks;
  private visible = false;

  constructor(container: HTMLElement, callbacks: OpenWorldUICallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement('div');
    this.root.className = 'az-world-modal-backdrop az-hidden';
    container.appendChild(this.root);
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public hide(): void {
    this.visible = false;
    this.root.classList.add('az-hidden');
    this.root.innerHTML = '';
  }

  public showValleyMap(save: SaveState, playerPos: Vec2, inOutpostLevelId?: string): void {
    this.visible = true;
    const px = Math.max(4, Math.min(96, ((playerPos.x + 110) / 220) * 100));
    const py = Math.max(4, Math.min(96, ((playerPos.z + 110) / 220) * 100));

    const pinsHtml = WORLD_LANDMARKS.map((lm) => {
      const captured = lm.levelId ? Boolean(save.records[lm.levelId]?.cleared) : false;
      const cls =
        lm.kind === 'base'
          ? 'az-pin-base'
          : lm.kind === 'town'
            ? 'az-pin-town'
            : captured
              ? 'az-pin-captured'
              : 'az-pin-hostile';
      const icon =
        lm.kind === 'base' ? 'skull' : lm.kind === 'town' ? 'campfire' : captured ? 'play' : 'alarm';
      return `
        <button type="button" class="az-map-pin ${cls}" data-lm="${lm.id}" style="left:${lm.mapX}%;top:${lm.mapY}%;">
          ${iconSvg(icon, 13)}
          <span>${lm.name}</span>
        </button>
      `;
    }).join('');

    this.root.innerHTML = `
      <div class="az-world-card">
        <div class="az-world-hdr">
          <div>
            <h2 class="az-world-title">VALLEY MAP • FAST TRAVEL</h2>
          </div>
          <div style="display:flex;gap:8px;align-items:center;">
            <span class="az-mono" style="font-size:11px;color:#94a3b8;">
              ${save.supplies} SUP • ${save.mutagen} MUT • ${save.c4Stock} C4
            </span>
            <button type="button" class="az-btn az-btn-sm az-btn-ghost" data-close>CLOSE</button>
          </div>
        </div>

        <div class="az-map-canvas">
          ${pinsHtml}
          ${!inOutpostLevelId ? `<div class="az-map-player-dot" style="left:${px}%;top:${py}%;"></div>` : ''}
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <span style="font-size:11px;color:#94a3b8;">
            Tap <b>LAIR BASE</b>, <b>HAVEN CREEK</b>, or any <b>CAPTURED</b> outpost to Fast Travel. Tap a red outpost to raid.
          </span>
          <button type="button" class="az-btn az-btn-sm az-btn-go" data-fast-base>
            FAST TRAVEL TO BASE
          </button>
        </div>
      </div>
    `;

    this.root.classList.remove('az-hidden');

    this.root.querySelector('[data-close]')?.addEventListener('click', () => {
      this.hide();
      this.callbacks.onClose();
    });
    this.root.querySelector('[data-fast-base]')?.addEventListener('click', () => {
      const base = WORLD_LANDMARKS[0];
      this.hide();
      this.callbacks.onFastTravel(base);
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-lm]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lm = WORLD_LANDMARKS.find((l) => l.id === btn.dataset.lm);
        if (!lm) return;
        this.hide();
        if (lm.kind === 'outpost' && lm.levelId) {
          const captured = Boolean(save.records[lm.levelId]?.cleared);
          if (captured && !inOutpostLevelId) {
            this.callbacks.onFastTravel(lm);
          } else {
            this.callbacks.onEnterOutpost(lm.levelId);
          }
        } else {
          this.callbacks.onFastTravel(lm);
        }
      });
    });
  }

  public showZombiePen(zClass: ZombieClass, save: SaveState): void {
    this.visible = true;
    const spec = ZOMBIE_CLASSES[zClass];
    const count = save.roster[zClass];
    const canEvolveCrawler = save.roster.normie >= 1 && save.mutagen >= ZOMBIE_CLASSES.crawler.evolveMutagenCost;
    const canEvolveBrute = save.roster.normie >= 1 && save.mutagen >= ZOMBIE_CLASSES.brute.evolveMutagenCost;

    this.root.innerHTML = `
      <div class="az-world-card" style="max-width:560px;">
        <div class="az-world-hdr">
          <h2 class="az-world-title">${spec.name.toUpperCase()} PEN • ${count} IN HORDE</h2>
          <button type="button" class="az-btn az-btn-sm az-btn-ghost" data-close>CLOSE</button>
        </div>

        <div class="az-world-grid">
          <div class="az-world-item">
            <div class="az-world-item-title">NORMIES: ${save.roster.normie}</div>
            <div class="az-world-item-sub">Recruited from infected survivors after capturing outposts.</div>
            <span class="az-mono" style="font-size:10px;color:#34d399;">BASE STOCK</span>
          </div>
          <div class="az-world-item">
            <div class="az-world-item-title">CRAWLERS: ${save.roster.crawler}</div>
            <div class="az-world-item-sub">Legless vent & fence infiltrators.</div>
            <button type="button" class="az-btn az-btn-sm az-btn-go" data-evolve="crawler" ${canEvolveCrawler ? '' : 'disabled'}>
              EVOLVE (${ZOMBIE_CLASSES.crawler.evolveMutagenCost} MUT)
            </button>
          </div>
          <div class="az-world-item">
            <div class="az-world-item-title">BRUTES: ${save.roster.brute}</div>
            <div class="az-world-item-sub">Armored wall-breakers & tanks.</div>
            <button type="button" class="az-btn az-btn-sm az-btn-go" data-evolve="brute" ${canEvolveBrute ? '' : 'disabled'}>
              EVOLVE (${ZOMBIE_CLASSES.brute.evolveMutagenCost} MUT)
            </button>
          </div>
        </div>
      </div>
    `;
    this.root.classList.remove('az-hidden');

    this.root.querySelector('[data-close]')?.addEventListener('click', () => {
      this.hide();
      this.callbacks.onClose();
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-evolve]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cls = btn.dataset.evolve as Exclude<ZombieClass, 'normie'>;
        this.callbacks.onEvolveZombie(cls);
      });
    });
  }

  public showTownShop(save: SaveState): void {
    this.visible = true;
    const items = ALPHA_UPGRADES.slice(0, 5);
    const cardsHtml = items
      .map((u) => {
        const owned = save.upgrades.includes(u.id);
        const canAfford = !owned && save.supplies >= u.supplyCost;
        return `
          <div class="az-world-item">
            <div class="az-world-item-title">${u.name}</div>
            <div class="az-world-item-sub">${u.statTag}</div>
            <button type="button" class="az-btn az-btn-sm ${owned ? 'az-btn-ghost' : 'az-btn-go'}" data-buy="${u.id}" ${canAfford ? '' : 'disabled'}>
              ${owned ? 'OWNED' : `${u.supplyCost} SUP`}
            </button>
          </div>
        `;
      })
      .join('');

    const canBuyC4 = save.supplies >= 15;
    this.root.innerHTML = `
      <div class="az-world-card">
        <div class="az-world-hdr">
          <div style="display:flex;align-items:center;gap:10px;">
            <img src="./art/portrait_shopkeeper.jpg" alt="Mags" style="width:42px;height:42px;border-radius:8px;object-fit:cover;border:1.5px solid #f59e0b;" />
            <div>
              <h2 class="az-world-title">MAGS' WORKSHOP • HAVEN CREEK</h2>
              <div style="font-size:11px;color:#fde68a;">"Pulse or no pulse, your supplies spend fine here, Sergeant."</div>
            </div>
          </div>
          <div style="display:flex;gap:8px;align-items:center;">
            <span class="az-mono" style="font-size:12px;color:#f59e0b;">${save.supplies} SUP</span>
            <button type="button" class="az-btn az-btn-sm az-btn-ghost" data-close>LEAVE</button>
          </div>
        </div>

        <div class="az-world-grid">
          ${cardsHtml}
          <div class="az-world-item">
            <div class="az-world-item-title">C4 CHARGE (+1)</div>
            <div class="az-world-item-sub">Breach weak walls or blow alarms remotely. Stock: ${save.c4Stock}</div>
            <button type="button" class="az-btn az-btn-sm az-btn-go" data-buy-c4 ${canBuyC4 ? '' : 'disabled'}>
              15 SUP
            </button>
          </div>
        </div>
      </div>
    `;
    this.root.classList.remove('az-hidden');

    this.root.querySelector('[data-close]')?.addEventListener('click', () => {
      this.hide();
      this.callbacks.onClose();
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-buy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.buy) this.callbacks.onBuyUpgrade(btn.dataset.buy);
      });
    });
    this.root.querySelector('[data-buy-c4]')?.addEventListener('click', () => {
      this.callbacks.onBuyC4();
    });
  }

  public dispose(): void {
    this.root.remove();
  }
}

export function getLevelName(levelId: string): string {
  return ALL_LEVELS.find((l) => l.id === levelId)?.name ?? levelId;
}
