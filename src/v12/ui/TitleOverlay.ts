export interface TitleOverlayCallbacks {
  onPlay: () => void;
  onCampaign?: () => void;
  onCoop: () => void;
  onOptions: () => void;
}

export class TitleOverlay {
  private readonly loadEl: HTMLDivElement;
  private readonly loadFill: HTMLDivElement;
  private readonly loadSub: HTMLDivElement;
  private readonly titleEl: HTMLDivElement;
  private readonly playBtn: HTMLButtonElement;

  constructor(container: HTMLElement, callbacks: TitleOverlayCallbacks) {
    this.loadEl = document.createElement('div');
    this.loadEl.className = 'v12-load';
    this.loadEl.innerHTML = `
      <div class="v12-load-box">
        <h1>ALPHA Z</h1>
        <div class="v12-load-track"><div class="v12-load-fill"></div></div>
        <div class="v12-load-sub">Inking Haven Valley</div>
      </div>
    `;
    this.loadFill = this.loadEl.querySelector('.v12-load-fill')!;
    this.loadSub = this.loadEl.querySelector('.v12-load-sub')!;
    container.appendChild(this.loadEl);

    this.titleEl = document.createElement('div');
    this.titleEl.className = 'v12-title v12-hidden';
    this.titleEl.innerHTML = `
      <div class="v12-title-kicker">GRAPHIC NOIR TACTICS · 6-ZONE CAMPAIGN</div>
      <h1>ALPHA Z</h1>
      <p>Break out unarmed. Climb windows, rescue your pack, unlock Instinct, and take back Haven Valley.</p>
      <div class="v12-title-row">
        <button type="button" class="v12-btn-primary" data-action="play">PLAY</button>
        <button type="button" class="v12-btn-ghost" data-action="campaign">ZONES</button>
        <button type="button" class="v12-btn-ghost" data-action="coop">CO-OP</button>
        <button type="button" class="v12-btn-ghost" data-action="options">CONTROLS</button>
      </div>
      <div class="v12-title-credit">ALPHA Z · GRAPHIC NOIR EDITION · MIT / CC0 ASSETS</div>
    `;
    this.playBtn = this.titleEl.querySelector('[data-action="play"]')!;
    this.playBtn.addEventListener('click', callbacks.onPlay);
    this.titleEl.querySelector('[data-action="campaign"]')!.addEventListener('click', () => {
      if (callbacks.onCampaign) callbacks.onCampaign();
      else callbacks.onPlay();
    });
    this.titleEl.querySelector('[data-action="coop"]')!.addEventListener('click', callbacks.onCoop);
    this.titleEl.querySelector('[data-action="options"]')!.addEventListener('click', callbacks.onOptions);
    container.appendChild(this.titleEl);
  }

  public setZoneLabel(label: string): void {
    this.playBtn.textContent = `PLAY · ${label}`;
  }

  public setProgress(pct: number, label: string): void {
    const clamped = Math.max(0, Math.min(100, Math.round(pct * 100)));
    this.loadFill.style.width = `${clamped}%`;
    this.loadSub.textContent = `${label} · ${clamped}%`;
  }

  public showTitle(): void {
    this.loadEl.classList.add('off');
    this.titleEl.classList.remove('v12-hidden');
  }

  public hideAll(): void {
    this.loadEl.classList.add('off');
    this.titleEl.classList.add('v12-hidden');
  }
}
