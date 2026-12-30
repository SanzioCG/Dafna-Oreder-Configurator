// @vitest-environment node
import { generateKeyPairSync } from 'node:crypto';
import { priceListDemo, type PriceList } from '@dafna/engine';
import { describe, expect, it } from 'vitest';
import { CachedCatalog, MemoryCatalogStore } from './catalog';
import { TabConflict } from './conflict';
import type { ErpPrice } from './erp1c';
import { refreshErpPrices } from './erpRefresh';
import { SheetTab } from './priceSheet';
import {
  CachedPrices,
  MemoryPriceStore,
  handleManager,
  parsePriceList,
  type ManagerDeps,
} from './prices';
import { RateLimiter } from './rateLimit';
import { CachedStaff, MemoryStaffStore, handleAuth, type AuthDeps } from './staffAuth';
import { headerAuth } from './testAuth';

/** ADR-030: two writers of one tab never silently undo each other */

function linkedList(): PriceList {
  const parsed = parsePriceList(
    { ...priceListDemo, erpCodes: { foot_bingo_20: 'FN004' } },
    'live-2026-12-01 10:00',
  );
  if (!parsed.ok) throw new Error(parsed.field);
  return parsed.list;
}
const bingo = (value: number): ErpPrice => ({
  name: 'Бинго 2 см',
  unit: 'шт',
  price: value,
  currency: 'UZS',
  stock: 3,
});
const cfg = { url: 'https://1c.example/', token: 't', priceType: 'p' };
const now = () => new Date('2026-12-02T01:00:00Z');

