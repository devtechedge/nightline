import {
  DifficultyLevel,
  PoliceState,
  PoliceSystemState,
  PoliceUnitState,
  VehiclePhysicsState,
} from '@/lib/game/types';
import { WORLD_HALF_SIZE } from '@/lib/data/districts';

const STATE_CALLOUTS: Record<PoliceState, string> = {
  patrol: 'Sector clear. Units on routine patrol.',
  suspicion: 'Unit spotted speeding vehicle. Slow down or break line of sight.',
  investigation: 'Dispatch checking last known heading.',
  pursuit: 'Active pursuit initiated! All units converge.',
  intercept: 'Interceptor formation closing in. Evade!',
  search: 'Visual lost. Units sweeping district grid.',
  lost: 'No visual contact. Stay out of sight.',
  cooldown: 'Cooldown active. Maintain distance to clear heat.',
};

export function createInitialPoliceSystem(): PoliceSystemState {
  return {
    heatLevel: 0,
    heatPoints: 0,
    overallState: 'patrol',
    activeUnits: 0,
    cooldownProgress: 0,
    bustedProgress: 0,
    escapeProbability: 100,
    rewardMultiplier: 1.0,
    pursuitTimer: 0,
    pursuitBonusCash: 0,
    roadblockActive: false,
    lastCallout: STATE_CALLOUTS.patrol,
    units: [],
    escapesCount: 0,
    bustsCount: 0,
    chopperActive: false,
    chopperX: 0,
    chopperZ: 0,
    chopperHeading: 0,
    spikeStrips: [],
  };
}

/**
 * Triggers a Pursuit Breaker structure collapse, disabling nearby police units
 * and awarding bonus pursuit cash.
 */
export function triggerPursuitBreaker(
  police: PoliceSystemState,
  x: number,
  z: number,
  blastRadius = 28,
): number {
  let disabledCount = 0;
  for (const unit of police.units) {
    const d = Math.hypot(unit.x - x, unit.z - z);
    if (d <= blastRadius && (unit.disabledTimer ?? 0) <= 0) {
      unit.disabledTimer = 14;
      unit.vx = 0;
      unit.vz = 0;
      unit.speedKmh = 0;
      unit.state = 'lost';
      disabledCount += 1;
    }
  }
  if (disabledCount > 0) {
    const bonus = disabledCount * 1500;
    police.pursuitBonusCash += bonus;
    police.cooldownProgress = Math.min(0.95, police.cooldownProgress + 0.25);
    police.lastCallout = `Pursuit Breaker! ${disabledCount} unit${disabledCount > 1 ? 's' : ''} disabled (+$${bonus.toLocaleString()}).`;
  }
  return disabledCount;
}

export function addHeat(police: PoliceSystemState, amount: number): void {
  police.heatPoints = Math.max(0, Math.min(500, police.heatPoints + amount));
  const nextHeat = Math.min(5, Math.floor(police.heatPoints / 85));
  if (nextHeat > police.heatLevel) {
    police.heatLevel = nextHeat;
    if (police.overallState === 'patrol' || police.overallState === 'cooldown') {
      police.overallState = 'pursuit';
      police.lastCallout = `Heat Level ${nextHeat} escalated! ${STATE_CALLOUTS.pursuit}`;
    }
  }
  police.rewardMultiplier = Number((1 + police.heatLevel * 0.65).toFixed(2));
}

function desiredUnitCount(heatLevel: number): number {
  if (heatLevel <= 0) return 1; // 1 ambient patrol cruiser
  if (heatLevel === 1) return 1;
  if (heatLevel === 2) return 2;
  if (heatLevel === 3) return 3;
  if (heatLevel === 4) return 4;
  return 5;
}

function pickArchetype(index: number, heatLevel: number): PoliceUnitState['archetype'] {
  if (heatLevel >= 4 && index % 2 === 1) return 'phantom';
  if (heatLevel >= 3 && index % 3 === 2) return 'enforcer';
  return 'interceptor';
}

export function spawnPoliceUnitNear(
  id: string,
  playerX: number,
  playerZ: number,
  archetype: PoliceUnitState['archetype'],
  angleOffset: number,
): PoliceUnitState {
  const dist = 110 + (angleOffset % 3) * 28;
  const x = Math.max(-WORLD_HALF_SIZE + 40, Math.min(WORLD_HALF_SIZE - 40, playerX + Math.cos(angleOffset) * dist));
  const z = Math.max(-WORLD_HALF_SIZE + 40, Math.min(WORLD_HALF_SIZE - 40, playerZ + Math.sin(angleOffset) * dist));
  return {
    id,
    archetype,
    x,
    z,
    vx: 0,
    vz: 0,
    heading: Math.atan2(playerX - x, playerZ - z) + Math.PI,
    speedKmh: 0,
    state: 'pursuit',
    losTimer: 0,
    ramCooldown: 0,
    sirenPhase: Math.random() * Math.PI * 2,
  };
}

