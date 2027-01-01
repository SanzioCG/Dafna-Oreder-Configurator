import {
  OFFER_INFO_KEYS,
  PRODUCT_ARCHIVE,
  priceListDemo,
  priceOrder,
  type CatalogExtension,
  type ErpSync,
  type HeldPrice,
  type OfferInfo,
  type OrderItemInput,
  type OrderItemPrice,
  type Params,
  type PriceList,
  type PriceResult,
  type PriceService,
  type SheetPrice,
} from '@dafna/engine';
import { applyErpPrices, erpRef, erpRefs, isServiceId, linkErp } from '../src/manager/erpApply';
import { EDGE_BAND_KEY } from '../src/manager/model';
import { MAX_OFFER_INFO, isMarkup } from '../src/b2b/limits';
import { MAX_ORDER_ITEMS, MAX_QUANTITY } from '../src/lead/api';
import {
  catalogToRows,
  mergeCatalog,
  textureUrlAllowed,
  type CachedCatalog,
  type CatalogStore,
  type ErpLink,
} from './catalog';
import { TabConflict, checkVersion, versionOf, type Versioned } from './conflict';
import type { ErpPrice } from './erp1c';
import { FILE_MAX_BYTES, FILE_TYPES, type FileStore } from './files';
import { LastGood } from './lastGood';
import { clientIp, type RateLimiter } from './rateLimit';
import { seesMoney, worksCatalogue, type StaffUser } from './staffAuth';

/** D-38: the signed-in staff member of a request (session cookie), or null */
export type AuthOf = (req: Request) => Promise<StaffUser | null>;

/**
 * D-19: live prices. The manager keeps the price list (sheet prices of the boards, edge band,
 * hardware, labour, assembly, profit %) on the manager page; it is stored in the Google Sheet
 * (tab "Narxlar"). The price is computed HERE, never in the kiosk: a customer only ever
 * receives the final number, the costs and the profit % stay on the server. Staff (consultant
 * PIN) and the manager also receive the breakdown.
 *
 *   POST /api/quote    {templateId, templateVersion, params} -> {total, currency, demo, …}
 *   POST /api/quote    {items: [{templateId, templateVersion, params, quantity}]} -> the whole
 *                      order (D-60: its pieces nested together) {total, alone, items, …}
 *   GET  /api/manager  (x-manager-pin) -> {list, updatedAt}
 *   PUT  /api/manager  (x-manager-pin) {list} -> {ok, list}
 *
 * Until the manager saves a list the DEMO list is used and every price is marked "sinov narxi".
 */
export interface PriceStore {
  /** null: nothing saved yet */
  load(): Promise<{ list: PriceList; updatedAt: string } | null>;
  /** ADR-030: the same, with the version a save can name */
  loadVersioned(): Promise<Versioned<{ list: PriceList; updatedAt: string } | null>>;
  /** ADR-030: with `expectVersion`, throws TabConflict if someone saved since that version */
  save(list: PriceList, updatedAt: string, expectVersion?: string): Promise<void>;
}

export class MemoryPriceStore implements PriceStore {
  saved: { list: PriceList; updatedAt: string } | null = null;
  async load() {
    return this.saved;
  }
  async loadVersioned() {
    return { value: this.saved, version: versionOf(this.saved) };
  }
  async save(list: PriceList, updatedAt: string, expectVersion?: string) {
    checkVersion('Narxlar', versionOf(this.saved), expectVersion);
    this.saved = { list, updatedAt };
  }
}

/** Keeps the loaded list for `ttlMs` per warm instance (the sheet is read at most that often). */
/**
 * D-56 (founder: "the price by the sheets used after the raskroy, not by m²"): a board is always
 * charged by the whole sheets of the product's raskroy (nesting.ts) x the sheet price. Whatever a
 * stored list says ("area" was the D-48 default), every list the server uses bills by the sheet.
 */
export const bySheets = (list: PriceList): PriceList => ({ ...list, boardBilling: 'sheets' });

export class CachedPrices {
  private readonly cache: LastGood<{ list: PriceList; updatedAt: string | null }>;
  constructor(store: PriceStore, ttlMs = 60_000, now: () => number = Date.now) {
    this.cache = new LastGood(
      async () => {
        const saved = await store.load();
        return {
          list: bySheets(saved?.list ?? priceListDemo),
          updatedAt: saved?.updatedAt ?? null,
        };
      },
      ttlMs,
      now,
    );
  }

  get(): Promise<{ list: PriceList; updatedAt: string | null }> {
    return this.cache.get();
  }

  /** after a save: this instance uses the new list at once (others within ttlMs) */
  set(list: PriceList, updatedAt: string) {
    this.cache.set({ list: bySheets(list), updatedAt });
  }
}

/** the price list a customer's price is computed from */
export interface PriceSource {
  get(): Promise<{ list: PriceList; updatedAt: string | null }>;
}

