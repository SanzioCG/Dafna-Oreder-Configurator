// @vitest-environment node
import { priceListDemo, type PriceList } from '@dafna/engine';
import { describe, expect, it } from 'vitest';
import { refreshErpPrices } from './erpRefresh';
import { acceptHeld, applyErpPrices, linkErp } from '../src/manager/erpApply';
import type { ErpConfig, ErpPrice } from './erp1c';
import { priceListToRows, rowsToPriceList } from './priceSheet';
import { MemoryPriceStore, parsePriceList } from './prices';

const cfg: ErpConfig = { url: 'https://1c.example/', token: 't', priceType: 'p' };
const price = (name: string, value: number | null, unit = 'шт'): ErpPrice => ({
  name,
  unit,
  price: value,
  currency: 'UZS',
  stock: 3,
});

/** a list as the manager page saved it, with three items linked to 1C */
function savedList(): PriceList {
  const parsed = parsePriceList(
    {
      ...priceListDemo,
      erpCodes: {
        ldsp_kashemir_01901_16: 'K-01901',
        foot_bingo_20: 'FN004',
        handle_rim_160: 'FR014',
      },
    },
    'live-2026-12-01 10:00',
  );
  if (!parsed.ok) throw new Error(parsed.field);
  return parsed.list;
}

async function setup() {
  const store = new MemoryPriceStore();
  await store.save(savedList(), '2026-12-01 10:00');
  return store;
}

// 01:00 UTC = 06:00 in Tashkent
const now = () => new Date('2026-12-02T01:00:00Z');

