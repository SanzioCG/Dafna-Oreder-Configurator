import {
  NO_COST_SETTINGS,
  allMaterials,
  b2bModel,
  catalogExtension,
  boardThickness,
  buildB2b,
  checkB2bPiece,
  collectionHardware,
  costGoods,
  costPieces,
  erpPickId,
  generate,
  getMaterial,
  hardwareV1,
  type CostPick,
  type CostPiece,
  type CostSettings,
  type Params,
  type PriceList,
  type PriceService,
} from '@dafna/engine';
import { DEMO } from '../src/b2b/demo';
import { demoPrices } from './b2bDemo';
import {
  MAX_B2B_ADDED,
  MAX_B2B_GOODS,
  MAX_B2B_LINES,
  MAX_B2B_MARKUP,
  MAX_B2B_QUANTITY,
} from '../src/b2b/limits';
import {
  ERP_WHAT,
  MAX_GOODS_PRICE,
  boardFromName,
  type B2bLine,
  type Changes,
  type ErpFound,
  type ErpPickRef,
  type ErpWhat,
  type LineCost,
  type OwnLine,
  type RequestCost,
  type SiteGoods,
  type SiteGoodsRef,
} from '../src/b2b/request';
import { boardType } from '../src/manager/boardType';
import { inSom, sheetPrice } from '../src/manager/erpApply';
import type { CachedCatalog } from './catalog';
import { TabConflict, checkVersion, versionOf, type Versioned } from './conflict';
import { erpPrices, erpSearch, type ErpConfig, type ErpItem, type ErpPrice } from './erp1c';
import { SheetTab, type PriceSheetConfig } from './priceSheet';
import { tashkentMinute, templateOf, type AuthOf, type PriceSource } from './prices';
import { clientIp, type RateLimiter } from './rateLimit';
import { SITE } from './siteGoods';
import { seesMoney } from './staffAuth';
import { isTicket, signTicket } from './studioTicket';

/**
 * ADR-048: the B2B cost calculator. The prices are the configurator's (tab "Narxlar", read only
 * here); what the cost is made of is B2B's own (tab "B2B tannarx"), so changing it never touches
 * the price a customer of the site gets.
 *
 *   POST /api/b2b  {lines, settings, markup?} -> RequestCost (src/b2b/request.ts): a whole request,
 *                  its pieces cut together, every picked 1C item at 1C's price of today; with a
 *                  markup (%), or the office's own, also what each is offered to the customer for
 *                  (the page's settings travel with the question: no Google Sheets read per change,
 *                  and a switch shows its effect before it is saved)
 *   POST /api/b2b  {action: 'search', q, what} -> {items: ErpFound[]} (any item of 1C)
 *   GET  /api/b2b?list=site -> {goods: SiteGoods[]}: what dafna.uz sells. The shop shows it to
 *                  everyone, so this one answer needs no sign-in and Vercel's CDN keeps it
 *   GET  /api/b2b?picture=<file> -> a product's picture: the shop lets no other page read it
 *   POST /api/b2b  {action: 'studio'} -> {ticket}: to have pictures drawn (studioTicket.ts)
 *   GET  /api/b2b?studio=<ticket> -> 200 when the ticket is ours; the studio asks, without sign-in
 *   GET  /api/b2b  -> {settings, version, services}
 *   PUT  /api/b2b  {settings, version} -> the same; 409 when a colleague saved meanwhile
 *
 * Only for staff who see money (admin, manager): who else may see the cost is the founder's call.
 */
export interface CostSettingsStore {
  loadVersioned(): Promise<Versioned<CostSettings>>;
  /** throws TabConflict if someone saved since `expectVersion` */
  save(s: CostSettings, updatedAt: string, expectVersion?: string): Promise<void>;
}

