import type { VehicleCustomization, VehicleSpec } from '@/lib/game/types';
import {
  clearVehicleTextureCaches,
  disposeObjectTree,
  type VehicleBuildOptions,
  type VehicleRig,
} from '@/lib/game/vehicle/shared';
import { buildMotorcycleRig } from '@/lib/game/vehicle/bikeRig';
import { buildCarRig } from '@/lib/game/vehicle/carRig';

export { clearVehicleTextureCaches, disposeObjectTree };
export type { VehicleBuildOptions, VehicleRig };

/**
 * Unified vehicle mesh entry point dispatching to modular motorcycle, car, and
 * police equipment builders under `lib/game/vehicle/`.
 */
export function buildVehicleMesh(
  spec: VehicleSpec,
  customization: VehicleCustomization,
  options: VehicleBuildOptions = {},
): VehicleRig {
  if (spec.geometry.isBike) {
    return buildMotorcycleRig(spec, customization, Boolean(options.isPolice));
  }
  return buildCarRig(spec, customization, options);
}
