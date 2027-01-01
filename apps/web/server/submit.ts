import {
  ORDER_SCHEMA_VERSION,
  catalogExtension,
  currentTemplate,
  goodsPrice,
  type PriceList,
  type Template,
} from '@dafna/engine';
import {
  MAX_GOODS_LINES,
  MAX_GOODS_QUANTITY,
  MAX_ORDER_ITEMS,
  MAX_QUANTITY,
  isHelpRequest,
  requestText,
  type SubmitErrorCode,
  type SubmitRequest,
} from '../src/lead/api';
import { cleanContact, validateContact, type ContactInput } from '../src/lead/contact';
import { goodsText, type GoodsLine } from '../src/lead/goods';
import { phoneE164 } from '../src/lead/phone';
import { checkConfiguration, priceOfOrder, summaryColumns } from './application';
import { assemblyPath } from './assemblyLink';
import { makeApplicationId, tashkentTimestamp } from './ids';
import { clientIp, type RateLimiter } from './rateLimit';
import type { LeadRecord, LeadStore, Notifier, OrderPart, StoredLead } from './types';
import { within } from './within';

/** Whole request body (JSON incl. the base64 renders). Vercel's own limit is 4.5 MB. */
export const MAX_BODY_CHARS = 3_000_000;
/** Decoded render (PNG or JPEG). */
export const MAX_RENDER_BYTES = 2_000_000;
/** Compact params JSON (a few hundred characters in practice). */
export const MAX_PARAMS_CHARS = 4_000;

const KEY_RE = /^[A-Za-z0-9-]{16,64}$/;
const KIOSK_RE = /^[A-Za-z0-9_-]{1,40}$/;
/** ADR-063: the order picture is a JPEG; a page opened before that still sends a PNG */
const PICTURES = [
  { prefix: 'data:image/png;base64,', signature: [0x89, 0x50, 0x4e, 0x47] },
  { prefix: 'data:image/jpeg;base64,', signature: [0xff, 0xd8, 0xff] },
];

/**
 * ADR-061: how long Google is waited for. The customer's page gives up after 15 s and the function
 * ends at 20 s, so a silent sheet must leave time to give the application to Telegram.
 */
export const WAIT = { lookupMs: 5000, storeMs: 6000, retryMs: 400 };

/** the milliseconds left of `ms`, counted from now */
const countdown = (ms: number) => {
  const end = Date.now() + ms;
  return () => end - Date.now();
};

export interface SubmitDeps {
  store: LeadStore;
  notifier: Notifier;
  now: () => Date;
  ipLimiter: RateLimiter;
  kioskLimiter: RateLimiter;
  /** VERCEL_GIT_COMMIT_SHA (or "dev") */
  engineVersion: string;
  /** D-12: HMAC key of the assembly-instructions link (absent = no link in the answer) */
  linkSecret?: string;
  /** error codes only — never contact data or secrets */
  log?: (event: string, detail?: Record<string, unknown>) => void;
  /**
   * founder 2026-12-03: the price list of /api/quote (CachedPrices), so the application keeps the
   * price the customer saw; absent or failing = the application is saved without a price
   */
  prices?: { get(): Promise<{ list: PriceList }> };
  /** other waits than WAIT (tests) */
  wait?: Partial<typeof WAIT>;
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

const fail = (
  status: number,
  code: SubmitErrorCode,
  extra: { fields?: string[]; issues?: string[] } = {},
) => json(status, { error: { code, ...extra } });

const isObject = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);

/** Decodes and checks the optional render; undefined = absent, null = invalid. */
function decodeRender(value: unknown): Uint8Array | undefined | null {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string') return null;
  const format = PICTURES.find((p) => value.startsWith(p.prefix));
  if (!format) return null;
  const bytes = Buffer.from(value.slice(format.prefix.length), 'base64');
  if (bytes.length === 0 || bytes.length > MAX_RENDER_BYTES) return null;
  if (!format.signature.every((b, i) => bytes[i] === b)) return null;
  return new Uint8Array(bytes);
}

interface OrderItem {
  template: Template;
  params: unknown;
  quantity: number;
  render?: Uint8Array;
}

/**
 * The products of the request: `items` (D-25, several products in one order) or the single
 * product / params / renderPng of older kiosks (D-8: no product = wardrobe). Invalid fields are
 * collected in `bad` ("items.1.params", or "params" for the single form).
 */
