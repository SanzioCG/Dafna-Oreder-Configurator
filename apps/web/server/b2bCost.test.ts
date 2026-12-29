// @vitest-environment node
import {
  B2B_MODELS,
  FAMILY_MODELS,
  currentTemplate,
  defaultParams,
  newB2bPiece,
  priceListDemo,
  type CostSettings,
} from '@dafna/engine';
import { describe, expect, it } from 'vitest';
import type { B2bLine, ErpPickRef, RequestCost } from '../src/b2b/request';
import {
  MemoryCostSettingsStore,
  b2bErp,
  handleB2b,
  parseLine,
  parseSettings,
  rowsToSettings,
  settingsToRows,
  type B2bDeps,
  type B2bErp,
} from './b2bCost';
import { CachedPrices, MemoryPriceStore } from './prices';
import { RateLimiter } from './rateLimit';
import { usersAuth } from './testAuth';

const user = (role: 'admin' | 'manager' | 'assistant' | 'operator') => ({
  login: role,
  name: role,
  role,
});
const desk = currentTemplate('modest-workdesk-1')!;
const none = { swap: {}, counts: {}, added: [] };
const site: B2bLine = {
  id: 'a1',
  kind: 'site',
  quantity: 1,
  templateId: desk.templateId,
  templateVersion: desk.templateVersion,
  params: defaultParams(desk),
  ...none,
};
const own = (model: string, more: object = {}): B2bLine => ({
  id: 'a2',
  kind: 'own',
  quantity: 1,
  piece: newB2bPiece(model),
  ...none,
  ...more,
});
const ask = { lines: [site] };
const HINGE = '00000001-0000-0000-0000-000000000000';
const BOARD = '00000002-0000-0000-0000-000000000000';
const BAR = '00000003-0000-0000-0000-000000000000';
const NAMES: Record<string, string> = {
  [HINGE]: 'Петля Blum',
  [BOARD]: 'ЛДСП Дуб Вотан 16мм 4,575',
  [BAR]: 'Профиль 30x30x1,5',
};
const PRICES: Record<string, number> = { [HINGE]: 25_000, [BOARD]: 450_000, [BAR]: 120_000 };
const pick = (key: string, per = 1): ErpPickRef => ({ key, name: 'eski nom', unit: 'шт', per });
const erp: B2bErp = {
  search: async (q) =>
    Object.entries(NAMES)
      .filter(([, name]) => name.includes(q))
      .map(([key, name]) => ({ key, name, article: 'A1', unit: 'шт' })),
  prices: async (keys) =>
    Object.fromEntries(
      keys.map((k) => [
        k,
        { name: NAMES[k]!, unit: 'шт', price: PRICES[k]!, currency: 'сум', stock: 5 },
      ]),
    ),
};
const settings: CostSettings = {
  off: ['hw_foot'],
  extra: [{ id: 'b_1', name: 'Qadoq', basis: 'product', products: ['desk'], price: 20_000 }],
};

