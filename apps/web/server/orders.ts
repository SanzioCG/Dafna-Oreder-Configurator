import { goodsWithoutMoney } from '../src/lead/goods';
import { currentTemplate, resolveParams, type PriceList } from '@dafna/engine';
import { MAX_QUANTITY } from '../src/lead/api';
import {
  editableParams,
  checkConfiguration,
  editableTemplate,
  priceOfOrder,
  storedParams,
  summaryColumns,
  type PricedItem,
} from './application';
import { assemblyPath, modelPath, modelUrl } from './assemblyLink';
import { tashkentTimestamp } from './ids';
import { orderPdfInput } from './orderPdf';
import { handleSample } from './sample';
import { buildOrderPdf } from './orderSheet';
import { buildWorkshopAssemblyPdf, workshopAssemblyInput } from './workshopAssemblyPdf';
import type { AuthOf } from './prices';
import { isOperator, seesMoney, type Assignee, type StaffUser } from './staffAuth';
import {
  LEAD_STATUSES,
  CANCELLED_STATUS,
  PRODUCTION_STATUS,
  RowGoneError,
  type ApplicationPatch,
  type LeadStore,
  type OriginalApplication,
  type StoredLead,
  type WorkshopSender,
} from './types';

/**
 * D-47 "Buyurtmalar" on the manager page: the applications of the Google Sheet "Arizalar" for
 * signed-in staff, and the manager's two fields (Holat, Menejer izohi) written back with the
 * name of who changed them. The sheet stays the store: the page reads it, nothing is copied.
 *
 *   GET  /api/orders                                   -> {orders, sheetUrl, people}
 *   POST /api/orders {ref, id, status?, managerNote?, assignee?}  -> {order, workshop?}
 *
 * founder 2026-12-03: the status "Ishlab chiqarishga berildi" sends the application's order PDF
 * and GibLab file to the workshop's Telegram chat first ({workshop: 'sent'}); a failed send
 * answers 502 workshop_failed and changes nothing. A status chosen in the sheet by hand sends
 * nothing (the manager page is the way to production).
 *
 * D-54: the admin and managers see every application and give it to someone ("Mas'ul": an
 * operator or a manager, by login; `people` = who can take one). ADR-031 (founder 2026-12-11):
 * an operator works on every application too (status, note, product) - never who has it, never
 * a price; the sheet link only for those who see money.
 *
 * ADR-026 update: POST {ref, id, edit: {values, quantity}} changes the product as agreed with the
 * customer on the phone - a collection model's sizes, shelves / drawers, decor and count, only
 * what the site sells - until it is given to production. The engine checks it as on submit, the
 * price of the whole order is computed again, the files the workshop gets later follow it, and
 * the application as the customer sent it is kept ("Asl ariza").
 *   {edit: {values, quantity, preview: true}} -> {preview}: the new price and size, nothing written
 *   POST {ref, id, revert: true}             -> {order}: back to what the customer sent
 *   GET  /api/orders?pdf=<ID>                -> the order PDF the workshop would get now
 *   GET  /api/orders?assembly=<ID>           -> ADR-035: the workshop's assembly card (PDF)
 *
 * ADR-052: POST /api/orders?sample=1 with a submit body -> what the sales chat would get; nothing
 * is stored or sent.
 *
 * ADR-037 (founder 2026-12-17, "faqat adminda"): POST {ref, id, delete: true} -> {deleted: id}
 * removes the application's row from the sheet - only the admin role (old test orders).
 */
