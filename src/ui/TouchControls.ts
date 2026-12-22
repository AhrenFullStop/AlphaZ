import type { InputState } from '../types';

export interface BlueprintPointerCallbacks {
  onTap?: (clientX: number, clientY: number, ndcX: number, ndcY: number) => void;
  onDrag?: (deltaX: number, deltaY: number) => void;
  onZoom?: (deltaScale: number) => void;
}

const JOYSTICK_MAX_RADIUS = 58;
const JOYSTICK_DEADZONE = 0.1;
const JOYSTICK_CROUCH_THRESHOLD = 0.55;
const TAP_DRIFT_PX = 10;

/**
 * Mounts a sleek, non-blocking Portrait orientation banner once into the document.
 * Users on portrait phones can dismiss it immediately and are never trapped.
 */
export function ensureOrientationBanner(root: HTMLElement = document.body): void {
  if (document.getElementById('az-portrait-banner')) {
    return;
  }

  const banner = document.createElement('div');
  banner.id = 'az-portrait-banner';
  banner.className = 'az-portrait-banner';
  banner.setAttribute('role', 'status');
  banner.innerHTML = `
    <svg class="az-portrait-banner__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="7" y="2" width="10" height="20" rx="2"></rect>
      <path d="M12 18h.01"></path>
      <path d="M21 12a9 9 0 0 0-3-6.7"></path>
      <polyline points="21 7 21 12 16 12"></polyline>
    </svg>
    <span class="az-portrait-banner__text">Rotate phone to landscape for best play</span>
    <button type="button" class="az-portrait-banner__dismiss">Dismiss</button>
  `;

  const dismissBtn = banner.querySelector<HTMLButtonElement>('.az-portrait-banner__dismiss');
  dismissBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    banner.classList.add('az-dismissed');
  });

  root.appendChild(banner);
}

/**
 * Two-thumb mobile touch controller + full desktop keyboard/mouse parity.
 * Owns a transparent input overlay layer sitting beneath HUD buttons so
 * touches on buttons never conflict with movement or camera drag.
 */
export class InputController {
  private readonly container: HTMLElement;
  private readonly overlay: HTMLDivElement;
  private readonly joyBase: HTMLDivElement;
  private readonly joyKnob: HTMLDivElement;
  private readonly joyTag: HTMLDivElement;

  private active = false;
  private blueprintMode = false;
  private invertCameraX = false;

  // Touch tracking (normal mode)
  private joyTouchId: number | null = null;
  private joyOriginX = 0;
  private joyOriginY = 0;
  private joyMoveX = 0;
  private joyMoveY = 0;
  private joyAutoCrouch = false;

  private camTouchId: number | null = null;
  private camLastX = 0;
  private camLastY = 0;

  // Touch tracking (blueprint mode)
  private bpTouchId: number | null = null;
  private bpStartX = 0;
  private bpStartY = 0;
  private bpLastX = 0;
  private bpLastY = 0;
  private bpDragged = false;
  private bpPinchDist: number | null = null;

  // Mouse tracking (desktop orbit + blueprint pan/tap)
  private mouseDown = false;
  private mouseStartX = 0;
  private mouseStartY = 0;
  private mouseLastX = 0;
  private mouseLastY = 0;
  private mouseDragged = false;

  // Keyboard state
  private readonly keysDown = new Set<string>();
  private crouchToggled = false;
  private scanKeyHeld = false;
  private scanButtonHeld = false;

  // Per-frame camera deltas (reset on getInputState)
  private cameraDeltaX = 0;
  private cameraDeltaY = 0;

  private blueprintCallbacks: BlueprintPointerCallbacks;
  private readonly keyListeners = new Set<(action: string) => void>();

