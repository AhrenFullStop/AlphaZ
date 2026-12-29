import { ZOMBIE_CLASSES, ZOMBIE_CLASS_ORDER, getHeroEffectiveStats, getHeroMoodMeta } from '../data/classes';
import type { CoopLobbyState } from '../net/CoopManager';
import type { LevelDef, SaveState, VoiceMode, ZombieClass } from '../types';
import { CLASS_COLOR, classIcon, iconSvg } from './icons';

export interface CoopLobbyCallbacks {
  onClose: () => void;
  onHostRoom: (levelId: string, heroClass: ZombieClass, callsign: string) => void;
  onJoinRoom: (code: string, heroClass: ZombieClass, callsign: string) => void;
  onLeaveRoom: () => void;
  onSelectHostLevel: (levelId: string) => void;
  onSelectLocalHero: (heroClass: ZombieClass) => void;
  onToggleReady: () => void;
  onLaunchDuo: () => void;
  onSetVoiceMode: (mode: VoiceMode) => void;
  onTestMic: () => void;
}

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Compact landscape-mobile 2-Player Co-Op Lobby powered by PurrNet Cheetah + WebRTC Squad Radio.
 * Enforces 1 Hero Zombie per player (2 Heroes total across the duo) and fits cleanly at 844x390 & 667x375.
 */
export class CoopLobbyUI {
  private readonly container: HTMLElement;
  private readonly callbacks: CoopLobbyCallbacks;
  private readonly root: HTMLDivElement;

  private save: SaveState | null = null;
  private levels: LevelDef[] = [];
  private lobbyState: CoopLobbyState | null = null;
  private visible = false;

  private draftCode = '';
  private draftCallsign = 'COLE-1';
  private draftLevelId = 'r1_s1_oakridge';
  private draftHero: ZombieClass = 'normie';
  private copiedFeedback = false;

  constructor(container: HTMLElement, callbacks: CoopLobbyCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.root = document.createElement('div');
    this.root.className = 'az-modal-backdrop az-hidden';
    this.container.appendChild(this.root);
  }

  public show(
    save: SaveState,
    levels: LevelDef[],
    lobbyState: CoopLobbyState,
    prefillCode?: string
  ): void {
    this.save = save;
    this.levels = levels.filter((l) => !l.isPrologueEscape);
    this.lobbyState = lobbyState;
    if (prefillCode) {
      this.draftCode = prefillCode.trim().toUpperCase();
      this.draftCallsign = 'RECON-2';
    }
    const unlocked = this.getUnlockedHeroes();
    if (!unlocked.includes(this.draftHero)) {
      this.draftHero = unlocked[0] ?? 'normie';
    }
    if (
      save.worldMapNodeId &&
      this.levels.some((l) => l.id === save.worldMapNodeId)
    ) {
      this.draftLevelId = save.worldMapNodeId;
    } else if (!this.levels.some((l) => l.id === this.draftLevelId)) {
      this.draftLevelId = this.levels[0]?.id ?? 'r1_s1_oakridge';
    }
    this.visible = true;
    this.render();
    this.root.classList.remove('az-hidden');
  }

  public update(save: SaveState, lobbyState: CoopLobbyState): void {
    this.save = save;
    this.lobbyState = lobbyState;
    if (lobbyState.levelId) this.draftLevelId = lobbyState.levelId;
    if (this.visible) this.render();
  }

