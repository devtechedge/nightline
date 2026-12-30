import type { CityBlock } from '@/lib/data/districts';
import { populateDistrictBlock, type DistrictBuildContext } from '@/lib/game/world/districts/types';

/** Vesper Downtown financial district: high-rise glass towers with LED crowns and signage fins. */
export function buildDowntownBlock(block: CityBlock, ctx: DistrictBuildContext): void {
  populateDistrictBlock(block, ctx, {
    bucket: 'downtown',
    allowStorefrontBands: true,
    allowVerticalBlades: true,
    spireThreshold: 64,
  });
}