export class MemoryCostSettingsStore implements CostSettingsStore {
  private saved: CostSettings = NO_COST_SETTINGS;
  async loadVersioned() {
    return { value: this.saved, version: versionOf(this.saved) };
  }
  async save(s: CostSettings, _updatedAt: string, expectVersion?: string) {
    checkVersion(COST_TAB, versionOf(this.saved), expectVersion);
    this.saved = s;
  }
}

export const COST_TAB = 'B2B tannarx';
const HEADER = ['Turi', 'Kalit', 'Nomi', 'Narxi', 'Birligi', 'Mahsulotlar', 'Saqlangan'];

export function settingsToRows(s: CostSettings, updatedAt: string): (string | number)[][] {
  return [
    HEADER,
    ['yangilangan', '', 'Oxirgi saqlash (Toshkent)', '', '', '', updatedAt],
    ...s.off.map((item) => ['ochirilgan', item, 'Hisobga olinmaydi', '', '', '', '']),
    ...s.extra.map((e) => ['band', e.id, e.name, e.price, e.basis, e.products.join(','), '']),
  ];
}

export function rowsToSettings(rows: unknown[][]): CostSettings {
  const text = (x: unknown) => String(x ?? '').trim();
  const off: string[] = [];
  const extra: unknown[] = [];
  for (const [kind, id, name, price, basis, products] of rows.slice(1)) {
    if (kind === 'ochirilgan') off.push(text(id));
    if (kind === 'band')
      extra.push({
        id: text(id),
        name: text(name),
        price: Number(text(price).replace(/\s/g, '')),
        basis: text(basis),
        products: text(products).split(',').filter(Boolean),
      });
  }
  // a row broken by hand is left out, the rest still counts
  return {
    off: off.filter((x) => ITEM.test(x)),
    extra: extra.map(parseItem).filter((x) => x !== null),
  };
}

export class GoogleSheetsCostSettingsStore implements CostSettingsStore {
  private readonly tab: SheetTab;
  constructor(config: PriceSheetConfig) {
    this.tab = new SheetTab(config, COST_TAB, { widths: [110, 170, 280, 120, 100, 200, 140] });
  }
  async loadVersioned() {
    const { value, version } = await this.tab.readVersioned();
    return { value: rowsToSettings(value), version };
  }
  async save(s: CostSettings, updatedAt: string, expectVersion?: string) {
    await this.tab.write(settingsToRows(s, updatedAt), expectVersion);
  }
}

const ITEM = /^[a-z][a-z0-9_]{0,40}$/;
const OWN_ITEM = /^b_[a-z0-9]{1,20}$/;
const BASES: PriceService['basis'][] = ['m2', 'edge_m', 'product', 'pct'];
const TYPES = ['wardrobe', 'pedestal', 'desk'];
export const MAX_COST_ITEMS = 50;

function parseItem(raw: unknown): PriceService | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { id, name, basis, price, products } = raw as Partial<PriceService>;
  const title = typeof name === 'string' ? name.trim().slice(0, 80) : '';
  if (typeof id !== 'string' || !OWN_ITEM.test(id) || !title) return null;
  if (!basis || !BASES.includes(basis)) return null;
  if (typeof price !== 'number' || !Number.isFinite(price) || price < 0) return null;
  if (price > (basis === 'pct' ? 100 : 1e9)) return null;
  if (!Array.isArray(products) || !products.every((p) => TYPES.includes(p))) return null;
  // a % may be 7.5; so'm are whole
  const amount = basis === 'pct' ? Math.round(price * 10) / 10 : Math.round(price);
  return { id, name: title, basis, price: amount, products };
}

/** the settings the page sent, or null when anything in them is wrong */
export function parseSettings(raw: unknown): CostSettings | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { off, extra } = raw as Partial<CostSettings>;
  if (!Array.isArray(off) || !Array.isArray(extra)) return null;
  if (off.length > 200 || extra.length > MAX_COST_ITEMS) return null;
  if (!off.every((x) => typeof x === 'string' && ITEM.test(x))) return null;
  const items = extra.map(parseItem);
  if (items.some((x) => x === null)) return null;
  if (new Set(items.map((x) => x!.id)).size !== items.length) return null;
  return { off: [...new Set(off)], extra: items as PriceService[] };
}

