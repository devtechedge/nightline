import * as THREE from 'three';
import { CHOP_SHOPS, getGroundHeight, OVERPASS_DECKS, TUNNEL_ZONES } from '@/lib/data/districts';

/**
 * Builds physical vertical architecture landmarks: lit underpass tunnel tubes,
 * elevated concrete overpass decks with piers, and neon-signed Chop Shop bays.
 */
export function buildVerticalStructures(
  group: THREE.Group,
  disposables: { dispose: () => void }[],
): { update: (elapsedSec: number) => void } {
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85, metalness: 0.12 });
  const darkTunnelMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.9, metalness: 0.18 });
  const tunnelLightMat = new THREE.MeshBasicMaterial({ color: 0xfde68a });
  const chopGlowMat = new THREE.MeshBasicMaterial({ color: 0xa855f7 });
  const chopFrameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.5 });
  disposables.push(concreteMat, darkTunnelMat, tunnelLightMat, chopGlowMat, chopFrameMat);

  // 1. Lit Tunnel Underpass Portals + Overhead Ceiling Strip Lights
  for (const tun of TUNNEL_ZONES) {
    const w = tun.maxX - tun.minX;
    const d = tun.maxZ - tun.minZ;
    const cx = (tun.minX + tun.maxX) * 0.5;
    const cz = (tun.minZ + tun.maxZ) * 0.5;
    const baseY = getGroundHeight(cx, cz);

    const roofGeo = new THREE.BoxGeometry(w, 0.9, d);
    const roof = new THREE.Mesh(roofGeo, darkTunnelMat);
    roof.position.set(cx, baseY + tun.ceilingY, cz);
    roof.receiveShadow = true;
    group.add(roof);
    disposables.push(roofGeo);

    // Side structural walls flanking the carriageway
    const isAlongZ = d > w;
    const wallLen = isAlongZ ? d : w;
    const wallGeo = isAlongZ
      ? new THREE.BoxGeometry(1.4, tun.ceilingY, wallLen)
      : new THREE.BoxGeometry(wallLen, tun.ceilingY, 1.4);
    disposables.push(wallGeo);

    for (const side of [-1, 1]) {
      const wall = new THREE.Mesh(wallGeo, concreteMat);
      if (isAlongZ) {
        wall.position.set(cx + side * (w * 0.5 - 0.7), baseY + tun.ceilingY * 0.5, cz);
      } else {
        wall.position.set(cx, baseY + tun.ceilingY * 0.5, cz + side * (d * 0.5 - 0.7));
      }
      group.add(wall);
    }

    // Warm sodium strip lights running inside ceiling
    const stripCount = Math.max(4, Math.floor(wallLen / 22));
    const stripGeo = isAlongZ
      ? new THREE.BoxGeometry(0.45, 0.14, 6.2)
      : new THREE.BoxGeometry(6.2, 0.14, 0.45);
    disposables.push(stripGeo);
    for (let i = 0; i < stripCount; i++) {
      const t = (i + 0.5) / stripCount - 0.5;
      const strip = new THREE.Mesh(stripGeo, tunnelLightMat);
      if (isAlongZ) strip.position.set(cx, baseY + tun.ceilingY - 0.52, cz + t * wallLen * 0.9);
      else strip.position.set(cx + t * wallLen * 0.9, baseY + tun.ceilingY - 0.52, cz);
      group.add(strip);
    }
  }

  // 2. Elevated Overpass Decks & Support Piers
  for (const ov of OVERPASS_DECKS) {
    const w = ov.maxX - ov.minX;
    const d = ov.maxZ - ov.minZ;
    const cx = (ov.minX + ov.maxX) * 0.5;
    const cz = (ov.minZ + ov.maxZ) * 0.5;

    const deckGeo = new THREE.BoxGeometry(w, 0.9, d);
    const deck = new THREE.Mesh(deckGeo, concreteMat);
    deck.position.set(cx, ov.deckY - 0.45, cz);
    deck.receiveShadow = true;
    group.add(deck);
    disposables.push(deckGeo);

    const railGeo = new THREE.BoxGeometry(0.55, 0.95, d);
    disposables.push(railGeo);
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(railGeo, darkTunnelMat);
      rail.position.set(cx + side * (w * 0.5 - 0.35), ov.deckY + 0.48, cz);
      group.add(rail);
    }

    const pierGeo = new THREE.CylinderGeometry(0.95, 1.15, ov.deckY, 8);
    disposables.push(pierGeo);
    const pierRows = Math.max(2, Math.floor(d / 48));
    for (let r = 0; r <= pierRows; r++) {
      const pz = ov.minZ + 12 + (r / pierRows) * Math.max(1, d - 24);
      for (const side of [-1, 1]) {
        const pier = new THREE.Mesh(pierGeo, concreteMat);
        pier.position.set(cx + side * (w * 0.44), ov.deckY * 0.5, pz);
        group.add(pier);
      }
    }
  }

  // 3. Underground Chop Shop Plate & Paint Bays
  const beaconMeshes: THREE.Mesh[] = [];
  const archGeo = new THREE.BoxGeometry(11.5, 0.65, 14);
  const pilGeo = new THREE.BoxGeometry(0.9, 5.2, 0.9);
  const neonGeo = new THREE.BoxGeometry(10.8, 0.25, 0.28);
  disposables.push(archGeo, pilGeo, neonGeo);

  for (const cs of CHOP_SHOPS) {
    const by = getGroundHeight(cs.x, cs.z);
    const g = new THREE.Group();
    g.position.set(cs.x, by, cs.z);

    const canopy = new THREE.Mesh(archGeo, chopFrameMat);
    canopy.position.set(0, 5.2, 0);
    g.add(canopy);

    for (const sx of [-5.2, 5.2]) {
      for (const sz of [-6.2, 6.2]) {
        const p = new THREE.Mesh(pilGeo, chopFrameMat);
        p.position.set(sx, 2.6, sz);
        g.add(p);
      }
    }
    const stripF = new THREE.Mesh(neonGeo, chopGlowMat);
    stripF.position.set(0, 5.0, -7.05);
    const stripB = new THREE.Mesh(neonGeo, chopGlowMat);
    stripB.position.set(0, 5.0, 7.05);
    g.add(stripF, stripB);
    beaconMeshes.push(stripF, stripB);
    group.add(g);
  }

  return {
    update: (elapsedSec: number) => {
      const pulse = 0.72 + Math.sin(elapsedSec * 4.2) * 0.28;
      chopGlowMat.color.setRGB(0.66 * pulse, 0.33 * pulse, 0.97 * pulse);
      void beaconMeshes;
    },
  };
}
