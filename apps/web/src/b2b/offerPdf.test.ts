// @vitest-environment node
import { PDFDocument, PDFPage } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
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

/** a JPEG of this size, its header only */
const jpeg = (w: number, h: number) =>
  `data:image/jpeg;base64,${Buffer.from([
    ...[0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, 3],
    ...[1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0, 0xff, 0xd9],
  ]).toString('base64')}`;

describe('ADR-048 the offer as a file', () => {
  it('every picture stands in the same square, furniture and goods alike', async () => {
    const drawn = vi.spyOn(PDFPage.prototype, 'drawImage');
    const squares = vi.spyOn(PDFPage.prototype, 'drawRectangle');
    const sizes: Record<string, [number, number]> = {
      a: [600, 1200],
      b: [256, 256],
      c: [900, 450],
    };
    await offerPdf(
      { name: '', who: '' },
      {
        no: 1,
        at: '2026-12-29T10:00:00Z',
        rows: [row('a'), row('b', { image: 'b.jpg' }), row('c', { image: 'c.jpg', each: 2 })],
        total: 1,
      },
      (r) => jpeg(...sizes[r.id]!),
    );
    const longest = drawn.mock.calls.map(([, o]) => Math.max(o!.width!, o!.height!));
    expect(longest).toHaveLength(3);
    expect(new Set(longest).size).toBe(1);
    expect(new Set(squares.mock.calls.map(([o]) => `${o!.x} ${o!.width} ${o!.height}`)).size).toBe(
      1,
    );
    drawn.mockRestore();
    squares.mockRestore();
  });

  it('one page for a few things, more for many, a long name does not break it', async () => {
    const pages = async (rows: OfferRow[]) =>
      (await PDFDocument.load(await make(rows))).getPageCount();
    expect(await pages([row('a'), row('b', { each: 1, title: 'Kreslo '.repeat(30) })])).toBe(1);
    expect(await pages(Array.from({ length: 40 }, (_, i) => row(String(i))))).toBeGreaterThan(2);
  });
});
