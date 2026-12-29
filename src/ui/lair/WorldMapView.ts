import {
  MAX_HERO_DEPLOY_SOLO,
  ZOMBIE_CLASSES,
  getHeroEffectiveStats,
  getHeroXpProgress,
} from '../../data/classes';
import { heroPortraitSvg } from '../heroPortraits';
import { CLASS_COLOR, CLASS_NAME, iconSvg } from '../icons';
import type { LevelDef, SaveState, ZombieClass } from '../../types';
import { esc } from './shared';

export interface WorldMapViewContext {
  save: SaveState;
  activeWorldNode: string;
  selectedLevelId: string | null;
  levels: LevelDef[];
  getVisibleLevels: () => LevelDef[];
  unlockedHeroClasses: () => ZombieClass[];
  colorOf: (cls: ZombieClass) => string;
  nameOf: (cls: ZombieClass) => string;
}

export function renderColePawnHtml(
  activeWorldNode: string,
  strongholds: LevelDef[],
  hunts: LevelDef[]
): string {
  let px = 38;
  let py = 87;
  if (activeWorldNode !== 'haven_base') {
    const found =
      strongholds.find((l) => l.id === activeWorldNode) ??
      hunts.find((l) => l.id === activeWorldNode);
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

export function renderBoardroomDossierHtml(
  save: SaveState,
  unlocked: ZombieClass[]
): string {
  return `
    <aside class="az-plate az-target-card az-dossier-base">
      <div class="az-target-body">
        <div class="az-dossier-kicker" style="color:#4ade80;">HOME BASE &bull; SAFE ZONE</div>
        <h2 style="margin:0;font-size:17px;font-weight:900;letter-spacing:0.06em;">HAVEN BOARDROOM</h2>
        <p class="az-dossier-desc">Inspect your 3D Zombie Squad on the turntable, unlock branching skill trees &amp; 3D cosmetics, stock gear at Mags' market, or tap any destination across Haven Valley. Hit the pulsing amber <strong>CONVOY</strong> pin for bonus XP &amp; meat.</p>
        <div class="az-mini-squad">
          ${unlocked
            .map((cls) => {
              const h = save.heroes[cls];
              const col = CLASS_COLOR[cls];
              const xp = getHeroXpProgress(h);
              return `<div class="az-pms-chip" style="border-color:${col};">${heroPortraitSvg(cls, 28)}<b>${esc(h.callsign)}</b><span class="az-mono az-pms-lv">LV${h.level}</span><div class="az-pms-xp"><i style="width:${Math.round(xp.ratio * 100)}%;background:${col};"></i></div></div>`;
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

export function renderWorldMapSummary(ctx: WorldMapViewContext): string {
  // Re-export helper signature used by LairHubUI modular view layer
  void ZOMBIE_CLASSES;
  void MAX_HERO_DEPLOY_SOLO;
  void getHeroEffectiveStats;
  void CLASS_NAME;
  void iconSvg;
  return renderBoardroomDossierHtml(ctx.save, ctx.unlockedHeroClasses());
}
