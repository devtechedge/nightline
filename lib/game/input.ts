import { GameSettings, InputState } from '@/lib/game/types';

export interface VirtualTouchInput {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: boolean;
  nitrous: boolean;
}

export class InputManager {
  private held = new Set<string>();
  private justPressed = new Set<string>();
  private touch: VirtualTouchInput = {
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: false,
    nitrous: false,
  };
  private bindings: GameSettings['keyBindings'];
  private bound = false;

  constructor(bindings: GameSettings['keyBindings']) {
    this.bindings = { ...bindings };
  }

  public setBindings(bindings: GameSettings['keyBindings']): void {
    this.bindings = { ...bindings };
  }

  public setTouchInput(partial: Partial<VirtualTouchInput>): void {
    this.touch = { ...this.touch, ...partial };
  }

  public clear(): void {
    this.held.clear();
    this.justPressed.clear();
    this.touch = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitrous: false };
  }

  private onKeyDown = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight' ||
      e.code === 'Space'
    ) {
      e.preventDefault();
    }
    if (!this.held.has(e.code)) {
      this.justPressed.add(e.code);
    }
    this.held.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.held.delete(e.code);
  };

  private onBlur = () => {
    this.clear();
  };

  private onVisibilityChange = () => {
    if (document.hidden) this.clear();
  };

  public attach(): void {
    if (this.bound || typeof window === 'undefined') return;
    window.addEventListener('keydown', this.onKeyDown, { passive: false });
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.bound = true;
  }

  public detach(): void {
    if (!this.bound || typeof window === 'undefined') return;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.bound = false;
  }

  private consumeKey(...codes: string[]): boolean {
    let hit = false;
    for (const c of codes) {
      if (this.justPressed.has(c)) {
        this.justPressed.delete(c);
        hit = true;
      }
    }
    return hit;
  }

  public poll(): InputState {
    const b = this.bindings;
    let throttle = this.held.has(b.throttle) || this.held.has('ArrowUp') ? 1 : 0;
    let brake = this.held.has(b.brake) || this.held.has('ArrowDown') ? 1 : 0;
    let steer = 0;
    if (this.held.has(b.left) || this.held.has('ArrowLeft')) steer += 1; // +1 = left (CCW)
    if (this.held.has(b.right) || this.held.has('ArrowRight')) steer -= 1; // -1 = right (CW)
    let handbrake = this.held.has(b.handbrake);
    let nitrous = this.held.has(b.nitrous) || this.held.has('ShiftRight');

    // Merge virtual mobile touch input
    throttle = Math.max(throttle, this.touch.throttle);
    brake = Math.max(brake, this.touch.brake);
    if (Math.abs(this.touch.steer) > 0.05) steer = this.touch.steer;
    if (this.touch.handbrake) handbrake = true;
    if (this.touch.nitrous) nitrous = true;

    // Merge Gamepad API
    let gpCamera = false;
    let gpPause = false;
    if (typeof navigator !== 'undefined' && navigator.getGamepads) {
      const pads = navigator.getGamepads();
      const pad = pads?.[0];
      if (pad && pad.connected) {
        const axisX = pad.axes[0] ?? 0;
        if (Math.abs(axisX) > 0.12) {
          steer = -Math.max(-1, Math.min(1, axisX));
        }
        const rt = pad.buttons[7]?.value ?? 0;
        const lt = pad.buttons[6]?.value ?? 0;
        if (rt > 0.05) throttle = Math.max(throttle, rt);
        if (lt > 0.05) brake = Math.max(brake, lt);
        if (pad.buttons[0]?.pressed) handbrake = true;
        if (pad.buttons[2]?.pressed || pad.buttons[5]?.pressed) nitrous = true;
        if (pad.buttons[3]?.pressed) gpCamera = true;
        if (pad.buttons[9]?.pressed) gpPause = true;
      }
    }

    return {
      throttle,
      brake,
      steer,
      handbrake,
      nitrous,
      shiftUp: this.consumeKey('KeyQ', 'BracketRight'),
      shiftDown: this.consumeKey('KeyZ', 'BracketLeft'),
      cameraCycle: this.consumeKey(b.camera) || gpCamera,
      reset: this.consumeKey(b.reset),
      pause: this.consumeKey('Escape', 'KeyP') || gpPause,
      interact: this.consumeKey('KeyE', 'Enter'),
      muteToggle: this.consumeKey('KeyM'),
    };
  }
}
