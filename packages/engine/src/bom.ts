import hardwareV1Json from '../catalog/hardware.v1.json' with { type: 'json' };
import priceListDemoJson from '../catalog/pricelist.demo.json' with { type: 'json' };
import { allMaterials, getMaterial } from './catalog.js';
import { collectionHardware } from './collections.js';
import { DEFAULT_SHEET, nestBoards, type SheetSize } from './nesting.js';
import type { GenerateResult, MaterialCatalog, Panel, Params, Template } from './types.js';

/**
 * D-9: bill of materials (BOM) and price. Pure functions on engine output:
 * - boards: m² per material (cut parts; metal frame members are purchased, not boards);
 * - edges: metres of edge band per band id (banded panel edges);
 * - hardware: hinges per door leaf (by leaf height), a pair of slides per drawer, rails per
 *   metre + 2 holders, castors, the lift frame; brands from the template params (hingeBrand,
 *   slideBrand -> hardware catalog brands).
 * Prices come from a versioned price list; until Dafna sends the real one the list is DEMO and
 * must not be shown to customers.
 */
export interface HardwareItem {
  id: string;
  kind: string;
  brand: string;
  nameKey: string;
  softClose: boolean;
  unit: 'pcs' | 'pair' | 'm';
  unconfirmed: boolean;
  note?: string;
  /** D-28: model as the office calls it (e.g. "Master 18 mm") */
  model?: string;
  /** D-28: the article's name in Dafna's 1C stock report */
  erpName?: string;
  /** D-28: cost of one unit in USD (Dafna's stock report) */
  costUsd?: number;
  /**
   * D-28: kiosk = offered to customers or counted in the BOM; production = the office's list
   * only (connectors, screws, …); legacy = kept for applications made before (Strax, Hettich)
   */
  use?: 'kiosk' | 'production' | 'legacy';
  /** D-28: slides only - side-mounted (ball bearing) or hidden under the drawer */
  slideMount?: 'side' | 'under';
}

export interface HardwareCatalog {
  hardwareVersion: string;
  items: HardwareItem[];
  brands: Record<string, Record<string, string>>;
  hingeRule: { maxDoorHeightMm: number; count: number }[];
  /** D-15: hinges by door weight (kg); the larger of both rules wins */
  hingeWeightRule?: { maxDoorWeightKg: number; count: number }[];
  /** D-15: leaves wider than this get one more hinge */
  hingeExtraAboveWidthMm?: number;
  /** D-15: board density by material kind, kg/m3 (door weight) */
  boardDensityKgM3?: Record<string, number>;
  /** D-28: hinge brand -> hinge item per mounting (full_overlay / half_overlay / inset) */
  hingeByMount?: Record<string, Record<string, string>>;
  /** D-28: hinge brand -> its mounting plate (one per hinge) */
  hingePlate?: Record<string, string>;
  /** D-28: slide brand -> parts added once per drawer (e.g. the left and right locks) */
  slideExtras?: Record<string, string[]>;
  hardwareNote?: string;
}

/** D-19: a board priced per sheet (from the supplier API or typed by the manager). */
export interface SheetPrice {
  /** price of one whole sheet */
  price: number;
  lengthMm: number;
  widthMm: number;
}

/**
 * D-20: a priced service the manager adds (cutting, drilling, delivery, …):
 * m2 = per m² of board, edge_m = per metre of edge band, product = per product (order),
 * pct = % of all other costs. `products` empty = every product.
 */
export interface PriceService {
  id: string;
  name: string;
  /**
   * m2 = board area, edge_m = edge band metres, product = once, pct = % of the costs;
   * D-29: manual_m = per metre entered by hand for the order (the oval edge of a curved part),
   * never counted automatically
   */
  basis: 'm2' | 'edge_m' | 'product' | 'pct' | 'manual_m';
  products: string[];
  price: number;
}

/** ADR-060: the lines under the B2B offer */
export const OFFER_INFO_KEYS = ['phone', 'address', 'payment', 'delivery', 'note'] as const;
export type OfferInfo = Partial<Record<(typeof OFFER_INFO_KEYS)[number], string>>;

