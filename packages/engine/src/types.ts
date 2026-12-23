/** All lengths are millimetres. See packages/engine/README.md for the coordinate system. */

export type ParamType = 'int' | 'enum' | 'bool';
export type ParamValue = number | string | boolean;
export type Params = Record<string, ParamValue>;

export interface ParamDef {
  key: string;
  type: ParamType;
  default: ParamValue;
  /** int only */
  min?: number;
  /** int only */
  max?: number;
  /** int only: UI increment (slider / stepper). Not a validation constraint. */
  step?: number;
  /** enum only */
  options?: ParamValue[];
  unit?: string;
  /** i18n key of the label */
  labelKey: string;
  /** UI step (wizard page) this parameter belongs to, e.g. "size" */
  uiStep: string;
  customerVisible: boolean;
  /** true = assumed value, not yet confirmed by Dafna production */
  unconfirmed: boolean;
  note?: string;
  /** UI hint: "swatch" = material swatches, "presetCards" = illustrated preset cards */
  control?: 'swatch' | 'presetCards';
  /** enum of material ids: catalog kinds allowed for this parameter */
  materialKinds?: MaterialKind[];
  /** 1-based section number this parameter applies to (UI hides it if there are fewer sections) */
  appliesToSection?: number;
  /**
   * int only (D-7): the standard sizes a customer may choose. Staff keep the full min..max
   * range; the API rejects a customer application with any other value (NON_STANDARD_SIZE).
   */
  customerValues?: number[];
}

export interface TemplateConstant {
  value: number | string;
  unit?: string;
  unconfirmed: boolean;
  note?: string;
}

export interface ConstructionRule {
  id: string;
  unconfirmed: boolean;
  note: string;
}

export interface Template {
  templateId: string;
  templateVersion: string;
  productType: string;
  generator: string;
  units: 'mm';
  parameters: ParamDef[];
  constants: Record<string, TemplateConstant>;
  constructionRules: ConstructionRule[];
  /** ADR-025: a model of a family, read from Dafna's Bazis files (generator bazis-model-v1) */
  bazis?: BazisModel;
}

/** ADR-025: one hardware line of a Bazis model: a catalogue item and how many. */
export interface BazisHardware {
  ref: string;
  qty: number;
}

/** ADR-025: one size of a Bazis model: the file's parts exactly (tools/bazis/import_family.py). */
export interface BazisSize {
  /** "W x H x D" in mm, e.g. "1200x750x600" (the `size` parameter's option) */
  id: string;
  /** the Bazis file it was read from */
  file: string;
  widthMm: number;
  heightMm: number;
  depthMm: number;
  panels: Panel[];
  /** catalogue items (hinges, slides, feet, handles, connectors, …) */
  hardware: BazisHardware[];
  /** the Bazis items behind `hardware`, as named in the file (each place counted once) */
  bazisHardware: { name: string; count: number }[];
  /** Bazis items not counted (screws that come with the slides) */
  ignored: { name: string; count: number }[];
  slideLengthsMm?: number[];
  /** changes on top of the file (the founder's decisions) */
  notes?: string[];
}

/**
 * Founder 2026-12-01: where a collection model stretches along one axis - a plane at `at` (share
 * of the drawn size along that axis) takes `share` of the change. A board crossing the plane
 * grows, a board past it moves; a board's thickness never changes.
 */
export interface StretchPlane {
  at: number;
  share: number;
}

/** Founder 2026-12-01: how a collection model's other sizes are computed from its drawn ones. */
export interface BazisParamSpec {
  x: StretchPlane[];
  y: StretchPlane[];
  z: StretchPlane[];
  /** shelves spread evenly between the bottom and the top (their count may be a choice) */
  shelfGroup?: string[];
  /** the drawers' count is a choice: the fronts share the drawn front zone evenly */
  drawers?: { perDrawer: Record<string, number> };
  /**
   * founder 2026-12-04 (bazis-param-v3): from this width on a cabinet gets one dividing post in
   * the middle, from the bottom to the top; the shelves it crosses are split in two (4.0.0: 80 cm;
   * 5.0.0, bazis-param-v4: 90 cm, the post inside behind the doors)
   */
  post?: { fromWidthMm: number };
  /** bazis-param-v3: a single door wider than this is split into two leaves */
  doorMaxMm?: number;
  /**
   * bazis-param-v3: the open shelves above a board (the office's open top) spread evenly up to
   * the top, one per `pitchMm` of height (the drawn height gives the drawn count)
   */
  openShelves?: { above: string; ids: string[]; pitchMm: number };
  /**
   * founder 2026-12-05 (bazis-param-v4): each compartment's fill is the customer's choice
   * (params interior1, interior2: 'long_hang' | 'short_hang' | 'shelves'). A compartment keeping
   * its drawn fill keeps its drawn boards; another fill is laid out from the model's own shelves.
   */
  interior?: BazisInteriorSpec;
  /**
   * CYBER (founder 2026-12-21, bazis-param-v6): the shelf count of a height zone is a choice
   * (the office's shelves behind the doors / in the open part). The zone runs from the upper face
   * of `from` to the lower face of `to` (board ids, or 'bottom' / 'top'); its drawn shelves `ids`
   * make the columns (one per drawn x extent). A column with another count gets that many copies
   * of its drawn shelf, spread evenly; the drawn count keeps the drawn boards.
   */
  zones?: BazisShelfZone[];
  /**
   * ADR-042: an electric height-adjustable desk. `height` is only the height it is shown at: the
   * frame moves over this whole range at the customer's, the parts and the price are the same.
   */
  lift?: { minMm: number; maxMm: number };
}

