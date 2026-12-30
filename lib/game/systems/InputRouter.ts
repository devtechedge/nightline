import type { InputState } from '@/lib/game/types';

export interface InputRouterCallbacks {
  onPause: () => void;
  onCameraCycle: () => void;
  onReset: () => void;
  onMuteToggle: () => void;
  onPhotoMode: () => void;
  onFlashLights: () => void;
  onRadioToggle: () => void;
}

/**
 * Routes polled discrete input triggers (pause, camera cycle, reset, mute,
 * photo mode, headlight flash, radio toggle) plus tracks held rear-view
 * look-back (`KeyB`).
 */
export class InputRouter {
  private lookBackHeld = false;

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.code === 'KeyB') this.lookBackHeld = true;
  };

  private onKeyUp = (e: KeyboardEvent) => {
    if (e.code === 'KeyB') this.lookBackHeld = false;
  };

  private onBlur = () => {
    this.lookBackHeld = false;
  };

  public attach(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  public detach(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }

  public isLookBackHeld(): boolean {
    return this.lookBackHeld;
  }

  public dispatch(input: InputState, cb: InputRouterCallbacks): void {
    if (input.pause) cb.onPause();
    if (input.cameraCycle) cb.onCameraCycle();
    if (input.reset) cb.onReset();
    if (input.muteToggle) cb.onMuteToggle();
    if (input.photoMode) cb.onPhotoMode();
    if (input.flashLights) cb.onFlashLights();
    if (input.radioToggle) cb.onRadioToggle();
  }
}
