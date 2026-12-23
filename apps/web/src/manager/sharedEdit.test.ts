import type { PriceList } from '@dafna/engine';
import { describe, expect, it } from 'vitest';
import type { MaterialDraft } from './model';
import { mergeWork, type Work } from './sharedEdit';

const base: Work = {
  list: {
    priceListVersion: 'live-1',
    markupPct: 30,
    edgePerM: 3000,
    boardSheets: {
      a: { price: 100, lengthMm: 2800, widthMm: 2070 },
      b: { price: 200, lengthMm: 2800, widthMm: 2070 },
    },
    services: [
      { id: 's_1', name: 'Kesish', basis: 'm2', products: [], price: 10 },
      { id: 's_2', name: 'Yetkazish', basis: 'product', products: [], price: 20 },
    ],
  } as unknown as PriceList,
  draft: {
    materials: [],
    hardware: [],
    textures: {},
    collections: { MODEST: { decors: ['a', 'b'], sizes: { m1: { width: [600, 900] } } } },
  },
};
const copy = () => structuredClone(base);
const board = (x: Partial<MaterialDraft>): MaterialDraft => ({
  kind: 'ldsp',
  name: 'ЛДСП Кашемир',
  code: '5981 BS',
  thicknessMm: 16,
  colorHex: '#cbc4ba',
  group: 'plain',
  usage: ['corpus'],
  visible: true,
  grain: false,
  moistureResistant: false,
  ...x,
});

describe('two people on the same prices and collections (founder 2026-12-23)', () => {
  it('each keeps what they changed', () => {
    const mine = copy();
    mine.list.boardSheets!.a!.price = 111;
    mine.draft.collections!.MODEST!.decors = ['b', 'c'];
    mine.list.services!.splice(0, 1);
    const theirs = copy();
    theirs.list.priceListVersion = 'live-2';
    theirs.list.boardSheets!.b!.price = 222;
    theirs.list.markupPct = 35;
    theirs.list.services!.push({ id: 's_x', name: 'Bezak', basis: 'm2', products: [], price: 5 });
    theirs.draft.collections!.MODEST!.decors = ['a', 'b', 'd'];
    theirs.draft.collections!.MODEST!.sizes = { m1: { width: [600, 750, 900] } };

    const r = mergeWork(base, mine, theirs);
    expect(r.clashes).toEqual([]);
    expect(r.list.boardSheets!.a!.price).toBe(111);
    expect(r.list.boardSheets!.b!.price).toBe(222);
    expect(r.list.markupPct).toBe(35);
    expect(r.list.priceListVersion).toBe('live-2');
    expect(r.list.services!.map((s) => s.id)).toEqual(['s_2', 's_x']);
    expect(r.draft.collections!.MODEST).toEqual({
      decors: ['b', 'd', 'c'],
      sizes: { m1: { width: [600, 750, 900] } },
    });
  });

  it('the same value changed by both is a clash: mine stays and is named', () => {
    const mine = copy();
    mine.list.boardSheets!.a!.price = 111;
    const theirs = copy();
    theirs.list.boardSheets!.a!.price = 999;
    const r = mergeWork(base, mine, theirs);
    expect(r.clashes).toEqual(['list.boardSheets.a.price']);
    expect(r.list.boardSheets!.a!.price).toBe(111);
    // both typed the same price: nothing to ask
    theirs.list.boardSheets!.a!.price = 111;
    expect(mergeWork(base, mine, theirs).clashes).toEqual([]);
  });

  it('a board both picked from 1C is added once, under the id it already has', () => {
    const mine = copy();
    mine.draft.materials = [
      board({
        erpArticle: '5981 BS',
        erpKey: 'k-1',
        erpPrice: 329_400,
        erpSheet: { lengthMm: 2500, widthMm: 1830 },
      }),
    ];
    mine.draft.collections!.MODEST!.decors = ['a', 'b', 'erp:k-1'];
    const theirs = copy();
    theirs.draft.materials = [board({ id: 'x_m4' })];
    const r = mergeWork(base, mine, theirs);
    expect(r.draft.materials.map((m) => m.id)).toEqual(['x_m4']);
    expect(r.draft.collections!.MODEST!.decors).toEqual(['a', 'b', 'x_m4']);
    expect(r.list.erpKeys).toEqual({ x_m4: 'k-1' });
    expect(r.list.boardSheets!.x_m4).toEqual({ price: 329_400, lengthMm: 2500, widthMm: 1830 });

    // the same name, but another 1C item: two boards
    theirs.list.erpKeys = { x_m4: 'k-2' };
    expect(mergeWork(base, mine, theirs).draft.materials).toHaveLength(2);
  });
});
