import * as THREE from 'three';
import type { CockpitRigHandle } from '@/lib/game/vehicle/shared';
import type { VehiclePhysicsState, VehicleSpec } from '@/lib/game/types';

/**
 * Interior cockpit rig featuring slender A-pillars, dashboard cowl, rotating
 * steering wheel synced to steerAngle, and live CanvasTexture digital cluster
 * displaying speed, gear, RPM bar, shift light, and NOS charge.
 * Hidden in exterior camera modes so exterior bodywork stays clean.
 */
export function buildCockpitRig(spec: VehicleSpec, accentHex: string): CockpitRigHandle {
  const group = new THREE.Group();
  group.visible = false;

  // Positioned relative to the cockpit camera eye at (-0.28, 1.24, +0.08) looking toward -Z
  const { width } = spec.geometry;
  const driverX = -0.28;
  const dashZ = -0.78;
  const dashY = 0.96;
  const cowlW = Math.min(1.52, width * 0.8);

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x0b0f17,
    roughness: 0.76,
    metalness: 0.22,
  });
  const alcantaraMat = new THREE.MeshStandardMaterial({
    color: 0x151b26,
    roughness: 0.9,
    metalness: 0.06,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(accentHex),
    emissive: new THREE.Color(accentHex),
    emissiveIntensity: 0.45,
    roughness: 0.35,
    metalness: 0.6,
  });

  // Low sculpted dashboard cowl spanning cabin width
  const dash = new THREE.Mesh(new THREE.BoxGeometry(cowlW, 0.2, 0.32), trimMat);
  dash.position.set(0, dashY - 0.02, dashZ);
  group.add(dash);

  // Instrument binnacle hood arching cleanly above the digital cluster
  const hoodLip = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.03, 0.16), alcantaraMat);
  hoodLip.position.set(driverX, dashY + 0.245, dashZ + 0.08);
  group.add(hoodLip);

  // Subtle ambient accent strip across dashboard lower lip
  const dashStrip = new THREE.Mesh(new THREE.BoxGeometry(cowlW * 0.92, 0.011, 0.014), accentMat);
  dashStrip.position.set(0, dashY + 0.045, dashZ + 0.162);
  group.add(dashStrip);

  // Slender angled A-pillars framing the outer edges of the windshield
  const pillarGeo = new THREE.BoxGeometry(0.046, 0.62, 0.052);
  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(pillarGeo, trimMat);
    pillar.position.set(side * (cowlW * 0.49), dashY + 0.31, dashZ + 0.18);
    pillar.rotation.x = 0.56;
    pillar.rotation.z = side * 0.14;
    group.add(pillar);
  }

  // Upper windshield brow bar
  const brow = new THREE.Mesh(new THREE.BoxGeometry(cowlW * 0.9, 0.052, 0.06), trimMat);
  brow.position.set(0, dashY + 0.56, dashZ + 0.36);
  group.add(brow);

  // Steering wheel tucked lower & closer so cluster reads completely unobstructed above rim
  const wheelPivot = new THREE.Group();
  wheelPivot.position.set(driverX, dashY - 0.015, dashZ + 0.3);
  wheelPivot.rotation.x = -0.24;
  group.add(wheelPivot);

  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 0.18, 10), trimMat);
  col.rotation.x = Math.PI / 2;
  col.position.z = -0.11;
  wheelPivot.add(col);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.132, 0.016, 10, 28), alcantaraMat);
  wheelPivot.add(rim);

  const topMarker = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.032, 0.034), accentMat);
  topMarker.position.set(0, 0.132, 0);
  wheelPivot.add(topMarker);

  const spokeH = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.022, 0.018), trimMat);
  spokeH.position.y = -0.01;
  wheelPivot.add(spokeH);

  const spokeV = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.115, 0.018), trimMat);
  spokeV.position.y = -0.066;
  wheelPivot.add(spokeV);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.032, 12), trimMat);
  hub.rotation.x = Math.PI / 2;
  wheelPivot.add(hub);

  // Live CanvasTexture digital instrument cluster facing the driver (+Z) above the wheel rim
  let canvas: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  let clusterTex: THREE.CanvasTexture | null = null;
  if (typeof document !== 'undefined') {
    canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    ctx = canvas.getContext('2d');
    clusterTex = new THREE.CanvasTexture(canvas);
    clusterTex.colorSpace = THREE.SRGBColorSpace;
  }

  const screenBezel = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.145, 0.028), trimMat);
  screenBezel.position.set(driverX, dashY + 0.172, dashZ + 0.07);
  screenBezel.rotation.x = -0.08;
  group.add(screenBezel);

  const screenMat = new THREE.MeshBasicMaterial({
    map: clusterTex ?? undefined,
    color: clusterTex ? 0xffffff : 0x0ea5e9,
  });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.295, 0.125), screenMat);
  screen.position.set(driverX, dashY + 0.172, dashZ + 0.088);
  screen.rotation.x = -0.08;
  group.add(screen);

  let lastDrawSpeed = -999;
  let lastDrawGear = -99;
  let lastDrawRpmBand = -1;
  let lastDrawNosBand = -1;
  let lastDrawShift = false;

  const drawCluster = (physics: VehiclePhysicsState, redlineRpm: number) => {
    if (!ctx || !clusterTex) return;
    const spd = Math.round(Math.max(0, physics.speedKmh));
    const rpmFrac = Math.max(0, Math.min(1, physics.rpm / Math.max(1000, redlineRpm)));
    const rpmBand = Math.round(rpmFrac * 24);
    const nosBand = Math.round(Math.max(0, Math.min(1, physics.nitrous)) * 12);
    const shift = Boolean(physics.shiftLight || rpmFrac > 0.9);
    if (
      spd === lastDrawSpeed &&
      physics.gear === lastDrawGear &&
      rpmBand === lastDrawRpmBand &&
      nosBand === lastDrawNosBand &&
      shift === lastDrawShift
    ) {
      return;
    }
    lastDrawSpeed = spd;
    lastDrawGear = physics.gear;
    lastDrawRpmBand = rpmBand;
    lastDrawNosBand = nosBand;
    lastDrawShift = shift;

    ctx.fillStyle = '#040812';
    ctx.fillRect(0, 0, 256, 128);

    ctx.strokeStyle = shift ? '#f43f5e' : '#1e293b';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 252, 124);

    for (let i = 0; i < 24; i++) {
      const x = 14 + i * 9.5;
      const lit = i < rpmBand;
      ctx.fillStyle = lit
        ? i >= 20
          ? '#f43f5e'
          : i >= 16
            ? '#f59e0b'
            : '#22d3ee'
        : '#172033';
      ctx.fillRect(x, 12, 7.5, 16);
    }

    if (shift) {
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.arc(236, 46, 8, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = shift ? '#fb7185' : '#38bdf8';
    ctx.font = 'bold 42px monospace';
    ctx.textAlign = 'left';
    const gearText = physics.gear === -1 ? 'R' : physics.gear === 0 ? 'N' : String(physics.gear);
    ctx.fillText(gearText, 18, 78);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 52px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(spd).padStart(3, '0'), 142, 84);

    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 12px monospace';
    ctx.fillText('KM/H', 142, 102);

    ctx.fillStyle = '#111827';
    ctx.fillRect(14, 108, 228, 10);
    ctx.fillStyle = physics.nitrousActive ? '#67e8f9' : '#0ea5e9';
    ctx.fillRect(14, 108, Math.round((nosBand / 12) * 228), 10);

    // Live dashboard warning badges (ABS / TCS / ESC / TPMS / TEMP)
    const badges: Array<[string, boolean, string]> = [
      ['ABS', Boolean(physics.absActive), '#f59e0b'],
      ['TCS', Boolean(physics.tcsActive), '#fbbf24'],
      ['ESC', Boolean(physics.escActive), '#38bdf8'],
      ['TPMS', (physics.tirePunctureTimer ?? 0) > 0, '#ef4444'],
      ['TMP', (physics.radiatorLeak ?? 0) > 0.25 || (physics.evBatteryTemp ?? 0) > 0.78, '#fb7185'],
    ];
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'left';
    let bx = 14;
    for (const [label, active, color] of badges) {
      ctx.fillStyle = active ? color : '#1e293b';
      ctx.fillText(label, bx, 42);
      bx += label.length * 7 + 8;
    }

    clusterTex.needsUpdate = true;
  };

  return {
    group,
    update: (physics, redlineRpm) => {
      wheelPivot.rotation.z = -physics.steerAngle * 3.1;
      drawCluster(physics, redlineRpm);
    },
    dispose: () => {
      clusterTex?.dispose();
      screenMat.dispose();
      trimMat.dispose();
      alcantaraMat.dispose();
      accentMat.dispose();
      pillarGeo.dispose();
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
        }
      });
    },
  };
}
