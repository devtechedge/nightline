import type { InputState } from "../types";

export function neutralInput(overrides: Partial<InputState> = {}): InputState {
  return {
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: false,
    nitrous: false,
    shiftUp: false,
    shiftDown: false,
    cameraCycle: false,
    reset: false,
    pause: false,
    interact: false,
    muteToggle: false,
    ...overrides,
  };
}