/** 1C for the B2B staff: any item of it, with today's price */
export interface B2bErp {
  search(q: string, what: ErpWhat, groups?: PriceList['erpKindGroups']): Promise<ErpItem[]>;
  /** by the items' keys; one asked lately is not asked again */
  prices(keys: string[]): Promise<Record<string, ErpPrice>>;
}

/** how long a 1C price is good: every change on the page asks for all the picked ones */
const ERP_TTL_MS = 10 * 60_000;

export function b2bErp(cfg: ErpConfig, now: () => number = Date.now): B2bErp {
  const kept = new Map<string, { at: number; price: ErpPrice }>();
  return {
    async search(q, what, groups) {
      if (what === 'edge') return erpSearch(cfg, q, 30, { group: 'material', sub: 'edge', groups });
      if (what === 'board') {
        const found = await erpSearch(cfg, q, 60, { group: 'material', groups });
        return found.filter((i) => boardType(i.name, i.kind) !== null).slice(0, 30);
      }
      return erpSearch(cfg, q, 30);
    },
    async prices(keys) {
      const missing = keys.filter((k) => now() - (kept.get(k)?.at ?? -Infinity) > ERP_TTL_MS);
      if (missing.length > 0) {
        if (kept.size > 2000) kept.clear();
        const got = await erpPrices(cfg, missing);
        for (const [k, price] of Object.entries(got)) kept.set(k, { at: now(), price });
      }
      return Object.fromEntries(
        keys.flatMap((k) => (kept.has(k) ? [[k, kept.get(k)!.price] as const] : [])),
      );
    },
  };
}

export interface B2bDeps {
  store: CostSettingsStore;
  prices: PriceSource;
  catalog?: CachedCatalog;
  /** null = 1C is not configured */
  erp?: B2bErp | null;
  /** the goods of dafna.uz */
  siteGoods?: () => Promise<SiteGoods[]>;
  /** signs the studio's tickets */
  secret?: string;
  /** reads the shop's pictures */
  fetchImpl?: typeof fetch;
  auth: AuthOf;
  limiter: RateLimiter;
  now: () => Date;
  log?: (event: string, detail: Record<string, unknown>) => void;
}

/** every change on the page asks once; an office shares one address */
export const B2B_LIMIT = { limit: 1200, windowMs: 5 * 60 * 1000 };
const MAX_BODY = 300_000;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
const fail = (status: number, code: string) => json(status, { error: { code } });

export async function handleB2b(req: Request, deps: B2bDeps): Promise<Response> {
  if (!['GET', 'PUT', 'POST'].includes(req.method)) return fail(405, 'method_not_allowed');
  if (!deps.limiter.take(clientIp(req))) return fail(429, 'rate_limited');
  if (asksSiteGoods(req)) return siteList(deps);
  if (req.method === 'GET') {
    const asked = new URL(req.url).searchParams;
    const [image, ticket] = [asked.get('picture'), asked.get('studio')];
    if (image !== null) return sitePhoto(image, deps);
    if (ticket !== null) {
      const ours = deps.secret && isTicket(ticket, deps.secret, deps.now().getTime());
      return ours ? json(200, { ok: true }) : fail(403, 'forbidden');
    }
  }
  try {
    const user = await deps.auth(req);
    if (!user) return fail(401, 'unauthorized');
    if (!seesMoney(user)) return fail(403, 'forbidden');
    // ADR-056: shown to people, with the missing prices made up; it saves nothing
    if (new URL(req.url).searchParams.get(DEMO) === '1') {
      if (req.method === 'PUT') return fail(403, 'forbidden');
      const { prices } = deps;
      const filled = async () => {
        const now = await prices.get();
        return { ...now, list: demoPrices(now.list) };
      };
      deps = { ...deps, prices: { get: filled } };
    }
    if (req.method === 'GET') return json(200, await state(deps));

    let body: Record<string, unknown>;
    try {
      const text = await req.text();
      if (text.length > MAX_BODY) return fail(413, 'too_large');
      const parsed: unknown = JSON.parse(text);
      if (typeof parsed !== 'object' || parsed === null) return fail(400, 'invalid_request');
      body = parsed as Record<string, unknown>;
    } catch {
      return fail(400, 'invalid_request');
    }
    if (req.method === 'PUT') return await save(body, deps);
    if (body.action === 'studio')
      return deps.secret
        ? json(200, { ticket: signTicket(deps.secret, deps.now().getTime()) })
        : fail(503, 'studio_unavailable');
    return body.action === 'search' ? await search(body, deps) : await report(body, deps);
  } catch (e) {
    deps.log?.('b2b_failed', { message: e instanceof Error ? e.message : String(e) });
    return fail(503, 'b2b_failed');
  }
}

