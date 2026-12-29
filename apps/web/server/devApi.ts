import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleAssembly } from './assemblyLink';
import { FakeNotifier, MemoryLeadStore } from './memory';
import { CachedCatalog, MemoryCatalogStore, handleCatalog } from './catalog';
import { erpFromEnv, erpPrices, handleErp } from './erp1c';
import {
  CachedPrices,
  MemoryPriceStore,
  handleManager,
  handleQuote,
  tashkentMinute,
} from './prices';
import { RateLimiter } from './rateLimit';
import {
  CachedStaff,
  MemoryStaffStore,
  assignees,
  handleAuth,
  workingUser,
  type AuthDeps,
} from './staffAuth';
import { handleSubmit, type SubmitDeps } from './submit';
import { handleOrders } from './orders';
import { MemoryStatsStore, handleStats } from './stats';
import { siteGoodsSource } from './siteGoods';
import { b2bErp, MemoryCostSettingsStore, handleB2b } from './b2bCost';

/**
 * `vite dev` only (loaded by vite.config.ts through server.ssrLoadModule): POST /api/submit with
 * the real handler on an in-memory store and a console "notifier", so the whole kiosk flow works
 * locally without Google / Telegram. DEV_TELEGRAM_FAIL=1 simulates a Telegram outage.
 */
/** dev only: a fixed key (production derives it from the service-account key) */
const DEV_LINK_SECRET = 'dev-assembly-link';
let devStore: MemoryLeadStore | null = null;

/** `vite dev`: GET /api/assembly on the same in-memory store as the dev submit handler. */
export function createDevAssemblyHandler() {
  return (req: IncomingMessage, res: ServerResponse) => {
    const request = new Request(
      `http://localhost${(req as { originalUrl?: string }).originalUrl ?? req.url ?? ''}`,
    );
    void handleAssembly(request, {
      store: devStore ?? new MemoryLeadStore(),
      secret: DEV_LINK_SECRET,
    }).then(async (response) => {
      res.statusCode = response.status;
      response.headers.forEach((v, k) => res.setHeader(k, v));
      res.end(Buffer.from(await response.arrayBuffer()));
    });
  };
}

/**
 * D-38 `vite dev`: staff sign-in on an in-memory staff list; the built-in "admin" signs in with
 * DEV_ADMIN_PASSWORD (default "admin"; dev only - production reads ADMIN_PASSWORD).
 */
const devAuth: AuthDeps = {
  secret: 'dev-staff-session',
  adminPassword: process.env.DEV_ADMIN_PASSWORD ?? 'admin',
  staff: new CachedStaff(new MemoryStaffStore(), 0),
  limiter: new RateLimiter(100, 60_000),
  now: Date.now,
  // the dev server is plain http
  secure: false,
  stamp: () => tashkentMinute(new Date()),
  // D-39: no e-mail service in dev - the reset link is printed to the dev server's console
  mailer: async (mail) => {
    console.warn('[dev api] mail to', mail.to, mail.text);
    return true;
  },
};
const devAuthOf = (req: Request) => workingUser(req, devAuth);

export function createDevAuthHandler() {
  return adapt((r) => handleAuth(r, devAuth), '/api/auth');
}

export function createDevSubmitHandler() {
  const store = new MemoryLeadStore();
  const notifier = new FakeNotifier();
  notifier.failing = process.env.DEV_TELEGRAM_FAIL === '1';
  const deps: SubmitDeps = {
    store,
    notifier,
    now: () => new Date(),
    ipLimiter: new RateLimiter(100, 60_000),
    kioskLimiter: new RateLimiter(100, 60_000),
    engineVersion: 'dev',
    linkSecret: DEV_LINK_SECRET,
    log: (event, detail) => console.warn('[dev api]', event, detail ?? ''),
    // founder 2026-12-03: the application keeps the price of the dev quote
    prices: devPrices.prices,
  };
  devStore = store;
  return (req: IncomingMessage, res: ServerResponse) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const request = new Request('http://localhost/api/submit', {
        method: req.method,
        headers: req.headers as Record<string, string>,
        body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
      });
      void handleSubmit(request, deps).then(async (response) => {
        res.statusCode = response.status;
        response.headers.forEach((v, k) => res.setHeader(k, v));
        res.end(await response.text());
        const last = store.rows.at(-1);
        if (last)
          console.warn(
            '[dev api] lead',
            last.id,
            `telegram=${last.telegram}`,
            `rows=${store.rows.length}`,
          );
      });
    });
  };
}

/**
 * D-19 `vite dev`: /api/quote and /api/manager on one in-memory price store (the DEMO list until
 * the manager saves). D-38: the manager page needs a dev staff sign-in (devAuth). Dev staff mode
 * needs no sign-in, so the quote always carries the breakdown.
 */
const devPrices = (() => {
  const store = new MemoryPriceStore();
  return { store, prices: new CachedPrices(store, 0) };
})();
/** D-20: the catalog extension, in memory (dev) */
const devCatalog = (() => {
  const store = new MemoryCatalogStore();
  return { catalogStore: store, catalog: new CachedCatalog(store, 0) };
})();

