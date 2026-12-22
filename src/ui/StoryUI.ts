import type { StoryBeat } from '../types';
import { iconSvg, portraitSvg } from './icons';

export interface StoryUICallbacks {
  onComplete?: () => void;
  onBeatChange?: (index: number, beat: StoryBeat) => void;
}

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class StoryUI {
  private readonly container: HTMLElement;
  private readonly callbacks: StoryUICallbacks;
  private readonly root: HTMLDivElement;

  private beats: StoryBeat[] = [];
  private index = 0;
  private visible = false;
  private activeOnComplete: (() => void) | null = null;

  constructor(container: HTMLElement, callbacks: StoryUICallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    this.root = document.createElement('div');
    this.root.className = 'az-story-root az-hidden';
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

    this.beats = beats;
    this.index = 0;
    this.visible = true;
    this.activeOnComplete = onComplete ?? null;
    this.render();
    this.root.classList.remove('az-hidden');
    this.callbacks.onBeatChange?.(0, beats[0]);
  }

  public hide(): void {
    this.visible = false;
    this.beats = [];
    this.activeOnComplete = null;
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

  private advance(): void {
    if (!this.visible) return;
    if (this.index + 1 < this.beats.length) {
      this.index += 1;
      this.render();
      this.callbacks.onBeatChange?.(this.index, this.beats[this.index]);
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

  private handleSurfaceClick = (e: MouseEvent): void => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-action="skip"]')) {
      e.stopPropagation();
      this.finish();
      return;
    }
    this.advance();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (!this.visible) return;
    if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      this.advance();
    } else if (e.code === 'Escape') {
      e.preventDefault();
      this.finish();
    }
  };

  private render(): void {
    const beat = this.beats[this.index];
    if (!beat) return;

    const isLast = this.index === this.beats.length - 1;
    const dots = this.beats
      .map(
        (_, i) =>
          `<span class="az-story-dot ${i < this.index ? 'az-done' : i === this.index ? 'az-now' : ''}"></span>`
      )
      .join('');

    const portraitMap: Record<string, string> = {
      cole: './art/portrait_cole.jpg',
      elena: './art/portrait_elena.jpg',
      dale: './art/portrait_vance.jpg',
      mara: './art/portrait_kess.jpg',
      shopkeeper: './art/portrait_shopkeeper.jpg',
    };
    const brollMap: Record<string, string> = {
      evac_gate: './art/broll_evac_gate.jpg',
      valley_outpost: './art/broll_valley_outpost.jpg',
      horde_rising: './art/broll_horde_rising.jpg',
    };
    const portraitSrc = portraitMap[beat.portrait];
    const brollSrc = beat.broll ? brollMap[beat.broll] : undefined;
    const portraitHtml = portraitSrc
      ? `<img src="${portraitSrc}" alt="${esc(beat.speaker)}" class="az-story-portrait-img" />`
      : portraitSvg(beat.portrait === 'shopkeeper' ? 'radio' : beat.portrait);

    this.root.innerHTML = `
      ${
        brollSrc
          ? `<div class="az-story-broll" style="background-image:url('${brollSrc}')"></div>`
          : ''
      }
      <div class="az-story-top">
        <div class="az-story-dots" aria-hidden="true">${dots}</div>
        <button type="button" class="az-btn az-btn-sm az-btn-ghost" data-action="skip">
          SKIP
        </button>
      </div>

      <div class="az-story-box az-p-${beat.portrait}">
        <div class="az-story-portrait">
          ${portraitHtml}
        </div>
        <div class="az-story-copy">
          <div>
            <div class="az-story-hdr">
              <span class="az-story-speaker">${esc(beat.speaker)}</span>
              <span class="az-story-role">${esc(beat.roleTag)}</span>
            </div>
            <p class="az-story-text">${esc(beat.text)}</p>
          </div>
          <div class="az-story-next">
            <span>${isLast ? 'BEGIN' : 'NEXT'}</span>
            ${iconSvg('play', 12)}
          </div>
        </div>
      </div>
    `;
  }
}