  constructor(container: HTMLElement, blueprintCallbacks: BlueprintPointerCallbacks = {}) {
    this.container = container;
    this.blueprintCallbacks = blueprintCallbacks;

    ensureOrientationBanner(container.parentElement ?? document.body);

    this.overlay = document.createElement('div');
    this.overlay.className = 'az-touch-overlay az-inactive';

    this.joyBase = document.createElement('div');
    this.joyBase.className = 'az-joystick-base';

    const crouchRing = document.createElement('div');
    crouchRing.className = 'az-joystick-crouch-ring';
    this.joyBase.appendChild(crouchRing);

    this.joyKnob = document.createElement('div');
    this.joyKnob.className = 'az-joystick-knob';
    this.joyBase.appendChild(this.joyKnob);

    this.joyTag = document.createElement('div');
    this.joyTag.className = 'az-joystick-mode-tag';
    this.joyTag.textContent = 'SNEAK';
    this.joyBase.appendChild(this.joyTag);

    this.overlay.appendChild(this.joyBase);
    this.container.appendChild(this.overlay);

    this.bindEvents();
  }

  public setActive(active: boolean): void {
    this.active = active;
    this.overlay.classList.toggle('az-inactive', !active);
    if (!active) {
      this.resetPointersAndKeys();
    }
  }

  public setBlueprintMode(isBlueprint: boolean): void {
    if (this.blueprintMode === isBlueprint) {
      return;
    }
    this.blueprintMode = isBlueprint;
    this.resetTouches();
    this.mouseDown = false;
    this.mouseDragged = false;
  }

  public setBlueprintCallbacks(callbacks: BlueprintPointerCallbacks): void {
    this.blueprintCallbacks = callbacks;
  }

  public setInvertCameraX(invert: boolean): void {
    this.invertCameraX = invert;
  }

  public setCrouchToggle(crouching: boolean): void {
    this.crouchToggled = crouching;
  }

  public setScanHeld(held: boolean): void {
    this.scanButtonHeld = held;
  }

  public onKeyAction(cb: (action: string) => void): () => void {
    this.keyListeners.add(cb);
    return () => {
      this.keyListeners.delete(cb);
    };
  }

