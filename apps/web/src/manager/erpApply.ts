import { notBoard } from './boardType';
import {
  b2bHardware,
  hardwareV1,
  isTrialPrice,
  type HeldPrice,
  type PriceList,
  type PriceService,
} from '@dafna/engine';
import { EDGE_BAND_KEY, defaultSheet, sheetFromName } from './model';

/**
 * D-30: putting Dafna's 1C prices into the price list. Pure (no React): the manager page's
 * "1C narxlarini olish" and the daily automatic refresh (server/erpRefresh.ts) share it.
 */
export interface ErpPrice {
  name: string;
  unit: string;
  price: number | null;
  currency: string | null;
  stock: number | null;
  /** ADR-045: several 1C items share the article asked for: no price until one is picked */
  ambiguous?: boolean;
}

/** ADR-045: what 1C is asked for an item of ours: the exact 1C item, else its article */
export const erpRef = (list: PriceList, id: string): string =>
  (list.erpCodes?.[id] && list.erpKeys?.[id]) || list.erpCodes?.[id] || '';

/** the distinct 1C items / articles the list is linked to */
export const erpRefs = (list: PriceList): string[] => [
  ...new Set(
    Object.keys(list.erpCodes ?? {})
      .map((id) => erpRef(list, id))
      .filter(Boolean),
  ),
];

/** links our item to a 1C article; an article typed by hand carries no key */
export function linkErp(list: PriceList, id: string, article: string, key?: string): PriceList {
  const erpKeys = { ...list.erpKeys };
  if (key && article) erpKeys[id] = key;
  else delete erpKeys[id];
  return { ...list, erpCodes: { ...list.erpCodes, [id]: article }, erpKeys };
}

const SOM = /сум|sum|so'?m|uzs/i;
const USD = /usd|доллар|dollar|\$/i;
const PER_M2 = /м2|м²|m2|m²|кв/i;

/** a 1C price in so'm; null = none, or a currency that cannot be turned into so'm */
export function inSom(p: Pick<ErpPrice, 'price' | 'currency'>, usdRate?: number): number | null {
  if (p.price === null || p.price <= 0 || !p.currency) return null;
  if (SOM.test(p.currency)) return Math.round(p.price);
  return USD.test(p.currency) && usdRate ? Math.round(p.price * usdRate) : null;
}

/** 1C prices a board by the sheet or by the m² (its unit tells) */
export const sheetPrice = (
  som: number,
  unit: string,
  sheet: { lengthMm: number; widthMm: number },
): number => (PER_M2.test(unit) ? Math.round((som * sheet.lengthMm * sheet.widthMm) / 1e6) : som);

/** the parts that are no boards, B2B's own included; the ones counted by the metre */
const HARDWARE: ReadonlySet<string> = new Set(b2bHardware.items.map((i) => i.id));
const BY_METRE = new Set([
  EDGE_BAND_KEY,
  ...b2bHardware.items.filter((i) => i.unit === 'm').map((i) => i.id),
]);
/** 1C counts it by the metre; a 6 m bar or a roll has another price */
const METRE = /^(м|m|м\.?\s?п|п\.?\s?м|пог.*|метр.*)\.?$/i;

/** founder 2026-12-30: a job of "Xizmatlar" (PriceService.id) */
export const isServiceId = (id: string): boolean => id.startsWith('s_');

/** may a 1C price per `unit` be the price of a job counted this way? A % never is one */
export const unitFits = (basis: PriceService['basis'], unit: string): boolean => {
  const u = unit.trim();
  if (basis === 'm2') return PER_M2.test(u);
  if (basis === 'edge_m' || basis === 'manual_m') return METRE.test(u);
  return basis === 'product' && !PER_M2.test(u) && !METRE.test(u) && !PACK.test(u);
};

/** a unit that holds several: its price is not one piece's */
export const isPack = (unit: string): boolean => PACK.test(unit);
export const isMetre = (unit: string): boolean => METRE.test(unit.trim());
/** counted by the metre: built in, or a rail the staff added */
const byMetre = (id: string) =>
  BY_METRE.has(id) || hardwareV1.items.some((i) => i.id === id && i.unit === 'm');

