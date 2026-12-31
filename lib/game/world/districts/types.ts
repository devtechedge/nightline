import * as THREE from 'three';
import { getGroundHeight, type CityBlock } from '@/lib/data/districts';
import type { ColliderAABB } from '@/lib/game/physics';

export interface InstXform {
  pos: THREE.Vector3;
  scale: THREE.Vector3;
  rotY?: number;
}

export interface NeonBoxItem {
  x: number;
  y: number;
  z: number;
  sx: number;
  sz: number;
  color: string;
}

export interface NeonRingItem {
  x: number;
  y: number;
  z: number;
  diam: number;
  color: string;
}

export interface VerticalBladeItem {
  x: number;
  y: number;
  z: number;
  h: number;
  color: string;
}

export interface SpireItem {
  x: number;
  y: number;
  z: number;
  h: number;
}

export type TowerShape = 'box' | 'oct' | 'cyl' | 'taper';
export type DistrictMaterialBucket = 'downtown' | 'neon' | 'coast' | 'harbor' | 'mountain';

export interface DistrictBuildContext {
  rand: () => number;
  colliders: ColliderAABB[];
  shapeBuckets: Record<DistrictMaterialBucket, Record<TowerShape, InstXform[]>>;
  podiumsWarm: InstXform[];
  podiumsCool: InstXform[];
  podiumsCyl: InstXform[];
  awnings: InstXform[];
  cornerFins: InstXform[];
  cornicesBox: InstXform[];
  cornicesOct: InstXform[];
  cornicesCyl: InstXform[];
  storefrontBands: NeonBoxItem[];
  crownStripsBox: NeonBoxItem[];
  crownRingsCyl: NeonRingItem[];
  hvacUnits: InstXform[];
  waterTanks: InstXform[];
  verticalBlades: VerticalBladeItem[];
  spireCoords: SpireItem[];
  sidewalkBlocks: { x: number; z: number; w: number; d: number }[];
}

/**
 * Shared architectural block populator that creates varied podiums, sculpted
 * shafts (box, octagonal, cylindrical, tapered), cornices, crowns, HVAC,
 * water tanks, rooftop spires, and building collision AABBs.
 */
