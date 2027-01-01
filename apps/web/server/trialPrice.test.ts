import {
  applyCatalogExtension,
  EMPTY_EXTENSION,
  priceListDemo,
  priceSourceOf,
  type PriceList,
} from '@dafna/engine';
import { afterEach, describe, expect, it } from 'vitest';
import { applyErpPrices } from '../src/manager/erpApply';
import { CachedCatalog, MemoryCatalogStore } from './catalog';
import { priceListToRows, rowsToPriceList } from './priceSheet';
import { CachedPrices, MemoryPriceStore, handleManager, type ManagerDeps } from './prices';
import { RateLimiter } from './rateLimit';
import { usersAuth } from './testAuth';

afterEach(() => applyCatalogExtension(EMPTY_EXTENSION));

const foot = { kind: 'foot', brand: 'Mahalliy', model: 'Nojka', newKey: 'f1' };
const board = {
  kind: 'ldsp',
  name: 'Xitoy yong‘oq',
  thicknessMm: 16,
  colorHex: '#aa8866',
  usage: ['corpus'],
  newKey: 'b1',
  erpSheet: { lengthMm: 2750, widthMm: 1830 },
};
const source = (list: PriceList, kind: 'hardware' | 'board', ref: string) =>
  priceSourceOf(
    { kind, ref },
    kind === 'board' ? list.boardSheets![ref]!.price : list.hardware[ref]!,
    list,
  );

async function save(role: 'manager' | 'assistant', catalog: unknown) {
  const store = new MemoryPriceStore();
  await store.save({ ...structuredClone(priceListDemo), demo: false }, 'x');
  const catalogStore = new MemoryCatalogStore();
  const deps: ManagerDeps = {
    store,
    prices: new CachedPrices(store, 0),
    catalogStore,
    catalog: new CachedCatalog(catalogStore, 0),
    auth: usersAuth({ as: { login: 'n', name: 'N', role } }),
    limiter: new RateLimiter(100, 60_000),
    now: () => new Date('2027-01-01T10:00:00Z'),
  };
  const res = await handleManager(
    new Request('http://x/api/manager', {
      method: 'PUT',
      headers: { 'content-type': 'application/json', 'x-test-staff': 'as' },
      body: JSON.stringify({ list: { ...priceListDemo, demo: false }, catalog }),
    }),
    deps,
  );
  expect(res.status).toBe(200);
  // through the sheet and back
  return rowsToPriceList(priceListToRows(store.saved!.list, 'x'))!.list;
}

describe('ADR-060 update: what nobody has a price of gets a trial one', () => {
  for (const role of ['manager', 'assistant'] as const)
    it(`a fitting and a board without a price, saved by the ${role}`, async () => {
      const list = await save(role, { hardware: [foot], materials: [board] });
      expect(list.hardware.x_h1).toBe(3000);
      // 95 000 a m2 of a 2750 x 1830 sheet
      expect(list.boardSheets!.x_m1!.price).toBe(478_000);
      expect(source(list, 'hardware', 'x_h1')).toBe('demo');
      expect(source(list, 'board', 'x_m1')).toBe('demo');
      // the real price typed, or the same one confirmed
      const typed = { ...list, hardware: { ...list.hardware, x_h1: 4000 } };
      expect(source(typed, 'hardware', 'x_h1')).toBe('entered');
      expect(source({ ...list, confirmed: { x_h1: 3000 } }, 'hardware', 'x_h1')).toBe('entered');
    });

  it('one taken from 1C without a usable price waits for 1C, a typed one stays', async () => {
    const list = await save('manager', {
      hardware: [
        { ...foot, erpArticle: 'A-1' },
        { ...foot, model: 'B', newKey: 'f2', erpPrice: 4000 },
      ],
    });
    expect(list.hardware.x_h1 ?? 0).toBe(0);
    expect(list.hardware.x_h2).toBe(4000);
    expect(list.trial).toBeUndefined();
  });

  it("1C's first real price is not held against a trial one, and ends it", async () => {
    const list = await save('manager', { hardware: [foot], materials: [board] });
    const linked = { ...list, erpCodes: { x_h1: 'F-1', x_m1: 'B-1' } };
    const at = (name: string, unit: string, price: number) => ({
      name,
      unit,
      price,
      currency: 'сум',
      stock: 1,
    });
    const r = applyErpPrices(linked, {
      'F-1': at('Опора', 'шт', 9000),
      'B-1': at('ЛДСП 2750*1830 16мм', 'лист', 900_000),
    });
    expect(r.held).toEqual([]);
    expect(r.list.hardware.x_h1).toBe(9000);
    expect(r.list.boardSheets!.x_m1!.price).toBe(900_000);
    expect(r.list.trial).toEqual({});
  });
});
