import type { B2bNote, B2bPiece, OfferInfo, Params, PieceCost } from '@dafna/engine';
import { sheetFromName } from '../manager/model';

/**
 * ADR-048: a customer's request as the B2B staff put it together: furniture they build, the
 * site's models, bought-in things, each with a quantity. Shared by the page and /api/b2b.
 */

/** a 1C item in the place of one of ours, or added; the server asks 1C for its price */
export interface ErpPickRef {
  /** the item's key in 1C */
  key: string;
  name: string;
  /** its unit as in 1C */
  unit: string;
  /** how much of the line's unit one 1C unit is: a bar "шт" of tube = 6 m */
  per: number;
}

export interface Changes {
  /** our material / edge band / hardware id -> the 1C item instead of it */
  swap: Record<string, ErpPickRef>;
  /** our hardware id -> its count, changed by hand */
  counts: Record<string, number>;
  added: { pick: ErpPickRef; qty: number }[];
}
interface Line {
  id: string;
  quantity: number;
}
export interface OwnLine extends Line, Changes {
  kind: 'own';
  piece: B2bPiece;
}
export interface SiteLine extends Line, Changes {
  kind: 'site';
  templateId: string;
  templateVersion: string;
  params: Params;
}
/** the largest price of a bought-in thing, so'm */
export const MAX_GOODS_PRICE = 1e9;
/** what a line keeps of a product of dafna.uz */
export interface SiteGoodsRef {
  article: string;
  /** the last part of its address on the site */
  url: string;
  /** its picture's file name; '' = none */
  image: string;
  /** what the site sells it for, so'm: not what Dafna pays for it */
  price: number;
}
/** a product of dafna.uz as the list shows it */
export interface SiteGoods extends SiteGoodsRef {
  name: string;
  nameRu: string;
}
export interface GoodsLine extends Line {
  kind: 'goods';
  name: string;
  /** so'm: the 1C item's or the shop's; typed by hand in requests older than 2026-12-30 only */
  price: number;
  pick: ErpPickRef | null;
  /** a product of dafna.uz */
  site?: SiteGoodsRef | null;
  /** ADR-058: the id of a thing the office added on "Tashqi tovarlar": named and priced there */
  outside?: string;
  /** goes with a furniture line: so many with each piece of it, `quantity` follows from that */
  to?: { line: string; each: number };
}
export type B2bLine = OwnLine | SiteLine | GoodsLine;

export interface LineCost {
  id: string;
  /** one piece */
  cost: PieceCost;
  /** what one is offered to the customer for; null = no markup yet, or the cost is not whole */
  sell: number | null;
  /** the number is not right: 'configuration' (it cannot be built), a board larger than its sheet */
  problems: string[];
  /** a site model's parts in no price: connectors, screws, shelf pins */
  uncounted: { ref: string; qty: number }[];
  notes: B2bNote[];
}
export interface RequestCost {
  lines: LineCost[];
  total: number;
  /** the offer's sum; null = at least one line has no price for the customer */
  sell: number | null;
  /** the part of `total` on trial prices */
  demo: number;
  /** whole sheets of the request, per board */
  boards: { material: string; sheets: number }[];
  /** the % the office set on /manager, used where the request has none of its own; null = not set */
  officeMarkup: number | null;
  /** ADR-060: the lines under the offer, typed on /manager */
  offerInfo: OfferInfo;
  /** 1C did not answer: the picked items stand at 0 */
  erpFailed: boolean;
  /** when the office last saved the prices (Tashkent) */
  pricesAt: string | null;
}

/** what the search of 1C is for */
export const ERP_WHAT = ['board', 'edge', 'hardware', 'goods'] as const;
export type ErpWhat = (typeof ERP_WHAT)[number];
export interface ErpFound {
  key: string;
  name: string;
  article: string;
  unit: string;
  /** so'm for one 1C unit (a board: one sheet); null = 1C has no price */
  price: number | null;
  stock: number | null;
}

const WOOD =
  /дуб|орех|ясен|вяз|бук|сосн|клен|клён|венге|вишн|груш|ольх|лиственниц|каштан|акаци|тик|древес|oak|walnut|wood/i;

/** what a 1C board's name says of it; a sheet it does not name is Dafna's usual one */
export function boardFromName(name: string) {
  const mm = /(?<![\d.,])(\d{1,2}(?:[.,]\d)?)\s*мм/i.exec(name)?.[1];
  return {
    ...(sheetFromName(name) ?? { lengthMm: 2800, widthMm: 2070 }),
    thicknessMm: mm ? Number(mm.replace(',', '.')) : 16,
    grain: WOOD.test(name),
  };
}