/**
 * Production: a customer is never priced from the DEMO list. CachedPrices falls back to it when
 * the tab "Narxlar" holds no saved list (an empty or broken tab): that is now a failure, so the
 * customer sees no price (quote 503) and the application is saved without one, never a wrong
 * number. The manager page keeps the fallback (it shows a list to start from).
 */
export const savedPricesOnly = (prices: PriceSource): PriceSource => ({
  async get() {
    const r = await prices.get();
    if (r.updatedAt === null) throw new Error('no saved price list (Narxlar)');
    return r;
  },
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

/**
 * What a customer receives: the final number only. ADR-045: `total` null + `incomplete` = a board
 * or hardware of this product has no price yet (or a part fits no sheet): no number is better
 * than a wrong one, the page says the manager will tell the price. Staff who see money get the
 * number and what is wrong with it.
 */
export interface Quote {
  total: number | null;
  incomplete?: boolean;
  /** staff only: OrderItemPrice.problems and demoBoards */
  problems?: string[];
  currency: string;
  demo: boolean;
  priceListVersion: string;
  /** staff / manager only */
  breakdown?: PriceResult;
}

export interface QuoteDeps {
  prices: PriceSource;
  /** D-38: a signed-in staff member gets the breakdown */
  auth?: AuthOf;
  /** dev server only: the breakdown without signing in */
  breakdownWithoutPin?: boolean;
  /** D-20: materials / hardware added on the manager page */
  catalog?: CachedCatalog;
  /**
   * the website (2026-12-05): per client IP - a configurator asks on every change, so the limit
   * is high (a mobile operator's many phones may share one address); it stops a looping script
   */
  limiter?: RateLimiter;
  /** a failed quote is logged (no internals to the client) */
  log?: (event: string, detail: Record<string, unknown>) => void;
}

/** the website: requests per client IP to /api/quote */
export const QUOTE_LIMIT = { limit: 600, windowMs: 5 * 60 * 1000 };

/** D-60: the whole order (the cart) as one raskroy */
export interface OrderQuote {
  /** the order: pieces x each item's total (null: an item has no sure price, ADR-045) */
  total: number | null;
  /** the same pieces each cut alone (the customer sees what cutting together saves) */
  alone: number | null;
  incomplete?: boolean;
  currency: string;
  demo: boolean;
  priceListVersion: string;
  /** per item, one piece: with its share of the order's sheets / cut alone */
  items: { total: number | null; alone: number | null }[];
  /** office only: the order's raskroy per board (whole sheets together / apart) */
  boards?: { material: string; sheets: number; apart: number; utilization: number }[];
}

/** a single product: 5 products of several kB each still fit */
const MAX_BODY = 20_000;
const MAX_ORDER_BODY = 100_000;

type TemplateOf = (typeof PRODUCT_ARCHIVE)[string][string];

/** the archived template a request names (an old kiosk keeps its own version) */
export function templateOf(templateId: unknown, templateVersion: unknown): TemplateOf | undefined {
  const versions =
    typeof templateId === 'string' && Object.hasOwn(PRODUCT_ARCHIVE, templateId)
      ? PRODUCT_ARCHIVE[templateId]
      : undefined;
  return versions && typeof templateVersion === 'string' && Object.hasOwn(versions, templateVersion)
    ? versions[templateVersion]
    : undefined;
}

/** D-60: the order's items, or null if any is not a product of the archive */
function orderItems(raw: unknown): OrderItemInput[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_ORDER_ITEMS) return null;
  const items: OrderItemInput[] = [];
  for (const it of raw as Record<string, unknown>[]) {
    if (typeof it !== 'object' || it === null) return null;
    const template = templateOf(it.templateId, it.templateVersion);
    const q = it.quantity ?? 1;
    if (!template || typeof it.params !== 'object' || it.params === null) return null;
    if (typeof q !== 'number' || !Number.isInteger(q) || q < 1 || q > MAX_QUANTITY) return null;
    items.push({ template, params: it.params as Params, quantity: q });
  }
  return items;
}

export async function handleQuote(req: Request, deps: QuoteDeps): Promise<Response> {
  if (req.method !== 'POST') return json(405, { error: { code: 'method_not_allowed' } });
  if (deps.limiter && !deps.limiter.take(clientIp(req)))
    return json(429, { error: { code: 'rate_limited' } });
  try {
    return await quote(req, deps);
  } catch (e) {
    // the price list (Google Sheets) or the engine failed: the customer sees no price, never a wrong one
    deps.log?.('quote_failed', { message: e instanceof Error ? e.message : String(e) });
    return json(503, { error: { code: 'quote_failed' } });
  }
}

async function quote(req: Request, deps: QuoteDeps): Promise<Response> {
  let body: { templateId?: unknown; templateVersion?: unknown; params?: unknown; items?: unknown };
  try {
    const text = await req.text();
    if (text.length > MAX_ORDER_BODY) return json(413, { error: { code: 'too_large' } });
    body = JSON.parse(text) as typeof body;
    if (body.items === undefined && text.length > MAX_BODY)
      return json(413, { error: { code: 'too_large' } });
  } catch {
    return json(400, { error: { code: 'invalid_request' } });
  }
  // D-54 / ADR-031: the cost breakdown is for staff who see money (admin, manager) only
  const office = async () => {
    const who = deps.auth ? await deps.auth(req) : null;
    return deps.breakdownWithoutPin || seesMoney(who);
  };

  if (body.items !== undefined) {
    const items = orderItems(body.items);
    if (!items) return json(400, { error: { code: 'invalid_request' } });
    await deps.catalog?.get();
    const { list } = await deps.prices.get();
    const order = priceOrder(items, list);
    const staff = await office();
    const sure = (it: OrderItemPrice) => staff || it.problems.length === 0;
    const allSure = order.items.every(sure);
    const quote: OrderQuote = {
      total: allSure ? order.total : null,
      alone: allSure ? order.alone : null,
      ...(order.items.some((it) => it.problems.length > 0) ? { incomplete: true } : {}),
      currency: order.currency,
      demo: order.demo,
      priceListVersion: order.priceListVersion,
      items: order.items.map((i) =>
        sure(i) ? { total: i.total, alone: i.alone } : { total: null, alone: null },
      ),
    };
    if (staff)
      quote.boards = order.boards.map((b) => ({
        material: b.material,
        sheets: b.sheets,
        apart: b.apart,
        utilization: b.utilization,
      }));
    return json(200, quote);
  }

  const template = templateOf(body.templateId, body.templateVersion);
  if (!template || typeof body.params !== 'object' || body.params === null)
    return json(400, { error: { code: 'invalid_request' } });

  await deps.catalog?.get();
  const { list } = await deps.prices.get();
  // D-60: a product alone = an order of one piece
  const {
    breakdown: price,
    problems,
    demoBoards,
  } = priceOrder([{ template, params: body.params as Params, quantity: 1 }], list).items[0]!;
  const staff = await office();
  const quote: Quote = {
    total: staff || problems.length === 0 ? price.total : null,
    ...(problems.length > 0 ? { incomplete: true } : {}),
    currency: price.currency,
    demo: price.demo,
    priceListVersion: price.priceListVersion,
  };
  if (staff) {
    quote.breakdown = price;
    const told = [...problems, ...demoBoards];
    if (told.length > 0) quote.problems = told;
  }
  return json(200, quote);
}

/** Checks a price list sent by the manager page; returns it cleaned, or the first problem. */
export function parsePriceList(
  raw: unknown,
  version: string,
): { ok: true; list: PriceList } | { ok: false; field: string } {
  if (typeof raw !== 'object' || raw === null) return { ok: false, field: 'list' };
  const v = raw as Record<string, unknown>;
  const money = (x: unknown) => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x < 1e10;
  const record = (x: unknown, field: string): Record<string, number> | string => {
    if (x === undefined) return {};
    if (typeof x !== 'object' || x === null) return field;
    const out: Record<string, number> = {};
    for (const [k, n] of Object.entries(x)) {
      if (!money(n)) return `${field}.${k}`;
      out[k] = Math.round(n as number);
    }
    return out;
  };
  const sheets: Record<string, SheetPrice> = {};
  if (v.boardSheets !== undefined) {
    if (typeof v.boardSheets !== 'object' || v.boardSheets === null)
      return { ok: false, field: 'boardSheets' };
    for (const [id, s] of Object.entries(v.boardSheets)) {
      const x = s as Partial<SheetPrice> | null;
      const size = (n: unknown) => typeof n === 'number' && n >= 500 && n <= 6000;
      if (!x || !money(x.price) || !size(x.lengthMm) || !size(x.widthMm))
        return { ok: false, field: `boardSheets.${id}` };
      sheets[id] = {
        price: Math.round(x.price!),
        lengthMm: Math.round(x.lengthMm!),
        widthMm: Math.round(x.widthMm!),
      };
    }
  }
  const hardware = record(v.hardware, 'hardware');
  if (typeof hardware === 'string') return { ok: false, field: hardware };
  const assembly = record(v.assembly, 'assembly');
  if (typeof assembly === 'string') return { ok: false, field: assembly };
  const services: PriceService[] = [];
  if (v.services !== undefined) {
    if (!Array.isArray(v.services) || v.services.length > 100)
      return { ok: false, field: 'services' };
    for (const [i, raw] of v.services.entries()) {
      const x = raw as Partial<PriceService> | null;
      const name = typeof x?.name === 'string' ? x.name.trim().slice(0, 80) : '';
      const okBasis = ['m2', 'edge_m', 'product', 'pct', 'manual_m'].includes(String(x?.basis));
      const products = Array.isArray(x?.products)
        ? x.products.filter((p): p is string => typeof p === 'string' && /^[a-z]+$/.test(p))
        : [];
      if (!x || !name || !okBasis || !money(x.price) || (x.basis === 'pct' && x.price! > 100))
        return { ok: false, field: `services.${i}` };
      const id = typeof x.id === 'string' && /^s_[a-z0-9_]{1,20}$/.test(x.id) ? x.id : `s_${i + 1}`;
      // a % may be 7.5; so'm are whole
      const price = x.basis === 'pct' ? Math.round(x.price! * 10) / 10 : Math.round(x.price!);
      services.push({ id, name, basis: x.basis!, products, price });
    }
    // ids unique (a new row may reuse a free number)
    const seen = new Set<string>();
    for (const sv of services) {
      let n = 1;
      while (seen.has(sv.id)) sv.id = `s_${n++}`;
      seen.add(sv.id);
    }
  }
  const erpCodes: Record<string, string> = {};
  if (v.erpCodes !== undefined) {
    if (typeof v.erpCodes !== 'object' || v.erpCodes === null)
      return { ok: false, field: 'erpCodes' };
    for (const [id, code] of Object.entries(v.erpCodes)) {
      if (typeof code !== 'string' || code.length > 60)
        return { ok: false, field: `erpCodes.${id}` };
      if (code.trim()) erpCodes[id] = code.trim();
    }
  }
  // a service taken out takes its 1C link with it
  for (const id of Object.keys(erpCodes))
    if (isServiceId(id) && !services.some((s) => s.id === id)) delete erpCodes[id];
  // ADR-045: the exact 1C item of a link (never without its article)
  const erpKeys: Record<string, string> = {};
  if (v.erpKeys !== undefined) {
    if (typeof v.erpKeys !== 'object' || v.erpKeys === null) return { ok: false, field: 'erpKeys' };
    for (const [id, key] of Object.entries(v.erpKeys)) {
      if (typeof key !== 'string' || !/^[0-9a-f-]{36}$/i.test(key))
        return { ok: false, field: `erpKeys.${id}` };
      if (erpCodes[id]) erpKeys[id] = key;
    }
  }
  // D-32: the manager's group of each top 1C kind
  const erpKindGroups: Record<string, 'material' | 'hardware' | 'other'> = {};
  if (v.erpKindGroups !== undefined) {
    if (typeof v.erpKindGroups !== 'object' || v.erpKindGroups === null)
      return { ok: false, field: 'erpKindGroups' };
    const entries = Object.entries(v.erpKindGroups);
    if (entries.length > 300) return { ok: false, field: 'erpKindGroups' };
    for (const [key, g] of entries) {
      if (!/^[0-9a-f-]{36}$/i.test(key) || !['material', 'hardware', 'other'].includes(String(g)))
        return { ok: false, field: `erpKindGroups.${key}` };
      erpKindGroups[key] = g as 'material' | 'hardware' | 'other';
    }
  }
  for (const k of ['edgePerM', 'laborPerM2'] as const)
    if (!money(v[k])) return { ok: false, field: k };
  const markup = v.markupPct;
  if (typeof markup !== 'number' || !(markup >= 0 && markup <= 300))
    return { ok: false, field: 'markupPct' };
  const b2bMarkup = v.b2bMarkupPct;
  if (b2bMarkup !== undefined && !isMarkup(b2bMarkup)) return { ok: false, field: 'b2bMarkupPct' };
  // ADR-058: a finished good's own %
  const goodsMarkupPct: Record<string, number> = {};
  if (v.goodsMarkupPct !== undefined) {
    if (typeof v.goodsMarkupPct !== 'object' || v.goodsMarkupPct === null)
      return { ok: false, field: 'goodsMarkupPct' };
    for (const [id, pct] of Object.entries(v.goodsMarkupPct)) {
      if (!/^x_g\d{1,6}$/.test(id) || !isMarkup(pct))
        return { ok: false, field: `goodsMarkupPct.${id}` };
      goodsMarkupPct[id] = pct;
    }
  }
  // ADR-060: the dollar's rate, the prices a person confirmed, the lines under the B2B offer
  const { usdRate } = v;
  if (usdRate !== undefined && !(typeof usdRate === 'number' && usdRate >= 1 && usdRate <= 1e6))
    return { ok: false, field: 'usdRate' };
  const confirmed = record(v.confirmed, 'confirmed');
  if (typeof confirmed === 'string') return { ok: false, field: confirmed };
  const trial = record(v.trial, 'trial');
  if (typeof trial === 'string') return { ok: false, field: trial };
  const offerInfo: OfferInfo = {};
  if (v.offerInfo !== undefined) {
    if (typeof v.offerInfo !== 'object' || v.offerInfo === null)
      return { ok: false, field: 'offerInfo' };
    for (const k of OFFER_INFO_KEYS) {
      const text = (v.offerInfo as Record<string, unknown>)[k] ?? '';
      if (typeof text !== 'string' || text.length > MAX_OFFER_INFO)
        return { ok: false, field: `offerInfo.${k}` };
      if (text.trim()) offerInfo[k] = text.trim();
    }
  }
  // D-48: how a board is charged; the waste of the area billing (absent = the demo's)
  if (v.boardBilling !== undefined && v.boardBilling !== 'area' && v.boardBilling !== 'sheets')
    return { ok: false, field: 'boardBilling' };
  const waste = v.wasteFactor ?? priceListDemo.wasteFactor;
  if (typeof waste !== 'number' || !(waste >= 1 && waste <= 2))
    return { ok: false, field: 'wasteFactor' };
  // the daily 1C refresh's last report rides along (the manager's save keeps it)
  const erpSync = parseErpSync(v.erpSync);
  return {
    ok: true,
    list: {
      ...priceListDemo,
      priceListVersion: version,
      demo: false,
      boardSheets: sheets,
      hardware: { ...priceListDemo.hardware, ...hardware },
      assembly,
      services,
      erpCodes,
      erpKeys,
      erpKindGroups,
      edgePerM: Math.round(v.edgePerM as number),
      laborPerM2: Math.round(v.laborPerM2 as number),
      markupPct: markup,
      ...(b2bMarkup !== undefined ? { b2bMarkupPct: b2bMarkup } : {}),
      ...(Object.keys(goodsMarkupPct).length > 0 ? { goodsMarkupPct } : {}),
      usdRate,
      ...(Object.keys(confirmed).length > 0 ? { confirmed } : {}),
      ...(Object.keys(trial).length > 0 ? { trial } : {}),
      ...(Object.keys(offerInfo).length > 0 ? { offerInfo } : {}),
      wasteFactor: Math.round(waste * 1000) / 1000,
      // D-56: always the whole sheets of the raskroy
      boardBilling: 'sheets',
      ...(erpSync ? { erpSync } : {}),
    },
  };
}

/** a well-formed 1C refresh report, else undefined (never fails the list) */
function parseErpSync(raw: unknown): ErpSync | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const x = raw as Partial<ErpSync>;
  const ids = (a: unknown) =>
    Array.isArray(a)
      ? a.filter((s): s is string => typeof s === 'string' && s.length <= 60).slice(0, 200)
      : [];
  if (typeof x.at !== 'string' || x.at.length > 20) return undefined;
  if (typeof x.updated !== 'number' || !(x.updated >= 0)) return undefined;
  const held = (Array.isArray(x.held) ? x.held.slice(0, 200) : [])
    .map(parseHeld)
    .filter((h) => h !== null);
  return {
    at: x.at,
    updated: Math.round(x.updated),
    notFound: ids(x.notFound),
    noPrice: ids(x.noPrice),
    currency: ids(x.currency),
    ...(ids(x.ambiguous).length > 0 ? { ambiguous: ids(x.ambiguous) } : {}),
    ...(x.failed === true ? { failed: true } : {}),
    ...(held.length > 0 ? { held } : {}),
  };
}

