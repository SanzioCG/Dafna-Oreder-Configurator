import {
  hardwareV1,
  hasOwnBoardPrice,
  isTrialPrice,
  priceListDemo,
  type BomLine,
  type HardwareCatalog,
  type PriceList,
  type PriceResult,
  type PriceService,
} from './bom.js';

/**
 * ADR-048: the cost (tannarx) of a product for the B2B staff, item by item. It is the
 * configurator's own calculation (computePrice) before the profit %, so both always agree; on top
 * of it the office switches items off and adds B2B's own ones (CostSettings), without a release.
 */

/** the edge band's id in the price list's 1C links (one edge band price today) */
const EDGE_BAND = 'edge_band';

/** demo-list figures given by the founder (ADR-042: the lifting frame), so no trial prices */
const FOUNDER_PRICES: ReadonlySet<string> = new Set(['lift_frame_2leg']);

/** `goods` = a bought-in thing (b2bCost.ts) */
export type CostGroup = 'board' | 'edge' | 'hardware' | 'work' | 'goods';

/**
 * Where a price comes from: `erp` = linked to 1C and 1C answered; `entered` = typed by the office;
 * `demo` = a trial figure nobody confirmed; `none` = no price at all (counted as 0)
 */
/** `site` = what the shop dafna.uz sells it for */
export type CostSource = 'erp' | 'entered' | 'site' | 'demo' | 'none';

export interface CostSettings {
  /** cost items switched off (CostLine.item) */
  off: string[];
  /** B2B's own items; the configurator's price does not know them */
  extra: PriceService[];
}
export const NO_COST_SETTINGS: CostSettings = { off: [], extra: [] };

export interface CostLine {
  /** the switch this line belongs to: board | edge | hw_<kind> | labor | assembly | a service's id */
  item: string;
  group: CostGroup;
  /** material / edge band / hardware id; work: the item itself */
  ref: string;
  /** work: its name as the office wrote it; a 1C item: its name in 1C */
  name?: string;
  qty: number;
  unit: BomLine['unit'] | 'product' | 'pct';
  /** boards charged by the sheet: this piece's share of the whole sheets */
  sheets?: number;
  unitPrice: number;
  cost: number;
  source: CostSource;
  /** false = switched off, not in the total */
  on: boolean;
}

export interface CostResult {
  lines: CostLine[];
  /** one piece */
  total: number;
  /** the part of `total` that rests on trial prices */
  demo: number;
  /** items counted as 0 because they have no price */
  unpriced: number;
}

/** 1C is linked, its last refresh had a price for this id and that price is the one in the list */
function fromErp(id: string, list: PriceList): boolean {
  if (!list.erpCodes?.[id]) return false;
  const s = list.erpSync;
  // ADR-045: 1C's price jumped and waits for the manager: ours is likely the wrong one
  if (s?.held?.some((h) => h.id === id)) return false;
  return ![s?.notFound, s?.noPrice, s?.currency, s?.ambiguous].some((ids) => ids?.includes(id));
}

/**
 * A board has no demo figure of its own, so a sheet price without a 1C link was typed by the office
 * (founder 2026-12-29: 1C does not hold everything, the lead manager prices the rest by hand). One
 * linked to 1C that 1C does not confirm is a trial price. Hardware and the edge band are trial while
 * they stand at the demo list's figure.
 */
export function priceSourceOf(
  line: Pick<BomLine, 'kind' | 'ref'>,
  price: number,
  list: PriceList,
): CostSource {
  if (price <= 0) return 'none';
  // a 1C item picked by the B2B staff (b2bCost.ts), priced by 1C just now
  if (line.ref.startsWith('x1c_')) return 'erp';
  if (FOUNDER_PRICES.has(line.ref)) return fromErp(line.ref, list) ? 'erp' : 'entered';
  if (list.demo) return 'demo';
  if (list.confirmed?.[line.kind === 'edge' ? EDGE_BAND : line.ref] === price) return 'entered';
  if (isTrialPrice(line.kind === 'edge' ? EDGE_BAND : line.ref, price, list)) return 'demo';
  if (line.kind === 'board') {
    if (fromErp(line.ref, list) && hasOwnBoardPrice(line.ref, list)) return 'erp';
    const typed = (list.boardSheets?.[line.ref]?.price ?? 0) > 0;
    return typed && !list.erpCodes?.[line.ref] ? 'entered' : 'demo';
  }
  const id = line.kind === 'edge' ? EDGE_BAND : line.ref;
  if (fromErp(id, list)) return 'erp';
  const demo = line.kind === 'edge' ? priceListDemo.edgePerM : priceListDemo.hardware[id];
  return price === demo ? 'demo' : 'entered';
}