export interface OrdersDeps {
  store: LeadStore;
  auth: AuthOf;
  /** the Google Sheet's address (a button "Google Sheetda ochish"); null in dev */
  sheetUrl: string | null;
  /** D-12 key of the assembly-instructions link (the order's PDF in the row's drawer) */
  linkSecret?: string;
  /** ADR-051: the site's public address (the drawing's QR code) */
  siteOrigin?: string;
  /** D-54: active managers and operators (an application is given to one of them) */
  people?: () => Promise<Assignee[]>;
  /**
   * founder 2026-12-03: the workshop's chat; "Ishlab chiqarishga berildi" sends it the
   * application's files (absent = dev without Telegram: the status changes, nothing is sent)
   */
  workshop?: WorkshopSender;
  /** error codes only — never contact data or secrets */
  log?: (event: string, detail?: Record<string, unknown>) => void;
  /** ADR-026 update: the price list of /api/quote (a changed product is priced again) */
  prices?: { get(): Promise<{ list: PriceList }> };
  /** VERCEL_GIT_COMMIT_SHA (or "dev"), stored with a changed product */
  engineVersion?: string;
  now?: () => Date;
  /** ADR-026 update: the workshop's order PDF (null = cannot be built); default: buildOrderPdf */
  orderPdf?: (lead: StoredLead, modelUrl?: string) => Promise<Uint8Array | null>;
  /** ADR-035: the assemblers' card (null = cannot be built); default: buildWorkshopAssemblyPdf */
  assemblyPdf?: (lead: StoredLead) => Promise<Uint8Array | null>;
}

const defaultOrderPdf = async (lead: StoredLead, modelUrl?: string) => {
  const input = orderPdfInput(lead);
  return input ? buildOrderPdf({ ...input, modelUrl }) : null;
};

const defaultAssemblyPdf = async (lead: StoredLead) => {
  const input = workshopAssemblyInput(lead);
  return input ? buildWorkshopAssemblyPdf(input) : null;
};

/** ADR-026 update: the choices the office may change (only a collection model's application) */
export interface OrderChoice {
  templateId: string;
  values: Record<string, number | string>;
}

/** ADR-026 update: what the customer sent, shown once the office changed the product */
export type OrderOriginal = Pick<
  OriginalApplication,
  'sizeMm' | 'corpus' | 'quantity' | 'price' | 'priceList'
>;

/** what the page shows of an application (no params JSON, no technical columns) */
export interface OrderRow {
  ref: number;
  id: string;
  createdAt: string;
  status: string;
  firstName: string;
  lastName: string;
  phone: string;
  product: string;
  sizeMm: string;
  corpus: string;
  door: string;
  sections: string;
  kiosk: string;
  telegram: string;
  managerNote: string;
  /** ADR-050: help with the size / a call back asked for ('' = an ordinary application) */
  request: string;
  /** ADR-058: finished goods ordered with it (src/lead/goods.ts; '' = none) */
  goods: string;
  manager: string;
  /** D-54: the login of who has the application ('' = nobody yet) */
  assignee: string;
  orderId: string;
  orderItem: string;
  quantity: number;
  /** founder 2026-12-03: what the customer saw (so'm, the pieces together); null = unknown */
  price: number | null;
  /** the price list behind it ("demo-…" = test prices) */
  priceList: string;
  /** the customer's assembly instructions PDF (signed link), when the key is known */
  pdfPath?: string;
  /** ADR-051: the page where the product is turned by hand */
  modelPath?: string;
  /** ADR-026 update: who changed the product on the phone, and when ('' = as sent) */
  edited: string;
  /** ADR-026 update: the application as the customer sent it (after a change) */
  original?: OrderOriginal;
  /** ADR-026 update: the current choices, when the office may change them */
  choice?: OrderChoice;
  /** ADR-026 update: changed and not given to production - it can go back to what was sent */
  canRevert?: true;
}

function choiceOf(r: StoredLead): OrderChoice | undefined {
  const template = editableTemplate(r);
  const stored = template ? storedParams(r) : null;
  if (!template || !stored) return undefined;
  const values: Record<string, number | string> = {};
  for (const key of editableParams(template)) {
    const def = template.parameters.find((p) => p.key === key);
    if (!def) continue;
    const v = stored[key] ?? def.default;
    if (typeof v === 'number' || typeof v === 'string') values[key] = v;
  }
  return { templateId: template.templateId, values };
}

/** the application as the customer sent it (null = never changed, or unreadable) */
function storedOriginal(r: Pick<StoredLead, 'original'>): OriginalApplication | null {
  if (!r.original) return null;
  try {
    const o = JSON.parse(r.original) as Partial<OriginalApplication>;
    if (typeof o.paramsJson !== 'string') return null;
    return {
      paramsJson: o.paramsJson,
      templateVersion: String(o.templateVersion ?? ''),
      engineVersion: String(o.engineVersion ?? ''),
      quantity: Number(o.quantity) || 1,
      sizeMm: String(o.sizeMm ?? ''),
      corpus: String(o.corpus ?? ''),
      door: String(o.door ?? ''),
      sections: String(o.sections ?? ''),
      doors: String(o.doors ?? ''),
      product: String(o.product ?? ''),
      price: typeof o.price === 'number' ? o.price : null,
      priceList: String(o.priceList ?? ''),
    };
  } catch {
    return null;
  }
}