/** ADR-045: a well-formed held price (it goes to the sheet and back), else null */
export function parseHeld(raw: unknown): HeldPrice | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { id, from, to, sheet } = raw as Partial<HeldPrice>;
  const ok = (n: unknown, max: number): n is number =>
    typeof n === 'number' && Number.isFinite(n) && n >= 0 && n < max;
  if (typeof id !== 'string' || !/^[A-Za-z0-9_]{1,60}$/.test(id)) return null;
  if (!ok(from, 1e10) || !ok(to, 1e10) || to <= 0) return null;
  if (sheet !== undefined && (!ok(sheet?.lengthMm, 6001) || !ok(sheet?.widthMm, 6001))) return null;
  return {
    id,
    from: Math.round(from),
    to: Math.round(to),
    ...(sheet ? { sheet: { lengthMm: sheet.lengthMm, widthMm: sheet.widthMm } } : {}),
  };
}

export interface ManagerDeps {
  store: PriceStore;
  prices: CachedPrices;
  /** D-38: the signed-in staff member (admin / manager) */
  auth: AuthOf;
  limiter: RateLimiter;
  now: () => Date;
  /** D-20: the catalog extension (append-only) */
  catalogStore?: CatalogStore;
  /** ADR-057: a collection's Bazis files, encrypted; undefined = no store is connected */
  files?: FileStore;
  catalog?: CachedCatalog;
  /** D-21: stores a decor photo, returns its public URL; undefined = no storage configured */
  putTexture?: (name: string, body: ArrayBuffer, contentType: string) => Promise<string>;
  /** dev server only: decor photos as data URLs */
  allowDataUrls?: boolean;
  /** ADR-031 update: 1C's prices for what an assistant links; undefined = 1C is not configured */
  erpPrices?: (refs: string[]) => Promise<Record<string, ErpPrice>>;
}