/** ADR-060: a job still at the demo list's labour figure that nobody confirmed */
export const isTrialWork = (s: PriceService, list: PriceList): boolean =>
  s.basis === 'm2' &&
  s.price === priceListDemo.laborPerM2 &&
  !fromErp(s.id, list) &&
  list.confirmed?.[s.id] !== s.price;

/** the work of the price list as items: labour, assembly and the services of "Xizmatlar" */
export function workItems(list: PriceList, productType: string): PriceService[] {
  const every: PriceService[] = [
    // a list saved since D-20 has these two as services; an older one has the plain numbers
    ...(list.laborPerM2 > 0
      ? [
          {
            id: 'labor',
            name: 'Ish haqi',
            basis: 'm2' as const,
            products: [],
            price: list.laborPerM2,
          },
        ]
      : []),
    ...((list.assembly?.[productType] ?? 0) > 0
      ? [
          {
            id: 'assembly',
            name: "Yig'ish",
            basis: 'product' as const,
            products: [],
            price: list.assembly![productType]!,
          },
        ]
      : []),
    ...(list.services ?? []),
  ];
  return every.filter(
    (s) =>
      // D-29: a per-metre job typed by hand is never counted by itself
      s.basis !== 'manual_m' && (s.products.length === 0 || s.products.includes(productType)),
  );
}

/** One piece's cost from its price breakdown (priceOrder: with its share of the order's sheets). */
export function costOf(
  price: PriceResult,
  list: PriceList,
  productType: string,
  settings: CostSettings = NO_COST_SETTINGS,
  hw: HardwareCatalog = hardwareV1,
): CostResult {
  const off = new Set(settings.off);
  const lines: CostLine[] = price.lines.map((l) => {
    const item =
      l.kind === 'hardware'
        ? `hw_${hw.items.find((i) => i.id === l.ref)?.kind ?? 'other'}`
        : l.kind;
    return {
      item,
      group: l.kind,
      ref: l.ref,
      qty: l.qty,
      unit: l.unit,
      ...(l.sheets !== undefined ? { sheets: l.sheets } : {}),
      unitPrice: l.unitPrice,
      cost: l.cost,
      source: priceSourceOf(l, l.unitPrice, list),
      on: !off.has(item),
    };
  });
  // the work follows the furniture, not the switches: a board left out of the cost is still cut
  const sum = (kind: BomLine['kind']) =>
    price.lines.filter((l) => l.kind === kind).reduce((s, l) => s + l.qty, 0);
  const area = sum('board');
  const edgeM = sum('edge');
  const own = new Set(settings.extra.map((s) => s.id));
  const work = [
    ...workItems(list, productType),
    ...workItems({ ...list, laborPerM2: 0, assembly: {}, services: settings.extra }, productType),
  ];
  const add = (s: PriceService, qty: number, unit: CostLine['unit'], cost: number) =>
    lines.push({
      item: s.id,
      group: 'work',
      ref: s.id,
      name: s.name,
      qty,
      unit,
      unitPrice: s.price,
      cost: Math.round(cost),
      source:
        s.price <= 0
          ? 'none'
          : !own.has(s.id) && (list.demo || isTrialWork(s, list))
            ? 'demo'
            : 'entered',
      on: !off.has(s.id),
    });
  for (const s of work) {
    if (s.basis === 'm2') add(s, area, 'm2', area * s.price);
    else if (s.basis === 'edge_m') add(s, edgeM, 'm', edgeM * s.price);
    else if (s.basis === 'product') add(s, 1, 'product', s.price);
  }
  // a % is taken of what is counted, never of another %
  const base = lines.filter((l) => l.on).reduce((s, l) => s + l.cost, 0);
  for (const s of work) if (s.basis === 'pct') add(s, s.price, 'pct', (base * s.price) / 100);

  const counted = lines.filter((l) => l.on);
  const total = counted.reduce((s, l) => s + l.cost, 0);
  // a % of trial prices is as much a trial as they are
  const direct = counted.filter((l) => l.unit !== 'pct');
  const demoDirect = direct.filter((l) => l.source === 'demo').reduce((s, l) => s + l.cost, 0);
  const directSum = direct.reduce((s, l) => s + l.cost, 0);
  return {
    lines,
    total,
    demo: directSum > 0 ? Math.round((total * demoDirect) / directSum) : 0,
    unpriced: counted.filter((l) => l.source === 'none' && l.qty > 0).length,
  };
}
