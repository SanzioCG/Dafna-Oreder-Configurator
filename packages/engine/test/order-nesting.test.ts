import { describe, expect, it } from 'vitest';
import {
  PRODUCT_TEMPLATES,
  catalogForTemplate,
  computeBom,
  computePrice,
  defaultParams,
  generate,
  nestOrder,
  priceListDemo,
  priceOrder,
  sheetCounts,
  type GenerateResult,
  type Panel,
} from '../src/index.js';

/** a product of plain boards: `n` parts l x w of one material */
const product = (n: number, l: number, w: number, material = WOOD) =>
  ({
    panels: Array.from(
      { length: n },
      (_, i) =>
        ({
          id: `p${i}`,
          role: 'side',
          material,
          grainDirection: 'length',
          lengthMm: l,
          widthMm: w,
        }) as unknown as Panel,
    ),
  }) as Pick<GenerateResult, 'panels'>;

/** wood decors keep their grain: the parts never turn (a known exact fit) */
const WOOD = 'egger_h3860_st9_16';
const WOOD2 = 'egger_h3730_st10_16';
const bySheets = { ...priceListDemo, boardBilling: 'sheets' as const };

describe('D-60 the whole order nested together (raskroy per order)', () => {
  it('two products that each leave most of a sheet unused share one sheet', () => {
    // 4 parts 692 x 1023 fill half a sheet (8 fill it exactly)
    const a = product(4, 692, 1023);
    const o = nestOrder([
      { result: a, quantity: 1 },
      { result: a, quantity: 1 },
    ]);
    const white = o.boards.find((b) => b.material === 'egger_h3860_st9_16')!;
    expect(white.apart).toBe(2);
    expect(white.sheets).toBe(1);
    // each pays half a sheet (its area: a perfect fit)
    expect(o.shares[0]!.egger_h3860_st9_16).toBeCloseTo(0.5, 3);
    expect(o.shares[1]!.egger_h3860_st9_16).toBeCloseTo(0.5, 3);
    expect(o.alone[0]!.egger_h3860_st9_16).toBe(1);
  });

  it('pieces of one product (quantity) are nested together too', () => {
    const o = nestOrder([{ result: product(4, 692, 1023), quantity: 2 }]);
    expect(o.boards[0]!.sheets).toBe(1);
    expect(o.shares[0]!.egger_h3860_st9_16).toBeCloseTo(0.5, 3);
  });

  it("a small product in a big one's offcut pays less than its own sheet, never more", () => {
    const big = product(7, 692, 1023); // 7/8 of a sheet
    const small = product(1, 692, 1023); // 1/8
    const o = nestOrder([
      { result: big, quantity: 1 },
      { result: small, quantity: 1 },
    ]);
    expect(o.boards[0]!.sheets).toBe(1);
    expect(o.boards[0]!.apart).toBe(2);
    // the shares add up to the order's whole sheets
    expect(o.shares[0]!.egger_h3860_st9_16! + o.shares[1]!.egger_h3860_st9_16!).toBeCloseTo(1, 3);
    for (const [i, s] of o.shares.entries())
      expect(s.egger_h3860_st9_16!).toBeLessThanOrEqual(o.alone[i]!.egger_h3860_st9_16!);
  });

  it('nothing to share (each product fills its sheets): every piece pays its own sheets', () => {
    const full = product(8, 692, 1023);
    const o = nestOrder([
      { result: full, quantity: 1 },
      { result: product(2, 500, 500, WOOD2), quantity: 1 },
    ]);
    expect(o.shares[0]!.egger_h3860_st9_16).toBe(1);
    expect(o.shares[1]!.egger_h3730_st10_16).toBe(1);
    expect(o.boards.map((b) => [b.material, b.sheets, b.apart])).toEqual([
      ['egger_h3860_st9_16', 1, 1],
      [WOOD2, 1, 1],
    ]);
  });

  it('every product and mix: never more sheets than apart, shares add up, none above alone', () => {
    const ts = Object.values(PRODUCT_TEMPLATES);
    const pieces = ts.map((t, i) => ({
      result: generate(t, defaultParams(t)),
      quantity: 1 + (i % 2),
      catalog: catalogForTemplate(t),
    }));
    const o = nestOrder(pieces);
    for (const b of o.boards) {
      expect(b.sheets, b.material).toBeLessThanOrEqual(b.apart);
      expect(b.nest.tooLarge, b.material).toEqual([]);
      const paid = pieces.reduce((s, p, i) => s + p.quantity * (o.shares[i]![b.material] ?? 0), 0);
      expect(paid, b.material).toBeCloseTo(b.sheets, 2);
    }
    for (const [i, s] of o.shares.entries())
      for (const [m, n] of Object.entries(s)) {
        expect(n, `${i} ${m}`).toBeLessThanOrEqual(o.alone[i]![m]!);
        expect(n, `${i} ${m}`).toBeGreaterThan(0);
      }
  });

  it('priceOrder: one piece alone is its own quote; an order never costs more than apart', () => {
    for (const t of Object.values(PRODUCT_TEMPLATES)) {
      const p = defaultParams(t);
      const result = generate(t, p);
      const catalog = catalogForTemplate(t);
      const own = computePrice(
        computeBom(t, p, result),
        catalog,
        bySheets,
        t.productType,
        sheetCounts(result, bySheets, catalog),
      );
      const o = priceOrder([{ template: t, params: p, quantity: 1 }], bySheets);
      expect(o.total, t.templateId).toBe(own.total);
      expect(o.alone, t.templateId).toBe(own.total);
    }
    const ts = Object.values(PRODUCT_TEMPLATES);
    const order = priceOrder(
      ts.map((t) => ({ template: t, params: defaultParams(t), quantity: 2 })),
      bySheets,
    );
    expect(order.total).toBeLessThanOrEqual(order.alone);
    expect(order.total).toBe(order.items.reduce((s, it) => s + it.total * 2, 0));
    for (const it of order.items) expect(it.total).toBeLessThanOrEqual(it.alone);
  });

  it("a list that bills boards by area: the order is the pieces' own prices", () => {
    const t = PRODUCT_TEMPLATES.pedestal!;
    const o = priceOrder([{ template: t, params: defaultParams(t), quantity: 3 }], priceListDemo);
    expect(o.total).toBe(o.alone);
  });
});
