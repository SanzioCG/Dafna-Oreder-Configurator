// @vitest-environment node
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import type { OfferRow } from './offer';
import { offerPdf } from './offerPdf';

const row = (id: string, more: Partial<OfferRow> = {}): OfferRow => ({
  id,
  title: 'Garderob shkafi',
  about: ['900 × 550 × 1860 mm', 'Дуб Сонома'],
  quantity: 2,
  price: 1_519_000,
  image: '',
  each: null,
  ...more,
});
const make = (rows: OfferRow[]) =>
  offerPdf(
    { name: "Namuna o'quv markazi", who: 'Misol' },
    { no: 1, at: '2026-12-29T10:00:00Z', rows, total: 1 },
    () => null,
  );

describe('ADR-048 the offer as a file', () => {
  it('one page for a few things, more for many, a long name does not break it', async () => {
    const pages = async (rows: OfferRow[]) =>
      (await PDFDocument.load(await make(rows))).getPageCount();
    expect(await pages([row('a'), row('b', { each: 1, title: 'Kreslo '.repeat(30) })])).toBe(1);
    expect(await pages(Array.from({ length: 40 }, (_, i) => row(String(i))))).toBeGreaterThan(2);
  });
});
