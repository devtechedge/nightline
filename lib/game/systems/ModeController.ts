import type { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { CameraSystem } from '@/lib/game/systems/CameraSystem';
import type { EnvironmentSystem } from '@/lib/game/systems/EnvironmentSystem';
import type { GarageShowroom } from '@/lib/game/systems/GarageShowroom';
import type { ReplayRecorder } from '@/lib/game/systems/ReplayRecorder';
import type { PhotoModeState, VehicleCustomization, VehiclePhysicsState, VehicleSpec } from '@/lib/game/types';
import type { VehicleRig } from '@/lib/game/vehicleMesh';

export type EngineMode = 'title' | 'driving' | 'garage' | 'paused';

/**
 * Coordinates engine mode transitions (title, driving, garage, paused),
 * photo-mode camera orbit state, and replay playback rendering.
 */
export class ModeController {
  public mode: EngineMode = 'title';
  public photoState: PhotoModeState = {
    active: false,
    fov: 48,
    dofBlur: 0,
    lut: 'none',
    hideHud: false,
  };

  public setMode(opts: {
    mode: EngineMode;
    cityVisible: (visible: boolean) => void;
    playerRig: VehicleRig;
    garageSys: GarageShowroom;
    envSys: EnvironmentSystem;
    bloomPass: UnrealBloomPass;
    camSys: CameraSystem;
    physics: VehiclePhysicsState;
    activeSpec: VehicleSpec;
    activeCustom: VehicleCustomization;
    onEnterDriving: (snapCam: boolean, resetHeading: boolean) => void;
  }): void {
    const prevMode = this.mode;
    this.mode = opts.mode;
    const inGarage = opts.mode === 'garage';
    opts.cityVisible(!inGarage);
    opts.playerRig.root.visible = !inGarage;
    opts.garageSys.setVisible(inGarage);
    opts.envSys.setGarageMode(inGarage, opts.bloomPass);
    if (inGarage) {
      opts.garageSys.showVehicle(opts.activeSpec, opts.activeCustom);
    }
    if (opts.mode === 'driving') {
      opts.onEnterDriving(prevMode === 'title' || prevMode === 'garage', prevMode === 'title');
    }
  }

  public enterPhotoMode(camSys: CameraSystem, heading: number): void {
    this.photoState = { ...this.photoState, active: true, hideHud: false };
    camSys.photoActive = true;
    camSys.photoFov = this.photoState.fov;
    camSys.photoYaw = heading + 0.65;
  }

  public exitPhotoMode(camSys: CameraSystem): void {
    this.photoState = { ...this.photoState, active: false, hideHud: false };
    camSys.photoActive = false;
  }

  public setPhotoParams(camSys: CameraSystem, partial: Partial<PhotoModeState>): void {
    this.photoState = { ...this.photoState, ...partial };
    if (typeof partial.fov === 'number') {
      camSys.photoFov = Math.max(24, Math.min(92, partial.fov));
    }
  }

  public applyReplayFrame(
    dt: number,
    elapsedSec: number,
    replaySys: ReplayRecorder,
    playerRig: VehicleRig,
    camSys: CameraSystem,
    basePhysics: VehiclePhysicsState,
  ): void {
    const f = replaySys.step(dt);
    if (!f) return;
    playerRig.root.position.set(f.x, f.y, f.z);
    playerRig.root.rotation.y = f.heading;
    playerRig.bodyGroup.rotation.x = playerRig.isBike ? -f.wheelieAngle : f.pitch;
    playerRig.bodyGroup.rotation.z = playerRig.isBike ? f.bikeLean : f.roll;
    for (const w of playerRig.wheels) w.rotation.x = -f.wheelSpin;
    for (const fp of playerRig.frontWheelPivots) fp.rotation.y = f.steer;
    for (const bm of playerRig.brakeLightMats) bm.emissiveIntensity = f.braking ? 5.2 : 1.8;
    camSys.updateDriving(
      dt,
      elapsedSec,
      {
        ...basePhysics,
        x: f.x,
        y: f.y,
        z: f.z,
        heading: f.heading,
        speedKmh: f.speedKmh,
        steerAngle: f.steer,
        nitrousActive: f.nitrousActive,
      },
      0,
      replaySys.cameraPreset,
    );
  }
}