function originalOf(r: StoredLead): OrderOriginal | undefined {
  const o = storedOriginal(r);
  return o
    ? {
        sizeMm: o.sizeMm,
        corpus: o.corpus,
        quantity: o.quantity,
        price: o.price,
        priceList: o.priceList,
      }
    : undefined;
}

/** changed since it was sent, still before the hand-off and not cancelled */
function canRevert(r: StoredLead): boolean {
  const o = storedOriginal(r);
  return (
    o !== null &&
    r.status !== PRODUCTION_STATUS &&
    r.status !== CANCELLED_STATUS &&
    (o.paramsJson !== r.paramsJson ||
      o.quantity !== r.quantity ||
      o.templateVersion !== r.templateVersion)
  );
}

export const toOrderRow = (r: StoredLead, linkSecret?: string): OrderRow => ({
  ref: r.ref,
  id: r.id,
  createdAt: r.createdAt,
  status: r.status || 'Yangi',
  firstName: r.firstName,
  lastName: r.lastName,
  phone: r.phone,
  product: r.product || 'Shkaf',
  sizeMm: r.sizeMm,
  corpus: r.corpus,
  door: r.door,
  sections: r.sections,
  kiosk: r.kiosk,
  telegram: r.telegram,
  managerNote: r.managerNote,
  request: r.request ?? '',
  goods: r.goods ?? '',
  manager: r.manager ?? '',
  assignee: r.assignee ?? '',
  orderId: r.orderId,
  orderItem: r.orderItem,
  quantity: r.quantity,
  price: r.price ?? null,
  priceList: r.priceList ?? '',
  ...(linkSecret && r.id
    ? { pdfPath: assemblyPath(r.id, linkSecret), modelPath: modelPath(r.id, linkSecret) }
    : {}),
  edited: r.edited ?? '',
  ...(originalOf(r) ? { original: originalOf(r) } : {}),
  ...(choiceOf(r) ? { choice: choiceOf(r) } : {}),
  ...(canRevert(r) ? { canRevert: true as const } : {}),
});

/**
 * ADR-031: an application for someone without "Moliya": the same, with no money in it (the
 * price, its price list and the price the customer first saw are left out on the server).
 */
export const withoutMoney = (o: OrderRow): OrderRow => ({
  ...o,
  price: null,
  priceList: '',
  goods: goodsWithoutMoney(o.goods),
  ...(o.original ? { original: { ...o.original, price: null, priceList: '' } } : {}),
});

/** ADR-031: the rows a staff member is given */
const rowOf =
  (user: StaffUser, linkSecret?: string) =>
  (r: StoredLead): OrderRow => {
    const o = toOrderRow(r, linkSecret);
    return seesMoney(user) ? o : withoutMoney(o);
  };

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

export async function handleOrders(req: Request, deps: OrdersDeps): Promise<Response> {
  try {
    return await answer(req, deps);
  } catch (e) {
    // ADR-061: the application was deleted while this was being done: no other row was touched
    if (e instanceof RowGoneError) return json(409, { error: { code: 'row_moved' } });
    throw e;
  }
}