  public hide(): void {
    this.visible = false;
    this.root.classList.add('az-hidden');
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public dispose(): void {
    this.root.remove();
  }

  private getUnlockedHeroes(): ZombieClass[] {
    if (!this.save) return ['normie'];
    const list = ZOMBIE_CLASS_ORDER.filter((c) => Boolean(this.save?.heroes[c]?.unlocked));
    return list.length > 0 ? list : ['normie'];
  }

  private render(): void {
    if (!this.save || !this.lobbyState) return;
    const st = this.lobbyState;
    const isConnected = st.connectionState === 'connected';
    const isBusy = st.connectionState === 'loading' || st.connectionState === 'connecting';
    const unlocked = this.getUnlockedHeroes();

    const voiceModeBtns = (['ptt', 'open', 'muted'] as VoiceMode[])
      .map((m) => {
        const active = st.voice.mode === m;
        const label = m === 'ptt' ? 'PTT' : m === 'open' ? 'OPEN' : 'MUTE';
        return `<button type="button" class="az-coop-vbtn ${active ? 'az-on' : ''}" data-voice-mode="${m}">${label}</button>`;
      })
      .join('');

    const heroChips = unlocked
      .map((cls) => {
        const hero = this.save!.heroes[cls];
        const eff = getHeroEffectiveStats(hero);
        const mood = getHeroMoodMeta(eff.mood);
        const active = this.draftHero === cls;
        const color = CLASS_COLOR[cls];
        return `
          <button
            type="button"
            class="az-coop-hero-chip ${active ? 'az-on' : ''}"
            data-pick-hero="${cls}"
            style="${active ? `border-color:${color};background:rgba(255,255,255,0.08);` : ''}"
          >
            <span style="color:${color};display:flex;">${classIcon(cls, 15)}</span>
            <span class="az-mono" style="font-size:10px;font-weight:900;">${esc(hero.callsign)}</span>
            <span class="az-mono" style="font-size:9px;color:${mood.color};">L${hero.level}</span>
          </button>
        `;
      })
      .join('');

    const levelOptions = this.levels
      .map(
        (lvl) =>
          `<option value="${esc(lvl.id)}" ${lvl.id === this.draftLevelId ? 'selected' : ''}>${esc(lvl.shortName || lvl.name)}</option>`
      )
      .join('');

    const bodyHtml = !isConnected
      ? `
        <div class="az-coop-grid">
          <div class="az-coop-col">
            <div class="az-coop-sec-title">HOST OR JOIN (FREE P2P RELAY)</div>
            <div style="display:flex;gap:6px;align-items:center;">
              <input
                type="text"
                class="az-coop-input"
                data-input="callsign"
                value="${esc(this.draftCallsign)}"
                maxlength="10"
                placeholder="CALLSIGN"
                style="width:110px;"
              />
              <button type="button" class="az-btn az-btn-sm az-btn-go" data-action="host" ${isBusy ? 'disabled' : ''} style="flex:1;min-height:34px;">
                ${iconSvg('coop', 14)}
                <span>${isBusy ? 'CONNECTING...' : 'HOST ROOM'}</span>
              </button>
            </div>

            <div style="display:flex;gap:6px;align-items:center;">
              <input
                type="text"
                class="az-coop-input az-mono"
                data-input="code"
                value="${esc(this.draftCode)}"
                maxlength="12"
                placeholder="ROOM CODE"
                style="flex:1;text-transform:uppercase;letter-spacing:0.14em;"
              />
              <button type="button" class="az-btn az-btn-sm az-btn-brass" data-action="join" ${isBusy ? 'disabled' : ''} style="min-height:34px;padding:0 14px;">
                JOIN
              </button>
            </div>

            <div class="az-coop-sec-title" style="margin-top:4px;">MISSION TARGET</div>
            <select class="az-coop-select" data-select="level">${levelOptions}</select>

            ${
              st.errorMessage
                ? `<div class="az-coop-err">${esc(st.errorMessage)}</div>`
                : `<div class="az-coop-hint">1 Hero per player (2 total) &bull; Built-in WebRTC Squad Radio</div>`
            }
          </div>

          <div class="az-coop-col">
            <div class="az-coop-sec-title">YOUR 1 HERO SLOT (SLOT ${this.draftCode ? 'B' : 'A'})</div>
            <div class="az-coop-hero-row">${heroChips}</div>

            <div class="az-coop-sec-title" style="margin-top:6px;">SQUAD RADIO VOICE</div>
            <div class="az-coop-voice-bar">
              <span style="color:${st.voice.micReady ? 'var(--az-emerald)' : 'var(--az-lamp)'};display:flex;">
                ${iconSvg(st.voice.mode === 'muted' ? 'mic_off' : 'mic', 15)}
              </span>
              <div class="az-coop-vgroup">${voiceModeBtns}</div>
              <button type="button" class="az-btn az-btn-sm az-btn-ghost" data-action="test-mic" style="min-height:26px;padding:0 8px;font-size:10px;">
                ${st.voice.micReady ? 'MIC OK' : 'ENABLE MIC'}
              </button>
            </div>
            <div class="az-coop-hint">
              ${st.voice.micError ? esc(st.voice.micError) : st.voice.micReady ? 'Microphone live & filtered for squad comms.' : 'Tap ENABLE MIC for voice comms (works listen-only too).'}
            </div>
          </div>
        </div>
      `
      : this.renderConnectedRoom(st, heroChips, voiceModeBtns, levelOptions);

    this.root.innerHTML = `
      <section class="az-modal az-coop-modal">
        <header class="az-modal-hdr" style="padding:10px 14px;">
          <div style="display:flex;align-items:center;gap:8px;">
            <span style="color:var(--az-cyan);display:flex;">${iconSvg('coop', 18)}</span>
            <h2 class="az-modal-title">CO-OP 2P &bull; SQUAD RADIO</h2>
            ${
              isConnected && st.roomCode
                ? `<span class="az-tag az-mono" style="color:var(--az-emerald);border-color:rgba(74,222,128,0.5);">ROOM ${esc(st.roomCode)}</span>`
                : ''
            }
          </div>
          <button type="button" class="az-btn az-btn-sm az-btn-ghost" data-action="close" aria-label="Close" style="min-height:30px;padding:0 8px;">
            ${iconSvg('close', 16)}
          </button>
        </header>
        <div class="az-modal-body" style="padding:10px 14px;">
          ${bodyHtml}
        </div>
      </section>
    `;

    this.bindHandlers();
  }

  private renderConnectedRoom(
    st: CoopLobbyState,
    heroChips: string,
    voiceModeBtns: string,
    levelOptions: string
  ): string {
    const membersHtml = [0, 1]
      .map((slot) => {
        const m = st.members[slot];
        if (!m) {
          return `
            <div class="az-coop-slot az-waiting">
              <span class="az-mono" style="font-size:10px;color:var(--az-ink-muted);">SLOT ${slot === 0 ? 'A' : 'B'}</span>
              <span style="font-size:11px;font-weight:800;color:var(--az-ink-dim);">WAITING FOR PARTNER...</span>
              <span style="font-size:10px;color:var(--az-ink-muted);">Share code ${esc(st.roomCode)}</span>
            </div>
          `;
        }
        const hSpec = ZOMBIE_CLASSES[m.heroClass];
        const color = CLASS_COLOR[m.heroClass];
        return `
          <div class="az-coop-slot ${m.ready ? 'az-ready' : ''}" style="border-left:3px solid ${color};">
            <div style="display:flex;align-items:center;justify-content:space-between;width:100%;">
              <span style="font-size:12px;font-weight:900;">${esc(m.callsign)} ${m.isLocal ? '(YOU)' : ''}</span>
              <span class="az-tag az-mono" style="color:${m.ready ? 'var(--az-emerald)' : 'var(--az-lamp)'};border-color:${m.ready ? 'rgba(74,222,128,0.5)' : 'rgba(245,158,11,0.4)'};">
                ${m.ready ? 'READY' : 'PREP'}
              </span>
            </div>
            <div style="display:flex;align-items:center;gap:6px;">
              <span style="color:${color};display:flex;">${classIcon(m.heroClass, 15)}</span>
              <span class="az-mono" style="font-size:10px;color:${color};">${esc(hSpec.defaultCallsign)} LV${m.heroLevel}</span>
              <span class="az-mono" style="font-size:10px;color:var(--az-ink-dim);">SLOT ${slot === 0 ? 'A' : 'B'}</span>
              ${m.speaking ? `<span class="az-speaking-dot" title="Speaking"></span>` : ''}
            </div>
          </div>
        `;
      })
      .join('');

    const localMember = st.members.find((m) => m.isLocal);
    const allReady = st.members.length >= 1 && st.members.every((m) => m.ready);

    return `
      <div class="az-coop-grid">
        <div class="az-coop-col">
          <div style="display:flex;align-items:center;gap:6px;">
            <span class="az-mono" style="font-size:13px;font-weight:900;letter-spacing:0.16em;color:var(--az-lamp);padding:5px 10px;background:rgba(2,6,23,0.7);border:1px solid var(--az-border-hi);border-radius:7px;">
              ${esc(st.roomCode || '----')}
            </span>
            <button type="button" class="az-btn az-btn-sm az-btn-brass" data-action="copy-link" style="min-height:30px;padding:0 10px;font-size:10px;">
              ${this.copiedFeedback ? 'COPIED!' : 'COPY INVITE'}
            </button>
            <button type="button" class="az-btn az-btn-sm az-btn-danger" data-action="leave" style="min-height:30px;padding:0 10px;font-size:10px;">
              LEAVE
            </button>
          </div>

          <div class="az-coop-slots">${membersHtml}</div>

          <div style="display:flex;align-items:center;gap:6px;margin-top:2px;">
            ${
              st.isHost
                ? `<select class="az-coop-select" data-select="level" style="flex:1;">${levelOptions}</select>`
                : `<span class="az-mono" style="font-size:11px;color:var(--az-lamp);">TARGET: ${esc(this.levels.find((l) => l.id === st.levelId)?.shortName ?? st.levelId)}</span>`
            }
          </div>
        </div>

        <div class="az-coop-col">
          <div class="az-coop-sec-title">YOUR HERO (1 SLOT)</div>
          <div class="az-coop-hero-row">${heroChips}</div>

          <div class="az-coop-sec-title" style="margin-top:4px;">
            SQUAD RADIO &bull; ${st.voice.connected ? 'VOICE LINKED' : st.voice.micReady ? 'STANDBY' : 'LISTEN-ONLY'}
          </div>
          <div class="az-coop-voice-bar">
            <span style="color:${st.voice.localSpeaking ? 'var(--az-emerald)' : 'var(--az-cyan)'};display:flex;">
              ${iconSvg(st.voice.mode === 'muted' ? 'mic_off' : 'mic', 15)}
            </span>
            <div class="az-coop-vgroup">${voiceModeBtns}</div>
          </div>

          <div style="display:flex;gap:8px;margin-top:auto;">
            <button type="button" class="az-btn az-btn-sm ${localMember?.ready ? 'az-btn-brass' : 'az-btn-ghost'}" data-action="toggle-ready" style="flex:1;min-height:36px;">
              ${localMember?.ready ? 'READY ✓' : 'READY UP'}
            </button>
            ${
              st.isHost
                ? `<button type="button" class="az-btn az-btn-sm az-btn-go" data-action="launch-duo" ${allReady ? '' : ''} style="flex:1.2;min-height:36px;">
                    ${iconSvg('play', 14)}
                    <span>DEPLOY DUO</span>
                  </button>`
                : ''
            }
          </div>
        </div>
      </div>
    `;
  }

  private bindHandlers(): void {
    this.root.querySelector('[data-action="close"]')?.addEventListener('click', () => {
      this.callbacks.onClose();
    });

    const callsignInput = this.root.querySelector<HTMLInputElement>('[data-input="callsign"]');
    callsignInput?.addEventListener('input', () => {
      this.draftCallsign = callsignInput.value.toUpperCase().slice(0, 10) || 'COLE-1';
    });

    const codeInput = this.root.querySelector<HTMLInputElement>('[data-input="code"]');
    codeInput?.addEventListener('input', () => {
      this.draftCode = codeInput.value.toUpperCase().slice(0, 12);
    });

    const levelSel = this.root.querySelector<HTMLSelectElement>('[data-select="level"]');
    levelSel?.addEventListener('change', () => {
      this.draftLevelId = levelSel.value;
      if (this.lobbyState?.connectionState === 'connected' && this.lobbyState.isHost) {
        this.callbacks.onSelectHostLevel(this.draftLevelId);
      }
    });

    this.root.querySelector('[data-action="host"]')?.addEventListener('click', () => {
      this.callbacks.onHostRoom(this.draftLevelId, this.draftHero, this.draftCallsign || 'COLE-1');
    });

    this.root.querySelector('[data-action="join"]')?.addEventListener('click', () => {
      this.callbacks.onJoinRoom(this.draftCode, this.draftHero, this.draftCallsign || 'RECON-2');
    });

    this.root.querySelector('[data-action="leave"]')?.addEventListener('click', () => {
      this.callbacks.onLeaveRoom();
    });

    this.root.querySelector('[data-action="copy-link"]')?.addEventListener('click', () => {
      const url = this.lobbyState?.shareUrl;
      if (url && navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(url);
      }
      this.copiedFeedback = true;
      this.render();
      window.setTimeout(() => {
        this.copiedFeedback = false;
        if (this.visible) this.render();
      }, 1600);
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-pick-hero]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cls = btn.dataset.pickHero as ZombieClass | undefined;
        if (!cls) return;
        this.draftHero = cls;
        if (this.lobbyState?.connectionState === 'connected') {
          this.callbacks.onSelectLocalHero(cls);
        } else {
          this.render();
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-voice-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.voiceMode as VoiceMode | undefined;
        if (mode) this.callbacks.onSetVoiceMode(mode);
      });
    });

    this.root.querySelector('[data-action="test-mic"]')?.addEventListener('click', () => {
      this.callbacks.onTestMic();
    });

    this.root.querySelector('[data-action="toggle-ready"]')?.addEventListener('click', () => {
      this.callbacks.onToggleReady();
    });

    this.root.querySelector('[data-action="launch-duo"]')?.addEventListener('click', () => {
      this.callbacks.onLaunchDuo();
    });
  }
}