/** D-21: decor photos the manager may upload (the page shrinks them to ≤ 2048 px first) */
export const TEXTURE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const TEXTURE_MAX_BYTES = 3 * 1024 * 1024;

/** "2026-11-23 14:05" (Asia/Tashkent, UTC+5) */
export function tashkentMinute(d: Date): string {
  return new Date(d.getTime() + 5 * 3600_000).toISOString().slice(0, 16).replace('T', ' ');
}

/**
 * ADR-031 (update 2026-12-23): the price list as an assistant gets it - the prices of the parts
 * (boards, edge band, hardware) and what 1C says of them, but no work, no assembly, no services
 * and no profit %: those are 0 / left out.
 */
export function listForAssistant(list: PriceList): PriceList {
  const { assembly } = list;
  const rest: PriceList = { ...list };
  delete rest.services;
  delete rest.b2bMarkupPct;
  delete rest.goodsMarkupPct;
  // the work's 1C links and prices are no concern of theirs either
  const parts = <T>(x: Record<string, T> | undefined) =>
    x && Object.fromEntries(Object.entries(x).filter(([id]) => !isServiceId(id)));
  if (rest.erpCodes) rest.erpCodes = parts(rest.erpCodes);
  if (rest.erpKeys) rest.erpKeys = parts(rest.erpKeys);
  if (rest.confirmed) rest.confirmed = parts(rest.confirmed);
  if (rest.erpSync?.held)
    rest.erpSync = { ...rest.erpSync, held: rest.erpSync.held.filter((h) => !isServiceId(h.id)) };
  return {
    ...rest,
    laborPerM2: 0,
    ...(assembly ? { assembly: Object.fromEntries(Object.keys(assembly).map((k) => [k, 0])) } : {}),
    markupPct: 0,
  };
}