describe("founder 2026-12-01: 1C's prices refresh by themselves every day", () => {
  it('nothing saved or nothing linked yet: nothing to do', async () => {
    const empty = new MemoryPriceStore();
    expect(await refreshErpPrices({ erp: cfg, store: empty, now })).toEqual({
      status: 'nothing_to_do',
      reason: 'no_list',
    });
    await empty.save({ ...savedList(), erpCodes: {} }, '2026-12-01 10:00');
    expect(await refreshErpPrices({ erp: cfg, store: empty, now })).toEqual({
      status: 'nothing_to_do',
      reason: 'nothing_linked',
    });
  });

  it("takes each linked item's price (a board per m² onto its 4.57 sheet) and saves it with a report", async () => {
    const store = await setup();
    const asked: string[][] = [];
    const report = await refreshErpPrices({
      erp: cfg,
      store,
      now,
      prices: async (_c, articles) => {
        asked.push(articles);
        return {
          'K-01901': price('ЛДСП Кашемир 4.57 кв. УФА', 100000, 'кв.м'),
          FN004: price('Бинго 2 см', 3500),
        };
      },
    });
    expect(asked).toEqual([['K-01901', 'FN004', 'FR014']]);
    expect(report).toMatchObject({ status: 'refreshed', changed: true });
    const saved = store.saved!;
    // a changed list is a new version: the refresh's time (Tashkent)
    expect(saved.updatedAt).toBe('2026-12-02 06:00');
    expect(saved.list.priceListVersion).toBe('live-2026-12-02 06:00');
    expect(saved.list.boardSheets?.ldsp_kashemir_01901_16).toEqual({
      price: Math.round((100000 * 2500 * 1830) / 1e6),
      lengthMm: 2500,
      widthMm: 1830,
    });
    expect(saved.list.hardware.foot_bingo_20).toBe(3500);
    expect(saved.list.erpSync).toEqual({
      at: '2026-12-02 06:00',
      updated: 2,
      notFound: ['handle_rim_160'],
      noPrice: [],
      currency: [],
    });
  });

  it("the same prices again: the manager's save time stays, the report is new", async () => {
    const store = await setup();
    const same = async () => ({
      'K-01901': price('ЛДСП Кашемир 4.57 кв. УФА', 100000, 'кв.м'),
      FN004: price('Бинго 2 см', 3500),
      FR014: price('Ручка рим 160мм', 15000),
    });
    await refreshErpPrices({ erp: cfg, store, now, prices: same });
    const first = store.saved!.updatedAt;
    const later = () => new Date('2026-12-03T01:00:00Z');
    const report = await refreshErpPrices({ erp: cfg, store, now: later, prices: same });
    expect(report).toMatchObject({ status: 'refreshed', changed: false });
    expect(store.saved!.updatedAt).toBe(first);
    expect(store.saved!.list.erpSync?.at).toBe('2026-12-03 06:00');
  });

  it('1C does not answer: the prices stay, the report says so', async () => {
    const store = await setup();
    const before = store.saved!.list;
    const report = await refreshErpPrices({
      erp: cfg,
      store,
      now,
      prices: async () => {
        throw new Error('erp_503');
      },
    });
    expect(report).toMatchObject({ status: 'erp_unavailable', sync: { failed: true } });
    expect(store.saved!.updatedAt).toBe('2026-12-01 10:00');
    expect(store.saved!.list.hardware).toEqual(before.hardware);
    expect(store.saved!.list.erpSync).toMatchObject({ failed: true, updated: 0 });
  });

  it("the report lives in the Google Sheet tab and survives the manager's next save", () => {
    const list: PriceList = {
      ...savedList(),
      erpSync: {
        at: '2026-12-02 06:00',
        updated: 2,
        notFound: ['handle_rim_160'],
        noPrice: ['foot_bingo_20'],
        currency: [],
      },
    };
    const back = rowsToPriceList(priceListToRows(list, '2026-12-02 06:00'));
    expect(back?.list.erpSync).toEqual(list.erpSync);
    const failed = rowsToPriceList(
      priceListToRows({ ...list, erpSync: { ...list.erpSync!, failed: true } }, '2026-12-02 06:00'),
    );
    expect(failed?.list.erpSync?.failed).toBe(true);
    const parsed = parsePriceList(list, 'live-x');
    expect(parsed.ok && parsed.list.erpSync).toEqual(list.erpSync);
  });

  it('ADR-045: a price that jumped is not taken; it waits in the sheet for the manager', async () => {
    const store = await setup();
    const first = store.saved!.list;
    const report = await refreshErpPrices({
      erp: cfg,
      store,
      now,
      prices: async () => ({
        'K-01901': price('ЛДСП Кашемир 4.57 кв. УФА', 100000, 'кв.м'),
        // a slipped zero, and a pack's price in place of one handle's
        FN004: price('Бинго 2 см', 300),
        FR014: price('Ручка рим 160мм (100 шт)', 1_500_000, 'упак'),
      }),
    });
    expect(report).toMatchObject({ status: 'refreshed', sync: { updated: 1 } });
    const saved = store.saved!.list;
    expect(saved.hardware.foot_bingo_20).toBe(first.hardware.foot_bingo_20);
    expect(saved.hardware.handle_rim_160).toBe(first.hardware.handle_rim_160);
    const held = [
      { id: 'foot_bingo_20', from: 3000, to: 300 },
      { id: 'handle_rim_160', from: 15000, to: 1_500_000 },
    ];
    expect(saved.erpSync?.held).toEqual(held);
    // the next night the board falls 100 times
    await refreshErpPrices({
      erp: cfg,
      store,
      now,
      prices: async () => ({ 'K-01901': price('ЛДСП Кашемир 4.57 кв. УФА', 1000, 'кв.м') }),
    });
    const board = store.saved!.list;
    expect(board.boardSheets?.ldsp_kashemir_01901_16?.price).toBe(457500);
    const waits = board.erpSync!.held!;
    expect(waits).toEqual([
      {
        id: 'ldsp_kashemir_01901_16',
        from: 457500,
        to: 4575,
        sheet: { lengthMm: 2500, widthMm: 1830 },
      },
    ]);
    // the sheet keeps them; accepted, they are in the list and leave the report
    const back = rowsToPriceList(priceListToRows(board, '2026-12-02 06:00'))!.list;
    expect(back.erpSync?.held).toEqual(waits);
    const taken = acceptHeld(back, waits);
    expect(taken.boardSheets?.ldsp_kashemir_01901_16?.price).toBe(4575);
    expect(taken.erpSync?.held).toEqual([]);
  });

  it('ADR-045: a normal change is taken; another sheet size of the same m² price is no jump', () => {
    const list: PriceList = {
      ...savedList(),
      boardSheets: { ldsp_kashemir_01901_16: { price: 600000, lengthMm: 2800, widthMm: 2070 } },
    };
    const r = applyErpPrices(list, {
      'K-01901': price('ЛДСП Кашемир 4.57', 473000, 'лист'),
      FN004: price('Бинго 2 см', 3800),
      FR014: price('Ручка', 11000),
    });
    expect(r.held).toEqual([]);
    expect(r.updated).toHaveLength(3);
  });
});

