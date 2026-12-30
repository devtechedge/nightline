import { createInitialDragState, stepDragRace } from '@/lib/game/physics';
import { SeededRng } from '@/lib/game/rng';
import type { DragState, RaceEventDef } from '@/lib/game/types';

export interface DragMachineState {
  drag: DragState;
  startX: number;
  startZ: number;
  heading: number;
  opponentTime: number;
  raceDistanceM: number;
}

export interface DragStepOutput {
  state: DragMachineState;
  justLaunched: boolean;
  finished: boolean;
  won: boolean;
  opponentPos: { x: number; z: number; speedKmh: number };
}

export function createDragMachine(event: RaceEventDef, seed = 0x13579bdf): DragMachineState {
  const rng = new SeededRng((seed ^ event.startPos.x * 31 ^ event.startPos.z * 17) >>> 0);
  const opponentTime = Math.max(9.2, (event.targetTime ?? 11.8) + rng.signed() * 0.4);
  return {
    drag: createInitialDragState(),
    startX: event.startPos.x,
    startZ: event.startPos.z,
    heading: event.startHeading,
    opponentTime,
    raceDistanceM: 402.3,
  };
}

export function stepDragMachine(
  machine: DragMachineState,
  dt: number,
  throttle: number,
  rpmNorm: number,
  playerX: number,
  playerZ: number,
): DragStepOutput {
  const distM = Math.hypot(playerX - machine.startX, playerZ - machine.startZ);
  const prevPhase = machine.drag.phase;
  const nextDrag = stepDragRace(
    machine.drag,
    dt,
    throttle,
    rpmNorm,
    distM,
    machine.opponentTime,
    machine.raceDistanceM,
  );

  const fwdX = -Math.sin(machine.heading);
  const fwdZ = -Math.cos(machine.heading);
  const rightX = Math.cos(machine.heading);
  const rightZ = -Math.sin(machine.heading);

  const opponentPos = {
    x: machine.startX + rightX * 5.6 + fwdX * (nextDrag.opponentProgress * machine.raceDistanceM),
    z: machine.startZ + rightZ * 5.6 + fwdZ * (nextDrag.opponentProgress * machine.raceDistanceM),
    speedKmh: nextDrag.phase === 'launched' ? 210 + nextDrag.opponentProgress * 120 : 0,
  };

  const finished = nextDrag.phase === 'finished';
  const won = finished && (nextDrag.finishTime ?? 99) <= machine.opponentTime;
  return {
    state: { ...machine, drag: nextDrag },
    justLaunched: prevPhase !== nextDrag.phase && nextDrag.phase === 'launched',
    finished,
    won,
    opponentPos,
  };
}
