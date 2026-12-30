import { createSign } from 'node:crypto';
import {
  CELL_LIMIT,
  COLUMNS,
  HEADERS,
  LAST_COLUMN,
  STATUS_COLUMN_INDEX,
  TELEGRAM_COLUMN_INDEX,
  columnLetter,
  leadToRow,
  rowToLead,
} from './columns';
import { parseTashkentTimestamp } from './ids';
import {
  FORMAT_METADATA_KEY,
  PROTECTION_DESCRIPTION,
  SHEET_FORMAT_VERSION,
  dataCellRequests,
  formatRequests,
} from './sheetFormat';
import {
  LEAD_STATUSES,
  MAX_TELEGRAM_ATTEMPTS,
  RowGoneError,
  type ApplicationPatch,
  type LeadRecord,
  type LeadStore,
  type RowRef,
  type StoredLead,
  type TelegramState,
} from './types';
import { within } from './within';

export const SHEET_TITLE = 'Arizalar';

interface SheetMeta {
  properties: { sheetId: number; title: string; gridProperties?: { columnCount?: number } };
  developerMetadata?: { metadataId: number; metadataKey: string; metadataValue: string }[];
  bandedRanges?: { bandedRangeId: number }[];
  protectedRanges?: { protectedRangeId: number; description?: string }[];
  conditionalFormats?: unknown[];
}
const SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const API = 'https://sheets.googleapis.com/v4/spreadsheets';
/** a notification still "pending" after this long is treated as stuck and retried */
export const STUCK_PENDING_MS = 2 * 60 * 1000;

export interface ServiceAccount {
  client_email: string;
  private_key: string;
}

/** Parses GOOGLE_SERVICE_ACCOUNT_JSON (the downloaded key file, as one JSON string). */
export function parseServiceAccount(raw: string | undefined): ServiceAccount | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<ServiceAccount>;
    if (typeof v.client_email !== 'string' || typeof v.private_key !== 'string') return null;
    return { client_email: v.client_email, private_key: v.private_key.replace(/\\n/g, '\n') };
  } catch {
    return null;
  }
}

const b64url = (s: string | Buffer) =>
  Buffer.from(s).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

/** Signed JWT for the OAuth 2.0 service-account flow (RS256), no SDK needed. */
export function serviceAccountJwt(sa: ServiceAccount, nowSec: number): string {
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: SCOPE,
      aud: TOKEN_URL,
      iat: nowSec,
      exp: nowSec + 3600,
    }),
  );
  const signer = createSign('RSA-SHA256');
  signer.update(`${header}.${claims}`);
  return `${header}.${claims}.${b64url(signer.sign(sa.private_key))}`;
}

export interface SheetsConfig {
  sheetId: string;
  account: ServiceAccount;
  fetch?: typeof fetch;
  now?: () => Date;
}

/** Google Sheets implementation of LeadStore (REST API v4, one tab "Arizalar"). */
export class GoogleSheetsStore implements LeadStore {
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => Date;
  private token: { value: string; exp: number } | null = null;
  private schemaChecked = false;
  /** the numeric id of the tab "Arizalar" (deleting a row needs it), known after ensureSchema */
  private tabId: number | undefined;

  constructor(private readonly config: SheetsConfig) {
    this.fetchImpl = config.fetch ?? fetch;
    this.now = config.now ?? (() => new Date());
  }

