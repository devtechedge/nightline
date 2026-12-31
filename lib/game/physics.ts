export {
  createInitialPhysicsState,
  computeDraftFactor,
  getAssistTuning,
  stepVehiclePhysics,
  bankPendingDriftScore,
  createInitialDragState,
  stepDragRace,
  type AssistTuning,
  type ColliderAABB,
  type PhysicsStepOptions,
  type PhysicsStepResult,
} from '@/lib/game/physics/step';
export {
  evaluatePacejkaTire,
  pacejkaFormula,
  computeLoadSensitivity,
  computeHydroplaneFactor,
  type PacejkaTireParams,
  type TireStepInputs,
  type TireForceOutput,
} from '@/lib/game/physics/tireModel';
export {
  stepFourCornerSuspension,
  type SuspensionCornerOutput,
  type SuspensionInput,
} from '@/lib/game/physics/suspension';
export {
  resolveDrivetrainLayout,
  getTorqueCurve,
  stepDrivetrain,
  type DrivetrainLayout,
  type DrivetrainStepResult,
} from '@/lib/game/physics/drivetrain';
export {
  resolveOBBvsOBB,
  resolveOBBvsAABB,
  applyRigidBodyImpulse,
  applyCornerDamage,
  type VehicleOBB,
  type CollisionManifold,
} from '@/lib/game/physics/collision';
