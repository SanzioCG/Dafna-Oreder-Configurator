import { hardwareV1, type PriceList } from '@dafna/engine';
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
}

const SOM = /сум|sum|so'?m|uzs/i;
const USD = /usd|доллар|dollar|\$/i;
const PER_M2 = /м2|м²|m2|m²|кв/i;

export interface ErpApplyResult {
  list: PriceList;
  updated: string[];
  notFound: string[];
  noPrice: string[];
  /** a currency the page cannot turn into so'm (USD without a rate, unknown) */
  currency: string[];
}

/**
 * D-30: the 1C prices of every linked item into the price list: hardware per unit, the edge band
 * per metre, boards per sheet (a price per m² is turned into the sheet price). USD becomes so'm
 * with the list's usdRate; other currencies are left alone.
 */
export function applyErpPrices(
  list: PriceList,
  prices: Record<string, ErpPrice>,
  hardwareIds: ReadonlySet<string> = new Set(hardwareV1.items.map((i) => i.id)),
): ErpApplyResult {
  const out: ErpApplyResult = { list, updated: [], notFound: [], noPrice: [], currency: [] };
  let next: PriceList = { ...list, hardware: { ...list.hardware } };
  for (const [id, article] of Object.entries(list.erpCodes ?? {})) {
    if (!article) continue;
    const p = prices[article];
    if (!p) {
      out.notFound.push(id);
      continue;
    }
    if (p.price === null || p.price <= 0) {
      out.noPrice.push(id);
      continue;
    }
    let som: number | null = null;
    if (p.currency && SOM.test(p.currency)) som = p.price;
    else if (p.currency && USD.test(p.currency) && list.usdRate) som = p.price * list.usdRate;
    if (som === null) {
      out.currency.push(id);
      continue;
    }
    som = Math.round(som);
    if (id === EDGE_BAND_KEY) next = { ...next, edgePerM: som };
    else if (hardwareIds.has(id)) next.hardware[id] = som;
    else {
      // founder 2026-12-01: the sheet size comes from 1C too - from the item's name ("4.57 кв",
      // "5,796", "2800*2070"); a name that states none keeps the size the board has
      const sheet = {
        ...(next.boardSheets?.[id] ?? { price: 0, ...defaultSheet(id) }),
        ...sheetFromName(p.name),
      };
      const price = PER_M2.test(p.unit)
        ? Math.round((som * sheet.lengthMm * sheet.widthMm) / 1e6)
        : som;
      next = { ...next, boardSheets: { ...next.boardSheets, [id]: { ...sheet, price } } };
    }
    out.updated.push(id);
  }
  out.list = next;
  return out;
}
