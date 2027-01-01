/**
 * Submission pipeline contracts (D-5, ADR-011). Storage and notification sit behind these two
 * interfaces so Google Sheets / Telegram can later be replaced by a CRM or a server hosted in
 * Uzbekistan (data-localization review pending) without touching the submit logic.
 */

/** Lead lifecycle; the sales manager changes it by hand in the sheet ("Holat" dropdown). */
export const LEAD_STATUSES = [
  'Yangi',
  "Qo'ng'iroq qilindi",
  'Tasdiqlandi',
  'Ishlab chiqarishga berildi',
  'Bekor qilindi',
] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

/** Delivery state of the Telegram notification ("Telegram holati" column). */
export type TelegramState = 'pending' | 'sent' | 'failed';

/** Cron retries a failed notification until this many attempts (including the first one). */
export const MAX_TELEGRAM_ATTEMPTS = 5;

/** One application (lead) = one sheet row. */
export interface LeadRecord {
  id: string;
  /** "2026-11-05 14:03:12" in Asia/Tashkent */
  createdAt: string;
  status: string;
  firstName: string;
  lastName: string;
  /** +998XXXXXXXXX */
  phone: string;
  /** "1360 × 1900 × 600" */
  sizeMm: string;
  corpus: string;
  door: string;
  sections: string;
  doors: string;
  kiosk: string;
  lang: string;
  telegram: TelegramState;
  managerNote: string;
  /** compact engine params JSON — with templateVersion it regenerates the full order draft */
  paramsJson: string;
  schemaVersion: string;
  templateVersion: string;
  engineVersion: string;
  idempotencyKey: string;
  telegramAttempts: number;
  /** D-8: product name for the manager ("Shkaf", "Ofis tumbasi", "Stol"); '' = Shkaf (pre-D-8) */
  product: string;
  /** D-8: templateId ('wardrobe' | 'pedestal' | 'desk'); with templateVersion it regenerates */
  templateId: string;
  /** D-25: the customer's order (the first product's ID); '' = a single-product application */
  orderId: string;
  /** D-25: "2/3" = second of three products in the order; '' = single */
  orderItem: string;
  /** D-25: how many of this product (1 when absent) */
  quantity: number;
  /** D-47: the staff member who last changed the status / note on the manager page */
  manager: string;
  /** D-54: the login of the operator (or manager) the application is given to; '' = nobody */
  assignee: string;
  /**
   * founder 2026-12-03: the price the customer saw when sending, in so'm, for this product's
   * pieces together (one piece = price / quantity), computed on the server like /api/quote of
   * the whole order; null = unknown (applications before that day, or the price list could not
   * be read)
   */
  price: number | null;
  /** the price list it was computed with ("live-2026-12-01 14:03"; "demo-…" = test prices) */
  priceList: string;
  /**
   * ADR-026 update: the last change the office made to the product on the manager page, agreed
   * with the customer on the phone ("2026-12-04 10:12:00 · Dilnoza"); '' = as the customer sent it
   */
  edited: string;
  /**
   * ADR-026 update: the application as the customer sent it, kept on the first change (JSON of
   * OriginalApplication; hidden in the sheet); '' = never changed
   */
  original: string;
  /**
   * ADR-050: what the customer asked for besides the order, in the office's words
   * (requestText: what, the step they stopped on, what is not chosen yet); '' = an ordinary application
   */
  request: string;
  /**
   * ADR-058: the finished goods ordered with the furniture, one per line (src/lead/goods.ts), on the
   * order's first application; `price` does not hold them. '' = none
   */
  goods: string;
}

/** ADR-026 update: what the customer sent, kept when the office first changes the product */
export interface OriginalApplication {
  paramsJson: string;
  templateVersion: string;
  engineVersion: string;
  quantity: number;
  sizeMm: string;
  corpus: string;
  door: string;
  sections: string;
  doors: string;
  product: string;
  price: number | null;
  priceList: string;
}

