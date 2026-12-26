import { describe, expect, it } from 'vitest';
import {
  B2B_MODELS,
  FAMILY_MODELS,
  allMaterials,
  boardThickness,
  buildB2b,
  checkB2bPiece,
  costGoods,
  costPieces,
  defaultParams,
  erpPickId,
  generate,
  getMaterial,
  newB2bPiece,
  priceListDemo,
  priceOrder,
  type B2bPiece,
  type CostPiece,
  type CostPick,
  type Panel,
} from '../src/index.js';

const list = { ...priceListDemo, boardBilling: 'sheets' as const };
const thickness = boardThickness(allMaterials.materials);
const known = (id: string) => getMaterial(allMaterials, id) !== undefined;
const build = (p: B2bPiece) => buildB2b(p, thickness);
const own = (p: B2bPiece, more: Partial<CostPiece> = {}): CostPiece => ({
  productType: B2B_MODELS.find((m) => m.id === p.model)!.productType,
  result: build(p),
  quantity: 1,
  swap: {},
  counts: {},
  added: [],
  ...more,
});
const cost = (...pieces: CostPiece[]) => costPieces(pieces, list, allMaterials);
const pick = (n: number, more: Partial<CostPick> = {}): CostPick => ({
  id: erpPickId(`0000000${n}-0000-0000-0000-000000000000`),
  name: `1C ${n}`,
  price: 10_000,
  ...more,
});

/** min / max corners of a board (rotations are multiples of 90°) */
const box = (p: Panel) => {
  const size =
    p.rotation[0] === 90
      ? [p.lengthMm, p.widthMm, p.thicknessMm]
      : p.rotation[2] === 90
        ? [p.thicknessMm, p.lengthMm, p.widthMm]
        : [p.lengthMm, p.thicknessMm, p.widthMm];
  return p.position.map((c, i) => [c - size[i]! / 2, c + size[i]! / 2] as const);
};
const overlap = (a: Panel, b: Panel) =>
  Math.min(
    ...[0, 1, 2].map((i) => {
      const [x, y] = [box(a)[i]!, box(b)[i]!];
      return Math.min(x[1], y[1]) - Math.max(x[0], y[0]);
    }),
  );

const sizes = (m: (typeof B2B_MODELS)[number], end: 0 | 1): B2bPiece => ({
  ...newB2bPiece(m.id),
  width: m.width[end],
  depth: m.depth[end],
  height: m.height[end],
});

describe("ADR-048 B2B's own furniture", () => {
  it('every kind, smallest to largest: inside its size, no board through another', () => {
    for (const m of B2B_MODELS)
      for (const p of [newB2bPiece(m.id), sizes(m, 0), sizes(m, 1)]) {
        // two compartments do not fit the narrowest cabinet
        if (m.shape === 'cabinet') p.sections = p.sections.slice(0, Math.floor(p.width / 250));
        expect(checkB2bPiece(p, known), m.id).toEqual(p);
        const { panels, dimensions: d } = build(p);
        const whole = [d!.widthMm, d!.heightMm, d!.depthMm];
        for (const x of panels) {
          expect(Math.min(x.lengthMm, x.widthMm, x.thicknessMm), `${m.id} ${x.id}`).toBeGreaterThan(
            0,
          );
          box(x).forEach(([a, b], i) => {
            expect(a, `${m.id} ${x.id}`).toBeGreaterThanOrEqual(-0.01);
            expect(b, `${m.id} ${x.id}`).toBeLessThanOrEqual(whole[i]! + 0.01);
          });
        }
        expect(new Set(panels.map((x) => x.id)).size).toBe(panels.length);
        const boards = panels.filter((x) => x.role !== 'frame');
        for (const [i, a] of boards.entries())
          for (const b of boards.slice(i + 1))
            expect(overlap(a, b), `${m.id} ${p.width}: ${a.id} x ${b.id}`).toBeLessThan(0.01);
      }
  });

  it('a cabinet is put together freely: drawers, a rail, shelves, doors', () => {
    const p: B2bPiece = {
      ...newB2bPiece('b2b-wardrobe'),
      width: 1600,
      height: 2200,
      sections: [
        { shelves: 1, drawers: 0, rail: true },
        { shelves: 3, drawers: 2, rail: false },
      ],
    };
    const r = build(p);
    const count = (role: string) => r.panels.filter((x) => x.role === role).length;
    const qty = (ref: string) => r.hardware.find((h) => h.ref === ref)?.qty ?? 0;
    expect(count('door')).toBe(4);
    expect(count('drawer_front')).toBe(2);
    expect(count('partition')).toBe(1);
    expect(r.rails).toHaveLength(1);
    expect(qty('slide_samet_so_ball')).toBe(2);
    expect(qty('handle_rim_160')).toBe(6);
    expect(qty('plate_samet_5')).toBe(qty('hinge_samet_master_0') + qty('hinge_samet_master_8'));
    for (const [i, a] of r.panels.entries())
      for (const b of r.panels.slice(i + 1))
        expect(overlap(a, b), `${a.id} x ${b.id}`).toBeLessThan(0.01);
    expect(build({ ...p, sections: [p.sections[1]!] }).notes).toContain('long_shelf');
  });

  it('refuses what it cannot build', () => {
    const p = newB2bPiece('b2b-wardrobe');
    const bad: Partial<Record<keyof B2bPiece, unknown>>[] = [
      { model: 'modest-desk' },
      { width: 9000 },
      { width: 900.5 },
      { body: 'nothing' },
      { sections: [] },
      { sections: Array.from({ length: 5 }, () => ({ shelves: 1, drawers: 0, rail: false })) },
      { sections: [{ shelves: 99, drawers: 0, rail: false }] },
      { doors: 'glass' },
    ];
    for (const b of bad) expect(checkB2bPiece({ ...p, ...b }, known), JSON.stringify(b)).toBeNull();
    expect(checkB2bPiece({ ...newB2bPiece('b2b-pedestal'), drawers: 0 }, known)).toBeNull();
  });
});

