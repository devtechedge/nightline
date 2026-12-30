import type { CityBlock } from '@/lib/data/districts';
import { populateDistrictBlock, type DistrictBuildContext } from '@/lib/game/world/districts/types';

/** Meridian Coast waterfront district: bright sculpted coastal towers. */
export function buildMeridianCoastBlock(block: CityBlock, ctx: DistrictBuildContext): void {
  populateDistrictBlock(block, ctx, {
    bucket: 'coast',
    spireThreshold: 70,
  });
}