export function populateDistrictBlock(
  block: CityBlock,
  ctx: DistrictBuildContext,
  opts: {
    bucket: DistrictMaterialBucket;
    countOverride?: number;
    allowVerticalBlades?: boolean;
    allowStorefrontBands?: boolean;
    preferBox?: boolean;
    spireThreshold?: number;
  },
): void {
  const { rand } = ctx;
  const d = block.district;
  ctx.sidewalkBlocks.push({
    x: block.cx,
    z: block.cz,
    w: Math.max(20, block.width - 1),
    d: Math.max(20, block.depth - 1),
  });

  const count = opts.countOverride ?? Math.max(4, Math.floor(6.8 * d.density));
  const spireMinH = opts.spireThreshold ?? 68;

  for (let i = 0; i < count; i++) {
    const subW = Math.max(24, Math.min(64, block.width * (0.28 + rand() * 0.24)));
    const subD = Math.max(24, Math.min(64, block.depth * (0.28 + rand() * 0.24)));
    const marginX = Math.max(0, block.width * 0.5 - subW * 0.5 - 3.5);
    const marginZ = Math.max(0, block.depth * 0.5 - subD * 0.5 - 3.5);
    const bx =
      block.cx +
      (i < 4
        ? (i % 2 === 0 ? -1 : 1) * marginX * (0.72 + rand() * 0.28)
        : (rand() * 2 - 1) * marginX * 0.6);
    const bz =
      block.cz +
      (i < 4
        ? (i < 2 ? -1 : 1) * marginZ * (0.72 + rand() * 0.28)
        : (rand() * 2 - 1) * marginZ * 0.6);
    const bh =
      d.buildingHeightRange[0] + rand() * (d.buildingHeightRange[1] - d.buildingHeightRange[0]);

    const archRoll = rand();
    const shape: TowerShape =
      opts.preferBox || bh < 24
        ? 'box'
        : archRoll < 0.36
          ? 'box'
          : archRoll < 0.58
            ? 'oct'
            : archRoll < 0.8
              ? 'cyl'
              : 'taper';

    const gy = getGroundHeight(bx, bz);
    const podH = Math.min(9.0, Math.max(5.5, bh * 0.16));
    const skirt = gy > 0.1 ? 2.2 : 0;
    const shaftH = bh - podH;
    const diam = Math.min(subW, subD) * 0.96;

    if (shape === 'box') {
      const podTarget = (i + Math.round(bx)) % 2 === 0 ? ctx.podiumsWarm : ctx.podiumsCool;
      podTarget.push({
        pos: new THREE.Vector3(bx, gy + podH * 0.5 - skirt * 0.5, bz),
        scale: new THREE.Vector3(subW + 2.4, podH + skirt, subD + 2.4),
      });
      ctx.awnings.push({
        pos: new THREE.Vector3(bx, gy + podH * 0.66, bz),
        scale: new THREE.Vector3(subW + 5.2, 0.32, subD + 5.2),
      });
      ctx.cornicesBox.push({
        pos: new THREE.Vector3(bx, gy + podH + 0.3, bz),
        scale: new THREE.Vector3(subW + 3.0, 0.58, subD + 3.0),
      });
    } else {
      ctx.podiumsCyl.push({
        pos: new THREE.Vector3(bx, gy + podH * 0.5 - skirt * 0.5, bz),
        scale: new THREE.Vector3(diam * 1.08, podH + skirt, diam * 1.08),
      });
      ctx.cornicesCyl.push({
        pos: new THREE.Vector3(bx, gy + podH + 0.3, bz),
        scale: new THREE.Vector3(diam * 1.12, 0.6, diam * 1.12),
      });
    }

    if (shape === 'box') {
      ctx.shapeBuckets[opts.bucket].box.push({
        pos: new THREE.Vector3(bx, gy + podH + shaftH * 0.5, bz),
        scale: new THREE.Vector3(subW, shaftH, subD),
      });
      for (const sx of [-0.5, 0.5]) {
        for (const sz of [-0.5, 0.5]) {
          ctx.cornerFins.push({
            pos: new THREE.Vector3(
              bx + sx * (subW + 0.35),
              gy + podH + shaftH * 0.5,
              bz + sz * (subD + 0.35),
            ),
            scale: new THREE.Vector3(1.1, shaftH + 0.6, 1.1),
          });
        }
      }
      if (bh > 38 && rand() > 0.35) {
        const wingH = shaftH * (0.52 + rand() * 0.25);
        ctx.shapeBuckets[opts.bucket].box.push({
          pos: new THREE.Vector3(bx + (rand() > 0.5 ? 1 : -1) * subW * 0.22, gy + podH + wingH * 0.5, bz),
          scale: new THREE.Vector3(subW * 0.58, wingH, subD * 0.72),
        });
      }
    } else {
      const rotY = rand() * Math.PI * 0.5;
      ctx.shapeBuckets[opts.bucket][shape].push({
        pos: new THREE.Vector3(bx, gy + podH + shaftH * 0.5, bz),
        scale: new THREE.Vector3(diam, shaftH, diam),
        rotY,
      });
      if (shape === 'oct') {
        ctx.cornicesOct.push({
          pos: new THREE.Vector3(bx, gy + podH + shaftH * 0.62, bz),
          scale: new THREE.Vector3(diam * 0.96, 0.85, diam * 0.96),
          rotY,
        });
      } else if (shape === 'cyl') {
        ctx.cornicesCyl.push({
          pos: new THREE.Vector3(bx, gy + podH + shaftH * 0.62, bz),
          scale: new THREE.Vector3(diam, 0.85, diam),
        });
      }
    }

    if (bh > 40) {
      const crownH = Math.min(24, bh * 0.22);
      if (shape === 'box') {
        ctx.shapeBuckets[opts.bucket].box.push({
          pos: new THREE.Vector3(bx, gy + bh + crownH * 0.5, bz),
          scale: new THREE.Vector3(subW * 0.64, crownH, subD * 0.64),
        });
        ctx.cornicesBox.push({
          pos: new THREE.Vector3(bx, gy + bh + 0.3, bz),
          scale: new THREE.Vector3(subW * 0.98, 0.62, subD * 0.98),
        });
        ctx.crownStripsBox.push({
          x: bx,
          y: gy + bh + crownH + 0.22,
          z: bz,
          sx: subW * 0.66,
          sz: subD * 0.66,
          color: d.accentColor,
        });
        ctx.hvacUnits.push({
          pos: new THREE.Vector3(bx, gy + bh + crownH + 1.8, bz),
          scale: new THREE.Vector3(subW * 0.26, 3.0, subD * 0.26),
        });
      } else {
        const topRatio = shape === 'taper' ? 0.52 : shape === 'oct' ? 0.64 : 0.66;
        const crownDiam = diam * topRatio;
        const crownShape = shape === 'oct' ? 'oct' : 'cyl';
        ctx.shapeBuckets[opts.bucket][crownShape].push({
          pos: new THREE.Vector3(bx, gy + bh + crownH * 0.5, bz),
          scale: new THREE.Vector3(crownDiam, crownH, crownDiam),
        });
        ctx.cornicesCyl.push({
          pos: new THREE.Vector3(bx, gy + bh + 0.3, bz),
          scale: new THREE.Vector3(crownDiam * 1.12, 0.68, crownDiam * 1.12),
        });
        ctx.crownRingsCyl.push({
          x: bx,
          y: gy + bh + crownH + 0.16,
          z: bz,
          diam: crownDiam * 0.98,
          color: d.accentColor,
        });
        ctx.hvacUnits.push({
          pos: new THREE.Vector3(bx, gy + bh + crownH + 1.7, bz),
          scale: new THREE.Vector3(crownDiam * 0.36, 2.8, crownDiam * 0.36),
        });
      }
      if (bh > spireMinH && rand() > 0.32) {
        ctx.spireCoords.push({ x: bx, y: gy + bh + crownH + 2.8, z: bz, h: 18 + rand() * 28 });
      }
    } else {
      ctx.cornicesBox.push({
        pos: new THREE.Vector3(bx, gy + bh + 0.28, bz),
        scale: new THREE.Vector3(subW * 1.02, 0.56, subD * 1.02),
      });
      ctx.hvacUnits.push({
        pos: new THREE.Vector3(bx + (rand() - 0.5) * subW * 0.24, gy + bh + 1.4, bz),
        scale: new THREE.Vector3(5.2, 2.6, 4.4),
      });
      if (rand() > 0.45) {
        ctx.waterTanks.push({
          pos: new THREE.Vector3(bx - subW * 0.22, gy + bh + 3.0, bz - subD * 0.18),
          scale: new THREE.Vector3(3.4, 3.6, 3.4),
        });
      }
    }

    if (opts.allowStorefrontBands && shape === 'box' && i % 2 === 0) {
      ctx.storefrontBands.push({
        x: bx,
        y: gy + podH + 0.65,
        z: bz,
        sx: subW + 2.7,
        sz: subD + 2.7,
        color: d.accentColor,
      });
    }

    if (opts.allowVerticalBlades && shape === 'box' && bh > 32 && rand() > 0.58) {
      const edgeX = bx + (rand() > 0.5 ? subW * 0.5 + 0.16 : -subW * 0.5 - 0.16);
      ctx.verticalBlades.push({
        x: edgeX,
        y: gy + podH + shaftH * 0.42,
        z: bz + (rand() - 0.5) * subD * 0.28,
        h: Math.min(18, shaftH * 0.34),
        color: d.accentColor,
      });
    }

    ctx.colliders.push({
      minX: bx - subW * 0.5 - 1.5,
      maxX: bx + subW * 0.5 + 1.5,
      minZ: bz - subD * 0.5 - 1.5,
      maxZ: bz + subD * 0.5 + 1.5,
      height: bh,
    });
  }
}