  private async accessToken(): Promise<string> {
    const nowSec = Math.floor(this.now().getTime() / 1000);
    if (this.token && this.token.exp - 60 > nowSec) return this.token.value;
    const res = await this.fetchImpl(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: serviceAccountJwt(this.config.account, nowSec),
      }),
      signal: AbortSignal.timeout(8000),
    });
    const data = (await res.json().catch(() => null)) as {
      access_token?: string;
      expires_in?: number;
    } | null;
    if (!res.ok || !data?.access_token) throw new Error(`google auth failed: ${res.status}`);
    this.token = { value: data.access_token, exp: nowSec + (data.expires_in ?? 3600) };
    return data.access_token;
  }

  private async api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
    const res = await this.fetchImpl(`${API}/${this.config.sheetId}${path}`, {
      method: init.method ?? 'GET',
      headers: {
        authorization: `Bearer ${await this.accessToken()}`,
        'content-type': 'application/json',
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok)
      throw new Error(`sheets ${init.method ?? 'GET'} ${path.split('?')[0]}: ${res.status}`);
    return (await res.json()) as T;
  }

  private range(a1: string) {
    return encodeURIComponent(`${SHEET_TITLE}!${a1}`);
  }

  /**
   * Tab + header before ANY read or write (once per instance): reading a range of a tab that
   * does not exist yet is a 400, so the very first lookup on a fresh spreadsheet must create it.
   */
  private async ready(): Promise<void> {
    if (this.schemaChecked) return;
    await this.ensureSchema();
    this.schemaChecked = true;
  }

  /** All data rows (row 2…) with their sheet row numbers. */
  private async rows(): Promise<StoredLead[]> {
    await this.ready();
    const data = await this.api<{ values?: unknown[][] }>(
      `/values/${this.range(`A2:${LAST_COLUMN}`)}`,
    );
    return (data.values ?? []).map((row, i) => ({ ...rowToLead(row), ref: i + 2 }));
  }

  /** ADR-029: one column's data cells (row 2…), instead of the whole tab */
  private async column(key: keyof LeadRecord): Promise<string[]> {
    await this.ready();
    const col = columnLetter(COLUMNS.findIndex((c) => c.key === key));
    const data = await this.api<{ values?: unknown[][] }>(
      `/values/${this.range(`${col}2:${col}`)}`,
    );
    return (data.values ?? []).map((row) => String(row[0] ?? ''));
  }

  /** ADR-029: one data row by its sheet row number (null for the header or an empty row) */
  async findByRef(ref: number): Promise<StoredLead | null> {
    if (!Number.isInteger(ref) || ref < 2) return null;
    await this.ready();
    const data = await this.api<{ values?: unknown[][] }>(
      `/values/${this.range(`A${ref}:${LAST_COLUMN}${ref}`)}`,
    );
    const row = data.values?.[0];
    return row && row.length > 0 ? { ...rowToLead(row), ref } : null;
  }

  /**
   * ADR-029: a lead by one column's value: that column, then that one row (two small reads; the
   * tab grows with every application). Should the row have changed in between (someone sorted
   * the sheet by hand), the whole tab is read as before.
   */
  private async findBy(key: 'id' | 'idempotencyKey', value: string): Promise<StoredLead | null> {
    if (!value) return null;
    const i = (await this.column(key)).indexOf(value);
    if (i < 0) return null;
    const row = await this.findByRef(i + 2);
    if (row?.[key] === value) return row;
    return (await this.rows()).find((r) => r[key] === value) ?? null;
  }

  async findByKey(key: string): Promise<StoredLead | null> {
    return this.findBy('idempotencyKey', key);
  }

  async findById(id: string): Promise<StoredLead | null> {
    return this.findBy('id', id);
  }

  /**
   * ADR-061: where the application is now. A row number read a few seconds ago may belong to
   * another application by now (the admin deleted a row above), so every write looks first.
   */
  private async locate({ ref, id }: RowRef): Promise<number> {
    const ids = await this.column('id');
    if (id && ids[ref - 2] === id) return ref;
    const i = id ? ids.indexOf(id) : -1;
    if (i < 0) throw new RowGoneError(id);
    return i + 2;
  }

  /** ADR-061: see LeadStore. Only the exact row just appended is ever removed, never a guess. */
  async settleRepeat(row: StoredLead): Promise<StoredLead | null> {
    const key = row.idempotencyKey;
    const keys = await this.column('idempotencyKey');
    const first = keys.indexOf(key) + 2;
    // one row (perhaps moved up meanwhile) or the first of several: this one stays
    if (keys.filter((k) => k === key).length < 2 || first >= row.ref) return null;
    const stays = await this.findByRef(first);
    if (stays?.idempotencyKey !== key) return null;
    if (keys[row.ref - 2] === key) await this.removeRow(row.ref);
    return stays;
  }

  async append(lead: LeadRecord): Promise<StoredLead> {
    await this.ready();
    const res = await this.api<{ updates?: { updatedRange?: string } }>(
      `/values/${this.range(`A:${LAST_COLUMN}`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
      { method: 'POST', body: { values: [leadToRow(lead)] } },
    );
    const m = /![A-Z]+(\d+)/.exec(res.updates?.updatedRange ?? '');
    if (!m) throw new Error('sheets append: no row reference');
    const ref = Number(m[1]);
    // the first application under the header takes over its white letters; later rows take this one's
    // look. The row is stored: a failure here must never fail the application
    if (ref === 2 && this.tabId !== undefined)
      await within(
        this.api(':batchUpdate', {
          method: 'POST',
          body: { requests: dataCellRequests(this.tabId, ref) },
        }),
        1500,
        'row format',
      ).catch((e: Error) =>
        console.error(JSON.stringify({ event: 'row_format_failed', message: e.message })),
      );
    return { ...lead, ref };
  }

  async updateTelegram(row: RowRef, state: TelegramState, attempts: number): Promise<void> {
    const ref = await this.locate(row);
    const status = columnLetter(TELEGRAM_COLUMN_INDEX);
    const attemptsCol = columnLetter(COLUMNS.findIndex((c) => c.key === 'telegramAttempts'));
    await this.api(`/values:batchUpdate`, {
      method: 'POST',
      body: {
        valueInputOption: 'RAW',
        data: [
          { range: `${SHEET_TITLE}!${status}${ref}`, values: [[state]] },
          { range: `${SHEET_TITLE}!${attemptsCol}${ref}`, values: [[attempts]] },
        ],
      },
    });
  }

  /** D-47: every application, for the manager page */
  async listAll(): Promise<StoredLead[]> {
    return this.rows();
  }

  /** D-47: the manager page writes the status / note and who changed them */
  async updateByManager(
    row: RowRef,
    patch: { status?: string; managerNote?: string; assignee?: string; manager: string },
  ): Promise<number> {
    const ref = await this.locate(row);
    const at = (key: keyof LeadRecord) =>
      `${SHEET_TITLE}!${columnLetter(COLUMNS.findIndex((c) => c.key === key))}${ref}`;
    const data = [{ range: at('manager'), values: [[patch.manager]] }];
    if (patch.status !== undefined) data.push({ range: at('status'), values: [[patch.status]] });
    if (patch.managerNote !== undefined)
      data.push({ range: at('managerNote'), values: [[patch.managerNote]] });
    if (patch.assignee !== undefined)
      data.push({ range: at('assignee'), values: [[patch.assignee]] });
    await this.api(`/values:batchUpdate`, {
      method: 'POST',
      body: { valueInputOption: 'RAW', data },
    });
    return ref;
  }

  /** ADR-026 update: the product's columns after the office changed it on the phone */
  async updateApplication(row: RowRef, patch: ApplicationPatch): Promise<number> {
    const ref = await this.locate(row);
    const data = (Object.keys(patch) as (keyof ApplicationPatch)[]).map((key) => {
      const v = patch[key];
      const cell = typeof v === 'number' ? v : String(v ?? '');
      if (typeof cell === 'string' && cell.length > CELL_LIMIT)
        throw new Error(`cell too long: ${key}`);
      return {
        range: `${SHEET_TITLE}!${columnLetter(COLUMNS.findIndex((c) => c.key === key))}${ref}`,
        values: [[cell]],
      };
    });
    await this.api(`/values:batchUpdate`, {
      method: 'POST',
      body: { valueInputOption: 'RAW', data },
    });
    return ref;
  }

  /**
   * ADR-037: the admin deletes an application: its whole row goes (the rows below move up one).
   * Google Sheets' version history still holds it.
   */
  async deleteRow(row: RowRef): Promise<void> {
    await this.removeRow(await this.locate(row));
  }

  private async removeRow(ref: number): Promise<void> {
    if (!Number.isInteger(ref) || ref < 2) throw new Error('sheets delete: bad row');
    await this.ready();
    if (this.tabId === undefined) throw new Error('sheets: tab not available');
    await this.api(':batchUpdate', {
      method: 'POST',
      body: {
        requests: [
          {
            deleteDimension: {
              range: { sheetId: this.tabId, dimension: 'ROWS', startIndex: ref - 1, endIndex: ref },
            },
          },
        ],
      },
    });
  }

  async listForRetry(): Promise<StoredLead[]> {
    const now = this.now().getTime();
    return (await this.rows()).filter((r) => {
      if (!r.id || r.telegramAttempts >= MAX_TELEGRAM_ATTEMPTS) return false;
      if (r.telegram === 'failed') return true;
      if (r.telegram !== 'pending') return false;
      const created = parseTashkentTimestamp(r.createdAt).getTime();
      return Number.isFinite(created) && now - created > STUCK_PENDING_MS;
    });
  }

  /**
   * Idempotent sheet setup: tab "Arizalar", header row, "Holat" dropdown with the five lead
   * statuses, and the look of sheetFormat.ts (applied again whenever its version changes). Run by the setup script and before the first
   * append of every server instance (cheap when the header is already right).
   */
  async ensureSchema(options: { strict?: boolean } = {}): Promise<{
    created: boolean;
    headerWritten: boolean;
    formatted: boolean;
  }> {
    const meta = await this.api<{ sheets?: SheetMeta[] }>(
      '?fields=sheets(properties(sheetId,title,gridProperties(columnCount)),developerMetadata(metadataId,metadataKey,metadataValue),bandedRanges(bandedRangeId),protectedRanges(protectedRangeId,description),conditionalFormats(ranges))',
    );
    const own = meta.sheets?.find((s) => s.properties.title === SHEET_TITLE);
    let tab = own?.properties.sheetId;
    let columnCount = own?.properties.gridProperties?.columnCount;
    let created = false;
    if (tab === undefined) {
      const res = await this.api<{
        replies: { addSheet: { properties: SheetMeta['properties'] } }[];
      }>(':batchUpdate', {
        method: 'POST',
        body: { requests: [{ addSheet: { properties: { title: SHEET_TITLE } } }] },
      });
      tab = res.replies[0]?.addSheet.properties.sheetId;
      columnCount = res.replies[0]?.addSheet.properties.gridProperties?.columnCount ?? 26;
      created = true;
    }
    if (tab === undefined) throw new Error('sheets: tab not available');
    this.tabId = tab;
    // D-47: a new tab has 26 columns (A..Z); the 27th ("Menejer", AA) needs the grid widened first,
    // or every range up to AA is "exceeds grid limits"
    if (columnCount !== undefined && columnCount < COLUMNS.length) {
      await this.api(':batchUpdate', {
        method: 'POST',
        body: {
          requests: [
            {
              appendDimension: {
                sheetId: tab,
                dimension: 'COLUMNS',
                length: COLUMNS.length - columnCount,
              },
            },
          ],
        },
      });
    }
    const head = await this.api<{ values?: unknown[][] }>(
      `/values/${this.range(`A1:${LAST_COLUMN}1`)}`,
    );
    const current = (head.values?.[0] ?? []).map(String);
    const headerOk = !created && HEADERS.every((h, i) => current[i] === h);
    const formats = own?.developerMetadata?.filter((m) => m.metadataKey === FORMAT_METADATA_KEY);
    const formatOk = formats?.some((m) => m.metadataValue === SHEET_FORMAT_VERSION) ?? false;
    if (headerOk && formatOk) return { created, headerWritten: false, formatted: false };

    if (!headerOk) {
      await this.api(`/values/${this.range(`A1:${LAST_COLUMN}1`)}?valueInputOption=RAW`, {
        method: 'PUT',
        body: { values: [HEADERS] },
      });
    }
    await this.api(':batchUpdate', {
      method: 'POST',
      body: {
        requests: [
          {
            setDataValidation: {
              range: {
                sheetId: tab,
                startRowIndex: 1,
                startColumnIndex: STATUS_COLUMN_INDEX,
                endColumnIndex: STATUS_COLUMN_INDEX + 1,
              },
              rule: {
                condition: {
                  type: 'ONE_OF_LIST',
                  values: LEAD_STATUSES.map((v) => ({ userEnteredValue: v })),
                },
                strict: true,
                showCustomUi: true,
              },
            },
          },
        ],
      },
    });
    // D-11b: the look (header, widths, colours, filter, edit warnings) in its own batch: a
    // formatting error must never stop applications being saved (the setup script is strict)
    try {
      await this.api(':batchUpdate', {
        method: 'POST',
        body: {
          requests: formatRequests(tab, {
            bandedRangeIds: (own?.bandedRanges ?? []).map((b) => b.bandedRangeId),
            protectedRangeIds: (own?.protectedRanges ?? [])
              .filter((p) => p.description === PROTECTION_DESCRIPTION)
              .map((p) => p.protectedRangeId),
            conditionalFormatCount: own?.conditionalFormats?.length ?? 0,
            metadataIds: (formats ?? []).map((m) => m.metadataId),
          }),
        },
      });
    } catch (e) {
      if (options.strict) throw e;
      return { created, headerWritten: !headerOk, formatted: false };
    }
    return { created, headerWritten: !headerOk, formatted: true };
  }
}
