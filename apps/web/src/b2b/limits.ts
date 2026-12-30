/** ADR-048: a B2B line may be larger than the site's cart line (a real offer had 110 of one) */
export const MAX_B2B_QUANTITY = 200;
/** of one thing that goes with each piece of a furniture line */
export const MAX_B2B_EACH = 10;
export const MAX_B2B_GOODS = MAX_B2B_QUANTITY * MAX_B2B_EACH;
/** what the staff add to the cost, % */
export const MAX_B2B_MARKUP = 500;
/** a % the office may put on a cost: B2B's, or a finished good's own */
export const isMarkup = (x: unknown): x is number =>
  typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= MAX_B2B_MARKUP;
/** characters of one line under the offer */
export const MAX_OFFER_INFO = 300;
export const MAX_B2B_LINES = 40;
/** 1C items added to one piece */
export const MAX_B2B_ADDED = 30;
/** customers' requests kept in one browser */
export const MAX_B2B_REQUESTS = 100;