/** kept by the CDN for half an hour; an older list is shown while a new one is read */
const SITE_CACHE = 'public, max-age=0, s-maxage=1800, stale-while-revalidate=604800';

export const asksSiteGoods = (req: Request) =>
  req.method === 'GET' && new URL(req.url).searchParams.get('list') === 'site';

export async function siteList(deps: Pick<B2bDeps, 'siteGoods' | 'log'>): Promise<Response> {
  if (!deps.siteGoods) return fail(503, 'site_unavailable');
  try {
    const res = json(200, { goods: await deps.siteGoods() });
    res.headers.set('cache-control', SITE_CACHE);
    return res;
  } catch (e) {
    deps.log?.('b2b_site_failed', { message: e instanceof Error ? e.message : String(e) });
    return fail(502, 'site_unavailable');
  }
}

/** the shop makes it 828 px wide itself, a JPEG for one who names no other kind */
async function sitePhoto(image: string, deps: B2bDeps): Promise<Response> {
  if (!/^[\w-][\w.-]{0,199}$/.test(image)) return fail(400, 'invalid_request');
  const at = encodeURIComponent(`https://cdn.dafna.uz/products/${image}`);
  try {
    const res = await (deps.fetchImpl ?? fetch)(`${SITE}/_next/image?url=${at}&w=828&q=75`, {
      signal: AbortSignal.timeout(15_000),
    });
    const type = res.headers.get('content-type') ?? '';
    if (!res.ok || !/^image\/(jpeg|png|webp)$/.test(type)) return fail(404, 'not_found');
    return new Response(await res.arrayBuffer(), {
      headers: { 'content-type': type, 'cache-control': 'public, max-age=86400, s-maxage=604800' },
    });
  } catch {
    return fail(502, 'site_unavailable');
  }
}

async function state(deps: B2bDeps) {
  const [{ value, version }, { list }] = await Promise.all([
    deps.store.loadVersioned(),
    deps.prices.get(),
  ]);
  return { settings: value, version, services: officeServices(list) };
}

/** the office's own services ("Xizmatlar"), shown among the items; edited on /manager only */
const officeServices = (list: PriceList): PriceService[] =>
  (list.services ?? []).filter((s) => s.basis !== 'manual_m');

async function save(body: Record<string, unknown>, deps: B2bDeps): Promise<Response> {
  const settings = parseSettings(body.settings);
  if (!settings || typeof body.version !== 'string') return fail(400, 'invalid_settings');
  try {
    await deps.store.save(settings, tashkentMinute(deps.now()), body.version);
  } catch (e) {
    if (!(e instanceof TabConflict)) throw e;
    return json(409, { error: { code: 'conflict' }, ...(await state(deps)) });
  }
  return json(200, await state(deps));
}