/**
 * ADR-031: an assistant's save of the price list: only what is no amount is taken (the 1C
 * articles and groups, the sheet sizes of boards already priced); every amount, the services
 * and the profit % stay as stored - whatever the request says. A part's price comes from 1C, read
 * by the server itself (pricesFromErp).
 */
export function assistantSave(stored: PriceList, sent: PriceList): PriceList {
  const boardSheets = { ...stored.boardSheets };
  for (const [id, s] of Object.entries(sent.boardSheets ?? {})) {
    const was = boardSheets[id];
    if (was) boardSheets[id] = { ...was, lengthMm: s.lengthMm, widthMm: s.widthMm };
  }
  // a link sent replaces the stored one whole: its article and its key (or none)
  const erpKeys = { ...stored.erpKeys };
  const codes = Object.fromEntries(
    Object.entries(sent.erpCodes ?? {}).filter(([id]) => !isServiceId(id)),
  );
  for (const id of Object.keys(codes)) {
    const key = sent.erpKeys?.[id];
    if (key) erpKeys[id] = key;
    else delete erpKeys[id];
  }
  return {
    ...stored,
    ...(stored.boardSheets || sent.boardSheets ? { boardSheets } : {}),
    erpCodes: { ...stored.erpCodes, ...codes },
    erpKeys,
    ...(sent.erpKindGroups ? { erpKindGroups: sent.erpKindGroups } : {}),
  };
}

