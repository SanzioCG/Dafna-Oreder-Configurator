import {
  NO_COST_SETTINGS,
  collectionHardware,
  costOf,
  generate,
  hardwareV1,
  priceOrder,
  type CostResult,
  type CostSettings,
  type Params,
  type PriceList,
  type PriceService,
} from '@dafna/engine';
import { MAX_B2B_QUANTITY } from '../src/b2b/limits';
import type { CachedCatalog } from './catalog';
import { TabConflict, checkVersion, versionOf, type Versioned } from './conflict';
import { SheetTab, type PriceSheetConfig } from './priceSheet';
import { tashkentMinute, templateOf, type AuthOf, type PriceSource } from './prices';
import { clientIp, type RateLimiter } from './rateLimit';
import { seesMoney } from './staffAuth';

/**
 * ADR-047: the B2B cost calculator. The prices are the configurator's (tab "Narxlar", read only
 * here); what the cost is made of is B2B's own (tab "B2B tannarx"), so changing it never touches
 * the price a customer of the site gets.
 *
 *   POST /api/b2b  {templateId, templateVersion, params, quantity, settings} -> CostReport
 *                  (the page's settings travel with the question: no Google Sheets read per change,
 *                  and a switch shows its effect before it is saved)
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

export interface CostReport extends CostResult {
  quantity: number;
  /** all pieces */
  orderTotal: number;
  /** one piece when it is made alone (its own sheets) */
  alone: number;
  /** whole sheets the order takes, per board */
  boards: { material: string; sheets: number }[];
  /** why the number is not right: a part larger than its sheet, 'configuration', no price */
  problems: string[];
  /** in the furniture but in no price: connectors, screws, shelf pins (pieces per product) */
  uncounted: { ref: string; qty: number }[];
  currency: string;
  /** when the office last saved the prices (Tashkent) */
  pricesAt: string | null;
}

export interface B2bDeps {
  store: CostSettingsStore;
  prices: PriceSource;
  catalog?: CachedCatalog;
  auth: AuthOf;
  limiter: RateLimiter;
  now: () => Date;
  log?: (event: string, detail: Record<string, unknown>) => void;
}

/** every change on the page asks once; an office shares one address */
export const B2B_LIMIT = { limit: 1200, windowMs: 5 * 60 * 1000 };
const MAX_BODY = 40_000;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
const fail = (status: number, code: string) => json(status, { error: { code } });

export async function handleB2b(req: Request, deps: B2bDeps): Promise<Response> {
  if (!['GET', 'PUT', 'POST'].includes(req.method)) return fail(405, 'method_not_allowed');
  if (!deps.limiter.take(clientIp(req))) return fail(429, 'rate_limited');
  try {
    const user = await deps.auth(req);
    if (!user) return fail(401, 'unauthorized');
    if (!seesMoney(user)) return fail(403, 'forbidden');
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
    return req.method === 'PUT' ? await save(body, deps) : await report(body, deps);
  } catch (e) {
    deps.log?.('b2b_failed', { message: e instanceof Error ? e.message : String(e) });
    return fail(503, 'b2b_failed');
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

async function report(body: Record<string, unknown>, deps: B2bDeps): Promise<Response> {
  const template = templateOf(body.templateId, body.templateVersion);
  const quantity = body.quantity ?? 1;
  const settings = parseSettings(body.settings ?? NO_COST_SETTINGS);
  if (!template || !settings || typeof body.params !== 'object' || body.params === null)
    return fail(400, 'invalid_request');
  if (
    typeof quantity !== 'number' ||
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > MAX_B2B_QUANTITY
  )
    return fail(400, 'invalid_quantity');
  await deps.catalog?.get();
  const { list, updatedAt } = await deps.prices.get();
  const params = body.params as Params;
  const order = priceOrder([{ template, params, quantity }], list);
  const item = order.items[0]!;
  const type = template.productType;
  const cost = costOf(item.breakdown, list, type, settings);
  const alone =
    quantity === 1
      ? cost
      : costOf(
          priceOrder([{ template, params, quantity: 1 }], list).items[0]!.breakdown,
          list,
          type,
          settings,
        );
  const out: CostReport = {
    ...cost,
    quantity,
    orderTotal: cost.total * quantity,
    alone: alone.total,
    boards: order.boards.map((b) => ({ material: b.material, sheets: b.sheets })),
    problems: item.problems,
    uncounted: collectionHardware(template, generate(template, params).hardware ?? [])
      .filter((h) => hardwareV1.items.find((i) => i.id === h.ref)?.use === 'production')
      .map((h) => ({ ref: h.ref, qty: h.qty })),
    currency: order.currency,
    pricesAt: updatedAt,
  };
  return json(200, out);
}
