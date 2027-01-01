// @vitest-environment node
import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { Alerts, QUIET_MS, WINDOW_MS, alertsFromEnv } from './alerts';
import { KEEP_DAYS, SheetBackup } from './backup';
import { HEALTH_CACHE_MS, healthHandler } from './health';

describe('ADR-062 alerts', () => {
  function setup(status = () => 200) {
    const texts: string[] = [];
    let now = 1_000_000;
    const alerts = new Alerts({
      token: 'T',
      chatId: '-1',
      now: () => now,
      fetch: (async (_: unknown, init: RequestInit) => {
        texts.push((JSON.parse(String(init.body)) as { text: string }).text);
        return new Response('{}', { status: status() });
      }) as typeof fetch,
    });
    return { alerts, texts, tick: (ms: number) => (now += ms) };
  }

  it('one slow answer is no fault; three in ten minutes are, told once an hour', async () => {
    const { alerts, texts, tick } = setup();
    alerts.note('quote_failed');
    alerts.note('quote_failed');
    tick(WINDOW_MS + 1); // the first two are forgotten
    alerts.note('quote_failed');
    expect(texts).toHaveLength(0);
    alerts.note('quote_failed');
    alerts.note('quote_failed');
    alerts.note('quote_failed');
    await alerts.settled();
    expect(texts).toEqual(['🚨 Dafna sayti: Mijozlarga narx chiqmayapti.\nKod: quote_failed']);
    tick(QUIET_MS);
    for (let i = 0; i < 3; i++) alerts.note('quote_failed');
    expect(texts).toHaveLength(2);
  });

  it('a nightly job is told at once; an unknown event never; an unsent alert is tried again', async () => {
    let status = 500;
    const { alerts, texts } = setup(() => status);
    alerts.note('toString');
    alerts.note('store_append_retry');
    expect(texts).toHaveLength(0);
    alerts.note('backup_failed');
    await alerts.settled();
    status = 200;
    alerts.note('backup_failed');
    await alerts.settled();
    alerts.note('backup_failed');
    expect(texts).toHaveLength(2);
  });

  it('production only', async () => {
    const real = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      return new Response('{}');
    }) as typeof fetch;
    try {
      const env = { TELEGRAM_BOT_TOKEN: 'T', TELEGRAM_CHAT_ID: '1' };
      alertsFromEnv({ ...env, VERCEL_ENV: 'preview' }).note('backup_failed');
      expect(calls).toBe(0);
      alertsFromEnv({ ...env, VERCEL_ENV: 'production' }).note('backup_failed');
      expect(calls).toBe(1);
    } finally {
      globalThis.fetch = real;
    }
  });
});

describe('ADR-062 health', () => {
  it('names what fails, keeps the answer a minute', async () => {
    let sheet = false;
    let asked = 0;
    let now = 0;
    const events: string[] = [];
    const get = healthHandler({
      log: (e) => events.push(e),
      now: () => now,
      checks: {
        sheet: async () => {
          asked += 1;
          if (!sheet) throw new Error('503');
          return true;
        },
        telegram: async () => true,
      },
    });
    const bad = await get();
    expect([bad.status, await bad.json()]).toEqual([503, { ok: false, failed: ['sheet'] }]);
    expect(events).toEqual(['health_error', 'health_sheet']);
    sheet = true;
    expect((await get()).status).toBe(503);
    expect(asked).toBe(1);
    now += HEALTH_CACHE_MS;
    const good = await get();
    expect([good.status, await good.json()]).toEqual([200, { ok: true }]);
  });
});