/** the amount a list holds for a part of ours */
const partPrice = (l: PriceList, id: string) =>
  id === EDGE_BAND_KEY ? l.edgePerM : (l.boardSheets?.[id]?.price ?? l.hardware[id]);

/** the longest an assistant's save waits for 1C; later the twice-a-day refresh brings the price */
const ERP_WAIT_MS = 8_000;

/**
 * ADR-031 update: an assistant never types an amount. The parts they linked anew, or pulled from
 * 1C on the page (the price sent differs from ours), are asked from 1C here and put into the
 * list; a price that jumped waits for the manager (ADR-045). 1C silent: the list stays as it is.
 */
export async function pricesFromErp(
  list: PriceList,
  stored: PriceList,
  sent: PriceList,
  ask: NonNullable<ManagerDeps['erpPrices']>,
  at: string,
): Promise<PriceList> {
  const erpCodes = Object.fromEntries(
    Object.entries(list.erpCodes ?? {}).filter(
      ([id, code]) =>
        code &&
        (erpRef(list, id) !== erpRef(stored, id) || partPrice(sent, id) !== partPrice(stored, id)),
    ),
  );
  if (Object.keys(erpCodes).length === 0) return list;
  const asked = { ...list, erpCodes };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const prices = await Promise.race([
      ask(erpRefs(asked)),
      new Promise<never>((_, no) => {
        timer = setTimeout(() => no(new Error('erp_slow')), ERP_WAIT_MS);
      }),
    ]);
    const a = applyErpPrices(asked, prices);
    const held = [...(list.erpSync?.held ?? []).filter((h) => !(h.id in erpCodes)), ...a.held];
    const sync: ErpSync = list.erpSync ?? {
      at,
      updated: a.updated.length,
      notFound: [],
      noPrice: [],
      currency: [],
    };
    return {
      ...a.list,
      erpCodes: list.erpCodes,
      ...(list.erpSync || held.length > 0
        ? { erpSync: { ...sync, held: held.length > 0 ? held : undefined } }
        : {}),
    };
  } catch {
    return list;
  } finally {
    clearTimeout(timer);
  }
}