export interface PriceList {
  priceListVersion: string;
  currency: string;
  demo: boolean;
  /** D-19: per sheet, by material id; wins over every per-m² price below */
  boardSheets?: Record<string, SheetPrice>;
  boardPerM2: Record<string, number>;
  boardPerM2ByThickness: Record<string, number>;
  boardPerM2ById: Record<string, number>;
  edgePerM: number;
  hardware: Record<string, number>;
  laborPerM2: number;
  /** D-19: assembly (yig'ish) per product, by product type (wardrobe / pedestal / desk) */
  assembly?: Record<string, number>;
  /** D-20: services added by the manager */
  services?: PriceService[];
  /** D-20: our material / hardware id -> its ERP article (the ERP price sync matches on it) */
  erpCodes?: Record<string, string>;
  /**
   * ADR-045: our id -> the key (Ref_Key) of the exact 1C item it is linked to. 1C repeats an article
   * (5981 BS is seven boards of different size and price), so the article alone cannot name one
   */
  erpKeys?: Record<string, string>;
  /**
   * D-32: the manager's group of each top 1C item kind (its key): material / hardware / other;
   * a kind not listed takes the default group of its name (apps/web/server/erp1c.ts)
   */
  erpKindGroups?: Record<string, 'material' | 'hardware' | 'other'>;
  /**
   * so'm for one US dollar, typed by the office: 1C's dollar prices are turned with it. Absent = not
   * said, and no dollar price is taken (ADR-060). The demo list's own rate made its hardware prices (D-28)
   */
  usdRate?: number;
  /**
   * ADR-060: prices a person confirmed, by id: a real price may equal the trial figure of the demo
   * list. It holds for that price only
   */
  confirmed?: Record<string, number>;
  /**
   * ADR-060 update: trial prices given to parts nobody has a price of, by id. It is a trial one only
   * while the list still holds this very figure and nobody confirmed it
   */
  trial?: Record<string, number>;
  /** ADR-060: what the B2B offer says of Dafna, as the office typed it; empty lines are left out */
  offerInfo?: OfferInfo;
  /** boards by area: m² x wasteFactor (the offcuts the product leaves) */
  wasteFactor: number;
  /**
   * D-48: how a board is charged - "area" (m² x wasteFactor, the default) or "sheets" (the whole
   * sheets the product's raskroy takes; nesting.ts)
   */
  boardBilling?: 'area' | 'sheets';
  markupPct: number;
  /** what B2B adds to the cost for its customers, %; absent = the office has not said it (ADR-048) */
  b2bMarkupPct?: number;
  /** ADR-058: a finished good's own %, by its id; it replaces both general ones for that good */
  goodsMarkupPct?: Record<string, number>;
  roundTo: number;
  /** founder 2026-12-01: the last automatic refresh from 1C (daily); absent = never ran */
  erpSync?: ErpSync;
}

/** ADR-045: a 1C price that waits for the manager: ours stays until it is accepted */
export interface HeldPrice {
  /** board / hardware id, or the edge band's key */
  id: string;
  /** our price (a board: one sheet), 0 = none yet */
  from: number;
  /** the 1C price in the same unit */
  to: number;
  /** a board: the sheet size the new price is for */
  sheet?: { lengthMm: number; widthMm: number };
}

/** What the daily 1C refresh did: when (Tashkent time) and per item id what it found. */
export interface ErpSync {
  at: string;
  /** prices taken from 1C */
  updated: number;
  /** ids whose 1C article was not found, had no price, or a currency not in so'm */
  notFound: string[];
  noPrice: string[];
  currency: string[];
  /** ADR-045: ids linked by an article several 1C items share: the manager picks the item */
  ambiguous?: string[];
  /** ADR-045: prices too far from ours to be taken by themselves; the manager accepts them */
  held?: HeldPrice[];
  /** 1C did not answer: nothing changed */
  failed?: boolean;
}

export const hardwareV1 = hardwareV1Json as HardwareCatalog;
export const priceListDemo = priceListDemoJson as PriceList;