describe('ADR-030: the 1C cron and a manager saving at the same time', () => {
  it("a manager's save while 1C answers is kept; the 1C price is applied on top of it", async () => {
    const store = new MemoryPriceStore();
    await store.save(linkedList(), '2026-12-01 10:00');
    const report = await refreshErpPrices({
      erp: cfg,
      store,
      now,
      prices: async () => {
        // the manager saves a new markup while the cron waits for 1C
        await store.save({ ...store.saved!.list, markupPct: 77 }, '2026-12-02 05:59');
        return { FN004: bingo(3800) };
      },
    });
    expect(report).toMatchObject({ status: 'refreshed', changed: true });
    expect(store.saved!.list.markupPct).toBe(77);
    expect(store.saved!.list.hardware.foot_bingo_20).toBe(3800);
  });

  it('a list that keeps changing: the run gives up and writes nothing over it', async () => {
    const store = new MemoryPriceStore();
    await store.save(linkedList(), '2026-12-01 10:00');
    let n = 0;
    const busy = {
      load: () => store.load(),
      loadVersioned: async () => {
        const v = await store.loadVersioned();
        // someone saves right after every read
        n++;
        await store.save({ ...store.saved!.list, markupPct: 50 + n }, `2026-12-02 06:0${n}`);
        return v;
      },
      save: store.save.bind(store),
    };
    await expect(
      refreshErpPrices({ erp: cfg, store: busy, now, prices: async () => ({ FN004: bingo(1) }) }),
    ).rejects.toBeInstanceOf(TabConflict);
    expect(store.saved!.list.hardware.foot_bingo_20).not.toBe(1);
  });

  it('the manager page saves against the version it loaded; a stale page gets 409 and the current list', async () => {
    const store = new MemoryPriceStore();
    const prices = new CachedPrices(store, 60_000);
    const deps: ManagerDeps = {
      store,
      prices,
      auth: headerAuth('9137'),
      limiter: new RateLimiter(100, 60_000),
      now: () => new Date('2026-11-23T09:05:00Z'),
    };
    const req = (method: string, body?: unknown) =>
      new Request('http://x/api/manager', {
        method,
        headers: { 'content-type': 'application/json', 'x-test-staff': '9137' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    const loaded = (await (await handleManager(req('GET'), deps)).json()) as {
      list: PriceList;
      version: string;
    };
    expect(loaded.version).toEqual(expect.any(String));

    // first save with the loaded version: fine, the answer names the new version
    const first = await handleManager(
      req('PUT', { list: { ...loaded.list, markupPct: 30 }, version: loaded.version }),
      deps,
    );
    expect(first.status).toBe(200);
    const after = (await first.json()) as { version: string };
    expect(after.version).not.toBe(loaded.version);

    // a second page, still on the first version: refused, nothing written
    const stale = await handleManager(
      req('PUT', { list: { ...loaded.list, markupPct: 99 }, version: loaded.version }),
      deps,
    );
    expect(stale.status).toBe(409);
    const body = (await stale.json()) as {
      error: { code: string };
      list: PriceList;
      version: string;
    };
    expect(body.error.code).toBe('conflict');
    expect(body.list.markupPct).toBe(30);
    expect(body.version).toBe(after.version);
    expect(store.saved!.list.markupPct).toBe(30);

    // "Saqlash" again (the page now holds the current version): the manager's list is written
    const again = await handleManager(
      req('PUT', { list: { ...loaded.list, markupPct: 99 }, version: body.version }),
      deps,
    );
    expect(again.status).toBe(200);
    expect(store.saved!.list.markupPct).toBe(99);

    // a page opened before this release (no version) saves as before
    const old = await handleManager(req('PUT', { list: { ...loaded.list, markupPct: 31 } }), deps);
    expect(old.status).toBe(200);
  });
});

describe('ADR-030 update: the version names the catalogue too', () => {
  it('a page with older collections cannot undo newer ones; a wrong price leaves nothing saved', async () => {
    const store = new MemoryPriceStore();
    const catalogStore = new MemoryCatalogStore();
    const deps: ManagerDeps = {
      store,
      prices: new CachedPrices(store, 60_000),
      catalogStore,
      catalog: new CachedCatalog(catalogStore, 60_000),
      auth: headerAuth('9137'),
      limiter: new RateLimiter(100, 60_000),
      now: () => new Date('2026-12-23T09:05:00Z'),
    };
    const call = async (method: string, body?: unknown) => {
      const res = await handleManager(
        new Request('http://x/api/manager', {
          method,
          headers: { 'content-type': 'application/json', 'x-test-staff': '9137' },
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
        deps,
      );
      return { status: res.status, body: (await res.json()) as Record<string, never> };
    };
    const page = (await call('GET')).body as unknown as {
      list: PriceList;
      version: string;
    };
    const sizes = (width: number[]) => ({
      materials: [],
      hardware: [],
      textures: {},
      collections: { TINARIO: { sizes: { 'tinario-desk-1': { width } } } },
    });
    // someone else saves the collections only: "Narxlar" stays as it was
    await catalogStore.save(sizes([1380, 1500]));
    const stale = await call('PUT', {
      list: page.list,
      catalog: sizes([1200]),
      version: page.version,
    });
    expect(stale.status).toBe(409);
    expect(catalogStore.saved).toEqual(sizes([1380, 1500]));
    // the answer is the current state, read from the tab and not from this instance's cache
    expect(stale.body.catalog).toEqual(sizes([1380, 1500]));

    const wrong = await call('PUT', {
      list: { ...page.list, markupPct: -5 },
      catalog: sizes([1200]),
      version: stale.body.version,
    });
    expect(wrong.status).toBe(400);
    expect(catalogStore.saved).toEqual(sizes([1380, 1500]));

    const fine = await call('PUT', {
      list: page.list,
      catalog: sizes([1200]),
      version: stale.body.version,
    });
    expect(fine.status).toBe(200);
    expect(catalogStore.saved.collections).toEqual(sizes([1200]).collections);
  });
});

describe('ADR-030 update: the prices cannot be written after the catalogue', () => {
  const hinge = {
    ...{ kind: 'hinge', brand: 'Blum', model: 'Clip', softClose: true, visible: true },
    ...{ erpArticle: 'B1', erpPrice: 9000 },
  };
  const setup = () => {
    const store = new MemoryPriceStore();
    const catalogStore = new MemoryCatalogStore();
    const deps: ManagerDeps = {
      store,
      prices: new CachedPrices(store, 60_000),
      catalogStore,
      catalog: new CachedCatalog(catalogStore, 60_000),
      auth: headerAuth('9137'),
      limiter: new RateLimiter(100, 60_000),
      now,
    };
    const put = () =>
      handleManager(
        new Request('http://x/api/manager', {
          method: 'PUT',
          headers: { 'content-type': 'application/json', 'x-test-staff': '9137' },
          body: JSON.stringify({
            list: linkedList(),
            catalog: { materials: [], hardware: [hinge] },
          }),
        }),
        deps,
      );
    return { store, catalogStore, put };
  };

  it('the catalogue goes back, and the next save adds the item once, with its price', async () => {
    const { store, catalogStore, put } = setup();
    const save = store.save.bind(store);
    store.save = () => Promise.reject(new Error('sheets PUT: 503'));
    await expect(put()).rejects.toThrow('503');
    expect(catalogStore.saved.hardware).toEqual([]);
    store.save = save;
    expect((await put()).status).toBe(200);
    expect(catalogStore.saved.hardware.map((h) => h.id)).toEqual(['x_h1']);
    expect(store.saved?.list.hardware.x_h1).toBe(9000);
    // later tests of this file start without it
    new CachedCatalog(new MemoryCatalogStore()).set({ materials: [], hardware: [] });
  });

  it("a colleague's save made meanwhile stays", async () => {
    const { store, catalogStore, put } = setup();
    const theirs = { materials: [], hardware: [], textures: {}, collections: { TINARIO: {} } };
    store.save = async () => {
      catalogStore.saved = theirs;
      throw new Error('sheets PUT: 503');
    };
    await expect(put()).rejects.toThrow('503');
    expect(catalogStore.saved).toBe(theirs);
    new CachedCatalog(new MemoryCatalogStore()).set({ materials: [], hardware: [] });
  });
});

describe('ADR-030: staff changed on two server instances', () => {
  it("an instance's cached list never drops an account added on another one", async () => {
    const store = new MemoryStaffStore();
    let t = Date.parse('2026-11-24T10:00:00Z');
    const instance = (): AuthDeps => ({
      secret: 'test-secret',
      adminPassword: 'very-secret-admin',
      staff: new CachedStaff(store, 30_000, () => t),
      limiter: new RateLimiter(100, 60_000),
      now: () => t,
      secure: true,
      stamp: () => '2026-11-24 15:00',
    });
    const a = instance();
    const b = instance();
    const post = (body: unknown, cookie: string) =>
      new Request('https://x/api/auth', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify(body),
      });
    const signIn = async (deps: AuthDeps) => {
      const r = await handleAuth(
        new Request('https://x/api/auth', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            action: 'login',
            login: 'admin',
            password: 'very-secret-admin',
          }),
        }),
        deps,
      );
      return r.headers.get('set-cookie')!.split(';')[0]!;
    };
    const add = (deps: AuthDeps, cookie: string, login: string) =>
      handleAuth(
        post(
          { action: 'addStaff', login, name: login, role: 'manager', password: 'long-enough-1' },
          cookie,
        ),
        deps,
      );
    const ca = await signIn(a);
    const cb = await signIn(b);
    // both instances read the (empty) list
    await a.staff.get();
    await b.staff.get();
    expect((await add(a, ca, 'aziz')).status).toBe(200);
    // b still holds the list it read before aziz was added: refused, aziz stays
    t += 1000;
    const stale = await add(b, cb, 'malika');
    expect(stale.status).toBe(409);
    expect(await stale.json()).toEqual({ error: { code: 'conflict' } });
    expect(store.saved.map((x) => x.login)).toEqual(['aziz']);
    // the admin presses again: b reads the tab and adds malika next to aziz
    expect((await add(b, cb, 'malika')).status).toBe(200);
    expect(store.saved.map((x) => x.login).sort()).toEqual(['aziz', 'malika']);
  });

  it('a save from a stale cache is refused (409 "conflict") and the next try reads the tab', async () => {
    const store = new MemoryStaffStore();
    const cached = new CachedStaff(store, 30_000, () => 0);
    await cached.get();
    await store.save([{ login: 'x' } as never]);
    await expect(cached.save([{ login: 'y' } as never])).rejects.toBeInstanceOf(TabConflict);
    expect(store.saved.map((s) => s.login)).toEqual(['x']);
    expect((await cached.get()).map((s) => s.login)).toEqual(['x']);
  });
});

describe('ADR-030: the Google tab itself', () => {
  it('a write naming an old version is refused before anything is written', async () => {
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const account = {
      client_email: 'x@test.iam.gserviceaccount.com',
      private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    };
    let stored: unknown[][] = [['markup', 25]];
    let puts = 0;
    const impl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const json = (v: unknown) => new Response(JSON.stringify(v), { status: 200 });
      if (url.startsWith('https://oauth2')) return json({ access_token: 'AT', expires_in: 3600 });
      if (url.includes('?fields=sheets'))
        return json({ sheets: [{ properties: { sheetId: 9, title: 'Narxlar' } }] });
      if (method === 'PUT') {
        puts++;
        stored = (JSON.parse(String(init?.body)) as { values: unknown[][] }).values;
        return json({});
      }
      return json({ values: stored });
    }) as typeof fetch;
    const tab = new SheetTab({ sheetId: 'S', account, fetch: impl }, 'Narxlar');
    const { version } = await tab.readVersioned();
    stored = [['markup', 30]]; // the cron saved meanwhile
    await expect(tab.write([['markup', 99]], version)).rejects.toBeInstanceOf(TabConflict);
    expect(puts).toBe(0);
    expect(stored).toEqual([['markup', 30]]);
    await tab.write([['markup', 99]], (await tab.readVersioned()).version);
    expect(puts).toBe(1);
  });
});