export async function handleManager(req: Request, deps: ManagerDeps): Promise<Response> {
  if (req.method !== 'GET' && req.method !== 'PUT' && req.method !== 'POST')
    return json(405, { error: { code: 'method_not_allowed' } });
  if (!deps.limiter.take(clientIp(req))) return json(429, { error: { code: 'rate_limited' } });
  const user = await deps.auth(req);
  if (!user) return json(401, { error: { code: 'unauthorized' } });
  // D-54: the catalogue is the office's (admin, manager, ADR-031 assistant), not an operator's
  if (!worksCatalogue(user)) return json(403, { error: { code: 'forbidden' } });

  if (req.method === 'POST' && req.headers.has('x-file-name')) {
    // ADR-057: POST /api/manager (x-file-name, compressed body) -> {url}; saved with the catalog
    if (!deps.files) return json(503, { error: { code: 'storage_not_configured' } });
    let name = '';
    try {
      name = decodeURIComponent(req.headers.get('x-file-name')!);
    } catch {
      // stays unknown
    }
    if (!FILE_TYPES.test(name)) return json(400, { error: { code: 'invalid_file' } });
    const body = await req.arrayBuffer();
    if (body.byteLength === 0 || body.byteLength > FILE_MAX_BYTES)
      return json(413, { error: { code: 'file_too_large' } });
    return json(200, { ok: true, url: await deps.files.put(body) });
  }
  if (req.method === 'POST') {
    // D-21: POST /api/manager (x-material-id, image body) -> {url}; saved with the catalog later
    if (!deps.putTexture) return json(503, { error: { code: 'storage_not_configured' } });
    const id = req.headers.get('x-material-id') ?? '';
    const type = (req.headers.get('content-type') ?? '').split(';')[0]!.trim();
    if (!/^[a-z0-9_]{1,40}$/.test(id) || !TEXTURE_TYPES.includes(type))
      return json(400, { error: { code: 'invalid_texture' } });
    const body = await req.arrayBuffer();
    if (body.byteLength === 0 || body.byteLength > TEXTURE_MAX_BYTES)
      return json(413, { error: { code: 'too_large' } });
    const ext = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg';
    const url = await deps.putTexture(`textures/${id}.${ext}`, body, type);
    return json(200, { ok: true, url });
  }
  if (req.method === 'GET') {
    const file = new URL(req.url).searchParams.get('file');
    if (file !== null) return readFile(file, deps);
    return json(200, await currentState(deps, user));
  }
  try {
    return await saveManager(req, deps, user);
  } catch (e) {
    // ADR-030: "Narxlar" / "Katalog" changed meanwhile (the 1C cron, another manager): nothing
    // was written; the page gets the current list to start again from
    if (!(e instanceof TabConflict)) throw e;
    return json(409, {
      error: { code: 'conflict', tab: e.tab },
      ...(await currentState(deps, user)),
    });
  }
}

/** ADR-057: GET /api/manager?file=<project>.<place>: a file of a saved project, compressed as sent */
async function readFile(ref: string, deps: ManagerDeps): Promise<Response> {
  const [id, place] = ref.split('.');
  const ext = (await deps.catalogStore?.loadVersioned())?.value;
  const file = ext?.projects?.find((p) => p.id === id)?.files[Number(place)];
  if (!file || !deps.files || !textureUrlAllowed(file.url))
    return json(404, { error: { code: 'not_found' } });
  const body = await deps.files.get(file.url);
  if (!body) return json(404, { error: { code: 'not_found' } });
  return new Response(new Uint8Array(body), {
    headers: { 'content-type': 'application/octet-stream', 'cache-control': 'no-store' },
  });
}

/**
 * What the manager page works on, read from the tabs themselves (not the caches), so the page
 * saves against its true version. ADR-030 update: the version names both tabs,
 * "<Narxlar>.<Katalog>", so a page with older collections or photos cannot undo newer ones.
 */
async function currentState(deps: ManagerDeps, user: StaffUser) {
  const [fresh, stored] = await Promise.all([
    deps.store.loadVersioned(),
    deps.catalogStore?.loadVersioned(),
  ]);
  if (fresh.value) deps.prices.set(fresh.value.list, fresh.value.updatedAt);
  if (stored) deps.catalog?.set(stored.value);
  const { list, updatedAt } = await deps.prices.get();
  return {
    list: moneyFor(user, list),
    updatedAt,
    catalog: stored?.value ?? (await deps.catalog?.get()),
    version: stored ? `${fresh.version}.${stored.version}` : fresh.version,
  };
}

/** ADR-031: the price list a staff member is given */
const moneyFor = (user: StaffUser, list: PriceList) =>
  seesMoney(user) ? list : listForAssistant(list);

/**
 * ADR-030 update: the prices could not be written after the catalogue was: the catalogue goes back
 * to what it was, or a board just added would stand there without its 1C link and price, and be
 * added again by the next "Saqlash". A colleague's save made meanwhile is left alone.
 */
async function putBack(deps: ManagerDeps, written: CatalogExtension, before: CatalogExtension) {
  const text = (ext: CatalogExtension) => JSON.stringify(catalogToRows(ext));
  try {
    const now = await deps.catalogStore!.loadVersioned();
    if (text(now.value) !== text(written)) return;
    await deps.catalogStore!.save(before, now.version);
    deps.catalog?.set(before);
  } catch {
    // Google is still silent: the page puts the two halves together at the next save (mergeWork)
  }
}