export interface BazisShelfZone {
  /** the parameter holding the count (the same count in every column of the zone) */
  key: string;
  from: string;
  to: string;
  ids: string[];
}

export interface BazisInteriorSpec {
  /** the drawn fill of each compartment, left to right (one value: every compartment) */
  drawn: InteriorPreset[];
  /** the hat shelf's top this far under the top's lower face (the garderob draws 250) */
  hatGapMm: number;
  /** a hanging compartment's bottom shelf: its top this far over the bottom (drawn 266) */
  bottomShelfMm: number;
  /** short clothes: the shelves under the hanging zone, one per this much height */
  pitchMm: number;
  /**
   * founder 2026-12-05 ("veshalkalar ... razmerga qarab"): the hanger follows the depth - below
   * `rail.fromDepthMm` a pull-out hanger, the longest of these that fits the shelf (40 / 45 / 50
   * cm deep); from it a rail across the compartment on two holders (55 / 60 cm)
   */
  pullOuts: { lengthMm: number; ref: string }[];
  rail: { fromDepthMm: number; ref: string; holder: string };
  /** the drawn shelf a hat shelf copies (its name, e.g. "подшляпник"); default a fixed one */
  hatShelf?: string;
}

/** ADR-025: a family's model: a fixed construction, its sizes as Dafna drew them. */
export interface BazisModel {
  family: string;
  names: Record<string, string>;
  /** the folder of the Bazis files */
  source: string;
  sizes: BazisSize[];
  /** founder 2026-12-01 (bazis-param-v1): the drawn sizes are prototypes of computed ones */
  param?: BazisParamSpec;
}

export type MaterialKind = 'ldsp' | 'hdf' | 'mdf' | 'metal';

export interface Material {
  id: string;
  kind: MaterialKind;
  /** i18n key of the decor name */
  decorName: string;
  thicknessMm: number;
  colorHex: string;
  /** supplier decor code, e.g. "EGGER U727 ST9" (catalog 1.0.0+; production / Bazis export) */
  code?: string;
  /** customer swatch grouping: plain colours vs wood decors (catalog 1.0.0+) */
  group?: 'plain' | 'wood';
  /** null until real decor textures exist */
  textureUrl: string | null;
  /** ADR-042: the real size textureUrl shows (it repeats without a seam); the grain runs up it */
  textureSizeMm?: { widthMm: number; heightMm: number };
  /** false = staff-only (e.g. back panel HDF, legacy 18 mm board) */
  customerVisible: boolean;
  unconfirmed: boolean;
  note?: string;
}

export interface MaterialCatalog {
  catalogVersion: string;
  materials: Material[];
}

export type Severity = 'error' | 'warning';

export interface Issue {
  code: string;
  severity: Severity;
  paramKey?: string;
  /** i18n key, e.g. "issue.OUT_OF_RANGE" */
  messageKey: string;
  values: Record<string, number | string | boolean>;
}

export type PanelRole =
  | 'side'
  | 'top'
  | 'bottom'
  | 'partition'
  | 'back'
  | 'plinth'
  | 'door'
  | 'shelf'
  | 'drawer_front'
  | 'drawer_side'
  | 'drawer_back'
  | 'drawer_bottom'
  /** D-8 desk: the work top */
  | 'worktop'
  /** D-8 desk: LDSP side leg panel */
  | 'leg'
  /** D-8 desk: front / modesty panel between the legs */
  | 'modesty'
  /** D-8: metal frame member or castor (purchased part, not cut from board) */
  | 'frame';
