import {
  computeBom,
  computePrice,
  priceListDemo,
  sheetSizeOf,
  type PriceList,
  type PriceResult,
} from './bom.js';
import { catalogForTemplate } from './catalog.js';
import { nestOrder, type OrderBoard } from './nesting.js';
import type { Params, Template } from './types.js';
import { generate } from './wardrobe.js';

/** D-60: one product of an order */
export interface OrderItemInput {
  template: Template;
  params: Params;
  /** pieces (1..) */
  quantity: number;
}

export interface OrderItemPrice {
  /** one piece, with its share of the order's sheets */
  total: number;
  /** one piece cut alone (its own quote) */
  alone: number;
  /** one piece, with its share of the order's sheets */
  breakdown: PriceResult;
  /**
   * ADR-045: why the total must not be shown to a customer (none = it is right): boards and
   * hardware without a price, parts larger than their sheet (they are in no sheet, so in no
   * price), 'configuration' = the params do not build a product
   */
  problems: string[];
}

export interface OrderPrice {
  items: OrderItemPrice[];
  /** the order: pieces x total of every item */
  total: number;
  /** the same pieces each cut alone */
  alone: number;
  /** the order's raskroy per board */
  boards: OrderBoard[];
  currency: string;
  demo: boolean;
  priceListVersion: string;
}

/**
 * D-60: the price of a whole order (the cart): every piece of every product nested together on
 * the boards' sheets (nestOrder), each piece charged its share of those sheets. A list that bills
 * boards by area ignores the sheets (the total is then the pieces' own prices).
 */
export function priceOrder(items: OrderItemInput[], list: PriceList = priceListDemo): OrderPrice {
  const made = items.map((it) => {
    const catalog = catalogForTemplate(it.template);
    const result = generate(it.template, it.params, catalog);
    return { ...it, catalog, result, bom: computeBom(it.template, it.params, result) };
  });
  const sheets = nestOrder(
    made.map((m) => ({ result: m.result, quantity: m.quantity, catalog: m.catalog })),
    (id) => sheetSizeOf(id, list),
  );
  const priced = made.map((m, i) => {
    const price = (counts: Record<string, number>) =>
      computePrice(m.bom, m.catalog, list, m.template.productType, counts);
    const breakdown = price(sheets.shares[i]!);
    const problems = [
      ...(m.result.dimensions ? [] : ['configuration']),
      ...breakdown.unpriced,
      ...sheets.tooLarge[i]!,
    ];
    return { total: breakdown.total, alone: price(sheets.alone[i]!).total, breakdown, problems };
  });
  const sum = (k: 'total' | 'alone') => priced.reduce((s, p, i) => s + p[k] * made[i]!.quantity, 0);
  return {
    items: priced,
    total: sum('total'),
    alone: sum('alone'),
    boards: sheets.boards,
    currency: list.currency,
    demo: list.demo,
    priceListVersion: list.priceListVersion,
  };
}