async function saveManager(req: Request, deps: ManagerDeps, user: StaffUser): Promise<Response> {
  let body: { list?: unknown; catalog?: unknown; version?: unknown };
  try {
    const text = await req.text();
    if (text.length > (deps.allowDataUrls ? 30_000_000 : MAX_BODY * 5))
      return json(413, { error: { code: 'too_large' } });
    body = JSON.parse(text) as typeof body;
  } catch {
    return json(400, { error: { code: 'invalid_request' } });
  }
  // ADR-030: a page that loaded an older "Narxlar" is told so before anything is written
  // (a page opened before the version named both tabs sends the "Narxlar" part only)
  const [base, baseCatalog] = typeof body.version === 'string' ? body.version.split('.') : [];
  if (base !== undefined && body.list !== undefined)
    checkVersion('Narxlar', (await deps.store.loadVersioned()).version, base);
  // D-20: the catalog first (append-only merge on the stored one), then the prices; the prices
  // are checked before anything is written, so a wrong one never leaves half a save behind
  let catalog = deps.catalog ? await deps.catalog.get() : undefined;
  const updatedAt = tashkentMinute(deps.now());
  const parsed = body.list === undefined ? null : parsePriceList(body.list, `live-${updatedAt}`);
  if (parsed && !parsed.ok)
    return json(400, { error: { code: 'invalid_price', field: parsed.field } });
  let links: ErpLink[] = [];
  let undoCatalog = async () => {};
  if (body.catalog !== undefined) {
    if (!deps.catalogStore || !deps.catalog)
      return json(503, { error: { code: 'not_configured' } });
    // ADR-030: merged into what the tab holds now and saved against that version; another save
    // in between (a second manager) is merged again once, never undone
    let merged: ReturnType<typeof mergeCatalog> | undefined;
    for (let attempt = 0; ; attempt++) {
      const stored = await deps.catalogStore.loadVersioned();
      checkVersion('Katalog', stored.version, baseCatalog);
      merged = mergeCatalog(stored.value, body.catalog, { allowDataUrls: deps.allowDataUrls });
      if (!merged.ok) break;
      try {
        await deps.catalogStore.save(merged.ext, stored.version);
        const { ext } = merged;
        undoCatalog = () => putBack(deps, ext, stored.value);
        break;
      } catch (e) {
        if (!(e instanceof TabConflict) || attempt >= 1) throw e;
      }
    }
    if (!merged.ok) return json(400, { error: { code: 'invalid_catalog', field: merged.field } });
    deps.catalog.set(merged.ext);
    catalog = merged.ext;
    // ADR-031: an assistant's new 1C item brings no price of the request (pricesFromErp asks 1C)
    // a trial price is the server's own figure, so theirs gets one too
    links = seesMoney(user)
      ? merged.links
      : merged.links.map((l) => (l.trial ? l : { ...l, price: undefined, markupPct: undefined }));
  }
  if (!parsed) {
    const { list, updatedAt } = await deps.prices.get();
    return json(200, { ok: true, list: moneyFor(user, list), updatedAt, catalog });
  }
  // ADR-030: saved against the version the page loaded (GET), checked once more at the write; a
  // page without one (opened before this release) saves as before
  // ADR-031: an assistant changes nothing that is money: the stored amounts are kept
  const sent = parsed.list;
  let before: PriceList | undefined;
  if (!seesMoney(user)) {
    const stored = (await deps.store.loadVersioned()).value;
    if (!stored) return json(403, { error: { code: 'forbidden' } });
    before = stored.list;
    parsed.list = {
      ...assistantSave(stored.list, parsed.list),
      priceListVersion: parsed.list.priceListVersion,
    };
  }
  // D-31: an item just taken from 1C keeps its 1C article and price under its new id
  for (const l of links) {
    if (l.article) parsed.list = linkErp(parsed.list, l.id, l.article, l.key);
    if (l.markupPct !== undefined)
      parsed.list.goodsMarkupPct = { ...parsed.list.goodsMarkupPct, [l.id]: l.markupPct };
    if (l.price === undefined) continue;
    if (l.trial) parsed.list.trial = { ...parsed.list.trial, [l.id]: l.price };
    // ADR-058: a finished good's cost stands with the hardware's, under its own id
    if (l.kind !== 'material') parsed.list.hardware[l.id] = l.price;
    else if (l.sheet)
      parsed.list.boardSheets = {
        ...parsed.list.boardSheets,
        [l.id]: { price: l.price, lengthMm: l.sheet.lengthMm, widthMm: l.sheet.widthMm },
      };
  }
  if (before && deps.erpPrices)
    parsed.list = await pricesFromErp(parsed.list, before, sent, deps.erpPrices, updatedAt);
  try {
    await deps.store.save(parsed.list, updatedAt, base);
  } catch (e) {
    await undoCatalog();
    throw e;
  }
  deps.prices.set(parsed.list, updatedAt);
  return json(200, { ok: true, ...(await currentState(deps, user)) });
}
