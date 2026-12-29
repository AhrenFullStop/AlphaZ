import type { StoryBeat } from '../types';
import { iconSvg, portraitSvg } from './icons';

export interface StoryUICallbacks {
  onComplete?: () => void;
  onBeatChange?: (index: number, beat: StoryBeat) => void;
  onChoice?: (choice: NonNullable<StoryBeat['choices']>[number]) => void;
}

const PORTRAIT_MAP: Record<string, string> = {
  cole: './art/portrait_cole.jpg',
  elena: './art/portrait_elena.jpg',
  dale: './art/portrait_vance.jpg',
  mara: './art/portrait_kess.jpg',
  shopkeeper: './art/portrait_shopkeeper.jpg',
};

const BROLL_MAP: Record<string, string> = {
  evac_gate: './art/broll_evac_gate.jpg',
  valley_outpost: './art/broll_valley_outpost.jpg',
  horde_rising: './art/broll_horde_rising.jpg',
};

const decodeCache = new Map<string, Promise<void>>();
const imageHolders: HTMLImageElement[] = [];

function ensureDecoded(src: string): Promise<void> {
  const existing = decodeCache.get(src);
  if (existing) return existing;
  const img = new Image();
  img.decoding = 'async';
  img.src = src;
  imageHolders.push(img);
  const p = img.decode().catch(() => {});
  decodeCache.set(src, p);
  return p;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

/**
 * Preloads and decodes all optimized story B-roll illustrations and portraits at boot
 * so story beats open instantaneously with zero white flashes or Ken Burns restarts.
 */
export function preloadStoryArt(): Promise<void> {
  const urls = [...Object.values(BROLL_MAP), ...Object.values(PORTRAIT_MAP)];
  return Promise.all(urls.map(ensureDecoded)).then(() => undefined);
}

/**
 * Persistent double-buffered StoryUI overlay:
 * - Builds DOM once in the constructor (never replaces innerHTML on beat transitions).
 * - Keeps two stacked B-roll <img> layers so repeating the same B-roll never resets Ken Burns,
 *   and switching B-roll smoothly crossfades (420ms) only after decode completes.
 */
export class StoryUI {
  private readonly container: HTMLElement;
  private readonly callbacks: StoryUICallbacks;
  private readonly root: HTMLDivElement;

  private readonly brollImgs: [HTMLImageElement, HTMLImageElement];
  private readonly dotsWrap: HTMLDivElement;
  private readonly storyBox: HTMLDivElement;
  private readonly portraitImg: HTMLImageElement;
  private readonly portraitFallback: HTMLSpanElement;
  private readonly speakerEl: HTMLSpanElement;
  private readonly roleEl: HTMLSpanElement;
  private readonly textEl: HTMLParagraphElement;
  private readonly nextLabelEl: HTMLSpanElement;
  private readonly copyEl: HTMLDivElement;
  private readonly choicesWrap: HTMLDivElement;

  private beats: StoryBeat[] = [];
  private index = 0;
  private visible = false;
  private activeOnComplete: (() => void) | null = null;
  private waitingForChoice = false;

  private activeBrollKey: string | null = null;
  private activeSlot: 0 | 1 = 0;
  private activePortraitKey: string | null = null;
  private transitionSeq = 0;

  constructor(container: HTMLElement, callbacks: StoryUICallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    this.root = document.createElement('div');
    this.root.className = 'az-story-root az-hidden';
    this.root.innerHTML = `
      <div class="az-story-broll-wrap" aria-hidden="true">
        <img class="az-story-broll-img" data-slot="0" alt="" decoding="async" />
        <img class="az-story-broll-img" data-slot="1" alt="" decoding="async" />
        <div class="az-story-broll-scrim"></div>
      </div>
      <div class="az-story-top">
        <div class="az-story-dots" data-el="dots" aria-hidden="true"></div>
        <button type="button" class="az-btn az-btn-sm az-btn-ghost" data-action="skip">
          SKIP
        </button>
      </div>
      <div class="az-story-box" data-el="box">
        <div class="az-story-portrait">
          <img class="az-story-portrait-img" data-el="portrait-img" alt="" decoding="async" />
          <span class="az-story-portrait-fallback az-hidden" data-el="portrait-fallback"></span>
        </div>
        <div class="az-story-copy">
          <div>
            <div class="az-story-hdr">
              <span class="az-story-speaker" data-el="speaker"></span>
              <span class="az-story-role" data-el="role"></span>
            </div>
            <p class="az-story-text" data-el="text"></p>
            <div class="az-story-choices az-hidden" data-el="choices"></div>
          </div>
          <div class="az-story-next">
            <span data-el="next-lbl">NEXT</span>
            ${iconSvg('play', 12)}
          </div>
        </div>
      </div>
    `;

    this.brollImgs = [
      this.q<HTMLImageElement>('[data-slot="0"]'),
      this.q<HTMLImageElement>('[data-slot="1"]'),
    ];
    this.dotsWrap = this.q<HTMLDivElement>('[data-el="dots"]');
    this.storyBox = this.q<HTMLDivElement>('[data-el="box"]');
    this.portraitImg = this.q<HTMLImageElement>('[data-el="portrait-img"]');
    this.portraitFallback = this.q<HTMLSpanElement>('[data-el="portrait-fallback"]');
    this.speakerEl = this.q<HTMLSpanElement>('[data-el="speaker"]');
    this.roleEl = this.q<HTMLSpanElement>('[data-el="role"]');
    this.textEl = this.q<HTMLParagraphElement>('[data-el="text"]');
    this.nextLabelEl = this.q<HTMLSpanElement>('[data-el="next-lbl"]');
    this.copyEl = this.q<HTMLDivElement>('.az-story-copy');
    this.choicesWrap = this.q<HTMLDivElement>('[data-el="choices"]');

    this.root.addEventListener('click', this.handleSurfaceClick);
    window.addEventListener('keydown', this.handleKeyDown);
    this.container.appendChild(this.root);
  }

  public show(beats: StoryBeat[], onComplete?: () => void): void {
    if (!beats || beats.length === 0) {
      onComplete?.();
      this.callbacks.onComplete?.();
      return;
    }

    const seq = ++this.transitionSeq;
    this.beats = beats;
    this.index = 0;
    this.visible = true;
    this.activeOnComplete = onComplete ?? null;
    this.activeBrollKey = null;
    this.activePortraitKey = null;
    this.brollImgs[0].classList.remove('az-broll-active');
    this.brollImgs[1].classList.remove('az-broll-active');

    // Warm all beat art upfront while ensuring beat 0 is decoded before revealing overlay
    const first = beats[0];
    const firstBrollKey = first.broll && BROLL_MAP[first.broll] ? first.broll : 'valley_outpost';
    const decodes: Promise<void>[] = [];
    for (const b of beats) {
      if (b.broll && BROLL_MAP[b.broll]) decodes.push(ensureDecoded(BROLL_MAP[b.broll]));
      if (PORTRAIT_MAP[b.portrait]) decodes.push(ensureDecoded(PORTRAIT_MAP[b.portrait]));
    }
    const firstDecodes: Promise<void>[] = [ensureDecoded(BROLL_MAP[firstBrollKey])];
    if (PORTRAIT_MAP[first.portrait]) firstDecodes.push(ensureDecoded(PORTRAIT_MAP[first.portrait]));

    this.applyBeatTextAndMeta(first, seq);
    this.root.classList.remove('az-hidden', 'az-story-open');

    const reveal = () => {
      if (!this.visible || seq !== this.transitionSeq) return;
      const slot = this.brollImgs[0];
      this.activeSlot = 0;
      this.activeBrollKey = firstBrollKey;
      slot.src = BROLL_MAP[firstBrollKey];
      slot.classList.add('az-broll-active');
      requestAnimationFrame(() => {
        if (this.visible && seq === this.transitionSeq) {
          this.root.classList.add('az-story-open');
        }
      });
      this.callbacks.onBeatChange?.(0, first);
    };

    if (firstDecodes.length === 0) {
      reveal();
    } else {
      void Promise.race([Promise.all(firstDecodes), delay(260)]).then(reveal);
    }
  }

  public hide(): void {
    this.transitionSeq += 1;
    this.visible = false;
    this.beats = [];
    this.activeOnComplete = null;
    this.activeBrollKey = null;
    this.activePortraitKey = null;
    this.root.classList.remove('az-story-open');
    this.root.classList.add('az-hidden');
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    this.root.removeEventListener('click', this.handleSurfaceClick);
    this.root.remove();
  }

  private q<T extends Element>(selector: string): T {
    const el = this.root.querySelector<T>(selector);
    if (!el) throw new Error(`StoryUI missing element: ${selector}`);
    return el;
  }

  private advance(): void {
    if (!this.visible || this.waitingForChoice) return;
    if (this.index + 1 < this.beats.length) {
      this.index += 1;
      const beat = this.beats[this.index];
      const seq = ++this.transitionSeq;
      this.applyBeatTextAndMeta(beat, seq);
      this.crossfadeBrollIfNeeded(beat.broll, seq);
      this.callbacks.onBeatChange?.(this.index, beat);
    } else {
      this.finish();
    }
  }

  private finish(): void {
    const doneCb = this.activeOnComplete;
    this.hide();
    if (doneCb) {
      doneCb();
    } else {
      this.callbacks.onComplete?.();
    }
  }

  private applyBeatTextAndMeta(beat: StoryBeat, seq: number): void {
    const isLast = this.index === this.beats.length - 1;
    this.dotsWrap.innerHTML = this.beats
      .map(
        (_, i) =>
          `<span class="az-story-dot ${i < this.index ? 'az-done' : i === this.index ? 'az-now' : ''}"></span>`
      )
      .join('');

    this.storyBox.className = `az-story-box az-p-${beat.portrait}`;
    this.speakerEl.textContent = beat.speaker;
    this.roleEl.textContent = beat.roleTag;
    this.textEl.textContent = beat.text;

    const choices = beat.choices ?? [];
    if (choices.length > 0) {
      this.waitingForChoice = true;
      this.choicesWrap.classList.remove('az-hidden');
      this.nextLabelEl.textContent = 'CHOOSE';
      this.choicesWrap.innerHTML = choices
        .map(
          (c, i) => `
            <button type="button" class="az-story-choice-btn" data-choice-idx="${i}" style="--sc:${
              c.alignment === 'elena_alliance'
                ? '#4ade80'
                : c.alignment === 'apex_dominion'
                  ? '#a855f7'
                  : '#f59e0b'
            };">
              <b>${c.label}</b>
              <span>${c.sublabel}</span>
            </button>`
        )
        .join('');
      this.choicesWrap.querySelectorAll<HTMLButtonElement>('[data-choice-idx]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const idx = Number(btn.dataset.choiceIdx ?? -1);
          const picked = choices[idx];
          if (!picked) return;
          this.waitingForChoice = false;
          this.choicesWrap.classList.add('az-hidden');
          this.callbacks.onChoice?.(picked);
          this.advance();
        });
      });
    } else {
      this.waitingForChoice = false;
      this.choicesWrap.classList.add('az-hidden');
      this.choicesWrap.innerHTML = '';
      this.nextLabelEl.textContent = isLast ? 'BEGIN' : 'NEXT';
    }
    if (typeof this.copyEl.animate === 'function') {
      this.copyEl.animate(
        [
          { opacity: 0.35, transform: 'translateY(4px)' },
          { opacity: 1, transform: 'translateY(0px)' },
        ],
        { duration: 220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
      );
    }

    if (beat.portrait !== this.activePortraitKey) {
      this.activePortraitKey = beat.portrait;
      const pSrc = PORTRAIT_MAP[beat.portrait];
      if (pSrc) {
        this.portraitFallback.classList.add('az-hidden');
        this.portraitImg.classList.remove('az-hidden');
        void ensureDecoded(pSrc).then(() => {
          if (!this.visible || seq !== this.transitionSeq) return;
          this.portraitImg.src = pSrc;
          this.portraitImg.alt = beat.speaker;
        });
        if (!this.portraitImg.src) {
          this.portraitImg.src = pSrc;
          this.portraitImg.alt = beat.speaker;
        }
      } else {
        this.portraitImg.classList.add('az-hidden');
        this.portraitFallback.innerHTML = portraitSvg(
          beat.portrait === 'shopkeeper' ? 'radio' : beat.portrait
        );
        this.portraitFallback.classList.remove('az-hidden');
      }
    }
  }

  private crossfadeBrollIfNeeded(nextKey: StoryBeat['broll'], seq: number): void {
    // Keep current Ken Burns image untouched if unchanged or omitted (zero flicker/black flash!)
    if (!nextKey || !BROLL_MAP[nextKey] || nextKey === this.activeBrollKey) return;

    const nextSlot: 0 | 1 = this.activeSlot === 0 ? 1 : 0;
    const prevSlot = this.activeSlot;
    const nextImg = this.brollImgs[nextSlot];
    const prevImg = this.brollImgs[prevSlot];
    const nextSrc = BROLL_MAP[nextKey];

    void Promise.race([ensureDecoded(nextSrc), delay(240)]).then(() => {
      if (!this.visible || seq !== this.transitionSeq) return;
      nextImg.src = nextSrc;
      nextImg.classList.add('az-broll-active');
      prevImg.classList.remove('az-broll-active');
      this.activeSlot = nextSlot;
      this.activeBrollKey = nextKey;
    });
  }

  private handleSurfaceClick = (e: MouseEvent): void => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-action="skip"]')) {
      e.stopPropagation();
      this.finish();
      return;
    }
    if (target?.closest('[data-choice-idx]')) return;
    this.advance();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (!this.visible) return;
    if (e.code === 'Space' || e.code === 'Enter') {
      if (this.waitingForChoice) return;
      e.preventDefault();
      this.advance();
    } else if (e.code === 'Escape') {
      e.preventDefault();
      this.finish();
    }
  };
}
