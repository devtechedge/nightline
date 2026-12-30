/**
 * Re-export barrel for modular procedural PBR texture generators under
 * `lib/game/textures/`.
 */
export { createSeededRand } from '@/lib/game/textures/cache';
export {
  createAsphaltTextures,
  createSidewalkTexture,
  createGarageFloorTexture,
  createLeafClusterTexture,
  createBarkTexture,
} from '@/lib/game/textures/roadAndEnv';
export {
  createBuildingFacadeTextures,
  createStorefrontTexture,
  createDayFacadeTextures,
  createDayStorefrontTexture,
} from '@/lib/game/textures/architecture';
export {
  createCarbonFiberTexture,
  createGrilleMeshTexture,
  createTireTreadTexture,
  createLicensePlateTexture,
  createLiveryTexture,
  createCarPanelBumpTexture,
} from '@/lib/game/textures/vehicleDetails';
export {
  createUnderglowTexture,
  createHeadlightPoolTexture,
  createSmokePuffTexture,
  createBillboardTexture,
  createContactShadowTexture,
  createLampHaloTexture,
  createLightShaftTexture,
  createBrandLogoTexture,
  createBrandWordmarkTexture,
} from '@/lib/game/textures/fxAndBranding';