/** a pack / roll / weight: never the price of one piece or one metre */
const PACK = /упак|уп\.|^уп$|короб|рулон|бухт|кг|тыс|pack|roll/i;

/**
 * ADR-045: a price that moved more than this between two refreshes (up or down) is not taken by
 * itself: a slipped zero or a pack's price in 1C would go straight to the customers
 */
export const HELD_CHANGE = 0.3;
const jumps = (from: number, to: number) =>
  from > 0 && (to > from * (1 + HELD_CHANGE) || to < from * (1 - HELD_CHANGE));

/** the manager accepted held prices: they are put into the list and leave the report */
export function acceptHeld(
  list: PriceList,
  held: HeldPrice[],
  hardwareIds: ReadonlySet<string> = HARDWARE,
): PriceList {
  const next: PriceList = {
    ...list,
    hardware: { ...list.hardware },
    boardSheets: { ...list.boardSheets },
  };
  for (const h of held) {
    if (isServiceId(h.id))
      next.services = next.services?.map((s) => (s.id === h.id ? { ...s, price: h.to } : s));
    else if (h.id === EDGE_BAND_KEY) next.edgePerM = h.to;
    else if (hardwareIds.has(h.id)) next.hardware[h.id] = h.to;
    else
      next.boardSheets![h.id] = {
        ...(next.boardSheets![h.id] ?? defaultSheet(h.id)),
        ...h.sheet,
        price: h.to,
      };
  }
  const taken = new Set(held.map((h) => h.id));
  if (list.erpSync?.held)
    next.erpSync = { ...list.erpSync, held: list.erpSync.held.filter((h) => !taken.has(h.id)) };
  return next;
}

export interface ErpApplyResult {
  list: PriceList;
  updated: string[];
  notFound: string[];
  noPrice: string[];
  /** a currency the page cannot turn into so'm (USD without a rate, unknown) */
  currency: string[];
  /** ADR-045: the article names several 1C items: nothing is taken */
  ambiguous: string[];
  /** ADR-045: too far from our price, or a pack's price: ours stays until the manager accepts */
  held: HeldPrice[];
}

/**
 * D-30: the 1C prices of every linked item into the price list: hardware per unit, the edge band
 * per metre, boards per sheet (a price per m² is turned into the sheet price). USD becomes so'm
 * with the list's usdRate; other currencies are left alone.
 * ADR-045: a price that jumped (HELD_CHANGE), or a first price given per pack, is held.
 */
