import { describe, expect, it } from 'vitest';
import {
  FAMILY_MODELS,
  costOf,
  defaultParams,
  priceListDemo,
  priceOrder,
  type CostSettings,
  type PriceList,
} from '../src/index.js';

const list: PriceList = {
  ...priceListDemo,
  demo: false,
  boardBilling: 'sheets',
  boardSheets: {
    ldsp_kashemir_5981_16: { price: 600_000, lengthMm: 2800, widthMm: 2070 },
    ldsp_white_16: { price: 500_000, lengthMm: 2800, widthMm: 2070 },
  },
  erpCodes: { ldsp_kashemir_5981_16: '5981 BS' },
  laborPerM2: 0,
  assembly: {},
  services: [
    { id: 's_labor', name: 'Ish haqi', basis: 'm2', products: [], price: 35_000 },
    { id: 's_edge', name: 'Kromkalash', basis: 'edge_m', products: [], price: 0 },
    { id: 's_ship', name: 'Yetkazish', basis: 'product', products: ['desk'], price: 50_000 },
    { id: 's_other', name: 'Boshqa', basis: 'pct', products: [], price: 10 },
    { id: 's_oval', name: 'Oval', basis: 'manual_m', products: [], price: 9_000 },
  ],
};
const model = (id: string) => FAMILY_MODELS.find((m) => m.templateId === id)!;
const priced = (id: string, l = list, quantity = 1) => {
  const template = model(id);
  return {
    type: template.productType,
    ...priceOrder([{ template, params: defaultParams(template), quantity }], l).items[0]!,
  };
};
const cost = (id: string, settings?: Partial<CostSettings>, l = list) => {
  const p = priced(id, l);
  return costOf(p.breakdown, l, p.type, { off: [], extra: [], ...settings });
};

describe('ADR-048 the cost of a product', () => {
  it("every model: the cost is the configurator's price before the profit", () => {
    const old: PriceList = {
      ...list,
      laborPerM2: 40_000,
      assembly: { desk: 70_000 },
      services: [],
    };
    for (const l of [list, old, { ...priceListDemo, boardBilling: 'sheets' as const }])
      for (const m of FAMILY_MODELS)
        expect(cost(m.templateId, {}, l).total, m.templateId).toBe(
          priced(m.templateId, l).breakdown.subtotal,
        );
  });

  it('a switched-off item stays in the list and leaves the total; the % follows', () => {
    const all = cost('modest-workdesk-1');
    const without = cost('modest-workdesk-1', { off: ['edge'] });
    const edge = all.lines.find((l) => l.item === 'edge')!;
    expect(edge.cost).toBeGreaterThan(0);
    expect(without.lines.find((l) => l.item === 'edge')).toMatchObject({ on: false });
    expect(all.total - without.total).toBeCloseTo(edge.cost * 1.1, -1);
  });

  it("B2B's own items: per m², per piece, for some products only", () => {
    const extra: CostSettings['extra'] = [
      { id: 'b_pack', name: 'Qadoq', basis: 'product', products: [], price: 20_000 },
      { id: 'b_cab', name: 'Shkaf', basis: 'product', products: ['wardrobe'], price: 99_000 },
    ];
    const own = cost('modest-workdesk-1', { extra });
    expect(own.lines.find((l) => l.item === 'b_pack')).toMatchObject({
      cost: 20_000,
      source: 'entered',
    });
    expect(own.lines.some((l) => l.item === 'b_cab')).toBe(false);
    expect(own.total - cost('modest-workdesk-1').total).toBe(22_000); // + 10 %
  });

  it('says which price is real: 1C, typed, trial, none', () => {
    const source = (c: ReturnType<typeof cost>, item: string) =>
      c.lines.find((l) => l.item === item)?.source;
    const c = cost('modest-workdesk-1');
    expect(source(c, 'board')).toBe('erp');
    expect(source(c, 'edge')).toBe('demo');
    expect(source(c, 's_labor')).toBe('demo');
    expect(source(c, 's_edge')).toBe('none');
    expect(source(c, 's_ship')).toBe('entered');
    expect(c.unpriced).toBe(1);
    expect(c.demo).toBeGreaterThan(0);
    expect(c.demo).toBeLessThan(c.total);
    // a board 1C does not have: the office types its sheet price (founder 2026-12-29)
    const typed = cost('modest-workdesk-1', {}, { ...list, erpCodes: {} });
    expect(source(typed, 'board')).toBe('entered');
    // no sheet price of its own: the demo list's price per m²
    const bare = cost('modest-workdesk-1', {}, { ...list, erpCodes: {}, boardSheets: {} });
    expect(source(bare, 'board')).toBe('demo');
    // 1C's price jumped and waits: ours is not to be trusted
    const held = { at: '', updated: 0, notFound: [], noPrice: [], currency: [] };
    const waiting = cost(
      'modest-workdesk-1',
      {},
      {
        ...list,
        erpSync: { ...held, held: [{ id: 'ldsp_kashemir_5981_16', from: 1, to: 2 }] },
      },
    );
    expect(source(waiting, 'board')).toBe('demo');
    // the founder's own figure for the lifting frame is no trial price
    expect(source(cost('tinario-desk-1'), 'hw_lift_frame')).toBe('entered');
    // nothing saved: everything is a trial price
    const none = cost('modest-workdesk-1', {}, priceListDemo);
    expect(none.demo).toBe(none.total);
  });
});