/** ADR-026 update: the columns the office's change of the product rewrites */
export type ApplicationPatch = Pick<
  LeadRecord,
  | 'sizeMm'
  | 'corpus'
  | 'door'
  | 'sections'
  | 'doors'
  | 'product'
  | 'paramsJson'
  | 'templateVersion'
  | 'engineVersion'
  | 'quantity'
  | 'price'
  | 'priceList'
  | 'edited'
  | 'manager'
> &
  Partial<Pick<LeadRecord, 'original'>>;

/** the status that hands an application to the workshop (its files go to the workshop chat) */
export const PRODUCTION_STATUS: LeadStatus = 'Ishlab chiqarishga berildi';

/** a cancelled application: ADR-026 update, its product is no longer changed or put back */
export const CANCELLED_STATUS: LeadStatus = 'Bekor qilindi';

/** founder 2026-12-03: a price computed with the demo list ("sinov narxi") */
export const isDemoPriceList = (priceList: string) => priceList.startsWith('demo');

export interface StoredLead extends LeadRecord {
  /** store-specific row reference (sheet row number) */
  ref: number;
}

/**
 * ADR-061: an application's row for a write. `ref` is only where it was last seen: a row deleted
 * above moves it, so the store finds the row by `id` right before it writes.
 */
export type RowRef = Pick<StoredLead, 'ref' | 'id'>;

/** ADR-061: the application is not in the store any more; nothing was written */
export class RowGoneError extends Error {
  constructor(id: string) {
    super(`application ${id}: its row is gone`);
    this.name = 'RowGoneError';
  }
}

export interface LeadStore {
  findByKey(idempotencyKey: string): Promise<StoredLead | null>;
  /** D-12: the assembly-instructions link looks the application up by its ID */
  findById(id: string): Promise<StoredLead | null>;
  /** ADR-029: one row by its sheet row number (the manager page's changes) */
  findByRef(ref: number): Promise<StoredLead | null>;
  append(lead: LeadRecord): Promise<StoredLead>;
  /**
   * ADR-061: the same request arrived twice at once and both were appended: the first row stays, this
   * one goes. Returns the row that stays, null when this one is the first (or the only one).
   */
  settleRepeat(row: StoredLead): Promise<StoredLead | null>;
  updateTelegram(row: RowRef, state: TelegramState, attempts: number): Promise<void>;
  /** leads whose notification failed (or got stuck pending) and still have attempts left */
  listForRetry(): Promise<StoredLead[]>;
  /** D-47: every application (the manager page's "Buyurtmalar") */
  listAll(): Promise<StoredLead[]>;
  /**
   * D-47: the manager's status / note on a row, and who made the change (D-54: the assignee);
   * returns the row's number now
   */
  updateByManager(
    row: RowRef,
    patch: { status?: string; managerNote?: string; assignee?: string; manager: string },
  ): Promise<number>;
  /** ADR-026 update: the office changed the product (size, decor, count) agreed on the phone */
  updateApplication(row: RowRef, patch: ApplicationPatch): Promise<number>;
  /** ADR-037: the admin deletes an application (test orders): the row goes, the ones below move up */
  deleteRow(row: RowRef): Promise<void>;
}

export interface NotifyOptions {
  /** ADR-061: the sheet did not take the application, so this message is its only copy */
  unsaved?: boolean;
}

export interface Notifier {
  /** resolves when delivered; throws on any failure */
  notify(lead: LeadRecord, renderPng?: Uint8Array, options?: NotifyOptions): Promise<void>;
  /** ADR-063: the products of one order in one message; the same rule */
  notifyOrder(order: OrderPart[], options?: NotifyOptions): Promise<void>;
}

/** ADR-063: a product of an order and its picture (PNG or JPEG) */
export interface OrderPart {
  lead: LeadRecord;
  render?: Uint8Array;
}

/**
 * founder 2026-12-03: the workshop gets an application's files (order PDF, GibLab) only when the
 * office gives it to production, never with the new application (it may still change or be
 * cancelled on the phone).
 */
export interface WorkshopSender {
  /** resolves when everything is delivered; throws on any failure (the status then stays) */
  sendToWorkshop(lead: LeadRecord, by: string): Promise<void>;
}