export type DoorType = 'none' | 'single_left' | 'single_right' | 'double';
export type HingeSide = 'left' | 'right';
/**
 * full_overlay = hinged on an outer side panel; half_overlay = hinged on a partition;
 * inset (D-22) = the leaf sits inside its opening (vkladnoy).
 */
export type HingeMount = 'full_overlay' | 'half_overlay' | 'inset';

export type Vec3 = [number, number, number];

/**
 * Edge banding of one panel edge. Edge names are in the panel's LOCAL frame: front = +width
 * side (local +Z), back = -width side, left = -length end (local -X), right = +length end.
 * For top/bottom/sides/partitions/shelves the local front edge faces the customer (+Z).
 */
export interface EdgeBand {
  bandId: string | null;
  thicknessMm: number | null;
}

export interface PanelEdges {
  front: EdgeBand;
  back: EdgeBand;
  left: EdgeBand;
  right: EdgeBand;
}

export type GrainDirection = 'length' | 'width' | null;

/**
 * Machining operations — TYPED PLACEHOLDERS for a later Bazis / GibLab export. No operation is
 * generated yet; do not invent hole patterns without Dafna production data.
 */
export interface DrillingOperation {
  kind: 'drilling';
  /** which panel face: 'top' = local +Y, 'bottom' = local -Y, or an edge name */
  face: 'top' | 'bottom' | 'front' | 'back' | 'left' | 'right';
  /** position on that face, mm from the panel's local min corner */
  xMm: number;
  yMm: number;
  diameterMm: number;
  depthMm: number;
}

export interface GrooveOperation {
  kind: 'groove';
  face: 'top' | 'bottom';
  /** offset of the groove from the local back edge, mm */
  offsetMm: number;
  widthMm: number;
  depthMm: number;
}

export type Operation = DrillingOperation | GrooveOperation;

export type InteriorPreset =
  | 'empty'
  | 'shelves'
  | 'rail'
  | 'rail_shelf'
  | 'drawers_shelves'
  | 'rail_drawers'
  /** D-7 (GOST 13025.1-85): long clothes, rail top <= 1900, >= 1400 mm below, antresol above */
  | 'long_hang'
  /** D-7: short clothes, >= 900 mm below the rail, shelves under the hanging zone */
  | 'short_hang'
  /** D-7: drawers at the bottom, short clothes above */
  | 'short_hang_drawers'
  /**
   * D-14: a door only over the lower part (lowerDoorHeight), closed shelves behind it, a fixed
   * shelf at the door top, open book / A4 folder shelves above (GOST 13025.1-85 table 2)
   */
  | 'books_lower';

export interface ShelfSummary {
  /** panel id */
  id: string;
  /** y of the shelf's bottom face (mm, floor = 0) */
  yMm: number;
  /** removable (on pins), fixed (above drawers), top (above a rail) */
  kind: 'removable' | 'fixed' | 'top';
  lengthMm: number;
  depthMm: number;
}

export interface RailSummary {
  id: string;
  axisYMm: number;
  lengthMm: number;
  diameterMm: number;
  zMm: number;
}

export interface DrawerSummary {
  /** id prefix of the drawer's panels (…-front, …-side-left, …) */
  id: string;
  frontYMm: number;
  frontHeightMm: number;
  frontWidthMm: number;
  boxWidthMm: number;
  boxDepthMm: number;
  boxHeightMm: number;
}

/** Hanging rail — a part, not a board. position = centre of the rail axis (mm). */
export interface Rail {
  id: string;
  sectionIndex: number;
  lengthMm: number;
  diameterMm: number;
  position: Vec3;
  /**
   * founder 2026-12-05: 'z' = a pull-out hanger, front to back (MODEST); default 'x', a rail
   * across the section
   */
  axis?: 'x' | 'z';
}

/**
 * A rectangular board. In its local frame the board is centred at the origin with
 * length along local X, thickness along local Y and width along local Z (a board lying flat).
 * `position` is the board centre in product coordinates (mm); `rotation` is an Euler rotation
 * in degrees, order XYZ, from the local frame to product axes.
 */
/** an opening milled into the middle of an edge, its sides slanting in from openMm to innerMm */
export interface EdgeOpening {
  /** width at the edge / at its bottom, corner to corner before rounding */
  openMm: number;
  innerMm: number;
  depthMm: number;
  radiusMm: number;
}