export interface PoliceStepResult {
  busted: boolean;
  escaped: boolean;
  rammed: boolean;
  ramImpact: number;
  escapeBonusCash: number;
  spikeHit: boolean;
  spikeWarning: boolean;
}

export function stepPoliceSystem(
  police: PoliceSystemState,
  player: VehiclePhysicsState,
  dt: number,
  difficulty: DifficultyLevel,
  inActiveEvent: boolean,
  inCover = false,
): PoliceStepResult {
  let busted = false;
  let escaped = false;
  let rammed = false;
  let ramImpact = 0;
  let escapeBonusCash = 0;
  let spikeHit = false;
  let spikeWarning = false;

  // Ambient speeding raises suspicion gently outside drag races
  if (player.speedKmh > 215 && !inActiveEvent) {
    addHeat(police, dt * 8);
  } else if (player.speedKmh > 165 && police.heatLevel > 0) {
    police.heatPoints = Math.min(500, police.heatPoints + dt * 3.5);
  }

  // Ensure appropriate unit count
  const targetUnits = desiredUnitCount(police.heatLevel);
  while (police.units.length < targetUnits) {
    const idx = police.units.length;
    police.units.push(
      spawnPoliceUnitNear(
        `vpd-${idx}-${Date.now() % 1000}`,
        player.x,
        player.z,
        pickArchetype(idx, police.heatLevel),
        idx * 1.4 + 0.4,
      ),
    );
  }
  while (police.units.length > targetUnits && police.heatLevel === 0) {
    police.units.pop();
  }

  const diffScale = difficulty === 'apex' ? 1.16 : difficulty === 'rookie' ? 0.84 : 1.0;
  let anyCloseVisual = false;
  let anyVeryClose = false;
  let closestDist = Infinity;

  const isChasing = police.heatLevel >= 1;
  police.activeUnits = isChasing ? police.units.length : 0;
  police.roadblockActive = police.heatLevel >= 3 && (police.overallState === 'pursuit' || police.overallState === 'intercept');

  for (let i = 0; i < police.units.length; i++) {
    const unit = police.units[i];
    if ((unit.disabledTimer ?? 0) > 0) {
      unit.disabledTimer = Math.max(0, (unit.disabledTimer ?? 0) - dt);
      unit.speedKmh = 0;
      unit.vx *= 0.9;
      unit.vz *= 0.9;
      continue;
    }
    unit.sirenPhase += dt * (isChasing ? 12 : 4);
    unit.ramCooldown = Math.max(0, unit.ramCooldown - dt);
    unit.pitCooldown = Math.max(0, (unit.pitCooldown ?? 0) - dt);

    const dx = player.x - unit.x;
    const dz = player.z - unit.z;
    const dist = Math.hypot(dx, dz);
    closestDist = Math.min(closestDist, dist);

    // Determine tactical target offset so units flank instead of conga-lining
    const flankSide = i % 2 === 0 ? 1 : -1;
    const leadSec = unit.archetype === 'phantom' ? 0.65 : unit.archetype === 'interceptor' ? 0.4 : 0.15;
    let targetX = player.x + player.vx * leadSec;
    let targetZ = player.z + player.vz * leadSec;

    if (!isChasing) {
      // Routine patrol loop near center avenues
      const patrolAngle = (unit.sirenPhase * 0.04 + i * 2.1);
      targetX = Math.cos(patrolAngle) * 240;
      targetZ = Math.sin(patrolAngle) * 240;
      unit.state = 'patrol';
    } else if (dist < 105) {
      anyCloseVisual = true;
      unit.losTimer = 0;
      if (dist < 18) anyVeryClose = true;
      if (police.heatLevel >= 3 && i > 0) {
        // Flank left/right to box the player in
        const pRightX = Math.cos(player.heading);
        const pRightZ = -Math.sin(player.heading);
        targetX += pRightX * flankSide * (dist < 32 ? 3.5 : 8);
        targetZ += pRightZ * flankSide * (dist < 32 ? 3.5 : 8);
        unit.state = 'intercept';
      } else {
        unit.state = 'pursuit';
      }
    } else {
      unit.losTimer += dt;
      unit.state = unit.losTimer < 4 ? 'investigation' : 'search';
    }

    // Steering & pursuit speed scaled by archetype & heat
    const archTopKmh =
      unit.archetype === 'phantom' ? 305 : unit.archetype === 'enforcer' ? 235 : 268;
    const desiredSpeedMs = isChasing
      ? Math.min((archTopKmh / 3.6) * diffScale, (130 + police.heatLevel * 28) / 3.6 * diffScale)
      : 16;

    const toTargetX = targetX - unit.x;
    const toTargetZ = targetZ - unit.z;
    const toDist = Math.max(0.01, Math.hypot(toTargetX, toTargetZ));
    const dirX = toTargetX / toDist;
    const dirZ = toTargetZ / toDist;

    const targetHeading = Math.atan2(-dirX, -dirZ);
    let deltaAngle = targetHeading - unit.heading;
    while (deltaAngle > Math.PI) deltaAngle -= Math.PI * 2;
    while (deltaAngle < -Math.PI) deltaAngle += Math.PI * 2;
    unit.heading += Math.max(-2.6 * dt, Math.min(2.6 * dt, deltaAngle * 3.4 * dt));

    const fwdX = -Math.sin(unit.heading);
    const fwdZ = -Math.cos(unit.heading);
    const accel = isChasing ? 24 * diffScale : 10;
    unit.vx += (fwdX * desiredSpeedMs - unit.vx) * Math.min(1, dt * (accel / Math.max(10, desiredSpeedMs)));
    unit.vz += (fwdZ * desiredSpeedMs - unit.vz) * Math.min(1, dt * (accel / Math.max(10, desiredSpeedMs)));
    unit.x += unit.vx * dt;
    unit.z += unit.vz * dt;
    unit.speedKmh = Math.hypot(unit.vx, unit.vz) * 3.6;

    // Physical ram collision with player
    if (isChasing && dist < 3.6 && unit.ramCooldown <= 0) {
      const nx = (player.x - unit.x) / Math.max(0.1, dist);
      const nz = (player.z - unit.z) / Math.max(0.1, dist);
      const pushForce = unit.archetype === 'enforcer' ? 14 : 9.5;
      player.vx += nx * pushForce;
      player.vz += nz * pushForce;
      player.x += nx * (3.6 - dist);
      player.z += nz * (3.6 - dist);
      player.damage = Math.min(1, player.damage + (unit.archetype === 'enforcer' ? 0.06 : 0.035));
      // Enforcer/Interceptor PIT spin torque on rear quarter hits
      if (police.heatLevel >= 2 && (unit.pitCooldown ?? 0) <= 0 && player.speedKmh > 70) {
        player.spinTorque = Math.max(-2.2, Math.min(2.2, (player.spinTorque ?? 0) + (i % 2 === 0 ? 1.4 : -1.4)));
        unit.pitCooldown = 4.2;
      }
      unit.vx *= 0.45;
      unit.vz *= 0.45;
      unit.ramCooldown = 1.6;
      rammed = true;
      ramImpact = pushForce;
      addHeat(police, 8);
    }
  }

  // Overhead Pursuit Chopper at Heat 5 (or Heat 4 high pursuit)
  if (police.heatLevel >= 4 && (police.overallState === 'pursuit' || police.overallState === 'intercept')) {
    police.chopperActive = true;
    const prevAngle = Math.atan2((police.chopperZ ?? player.z) - player.z, (police.chopperX ?? player.x) - player.x);
    const orbitAngle = prevAngle + dt * 0.52;
    const targetCx = player.x + Math.cos(orbitAngle) * 28;
    const targetCz = player.z + Math.sin(orbitAngle) * 28;
    police.chopperX = (police.chopperX ?? targetCx) + (targetCx - (police.chopperX ?? targetCx)) * Math.min(1, dt * 2.5);
    police.chopperZ = (police.chopperZ ?? targetCz) + (targetCz - (police.chopperZ ?? targetCz)) * Math.min(1, dt * 2.5);
    police.chopperHeading = orbitAngle + Math.PI / 2;
  } else {
    police.chopperActive = false;
  }

  // Spike strips deployed ahead of player at Heat 3+
  const strips = (police.spikeStrips ??= []);
  if (police.heatLevel >= 3 && strips.length < 2 && police.pursuitTimer > 8 && player.speedKmh > 90) {
    const last = strips[strips.length - 1];
    if (!last || Math.hypot(last.x - player.x, last.z - player.z) > 160) {
      const fwdX = -Math.sin(player.heading);
      const fwdZ = -Math.cos(player.heading);
      strips.push({
        id: `spike-${Math.floor(police.pursuitTimer * 10)}`,
        x: player.x + fwdX * 135,
        z: player.z + fwdZ * 135,
        heading: player.heading,
        width: 11,
        active: true,
        triggered: false,
        ttl: 22,
      });
      police.lastCallout = 'Dispatch: Spike strip deployed ahead! Watch the shoulder.';
    }
  }
  for (let i = strips.length - 1; i >= 0; i--) {
    const st = strips[i];
    st.ttl -= dt;
    const d = Math.hypot(player.x - st.x, player.z - st.z);
    if (d < 55 && st.active && !st.triggered) spikeWarning = true;
    if (d < st.width * 0.52 && st.active && !st.triggered) {
      st.triggered = true;
      st.active = false;
      player.tirePunctureTimer = 6.5;
      player.spinTorque = (player.spinTorque ?? 0) + (Math.random() > 0.5 ? 1.15 : -1.15);
      spikeHit = true;
      police.lastCallout = 'Tire punctured by spike strip! Limping until seal engages.';
    }
    if (st.ttl <= 0 || d > 260) {
      strips.splice(i, 1);
    }
  }

  // Pursuit state machine transitions
  if (police.heatLevel > 0) {
    police.pursuitTimer += dt;
    police.pursuitBonusCash = Math.round(police.pursuitTimer * (45 + police.heatLevel * 35));

    if (anyCloseVisual) {
      police.cooldownProgress = Math.max(0, police.cooldownProgress - dt * (inCover ? 0.12 : 0.4));
      police.overallState = police.heatLevel >= 3 ? 'intercept' : 'pursuit';
      police.lastCallout = STATE_CALLOUTS[police.overallState];
    } else if (closestDist > 120 || inCover) {
      police.overallState = police.cooldownProgress > 0.25 ? 'cooldown' : 'lost';
      const coverBonus = inCover ? 1.75 : 1.0;
      police.cooldownProgress = Math.min(1, police.cooldownProgress + dt * Math.max(0.06, (0.14 - police.heatLevel * 0.01)) * coverBonus);
      police.lastCallout = inCover ? 'Out of line of sight in cover. Cooldown accelerated.' : STATE_CALLOUTS[police.overallState];

      if (police.cooldownProgress >= 1) {
        escaped = true;
        escapeBonusCash = Math.max(1200, police.pursuitBonusCash);
        police.escapesCount += 1;
        police.heatLevel = 0;
        police.heatPoints = 0;
        police.cooldownProgress = 0;
        police.bustedProgress = 0;
        police.pursuitTimer = 0;
        police.pursuitBonusCash = 0;
        police.overallState = 'patrol';
        police.lastCallout = `Pursuit evaded! +$${escapeBonusCash.toLocaleString()} escape bonus.`;
      }
    } else {
      police.overallState = 'search';
      police.lastCallout = STATE_CALLOUTS.search;
    }

    // Busted check when pinned at low speed next to police
    if (anyVeryClose && player.speedKmh < 24) {
      police.bustedProgress = Math.min(1, police.bustedProgress + dt * (0.28 + police.heatLevel * 0.04));
      if (police.bustedProgress >= 1) {
        busted = true;
        police.bustsCount += 1;
        police.heatLevel = 0;
        police.heatPoints = 0;
        police.bustedProgress = 0;
        police.cooldownProgress = 0;
        police.pursuitTimer = 0;
        police.pursuitBonusCash = 0;
        police.overallState = 'patrol';
        police.lastCallout = 'Busted! Vehicle towed to impound.';
      }
    } else {
      police.bustedProgress = Math.max(0, police.bustedProgress - dt * 0.35);
    }

    // Escape probability indicator (0..100)
    const distFactor = Math.min(1, Math.max(0, (closestDist - 25) / 140));
    const speedFactor = Math.min(1, player.speedKmh / 240);
    police.escapeProbability = Math.round(
      Math.max(5, Math.min(99, (distFactor * 60 + speedFactor * 35 + police.cooldownProgress * 30) - police.heatLevel * 5)),
    );
  } else {
    police.overallState = 'patrol';
    police.escapeProbability = 100;
    police.bustedProgress = 0;
    police.cooldownProgress = 0;
  }

  return { busted, escaped, rammed, ramImpact, escapeBonusCash, spikeHit, spikeWarning };
}
