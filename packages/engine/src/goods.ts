import type { PriceList } from './bom.js';

/**
 * ADR-058: a finished thing Dafna buys (imported, or from a local shop: a chair, a lamp) and sells
 * next to a collection's furniture. Added on the manager page; it is no part of any construction:
 * never cut, never in a bill of materials. Like every catalogue entry it is hidden, not deleted.
 */
export interface CustomGoods {
  /** "x_g…", assigned by the server; its cost stands in PriceList.hardware under this id */
  id: string;
  /** as typed: names are never translated */
  name: string;
  /** what the customer reads under the name */
  info?: string;
  photoUrl?: string;
  /** the collections it is offered with ("MODEST"); none = only in the office's list and on B2B */
  collections: string[];
  /** false = no longer offered */
  visible: boolean;
}

/** the % on a finished good's cost: its own, or the general one of where it is sold */
export const goodsMarkup = <T extends number | null>(
  list: PriceList,
  id: string,
  general: T,
): number | T => list.goodsMarkupPct?.[id] ?? general;

/**
 * What the customer pays for one: the cost with its own % or the site's profit %, rounded like a product's
 * price. null = no cost typed yet (the page says the manager will tell it, ADR-045).
 */
export function goodsPrice(list: PriceList, id: string): number | null {
  const cost = list.hardware[id] ?? 0;
  if (!(cost > 0)) return null;
  const pct = goodsMarkup(list, id, list.markupPct);
  return Math.round((cost * (1 + pct / 100)) / list.roundTo) * list.roundTo;
}
