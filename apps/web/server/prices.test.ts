// @vitest-environment node
import {
  PRODUCT_TEMPLATES,
  defaultParams,
  priceListDemo,
  wardrobeTemplate as W,
  type PriceList,
} from '@dafna/engine';
import { describe, expect, it } from 'vitest';
import { priceOfOrder } from './application';
import { CachedCatalog, MemoryCatalogStore } from './catalog';
import { priceListToRows, rowsToPriceList } from './priceSheet';
import {
  CachedPrices,
  assistantSave,
  MemoryPriceStore,
  handleManager,
  handleQuote,
  listForAssistant,
  parsePriceList,
  savedPricesOnly,
  type ManagerDeps,
  type QuoteDeps,
} from './prices';
import { RateLimiter } from './rateLimit';
import { headerAuth, usersAuth } from './testAuth';

const quoteReq = (body: unknown, headers: Record<string, string> = {}) =>
  new Request('http://x/api/quote', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
const wardrobe = {
  templateId: 'wardrobe',
  templateVersion: W.templateVersion,
  params: defaultParams(W),
};

function setup() {
  const store = new MemoryPriceStore();
  const prices = new CachedPrices(store, 0);
  const quote: QuoteDeps = { prices, auth: headerAuth('2580', '9137') };
  const manager: ManagerDeps = {
    store,
    prices,
    auth: headerAuth('9137'),
    limiter: new RateLimiter(100, 60_000),
    now: () => new Date('2026-11-23T09:05:00Z'),
  };
  return { store, prices, quote, manager };
}

const managerReq = (method: string, pin: string | null, body?: unknown) =>
  new Request('http://x/api/manager', {
    method,
    headers: { 'content-type': 'application/json', ...(pin ? { 'x-test-staff': pin } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const live = {
  markupPct: 25,
  laborPerM2: 40000,
  edgePerM: 4000,
  assembly: { wardrobe: 300000, pedestal: 100000, desk: 150000 },
  hardware: { hinge_strax: 15000 },
  boardSheets: {
    ldsp_white_16: { price: 579600, lengthMm: 2800, widthMm: 2070 },
    // ADR-045: every board of the product priced, or the customer gets no number
    hdf_white_3: { price: 180000, lengthMm: 2800, widthMm: 2070 },
  },
};

interface QuoteBody {
  total: number;
  demo: boolean;
  breakdown?: {
    assembly: number;
    markup: number;
    subtotal: number;
    lines: { ref: string; cost: number; sheets?: number }[];
  };
}

describe('D-19 /api/quote: the price is computed on the server', () => {
  it('a customer gets the final number only: no costs, no profit %', async () => {
    const { quote } = setup();
    const res = await handleQuote(quoteReq(wardrobe), quote);
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(['currency', 'demo', 'priceListVersion', 'total']);
    expect(body.total).toBeGreaterThan(0);
    expect(body.demo).toBe(true); // nothing saved yet: the DEMO list
  });

  it('staff (consultant PIN) and the manager get the breakdown; a wrong PIN does not', async () => {
    const { quote } = setup();
    const get = async (h: Record<string, string>) =>
      (await (await handleQuote(quoteReq(wardrobe, h), quote)).json()) as QuoteBody;
    expect((await get({ 'x-test-staff': '2580' })).breakdown).toBeTruthy();
    expect((await get({ 'x-test-staff': '9137' })).breakdown).toBeTruthy();
    expect((await get({ 'x-test-staff': '1111' })).breakdown).toBeUndefined();
  });

  it('unknown product / version / prototype keys -> 400; GET -> 405', async () => {
    const { quote } = setup();
    for (const body of [
      { ...wardrobe, templateId: 'sofa' },
      { ...wardrobe, templateVersion: '9.9.9' },
      { ...wardrobe, templateId: '__proto__' },
      { ...wardrobe, templateVersion: 'constructor' },
      { ...wardrobe, params: null },
    ])
      expect((await handleQuote(quoteReq(body), quote)).status).toBe(400);
    expect((await handleQuote(new Request('http://x/api/quote'), quote)).status).toBe(405);
  });

  it('the website: a looping client is limited per IP; a failure is a 503 code, logged', async () => {
    const { quote } = setup();
    const limiter = new RateLimiter(2, 60_000);
    const ip = { 'x-forwarded-for': '1.2.3.4' };
    const ask = () => handleQuote(quoteReq(wardrobe, ip), { ...quote, limiter });
    expect((await ask()).status).toBe(200);
    expect((await ask()).status).toBe(200);
    const limited = await ask();
    expect(limited.status).toBe(429);
    expect(await limited.json()).toEqual({ error: { code: 'rate_limited' } });

    const logged: string[] = [];
    const broken = {
      ...quote,
      prices: {
        get: () => Promise.reject(new Error('sheets down')),
      } as unknown as typeof quote.prices,
      log: (event: string) => logged.push(event),
    };
    const failed = await handleQuote(quoteReq(wardrobe), broken);
    expect(failed.status).toBe(503);
    expect(await failed.json()).toEqual({ error: { code: 'quote_failed' } });
    expect(logged).toEqual(['quote_failed']);
  });
});

describe('D-19 /api/manager: the price list for signed-in staff (D-38)', () => {
  it('D-56: the quote always prices boards by the whole sheets of the raskroy', async () => {
    const { manager, quote, store } = setup();
    const staff = { 'x-test-staff': '9137' };
    // even a list stored before D-56 with "area" (m² x waste)
    await handleManager(managerReq('PUT', '9137', { list: live }), manager);
    await store.save({ ...store.saved!.list, boardBilling: 'area' }, store.saved!.updatedAt);
    for (const prices of [quote.prices, new CachedPrices(store, 0)]) {
      const q = (await (
        await handleQuote(quoteReq(wardrobe, staff), { ...quote, prices })
      ).json()) as QuoteBody;
      const white = q.breakdown?.lines.find((l) => l.ref === 'ldsp_white_16');
      expect(white?.sheets).toBeGreaterThan(0);
      expect(white?.cost).toBe(579600 * white!.sheets!);
    }
  });

  it('not signed in -> 401', async () => {
    const { manager } = setup();
    expect((await handleManager(managerReq('GET', null), manager)).status).toBe(401);
    expect((await handleManager(managerReq('GET', '1234'), manager)).status).toBe(401);
  });

  it('D-54: an operator gets neither the price list nor the cost breakdown', async () => {
    const { manager, quote } = setup();
    const auth = usersAuth({ op: { login: 'aziz', name: 'Aziz', role: 'operator' } });
    const asOperator = { ...manager, auth };
    expect((await handleManager(managerReq('GET', 'op'), asOperator)).status).toBe(403);
    expect((await handleManager(managerReq('PUT', 'op', { list: live }), asOperator)).status).toBe(
      403,
    );
    const r = await handleQuote(quoteReq(wardrobe, { 'x-test-staff': 'op' }), { ...quote, auth });
    const body = (await r.json()) as QuoteBody;
    expect(body.total).toBeGreaterThan(0);
    expect(body.breakdown).toBeUndefined();
  });

  it("ADR-031: an assistant sees the parts' prices, no work, services or profit %, and can change no amount", async () => {
    const { manager, quote, store } = setup();
    expect((await handleManager(managerReq('PUT', '9137', { list: live }), manager)).status).toBe(
      200,
    );
    const saved = store.saved!.list;
    const auth = usersAuth({ as: { login: 'nodira', name: 'Nodira', role: 'assistant' } });
    const asAssistant = { ...manager, auth };
    const got = (await (await handleManager(managerReq('GET', 'as'), asAssistant)).json()) as {
      list: PriceList;
      version: string;
    };
    expect(got.list.markupPct).toBe(0);
    expect(got.list.laborPerM2).toBe(0);
    expect(got.list.edgePerM).toBe(saved.edgePerM);
    expect(got.list.hardware).toEqual(saved.hardware);
    expect(got.list.boardSheets).toEqual(saved.boardSheets);
    expect(Object.values(got.list.assembly ?? {}).every((v) => v === 0)).toBe(true);
    expect(got.list.services).toBeUndefined();
    // a save with every amount changed: only the 1C article and the sheet size are taken
    const sent = {
      ...got.list,
      markupPct: 90,
      hardware: { hinge_strax: 1 },
      boardSheets: { ldsp_white_16: { price: 1, lengthMm: 2750, widthMm: 1830 } },
      services: [{ id: 's_1', name: 'X', basis: 'product', products: [], price: 5 }],
      erpCodes: { hinge_strax: 'A-1' },
    };
    const put = await handleManager(
      managerReq('PUT', 'as', { list: sent, version: got.version }),
      asAssistant,
    );
    expect(put.status).toBe(200);
    const now = store.saved!.list;
    expect(now.markupPct).toBe(saved.markupPct);
    expect(now.hardware).toEqual(saved.hardware);
    expect(now.assembly).toEqual(saved.assembly);
    expect(now.services ?? []).toEqual(saved.services ?? []);
    expect(now.boardSheets?.ldsp_white_16).toEqual({
      price: 579600,
      lengthMm: 2750,
      widthMm: 1830,
    });
    expect(now.erpCodes?.hinge_strax).toBe('A-1');
    expect(((await put.json()) as { list: PriceList }).list.markupPct).toBe(0);
    // no cost breakdown either
    const r = await handleQuote(quoteReq(wardrobe, { 'x-test-staff': 'as' }), { ...quote, auth });
    const body = (await r.json()) as QuoteBody;
    expect(body.total).toBeGreaterThan(0);
    expect(body.breakdown).toBeUndefined();
  });

  it('saves the list; the kiosk price follows it at once and is no longer DEMO', async () => {
    const { manager, quote, store } = setup();
    const before = (await (await handleQuote(quoteReq(wardrobe), quote)).json()) as QuoteBody;
    const res = await handleManager(managerReq('PUT', '9137', { list: live }), manager);
    expect(res.status).toBe(200);
    expect(store.saved?.updatedAt).toBe('2026-11-23 14:05');
    expect(store.saved?.list.priceListVersion).toBe('live-2026-11-23 14:05');
    const after = (await (
      await handleQuote(quoteReq(wardrobe, { 'x-test-staff': '9137' }), quote)
    ).json()) as QuoteBody;
    expect(after.demo).toBe(false);
    expect(after.total).not.toBe(before.total);
    expect(after.breakdown?.assembly).toBe(300000);
    expect(after.breakdown?.markup).toBe(Math.round((after.breakdown?.subtotal ?? 0) * 0.25));
    const got = (await (await handleManager(managerReq('GET', '9137'), manager)).json()) as {
      list: { markupPct: number };
      updatedAt: string;
    };
    expect([got.list.markupPct, got.updatedAt]).toEqual([25, '2026-11-23 14:05']);
  });

  it('a bad value is refused with its field, nothing is saved', async () => {
    const { manager, store } = setup();
    const cases: [unknown, string][] = [
      [{ ...live, markupPct: -5 }, 'markupPct'],
      [{ ...live, edgePerM: 'abc' }, 'edgePerM'],
      [{ ...live, hardware: { hinge_strax: -1 } }, 'hardware.hinge_strax'],
      [
        { ...live, boardSheets: { x: { price: 10, lengthMm: 10, widthMm: 2070 } } },
        'boardSheets.x',
      ],
    ];
    for (const [list, field] of cases) {
      const res = await handleManager(managerReq('PUT', '9137', { list }), manager);
      expect(res.status).toBe(400);
      expect(((await res.json()) as { error: { field: string } }).error.field).toBe(field);
    }
    expect(store.saved).toBeNull();
  });

  it('rate limited per IP', async () => {
    const { manager } = setup();
    const m = { ...manager, limiter: new RateLimiter(2, 60_000) };
    await handleManager(managerReq('GET', '0000'), m);
    await handleManager(managerReq('GET', '0000'), m);
    expect((await handleManager(managerReq('GET', '9137'), m)).status).toBe(429);
  });
});

describe('D-60 /api/quote for the whole order: its pieces nested together', () => {
  const item = (product: string, quantity = 1) => {
    const t = PRODUCT_TEMPLATES[product]!;
    return {
      templateId: product,
      templateVersion: t.templateVersion,
      params: defaultParams(t),
      quantity,
    };
  };
  interface OrderBody {
    total: number;
    alone: number;
    items: { total: number; alone: number }[];
    boards?: { material: string; sheets: number; apart: number }[];
  }
  const order = async (items: unknown[], headers: Record<string, string> = {}) => {
    const { quote, manager } = setup();
    // a saved list: boards by the whole sheet (D-56)
    await handleManager(managerReq('PUT', '9137', { list: live }), manager);
    const r = await handleQuote(quoteReq({ items }, headers), quote);
    return { status: r.status, body: (await r.json()) as OrderBody & Record<string, unknown> };
  };

  it('one product alone costs what its own quote says', async () => {
    const { quote, manager } = setup();
    await handleManager(managerReq('PUT', '9137', { list: live }), manager);
    const single = (await (
      await handleQuote(quoteReq({ ...item('pedestal'), quantity: undefined }), quote)
    ).json()) as { total: number };
    const { body } = await order([item('pedestal')]);
    expect(body.total).toBe(single.total);
    expect(body.items).toEqual([{ total: single.total, alone: single.total }]);
  });

  it('a wardrobe and two pedestals: cheaper together, never above apart; the customer sees no costs', async () => {
    const { status, body } = await order([item('wardrobe'), item('pedestal', 2)]);
    expect(status).toBe(200);
    expect(Object.keys(body).sort()).toEqual([
      'alone',
      'currency',
      'demo',
      'items',
      'priceListVersion',
      'total',
    ]);
    expect(body.total).toBeLessThan(body.alone);
    expect(body.total).toBe(body.items[0]!.total + 2 * body.items[1]!.total);
    for (const i of body.items) expect(i.total).toBeLessThanOrEqual(i.alone);
  });

  it('the office sees the raskroy per board: sheets together / apart', async () => {
    const { body } = await order([item('wardrobe'), item('pedestal', 2)], {
      'x-test-staff': '9137',
    });
    const white = body.boards!.find((b) => b.material === 'ldsp_white_16')!;
    expect(white.sheets).toBeLessThan(white.apart);
  });

  it('a bad order -> 400', async () => {
    for (const items of [
      [],
      [{ ...item('wardrobe'), templateId: 'sofa' }],
      [{ ...item('wardrobe'), quantity: 0 }],
      [{ ...item('wardrobe'), quantity: 11 }],
      [{ ...item('wardrobe'), quantity: 1.5 }],
      [{ ...item('wardrobe'), params: null }],
      Array.from({ length: 6 }, () => item('pedestal')),
      'x',
    ])
      expect((await order(items as unknown[])).status, JSON.stringify(items).slice(0, 60)).toBe(
        400,
      );
  });
});

describe('D-48 / D-56 board billing in a saved list', () => {
  it('always the whole sheets (D-56); a wrong value or waste refused', () => {
    for (const boardBilling of [undefined, 'area', 'sheets']) {
      const r = parsePriceList({ ...live, boardBilling }, 'v');
      expect(r.ok && r.list.boardBilling).toBe('sheets');
    }
    expect(parsePriceList({ ...live, boardBilling: 'pieces' }, 'v')).toEqual({
      ok: false,
      field: 'boardBilling',
    });
    expect(parsePriceList({ ...live, wasteFactor: 3 }, 'v')).toEqual({
      ok: false,
      field: 'wasteFactor',
    });
  });
});

describe('D-19 "Narxlar" sheet tab', () => {
  it('rows round-trip the list; an empty tab means nothing saved', () => {
    const parsed = parsePriceList(live, 'live-2026-11-23 14:05');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const rows = priceListToRows(parsed.list, '2026-11-23 14:05');
    expect(rows[0]).toEqual([
      'Turi',
      'Kod',
      'Nomi',
      "Narx (so'm)",
      'Varaq uzunligi (mm) / hisob turi',
      'Varaq eni (mm) / mahsulotlar',
      'ERP kodi',
      '1C kaliti',
    ]);
    expect(rows.find((r) => r[1] === 'ldsp_white_16')?.[2]).toContain('16 mm');
    // the sheet may hand numbers back as text with spaces ("579 600")
    const asText = rows.map((r) =>
      r.map((c) => (typeof c === 'number' ? c.toLocaleString('ru-RU') : c)),
    );
    expect(rowsToPriceList(asText)).toEqual({ list: parsed.list, updatedAt: '2026-11-23 14:05' });
    // D-48: the board billing and the waste % come back as saved
    const sheets = { ...parsed.list, boardBilling: 'sheets' as const, wasteFactor: 1.2 };
    expect(rowsToPriceList(priceListToRows(sheets, '2026-11-25 10:00'))?.list).toMatchObject({
      boardBilling: 'sheets',
      wasteFactor: 1.2,
    });
    expect(rowsToPriceList([])).toBeNull();
    expect(rowsToPriceList([rows[0]!])).toBeNull();
  });

  it('the cache reads the store once per TTL', async () => {
    const store = new MemoryPriceStore();
    let loads = 0;
    const counting = {
      load: () => {
        loads++;
        return store.load();
      },
      loadVersioned: store.loadVersioned.bind(store),
      save: store.save.bind(store),
    };
    let t = 0;
    const cache = new CachedPrices(counting, 60_000, () => t);
    // D-56: billed by the whole sheets
    expect((await cache.get()).list).toEqual({ ...priceListDemo, boardBilling: 'sheets' });
    await cache.get();
    t = 61_000;
    await cache.get();
    expect(loads).toBe(2);
  });
});

describe("ADR-025 /api/quote: a family model read from Dafna's Bazis files", () => {
  const modest = (size: string) => ({
    templateId: 'modest-wardrobe',
    templateVersion: '1.0.0',
    params: { size, decor: 'kashemir' },
  });

  it('each drawn size has its price; the taller wardrobe costs more', async () => {
    const { quote } = setup();
    const big = (await (
      await handleQuote(quoteReq(modest('550x1800x400')), quote)
    ).json()) as QuoteBody;
    const small = (await (
      await handleQuote(quoteReq(modest('550x1400x400')), quote)
    ).json()) as QuoteBody;
    expect(small.total).toBeGreaterThan(0);
    expect(big.total).toBeGreaterThan(small.total);
    expect(big.breakdown).toBeUndefined();
  });

  it("the office's breakdown has the file's hardware: 4 Samet hinges and plates, the hanger, 4 feet", async () => {
    const { quote } = setup();
    const res = await handleQuote(
      quoteReq(modest('550x1800x400'), { 'x-test-staff': '9137' }),
      quote,
    );
    const body = (await res.json()) as {
      breakdown: { lines: { kind: string; ref: string; qty: number }[]; missing: string[] };
    };
    const hw = Object.fromEntries(
      body.breakdown.lines.filter((l) => l.kind === 'hardware').map((l) => [l.ref, l.qty]),
    );
    expect(hw).toMatchObject({
      hinge_samet_master_18: 4,
      plate_samet_5: 4,
      hanger_pullout_350: 1,
      foot_bingo_20: 4,
      handle_rim_160: 1,
    });
    expect(body.breakdown.missing).toEqual([]);
  });
});

describe('production never prices a customer from the DEMO list', () => {
  it('no saved list: the quote is a 503 (no price), never the demo number', async () => {
    const { prices, manager } = setup();
    const quote: QuoteDeps = { prices: savedPricesOnly(prices) };
    expect((await handleQuote(quoteReq(wardrobe), quote)).status).toBe(503);
    // the manager page still sees the demo list to start from
    expect((await prices.get()).updatedAt).toBeNull();

    await handleManager(managerReq('PUT', '9137', { list: live }), manager);
    const res = await handleQuote(quoteReq(wardrobe), quote);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { demo: boolean }).demo).toBe(false);
  });
});

describe('ADR-045: no price is better than a wrong one', () => {
  const unpriced = { ...live, boardSheets: { ldsp_white_16: live.boardSheets.ldsp_white_16 } };
  const items = [{ ...wardrobe, quantity: 1 }];
  const ask = async (list: unknown, body: unknown, headers: Record<string, string> = {}) => {
    const { quote, manager } = setup();
    expect((await handleManager(managerReq('PUT', '9137', { list }), manager)).status).toBe(200);
    return (await (await handleQuote(quoteReq(body, headers), quote)).json()) as Record<
      string,
      unknown
    >;
  };

  it('a board nobody priced: the demo total for now (update 3), and the office is told which', async () => {
    const q = await ask(unpriced, wardrobe);
    expect(q.total).toBeGreaterThan(0);
    expect(q.incomplete).toBeUndefined();
    expect(q.problems).toBeUndefined();
    const cart = await ask(unpriced, { items });
    expect(cart.total).toBe(q.total);
    expect(cart.incomplete).toBeUndefined();
    const staff = await ask(unpriced, wardrobe, { 'x-test-staff': '9137' });
    expect(staff.total).toBeGreaterThan(0);
    expect(staff.problems).toEqual(['hdf_white_3']);
    // priced: a number again, and nothing about problems
    const ok = await ask(live, wardrobe);
    expect(ok.total).toBeGreaterThan(0);
    expect(ok.incomplete).toBeUndefined();
  });

  it('a fitting or the edge band at 0 is no price; a work at 0 is free', async () => {
    const first = await ask(live, wardrobe, { 'x-test-staff': '9137' });
    const { lines } = first.breakdown as { lines: { kind: string; ref: string }[] };
    const plate = lines.find((l) => l.kind === 'hardware')!.ref;
    for (const list of [
      { ...live, hardware: { [plate]: 0 } },
      { ...live, edgePerM: 0 },
    ]) {
      const q = await ask(list, wardrobe);
      expect(q).toMatchObject({ total: null, incomplete: true });
      expect(await ask(list, { items })).toMatchObject({ total: null, incomplete: true });
    }
    const staff = await ask({ ...live, hardware: { [plate]: 0 } }, wardrobe, {
      'x-test-staff': '9137',
    });
    expect(staff.problems).toEqual([plate]);
    expect((await ask({ ...live, laborPerM2: 0 }, wardrobe)).total).toBeGreaterThan(0);
  });

  it('params that build nothing are never "0 so\'m"; the reason goes to staff only', async () => {
    const broken = { ...wardrobe, params: { ...wardrobe.params, width: 99999 } };
    const q = await ask(live, broken);
    expect(q).toMatchObject({ total: null, incomplete: true });
    expect(q.problems).toBeUndefined();
  });

  it('an application is saved without a price rather than with a wrong one, line by line', async () => {
    const list = parsePriceList(live, 'live-x');
    if (!list.ok) throw new Error(list.field);
    const desk = PRODUCT_TEMPLATES.desk!;
    const priced = await priceOfOrder(
      [
        { template: W, params: { ...defaultParams(W), width: 99999 }, quantity: 1 },
        { template: desk, params: defaultParams(desk), quantity: 2 },
      ],
      { get: async () => ({ list: list.list }) },
      () => {},
    );
    expect(priced?.lines[0]).toBeNull();
    expect(priced?.lines[1]).toBeGreaterThan(0);
  });

  it('an assistant sees the held 1C prices, not the profit %', () => {
    const held = [{ id: 'hinge_strax', from: 15000, to: 1500 }];
    const erpSync = { at: 'x', updated: 1, notFound: [], noPrice: [], currency: [], held };
    const list = {
      ...priceListDemo,
      markupPct: 25,
      b2bMarkupPct: 30,
      goodsMarkupPct: { x_g1: 40 },
      erpSync,
    };
    const seen = listForAssistant(list);
    expect(seen.goodsMarkupPct).toBeUndefined();
    expect(assistantSave(list, { ...seen, goodsMarkupPct: { x_g1: 1 } }).goodsMarkupPct).toEqual({
      x_g1: 40,
    });
    expect(seen.erpSync?.held).toEqual(held);
    expect(seen.markupPct).toBe(0);
    expect(seen.b2bMarkupPct).toBeUndefined();
    // a save without it does not wipe the office's
    expect(assistantSave(list, seen).b2bMarkupPct).toBe(30);
  });

  it("B2B's markup: kept in the sheet, none until the office types it", () => {
    const again = (b2bMarkupPct?: unknown) => {
      const r = parsePriceList({ ...live, b2bMarkupPct }, 'v');
      return r.ok ? rowsToPriceList(priceListToRows(r.list, 'x'))!.list.b2bMarkupPct : r.field;
    };
    expect([again(), again(0), again(32.5)]).toEqual([undefined, 0, 32.5]);
    for (const bad of [-1, 501, '30', null]) expect(again(bad)).toBe('b2bMarkupPct');
  });

  it("a finished good's own %: kept in the sheet, 0 too", () => {
    const again = (goodsMarkupPct?: unknown) => {
      const r = parsePriceList({ ...live, goodsMarkupPct }, 'v');
      return r.ok ? rowsToPriceList(priceListToRows(r.list, 'x'))!.list.goodsMarkupPct : r.field;
    };
    expect(again()).toBeUndefined();
    expect(again({ x_g1: 0, x_g2: 32.5 })).toEqual({ x_g1: 0, x_g2: 32.5 });
    expect(again({ x_g1: 501 })).toBe('goodsMarkupPct.x_g1');
    expect(again({ hinge_strax: 5 })).toBe('goodsMarkupPct.hinge_strax');
  });

  describe('ADR-031 update: what an assistant links is priced by the server from 1C', () => {
    const K = '1b9d6aa5-fe2c-11ea-a9b9-505dac4282cc';
    const hdf = { name: 'ЛХДФ 3мм 2800*2070 Белый 5,796кв', unit: 'лист', stock: 1 };
    const run = async (price: number | Error, sentPatch: Partial<PriceList>) => {
      const { manager, store } = setup();
      const boardSheets = { ldsp_white_16: live.boardSheets.ldsp_white_16 };
      const list = { ...live, boardSheets };
      await handleManager(managerReq('PUT', '9137', { list }), manager);
      const asked: string[][] = [];
      const deps: ManagerDeps = {
        ...manager,
        auth: usersAuth({ as: { login: 'nodira', name: 'Nodira', role: 'assistant' } }),
        erpPrices: async (refs) => {
          asked.push(refs);
          if (price instanceof Error) throw price;
          return { [K]: { ...hdf, price, currency: 'сум' } };
        },
      };
      const got = (await (await handleManager(managerReq('GET', 'as'), deps)).json()) as {
        list: PriceList;
        version: string;
      };
      const put = await handleManager(
        managerReq('PUT', 'as', { list: { ...got.list, ...sentPatch }, version: got.version }),
        deps,
      );
      expect(put.status).toBe(200);
      return { now: store.saved!.list, asked };
    };
    const link = { erpCodes: { hdf_white_3: '0101 PE' }, erpKeys: { hdf_white_3: K } };

    it('a new link takes the 1C price and sheet at once; an amount in the request is not used', async () => {
      const { now, asked } = await run(140_000, {
        ...link,
        boardSheets: { hdf_white_3: { price: 5, lengthMm: 2800, widthMm: 2070 } },
      });
      expect(asked).toEqual([[K]]);
      expect(now.boardSheets?.hdf_white_3).toEqual({
        price: 140_000,
        lengthMm: 2800,
        widthMm: 2070,
      });
      expect(now.erpCodes?.hdf_white_3).toBe('0101 PE');
      expect(now.markupPct).toBe(live.markupPct);
    });

    it('a price far from ours waits for the manager', async () => {
      const { now } = await run(1_000, {
        erpCodes: { ldsp_white_16: 'X' },
        erpKeys: { ldsp_white_16: K },
      });
      expect(now.boardSheets?.ldsp_white_16?.price).toBe(live.boardSheets.ldsp_white_16.price);
      expect(now.erpSync?.held?.map((h) => h.id)).toEqual(['ldsp_white_16']);
    });

    it('1C silent: the link is saved, the price comes with the next refresh', async () => {
      const { now } = await run(new Error('erp_502'), link);
      expect(now.erpKeys?.hdf_white_3).toBe(K);
      expect(now.boardSheets?.hdf_white_3).toBeUndefined();
    });

    it("a constructor (assistant) saves a collection's sizes", async () => {
      const { manager } = setup();
      await handleManager(managerReq('PUT', '9137', { list: live }), manager);
      const catalogStore = new MemoryCatalogStore();
      const deps: ManagerDeps = {
        ...manager,
        catalogStore,
        catalog: new CachedCatalog(catalogStore, 0),
        auth: usersAuth({ as: { login: 'nodira', name: 'Nodira', role: 'assistant' } }),
      };
      const got = (await (await handleManager(managerReq('GET', 'as'), deps)).json()) as {
        list: PriceList;
        version: string;
      };
      const collections = { MODEST: { sizes: { 'modest-office': { width: [600, 650] } } } };
      const put = await handleManager(
        managerReq('PUT', 'as', { list: got.list, version: got.version, catalog: { collections } }),
        deps,
      );
      expect(put.status).toBe(200);
      const now = (await (await handleManager(managerReq('GET', 'as'), deps)).json()) as {
        catalog: { collections?: unknown };
      };
      expect(now.catalog.collections).toEqual(collections);
    });

    it('nothing linked, nothing asked', async () => {
      expect((await run(1, {})).asked).toEqual([]);
    });
  });
});

describe('founder 2026-12-30: a job linked to a 1C service', () => {
  const service = { id: 's_cut', name: 'Kesish', basis: 'm2' as const, products: [], price: 35000 };
  const list = {
    ...priceListDemo,
    services: [service],
    erpCodes: { s_cut: 'U-1', hdf_white_3: 'H-1' },
    erpKeys: { s_cut: '115514ae-80f4-4095-9117-42bae0a43d76' },
  };

  it('the link is kept in the "Narxlar" tab; it goes when the job is taken out', () => {
    const back = rowsToPriceList(priceListToRows(list, 'x'))!.list;
    expect(back.erpCodes).toEqual(list.erpCodes);
    expect(back.erpKeys).toEqual(list.erpKeys);
    expect(back.services).toEqual([service]);
    const p = parsePriceList({ ...list, services: [] }, { version: 'v' } as never);
    if (p.ok) {
      expect(p.list.erpCodes).toEqual({ hdf_white_3: 'H-1' });
      expect(p.list.erpKeys?.s_cut).toBeUndefined();
    }
  });

  it('an assistant neither sees nor changes it', () => {
    const seen = listForAssistant(list);
    expect(seen.erpCodes).toEqual({ hdf_white_3: 'H-1' });
    expect(seen.erpKeys).toEqual({});
    const kept = assistantSave(list, { ...seen, erpCodes: { s_cut: 'other' } });
    expect(kept.erpCodes?.s_cut).toBe('U-1');
    expect(kept.services).toEqual([service]);
  });
});