describe('ADR-048 the cost of a request', () => {
  it("a site model costs in it what the configurator's own calculation says", () => {
    for (const template of FAMILY_MODELS) {
      const params = defaultParams(template);
      const [item] = cost({
        template,
        productType: template.productType,
        result: generate(template, params),
        quantity: 3,
        swap: {},
        counts: {},
        added: [],
      }).items;
      const site = priceOrder([{ template, params, quantity: 3 }], list).items[0]!;
      expect(item!.total, template.templateId).toBe(site.breakdown.subtotal);
    }
  });

  it('pieces of one request share the sheets', () => {
    const desk = own(newB2bPiece('b2b-loft-desk'), { quantity: 10 });
    const pedestal = own(newB2bPiece('b2b-pedestal'), { quantity: 10 });
    const r = cost(desk, pedestal);
    expect(r.items.every((i) => i.total < i.alone)).toBe(true);
    expect(r.boards.every((b) => Number.isInteger(b.sheets))).toBe(true);
    // the tube has no price yet: said, not guessed
    const tube = r.items[0]!.lines.find((l) => l.ref === 'b2b_tube_30')!;
    expect(tube).toMatchObject({ source: 'none', cost: 0, unit: 'm' });
    expect(r.items[0]!.unpriced).toBeGreaterThan(0);
  });

  it('any 1C item in the place of ours, another count, one more added', () => {
    const p = newB2bPiece('b2b-pedestal');
    const before = cost(own(p)).items[0]!;
    const slide = before.lines.find((l) => l.own === 'slide_samet_so_ball')!;
    const after = cost(
      own(p, {
        swap: { slide_samet_so_ball: pick(1, { price: 100_000 }) },
        counts: { handle_rim_160: 0 },
        added: [{ pick: pick(2, { price: 7_000 }), qty: 4 }],
      }),
    ).items[0]!;
    const handles = before.lines.find((l) => l.own === 'handle_rim_160')!;
    expect(after.total - before.total).toBe(3 * 100_000 - slide.cost - handles.cost + 28_000);
    expect(after.lines.find((l) => l.own === 'slide_samet_so_ball')).toMatchObject({
      ref: pick(1).id,
      item: slide.item,
      source: 'erp',
    });
    expect(after.lines.find((l) => l.own === 'handle_rim_160')).toMatchObject({ counted: true });
    expect(after.lines.find((l) => l.added === 0)).toMatchObject({ qty: 4, cost: 28_000 });
  });

  it('a 1C board: its own sheet and price; without a price it is not guessed', () => {
    const p = newB2bPiece('b2b-shelving');
    const board = { lengthMm: 2500, widthMm: 1830, thicknessMm: 16, grain: true };
    const line = (price: number) =>
      cost(own(p, { swap: { [p.body]: pick(3, { price, board }) } })).items[0]!.lines.find(
        (l) => l.own === p.body,
      )!;
    const l = line(400_000);
    expect(l).toMatchObject({ ref: pick(3).id, source: 'erp', unitPrice: 400_000 });
    expect(l.cost).toBe(Math.round(l.sheets! * 400_000));
    expect(line(0)).toMatchObject({ cost: 0, source: 'none' });
  });

  it('a bought-in thing costs what it is bought for', () => {
    expect(costGoods('Kreslo', 1_500_000, 'site')).toMatchObject({ total: 1_500_000, unpriced: 0 });
    expect(costGoods('Divan', 0, 'erp').unpriced).toBe(1);
  });

  it('a large request is counted quickly, close to its full raskroy', () => {
    const batch = (quantity: number) =>
      cost(
        own(newB2bPiece('b2b-wardrobe'), { quantity }),
        own(newB2bPiece('b2b-pedestal'), { quantity }),
      ).items.map((i) => i.total);
    batch(110).forEach((total, i) => {
      expect(Math.abs(total / batch(30)[i]! - 1)).toBeLessThan(0.03);
    });
    const t = Date.now();
    cost(
      own(newB2bPiece('b2b-loft-desk'), { quantity: 200 }),
      own(newB2bPiece('b2b-pedestal'), { quantity: 200 }),
      ...B2B_MODELS.map((m) => own(newB2bPiece(m.id), { quantity: 10 })),
    );
    expect(Date.now() - t).toBeLessThan(3000);
  });
});
