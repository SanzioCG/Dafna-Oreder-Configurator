import {
  MAX_TELEGRAM_ATTEMPTS,
  RowGoneError,
  type ApplicationPatch,
  type LeadRecord,
  type LeadStore,
  type Notifier,
  type NotifyOptions,
  type OrderPart,
  type RowRef,
  type StoredLead,
  type TelegramState,
  type WorkshopSender,
} from './types';

const copy = (r: StoredLead | undefined) => (r ? { ...r } : null);

/** In-memory LeadStore: tests and local development (no Google account needed). */
export class MemoryLeadStore implements LeadStore {
  readonly rows: StoredLead[] = [];
  failAppend = false;

  async findByKey(key: string) {
    return copy(this.rows.find((r) => r.idempotencyKey === key));
  }
  async findById(id: string) {
    return copy(this.rows.find((r) => r.id === id));
  }
  async findByRef(ref: number) {
    return copy(this.rows.find((r) => r.ref === ref));
  }
  /** like the sheet: the row where it was last seen, or wherever it is now */
  private locate({ ref, id }: RowRef) {
    const row =
      this.rows.find((r) => r.ref === ref && r.id === id) ?? this.rows.find((r) => r.id === id);
    if (!row) throw new RowGoneError(id);
    return row;
  }
  async append(lead: LeadRecord) {
    if (this.failAppend) throw new Error('memory store: append failed');
    const row = { ...lead, ref: this.rows.length + 2 };
    this.rows.push(row);
    // a copy, as the sheet gives: later moves of the row do not show in it
    return { ...row };
  }
  async settleRepeat(row: StoredLead) {
    const first = this.rows.find((r) => r.idempotencyKey === row.idempotencyKey);
    if (!first || first.ref >= row.ref) return null;
    this.remove(row.ref);
    return first;
  }
  async updateTelegram(at: RowRef, state: TelegramState, attempts: number) {
    const row = this.locate(at);
    row.telegram = state;
    row.telegramAttempts = attempts;
  }
  async listForRetry() {
    return this.rows.filter(
      (r) => r.telegram === 'failed' && r.telegramAttempts < MAX_TELEGRAM_ATTEMPTS,
    );
  }
  async listAll() {
    return [...this.rows];
  }
  async updateByManager(
    at: RowRef,
    patch: { status?: string; managerNote?: string; assignee?: string; manager: string },
  ) {
    const row = this.locate(at);
    if (patch.status !== undefined) row.status = patch.status;
    if (patch.managerNote !== undefined) row.managerNote = patch.managerNote;
    if (patch.assignee !== undefined) row.assignee = patch.assignee;
    row.manager = patch.manager;
    return row.ref;
  }
  async updateApplication(at: RowRef, patch: ApplicationPatch) {
    const row = this.locate(at);
    Object.assign(row, patch);
    return row.ref;
  }
  /** ADR-037: like the sheet: the row goes, the rows below move up one */
  async deleteRow(at: RowRef) {
    this.remove(this.locate(at).ref);
  }
  private remove(ref: number) {
    const i = this.rows.findIndex((r) => r.ref === ref);
    if (i < 0) return;
    this.rows.splice(i, 1);
    for (const r of this.rows) if (r.ref > ref) r.ref -= 1;
  }
}

/** Notifier fake: records deliveries; `failing` makes every call throw. */
export class FakeNotifier implements Notifier, WorkshopSender {
  readonly sent: { lead: LeadRecord; png?: Uint8Array; unsaved?: boolean }[] = [];
  /** founder 2026-12-03: what was given to the workshop, and by whom */
  readonly workshop: { lead: LeadRecord; by: string }[] = [];
  failing = false;
  calls = 0;

  async notify(lead: LeadRecord, png?: Uint8Array, options: NotifyOptions = {}) {
    this.calls += 1;
    if (this.failing) throw new Error('fake notifier: failure');
    this.sent.push({ lead, png, ...(options.unsaved ? { unsaved: true } : {}) });
  }

  /** ADR-063: one delivery; its products are recorded one by one */
  async notifyOrder(order: OrderPart[], options: NotifyOptions = {}) {
    this.calls += 1;
    if (this.failing) throw new Error('fake notifier: failure');
    for (const { lead, render } of order)
      this.sent.push({ lead, png: render, ...(options.unsaved ? { unsaved: true } : {}) });
  }

  async sendToWorkshop(lead: LeadRecord, by: string) {
    this.calls += 1;
    if (this.failing) throw new Error('fake notifier: failure');
    this.workshop.push({ lead, by });
  }
}
