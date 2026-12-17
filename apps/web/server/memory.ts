import {
  MAX_TELEGRAM_ATTEMPTS,
  type ApplicationPatch,
  type LeadRecord,
  type LeadStore,
  type Notifier,
  type StoredLead,
  type TelegramState,
  type WorkshopSender,
} from './types';

/** In-memory LeadStore: tests and local development (no Google account needed). */
export class MemoryLeadStore implements LeadStore {
  readonly rows: StoredLead[] = [];
  failAppend = false;

  async findByKey(key: string) {
    return this.rows.find((r) => r.idempotencyKey === key) ?? null;
  }
  async findById(id: string) {
    return this.rows.find((r) => r.id === id) ?? null;
  }
  async findByRef(ref: number) {
    return this.rows.find((r) => r.ref === ref) ?? null;
  }
  async hasId(id: string) {
    return this.rows.some((r) => r.id === id);
  }
  async append(lead: LeadRecord) {
    if (this.failAppend) throw new Error('memory store: append failed');
    const row = { ...lead, ref: this.rows.length + 2 };
    this.rows.push(row);
    return row;
  }
  async updateTelegram(ref: number, state: TelegramState, attempts: number) {
    const row = this.rows.find((r) => r.ref === ref);
    if (row) {
      row.telegram = state;
      row.telegramAttempts = attempts;
    }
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
    ref: number,
    patch: { status?: string; managerNote?: string; assignee?: string; manager: string },
  ) {
    const row = this.rows.find((r) => r.ref === ref);
    if (!row) return;
    if (patch.status !== undefined) row.status = patch.status;
    if (patch.managerNote !== undefined) row.managerNote = patch.managerNote;
    if (patch.assignee !== undefined) row.assignee = patch.assignee;
    row.manager = patch.manager;
  }
  async updateApplication(ref: number, patch: ApplicationPatch) {
    const row = this.rows.find((r) => r.ref === ref);
    if (row) Object.assign(row, patch);
  }
  /** ADR-037: like the sheet: the row goes, the rows below move up one */
  async deleteRow(ref: number) {
    const i = this.rows.findIndex((r) => r.ref === ref);
    if (i < 0) return;
    this.rows.splice(i, 1);
    for (const r of this.rows) if (r.ref > ref) r.ref -= 1;
  }
}

/** Notifier fake: records deliveries; `failing` makes every call throw. */
export class FakeNotifier implements Notifier, WorkshopSender {
  readonly sent: { lead: LeadRecord; png?: Uint8Array }[] = [];
  /** founder 2026-12-03: what was given to the workshop, and by whom */
  readonly workshop: { lead: LeadRecord; by: string }[] = [];
  failing = false;
  calls = 0;

  async notify(lead: LeadRecord, png?: Uint8Array) {
    this.calls += 1;
    if (this.failing) throw new Error('fake notifier: failure');
    this.sent.push({ lead, png });
  }

  async sendToWorkshop(lead: LeadRecord, by: string) {
    this.calls += 1;
    if (this.failing) throw new Error('fake notifier: failure');
    this.workshop.push({ lead, by });
  }
}