function readItems(b: Record<string, unknown>, bad: string[]): OrderItem[] {
  const multi = b.items !== undefined;
  const raw: unknown[] = multi
    ? Array.isArray(b.items)
      ? b.items
      : []
    : [{ product: b.product ?? 'wardrobe', params: b.params, renderPng: b.renderPng }];
  if (raw.length === 0 || raw.length > MAX_ORDER_ITEMS) bad.push('items');
  const out: OrderItem[] = [];
  raw.slice(0, MAX_ORDER_ITEMS).forEach((r, i) => {
    const field = (name: string) => (multi ? `items.${i}.${name}` : name);
    const it = isObject(r) ? r : {};
    // ADR-025: a collection model ('modest-desk', …) or a parametric product of an older kiosk
    const template = currentTemplate(typeof it.product === 'string' ? it.product : '');
    if (!template) bad.push(field('product'));
    if (!isObject(it.params) || JSON.stringify(it.params).length > MAX_PARAMS_CHARS) {
      bad.push(field('params'));
    }
    const quantity = it.quantity === undefined ? 1 : it.quantity;
    const qtyOk =
      typeof quantity === 'number' &&
      Number.isInteger(quantity) &&
      quantity >= 1 &&
      quantity <= MAX_QUANTITY;
    if (!qtyOk) bad.push(field('quantity'));
    const render = decodeRender(it.renderPng);
    if (render === null) bad.push(field('renderPng'));
    if (template && qtyOk) {
      out.push({
        template,
        params: it.params,
        quantity: quantity as number,
        ...(render ? { render } : {}),
      });
    }
  });
  return out;
}

/**
 * ADR-058: the finished goods of the request, by their catalogue ids. One hidden a minute ago is still
 * taken (the customer chose it, the manager talks it over); an unknown one is refused.
 */
function readGoodsOf(raw: unknown, bad: string[]): { id: string; name: string; qty: number }[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > MAX_GOODS_LINES) {
    bad.push('goods');
    return [];
  }
  const known = catalogExtension().goods ?? [];
  return raw.flatMap((r, i) => {
    const { id, quantity } = isObject(r) ? r : {};
    const good = known.find((g) => g.id === id);
    const ok =
      typeof quantity === 'number' &&
      Number.isInteger(quantity) &&
      quantity >= 1 &&
      quantity <= MAX_GOODS_QUANTITY;
    if (good && ok) return [{ id: good.id, name: good.name, qty: quantity }];
    bad.push(`goods.${i}`);
    return [];
  });
}

/** their sums as the customer saw them; an unreadable price list = no sums, never a lost order */
async function priceGoods(
  goods: { id: string; name: string; qty: number }[],
  prices: SubmitDeps['prices'],
): Promise<GoodsLine[]> {
  if (goods.length === 0) return [];
  const list = await prices?.get().then(
    (r) => r.list,
    () => null,
  );
  return goods.map(({ id, name, qty }) => {
    const one = list ? goodsPrice(list, id) : null;
    return { name, quantity: qty, sum: one === null ? null : one * qty };
  });
}

/**
 * POST /api/submit. Order of work: cheap checks -> engine re-validation -> idempotency lookup ->
 * persist the leads (the source of truth) -> notify Telegram. A notification failure never fails
 * the request: the row is marked "failed" and the cron retries it. ADR-061: a silent sheet does not
 * fail it either: the sales chat then gets the application, marked as not in the sheet.
 * D-25: an order may hold several products (one contact). Each product is its own application
 * (sheet row, ID, order sheet, GibLab file, assembly link), linked by the order ID = the first
 * product's ID and "2/3" in the row and the Telegram message.
 */