describe('ADR-062 nightly backup', () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const account = {
    client_email: 'x@test',
    private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  };
  type Tab = { sheetId: number; title: string; rows: unknown[][] };

  /** two spreadsheets in memory that answer like the Sheets API */
  function google(tabs: Record<string, unknown[][]>) {
    let id = 100;
    const files: Record<string, Tab[]> = {
      MAIN: Object.entries(tabs).map(([title, rows], i) => ({
        sheetId: i,
        title,
        rows: [...rows],
      })),
      COPY: [{ sheetId: 0, title: 'Sheet1', rows: [] }],
    };
    const writes: string[] = [];
    const faults = { shortCopy: false, full: false };
    const impl = (async (input: unknown, init?: RequestInit) => {
      const url = decodeURIComponent(String(input));
      const ok = (v: unknown) => new Response(JSON.stringify(v));
      if (url.startsWith('https://oauth2')) return ok({ access_token: 'AT' });
      const [, file, rest] = /spreadsheets\/(\w+)(.*)$/.exec(url)!;
      const list = files[file!]!;
      if (init?.method && init.method !== 'GET') writes.push(`${file}${rest}`);
      const body = init?.body ? (JSON.parse(String(init.body)) as unknown) : null;
      if (rest === ':batchUpdate') {
        for (const r of (
          body as {
            requests: {
              updateSheetProperties?: { properties: Tab };
              deleteSheet?: { sheetId: number };
              addSheet?: { properties: { title: string } };
            }[];
          }
        ).requests) {
          if (r.addSheet) {
            if (faults.full)
              return new Response(JSON.stringify({ error: { message: 'No room' } }), {
                status: 400,
              });
            const made = { sheetId: id++, title: r.addSheet.properties.title, rows: [] };
            list.push(made);
            return ok({ replies: [{ addSheet: { properties: made } }] });
          }
          const p = r.updateSheetProperties?.properties;
          if (p) list.find((t) => t.sheetId === p.sheetId)!.title = p.title;
          if (r.deleteSheet)
            list.splice(
              list.findIndex((t) => t.sheetId === r.deleteSheet!.sheetId),
              1,
            );
        }
        return ok({});
      }
      const range = /^\/values\/'(.+?)'(?:!A(\d+))?\?/.exec(rest!);
      if (range) {
        const tab = list.find((t) => t.title === range[1])!;
        if (init?.method !== 'PUT') return ok({ values: tab.rows });
        const { values } = body as { values: unknown[][] };
        tab.rows.splice(Number(range[2]) - 1, 0, ...(faults.shortCopy ? values.slice(1) : values));
        return ok({});
      }
      return ok({ sheets: list.map(({ sheetId, title }) => ({ properties: { sheetId, title } })) });
    }) as typeof fetch;
    return { impl, files, writes, faults };
  }
  const TABS = {
    Arizalar: [['ID'], ['DFN-1'], ['DFN-2']],
    Narxlar: [['x'], ['y']],
    Statistika: [['s']],
  };
  const make = (g: ReturnType<typeof google>, at: string, to = 'COPY') =>
    new SheetBackup({ from: 'MAIN', to, account, fetch: g.impl, now: () => new Date(at) });

  it('copies every tab but the statistics under the Tashkent day; again the same night adds none', async () => {
    const g = google(TABS);
    const report = await make(g, '2026-12-30T20:00:00Z').run();
    expect(report).toEqual({ day: '2026-12-31', copied: { Arizalar: 3, Narxlar: 2 }, removed: 0 });
    await make(g, '2026-12-30T20:30:00Z').run();
    expect(g.files.COPY!.map((t) => t.title)).toEqual([
      'Sheet1',
      'Arizalar 2026-12-31',
      'Narxlar 2026-12-31',
    ]);
    expect(await make(g, '2026-12-31T00:00:00Z').newest()).toBe('2026-12-31');
    // the original is never written to
    expect(g.writes.filter((w) => w.startsWith('MAIN'))).toEqual([]);
  });

  it('a second day goes beside the first; many rows, numbers and blanks stay as they are', async () => {
    const rows = Array.from({ length: 450 }, (_, i) => [`DFN-${i}`, i / 3, '', '0012', true]);
    const g = google({ ...TABS, Arizalar: rows });
    await make(g, '2026-12-30T20:00:00Z').run();
    const second = await make(g, '2026-12-31T20:00:00Z').run();
    expect(second).toMatchObject({ day: '2027-01-01', copied: { Arizalar: 450 } });
    expect(g.files.COPY!.map((t) => t.title)).toHaveLength(5);
    expect(g.files.COPY!.find((t) => t.title === 'Arizalar 2027-01-01')!.rows).toEqual(rows);
  });

  it("a refusal says Google's reason", async () => {
    const g = google(TABS);
    g.faults.full = true;
    await expect(make(g, '2026-12-30T20:00:00Z').run()).rejects.toThrow(
      ':batchUpdate: 400 No room',
    );
  });

  it('old copies are a fault; no copy yet is not', async () => {
    const g = google(TABS);
    expect(await make(g, '2026-12-30T12:00:00Z').fresh()).toBe(true);
    await make(g, '2026-12-30T20:00:00Z').run();
    expect(await make(g, '2027-01-01T18:00:00Z').fresh()).toBe(true);
    expect(await make(g, '2027-01-02T18:00:00Z').fresh()).toBe(false);
  });

  it('the copy holds the rows of its day after the original is emptied', async () => {
    const g = google(TABS);
    await make(g, '2026-12-30T20:00:00Z').run();
    g.files.MAIN![0]!.rows.length = 0;
    expect(g.files.COPY!.find((t) => t.title === 'Arizalar 2026-12-31')!.rows).toEqual(
      TABS.Arizalar,
    );
  });

  it('keeps the newest days only, and nothing it did not make is removed', async () => {
    const g = google(TABS);
    for (let d = 0; d < KEEP_DAYS + 2; d++)
      await make(g, new Date(Date.UTC(2026, 11, 1 + d)).toISOString()).run();
    const titles = g.files.COPY!.map((t) => t.title);
    expect(titles).toHaveLength(1 + 2 * KEEP_DAYS);
    expect(titles).toContain('Sheet1');
    expect(titles).not.toContain('Arizalar 2026-12-02');
    expect(titles).toContain('Arizalar 2026-12-03');
  });

  it('a short copy or a spreadsheet without its tabs fails, and no old copy is removed', async () => {
    const g = google(TABS);
    g.faults.shortCopy = true;
    await expect(make(g, '2026-12-30T20:00:00Z').run()).rejects.toThrow('2 of 3');
    // the half-written tab does not pass for a copy, and the next run clears it away
    expect(await make(g, '2026-12-30T20:00:00Z').newest()).toBeNull();
    g.faults.shortCopy = false;
    await make(g, '2026-12-31T01:30:00Z').run();
    expect(g.files.COPY!.map((t) => t.title)).toEqual([
      'Sheet1',
      'Arizalar 2026-12-31',
      'Narxlar 2026-12-31',
    ]);
    const empty = google({ Narxlar: [] });
    await expect(make(empty, '2026-12-30T20:00:00Z').run()).rejects.toThrow('no tab Arizalar');
    expect(empty.writes).toEqual([]);
    expect(() => make(g, '2026-12-30T20:00:00Z', 'MAIN')).toThrow('original');
  });
});

describe('ADR-062 /api/health', () => {
  it('the backup runs only for the cron; without a second spreadsheet it is off', async () => {
    const { GET } = await import('./entries/health');
    const ask = (authorization: string) =>
      GET(new Request('https://x.test/api/health', { headers: { authorization } }));
    const before = { ...process.env };
    try {
      process.env.CRON_SECRET = 'cron-secret-0123456789';
      delete process.env.BACKUP_SHEET_ID;
      expect((await ask('Bearer wrong')).status).toBe(401);
      expect(await (await ask('Bearer cron-secret-0123456789')).json()).toEqual({ status: 'off' });
    } finally {
      process.env = before;
    }
  });
});