async function search(body: Record<string, unknown>, deps: B2bDeps): Promise<Response> {
  const q = typeof body.q === 'string' ? body.q.trim().slice(0, 80) : '';
  const what = ERP_WHAT.find((w) => w === body.what);
  if (q.length < 2 || !what) return fail(400, 'invalid_request');
  if (!deps.erp) return fail(503, 'erp_not_configured');
  const { list } = await deps.prices.get();
  try {
    const items = await deps.erp.search(q, what, list.erpKindGroups);
    const prices = await deps.erp.prices(items.map((i) => i.key));
    const found: ErpFound[] = items.map(({ key, name, article, unit }) => {
      const p = prices[key];
      const som = p ? inSom(p, list.usdRate) : null;
      return {
        key,
        name,
        article,
        unit,
        price: som !== null && what === 'board' ? sheetPrice(som, unit, boardFromName(name)) : som,
        stock: p?.stock ?? null,
      };
    });
    return json(200, { items: found });
  } catch (e) {
    // never 1C's own answer: it may name internal hosts
    deps.log?.('b2b_erp_failed', {
      message: e instanceof Error ? e.message.slice(0, 40) : 'error',
    });
    return fail(502, 'erp_unavailable');
  }
}

const GUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const REF = /^[a-z][a-z0-9_]{0,79}$/;
/** an entry of "Tashqi tovarlar" (catalog.ts) */
const OUTSIDE_ID = /^x_g\d{1,6}$/;
const isRecord = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);

function parsePick(raw: unknown): ErpPickRef | null {
  if (!isRecord(raw)) return null;
  const { key, name, unit, per } = raw;
  if (typeof key !== 'string' || !GUID.test(key)) return null;
  if (typeof name !== 'string' || typeof unit !== 'string') return null;
  if (typeof per !== 'number' || !(per > 0 && per <= 100_000)) return null;
  return { key, name: name.slice(0, 200), unit: unit.slice(0, 20), per };
}
const isCount = (x: unknown): x is number => typeof x === 'number' && x >= 0 && x <= 10_000;

function parseChanges(raw: Record<string, unknown>): Changes | null {
  const { swap, counts, added } = raw;
  if (!isRecord(swap) || !isRecord(counts) || !Array.isArray(added)) return null;
  if (added.length > MAX_B2B_ADDED) return null;
  const out: Changes = { swap: {}, counts: {}, added: [] };
  for (const [ref, p] of Object.entries(swap)) {
    const pick = parsePick(p);
    if (!REF.test(ref) || !pick) return null;
    out.swap[ref] = pick;
  }
  for (const [ref, n] of Object.entries(counts)) {
    if (!REF.test(ref) || !isCount(n)) return null;
    out.counts[ref] = n;
  }
  for (const a of added) {
    const pick = isRecord(a) ? parsePick(a.pick) : null;
    if (!pick || !isCount(a.qty)) return null;
    out.added.push({ pick, qty: a.qty });
  }
  return out;
}

const knownBoard = (id: string) => {
  const kind = getMaterial(allMaterials, id)?.kind;
  return kind !== undefined && kind !== 'metal';
};