async function answer(req: Request, deps: OrdersDeps): Promise<Response> {
  const user = await deps.auth(req);
  if (!user) return json(401, { error: { code: 'unauthorized' } });
  // D-54: an operator never gives applications out; ADR-031: but works on every one of them
  const operator = isOperator(user);

  if (req.method === 'GET') {
    const query = new URL(req.url).searchParams;
    const pdfId = query.get('pdf');
    if (pdfId !== null) return orderPdfResponse(pdfId, 'order', deps, new URL(req.url).origin);
    // ADR-035: the assemblers' card, for everyone who works the applications
    const assemblyId = query.get('assembly');
    if (assemblyId !== null)
      return orderPdfResponse(assemblyId, 'assembly', deps, new URL(req.url).origin);
    const rows = (await deps.store.listAll()).filter((r) => r.id);
    // newest first
    const orders = rows
      .map(rowOf(user, deps.linkSecret))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    // ADR-037 update (founder 2026-12-17): the sheet's link only for the admin - from the sheet
    // anyone could change or delete rows by hand
    const sheetUrl = user.role === 'admin' ? deps.sheetUrl : null;
    if (operator) return json(200, { orders, sheetUrl, people: [] });
    return json(200, { orders, sheetUrl, people: (await deps.people?.()) ?? [] });
  }
  if (req.method !== 'POST') return json(405, { error: { code: 'method_not_allowed' } });
  // ADR-052: the test mode; it is given neither the store nor the workshop's chat
  if (new URL(req.url).searchParams.get('sample') === '1')
    return handleSample(req, {
      linkSecret: deps.linkSecret,
      siteOrigin: deps.siteOrigin,
      ...(seesMoney(user) ? { prices: deps.prices } : {}),
      engineVersion: deps.engineVersion,
      now: deps.now,
      log: deps.log,
    });

  let body: {
    ref?: unknown;
    id?: unknown;
    status?: unknown;
    managerNote?: unknown;
    assignee?: unknown;
    edit?: unknown;
    revert?: unknown;
    delete?: unknown;
  };
  try {
    const t = await req.text();
    if (t.length > 6000) return json(413, { error: { code: 'too_large' } });
    body = JSON.parse(t) as typeof body;
  } catch {
    return json(400, { error: { code: 'invalid_request' } });
  }
  const ref = Number(body.ref);
  if (!Number.isInteger(ref) || ref < 2 || typeof body.id !== 'string')
    return json(400, { error: { code: 'invalid_request' } });
  if (body.edit !== undefined) return editProduct(ref, body.id, body.edit, user, operator, deps);
  if (body.revert === true) return revertProduct(ref, body.id, user, operator, deps);
  if (body.delete === true) return deleteOrder(ref, body.id, user, deps);
  const status = body.status === undefined ? undefined : String(body.status);
  if (status !== undefined && !(LEAD_STATUSES as readonly string[]).includes(status))
    return json(400, { error: { code: 'invalid_status' } });
  const managerNote =
    body.managerNote === undefined ? undefined : String(body.managerNote).slice(0, 1000);
  // D-54: who has it - the office decides, to an active manager / operator or nobody ('')
  const assignee =
    body.assignee === undefined ? undefined : String(body.assignee).trim().toLowerCase();
  if (assignee !== undefined) {
    if (operator) return json(403, { error: { code: 'forbidden' } });
    if (assignee !== '' && !((await deps.people?.()) ?? []).some((p) => p.login === assignee))
      return json(400, { error: { code: 'invalid_assignee' } });
  }
  // the row must still be the same application (someone may have sorted the sheet by hand)
  const row = await deps.store.findByRef(ref);
  if (!row || row.id !== body.id) return json(409, { error: { code: 'row_moved' } });
  const updated: StoredLead = {
    ...row,
    ...(status !== undefined ? { status } : {}),
    ...(managerNote !== undefined ? { managerNote } : {}),
    ...(assignee !== undefined ? { assignee } : {}),
    manager: user.name,
  };
  // founder 2026-12-03: given to production -> the workshop gets the files now (not before: the
  // order may still change on the phone). Sent first: if it fails the status stays as it was, so
  // the office sees it and chooses the status again.
  let workshop: 'sent' | 'off' | undefined;
  if (status === PRODUCTION_STATUS && row.status !== PRODUCTION_STATUS) {
    if (deps.workshop) {
      try {
        await deps.workshop.sendToWorkshop(updated, user.name);
        workshop = 'sent';
      } catch (e) {
        deps.log?.('workshop_failed', { id: row.id, message: (e as Error).message });
        return json(502, { error: { code: 'workshop_failed' } });
      }
    } else workshop = 'off';
  }
  // ADR-061: the send above takes seconds; the store finds the row again before it writes
  const at = await deps.store
    .updateByManager(row, { status, managerNote, assignee, manager: user.name })
    .catch((e: Error) => {
      // the workshop has the files of an application whose status could not be saved
      if (workshop === 'sent')
        deps.log?.('workshop_sent_unsaved', { id: row.id, message: e.message });
      throw e;
    });
  return json(200, {
    order: rowOf(user, deps.linkSecret)({ ...updated, ref: at }),
    ...(workshop ? { workshop } : {}),
  });
}

