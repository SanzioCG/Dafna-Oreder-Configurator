import { OFFER_INFO_KEYS, type OfferInfo } from '@dafna/engine';
import type { Translate } from '../i18n/I18n';
import { money } from '../manager/model';
import { coloursOf } from './colours';
import { imageOf } from './outsideGoods';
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
  /** a product's picture: the shop's file name, or the address of the office's own photo */
  image: string;
  /** goes with the furniture above it, so many with one piece */
  each: number | null;
  /** given out: the picture it had then (pictures.ts), null = none. A later picture is not its */
  photo?: string | null;
}
export type OfferState = 'sent' | 'change' | 'agreed';
/** a variant as the customer got it: later changes of the request do not touch it */
export interface Offer {
  no: number;
  at: string;
  state: OfferState;
  rows: OfferRow[];
  total: number;
  /** the lines under the prices as they were then; none on the papers of before 2026-12-31 */
  info?: OfferInfo;
  /** what the customer wants changed, in their words */
  feedback?: string;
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
      image: l.kind === 'goods' ? imageOf(l) : '',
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
      (o.feedback === undefined || typeof o.feedback === 'string') &&
      typeof o.state === 'string' &&
      o.state in STATES &&
      Array.isArray(o.rows) &&
      o.rows.every((r) => typeof r?.title === 'string' && Array.isArray(r.about)),
  );
}

const INFO_LABEL: Record<keyof OfferInfo, string> = {
  phone: 'Telefon',
  address: 'Manzil',
  payment: "To'lov",
  delivery: 'Yetkazish',
  note: "Qo'shimcha",
};
/** the lines under the prices, in their order */
export const infoLines = (info: OfferInfo | undefined): { label: string; text: string }[] =>
  OFFER_INFO_KEYS.flatMap((k) =>
    typeof info?.[k] === 'string' && info[k] ? [{ label: INFO_LABEL[k], text: info[k] }] : [],
  );
export const sameInfo = (a: OfferInfo | undefined, b: OfferInfo | undefined) =>
  JSON.stringify(infoLines(a)) === JSON.stringify(infoLines(b));

/** the same things at the same prices; the pictures are compared apart (`photoOf`) */
export const sameRows = (a: OfferRow[], b: OfferRow[]) => {
  const bare = (rows: OfferRow[]) => JSON.stringify(rows.map((r) => ({ ...r, photo: undefined })));
  return bare(a) === bare(b);
};

/** the staff's or the studio's picture of a row; one given out keeps its own */
export const photoOf = (r: OfferRow, pictures: { byId: (id: string) => string | null }) =>
  r.photo === null ? null : pictures.byId(r.photo ?? r.id);

/** the agreed things in words, to be at hand while the order is written in the CRM */
export const goodsText = (o: Offer): string =>
  [
    ...o.rows.map(
      (r, i) =>
        `${i + 1}. ${[r.title, ...r.about].join(', ')}: ${r.quantity} dona × ${money(r.price ?? 0)} = ${money((r.price ?? 0) * r.quantity)} so'm`,
    ),
    `Jami: ${money(o.total)} so'm`,
  ].join('\n');
