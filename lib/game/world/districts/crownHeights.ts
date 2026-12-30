import type { CityBlock } from '@/lib/data/districts';
import { populateDistrictBlock, type DistrictBuildContext } from '@/lib/game/world/districts/types';

/** Crown Heights hillside district: terraced residences and scenic lookout ridges. */
export function buildCrownHeightsBlock(block: CityBlock, ctx: DistrictBuildContext): void {
  populateDistrictBlock(block, ctx, {
    bucket: 'mountain',
    spireThreshold: 80,
  });
}