/** ADR-026 update: the office changes the product as agreed with the customer on the phone */
async function editProduct(
  ref: number,
  id: string,
  edit: unknown,
  user: StaffUser,
  operator: boolean,
  deps: OrdersDeps,
): Promise<Response> {
  const e = (edit ?? {}) as { values?: unknown; quantity?: unknown; preview?: unknown };
  const values = e.values;
  const quantity = e.quantity;
  if (
    values === null ||
    typeof values !== 'object' ||
    Array.isArray(values) ||
    typeof quantity !== 'number' ||
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > MAX_QUANTITY
  )
    return json(400, { error: { code: 'invalid_request' } });

  const rows = await deps.store.listAll();
  const row = rows.find((r) => r.ref === ref);
  if (!row || row.id !== id) return json(409, { error: { code: 'row_moved' } });
  // the workshop already has the files: a change now would never reach it
  if (row.status === PRODUCTION_STATUS) return json(409, { error: { code: 'in_production' } });
  // a cancelled order is not worked on (the office first sets another status, if it comes back)
  if (row.status === CANCELLED_STATUS) return json(409, { error: { code: 'cancelled' } });
  const template = editableTemplate(row);
  const stored = template ? storedParams(row) : null;
  if (!template || !stored) return json(409, { error: { code: 'not_editable' } });

  // only the choices the site offers, each a number (size, count) or a decor id
  const allowed = new Set<string>(editableParams(template));
  const patchValues: Record<string, number | string> = {};
  for (const [key, v] of Object.entries(values as Record<string, unknown>)) {
    if (!allowed.has(key) || (typeof v !== 'number' && typeof v !== 'string'))
      return json(400, { error: { code: 'invalid_request' } });
    patchValues[key] = v;
  }
  // a size the application was sold in stays allowed (the editor offers it), even unsold now
  const checked = checkConfiguration(template, { ...stored, ...patchValues }, stored);
  if (checked.codes.length > 0 || !checked.result.dimensions)
    return json(422, {
      error: { code: 'invalid_configuration', issues: [...new Set(checked.codes)] },
    });

  // the price of the whole order again (its pieces are nested together), cancelled ones aside
  const items: PricedItem[] = [];
  let mine = -1;
  const order = row.orderId ? rows.filter((r) => r.orderId === row.orderId) : [row];
  for (const r of order) {
    if (r.ref === row.ref) {
      mine = items.length;
      items.push({ template, params: checked.params, quantity });
      continue;
    }
    if (r.status === CANCELLED_STATUS) continue;
    const t = currentTemplate(r.templateId || 'wardrobe');
    const p = storedParams(r);
    if (t && p)
      items.push({ template: t, params: resolveParams(t, p).params, quantity: r.quantity });
  }
  const log = deps.log ?? (() => {});
  const priced = await priceOfOrder(items, deps.prices, log);
  const summary = summaryColumns(template, checked.params, checked.result);
  // the office tells the customer the new price before it is saved
  if (e.preview === true)
    return json(200, {
      preview: {
        // ADR-031: the new price only for staff who see money
        price: seesMoney(user) ? (priced?.lines[mine] ?? null) : null,
        priceList: seesMoney(user) ? (priced?.priceList ?? '') : '',
        quantity,
        sizeMm: summary.sizeMm,
      },
    });

  const now = deps.now?.() ?? new Date();
  const original: OriginalApplication = {
    paramsJson: row.paramsJson,
    templateVersion: row.templateVersion,
    engineVersion: row.engineVersion,
    quantity: row.quantity,
    sizeMm: row.sizeMm,
    corpus: row.corpus,
    door: row.door,
    sections: row.sections,
    doors: row.doors,
    product: row.product,
    price: row.price ?? null,
    priceList: row.priceList ?? '',
  };
  const patch: ApplicationPatch = {
    ...summary,
    paramsJson: JSON.stringify(checked.params),
    templateVersion: template.templateVersion,
    engineVersion: deps.engineVersion ?? row.engineVersion,
    quantity,
    price: priced?.lines[mine] ?? null,
    priceList: priced?.priceList ?? '',
    edited: `${tashkentTimestamp(now)} · ${user.name}`,
    manager: user.name,
    // kept once: a second change keeps what the customer sent, not the first change
    ...(row.original ? {} : { original: JSON.stringify(original) }),
  };
  const at = await deps.store.updateApplication(row, patch);
  return json(200, { order: rowOf(user, deps.linkSecret)({ ...row, ...patch, ref: at }) });
}

