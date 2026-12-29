import { catalogExtension, type CustomGoods } from '@dafna/engine';

/**
 * ADR-056: the finished goods (a chair, a lamp) the office offers with a collection. They come with
 * the catalogue; what the customer pays for each comes from the server as a final number.
 */
export type GoodsPrices = Record<string, number | null>;

let prices: GoodsPrices = {};
export const setGoodsPrices = (p: GoodsPrices | undefined): void => {
  prices = p ?? {};
};

export interface GoodsOffer extends CustomGoods {
  /** one piece, so'm; null = the manager tells it */
  price: number | null;
  /** how many the customer took (0 = none) */
  quantity: number;
}

const offer = (g: CustomGoods, chosen: Record<string, number>): GoodsOffer => ({
  ...g,
  price: prices[g.id] ?? null,
  quantity: chosen[g.id] ?? 0,
});

/** what is offered with a collection's furniture */
export const offeredGoods = (family: string, chosen: Record<string, number>): GoodsOffer[] =>
  (catalogExtension().goods ?? [])
    .filter((g) => g.visible && g.collections.includes(family))
    .map((g) => offer(g, chosen));

/** what the customer took, whatever collection is on the screen now */
export const chosenGoods = (chosen: Record<string, number>): GoodsOffer[] =>
  (catalogExtension().goods ?? [])
    .filter((g) => (chosen[g.id] ?? 0) > 0)
    .map((g) => offer(g, chosen));

/** null = one of them has no price */
export const goodsSum = (lines: GoodsOffer[]): number | null =>
  lines.some((g) => g.price === null) ? null : lines.reduce((s, g) => s + g.price! * g.quantity, 0);