describe('ADR-045: a link names the exact 1C item (1C repeats its articles)', () => {
  const KEY = '115514ae-80f4-4095-9117-42bae0a43d76';
  const linked = () => ({
    ...savedList(),
    erpCodes: { ldsp_kashemir_5981_16: '5981 BS', ldsp_kashemir_01901_16: '5981 BS' },
    erpKeys: { ldsp_kashemir_5981_16: KEY },
  });

  it('the picked item gives its price every day; a shared article alone gives none and is reported', async () => {
    const store = new MemoryPriceStore();
    await store.save(linked(), '2026-12-01 10:00');
    const asked: string[][] = [];
    const report = await refreshErpPrices({
      erp: cfg,
      store,
      now,
      prices: async (_c, refs) => {
        asked.push(refs);
        return {
          [KEY]: price('ЛДСП Ультрадекор 4,575 Кашемир 16мм', 329400),
          '5981 BS': { ...price('ЛМДФ Ультрадекор 5,175 Кашемир 16мм', null), ambiguous: true },
        };
      },
    });
    expect(asked).toEqual([[KEY, '5981 BS']]);
    expect(report).toMatchObject({ sync: { updated: 1, ambiguous: ['ldsp_kashemir_01901_16'] } });
    const list = (await store.load())!.list;
    expect(list.boardSheets!.ldsp_kashemir_5981_16).toEqual({
      price: 329400,
      lengthMm: 2500,
      widthMm: 1830,
    });
    expect(list.boardSheets!.ldsp_kashemir_01901_16).toBeUndefined();
  });

  it('the key and the report survive the sheet; a key without an article is dropped', () => {
    const parsed = parsePriceList(
      {
        ...linked(),
        erpKeys: { ldsp_kashemir_5981_16: KEY, hdf_white_3: KEY },
        erpSync: {
          at: '2026-12-02 06:00',
          updated: 1,
          notFound: [],
          noPrice: [],
          currency: [],
          ambiguous: ['ldsp_kashemir_01901_16'],
        },
      },
      'live-x',
    );
    if (!parsed.ok) throw new Error(parsed.field);
    expect(parsed.list.erpKeys).toEqual({ ldsp_kashemir_5981_16: KEY });
    const back = rowsToPriceList(priceListToRows(parsed.list, 'x'))!.list;
    expect(back.erpKeys).toEqual(parsed.list.erpKeys);
    expect(back.erpCodes).toEqual(parsed.list.erpCodes);
    expect(back.erpSync).toEqual(parsed.list.erpSync);
  });

  it('an article typed by hand drops the key of the item picked before', () => {
    const list = linkErp(linked(), 'ldsp_kashemir_5981_16', '5981 PE');
    expect(list.erpKeys).toEqual({});
    expect(list.erpCodes!.ldsp_kashemir_5981_16).toBe('5981 PE');
  });
});