  public getInputState(): InputState {
    if (!this.active) {
      this.cameraDeltaX = 0;
      this.cameraDeltaY = 0;
      return {
        moveX: 0,
        moveY: 0,
        crouchHeld: false,
        scanHeld: false,
        cameraDeltaX: 0,
        cameraDeltaY: 0,
      };
    }

    // Keyboard directional vector (forward = +1)
    let kbX = 0;
    let kbY = 0;
    if (this.keysDown.has('KeyA')) kbX -= 1;
    if (this.keysDown.has('KeyD')) kbX += 1;
    if (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp')) kbY += 1;
    if (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown')) kbY -= 1;

    if (kbX !== 0 && kbY !== 0) {
      const inv = 1 / Math.SQRT2;
      kbX *= inv;
      kbY *= inv;
    }

    // Desktop keyboard camera rotation (ArrowLeft / ArrowRight / [ / ])
    const keyRotSpeed = 3.2;
    let keyCamX = 0;
    if (this.keysDown.has('ArrowLeft') || this.keysDown.has('BracketLeft')) keyCamX -= keyRotSpeed;
    if (this.keysDown.has('ArrowRight') || this.keysDown.has('BracketRight')) keyCamX += keyRotSpeed;

    const useStick = this.joyTouchId !== null;
    const moveX = this.blueprintMode ? kbX : useStick ? this.joyMoveX : kbX;
    const moveY = this.blueprintMode ? kbY : useStick ? this.joyMoveY : kbY;

    const shiftHeld = this.keysDown.has('ShiftLeft') || this.keysDown.has('ShiftRight');
    const crouchHeld = shiftHeld ? false : this.crouchToggled || (useStick && this.joyAutoCrouch);

    const sign = this.invertCameraX ? -1 : 1;
    const outCamX = (this.cameraDeltaX + keyCamX) * sign;
    const outCamY = this.cameraDeltaY;

    // Reset per-frame deltas cleanly
    this.cameraDeltaX = 0;
    this.cameraDeltaY = 0;

    return {
      moveX,
      moveY,
      crouchHeld,
      scanHeld: this.scanKeyHeld || this.scanButtonHeld,
      cameraDeltaX: outCamX,
      cameraDeltaY: outCamY,
    };
  }

  public dispose(): void {
    this.overlay.removeEventListener('touchstart', this.handleTouchStart);
    this.overlay.removeEventListener('touchmove', this.handleTouchMove);
    this.overlay.removeEventListener('touchend', this.handleTouchEnd);
    this.overlay.removeEventListener('touchcancel', this.handleTouchEnd);
    this.overlay.removeEventListener('mousedown', this.handleMouseDown);
    this.overlay.removeEventListener('wheel', this.handleWheel);
    this.overlay.removeEventListener('contextmenu', this.handleContextMenu);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    this.keyListeners.clear();
    this.overlay.remove();
  }

  private bindEvents(): void {
    this.overlay.addEventListener('touchstart', this.handleTouchStart, { passive: false });
    this.overlay.addEventListener('touchmove', this.handleTouchMove, { passive: false });
    this.overlay.addEventListener('touchend', this.handleTouchEnd, { passive: false });
    this.overlay.addEventListener('touchcancel', this.handleTouchEnd, { passive: false });
    this.overlay.addEventListener('mousedown', this.handleMouseDown);
    this.overlay.addEventListener('wheel', this.handleWheel, { passive: false });
    this.overlay.addEventListener('contextmenu', this.handleContextMenu);

    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
  }

  private emitKeyAction(action: string): void {
    for (const cb of this.keyListeners) {
      cb(action);
    }
  }

  private resetTouches(): void {
    this.joyTouchId = null;
    this.joyMoveX = 0;
    this.joyMoveY = 0;
    this.joyAutoCrouch = false;
    this.camTouchId = null;
    this.bpTouchId = null;
    this.bpDragged = false;
    this.bpPinchDist = null;
    this.joyBase.classList.remove('az-visible', 'az-jog');
    this.joyKnob.style.transform = 'translate3d(0, 0, 0)';
  }

  private resetPointersAndKeys(): void {
    this.resetTouches();
    this.mouseDown = false;
    this.mouseDragged = false;
    this.keysDown.clear();
    this.scanKeyHeld = false;
    this.scanButtonHeld = false;
    this.cameraDeltaX = 0;
    this.cameraDeltaY = 0;
  }

  private handleContextMenu = (e: MouseEvent): void => {
    if (this.active) {
      e.preventDefault();
    }
  };

  private handleWindowBlur = (): void => {
    this.resetPointersAndKeys();
  };

  // =========================================================================
  // Multi-Touch Handlers
  // =========================================================================

  private handleTouchStart = (e: TouchEvent): void => {
    if (!this.active) return;
    e.preventDefault();

    if (this.blueprintMode) {
      if (e.touches.length === 2) {
        this.bpPinchDist = this.touchDistance(e.touches[0], e.touches[1]);
        this.bpDragged = true;
        return;
      }
      if (this.bpTouchId === null && e.changedTouches.length > 0) {
        const t = e.changedTouches[0];
        this.bpTouchId = t.identifier;
        this.bpStartX = t.clientX;
        this.bpStartY = t.clientY;
        this.bpLastX = t.clientX;
        this.bpLastY = t.clientY;
        this.bpDragged = false;
      }
      return;
    }

    const halfWidth = window.innerWidth * 0.5;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.clientX < halfWidth && this.joyTouchId === null) {
        this.joyTouchId = t.identifier;
        const pad = JOYSTICK_MAX_RADIUS + 12;
        this.joyOriginX = Math.max(pad, Math.min(halfWidth - 20, t.clientX));
        this.joyOriginY = Math.max(pad, Math.min(window.innerHeight - pad, t.clientY));
        this.joyBase.style.left = `${this.joyOriginX}px`;
        this.joyBase.style.top = `${this.joyOriginY}px`;
        this.joyBase.classList.add('az-visible');
        this.updateJoystickFromPoint(t.clientX, t.clientY);
      } else if (t.clientX >= halfWidth && this.camTouchId === null) {
        this.camTouchId = t.identifier;
        this.camLastX = t.clientX;
        this.camLastY = t.clientY;
      }
    }
  };

