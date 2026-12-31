import * as THREE from 'three';
import { getGroundHeight, type CityBlock } from '@/lib/data/districts';
import { populateDistrictBlock, type DistrictBuildContext } from '@/lib/game/world/districts/types';

/** Neon Quarter entertainment district: saturated signage fins and street-level alley steam vents. */
export function buildNeonQuarterBlock(block: CityBlock, ctx: DistrictBuildContext): void {
  populateDistrictBlock(block, ctx, {
    bucket: 'neon',
    allowStorefrontBands: true,
    allowVerticalBlades: true,
    spireThreshold: 68,
  });
}

export interface SteamVentHandle {
  update: (elapsed: number) => void;
}

/** Lightweight rising alley steam plumes in Neon Quarter intersections. */
export function buildNeonSteamVents(
  group: THREE.Group,
  disposables: { dispose: () => void }[],
): SteamVentHandle {
  const ventPositions: [number, number][] = [
    [-218, -110],
    [-198, -220],
    [-262, -165],
    [-145, -260],
    [-222, -305],
  ];
  const geo = new THREE.PlaneGeometry(3.4, 3.4);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xd8b4fe,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  disposables.push(geo, mat);

  const puffs: { mesh: THREE.Mesh; baseX: number; baseY: number; baseZ: number; phase: number }[] = [];
  ventPositions.forEach(([vx, vz], vi) => {
    const baseY = getGroundHeight(vx, vz);
    for (let k = 0; k < 2; k++) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(vx, baseY + 0.8 + k * 2.2, vz);
      m.rotation.y = (vi * 0.8 + k * 1.4);
      group.add(m);
      puffs.push({ mesh: m, baseX: vx, baseY, baseZ: vz, phase: vi * 1.1 + k * 0.5 });
    }
  });

  return {
    update: (elapsed: number) => {
      for (const p of puffs) {
        const cycle = (elapsed * 0.45 + p.phase) % 1;
        p.mesh.position.y = p.baseY + 0.6 + cycle * 4.4;
        p.mesh.position.x = p.baseX + Math.sin(elapsed * 0.7 + p.phase) * 0.45;
        const s = 0.6 + cycle * 1.15;
        p.mesh.scale.set(s, s, s);
        p.mesh.rotation.y = elapsed * 0.25 + p.phase;
      }
    },
  };
}