function setup(oneC: B2bErp | null = erp) {
  const store = new MemoryPriceStore();
  const deps: B2bDeps = {
    store: new MemoryCostSettingsStore(),
    prices: new CachedPrices(store, 0),
    erp: oneC,
    auth: usersAuth({
      admin: user('admin'),
      manager: user('manager'),
      assistant: user('assistant'),
      operator: user('operator'),
    }),
    limiter: new RateLimiter(1000, 60_000),
    now: () => new Date('2026-12-25T10:00:00Z'),
  };
  const call = (method: string, who: string, body?: unknown, query = '') =>
    handleB2b(
      new Request(`http://x/api/b2b${query}`, {
        method,
        headers: { 'x-test-staff': who },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      deps,
    );
  return { call, store };
}

describe('ADR-048 /api/b2b', () => {
  it('only staff who see money get the cost', async () => {
    const { call } = setup();
    expect((await call('POST', '', ask)).status).toBe(401);
    for (const who of ['assistant', 'operator'])
      for (const [m, b] of [['GET'], ['POST', ask], ['PUT', { settings, version: 'x' }]] as const)
        expect((await call(m, who, b)).status).toBe(403);
    expect((await call('POST', 'manager', ask)).status).toBe(200);
  });

  const cost = async (lines: unknown[], more: object = {}, oneC?: B2bErp | null) => {
    const r = await setup(oneC).call('POST', 'admin', { lines, ...more });
    expect(r.status).toBe(200);
    return (await r.json()) as RequestCost;
  };

  it('a request of many lines: cut together, added up', async () => {
    const goods = {
      id: 'a3',
      kind: 'goods',
      quantity: 4,
      name: 'Kreslo',
      price: 600_000,
      pick: null,
    };
    const r = await cost([{ ...site, quantity: 10 }, own('b2b-pedestal', { quantity: 10 }), goods]);
    const [d, p, g] = r.lines;
    expect(r.total).toBe(d!.cost.total * 10 + p!.cost.total * 10 + 4 * 600_000);
    expect(d!.cost.total).toBeLessThan(d!.cost.alone);
    expect(g!.cost.total).toBe(600_000);
    expect(r.boards.every((b) => Number.isInteger(b.sheets))).toBe(true);
    expect(d!.uncounted.length).toBeGreaterThan(0);
    expect(r.demo).toBeGreaterThan(0);
  });

  it("a thing added on /manager: its price is the office's, not what the page says", async () => {
    const { call, store } = setup();
    const chair = { id: 'g1', kind: 'goods', quantity: 2, name: 'x', price: 5, pick: null };
    await store.save(
      { ...priceListDemo, hardware: { ...priceListDemo.hardware, x_g1: 600_000 } },
      '2026-12-30 10:00',
    );
    const ask = async (outside: string) => {
      const r = await call('POST', 'admin', { lines: [{ ...chair, outside }], markup: 25 });
      return r.status === 200 ? ((await r.json()) as RequestCost) : r.status;
    };
    expect(await ask('x_g1')).toMatchObject({ total: 1_200_000, sell: 1_500_000 });
    // not priced yet: nothing is offered
    expect(await ask('x_g2')).toMatchObject({ total: 0, sell: null });
    expect(await ask('../x')).toBe(400);
  });

  it("the customer's price: the cost with the markup, whole thousands; the shop's goods as in the shop", async () => {
    const goods = {
      id: 'g1',
      kind: 'goods',
      quantity: 400,
      name: 'Kreslo',
      price: 700_000,
      pick: null,
      site: { article: '1', url: 'kreslo', image: '', price: 1_040_000 },
      to: { line: 'a1', each: 2 },
    } as const;
    const { call } = setup();
    const ask = (markup?: unknown) => call('POST', 'admin', { lines: [site, goods], markup });
    const plain = (await (await ask()).json()) as RequestCost;
    expect(plain.sell).toBeNull();
    expect(plain.lines.map((l) => l.sell)).toEqual([null, 1_040_000]);
    const r = (await (await ask(25)).json()) as RequestCost;
    const one = Math.ceil((r.lines[0]!.cost.total * 1.25) / 1000) * 1000;
    expect(r.lines[0]!.sell).toBe(one);
    expect(r.sell).toBe(one + 400 * 1_040_000);
    for (const bad of [-1, 501, '25', {}]) expect((await ask(bad)).status).toBe(400);
  });

  it("the office's markup is taken from /manager; the request's own wins", async () => {
    const { call, store } = setup();
    await store.save({ ...priceListDemo, demo: false, b2bMarkupPct: 30 }, '2026-12-30 03:00');
    const ask = async (markup?: number | null) =>
      (await (await call('POST', 'admin', { lines: [site], markup })).json()) as RequestCost;
    const with_ = (r: RequestCost, pct: number) =>
      Math.ceil((r.total * (1 + pct / 100)) / 1000) * 1000;
    for (const none of [undefined, null]) {
      const r = await ask(none);
      expect([r.sell, r.officeMarkup]).toEqual([with_(r, 30), 30]);
    }
    const r = await ask(10);
    expect([r.sell, r.officeMarkup]).toEqual([with_(r, 10), 30]);
    const zero = await ask(0);
    expect(zero.sell).toBe(with_(zero, 0));
  });

  it('the settings sent with the question count at once', async () => {
    const [plain, set] = [await cost([site]), await cost([site], { settings })];
    const feet = plain.lines[0]!.cost.lines.find((l) => l.item === 'hw_foot')!.cost;
    expect(set.total).toBe(plain.total - feet + 20_000);
  });

  it("any 1C item at 1C's own price and name, whatever the page says", async () => {
    const line = own('b2b-loft-desk', {
      swap: { b2b_tube_30: pick(BAR, 6), ldsp_oak_sonoma_16: pick(BOARD) },
      added: [{ pick: pick(HINGE), qty: 2 }],
    });
    const { lines } = (await cost([line])).lines[0]!.cost;
    // a bar of 6 m for 120 000
    expect(lines.find((l) => l.own === 'b2b_tube_30')).toMatchObject({
      unitPrice: 20_000,
      name: NAMES[BAR],
      source: 'erp',
    });
    expect(lines.find((l) => l.own === 'ldsp_oak_sonoma_16')).toMatchObject({
      name: NAMES[BOARD],
      source: 'erp',
    });
    expect(lines.find((l) => l.added === 0)).toMatchObject({ qty: 2, cost: 50_000 });
  });

  it('1C is silent: said, and the picked items stand at 0', async () => {
    const line = own('b2b-pedestal', { added: [{ pick: pick(HINGE), qty: 2 }] });
    const down = { ...erp, prices: () => Promise.reject(new Error('erp_500')) };
    for (const oneC of [down, null]) {
      const r = await cost([line], {}, oneC);
      expect(r.erpFailed).toBe(true);
      expect(r.lines[0]!.cost.lines.find((l) => l.added === 0)).toMatchObject({
        cost: 0,
        source: 'none',
      });
    }
  });

  it('1C is searched by those who see money only; a price comes with it', async () => {
    const { call } = setup();
    const q = { action: 'search', q: 'Петля', what: 'hardware' };
    expect((await call('POST', 'operator', q)).status).toBe(403);
    expect(await (await call('POST', 'manager', q)).json()).toEqual({
      items: [
        { key: HINGE, name: NAMES[HINGE], article: 'A1', unit: 'шт', price: 25_000, stock: 5 },
      ],
    });
    expect((await call('POST', 'manager', { ...q, what: 'all' })).status).toBe(400);
    expect((await setup(null).call('POST', 'manager', q)).status).toBe(503);
  });

  it('1C is asked once for a price in ten minutes', async () => {
    let asked = 0;
    let at = 0;
    const fetchImpl = (async (url: string) => {
      if (decodeURIComponent(url).includes('Catalog_Номенклатура')) asked++;
      return Response.json({ value: [{ Ref_Key: HINGE, Description: 'Петля' }] });
    }) as unknown as typeof fetch;
    const real = b2bErp({ url: 'http://1c/', token: 't', priceType: HINGE, fetchImpl }, () => at);
    await real.prices([HINGE]);
    expect((await real.prices([HINGE]))[HINGE]).toMatchObject({ name: 'Петля' });
    expect(asked).toBe(1);
    at = 11 * 60_000;
    await real.prices([HINGE]);
    expect(asked).toBe(2);
  });

  it('refuses a line that is not one', async () => {
    for (const bad of [
      null,
      { ...site, id: '<b>' },
      { ...site, templateId: '__proto__' },
      { ...site, params: null },
      { ...site, quantity: 0 },
      { ...site, quantity: 201 },
      { ...site, quantity: 1.5 },
      { ...site, counts: { handle_rim_160: -1 } },
      { ...site, swap: { handle_rim_160: { ...pick(HINGE), key: "x' or 1 eq 1" } } },
      { ...site, swap: { handle_rim_160: pick(HINGE, 0) } },
      { ...own('b2b-pedestal'), piece: { ...newB2bPiece('b2b-pedestal'), width: 9_000 } },
      { ...own('b2b-pedestal'), piece: { ...newB2bPiece('b2b-pedestal'), body: 'metal_black' } },
      { id: 'a', kind: 'goods', quantity: 1, name: 'x', price: -5, pick: null },
    ])
      expect(parseLine(bad), JSON.stringify(bad)).toBeNull();
    const { call } = setup();
    expect((await call('POST', 'admin', { lines: 'all' })).status).toBe(400);
    expect((await call('POST', 'admin', { lines: Array(41).fill(site) })).status).toBe(400);
    expect((await call('POST', 'admin', { lines: [site], settings: { off: 'all' } })).status).toBe(
      400,
    );
    const params = { ...defaultParams(desk), width: 99_999 };
    expect((await cost([{ ...site, params }])).lines[0]!.problems).toContain('configuration');
  });

  it('saved settings come back; an older page does not undo them', async () => {
    const { call } = setup();
    const first = (await (await call('GET', 'admin')).json()) as { version: string };
    const save = { settings, version: first.version };
    expect(await (await call('PUT', 'manager', save)).json()).toMatchObject({ settings });
    const late = await call('PUT', 'admin', save);
    expect(late.status).toBe(409);
    expect(await late.json()).toMatchObject({ error: { code: 'conflict' }, settings });
    expect((await call('PUT', 'admin', { settings })).status).toBe(400);
  });

  it('the settings survive the sheet; a broken row is left out', () => {
    const rows = settingsToRows(settings, '2026-12-25 15:00');
    expect(rowsToSettings(rows)).toEqual(settings);
    expect(rowsToSettings([...rows, ['band', 'b_2', '', 'x', 'm2', '']])).toEqual(settings);
    expect(rowsToSettings([])).toEqual({ off: [], extra: [] });
  });

  it('checks an item: its id, unit, amount and products', () => {
    const with1 = (patch: object) =>
      parseSettings({ off: [], extra: [{ ...settings.extra[0], ...patch }] });
    expect(with1({})).not.toBeNull();
    for (const bad of [
      { id: 's_labor' },
      { name: ' ' },
      { basis: 'manual_m' },
      { price: -1 },
      { basis: 'pct', price: 101 },
      { products: ['sofa'] },
    ])
      expect(with1(bad), JSON.stringify(bad)).toBeNull();
    expect(parseSettings({ off: [], extra: [settings.extra[0], settings.extra[0]] })).toBeNull();
  });
});

describe('ADR-048 pictures on the B2B page', () => {
  const now = new Date('2026-12-29T10:00:00Z');
  const deps = (more: Partial<B2bDeps> = {}): B2bDeps => ({
    store: new MemoryCostSettingsStore(),
    prices: new CachedPrices(new MemoryPriceStore(), 0),
    auth: usersAuth({ manager: user('manager'), operator: user('operator') }),
    limiter: new RateLimiter(1000, 60_000),
    now: () => now,
    secret: 's'.repeat(40),
    ...more,
  });
  const get = (query: string, d = deps()) => handleB2b(new Request(`http://x/api/b2b?${query}`), d);
  const ticket = (who: string, d = deps()) =>
    handleB2b(
      new Request('http://x/api/b2b', {
        method: 'POST',
        headers: { 'x-test-staff': who },
        body: JSON.stringify({ action: 'studio' }),
      }),
      d,
    );

  it('a ticket for the studio: only for staff who see money, for an hour, and only ours', async () => {
    expect((await ticket('')).status).toBe(401);
    expect((await ticket('operator')).status).toBe(403);
    const { ticket: t } = (await (await ticket('manager')).json()) as { ticket: string };
    expect(t).toMatch(/^\d{10}\.[\w-]{43}$/);
    expect((await get(`studio=${t}`)).status).toBe(200);
    const later = deps({ now: () => new Date(now.getTime() + 61 * 60_000) });
    expect((await get(`studio=${t}`, later)).status).toBe(403);
    expect((await get(`studio=${t}`, deps({ secret: 'z'.repeat(40) }))).status).toBe(403);
    expect((await get(`studio=${t.replace(/^\d/, '9')}`)).status).toBe(403);
    expect((await get('studio=')).status).toBe(403);
    expect((await ticket('manager', deps({ secret: undefined }))).status).toBe(503);
  });

  it("the shop's picture: its own files only, and nothing that is not a picture", async () => {
    const asked: string[] = [];
    const answer = (type: string, status = 200) =>
      deps({
        fetchImpl: (async (url: string) => {
          asked.push(url);
          return new Response('x', { status, headers: { 'content-type': type } });
        }) as typeof fetch,
      });
    const ok = await get('picture=abc-1.webp', answer('image/jpeg'));
    expect([ok.status, ok.headers.get('content-type')]).toEqual([200, 'image/jpeg']);
    expect(asked[0]).toContain('https://dafna.uz/_next/image?url=https%3A%2F%2Fcdn.dafna.uz%2F');
    expect((await get('picture=a.svg', answer('image/svg+xml'))).status).toBe(404);
    expect((await get('picture=a.jpg', answer('image/jpeg', 404))).status).toBe(404);
    for (const bad of ['', '../x.jpg', 'a/b.jpg', '.x', 'a%26w=1'])
      expect((await get(`picture=${bad}`, answer('image/jpeg'))).status).toBe(400);
    expect(asked).toHaveLength(3);
  });
});

describe('ADR-048 a product of dafna.uz in the request', () => {
  const site = { article: '19452', url: 'skamya', image: '1.webp', price: 900_000 };
  const goods = {
    id: 'a3',
    quantity: 1,
    kind: 'goods',
    name: 'Skamya',
    price: 900_000,
    pick: null,
  };

  it('its reference is checked; a line saved without one still counts', () => {
    expect(parseLine({ ...goods, site })).toMatchObject({ site });
    expect(parseLine(goods)).toMatchObject({ site: null });
    expect(parseLine({ ...goods, site: { ...site, url: '../x' } })).toBeNull();
    expect(parseLine({ ...goods, site: { ...site, image: 'https://x/1.png' } })).toBeNull();
  });
});

describe('ADR-056 the demo', () => {
  it('has a price for every furniture where the office has none yet, and saves nothing', async () => {
    const { call, store } = setup();
    const services = (['m2', 'edge_m', 'product', 'pct'] as const).map((basis) => ({
      id: `s_${basis}`,
      name: basis,
      basis,
      products: [],
      price: 0,
    }));
    await store.save({ ...priceListDemo, demo: false, services }, 'x');
    const before = JSON.stringify(await store.load());
    const lines = [
      ...FAMILY_MODELS.map((t) => ({
        ...site,
        templateId: t.templateId,
        templateVersion: t.templateVersion,
        params: defaultParams(t),
      })),
      ...B2B_MODELS.map((m) => own(m.id)),
    ].map((l, i) => ({ ...l, id: `a${i}` }));
    const sold = async (query: string) =>
      (await (await call('POST', 'manager', { lines, markup: 25 }, query)).json()) as RequestCost;
    expect((await sold('')).sell).toBeNull();
    const demo = await sold('?namoyish=1');
    expect(demo.lines.filter((l) => l.sell === null)).toEqual([]);
    // none of it passes for a real price
    expect(demo.lines.flatMap((l) => l.cost.lines).some((l) => l.source === 'erp')).toBe(false);
    expect(demo.demo).toBeGreaterThan(demo.total / 2);

    expect((await call('PUT', 'admin', { settings, version: 'x' }, '?namoyish=1')).status).toBe(
      403,
    );
    expect((await call('POST', 'operator', { lines }, '?namoyish=1')).status).toBe(403);
    expect(JSON.stringify(await store.load())).toBe(before);
  });
});