export interface PanelContour {
  /** the four corners: rounded, or cut off by this much along both sides */
  cornerRadiusMm?: number;
  cornerCutMm?: number;
  /** the edge is rounded over (only the look: the CNC file holds the outline alone) */
  soft?: boolean;
  front?: EdgeOpening;
  back?: EdgeOpening;
}

export interface Panel {
  id: string;
  role: PanelRole;
  lengthMm: number;
  widthMm: number;
  thicknessMm: number;
  /** material id from the catalog */
  material: string;
  position: Vec3;
  rotation: Vec3;
  /** doors only: 0-based section index */
  sectionIndex?: number;
  /** doors only */
  hingeSide?: HingeSide;
  /** doors only: hinge mounting (data only, unconfirmed; for later hardware / export) */
  hingeMount?: HingeMount;
  /** production data (D-1b): edge banding per local edge */
  edges: PanelEdges;
  /** grain along the panel length / width; null = no grain (HDF) */
  grainDirection: GrainDirection;
  /** machining operations — always empty in D-1b (typed placeholder) */
  operations: Operation[];
  /** ADR-025: the part's name in Dafna's Bazis file (Bazis models only) */
  label?: string;
  /**
   * ADR-042: the board is milled to this shape on the CNC (contour.ts); length × width is the
   * blank it is cut from. Absent = a plain rectangle.
   */
  contour?: PanelContour;
}

export interface Section {
  /** 0-based, left to right */
  index: number;
  innerWidthMm: number;
  innerHeightMm: number;
  innerDepthMm: number;
  /** X of the section's left inner face */
  xStartMm: number;
  /** door type actually used for this section (preset/auto/override resolved) */
  doorType: DoorType;
  /** interior preset actually used ('auto' resolved by the template default rule) */
  preset: InteriorPreset;
  presetSource: 'auto' | 'chosen';
  shelves: ShelfSummary[];
  rails: RailSummary[];
  drawers: DrawerSummary[];
  /** rail axis to the top of what is below it; null without a rail */
  clearHangingHeightMm: number | null;
}

/** Overall and derived dimensions; staff mode shows the depth breakdown from these. */
export interface Dimensions {
  widthMm: number;
  heightMm: number;
  /** overall outer depth = back + carcass + door gap + door */
  depthMm: number;
  carcassHeightMm: number;
  carcassDepthMm: number;
  backThicknessMm: number;
  /** 0 when there are no doors */
  doorThicknessMm: number;
  /** 0 when there are no doors */
  doorGapFrontMm: number;
  plinthHeightMm: number;
}

export interface GenerateResult {
  panels: Panel[];
  /** hanging rails (non-panel parts) */
  rails: Rail[];
  sections: Section[];
  issues: Issue[];
  /** null when params have errors */
  dimensions: Dimensions | null;
  /**
   * ADR-025: the product's hardware as listed in its Bazis file (Bazis models only); the BOM
   * takes it as it is instead of counting hinges / slides by rule
   */
  hardware?: BazisHardware[];
}

export interface OrderDraftMaterials {
  corpus: Material | null;
  doors: Material | null;
  back: Material | null;
}

export interface OrderDraftDoor {
  sectionIndex: number;
  type: DoorType;
  /** panel ids of the leaves, left to right */
  leaves: string[];
}

export const ORDER_SCHEMA_VERSION = 'dafna-order/0.3-draft';
export const ORDER_SCHEMA_VERSION_02 = 'dafna-order/0.2-draft';
export const ORDER_SCHEMA_VERSION_01 = 'dafna-order/0.1-draft';
export const ORDER_SCHEMA_VERSION_D0 = 'dafna-order/0-draft';

/** Interior of one section in the order draft (D-1b). */
export interface OrderDraftInterior {
  sectionIndex: number;
  preset: InteriorPreset;
  presetSource: 'auto' | 'chosen';
  shelves: ShelfSummary[];
  rails: RailSummary[];
  drawers: DrawerSummary[];
  clearHangingHeightMm: number | null;
}

export interface OrderDraft {
  schemaVersion: typeof ORDER_SCHEMA_VERSION;
  productType: string;
  templateVersion: string;
  catalogVersion: string;
  params: Params;
  materials: OrderDraftMaterials;
  doors: OrderDraftDoor[];
  /** interior per section (0.2) */
  interior: OrderDraftInterior[];
  dimensions: Dimensions | null;
  /** panels incl. edges / grainDirection / operations (0.2) */
  panels: Panel[];
  /** hanging rails (0.2) */
  rails: Rail[];
  sections: Section[];
  issues: Issue[];
  generatedAt: string;
  /** set when the draft was produced by migrating an older schema */
  migratedFrom?: string;
}