export async function handleSubmit(req: Request, deps: SubmitDeps): Promise<Response> {
  const log = deps.log ?? (() => {});
  if (req.method !== 'POST') return fail(405, 'method_not_allowed');
  if (!deps.ipLimiter.take(clientIp(req))) return fail(429, 'rate_limited');

  const declared = Number(req.headers.get('content-length') ?? '0');
  if (declared > MAX_BODY_CHARS) return fail(413, 'payload_too_large');
  const text = await req.text();
  if (text.length > MAX_BODY_CHARS) return fail(413, 'payload_too_large');

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return fail(400, 'invalid_json');
  }
  if (!isObject(body)) return fail(400, 'invalid_request');
  const b = body as Partial<SubmitRequest> & Record<string, unknown>;

  // honeypot: humans never see the field
  if (b.website !== undefined && b.website !== '') return fail(400, 'rejected');

  const bad: string[] = [];
  if (typeof b.idempotencyKey !== 'string' || !KEY_RE.test(b.idempotencyKey)) {
    bad.push('idempotencyKey');
  }
  if (b.lang !== 'uz' && b.lang !== 'ru') bad.push('lang');
  if (b.kioskId !== undefined && (typeof b.kioskId !== 'string' || !KIOSK_RE.test(b.kioskId))) {
    bad.push('kioskId');
  }
  if (b.request !== undefined && !isHelpRequest(b.request)) bad.push('request');
  if (!isObject(b.contact)) bad.push('contact');
  const items = readItems(b, bad);
  const goods = readGoodsOf(b.goods, bad);
  if (bad.length > 0) return fail(400, 'invalid_request', { fields: bad });

  const kioskId = b.kioskId ?? '';
  if (kioskId && !deps.kioskLimiter.take(kioskId)) return fail(429, 'rate_limited');

  const rawContact = b.contact as unknown as Record<string, unknown>;
  const contactIn: ContactInput = {
    firstName: typeof rawContact.firstName === 'string' ? rawContact.firstName : '',
    lastName: typeof rawContact.lastName === 'string' ? rawContact.lastName : '',
    phone: typeof rawContact.phone === 'string' ? rawContact.phone : '',
    consent: rawContact.consent === true,
  };
  // ADR-050: the website asks for the number only; the kiosk's form still requires the name
  const contactErrors = validateContact(contactIn, { nameOptional: !kioskId });
  if (Object.keys(contactErrors).length > 0) {
    return fail(422, 'invalid_contact', { fields: Object.keys(contactErrors) });
  }
  const contact = cleanContact(contactIn);

  // the engine is the authority: never trust the kiosk's own validation (every product)
  const checked = items.map(({ template: tpl, params }) => checkConfiguration(tpl, params));
  if (checked.some((c) => c.codes.length > 0 || !c.result.dimensions)) {
    return fail(422, 'invalid_configuration', {
      issues: [...new Set(checked.flatMap((c) => c.codes))],
    });
  }

  // one idempotency key per product: the request's key, then key~2, key~3, …
  const key = b.idempotencyKey as string;
  const itemKey = (i: number) => (i === 0 ? key : `${key}~${i + 1}`);
  // ADR-061: no document links for an application the sheet did not take (they read the sheet)
  const ok = (ids: string[], links = true) => {
    const secret = links ? deps.linkSecret : undefined;
    const paths = secret ? ids.map((id) => assemblyPath(id, secret)) : [];
    return json(200, {
      id: ids[0],
      status: 'submitted',
      ...(paths[0] ? { assemblyPath: paths[0] } : {}),
      ...(ids.length > 1 ? { ids, ...(paths.length > 0 ? { assemblyPaths: paths } : {}) } : {}),
    });
  };
  const wait = { ...WAIT, ...deps.wait };
  const multi = items.length > 1;
  // read beside the lookup, not after it; a silent price list = no price, never a lost order.
  // The whole order, also when a resend stores only its missing products (same numbers)
  const unread = (e: Error) => {
    log('price_failed', { message: e.message });
    return null;
  };
  const pricing = within(
    priceOfOrder(
      items.map((it, i) => ({
        template: it.template,
        params: checked[i]!.params,
        quantity: it.quantity,
      })),
      deps.prices,
      log,
    ),
    wait.lookupMs,
    'prices',
  ).catch(unread);
  const goodsPricing = within(priceGoods(goods, deps.prices), wait.lookupMs, 'prices').catch(
    unread,
  );

  // a resend (same key) finds the products stored before and only stores the missing ones
  const known: (string | null)[] = items.map(() => null);
  let storeFailed = false;
  const lookupLeft = countdown(wait.lookupMs);
  try {
    for (let i = 0; i < items.length; i++) {
      const row = await within(deps.store.findByKey(itemKey(i)), lookupLeft(), 'sheet lookup');
      known[i] = row?.id ?? null;
    }
  } catch (e) {
    log('store_lookup_failed', { message: (e as Error).message });
    storeFailed = true;
  }
  if (known.every((id) => id !== null)) return ok(known as string[]);

  const now = deps.now();
  const priced = await pricing;
  const goodsLines = await goodsPricing;
  const goodsCell = goodsText(
    goodsLines ?? goods.map((g) => ({ name: g.name, quantity: g.qty, sum: null })),
  );
  const leadOf = (i: number, id: string, orderId: string): LeadRecord => {
    const { template: tpl, quantity } = items[i]!;
    const { params, result } = checked[i]!;
    const summary = summaryColumns(tpl, params, result);
    return {
      id,
      createdAt: tashkentTimestamp(now),
      status: 'Yangi',
      firstName: contact.firstName,
      lastName: contact.lastName ?? '',
      phone: phoneE164(contact.phone),
      sizeMm: summary.sizeMm,
      corpus: summary.corpus,
      door: summary.door,
      sections: summary.sections,
      doors: summary.doors,
      kiosk: kioskId,
      lang: b.lang as string,
      telegram: 'pending',
      managerNote: '',
      manager: '',
      assignee: '',
      paramsJson: JSON.stringify(params),
      schemaVersion: ORDER_SCHEMA_VERSION,
      templateVersion: tpl.templateVersion,
      engineVersion: deps.engineVersion,
      idempotencyKey: itemKey(i),
      telegramAttempts: 0,
      product: summary.product,
      templateId: tpl.templateId,
      orderId: multi ? orderId : '',
      orderItem: multi ? `${i + 1}/${items.length}` : '',
      quantity,
      price: priced?.lines[i] ?? null,
      priceList: priced?.priceList ?? '',
      edited: '',
      original: '',
      request: b.request ? requestText(b.request) : '',
      // the order's goods once, on its first product
      goods: i === 0 ? goodsCell : '',
    };
  };

  const ids: (string | null)[] = [...known];
  const saved: StoredLead[] = [];
  const storeLeft = countdown(wait.storeMs);
  const timed = <T>(work: Promise<T>) => within(work, storeLeft(), 'sheet');

  /** the ID for product i; or the row of the same product, stored by the same request meanwhile */
  const freeId = async (i: number): Promise<{ id: string; row?: StoredLead }> => {
    for (let salt = 0; ; salt++) {
      const id = makeApplicationId(itemKey(i), now, salt);
      const row = await timed(deps.store.findById(id));
      if (row?.idempotencyKey === itemKey(i)) return { id, row };
      if (!row || salt >= 5) return { id };
    }
  };
  /** ADR-061: a short refusal of Google is tried once more; a silent one has used the time up */
  const append = async (lead: LeadRecord): Promise<StoredLead> => {
    try {
      return await timed(deps.store.append(lead));
    } catch (e) {
      log('store_append_retry', { id: lead.id, message: (e as Error).message });
      await new Promise((r) => setTimeout(r, wait.retryMs));
      // an answer may be lost after the row was written: look before writing it again
      return (
        (await timed(deps.store.findByKey(lead.idempotencyKey))) ??
        (await timed(deps.store.append(lead)))
      );
    }
  };

  if (!storeFailed) {
    try {
      for (let i = 0; i < items.length; i++) {
        if (known[i] !== null) continue;
        const { id, row } = await freeId(i);
        ids[i] = id;
        if (row) {
          known[i] = id;
          continue;
        }
        const stored = await append(leadOf(i, id, ids[0] ?? id));
        // ADR-061: the same request twice at once: one application, one message
        const first = await timed(deps.store.settleRepeat(stored)).catch((e: Error) => {
          log('store_settle_failed', { id, message: e.message });
          return null;
        });
        if (first) ids[i] = first.id;
        else saved.push(stored);
        known[i] = ids[i]!;
      }
    } catch (e) {
      log('store_append_failed', { message: (e as Error).message });
      storeFailed = true;
    }
  }

  const renderOf = (lead: LeadRecord) =>
    items.find((_, i) => itemKey(i) === lead.idempotencyKey)?.render;
  // ADR-063: one order, one message
  let delivered = false;
  try {
    if (saved.length > 0)
      await deps.notifier.notifyOrder(saved.map((lead) => ({ lead, render: renderOf(lead) })));
    delivered = true;
  } catch (e) {
    log('telegram_failed', { id: saved[0]!.id, message: (e as Error).message });
  }
  for (const lead of saved) {
    // a failed bookkeeping write leaves the row "pending": the cron then retries it later
    await deps.store
      .updateTelegram(lead, delivered ? 'sent' : 'failed', 1)
      .catch((err: Error) => log('store_update_failed', { id: lead.id, message: err.message }));
  }
  if (!storeFailed) return ok(ids as string[]);

  // ADR-061: what the sheet did not take goes to the sales chat, marked so: the office calls from
  // there. Only when Telegram is silent too is the customer asked to send again (same key).
  const orderId = ids[0] ?? makeApplicationId(itemKey(0), now);
  const unsaved: OrderPart[] = [];
  for (let i = 0; i < items.length; i++) {
    if (known[i] !== null) continue;
    const id = ids[i] ?? (i === 0 ? orderId : makeApplicationId(itemKey(i), now));
    ids[i] = id;
    unsaved.push({ lead: leadOf(i, id, orderId), render: items[i]!.render });
  }
  try {
    await deps.notifier.notifyOrder(unsaved, { unsaved: true });
    for (const { lead } of unsaved) log('application_unsaved', { id: lead.id });
  } catch (e) {
    log('telegram_failed', { message: (e as Error).message });
    return fail(503, 'storage_failed');
  }
  return ok(ids as string[], false);
}
