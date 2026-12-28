import { COLOSSEUM_TIERS, STRAIN_COLOR } from '../data/colosseumMoves';
import { ZOMBIE_CLASSES } from '../data/classes';
import type { ColosseumHUDState, FighterSnapshot } from '../engine/ColosseumSession';
import { heroPortraitSvg } from './heroPortraits';
import { iconSvg } from './icons';

export interface ColosseumHUDCallbacks {
  onSelectTier: (tierIdx: number) => void;
  onStartBout: () => void;
  onUseMove: (moveId: string) => void;
  onSwap: () => void;
  onFeed: () => void;
  onDominate: () => void;
  onExit: () => void;
}

function esc(t: string): string {
  return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function renderStatusTags(f: FighterSnapshot): string {
  const tags: string[] = [];
  if (f.bleedTurns > 0) tags.push(`<span class="az-pit-st az-st-bleed">BLEED</span>`);
  if (f.armorBreakTurns > 0) tags.push(`<span class="az-pit-st az-st-brk">-DEF</span>`);
  if (f.shockTurns > 0) tags.push(`<span class="az-pit-st az-st-shk">SHOCK</span>`);
  if (f.frenzyTurns > 0) tags.push(`<span class="az-pit-st az-st-frz">+ATK</span>`);
  if (f.guarding) tags.push(`<span class="az-pit-st az-st-grd">GUARD</span>`);
  return tags.join('');
}

/**
 * THE PIT — Turn-Based Zombie Colosseum UI (Pokémon-meets-Persona angled tactical battle deck).
 * Zero scrollbars on 844x390, 780x360, and 667x375.
 */
export class ColosseumHUD {
  private readonly container: HTMLElement;
  private readonly callbacks: ColosseumHUDCallbacks;
  private readonly root: HTMLDivElement;
  private visible = false;
  private lastHash = '';

  constructor(container: HTMLElement, callbacks: ColosseumHUDCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.root = document.createElement('div');
    this.root.className = 'az-pit-root az-hidden';
    this.container.appendChild(this.root);
  }

  public show(): void {
    this.visible = true;
    this.lastHash = '';
    this.root.classList.remove('az-hidden');
  }

  public hide(): void {
    this.visible = false;
    this.root.classList.add('az-hidden');
  }

  public update(state: ColosseumHUDState): void {
    if (!this.visible) return;
    const p = state.playerTeam[state.playerActiveIdx];
    const e = state.enemyTeam[state.enemyActiveIdx];
    const hash = [
      state.phase,
      state.selectedTier,
      state.unlockedTier,
      state.playerActiveIdx,
      state.enemyActiveIdx,
      p?.hp,
      e?.hp,
      state.bioFeed,
      state.canDominate,
      state.announcerText,
      state.floatingPop?.id ?? 0,
      state.moves.map((m) => m.cooldownLeft).join(','),
    ].join('|');
    if (hash === this.lastHash) return;
    this.lastHash = hash;

    const header = `
      <header class="az-pit-top">
        <div class="az-pit-banner">
          <span class="az-pit-eyebrow">UNDERGROUND BIO-ARENA</span>
          <span class="az-pit-title">${esc(state.tierName)}</span>
        </div>
        <div class="az-pit-announcer">${esc(state.announcerText)}</div>
        <button type="button" class="az-btn az-btn-sm az-btn-ghost" data-pit="exit">
          ${iconSvg('back', 14)}<span>WORLD MAP</span>
        </button>
      </header>
    `;

    let body = '';

    if (state.phase === 'tier_select') {
      const tiers = COLOSSEUM_TIERS.map((t) => {
        const locked = t.tierIndex > state.unlockedTier;
        const active = t.tierIndex === state.selectedTier;
        return `
          <button type="button" class="az-pit-tier ${active ? 'az-on' : ''} ${locked ? 'az-locked' : ''}" data-pit-tier="${t.tierIndex}" ${locked ? 'disabled' : ''}>
            <div class="az-pt-head">
              <span class="az-pt-num az-mono">TIER ${t.tierIndex + 1}</span>
              <span class="az-pt-lv az-mono">LV${t.enemyLevel}</span>
            </div>
            <strong>${esc(t.name)}</strong>
            <span class="az-pt-foes">${t.enemies.map((x) => esc(x.callsign)).join(' + ')}</span>
            <span class="az-pt-rew az-mono">+${t.rewardXp}XP · +${t.rewardSupplies}S · +${t.rewardMutagen}M</span>
          </button>`;
      }).join('');

      body = `
        <div class="az-pit-select-wrap">
          <div class="az-pit-tier-grid">${tiers}</div>
          <div class="az-pit-select-foot">
            <span class="az-pit-type-hint az-mono">FERAL &gt; TECH &gt; VOLATILE &gt; VENOM &gt; ARMORED &gt; FERAL • WEAKEN UNOWNED FOES TO DOMINATE!</span>
            <button type="button" class="az-btn az-btn-go az-pit-enter" data-pit="start">
              ${iconSvg('play', 16)}<span>ENTER THE PIT</span>
            </button>
          </div>
        </div>
      `;
    } else if (state.phase === 'victory' || state.phase === 'defeat') {
      const r = state.resultSummary;
      body = `
        <div class="az-pit-result-wrap">
          <div class="az-pit-result-card">
            <div class="az-stamp ${r?.won ? 'az-stamp-emerald' : 'az-stamp-crimson'}">${r?.won ? 'PIT CHAMPION' : 'KNOCKED OUT'}</div>
            <div class="az-pit-rew-row az-mono">
              <span>+${r?.xpGained ?? 0} HERO XP</span>
              <span>+${r?.supplies ?? 0} SUPPLIES</span>
              <span>+${r?.mutagen ?? 0} MUTAGEN</span>
              ${(r?.meat ?? 0) > 0 ? `<span>+${r?.meat} MEAT</span>` : ''}
            </div>
            ${
              r?.leveledHeroes?.length
                ? `<div class="az-pit-lvlup">LEVEL UP! ${r.leveledHeroes.map((c) => ZOMBIE_CLASSES[c].defaultCallsign).join(' + ')} GREW STRONGER!</div>`
                : ''
            }
            ${
              r?.recruitedHero
                ? `<div class="az-pit-recruit">★ ${ZOMBIE_CLASSES[r.recruitedHero].defaultCallsign} RECRUITED INTO YOUR PACK!</div>`
                : ''
            }
            <div class="az-pit-res-btns">
              <button type="button" class="az-btn az-btn-brass" data-pit="start">REMATCH</button>
              <button type="button" class="az-btn az-btn-ghost" data-pit="tiers">TIERS</button>
              <button type="button" class="az-btn az-btn-go" data-pit="exit">WORLD MAP</button>
            </div>
          </div>
        </div>
      `;
    } else if (p && e) {
      const pPct = Math.max(0, Math.min(100, Math.round((p.hp / Math.max(1, p.maxHp)) * 100)));
      const ePct = Math.max(0, Math.min(100, Math.round((e.hp / Math.max(1, e.maxHp)) * 100)));
      const busy = state.phase !== 'player_turn';
      const otherAlive = state.playerTeam.some((f, i) => i !== state.playerActiveIdx && f.alive);

      const moveBtns = state.moves
        .map((m) => {
          const cd = m.cooldownLeft > 0;
          const effBadge =
            m.power > 0 && m.effectiveness > 1
              ? `<span class="az-mv-eff az-eff-up">1.5× SUPER</span>`
              : m.power > 0 && m.effectiveness < 1
                ? `<span class="az-mv-eff az-eff-dn">0.7× RESIST</span>`
                : '';
          return `
            <button type="button" class="az-pit-move" data-pit-move="${m.id}" style="--mc:${STRAIN_COLOR[m.type]};" ${busy || cd ? 'disabled' : ''}>
              <div class="az-mv-top">
                <strong>${esc(m.name)}</strong>
                ${cd ? `<span class="az-mv-cd az-mono">CD ${m.cooldownLeft}</span>` : effBadge}
              </div>
              <div class="az-mv-sub">
                <span class="az-mv-type" style="color:${STRAIN_COLOR[m.type]};">${m.type}</span>
                <span>${esc(m.shortDesc)}</span>
              </div>
            </button>`;
        })
        .join('');

      body = `
        <div class="az-pit-fighters">
          <div class="az-pit-plate az-pit-player" style="--fc:${p.strainColor};">
            <div class="az-pf-port">${heroPortraitSvg(p.zClass, 40)}</div>
            <div class="az-pf-info">
              <div class="az-pf-row">
                <strong>${esc(p.callsign)}</strong>
                <span class="az-pf-lv az-mono">LV${p.level}</span>
                <span class="az-pf-type" style="background:${p.strainColor};">${p.strain}</span>
                <span class="az-pf-dots">${state.playerTeam.map((x) => `<i class="${x.alive ? 'az-alive' : ''}"></i>`).join('')}</span>
              </div>
              <div class="az-pf-hp"><div style="width:${pPct}%;background:${p.strainColor};"></div></div>
              <div class="az-pf-foot az-mono"><span>${p.hp}/${p.maxHp} HP</span><span>${renderStatusTags(p)}</span></div>
            </div>
          </div>

          <div class="az-pit-plate az-pit-enemy" style="--fc:${e.strainColor};">
            <div class="az-pf-info">
              <div class="az-pf-row">
                <span class="az-pf-dots">${state.enemyTeam.map((x) => `<i class="${x.alive ? 'az-alive' : ''}"></i>`).join('')}</span>
                <span class="az-pf-type" style="background:${e.strainColor};">${e.strain}</span>
                <span class="az-pf-lv az-mono">LV${e.level}</span>
                <strong>${esc(e.callsign)}</strong>
              </div>
              <div class="az-pf-hp"><div style="width:${ePct}%;background:${e.strainColor};"></div></div>
              <div class="az-pf-foot az-mono"><span>${renderStatusTags(e)}</span><span>${e.hp}/${e.maxHp} HP</span></div>
            </div>
            <div class="az-pf-port">${heroPortraitSvg(e.zClass, 40)}</div>
          </div>
        </div>

        ${
          state.floatingPop
            ? `<div class="az-pit-pop az-pop-${state.floatingPop.side}" style="color:${state.floatingPop.color};">${esc(state.floatingPop.text)}</div>`
            : ''
        }

        <div class="az-pit-deck">
          <div class="az-pit-moves">${moveBtns}</div>
          <div class="az-pit-cmds">
            <button type="button" class="az-pit-cmd" data-pit="swap" ${busy || !otherAlive ? 'disabled' : ''}>
              ${iconSvg('horde', 14)}<span>SWAP</span>
            </button>
            <button type="button" class="az-pit-cmd az-cmd-feed" data-pit="feed" ${busy || state.bioFeed < 1 ? 'disabled' : ''}>
              ${iconSvg('meat', 14)}<span>FEED (${state.bioFeed})</span>
            </button>
            ${
              state.canDominate
                ? `<button type="button" class="az-pit-cmd az-cmd-dom" data-pit="dominate">
                    ★ DOMINATE ${esc(state.dominateTargetName)}
                  </button>`
                : ''
            }
          </div>
        </div>
      `;
    }

    this.root.innerHTML = `${header}${body}`;
    this.bindHandlers();
  }

  private bindHandlers(): void {
    this.root.querySelectorAll<HTMLButtonElement>('[data-pit-tier]').forEach((b) => {
      b.addEventListener('click', () => {
        const idx = Number(b.dataset.pitTier);
        if (Number.isFinite(idx)) this.callbacks.onSelectTier(idx);
      });
    });
    this.root.querySelector('[data-pit="start"]')?.addEventListener('click', () => this.callbacks.onStartBout());
    this.root.querySelector('[data-pit="tiers"]')?.addEventListener('click', () => this.callbacks.onSelectTier(0));
    this.root.querySelector('[data-pit="exit"]')?.addEventListener('click', () => this.callbacks.onExit());
    this.root.querySelectorAll<HTMLButtonElement>('[data-pit-move]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.dataset.pitMove;
        if (id) this.callbacks.onUseMove(id);
      });
    });
    this.root.querySelector('[data-pit="swap"]')?.addEventListener('click', () => this.callbacks.onSwap());
    this.root.querySelector('[data-pit="feed"]')?.addEventListener('click', () => this.callbacks.onFeed());
    this.root.querySelector('[data-pit="dominate"]')?.addEventListener('click', () => this.callbacks.onDominate());
  }

  public dispose(): void {
    this.root.remove();
  }
}