/** ADR-037: the admin deletes an application (its sheet row); nobody else may */
async function deleteOrder(
  ref: number,
  id: string,
  user: StaffUser,
  deps: OrdersDeps,
): Promise<Response> {
  if (user.role !== 'admin') return json(403, { error: { code: 'forbidden_delete' } });
  // the row must still be this application: a wrong row is never deleted
  const row = await deps.store.findByRef(ref);
  if (!row || row.id !== id) return json(409, { error: { code: 'row_moved' } });
  await deps.store.deleteRow(row);
  // the ID and who deleted it, never contact data
  deps.log?.('order_deleted', { id, by: user.login });
  return json(200, { deleted: id });
}

/**
 * ADR-026 update: back to what the customer sent ("Asl ariza"): its params, template version,
 * readable columns, count and the price they saw; "Asl ariza" stays (a later change keeps it).
 */
async function revertProduct(
  ref: number,
  id: string,
  user: StaffUser,
  operator: boolean,
  deps: OrdersDeps,
): Promise<Response> {
  const row = await deps.store.findByRef(ref);
  if (!row || row.id !== id) return json(409, { error: { code: 'row_moved' } });
  if (row.status === PRODUCTION_STATUS) return json(409, { error: { code: 'in_production' } });
  // a cancelled order is not worked on (the office first sets another status, if it comes back)
  if (row.status === CANCELLED_STATUS) return json(409, { error: { code: 'cancelled' } });
  const o = storedOriginal(row);
  if (!o) return json(409, { error: { code: 'not_edited' } });
  const now = deps.now?.() ?? new Date();
  const patch: ApplicationPatch = {
    sizeMm: o.sizeMm,
    corpus: o.corpus,
    door: o.door,
    sections: o.sections,
    doors: o.doors,
    product: o.product,
    paramsJson: o.paramsJson,
    templateVersion: o.templateVersion,
    engineVersion: o.engineVersion,
    quantity: o.quantity,
    price: o.price,
    priceList: o.priceList,
    edited: `${tashkentTimestamp(now)} · ${user.name} · asl holatga qaytarildi`,
    manager: user.name,
  };
  const at = await deps.store.updateApplication(row, patch);
  return json(200, { order: rowOf(user, deps.linkSecret)({ ...row, ...patch, ref: at }) });
}

/**
 * ADR-026 update: the order PDF the workshop would get if the application went to production now
 * (the office checks it before the hand-off); ADR-031: an operator any application too.
 */
async function orderPdfResponse(
  id: string,
  which: 'order' | 'assembly',
  deps: OrdersDeps,
  origin: string,
): Promise<Response> {
  const row = id ? await deps.store.findById(id) : null;
  if (!row) return json(404, { error: { code: 'not_found' } });
  // ADR-051: the drawing's QR code; the address the office itself uses when none is set
  const link = deps.linkSecret
    ? modelUrl(row.id, deps.linkSecret, deps.siteOrigin ?? origin)
    : undefined;
  let pdf: Uint8Array | null = null;
  try {
    pdf =
      which === 'order'
        ? await (deps.orderPdf ?? defaultOrderPdf)(row, link)
        : await (deps.assemblyPdf ?? defaultAssemblyPdf)(row);
  } catch (e) {
    deps.log?.(`${which}_pdf_failed`, { id: row.id, message: (e as Error).message });
  }
  if (!pdf) return json(422, { error: { code: 'pdf_failed' } });
  return new Response(pdf as BodyInit, {
    status: 200,
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `inline; filename="Dafna-${row.id}${which === 'assembly' ? '-chizma' : ''}.pdf"`,
      'cache-control': 'no-store',
    },
  });
}
