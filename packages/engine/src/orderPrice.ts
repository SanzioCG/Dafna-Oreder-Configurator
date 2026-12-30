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

/**
 * ADR-045 update 3 (founder 2026-12-23: the boards "stay demo for now", the constructors replace
 * them from 1C): a board nobody has priced yet is counted at the demo price of its kind and the
 * customer sees that total. ADR-060: it ends by itself, board by board. One that was priced once
 * and has no price now, or one the staff added, shows no total ("Narxni menejer aytadi").
 */
export const countedAtDemo = (id: string, list: PriceList): boolean =>
  !id.startsWith('x_') && list.boardSheets?.[id] === undefined;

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
  /** boards counted at the demo price of their kind (countedAtDemo): staff are told */
  demoBoards: string[];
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
    const demoBoards = breakdown.unpriced.filter(
      (id) => !breakdown.missing.includes(id) && countedAtDemo(id, list),
    );
    const problems = [
      ...(m.result.dimensions ? [] : ['configuration']),
      ...breakdown.unpriced.filter((id) => !demoBoards.includes(id)),
      ...sheets.tooLarge[i]!,
    ];
    return {
      total: breakdown.total,
      alone: price(sheets.alone[i]!).total,
      breakdown,
      problems,
      demoBoards,
    };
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