export function applyErpPrices(
  list: PriceList,
  prices: Record<string, ErpPrice>,
  hardwareIds: ReadonlySet<string> = HARDWARE,
): ErpApplyResult {
  const out: ErpApplyResult = {
    list,
    updated: [],
    notFound: [],
    noPrice: [],
    currency: [],
    ambiguous: [],
    held: [],
  };
  let next: PriceList = { ...list, hardware: { ...list.hardware } };
  for (const [id, article] of Object.entries(list.erpCodes ?? {})) {
    if (!article) continue;
    const service = next.services?.find((s) => s.id === id);
    // a job taken out of the list, or not shown to this person
    if (isServiceId(id) && !service) continue;
    const p = prices[erpRef(list, id)];
    if (!p) {
      out.notFound.push(id);
      continue;
    }
    // a board linked to a film or an edge band of its decor (a shared or mistyped article)
    // (x_h…: a hinge / slide the manager added - its price is per piece, not per sheet)
    const board = id !== EDGE_BAND_KEY && !service && !hardwareIds.has(id) && !/^x_h\d+$/.test(id);
    if (p.ambiguous || (board && notBoard(p.name))) {
      out.ambiguous.push(id);
      continue;
    }
    const wrongUnit = service ? !unitFits(service.basis, p.unit) : byMetre(id) && !isMetre(p.unit);
    if (p.price === null || p.price <= 0 || wrongUnit) {
      out.noPrice.push(id);
      continue;
    }
    const som = inSom(p, list.usdRate);
    if (som === null) {
      out.currency.push(id);
      continue;
    }
    if (!board) {
      const now = service
        ? service.price
        : id === EDGE_BAND_KEY
          ? next.edgePerM
          : (next.hardware[id] ?? 0);
      // nothing is compared with a trial price: the real one may be anything
      const from = isTrialPrice(id, now, list) ? 0 : now;
      if (jumps(from, som) || (from === 0 && PACK.test(p.unit))) {
        out.held.push({ id, from, to: som });
        continue;
      }
      if (service)
        next = {
          ...next,
          services: next.services!.map((s) => (s === service ? { ...s, price: som } : s)),
        };
      else if (id === EDGE_BAND_KEY) next = { ...next, edgePerM: som };
      else next.hardware[id] = som;
    } else {
      // founder 2026-12-01: the sheet size comes from 1C too - from the item's name ("4.57 кв",
      // "5,796", "2800*2070"); a name that states none keeps the size the board has
      const sheet = {
        ...(next.boardSheets?.[id] ?? { price: 0, ...defaultSheet(id) }),
        ...sheetFromName(p.name),
      };
      const price = sheetPrice(som, p.unit, sheet);
      // compared per m²: another sheet size is no price jump
      const old = next.boardSheets?.[id];
      const was = old && isTrialPrice(id, old.price, list) ? { ...old, price: 0 } : old;
      const perM2 = (s: { price: number; lengthMm: number; widthMm: number }) =>
        (s.price * 1e6) / (s.lengthMm * s.widthMm);
      const jumped = was && jumps(perM2(was), perM2({ ...sheet, price }));
      if (jumped || (!(was && was.price > 0) && PACK.test(p.unit))) {
        out.held.push({
          id,
          from: was?.price ?? 0,
          to: price,
          sheet: { lengthMm: sheet.lengthMm, widthMm: sheet.widthMm },
        });
        continue;
      }
      next = { ...next, boardSheets: { ...next.boardSheets, [id]: { ...sheet, price } } };
    }
    if (next.trial?.[id] !== undefined) {
      const trial = { ...next.trial };
      delete trial[id];
      next = { ...next, trial };
    }
    out.updated.push(id);
  }
  out.list = next;
  return out;
}

export type PickedPrice =
  'taken' | 'unit' | 'notFound' | 'noPrice' | 'currency' | 'ambiguous' | 'held';

/**
 * Founder 2026-12-25 ("razmerlari o'zgarmayapti"): the item just picked in 1C gives its price, and a
 * board its sheet size, at once. The old price was another item's, so nothing is compared with
 * it; a pack's price is still not taken. Not taken: the price stays, and the outcome says why.
 */
export function takePicked(
  list: PriceList,
  id: string,
  price: ErpPrice | undefined,
  hardwareIds?: ReadonlySet<string>,
): { list: PriceList; outcome: PickedPrice } {
  const ref = erpRef(list, id);
  const was = list.boardSheets?.[id];
  const blank: PriceList = {
    ...list,
    edgePerM: id === EDGE_BAND_KEY ? 0 : list.edgePerM,
    hardware: id in list.hardware ? { ...list.hardware, [id]: 0 } : list.hardware,
    ...(was ? { boardSheets: { ...list.boardSheets, [id]: { ...was, price: 0 } } } : {}),
    ...(isServiceId(id)
      ? { services: list.services?.map((s) => (s.id === id ? { ...s, price: 0 } : s)) }
      : {}),
    erpCodes: { [id]: list.erpCodes?.[id] ?? '' },
  };
  const r = applyErpPrices(blank, price ? { [ref]: price } : {}, hardwareIds);
  if (r.updated.length > 0) {
    const next: PriceList = { ...r.list, erpCodes: list.erpCodes };
    // what the daily refresh held for the item linked before is no longer asked about
    if (list.erpSync?.held)
      next.erpSync = { ...list.erpSync, held: list.erpSync.held.filter((h) => h.id !== id) };
    return { list: next, outcome: 'taken' };
  }
  const outcome = (['notFound', 'noPrice', 'currency', 'ambiguous', 'held'] as const).find(
    (k) => r[k].length > 0,
  );
  if (outcome === 'noPrice' && price?.price) return { list, outcome: 'unit' };
  return { list, outcome: outcome ?? 'notFound' };
}
