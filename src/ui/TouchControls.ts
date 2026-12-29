import type { InputState } from '../types';
import { iconSvg } from './icons';

export interface BlueprintPointerCallbacks {
  onTap?: (clientX: number, clientY: number, ndcX: number, ndcY: number) => void;
  onDrag?: (deltaX: number, deltaY: number) => void;
  onZoom?: (deltaScale: number) => void;
}

const JOYSTICK_MAX_RADIUS = 58;
const JOYSTICK_DEADZONE = 0.08;
const JOYSTICK_SPRINT_MAG = 0.88;
const JOYSTICK_SPRINT_FWD = 0.45;
const JOYSTICK_SPRINT_HOLD_MS = 200;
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
    <span style="color:var(--az-lamp);display:flex;">${iconSvg('rotatePhone', 18)}</span>
    <span class="az-portrait-banner__text">Rotate to landscape</span>
    <button type="button" class="az-portrait-banner__dismiss">OK</button>
  `;

  const dismissBtn = banner.querySelector<HTMLButtonElement>('.az-portrait-banner__dismiss');
  dismissBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    banner.classList.add('az-dismissed');
  });

  root.appendChild(banner);
}

/**
 * Two-thumb mobile touch controller + full desktop FPS pointer-lock/drag parity.
 * Left thumb strictly controls analog movement (sustained full-forward hold auto-uncrouches & sprints).
 * Crouch is toggled via the Crouch/Dive button, C, or Left Ctrl.
 */
export class InputController {
  private readonly container: HTMLElement;
  private readonly overlay: HTMLDivElement;
  private readonly stickIdle: HTMLDivElement;
  private readonly joyBase: HTMLDivElement;
  private readonly joyKnob: HTMLDivElement;
  private readonly joyTag: HTMLDivElement;

  private active = false;
  private blueprintMode = false;
  private invertCameraX = false;
  private touchMode =
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(pointer: coarse)')?.matches);

  // Touch tracking (normal mode)
  private joyTouchId: number | null = null;
  private joyOriginX = 0;
  private joyOriginY = 0;
  private joyMoveX = 0;
  private joyMoveY = 0;
  private joyRawMag = 0;
  private joySprintHoldStart: number | null = null;
  private joyStickSprint = false;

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

  // Mouse tracking (desktop pointer-lock + drag fallback + blueprint pan/tap)
  private mouseDown = false;
  private mouseStartX = 0;
  private mouseStartY = 0;
  private mouseLastX = 0;
  private mouseLastY = 0;
  private mouseDragged = false;

  // Explicit stance & action toggles
  private readonly keysDown = new Set<string>();
  private crouchToggled = false;
  private proneToggled = false;
  private sprintToggled = false;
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

    this.stickIdle = document.createElement('div');
    this.stickIdle.className = 'az-stick-idle';
    this.stickIdle.innerHTML = `<div class="az-stick-idle-nub"></div><span class="az-stick-idle-lbl">MOVE</span>`;
    this.overlay.appendChild(this.stickIdle);

    this.joyBase = document.createElement('div');
    this.joyBase.className = 'az-joystick-base';

    this.joyKnob = document.createElement('div');
    this.joyKnob.className = 'az-joystick-knob';
    this.joyBase.appendChild(this.joyKnob);

    this.joyTag = document.createElement('div');
    this.joyTag.className = 'az-joystick-mode-tag';
    this.joyTag.textContent = '';
    this.joyBase.appendChild(this.joyTag);

    this.overlay.appendChild(this.joyBase);
    this.container.appendChild(this.overlay);

    this.refreshIdleRing();
    this.bindEvents();
  }

  public setActive(active: boolean): void {
    this.active = active;
    this.overlay.classList.toggle('az-inactive', !active);
    if (!active) {
      this.exitPointerLock();
      this.resetPointersAndKeys();
    }
    this.refreshIdleRing();
  }

  public setBlueprintMode(isBlueprint: boolean): void {
    if (this.blueprintMode === isBlueprint) {
      return;
    }
    this.blueprintMode = isBlueprint;
    if (isBlueprint) {
      this.exitPointerLock();
    }
    this.resetTouches();
    this.mouseDown = false;
    this.mouseDragged = false;
    this.refreshIdleRing();
  }

  public exitPointerLock(): void {
    if (typeof document === 'undefined') return;
    try {
      if (document.pointerLockElement) {
        document.exitPointerLock?.();
      }
    } catch {
      // Ignore pointer lock exit errors in sandboxed/headless environments
    }
  }

  public feedExternalLookDelta(dx: number, dy: number, isTouch = true): void {
    if (!this.active || this.blueprintMode) return;
    if (isTouch) {
      this.touchMode = true;
      this.refreshIdleRing();
    }
    this.cameraDeltaX += dx;
    this.cameraDeltaY += dy;
  }

  public setBlueprintCallbacks(callbacks: BlueprintPointerCallbacks): void {
    this.blueprintCallbacks = callbacks;
  }

  public setInvertCameraX(invert: boolean): void {
    this.invertCameraX = invert;
  }

  public setCrouchToggle(crouching: boolean): void {
    this.crouchToggled = crouching;
    if (crouching) {
      this.proneToggled = false;
    }
    this.refreshStickVisual();
  }

  public setProneToggle(prone: boolean): void {
    this.proneToggled = prone;
    if (prone) {
      this.crouchToggled = false;
      this.sprintToggled = false;
    }
    this.refreshStickVisual();
  }

  public setSprintToggle(sprinting: boolean): void {
    this.sprintToggled = sprinting;
    this.refreshStickVisual();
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
        sprintHeld: false,
        crouchHeld: false,
        proneHeld: false,
        scanHeld: false,
        cameraDeltaX: 0,
        cameraDeltaY: 0,
      };
    }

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

    const keyRotSpeed = 3.2;
    let keyCamX = 0;
    if (this.keysDown.has('ArrowLeft') || this.keysDown.has('BracketLeft')) keyCamX -= keyRotSpeed;
    if (this.keysDown.has('ArrowRight') || this.keysDown.has('BracketRight')) keyCamX += keyRotSpeed;

    // Floating stick: push far to run (or crouch-run when crouched — crouch NEVER ends by itself!)
    const useStick = this.joyTouchId !== null;
    if (useStick && this.joyRawMag >= JOYSTICK_SPRINT_MAG) {
      const now = performance.now();
      if (this.joySprintHoldStart === null) {
        this.joySprintHoldStart = now;
      } else if (!this.joyStickSprint && now - this.joySprintHoldStart >= JOYSTICK_SPRINT_HOLD_MS) {
        this.joyStickSprint = true;
        this.refreshStickVisual();
      }
    } else if (useStick) {
      this.joySprintHoldStart = null;
      if (this.joyStickSprint) {
        this.joyStickSprint = false;
        this.refreshStickVisual();
      }
    }

    const moveX = this.blueprintMode ? kbX : useStick ? this.joyMoveX : kbX;
    const moveY = this.blueprintMode ? kbY : useStick ? this.joyMoveY : kbY;
    const isMoving = Math.hypot(moveX, moveY) > 0.05;

    const shiftHeld = this.keysDown.has('ShiftLeft') || this.keysDown.has('ShiftRight');
    const crouchHeld = this.crouchToggled;
    const proneHeld = this.proneToggled;
    const sprintHeld =
      !proneHeld &&
      isMoving &&
      (shiftHeld || this.sprintToggled || (useStick && this.joyStickSprint));

    const sign = this.invertCameraX ? -1 : 1;
    const outCamX = (this.cameraDeltaX + keyCamX) * sign;
    const outCamY = this.cameraDeltaY;

    this.cameraDeltaX = 0;
    this.cameraDeltaY = 0;

    return {
      moveX,
      moveY,
      sprintHeld,
      crouchHeld,
      proneHeld,
      scanHeld: this.scanKeyHeld || this.scanButtonHeld,
      cameraDeltaX: outCamX,
      cameraDeltaY: outCamY,
      touchMode: this.touchMode,
    };
  }

  public dispose(): void {
    this.exitPointerLock();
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

  private refreshIdleRing(): void {
    const show = this.active && !this.blueprintMode && this.touchMode && this.joyTouchId === null;
    this.stickIdle.classList.toggle('az-visible', show);
  }

  private refreshStickVisual(): void {
    this.refreshIdleRing();
    if (this.joyTouchId === null) return;
    const isSprinting = !this.crouchToggled && (this.joyStickSprint || this.sprintToggled);
    this.joyBase.classList.toggle('az-sneak', this.crouchToggled);
    this.joyBase.classList.toggle('az-sprint', isSprinting);
    this.joyBase.classList.remove('az-jog');
    this.joyTag.textContent = this.crouchToggled ? 'CROUCH' : isSprinting ? 'SPRINT' : '';
  }

  private resetTouches(): void {
    this.joyTouchId = null;
    this.joyMoveX = 0;
    this.joyMoveY = 0;
    this.joyRawMag = 0;
    this.joySprintHoldStart = null;
    this.joyStickSprint = false;
    this.camTouchId = null;
    this.bpTouchId = null;
    this.bpDragged = false;
    this.bpPinchDist = null;
    this.joyBase.classList.remove('az-visible', 'az-jog', 'az-sneak', 'az-sprint');
    this.joyKnob.style.transform = 'translate3d(0, 0, 0)';
    this.joyTag.textContent = '';
    this.refreshIdleRing();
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
    if (this.active) e.preventDefault();
  };

  private handleWindowBlur = (): void => {
    this.resetPointersAndKeys();
  };

  private handleTouchStart = (e: TouchEvent): void => {
    if (!this.active) return;
    e.preventDefault();
    if (!this.touchMode) {
      this.touchMode = true;
      this.refreshIdleRing();
    }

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
      const targetEl = t.target as HTMLElement | null;
      if (targetEl && targetEl.closest('button, .az-pad, .az-btn')) continue;
      if (t.clientX < halfWidth && this.joyTouchId === null) {
        this.joyTouchId = t.identifier;
        const pad = JOYSTICK_MAX_RADIUS + 12;
        this.joyOriginX = Math.max(pad, Math.min(halfWidth - 20, t.clientX));
        this.joyOriginY = Math.max(pad, Math.min(window.innerHeight - pad, t.clientY));
        this.joyBase.style.left = `${this.joyOriginX}px`;
        this.joyBase.style.top = `${this.joyOriginY}px`;
        this.joyBase.classList.add('az-visible');
        this.refreshIdleRing();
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
        this.joyRawMag = 0;
        this.joySprintHoldStart = null;
        this.joyStickSprint = false;
        this.joyBase.classList.remove('az-visible', 'az-jog', 'az-sneak', 'az-sprint');
        this.joyKnob.style.transform = 'translate3d(0, 0, 0)';
        this.joyTag.textContent = '';
        this.refreshIdleRing();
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
    this.joyRawMag = normMag;
    if (normMag < JOYSTICK_DEADZONE) {
      this.joyMoveX = 0;
      this.joyMoveY = 0;
      this.joySprintHoldStart = null;
      this.joyStickSprint = false;
      this.refreshStickVisual();
      return;
    }

    const scaled = (normMag - JOYSTICK_DEADZONE) / (1 - JOYSTICK_DEADZONE);
    this.joyMoveX = Math.cos(angle) * scaled;
    this.joyMoveY = -Math.sin(angle) * scaled;
    if (normMag >= JOYSTICK_SPRINT_MAG && this.joyMoveY >= JOYSTICK_SPRINT_FWD) {
      const now = performance.now();
      if (this.joySprintHoldStart === null) {
        this.joySprintHoldStart = now;
      } else if (!this.joyStickSprint && now - this.joySprintHoldStart >= JOYSTICK_SPRINT_HOLD_MS) {
        this.joyStickSprint = true;
        if (this.crouchToggled) {
          this.crouchToggled = false;
        }
      }
    } else {
      this.joySprintHoldStart = null;
      this.joyStickSprint = false;
    }
    this.refreshStickVisual();
  }

  private handleMouseDown = (e: MouseEvent): void => {
    if (!this.active) return;
    if (e.button !== 0 && e.button !== 2) return;

    if (!this.blueprintMode) {
      if (e.button === 2) {
        this.emitKeyAction('aim_toggle');
        return;
      }
      if (document.pointerLockElement === this.overlay) {
        this.emitKeyAction('primary_attack');
        return;
      }
      this.mouseDown = true;
      this.mouseStartX = e.clientX;
      this.mouseStartY = e.clientY;
      this.mouseLastX = e.clientX;
      this.mouseLastY = e.clientY;
      this.mouseDragged = false;
      try {
        const res = this.overlay.requestPointerLock?.() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        // Drag fallback stays active if pointer lock is denied/unsupported
      }
      return;
    }

    this.mouseDown = true;
    this.mouseStartX = e.clientX;
    this.mouseStartY = e.clientY;
    this.mouseLastX = e.clientX;
    this.mouseLastY = e.clientY;
    this.mouseDragged = false;
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (!this.active) return;
    if (!this.blueprintMode && document.pointerLockElement === this.overlay) {
      const mx = Math.max(-120, Math.min(120, e.movementX || 0));
      const my = Math.max(-120, Math.min(120, e.movementY || 0));
      this.cameraDeltaX += mx;
      this.cameraDeltaY += my;
      return;
    }
    if (!this.mouseDown) return;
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
    const wasFpClick =
      !this.blueprintMode &&
      !this.mouseDragged &&
      e.button === 0 &&
      document.pointerLockElement !== this.overlay;
    this.mouseDown = false;
    this.mouseDragged = false;
    if (wasBlueprintTap) {
      this.emitBlueprintTap(e.clientX, e.clientY);
    } else if (wasFpClick) {
      this.emitKeyAction('primary_attack');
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
      if (!isRepeat) this.emitKeyAction('jump');
      return;
    }

    if (isRepeat) return;

    switch (code) {
      case 'KeyC':
      case 'ControlLeft':
        // Let the engine decide crouch vs MGSV crouch-dive if sprinting;
        // toggle local crouch cleanly so crouch never gets stuck.
        this.crouchToggled = !this.crouchToggled;
        if (this.crouchToggled) this.sprintToggled = false;
        this.emitKeyAction('crouch_toggle');
        break;
      case 'Digit1':
        this.emitKeyAction('go_a');
        break;
      case 'Digit2':
        this.emitKeyAction('go_b');
        break;
      case 'KeyE':
        this.emitKeyAction('interact');
        break;
      case 'KeyF':
        this.emitKeyAction('bite');
        break;
      case 'KeyG':
        this.emitKeyAction('detonate_c4');
        break;
      case 'KeyV':
        this.emitKeyAction('aim_toggle');
        break;
      case 'KeyB':
        this.emitKeyAction('binoculars_toggle');
        break;
      case 'KeyP':
        this.emitKeyAction('pause');
        break;
      case 'KeyM':
        this.emitKeyAction('map');
        break;
      case 'KeyQ':
        this.emitKeyAction('lure');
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
    } else if (code === 'Digit1') {
      this.emitKeyAction('go_a_up');
    } else if (code === 'Digit2') {
      this.emitKeyAction('go_b_up');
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
