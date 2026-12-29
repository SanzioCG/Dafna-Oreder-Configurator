import type { Translate } from '../i18n/I18n';
import { money } from '../manager/model';
import { coloursOf } from './colours';
import type { B2bLine, RequestCost } from './request';
import { lineTitle, resultOf } from './requestState';

/** ADR-048, update 2026-12-29: what the customer is offered. Their prices only, never a cost. */
export interface OfferRow {
  /** the request's line: its picture is found by it */
  id: string;
  title: string;
  /** size and colour, or the code of a product */
  about: string[];
  quantity: number;
  /** so'm for one; null = there is none to offer yet */
  price: number | null;
  /** the shop's picture of a product, its file name */
  image: string;
  /** goes with the furniture above it, so many with one piece */
  each: number | null;
}
export type OfferState = 'sent' | 'change' | 'agreed';
/** a variant as the customer got it: later changes of the request do not touch it */
export interface Offer {
  no: number;
  at: string;
  state: OfferState;
  rows: OfferRow[];
  total: number;
}

export const STATES: Record<OfferState, string> = {
  sent: 'Javob kutilmoqda',
  change: "O'zgartirish so'radi",
  agreed: 'Kelishildi',
};

export function rowsOf(lines: B2bLine[], report: RequestCost | null, t: Translate): OfferRow[] {
  return lines.map((l) => {
    const size = resultOf(l)?.dimensions;
    const colours = coloursOf(l).map((c) => c.swapped ?? (c.name ? t(c.name) : c.id));
    return {
      id: l.id,
      title: lineTitle(l),
      about: [
        ...(size ? [`${size.widthMm} × ${size.depthMm} × ${size.heightMm} mm`] : []),
        ...(colours.length > 0 ? [colours.join(', ')] : []),
        ...(l.kind === 'goods' && l.site ? [`Kodi ${l.site.article}`] : []),
      ],
      quantity: l.quantity,
      price: report?.lines.find((c) => c.id === l.id)?.sell ?? null,
      image: (l.kind === 'goods' && l.site?.image) || '',
      each: l.kind === 'goods' && l.to ? l.to.each : null,
    };
  });
}

/** the kept ones that can still be read */
export function offersOf(raw: unknown): Offer[] {
  if (!Array.isArray(raw)) return [];
  return (raw as Partial<Offer>[]).filter(
    (o): o is Offer =>
      typeof o?.no === 'number' &&
      typeof o.at === 'string' &&
      typeof o.total === 'number' &&
      typeof o.state === 'string' &&
      o.state in STATES &&
      Array.isArray(o.rows) &&
      o.rows.every((r) => typeof r?.title === 'string' && Array.isArray(r.about)),
  );
}

export const sameRows = (a: OfferRow[], b: OfferRow[]) => JSON.stringify(a) === JSON.stringify(b);

/** the agreed things in words, to be at hand while the order is written in the CRM */
export const goodsText = (o: Offer): string =>
  [
    ...o.rows.map(
      (r, i) =>
        `${i + 1}. ${[r.title, ...r.about].join(', ')}: ${r.quantity} dona × ${money(r.price ?? 0)} = ${money((r.price ?? 0) * r.quantity)} so'm`,
    ),
    `Jami: ${money(o.total)} so'm`,
  ].join('\n');