/** a line of the request, or null when anything in it is wrong */
export function parseLine(raw: unknown): B2bLine | null {
  if (!isRecord(raw)) return null;
  const { id, quantity } = raw;
  if (typeof id !== 'string' || !/^[a-z0-9]{1,30}$/.test(id)) return null;
  if (typeof quantity !== 'number' || !Number.isInteger(quantity)) return null;
  const most = raw.kind === 'goods' ? MAX_B2B_GOODS : MAX_B2B_QUANTITY;
  if (quantity < 1 || quantity > most) return null;
  if (raw.kind === 'goods') {
    const { name, price } = raw;
    const pick = raw.pick === null ? null : parsePick(raw.pick);
    if (raw.pick !== null && !pick) return null;
    // a request saved before 2026-12-26 has none
    const site = raw.site == null ? null : parseSite(raw.site);
    if (raw.site != null && !site) return null;
    if (typeof name !== 'string' || !isPrice(price)) return null;
    const { outside } = raw;
    if (outside !== undefined && (typeof outside !== 'string' || !OUTSIDE_ID.test(outside)))
      return null;
    return {
      id,
      quantity,
      kind: 'goods',
      name: name.slice(0, 200),
      price: Math.round(price),
      pick,
      site,
      ...(outside !== undefined && { outside }),
    };
  }
  const changes = parseChanges(raw);
  if (!changes) return null;
  if (raw.kind === 'own') {
    const piece = checkB2bPiece(raw.piece, knownBoard);
    return piece && { id, quantity, kind: 'own', piece, ...changes };
  }
  const template = raw.kind === 'site' && templateOf(raw.templateId, raw.templateVersion);
  if (!template || !isRecord(raw.params)) return null;
  const { templateId, templateVersion } = template;
  const params = raw.params as Params;
  return { id, quantity, kind: 'site', templateId, templateVersion, params, ...changes };
}
function parseSite(raw: unknown): SiteGoodsRef | null {
  if (!isRecord(raw)) return null;
  const { article, url, image, price } = raw;
  if (typeof article !== 'string' || article.length > 40 || !isPrice(price)) return null;
  if (typeof url !== 'string' || !/^[\w.-]{1,300}$/.test(url)) return null;
  if (typeof image !== 'string' || !/^[\w.-]{0,200}$/.test(image)) return null;
  return { article, url, image, price };
}
const isPrice = (x: unknown): x is number =>
  typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= MAX_GOODS_PRICE;

async function report(body: Record<string, unknown>, deps: B2bDeps): Promise<Response> {
  const settings = parseSettings(body.settings ?? NO_COST_SETTINGS);
  if (!settings || !Array.isArray(body.lines)) return fail(400, 'invalid_request');
  if (body.lines.length > MAX_B2B_LINES) return fail(400, 'too_many_lines');
  const markup = body.markup ?? null;
  if (markup !== null && !isMarkup(markup)) return fail(400, 'invalid_request');
  // the office's own materials and sizes must be known before the lines are read
  await deps.catalog?.get();
  const lines = body.lines.map(parseLine);
  if (lines.some((l) => l === null)) return fail(400, 'invalid_request');
  const { list, updatedAt } = await deps.prices.get();
  const office = list.b2bMarkupPct ?? null;
  const cost = await costRequest(
    lines as B2bLine[],
    settings,
    markup ?? office,
    list,
    updatedAt,
    deps,
  );
  return json(200, { ...cost, officeMarkup: office } satisfies RequestCost);
}

const isMarkup = (x: unknown): x is number =>
  typeof x === 'number' && x >= 0 && x <= MAX_B2B_MARKUP;
/** the customer's prices are whole thousands of so'm */
const SELL_STEP = 1000;