  private handleTouchMove = (e: TouchEvent): void => {
    if (!this.active) return;
    e.preventDefault();

    if (this.blueprintMode) {
      if (e.touches.length === 2 && this.bpPinchDist !== null) {
        const dist = this.touchDistance(e.touches[0], e.touches[1]);
        const delta = (dist - this.bpPinchDist) * 0.005;
        this.bpPinchDist = dist;
        this.blueprintCallbacks.onZoom?.(delta);
        return;
      }
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === this.bpTouchId) {
          const dx = t.clientX - this.bpLastX;
          const dy = t.clientY - this.bpLastY;
          this.bpLastX = t.clientX;
          this.bpLastY = t.clientY;
          if (Math.hypot(t.clientX - this.bpStartX, t.clientY - this.bpStartY) > TAP_DRIFT_PX) {
            this.bpDragged = true;
          }
          if (this.bpDragged) {
            this.blueprintCallbacks.onDrag?.(dx, dy);
          }
        }
      }
      return;
    }

    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === this.joyTouchId) {
        this.updateJoystickFromPoint(t.clientX, t.clientY);
      } else if (t.identifier === this.camTouchId) {
        const dx = t.clientX - this.camLastX;
        const dy = t.clientY - this.camLastY;
        this.camLastX = t.clientX;
        this.camLastY = t.clientY;
        this.cameraDeltaX += dx;
        this.cameraDeltaY += dy;
      }
    }
  };

  private handleTouchEnd = (e: TouchEvent): void => {
    if (!this.active) return;
    e.preventDefault();

    if (this.blueprintMode) {
      if (e.touches.length < 2) {
        this.bpPinchDist = null;
      }
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === this.bpTouchId) {
          if (!this.bpDragged) {
            this.emitBlueprintTap(t.clientX, t.clientY);
          }
          this.bpTouchId = null;
          this.bpDragged = false;
        }
      }
      return;
    }

    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === this.joyTouchId) {
        this.joyTouchId = null;
        this.joyMoveX = 0;
        this.joyMoveY = 0;
        this.joyAutoCrouch = false;
        this.joyBase.classList.remove('az-visible', 'az-jog');
        this.joyKnob.style.transform = 'translate3d(0, 0, 0)';
      } else if (t.identifier === this.camTouchId) {
        this.camTouchId = null;
      }
    }
  };

  private updateJoystickFromPoint(clientX: number, clientY: number): void {
    const rawDx = clientX - this.joyOriginX;
    const rawDy = clientY - this.joyOriginY;
    const dist = Math.hypot(rawDx, rawDy);
    const clampedDist = Math.min(dist, JOYSTICK_MAX_RADIUS);
    const angle = Math.atan2(rawDy, rawDx);

    const knobX = Math.cos(angle) * clampedDist;
    const knobY = Math.sin(angle) * clampedDist;
    this.joyKnob.style.transform = `translate3d(${knobX.toFixed(1)}px, ${knobY.toFixed(1)}px, 0)`;

    const normMag = clampedDist / JOYSTICK_MAX_RADIUS;
    if (normMag < JOYSTICK_DEADZONE) {
      this.joyMoveX = 0;
      this.joyMoveY = 0;
      this.joyAutoCrouch = false;
      this.joyBase.classList.remove('az-jog');
      this.joyTag.textContent = 'SNEAK';
      return;
    }

    const scaled = (normMag - JOYSTICK_DEADZONE) / (1 - JOYSTICK_DEADZONE);
    this.joyMoveX = Math.cos(angle) * scaled;
    // Screen -Y is forward (+1 in InputState.moveY)
    this.joyMoveY = -Math.sin(angle) * scaled;

    const isSneakZone = normMag < JOYSTICK_CROUCH_THRESHOLD;
    this.joyAutoCrouch = isSneakZone;
    this.joyBase.classList.toggle('az-jog', !isSneakZone && !this.crouchToggled);
    this.joyTag.textContent = isSneakZone || this.crouchToggled ? 'SNEAK' : 'JOG';
  }

  // =========================================================================
  // Desktop Mouse & Keyboard Handlers
  // =========================================================================

  private handleMouseDown = (e: MouseEvent): void => {
    if (!this.active) return;
    if (e.button !== 0 && e.button !== 2) return;
    this.mouseDown = true;
    this.mouseStartX = e.clientX;
    this.mouseStartY = e.clientY;
    this.mouseLastX = e.clientX;
    this.mouseLastY = e.clientY;
    this.mouseDragged = false;
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (!this.active || !this.mouseDown) return;
    const dx = e.clientX - this.mouseLastX;
    const dy = e.clientY - this.mouseLastY;
    this.mouseLastX = e.clientX;
    this.mouseLastY = e.clientY;

    if (Math.hypot(e.clientX - this.mouseStartX, e.clientY - this.mouseStartY) > TAP_DRIFT_PX) {
      this.mouseDragged = true;
    }

    if (this.blueprintMode) {
      if (this.mouseDragged) {
        this.blueprintCallbacks.onDrag?.(dx, dy);
      }
    } else {
      this.cameraDeltaX += dx;
      this.cameraDeltaY += dy;
    }
  };

  private handleMouseUp = (e: MouseEvent): void => {
    if (!this.active || !this.mouseDown) return;
    const wasBlueprintTap = this.blueprintMode && !this.mouseDragged && e.button === 0;
    this.mouseDown = false;
    this.mouseDragged = false;
    if (wasBlueprintTap) {
      this.emitBlueprintTap(e.clientX, e.clientY);
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    if (!this.active || !this.blueprintMode) return;
    e.preventDefault();
    const delta = -Math.sign(e.deltaY) * 0.12;
    this.blueprintCallbacks.onZoom?.(delta);
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (!this.active) return;
    // Ignore typing if an input element ever has focus
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    const code = e.code;
    const isRepeat = this.keysDown.has(code);
    this.keysDown.add(code);

    if (code === 'Tab') {
      e.preventDefault();
      if (!isRepeat) this.emitKeyAction('blueprint');
      return;
    }

    if (code === 'Space') {
      e.preventDefault();
      if (!isRepeat) this.emitKeyAction('pause');
      return;
    }

    if (isRepeat) return;

    switch (code) {
      case 'KeyC':
        this.crouchToggled = !this.crouchToggled;
        this.emitKeyAction('crouch_toggle');
        break;
      case 'Digit1':
        this.emitKeyAction('go_a');
        break;
      case 'Digit2':
        this.emitKeyAction('go_b');
        break;
      case 'KeyE':
        this.emitKeyAction('bite');
        break;
      case 'KeyQ':
        this.emitKeyAction('lure');
        break;
      case 'KeyF':
        this.emitKeyAction('shoot');
        break;
      case 'KeyR':
        this.scanKeyHeld = true;
        this.emitKeyAction('scan_down');
        break;
      case 'KeyX':
      case 'Digit3':
        this.emitKeyAction('weapon_swap');
        break;
      case 'Escape':
        this.emitKeyAction('menu');
        break;
      default:
        break;
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    const code = e.code;
    this.keysDown.delete(code);
    if (code === 'KeyR' && this.scanKeyHeld) {
      this.scanKeyHeld = false;
      this.emitKeyAction('scan_up');
    }
  };

  private emitBlueprintTap(clientX: number, clientY: number): void {
    const rect = this.overlay.getBoundingClientRect();
    const ndcX = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ndcY = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    this.blueprintCallbacks.onTap?.(clientX, clientY, ndcX, ndcY);
  }

  private touchDistance(a: Touch, b: Touch): number {
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  }
}
