// D-8 / ADR-029: every generator registered, whatever a bundler keeps of the rest
import './generators.js';
export type * from './types.js';
export {
  ORDER_SCHEMA_VERSION,
  ORDER_SCHEMA_VERSION_02,
  ORDER_SCHEMA_VERSION_01,
  ORDER_SCHEMA_VERSION_D0,
} from './types.js';
export {
  wardrobeTemplate,
  pedestalTemplate,
  deskTemplate,
  PRODUCT_TEMPLATES,
  defaultParams,
  getParamDef,
  getNumberConstant,
  listUnconfirmed,
  type UnconfirmedItem,
} from './template.js';
export {
  MATERIAL_MAP_V0_V1,
  allMaterials,
  catalogForTemplate,
  currentCatalog,
  materialsV1_1,
  materialsV1_2,
  materialsV1_3,
  materialsV1_4,
  materialsV1_5,
  getMaterial,
  materialsV0,
  materialsV1,
} from './catalog.js';
export { resolveParams, clampParam, type ResolvedParams } from './params.js';
export {
  generate,
  validate,
  computeLayout,
  autoSectionCount,
  distributeEvenly,
  maxSectionInnerWidth,
  SAME_AS_CORPUS,
  WARDROBE_GENERATOR,
  type WardrobeLayout,
  type DoorLeaf,
} from './wardrobe.js';
export { toOrderDraft, type OrderDraftOptions } from './order.js';
export {
  migrateParamsFromD0,
  migrateParamsFrom01,
  migrateParamsFrom02,
  migrateOrderDraft,
  mapMaterialsV0toV1,
  MATERIALS_CHANGED_IN,
  INTERIOR_CHANGED_IN,
  INTERIOR_MAP_07,
  type MigrationOptions,
} from './migrate.js';
export {
  planDoors,
  doorKindForLeaf,
  hingeSideFor,
  hingeMountFor,
  roundLeaves,
  type DoorPlan,
  type DoorPlanInput,
} from './doors.js';
export {
  INTERIOR_PRESETS,
  BOOK_GAP_GOST_MIN_MM,
  bookShelfBottoms,
  defaultPresetFor,
  evenShelfBottoms,
  planInterior,
  resolveInterior,
  type Ergonomics,
  slideLength,
  type InteriorConstants,
  type InteriorPlan,
  type SectionBox,
} from './interior.js';
export { interiorConstants } from './wardrobe.js';
export {
  CATALOG_ARCHIVE,
  REGENERABLE_SINCE,
  TEMPLATE_CATALOG,
  PRODUCT_ARCHIVE,
  TEMPLATE_ARCHIVE,
  regenerateApplication,
  type RegenerateFailure,
  type RegenerateOptions,
  type RegenerateResult,
} from './regenerate.js';
export { PEDESTAL_GENERATOR } from './pedestal.js';
export { DESK_GENERATOR } from './desk.js';
export { BAZIS_GENERATOR, bazisSize } from './bazisModel.js';
export { BAZIS_PARAM_GENERATOR, KASHEMIR_BOARD } from './bazisParam.js';
export {
  MAX_SIZE_VALUES,
  canReplace,
  collectionHardware,
  isReplaceable,
  type ReplaceItem,
  modelHardwareRefs,
  collectionOf,
  attachedFittings,
  type CollectionSettings,
} from './collections.js';
export { BAZIS_ARCHIVE } from './bazisArchive.js';
export { FAMILY_BOARDS, FAMILY_MODELS, currentTemplate } from './families.js';
export { registerGenerator, generatorFor, type ProductGenerator } from './registry.js';
export {
  boardPrice,
  brandItem,
  computeBom,
  computePrice,
  hardwareV1,
  hasOwnBoardPrice,
  hingeCount,
  hingesForDoor,
  doorWeightKg,
  isTrialPrice,
  priceListDemo,
  trialBoard,
  trialFitting,
  sheetCounts,
  sheetSizeOf,
  type BomLine,
  type ErpSync,
  OFFER_INFO_KEYS,
  type HeldPrice,
  type OfferInfo,
  type HardwareCatalog,
  type HardwareItem,
  type PriceList,
  type PriceService,
  type SheetPrice,
  type PriceResult,
  type PricedLine,
} from './bom.js';
export {
  NO_COST_SETTINGS,
  costOf,
  isTrialWork,
  priceSourceOf,
  workItems,
  type CostGroup,
  type CostLine,
  type CostResult,
  type CostSettings,
  type CostSource,
} from './cost.js';
export {
  ERP_PICK,
  costGoods,
  costPieces,
  erpPickId,
  type CostPick,
  type CostPiece,
  type PieceCost,
  type PieceLine,
} from './b2bCost.js';
export {
  B2B_HARDWARE,
  B2B_MODELS,
  MAX_B2B_DRAWERS,
  MAX_B2B_SECTIONS,
  MAX_B2B_SHELVES,
  b2bHardware,
  b2bModel,
  boardThickness,
  buildB2b,
  checkB2bPiece,
  newB2bPiece,
  type B2bBuilt,
  type B2bDoors,
  type B2bModel,
  type B2bNote,
  type B2bPiece,
  type B2bSection,
} from './b2bFurniture.js';
export { contourCorners, contourPoints, type ContourCorner, type ContourPoint } from './contour.js';
export {
  DEFAULT_KERF_MM,
  DEFAULT_SHEET,
  DEFAULT_TRIM_MM,
  nestBoards,
  nestOrder,
  nestParts,
  panelPart,
  grainAcross,
  type BoardSheets,
  type NestPart,
  type NestResult,
  type OrderBoard,
  type OrderPiece,
  type OrderSheets,
  type PlacedPart,
  type SheetSize,
} from './nesting.js';
export {
  countedAtDemo,
  priceOrder,
  type OrderItemInput,
  type OrderItemPrice,
  type OrderPrice,
} from './orderPrice.js';
export {
  applyCatalogExtension,
  catalogExtension,
  collectionDecors,
  decorThickness,
  isDecorBoard,
  ownDecors,
  ownValues,
  sizesWithin,
  extensionBrand,
  extensionHardware,
  hardwarePhoto,
  isOffList,
  FITTING_KINDS,
  isFittingKind,
  type FittingKind,
  kioskOptions,
  kioskParams,
  textureFor,
  toMaterial,
  EMPTY_EXTENSION,
  type CatalogExtension,
  type CustomHardware,
  type CustomMaterial,
  type MaterialTexture,
  type MaterialUsage,
} from './extension.js';
export { goodsMarkup, goodsPrice, type CustomGoods } from './goods.js';
export {
  FITTING_SHAPES,
  SLIDE_SECTION,
  fittingBox,
  fittingTriangles,
  modelFittings,
  placePoint,
  type Fitting,
  type FittingBox,
  type FittingMesh,
  type SlideSection,
} from './fittings.js';
export type { CollectionProject, ProjectFile } from './project.js';