export function createDevCatalogHandler() {
  return adapt((r) => handleCatalog(r, devCatalog.catalog, devPrices.prices), '/api/catalog');
}

function adapt(handler: (request: Request) => Promise<Response>, path: string) {
  return (req: IncomingMessage, res: ServerResponse) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      // the query too (ADR-026 update: GET /api/orders?pdf=<ID>)
      const query = (req.url ?? '').includes('?') ? `?${(req.url ?? '').split('?')[1]}` : '';
      const request = new Request(`http://localhost${path}${query}`, {
        method: req.method,
        headers: req.headers as Record<string, string>,
        body: req.method === 'POST' || req.method === 'PUT' ? Buffer.concat(chunks) : undefined,
      });
      void handler(request).then(async (response) => {
        res.statusCode = response.status;
        response.headers.forEach((v, k) => res.setHeader(k, v));
        // bytes, not text: a PDF answer stays intact
        res.end(Buffer.from(await response.arrayBuffer()));
      });
    });
  };
}

export function createDevQuoteHandler() {
  return adapt(
    (r) =>
      handleQuote(r, {
        prices: devPrices.prices,
        breakdownWithoutPin: true,
        catalog: devCatalog.catalog,
      }),
    '/api/quote',
  );
}

/** D-30 `vite dev`: /api/erp for a signed-in dev staff member; 1C only when EMAN_1C_TOKEN is set */
export function createDevErpHandler() {
  const limiter = new RateLimiter(100, 60_000);
  return adapt(
    (r) =>
      handleErp(r, {
        erp: erpFromEnv(process.env),
        auth: devAuthOf,
        limiter,
        // D-34: no photo store in dev: pictures as data URLs
        dataUrls: true,
      }),
    '/api/erp',
  );
}

/** ADR-057 `vite dev`: the files in memory, under made-up addresses of the photo store */
const devFiles = new Map<string, Uint8Array>();
const devFileStore = {
  put: async (body: ArrayBuffer) => {
    const url = `https://dev.public.blob.vercel-storage.com/${devFiles.size + 1}`;
    devFiles.set(url, new Uint8Array(body));
    return url;
  },
  get: async (url: string) => devFiles.get(url) ?? null,
};

export function createDevManagerHandler() {
  const limiter = new RateLimiter(100, 60_000);
  const erp = erpFromEnv(process.env);
  return adapt(
    (r) =>
      handleManager(r, {
        ...(erp ? { erpPrices: (refs: string[]) => erpPrices(erp, refs) } : {}),
        ...devPrices,
        ...devCatalog,
        auth: devAuthOf,
        // D-21: decor photos as data URLs (dev only, never stored in a sheet)
        allowDataUrls: true,
        putTexture: async (_name, body, type) =>
          `data:${type};base64,${Buffer.from(body).toString('base64')}`,
        files: devFileStore,
        limiter,
        now: () => new Date(),
      }),
    '/api/manager',
  );
}

/**
 * D-47 `vite dev`: "Buyurtmalar" on the same in-memory store as the dev submit handler. No
 * Telegram in dev: "Ishlab chiqarishga berildi" changes the status and says nothing was sent.
 */
export function createDevOrdersHandler() {
  return adapt(
    (r) =>
      handleOrders(r, {
        store: devStore ?? (devStore = new MemoryLeadStore()),
        auth: devAuthOf,
        sheetUrl: null,
        linkSecret: DEV_LINK_SECRET,
        siteOrigin: 'http://localhost:5173',
        people: async () => assignees(await devAuth.staff.get()),
        // ADR-026 update: a product changed on the phone is priced with the dev quote's list
        prices: devPrices.prices,
        engineVersion: 'dev',
      }),
    '/api/orders',
  );
}

/** ADR-032 `vite dev`: the funnel beacons and the report, in memory. */
export function createDevStatsHandler() {
  const store = new MemoryStatsStore();
  return adapt(
    (r) =>
      handleStats(r, {
        store,
        auth: devAuthOf,
        limiter: new RateLimiter(1000, 60_000),
        now: () => new Date(),
        log: (event, detail) => console.warn('[dev api]', event, detail ?? ''),
      }),
    '/api/stats',
  );
}

/** ADR-048 `vite dev`: the B2B cost calculator on the dev price list; its settings in memory. */
export function createDevB2bHandler() {
  const store = new MemoryCostSettingsStore();
  const erp = erpFromEnv(process.env);
  const lookup = erp && b2bErp(erp);
  const siteGoods = siteGoodsSource();
  return adapt(
    (r) =>
      handleB2b(r, {
        store,
        erp: lookup,
        siteGoods,
        prices: devPrices.prices,
        catalog: devCatalog.catalog,
        auth: devAuthOf,
        limiter: new RateLimiter(1000, 60_000),
        now: () => new Date(),
      }),
    '/api/b2b',
  );
}
