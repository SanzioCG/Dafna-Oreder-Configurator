import { serviceAccountJwt, SHEET_TITLE, type ServiceAccount } from './sheets';
import { PRICE_TAB } from './priceSheet';
import { STATS_TAB } from './stats';

/**
 * ADR-062: every night each tab of the working spreadsheet is copied into a second one, as
 * "Arizalar 2026-12-31". Only the newest KEEP_DAYS stay. The visit statistics are left out: they
 * are large and nothing depends on them. The working spreadsheet is only read. The cells are copied,
 * not the tab itself: Google refused its own "copy to" on the second night (400, ADR-062 update).
 */
export const KEEP_DAYS = 14;
const ROWS_AT_ONCE = 200;
/** the end of a tab's name while it is being written */
const DRAFT = ' (yozilmoqda)';
const DATED = / (\d{4}-\d{2}-\d{2})$/;
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const API = 'https://sheets.googleapis.com/v4/spreadsheets';

export interface BackupConfig {
  /** GOOGLE_SHEET_ID */
  from: string;
  /** BACKUP_SHEET_ID: another spreadsheet, shared with the service account as an editor */
  to: string;
  account: ServiceAccount;
  fetch?: typeof fetch;
  now?: () => Date;
}

interface Tab {
  sheetId: number;
  title: string;
}

export interface BackupReport {
  day: string;
  /** tab -> its filled rows in the copy */
  copied: Record<string, number>;
  removed: number;
}

export class SheetBackup {
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => Date;
  private token: Promise<string> | null = null;

  constructor(private readonly config: BackupConfig) {
    if (config.from === config.to) throw new Error('backup: the copy would go into the original');
    this.fetchImpl = config.fetch ?? fetch;
    this.now = config.now ?? (() => new Date());
  }

