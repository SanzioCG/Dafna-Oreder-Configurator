import { describe, expect, it } from 'vitest';
import {
  FAMILY_MODELS,
  computeBom,
  computePrice,
  currentTemplate,
  generate,
  hingeCount,
  nestBoards,
  nestParts,
  panelPart,
  priceListDemo,
  priceOrder,
  type GenerateResult,
  type Panel,
  type Params,
  type PriceList,
} from '../src/index.js';

/**
 * ADR-045: prices worked out by hand. The other tests compare the price with itself (one part of
 * the code with another), so a wrong formula could pass; these numbers are written down. They
 * change only with a decision about the price - never adjust one just to make the test pass.
 */
const list: PriceList = {
  ...priceListDemo,
  demo: false,
  boardBilling: 'sheets',
  boardSheets: {
    ldsp_white_16: { price: 600_000, lengthMm: 2800, widthMm: 2070 },
    ldsp_kashemir_5981_16: { price: 600_000, lengthMm: 2800, widthMm: 2070 },
    egger_h3710_st12_16: { price: 800_000, lengthMm: 2800, widthMm: 2070 },
    hdf_white_3: { price: 180_000, lengthMm: 2800, widthMm: 2070 },
  },
  edgePerM: 4_000,
  laborPerM2: 40_000,
  assembly: { wardrobe: 100_000 },
  services: [],
  markupPct: 25,
  roundTo: 1000,
};

const none = { bandId: null, thicknessMm: 0 };
const band = { bandId: 'pvc', thicknessMm: 1 };
const board = (id: string, lengthMm: number, widthMm: number, edges: object) =>
  ({
    id,
    role: 'side',
    material: 'ldsp_white_16',
    lengthMm,
    widthMm,
    thicknessMm: 16,
    grainDirection: 'length',
    edges: { front: none, back: none, left: none, right: none, ...edges },
  }) as unknown as Panel;

describe('ADR-045 prices written down by hand', () => {
  it('two boards: the sheet, the band, the work, the assembly, the profit', () => {
    const result = {
      panels: [
        // 0.5 m²; banded on one long and one short side: 1.0 + 0.5 = 1.5 m
        board('a', 1000, 500, { front: band, left: band }),
        // 0.8 m²; banded all round: 2 x 2.0 + 2 x 0.4 = 4.8 m
        board('b', 2000, 400, { front: band, back: band, left: band, right: band }),
      ],
      rails: [],
      hardware: [{ ref: 'hinge_samet_master_0', qty: 3 }],
    } as unknown as GenerateResult;
    const template = currentTemplate('modest-wardrobe')!;
    const bom = computeBom(template, {} as Params, result);
    const p = computePrice(bom, { catalogVersion: 'x', materials: [] } as never, list, 'wardrobe', {
      ldsp_white_16: 1,
    });
    expect(p.boards).toBe(600_000);
    expect(p.edges).toBe(25_200); // 6.3 m x 4 000
    expect(p.labor).toBe(52_000); // 1.3 m² x 40 000
    expect(p.hardware).toBe(36_600); // 3 x 12 200
    expect(p.assembly).toBe(100_000);
    expect(p.subtotal).toBe(813_800);
    expect(p.markup).toBe(203_450);
    expect(p.total).toBe(1_017_000); // 1 017 250 to the nearest 1 000
  });

  const sizes: [string, Params, number][] = [
    ['modest-wardrobe', {}, 1552000],
    [
      'modest-wardrobe',
      { width: 1000, height: 2100, depth: 600, decor: 'egger_h3710_st12_16' },
      3301000,
    ],
    ['modest-office', { width: 900, height: 2000, depth: 450 }, 2644000],
    ['modest-desk', { width: 1400, depth: 600 }, 910000],
    ['modest-pedestal-3', { drawers: 4 }, 1521000],
  ];
  it.each(sizes)('%s %o', (id, params, total) => {
    const o = priceOrder([{ template: currentTemplate(id)!, params, quantity: 1 }], list);
    expect(o.items[0]!.problems).toEqual([]);
    expect(o.total).toBe(total);
  });

  it('hinges: the height limits exactly', () => {
    expect([900, 901, 1600, 1601, 2000, 2001, 2600].map((h) => hingeCount(h))).toEqual([
      2, 3, 3, 4, 4, 5, 5,
    ]);
  });

  it('a wood board keeps its grain along the sheet, a plain one may turn', () => {
    const p = board('a', 1000, 2100, {});
    expect(panelPart({ ...p, material: 'egger_h3710_st12_16' })).toMatchObject({
      lengthMm: 1000,
      widthMm: 2100,
      turn: false,
    });
    expect(panelPart(p).turn).toBe(true);
  });
});

describe('ADR-045 raskroy: no sheet too many', () => {
  const sheets = (id: string, params: Params) =>
    nestBoards(generate(currentTemplate(id)!, params)).reduce(
      (n, b) => n + b.nest.sheets.length,
      0,
    );

  it('a wider cabinet no longer takes fewer sheets than a narrower one', () => {
    const at = (width: number) =>
      sheets('modest-wardrobe', {
        width,
        height: 2000,
        depth: 400,
        shelves: 5,
        interior1: 'shelves',
      });
    expect([at(700), at(800)]).toEqual([2, 2]);
  });

  it('the same parts always give the same raskroy, whatever way found it', () => {
    const parts = Array.from({ length: 14 }, (_, i) => ({
      id: `p${i}`,
      lengthMm: 300 + ((i * 377) % 1500),
      widthMm: 250 + ((i * 211) % 600),
      turn: i % 2 === 0,
    }));
    expect(nestParts(parts)).toEqual(nestParts(parts));
  });

  it('a part that fits no sheet is a problem of the price, never silently left out', () => {
    const o = priceOrder(
      [
        {
          template: currentTemplate('modest-wardrobe')!,
          params: {},
          quantity: 1,
        },
      ],
      {
        ...list,
        boardSheets: {
          ...list.boardSheets,
          ldsp_kashemir_5981_16: { price: 600_000, lengthMm: 1500, widthMm: 1000 },
        },
      },
    );
    expect(o.items[0]!.problems.length).toBeGreaterThan(0);
  });

  it('every model the site shows builds and nests by default', () => {
    for (const t of FAMILY_MODELS)
      for (const b of nestBoards(generate(t, {})))
        expect(b.nest.tooLarge, t.templateId).toEqual([]);
  });
});