export interface BomLine {
  kind: 'board' | 'edge' | 'hardware';
  /** material id, edge band id or hardware item id */
  ref: string;
  qty: number;
  unit: 'm2' | 'm' | 'pcs' | 'pair';
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** D-28: the hardware item behind a brand option (hingeBrand / slideBrand value). */
export function brandItem(
  kind: string,
  key: string,
  hw: HardwareCatalog = hardwareV1,
): HardwareItem | undefined {
  const id = hw.brands[kind]?.[key];
  return id ? hw.items.find((i) => i.id === id) : undefined;
}

/** Hinges for one door leaf of the given height. */
export function hingeCount(heightMm: number, hw: HardwareCatalog = hardwareV1): number {
  const rule = hw.hingeRule.find((r) => heightMm <= r.maxDoorHeightMm);
  return rule ? rule.count : (hw.hingeRule.at(-1)?.count ?? 2) + 1;
}

/** D-15: weight of a door leaf from its size and board (kg). */
export function doorWeightKg(p: Panel, hw: HardwareCatalog = hardwareV1): number {
  const kind = getMaterial(allMaterials, p.material)?.kind ?? 'ldsp';
  const density = hw.boardDensityKgM3?.[kind] ?? 700;
  return (p.lengthMm * p.widthMm * p.thicknessMm * density) / 1e9;
}

/**
 * D-15: hinges for one door leaf: the larger of the height rule and the weight rule, one more
 * if the leaf is wider than hingeExtraAboveWidthMm. A front board's height is its panel width.
 */
export function hingesForDoor(p: Panel, hw: HardwareCatalog = hardwareV1): number {
  const byHeight = hingeCount(p.widthMm, hw);
  const rule = hw.hingeWeightRule;
  if (!rule || rule.length === 0) return byHeight;
  const kg = doorWeightKg(p, hw);
  const byWeight =
    rule.find((r) => kg <= r.maxDoorWeightKg)?.count ?? (rule.at(-1)?.count ?? 2) + 1;
  const extra =
    hw.hingeExtraAboveWidthMm !== undefined && p.lengthMm > hw.hingeExtraAboveWidthMm ? 1 : 0;
  return Math.max(byHeight, byWeight) + extra;
}

export function computeBom(
  template: Template,
  params: Params,
  result: GenerateResult,
  hw: HardwareCatalog = hardwareV1,
): BomLine[] {
  const boards = new Map<string, number>();
  const edges = new Map<string, number>();
  const hardware = new Map<string, number>();
  const addHw = (id: string | undefined, n: number) => {
    if (id && n > 0) hardware.set(id, (hardware.get(id) ?? 0) + n);
  };

  for (const p of result.panels) {
    if (p.role === 'frame') continue; // purchased metal parts (castors, lift frame)
    boards.set(p.material, (boards.get(p.material) ?? 0) + (p.lengthMm * p.widthMm) / 1e6);
    const along = { front: p.lengthMm, back: p.lengthMm, left: p.widthMm, right: p.widthMm };
    for (const side of ['front', 'back', 'left', 'right'] as const) {
      const band = p.edges[side].bandId;
      if (band) edges.set(band, (edges.get(band) ?? 0) + along[side] / 1000);
    }
  }

  if (result.hardware) {
    // ADR-025: a Bazis model lists its hardware (as in Dafna's file); nothing is counted by rule.
    // D-28: connectors, screws, dowels and shelf pins (use "production") are the office's list
    // only - not in the BOM or the price, as for every other product (GenerateResult.hardware
    // still lists them)
    // founder 2026-12-01: with the collection's replacements (the manager page's choice)
    for (const h of collectionHardware(template, result.hardware))
      if (hw.items.find((i) => i.id === h.ref)?.use !== 'production') addHw(h.ref, h.qty);
  } else {
    ruleHardware(template, params, result, hw, addHw, hardware);
  }

  const unitOf = (id: string): BomLine['unit'] => hw.items.find((i) => i.id === id)?.unit ?? 'pcs';
  return [
    ...[...boards].map(([ref, qty]) => ({
      kind: 'board' as const,
      ref,
      qty: r3(qty),
      unit: 'm2' as const,
    })),
    ...[...edges].map(([ref, qty]) => ({
      kind: 'edge' as const,
      ref,
      qty: r3(qty),
      unit: 'm' as const,
    })),
    ...[...hardware].map(([ref, qty]) => ({
      kind: 'hardware' as const,
      ref,
      qty,
      unit: unitOf(ref),
    })),
  ];
}

/** Hinges, slides, rails, castors and the lift frame counted by rule (every product before ADR-025). */
function ruleHardware(
  template: Template,
  params: Params,
  result: GenerateResult,
  hw: HardwareCatalog,
  addHw: (id: string | undefined, n: number) => void,
  hardware: Map<string, number>,
): void {
  const brand = (kind: string, key: string) =>
    hw.brands[kind]?.[String(params[key] ?? 'strax')] ?? hw.brands[kind]?.strax;
  // doors: hinges per leaf (a leaf's height is its panel width: front-plane boards)
  const hingeKey = String(params.hingeBrand ?? 'strax');
  const byMount = hw.hingeByMount?.[hingeKey];
  for (const d of result.panels.filter((p) => p.role === 'door')) {
    const n = hingesForDoor(d, hw);
    // D-28: the hinge model follows the leaf's mounting (0 / 8 / 18 mm), one plate per hinge
    addHw(
      byMount
        ? (byMount[d.hingeMount ?? 'full_overlay'] ?? byMount.full_overlay)
        : brand('hinge', 'hingeBrand'),
      n,
    );
    addHw(hw.hingePlate?.[hingeKey], n);
  }
  const drawers = result.panels.filter((p) => p.role === 'drawer_front').length;
  addHw(brand('slide', 'slideBrand'), drawers);
  for (const extra of hw.slideExtras?.[String(params.slideBrand ?? '')] ?? [])
    addHw(extra, drawers);
  const railM = result.rails.reduce((m, r) => m + r.lengthMm / 1000, 0);
  if (railM > 0) {
    hardware.set('rail_oval_25', r3(railM));
    addHw('rail_holder', 2 * result.rails.length);
  }
  addHw('castor_standard', result.panels.filter((p) => p.id.startsWith('castor-')).length);
  if (template.templateId === 'desk' && params.legs === 'metal_lift') addHw('lift_frame_2leg', 1);
}

export interface PricedLine extends BomLine {
  unitPrice: number;
  cost: number;
  /** D-48: boards charged by the sheet - the whole sheets taken (unitPrice = one sheet) */
  sheets?: number;
}

export interface PriceResult {
  priceListVersion: string;
  currency: string;
  demo: boolean;
  lines: PricedLine[];
  boards: number;
  edges: number;
  hardware: number;
  labor: number;
  /** D-19: assembly of the product */
  assembly: number;
  /** D-20: each service that applies to this product, and their sum */
  services: { id: string; name: string; cost: number }[];
  servicesTotal: number;
  subtotal: number;
  markup: number;
  total: number;
  /** BOM refs without a price in the list (counted as 0; the UI shows them) */
  missing: string[];
  /**
   * ADR-045: refs of a saved (not demo) list the total is not to be trusted for: `missing`, and
   * the boards nobody priced, for which the demo price of their kind was taken
   */
  unpriced: string[];
}

/** a board has its own price (a sheet price or a per-m² price), not the demo one of its kind */
export const hasOwnBoardPrice = (id: string, list: PriceList): boolean =>
  (list.boardSheets?.[id]?.price ?? 0) > 0 || list.boardPerM2ById[id] !== undefined;

export function boardPrice(
  id: string,
  catalog: MaterialCatalog,
  list: PriceList,
): number | undefined {
  const sheet = list.boardSheets?.[id];
  if (sheet && sheet.price > 0 && sheet.lengthMm > 0 && sheet.widthMm > 0)
    return sheet.price / ((sheet.lengthMm * sheet.widthMm) / 1e6);
  if (list.boardPerM2ById[id] !== undefined) return list.boardPerM2ById[id];
  const m = getMaterial(catalog, id);
  if (!m) return undefined;
  return list.boardPerM2ByThickness[String(m.thicknessMm)] ?? list.boardPerM2[m.kind];
}

/** ADR-060 update: this price of the list is a trial one given to the part (trialFitting, trialBoard) */
export const isTrialPrice = (id: string, price: number, list: PriceList): boolean =>
  price > 0 && list.trial?.[id] === price && list.confirmed?.[id] !== price;

/** a trial price for a fitting nobody has a price of: the demo list's middle one of its kind */
export function trialFitting(kind: string): number {
  const known = hardwareV1.items
    // a push latch is listed as a handle and costs several
    .filter((i) => i.kind === kind && i.use !== 'production' && !i.id.startsWith('push_'))
    .map((i) => priceListDemo.hardware[i.id] ?? 0)
    .filter((p) => p > 0)
    .sort((a, b) => a - b);
  return known[Math.floor(known.length / 2)] ?? (kind === 'tube' ? 30_000 : 20_000);
}

/** the same for a board, by the sheet: the demo list's m² price of its kind and thickness */
export function trialBoard(
  board: { kind: string; thicknessMm: number },
  sheet: { lengthMm: number; widthMm: number },
): number {
  const perM2 =
    priceListDemo.boardPerM2ByThickness[String(board.thicknessMm)] ??
    priceListDemo.boardPerM2[board.kind] ??
    priceListDemo.boardPerM2.ldsp!;
  return Math.round((perM2 * sheet.lengthMm * sheet.widthMm) / 1e9) * 1000;
}

/** D-48: a board's sheet: the manager's sheet size, else Dafna's usual 2800 x 2070 */
export function sheetSizeOf(id: string, list: PriceList): SheetSize {
  const s = list.boardSheets?.[id];
  return s && s.lengthMm > 0 && s.widthMm > 0
    ? { lengthMm: s.lengthMm, widthMm: s.widthMm }
    : DEFAULT_SHEET;
}

/** D-48: whole sheets per board material of a generated product (its raskroy) */
export function sheetCounts(
  result: Pick<GenerateResult, 'panels'>,
  list: PriceList,
  catalog: MaterialCatalog = allMaterials,
): Record<string, number> {
  return Object.fromEntries(
    nestBoards(result, (id) => sheetSizeOf(id, list), catalog).map((b) => [
      b.material,
      b.nest.sheets.length,
    ]),
  );
}

export function computePrice(
  bom: BomLine[],
  catalog: MaterialCatalog,
  list: PriceList = priceListDemo,
  /** D-19: the product type, for its assembly price */
  productType?: string,
  /** D-48: whole sheets per board (sheetCounts); used when the list bills boards by the sheet */
  sheets?: Record<string, number>,
): PriceResult {
  const missing: string[] = [];
  const lines: PricedLine[] = bom.map((l) => {
    if (l.kind === 'board' && list.boardBilling === 'sheets' && sheets?.[l.ref] !== undefined) {
      const perM2 = boardPrice(l.ref, catalog, list);
      if (perM2 === undefined) missing.push(l.ref);
      const size = sheetSizeOf(l.ref, list);
      const sheetPrice =
        list.boardSheets?.[l.ref]?.price || ((perM2 ?? 0) * size.lengthMm * size.widthMm) / 1e6;
      const n = sheets[l.ref]!;
      return {
        ...l,
        sheets: n,
        unitPrice: Math.round(sheetPrice),
        cost: Math.round(n * sheetPrice),
      };
    }
    const unitPrice =
      l.kind === 'board'
        ? boardPrice(l.ref, catalog, list)
        : l.kind === 'edge'
          ? list.edgePerM
          : list.hardware[l.ref];
    // ADR-045 update 4: an emptied field is 0, which is no price of a hinge or of the edge band
    if (unitPrice === undefined || (l.kind !== 'board' && unitPrice <= 0)) missing.push(l.ref);
    const qty = l.kind === 'board' ? l.qty * list.wasteFactor : l.qty;
    return {
      ...l,
      unitPrice: Math.round(unitPrice ?? 0),
      cost: Math.round(qty * (unitPrice ?? 0)),
    };
  });
  const sum = (k: BomLine['kind']) =>
    lines.filter((l) => l.kind === k).reduce((s, l) => s + l.cost, 0);
  const area = bom.filter((l) => l.kind === 'board').reduce((s, l) => s + l.qty, 0);
  const boards = sum('board');
  const edges = sum('edge');
  const hardware = sum('hardware');
  const labor = Math.round(area * list.laborPerM2);
  const assembly = productType ? (list.assembly?.[productType] ?? 0) : 0;
  const edgeM = bom.filter((l) => l.kind === 'edge').reduce((s, l) => s + l.qty, 0);
  const applies = (sv: PriceService) =>
    sv.products.length === 0 || (productType !== undefined && sv.products.includes(productType));
  const services: PriceResult['services'] = [];
  // D-29: a per-metre service entered by hand is not counted automatically
  for (const sv of (list.services ?? []).filter(
    (x) => applies(x) && x.basis !== 'pct' && x.basis !== 'manual_m',
  )) {
    const qty = sv.basis === 'm2' ? area : sv.basis === 'edge_m' ? edgeM : 1;
    services.push({ id: sv.id, name: sv.name, cost: Math.round(qty * sv.price) });
  }
  const base =
    boards + edges + hardware + labor + assembly + services.reduce((s, x) => s + x.cost, 0);
  for (const sv of (list.services ?? []).filter((x) => applies(x) && x.basis === 'pct'))
    services.push({ id: sv.id, name: sv.name, cost: Math.round((base * sv.price) / 100) });
  const servicesTotal = services.reduce((s, x) => s + x.cost, 0);
  const subtotal = boards + edges + hardware + labor + assembly + servicesTotal;
  const markup = Math.round((subtotal * list.markupPct) / 100);
  const total = Math.round((subtotal + markup) / list.roundTo) * list.roundTo;
  return {
    priceListVersion: list.priceListVersion,
    currency: list.currency,
    demo: list.demo,
    lines,
    boards,
    edges,
    hardware,
    labor,
    assembly,
    services,
    servicesTotal,
    subtotal,
    markup,
    total,
    missing,
    unpriced: list.demo
      ? []
      : bom
          .filter(
            (l) =>
              missing.includes(l.ref) || (l.kind === 'board' && !hasOwnBoardPrice(l.ref, list)),
          )
          .map((l) => l.ref),
  };
}