  private async signIn(): Promise<string> {
    const res = await this.fetchImpl(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: serviceAccountJwt(this.config.account, Math.floor(this.now().getTime() / 1000)),
      }),
      signal: AbortSignal.timeout(8000),
    });
    const data = (await res.json().catch(() => null)) as { access_token?: string } | null;
    if (!res.ok || !data?.access_token) throw new Error(`google auth failed: ${res.status}`);
    return data.access_token;
  }

  private async api<T>(path: string, body?: unknown, method = 'POST'): Promise<T> {
    const token = await (this.token ??= this.signIn());
    const res = await this.fetchImpl(`${API}/${path}`, {
      method: body === undefined ? 'GET' : method,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) {
      // Google's own reason; not for a write of cells, where it may repeat what is in them
      const data = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
      const reason = method === 'PUT' ? '' : ` ${(data?.error?.message ?? '').slice(0, 200)}`;
      // the path without the spreadsheet's id
      const what = path.split('?')[0]!.replace(/^[^/:]+/, '');
      throw new Error(`backup ${what}: ${res.status}${reason}`.trimEnd());
    }
    return (await res.json()) as T;
  }

  private async tabs(spreadsheet: string): Promise<Tab[]> {
    const meta = await this.api<{ sheets?: { properties: Tab }[] }>(
      `${spreadsheet}?fields=sheets(properties(sheetId,title))`,
    );
    return (meta.sheets ?? []).map((s) => s.properties);
  }

  /** what is in the cells: text and numbers as they are, a formula as its result */
  private async values(spreadsheet: string, title: string): Promise<unknown[][]> {
    const range = encodeURIComponent(`'${title}'`);
    const data = await this.api<{ values?: unknown[][] }>(
      `${spreadsheet}/values/${range}?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING`,
    );
    return data.values ?? [];
  }

  /**
   * A new tab with these cells. It gets its name only after it was read back and is the same: a copy
   * that was never opened is no backup, and a half-written one must not pass for the day's.
   */
  private async write(title: string, rows: unknown[][]): Promise<void> {
    const { to } = this.config;
    const draft = title + DRAFT;
    const made = await this.api<{ replies: { addSheet: { properties: Tab } }[] }>(
      `${to}:batchUpdate`,
      {
        requests: [
          {
            addSheet: {
              properties: {
                title: draft,
                gridProperties: {
                  rowCount: Math.max(1, rows.length),
                  columnCount: Math.max(1, ...rows.map((r) => r.length)),
                },
              },
            },
          },
        ],
      },
    );
    for (let i = 0; i < rows.length; i += ROWS_AT_ONCE) {
      const range = encodeURIComponent(`'${draft}'!A${i + 1}`);
      await this.api(
        `${to}/values/${range}?valueInputOption=RAW`,
        { values: rows.slice(i, i + ROWS_AT_ONCE) },
        'PUT',
      );
    }
    const copy = await this.values(to, draft);
    const wrong = rows.findIndex((r, i) => JSON.stringify(r) !== JSON.stringify(copy[i]));
    if (wrong >= 0 || copy.length !== rows.length)
      throw new Error(`backup: ${title} differs (${copy.length} of ${rows.length} rows)`);
    const { sheetId } = made.replies[0]!.addSheet.properties;
    await this.api(`${to}:batchUpdate`, {
      requests: [{ updateSheetProperties: { properties: { sheetId, title }, fields: 'title' } }],
    });
  }

  private async remove(tabs: Tab[]): Promise<void> {
    if (tabs.length > 0)
      await this.api(`${this.config.to}:batchUpdate`, {
        requests: tabs.map((t) => ({ deleteSheet: { sheetId: t.sheetId } })),
      });
  }

  async run(): Promise<BackupReport> {
    const { from, to } = this.config;
    // Asia/Tashkent (UTC+5)
    const day = new Date(this.now().getTime() + 5 * 3_600_000).toISOString().slice(0, 10);
    const source = (await this.tabs(from)).filter((t) => t.title !== STATS_TAB);
    // an emptied or wrong spreadsheet must never push the good copies out
    for (const title of [SHEET_TITLE, PRICE_TAB])
      if (!source.some((t) => t.title === title)) throw new Error(`backup: no tab ${title}`);
    let kept = await this.tabs(to);
    // what a broken run left half-written
    await this.remove(kept.filter((t) => t.title.endsWith(DRAFT)));

    const copied: Record<string, number> = {};
    for (const tab of source) {
      const title = `${tab.title} ${day}`;
      const done = kept.some((t) => t.title === title);
      const rows = await this.values(done ? to : from, done ? title : tab.title);
      if (!done) await this.write(title, rows);
      copied[tab.title] = rows.length;
    }

    kept = await this.tabs(to);
    const dayOf = (t: Tab) => DATED.exec(t.title)?.[1];
    const days = [...new Set(kept.map(dayOf).filter((d) => d !== undefined))].sort().reverse();
    const old = new Set(days.slice(KEEP_DAYS));
    const gone = kept.filter((t) => old.has(dayOf(t) ?? ''));
    await this.remove(gone);
    return { day, copied, removed: gone.length };
  }

  /** the newest day there is a copy of the applications of; null = none */
  async newest(): Promise<string | null> {
    const days = (await this.tabs(this.config.to))
      .filter((t) => t.title.startsWith(`${SHEET_TITLE} `))
      .map((t) => DATED.exec(t.title)?.[1] ?? '');
    return days.sort().at(-1) || null;
  }

  /**
   * No copy for two nights = false. A spreadsheet without any copy waits for its first night: that is
   * no fault (a failed night tells itself, `backup_failed`). One that cannot be opened throws.
   */
  async fresh(): Promise<boolean> {
    const day = await this.newest();
    return day === null || this.now().getTime() - Date.parse(day) < 2.5 * 86_400_000;
  }

  /** the working spreadsheet answers and has its tabs */
  async sourceOk(): Promise<boolean> {
    const titles = (await this.tabs(this.config.from)).map((t) => t.title);
    return titles.includes(SHEET_TITLE) && titles.includes(PRICE_TAB);
  }
}