async function costRequest(
  lines: B2bLine[],
  settings: CostSettings,
  markup: number | null,
  list: PriceList,
  pricesAt: string | null,
  deps: B2bDeps,
): Promise<Omit<RequestCost, 'officeMarkup'>> {
  const picked = lines.flatMap((l) =>
    l.kind === 'goods'
      ? l.pick
        ? [l.pick]
        : []
      : [...Object.values(l.swap), ...l.added.map((a) => a.pick)],
  );
  let erp: Record<string, ErpPrice> = {};
  let erpFailed = false;
  if (picked.length > 0)
    try {
      if (!deps.erp) throw new Error('not configured');
      erp = await deps.erp.prices([...new Set(picked.map((p) => p.key))]);
    } catch (e) {
      erpFailed = true;
      const message = e instanceof Error ? e.message.slice(0, 40) : 'error';
      deps.log?.('b2b_erp_failed', { message });
    }
  const priced = (p: ErpPickRef, isBoard = false): CostPick => {
    const now = erp[p.key];
    const name = now?.name || p.name;
    const som = now ? (inSom(now, list.usdRate) ?? 0) : 0;
    const id = erpPickId(p.key);
    if (!isBoard) return { id, name, price: Math.round(som / p.per) };
    const board = boardFromName(name);
    return { id, name, price: sheetPrice(som, now?.unit ?? p.unit, board), board };
  };

  const thickness = boardThickness(allMaterials.materials);
  const furniture = lines.filter((l) => l.kind !== 'goods');
  const built = furniture.map((l) => {
    const template = l.kind === 'site' ? templateOf(l.templateId, l.templateVersion)! : undefined;
    const own = l.kind === 'own' ? buildB2b(l.piece, thickness) : null;
    const result = own ?? generate(template!, l.kind === 'site' ? l.params : {});
    const uncounted = template
      ? collectionHardware(template, result.hardware ?? []).filter(
          (h) => hardwareV1.items.find((i) => i.id === h.ref)?.use === 'production',
        )
      : [];
    const piece: CostPiece = {
      ...(template ? { template } : {}),
      productType: template?.productType ?? b2bModel((l as OwnLine).piece.model)!.productType,
      result,
      quantity: l.quantity,
      swap: Object.fromEntries(
        Object.entries(l.swap).map(([ref, p]) => [ref, priced(p, knownBoard(ref))]),
      ),
      counts: l.counts,
      added: l.added.map((a) => ({ pick: priced(a.pick), qty: a.qty })),
    };
    return { piece, notes: own?.notes ?? [], uncounted };
  });
  const cost = costPieces(
    built.map((b) => b.piece),
    list,
    allMaterials,
    settings,
  );
  const out = lines.map((l): Omit<LineCost, 'sell'> => {
    if (l.kind === 'goods' && l.outside) {
      // ADR-058: the office's name and price of today, whatever the page sent
      const name = catalogExtension().goods?.find((g) => g.id === l.outside)?.name ?? l.name;
      const goods = costGoods(name, list.hardware[l.outside] ?? 0, 'entered');
      return { id: l.id, cost: goods, problems: [], uncounted: [], notes: [] };
    }
    if (l.kind === 'goods') {
      const price = l.pick ? priced(l.pick).price : l.price;
      const goods = costGoods(
        l.name,
        price,
        l.pick ? 'erp' : l.site?.price === price ? 'site' : 'entered',
      );
      return { id: l.id, cost: goods, problems: [], uncounted: [], notes: [] };
    }
    const i = furniture.indexOf(l);
    const { piece, notes, uncounted } = built[i]!;
    const item = cost.items[i]!;
    return {
      id: l.id,
      cost: item,
      problems: [...(piece.result.dimensions ? [] : ['configuration']), ...item.tooLarge],
      uncounted: uncounted.map((h) => ({ ref: h.ref, qty: h.qty })),
      notes,
    };
  });
  const sum = (of: (c: LineCost['cost']) => number) =>
    out.reduce((s, l, i) => s + of(l.cost) * lines[i]!.quantity, 0);
  const priceOf = (l: B2bLine, { cost, problems }: Omit<LineCost, 'sell'>): number | null => {
    // the shop's own goods cost the customer what the shop asks, whatever Dafna pays for them
    if (l.kind === 'goods' && l.site) return l.site.price;
    if (markup === null || problems.length > 0 || cost.unpriced > 0 || cost.total <= 0) return null;
    return Math.ceil((cost.total * (1 + markup / 100)) / SELL_STEP) * SELL_STEP;
  };
  const sells = out.map((l, i) => priceOf(lines[i]!, l));
  return {
    lines: out.map((l, i) => ({ ...l, sell: sells[i]! })),
    total: sum((c) => c.total),
    sell: sells.includes(null)
      ? null
      : sells.reduce<number>((s, p, i) => s + p! * lines[i]!.quantity, 0),
    demo: sum((c) => c.demo),
    boards: cost.boards,
    erpFailed,
    pricesAt,
  };
}
