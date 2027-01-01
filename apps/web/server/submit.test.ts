// @vitest-environment node
import {
  currentTemplate,
  defaultParams,
  deskTemplate,
  pedestalTemplate,
  priceListDemo,
  wardrobeTemplate,
} from '@dafna/engine';
import { beforeEach, describe, expect, it } from 'vitest';
import type { SubmitRequest } from '../src/lead/api';
import { HEADERS, leadToRow, rowToLead } from './columns';
import { ID_RE, makeApplicationId, parseTashkentTimestamp, tashkentTimestamp } from './ids';
import { FakeNotifier, MemoryLeadStore } from './memory';
import { RateLimiter } from './rateLimit';
import { retryNotifications } from './retry';
import { assemblyPath } from './assemblyLink';
import { CachedPrices, MemoryPriceStore, handleQuote } from './prices';
import { handleSubmit, type SubmitDeps } from './submit';
import { telegramText } from './telegram';
import { MAX_TELEGRAM_ATTEMPTS } from './types';

/** 1×1 transparent PNG */
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const NOW = new Date('2026-11-05T09:03:12Z'); // 14:03:12 in Tashkent

function body(over: Partial<SubmitRequest> = {}): SubmitRequest {
  return {
    idempotencyKey: '7f0c2a4e-1b2d-4c3e-9f8a-0123456789ab',
    params: defaultParams(wardrobeTemplate),
    contact: { firstName: 'Aziz', lastName: "G'ulomov", phone: '901234567', consent: true },
    lang: 'uz',
    kioskId: 'chilonzor-1',
    ...over,
  };
}

const post = (b: unknown, headers: Record<string, string> = {}) =>
  new Request('https://kiosk.test/api/submit', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.0.1', ...headers },
    body: typeof b === 'string' ? b : JSON.stringify(b),
  });

let store: MemoryLeadStore;
let notifier: FakeNotifier;
let deps: SubmitDeps;

beforeEach(() => {
  store = new MemoryLeadStore();
  notifier = new FakeNotifier();
  deps = {
    store,
    notifier,
    now: () => NOW,
    ipLimiter: new RateLimiter(100, 60_000),
    kioskLimiter: new RateLimiter(100, 60_000),
    engineVersion: 'abc1234',
  };
});

/** loose view of the API JSON for assertions */
type ApiJson = {
  id: string;
  status: string;
  error: { code: string; fields: string[]; issues: string[] };
};

async function send(b: unknown, d: SubmitDeps = deps) {
  const res = await handleSubmit(post(b), d);
  return { status: res.status, json: (await res.json()) as ApiJson };
}

describe('application ID', () => {
  it('DFN-YYMMDD-XXXX, Tashkent date, unambiguous alphabet, stable per key', () => {
    const id = makeApplicationId('key-1234567890abcdef', NOW);
    expect(id).toMatch(ID_RE);
    expect(id.startsWith('DFN-261105-')).toBe(true);
    expect(id.slice(-4)).not.toMatch(/[01IO]/);
    expect(makeApplicationId('key-1234567890abcdef', NOW)).toBe(id);
    expect(makeApplicationId('key-1234567890abcdeX', NOW)).not.toBe(id);
    expect(makeApplicationId('key-1234567890abcdef', NOW, 1)).not.toBe(id);
  });

  it('not sequential: 200 keys give 200 distinct, unordered suffixes', () => {
    const ids = Array.from({ length: 200 }, (_, i) =>
      makeApplicationId(`k-${i}-0123456789abcdef`, NOW),
    );
    expect(new Set(ids).size).toBeGreaterThan(195);
    expect([...ids].sort()).not.toEqual(ids);
  });

  it('date rolls over at Tashkent midnight (UTC+5)', () => {
    expect(makeApplicationId('k-0123456789abcdef', new Date('2026-11-05T18:59:59Z'))).toContain(
      '-261105-',
    );
    expect(makeApplicationId('k-0123456789abcdef', new Date('2026-11-05T19:00:00Z'))).toContain(
      '-261106-',
    );
    expect(tashkentTimestamp(NOW)).toBe('2026-11-05 14:03:12');
    expect(parseTashkentTimestamp('2026-11-05 14:03:12').toISOString()).toBe(NOW.toISOString());
  });
});

describe('sheet row mapping', () => {
  it('columns in the approved order, technical columns last', () => {
    expect(HEADERS).toEqual([
      'ID',
      'Sana (Asia/Tashkent)',
      'Holat',
      'Ism',
      'Familiya',
      'Telefon',
      "O'lcham E×Ch×B mm",
      'Korpus',
      'Eshik',
      'Qismlar + ichki',
      'Eshiklar',
      'Filial/Kiosk',
      'Til',
      'Telegram holati',
      'Menejer izohi',
      'params JSON',
      'schemaVersion',
      'templateVersion',
      'engineVersion',
      'idempotencyKey',
      'Telegram urinishlar',
      'Mahsulot',
      'templateId',
      'Buyurtma',
      'Buyurtmada',
      'Soni',
      // D-47: who changed the status on the manager page
      'Menejer',
      "Mas'ul",
      // founder 2026-12-03: the price the customer saw, and its price list
      "Narx, so'm",
      'Narxlar',
      "O'zgartirildi",
      'Asl ariza',
      // ADR-050
      "So'rov",
      // ADR-058
      "Qo'shimcha tovarlar",
    ]);
  });

  it('D-12: with a link key the answer carries the signed assembly link (same on a retry)', async () => {
    const d = { ...deps, linkSecret: 'k' };
    const first = (await send(body(), d)).json as ApiJson & { assemblyPath?: string };
    expect(first.assemblyPath).toBe(assemblyPath(first.id, 'k'));
    const again = (await send(body(), d)).json as ApiJson & { assemblyPath?: string };
    expect(again.assemblyPath).toBe(first.assemblyPath);
    expect(
      (
        (await send(body({ idempotencyKey: 'other-key-0123456789' }))).json as {
          assemblyPath?: string;
        }
      ).assemblyPath,
    ).toBeUndefined();
  });

  it('a stored lead maps to that row and back', async () => {
    await send(body());
    const lead = store.rows[0]!;
    const row = leadToRow(lead);
    expect(row[0]).toBe(lead.id);
    expect(row[1]).toBe('2026-11-05 14:03:12');
    expect(row[2]).toBe('Yangi');
    expect(row[3]).toBe('Aziz');
    expect(row[4]).toBe("G'ulomov");
    expect(row[5]).toBe('+998901234567');
    expect(row[6]).toBe('1500 × 600 × 2100');
    expect(row[7]).toBe('Белый шагрень');
    expect(row[11]).toBe('chilonzor-1');
    expect(row[14]).toBe(''); // manager note starts empty
    expect(JSON.parse(String(row[15]))).toEqual(defaultParams(wardrobeTemplate));
    expect(row[16]).toBe('dafna-order/0.3-draft');
    expect(row[17]).toBe(wardrobeTemplate.templateVersion);
    expect(row[18]).toBe('abc1234');
    expect({ ...rowToLead(row), ref: lead.ref }).toEqual(lead);
  });
});

describe('POST /api/submit', () => {
  it('persists first, then notifies; returns the real ID', async () => {
    // ADR-063: the order picture is a JPEG, an older page still sends a PNG
    const jpeg = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0]).toString('base64')}`;
    const other = await send(body({ renderPng: jpeg, idempotencyKey: 'jpeg-0123456789abcdef' }), {
      ...deps,
      store: new MemoryLeadStore(),
      notifier: new FakeNotifier(),
    });
    expect(other.status).toBe(200);
    const { status, json } = await send(body({ renderPng: PNG }));
    expect(status).toBe(200);
    expect(json.status).toBe('submitted');
    expect(json.id).toMatch(ID_RE);
    expect(store.rows).toHaveLength(1);
    expect(store.rows[0]!.id).toBe(json.id);
    expect(store.rows[0]!.telegram).toBe('sent');
    expect(store.rows[0]!.telegramAttempts).toBe(1);
    expect(notifier.sent[0]!.lead.id).toBe(json.id);
    expect(notifier.sent[0]!.png?.[1]).toBe(0x50); // the PNG reached the notifier
  });

  it('idempotency: the same key twice -> the same ID, one row, one notification', async () => {
    const a = await send(body());
    const b = await send(body());
    expect(b.status).toBe(200);
    expect(b.json.id).toBe(a.json.id);
    expect(store.rows).toHaveLength(1);
    expect(notifier.calls).toBe(1);
  });

  it('decor names carry the EGGER code for the manager (sheet + Telegram)', async () => {
    await send(
      body({
        params: {
          ...defaultParams(wardrobeTemplate),
          corpusMaterial: 'egger_u727_st9_16',
          doorMaterial: 'lmdf_egger_h3325_st28_16_7',
        },
      }),
    );
    const lead = store.rows[0]!;
    expect(lead.corpus).toBe('Серый камень (EGGER U727 ST9)');
    expect(lead.door).toBe('Дуб Гладстоун табак (EGGER H3325 ST28)');
    expect(lead.templateVersion).toBe('0.16.0');
  });

  it('a new key -> a new application', async () => {
    const a = await send(body());
    const b = await send(body({ idempotencyKey: '11111111-2222-4333-8444-555555555555' }));
    expect(b.json.id).not.toBe(a.json.id);
    expect(store.rows).toHaveLength(2);
  });

  it('ID collision on the same day is re-derived', async () => {
    const key = body().idempotencyKey;
    await store.append({
      ...(await prefill()),
      id: makeApplicationId(key, NOW),
      idempotencyKey: 'other-key-0123456789',
    });
    const { json } = await send(body());
    expect(json.id).toBe(makeApplicationId(key, NOW, 1));
  });

  it('Telegram failure: the customer still gets success, the row is marked failed', async () => {
    notifier.failing = true;
    const { status, json } = await send(body());
    expect(status).toBe(200);
    expect(json.id).toMatch(ID_RE);
    expect(store.rows[0]!.telegram).toBe('failed');
    expect(store.rows[0]!.telegramAttempts).toBe(1);
  });

  describe('ADR-061: a silent or refusing sheet never loses an application', () => {
    const quick = { lookupMs: 30, storeMs: 60, retryMs: 0 };
    const never = () => new Promise<never>(() => {});

    it('the sheet refuses: the sales chat gets it, marked; the customer gets the ID, no links', async () => {
      store.failAppend = true;
      const { status, json } = await send(body(), { ...deps, wait: quick, linkSecret: 's' });
      expect(status).toBe(200);
      expect(json.id).toBe(makeApplicationId(body().idempotencyKey, NOW));
      expect(json).not.toHaveProperty('assemblyPath');
      expect(notifier.sent).toHaveLength(1);
      expect(notifier.sent[0]).toMatchObject({ unsaved: true, lead: { phone: '+998901234567' } });
    });

    it('Google silent at the lookup, at the write or in the price list: the same, in time', async () => {
      for (const method of ['findByKey', 'findById', 'append'] as const) {
        const s = new MemoryLeadStore();
        s[method] = never;
        const n = new FakeNotifier();
        const r = await send(body(), {
          ...deps,
          store: s,
          notifier: n,
          wait: quick,
          prices: { get: never },
        });
        expect([method, r.status, n.sent.map((x) => x.unsaved)]).toEqual([method, 200, [true]]);
      }
    });

    it('both silent: 503, and the same key works later', async () => {
      store.failAppend = true;
      notifier.failing = true;
      const down = await send(body(), { ...deps, wait: quick });
      expect([down.status, down.json.error.code]).toEqual([503, 'storage_failed']);
      store.failAppend = false;
      notifier.failing = false;
      expect((await send(body())).status).toBe(200);
      expect(store.rows).toHaveLength(1);
    });

    it('one refusal is tried again; an answer lost after the write stores nothing twice', async () => {
      for (const written of [false, true]) {
        const s = new MemoryLeadStore();
        const append = s.append.bind(s);
        let calls = 0;
        s.append = async (l) => {
          calls += 1;
          if (calls > 1) return append(l);
          if (written) await append(l);
          throw new Error('503');
        };
        const n = new FakeNotifier();
        const r = await send(body(), { ...deps, store: s, notifier: n, wait: quick });
        expect(r.status).toBe(200);
        expect(s.rows).toHaveLength(1);
        expect(s.rows[0]!.telegram).toBe('sent');
        expect(n.sent.map((x) => x.unsaved)).toEqual([undefined]);
      }
    });

    it('an order of two, the second refused: one row, one marked message, the same order ID', async () => {
      const append = store.append.bind(store);
      store.append = (l) =>
        l.orderItem === '1/2' ? append(l) : Promise.reject(new Error('refused'));
      const item = { product: 'wardrobe', params: defaultParams(wardrobeTemplate) };
      const r = await send(body({ items: [item, item] }), { ...deps, wait: quick });
      expect(r.status).toBe(200);
      expect(store.rows).toHaveLength(1);
      expect(notifier.sent.map((x) => [x.lead.orderItem, x.unsaved, x.lead.orderId])).toEqual([
        ['1/2', undefined, r.json.id],
        ['2/2', true, r.json.id],
      ]);
    });
  });

  it('ADR-061: the same request twice at once: one application, one message, one ID', async () => {
    const item = { product: 'wardrobe', params: defaultParams(wardrobeTemplate) };
    for (const b of [body(), body({ items: [item, item] })]) {
      // every call of the store takes a turn of the clock, so the two really run side by side
      const s = new MemoryLeadStore();
      for (const m of ['findByKey', 'findById', 'append', 'settleRepeat'] as const) {
        const real = (s[m] as (x: never) => Promise<unknown>).bind(s);
        (s as unknown as Record<string, unknown>)[m] = async (x: never) => {
          await new Promise((r) => setTimeout(r, 2));
          return real(x);
        };
      }
      const n = new FakeNotifier();
      const d = { ...deps, store: s, notifier: n };
      const [x, y] = await Promise.all([send(b, d), send(b, d)]);
      expect([x.status, y.status]).toEqual([200, 200]);
      expect(y.json).toEqual(x.json);
      const count = b.items?.length ?? 1;
      expect(s.rows).toHaveLength(count);
      expect(n.sent).toHaveLength(count);
      expect(s.rows.every((r) => r.telegram === 'sent')).toBe(true);
    }
  });

  it('D-8: pedestal and desk applications: product, templateId, decors, layout', async () => {
    const desk = await send(
      body({
        idempotencyKey: 'desk-0123456789abcdef',
        product: 'desk',
        params: {
          ...defaultParams(deskTemplate),
          legs: 'metal_lift',
          topMaterial: 'egger_h3133_st12_16', // D-22: a 16 mm decor, doubled
        },
      }),
    );
    expect(desk.status).toBe(200);
    const d = store.rows[0]!;
    expect([d.product, d.templateId, d.templateVersion, d.sizeMm]).toEqual([
      'Stol',
      'desk',
      '0.5.0',
      '1500 × 700 × 750',
    ]);
    expect(d.corpus).toContain('(EGGER H3133 ST12)');
    expect(d.door).toBe('Металл чёрный');
    expect(d.sections).toBe("Ko'tarma mexanizmli karkas");
    const ped = await send(
      body({
        idempotencyKey: 'ped-0123456789abcdefg',
        product: 'pedestal',
        params: defaultParams(pedestalTemplate),
      }),
    );
    expect(ped.status).toBe(200);
    expect([store.rows[1]!.product, store.rows[1]!.sections, store.rows[1]!.doors]).toEqual([
      'Ofis tumbasi',
      '3 ta tortma',
      "G'ildirakli",
    ]);
    // D-22: no A4 file drawer any more (A4 files go into the document wardrobe)
    const file = await send(
      body({
        idempotencyKey: 'ped-file-0123456789ab',
        product: 'pedestal',
        params: { ...defaultParams(pedestalTemplate), layout: 'drawers2_file' },
      }),
    );
    expect(file.status).toBe(422);
    expect((await send(body({ product: 'sofa' }))).json.error.fields).toEqual(['product']);
    expect(notifier.sent[0]!.lead.product).toBe('Stol');
  });

  it('D-7: kiosk applications use standard sizes only (NON_STANDARD_SIZE)', async () => {
    const odd = await send(body({ params: { ...defaultParams(wardrobeTemplate), width: 1370 } }));
    expect(odd.status).toBe(422);
    expect(odd.json.error.issues).toEqual(['NON_STANDARD_SIZE']);
    const ok = await send(
      body({
        params: { ...defaultParams(wardrobeTemplate), width: 2400, height: 2200, depth: 450 },
      }),
    );
    expect(ok.status).toBe(200);
    expect(store.rows).toHaveLength(1);
  });

  it('re-validates the configuration with the engine', async () => {
    const tooWide = await send(
      body({ params: { ...defaultParams(wardrobeTemplate), width: 99999 } }),
    );
    expect(tooWide.status).toBe(422);
    expect(tooWide.json.error.code).toBe('invalid_configuration');
    expect(tooWide.json.error.issues.length).toBeGreaterThan(0);
    const unknown = await send(body({ params: { ...defaultParams(wardrobeTemplate), hack: 1 } }));
    expect(unknown.json.error.code).toBe('invalid_configuration');
    expect(unknown.json.error.issues).toContain('UNKNOWN_PARAM');
    // a customer-blocking warning (1 section across 2400 mm: shelves would sag)
    const sag = await send(
      body({ params: { ...defaultParams(wardrobeTemplate), width: 2400, sections: 1 } }),
    );
    expect(sag.json.error.code).toBe('invalid_configuration');
    expect(store.rows).toHaveLength(0);
  });

  it('contact: phone must be 9 digits, consent required, name required', async () => {
    const r = await send(
      body({ contact: { firstName: ' ', phone: '90123', consent: false } as never }),
    );
    expect(r.status).toBe(422);
    expect(r.json.error.code).toBe('invalid_contact');
    expect(r.json.error.fields).toEqual(['firstName', 'phone', 'consent']);
    const letters = await send(
      body({ contact: { firstName: 'Aziz', phone: '90123456a', consent: true } }),
    );
    expect(letters.json.error.fields).toEqual(['phone']);
    expect(store.rows).toHaveLength(0);
  });

  it('ADR-050: the website sends the number only; a help request is told to the office', async () => {
    const contact = { firstName: '', phone: '901234567', consent: true };
    const site = (over: Partial<SubmitRequest>) => {
      const b = body({ contact, ...over });
      delete b.kioskId;
      return b;
    };
    expect(
      (
        await send(
          site({
            product: 'modest-wardrobe',
            params: defaultParams(currentTemplate('modest-wardrobe')!),
            request: { kind: 'help', step: 'interior', notChosen: ['color'] },
          }),
        )
      ).status,
    ).toBe(200);
    expect(store.rows[0]).toMatchObject({
      firstName: '',
      status: 'Yangi',
      managerNote: '',
      request: "Yordam so'radi · To'xtagan qadami: Ichki · Hali tanlamagan: Rang",
    });
    const text = telegramText(store.rows[0]!);
    expect(text).toContain(
      "🙋 <b>Yordam so'radi</b>\n📌 To'xtagan qadami: Ichki\n⏳ Hali tanlamagan: Rang\n",
    );
    expect(text).toContain('📐 50 × 40 × 183 sm');
    expect(text).toContain('🗄 Ichki');
    // never opened "Rang": its default is not told as a choice
    expect(text).not.toContain('🎨');
    expect(text).toContain('👤 Ism yozilmagan');
    const other = await send(
      site({ idempotencyKey: '7f0c2a4e-1b2d-4c3e-9f8a-0123456789ac', request: 'x' as never }),
    );
    expect(other.json.error.fields).toEqual(['request']);
    expect(store.rows).toHaveLength(1);
  });

  it('request shape, honeypot, JSON, size, render, method', async () => {
    expect((await send(body({ idempotencyKey: 'short' }))).json.error.fields).toEqual([
      'idempotencyKey',
    ]);
    expect((await send(body({ lang: 'en' as never }))).json.error.fields).toEqual(['lang']);
    expect((await send(body({ website: 'http://spam' }))).json.error.code).toBe('rejected');
    expect((await send('{not json')).json.error.code).toBe('invalid_json');
    expect(
      (await send(body({ renderPng: 'data:image/jpeg;base64,AAAA' }))).json.error.fields,
    ).toEqual(['renderPng']);
    const huge = await send(body({ renderPng: PNG + 'A'.repeat(3_100_000) }));
    expect(huge.status).toBe(413);
    const get = await handleSubmit(new Request('https://kiosk.test/api/submit'), deps);
    expect(get.status).toBe(405);
    expect(store.rows).toHaveLength(0);
  });

  it('rate limit per IP and per kiosk', async () => {
    const limited: SubmitDeps = { ...deps, ipLimiter: new RateLimiter(2, 60_000) };
    const keys = ['aaaaaaaaaaaaaaaa1', 'aaaaaaaaaaaaaaaa2', 'aaaaaaaaaaaaaaaa3'];
    const results = [];
    for (const k of keys) results.push((await send(body({ idempotencyKey: k }), limited)).status);
    expect(results).toEqual([200, 200, 429]);
    const kiosk: SubmitDeps = { ...deps, kioskLimiter: new RateLimiter(1, 60_000) };
    expect((await send(body({ idempotencyKey: 'bbbbbbbbbbbbbbbb1' }), kiosk)).status).toBe(200);
    expect((await send(body({ idempotencyKey: 'bbbbbbbbbbbbbbbb2' }), kiosk)).json.error.code).toBe(
      'rate_limited',
    );
  });

  it('logs never contain contact data', async () => {
    const lines: string[] = [];
    notifier.failing = true;
    await send(body(), { ...deps, log: (e, d) => lines.push(JSON.stringify({ e, d })) });
    expect(lines.join('\n')).not.toMatch(/Aziz|901234567/);
  });
});

describe('D-25 several products in one order', () => {
  const items = (): NonNullable<SubmitRequest['items']> => [
    { product: 'wardrobe', params: defaultParams(wardrobeTemplate), renderPng: PNG },
    { product: 'pedestal', params: defaultParams(pedestalTemplate), quantity: 3 },
    { product: 'desk', params: defaultParams(deskTemplate) },
  ];

  it('one contact, one row per product linked by the order ID; one message', async () => {
    const res = await handleSubmit(post(body({ items: items() })), {
      ...deps,
      linkSecret: 'test-secret-0123456789',
    });
    const json = (await res.json()) as ApiJson & { ids: string[]; assemblyPaths: string[] };
    expect(res.status).toBe(200);
    expect(json.ids).toHaveLength(3);
    expect(json.id).toBe(json.ids[0]);
    expect(json.assemblyPaths).toHaveLength(3);
    expect(
      store.rows.map((r) => [r.templateId, r.orderId, r.orderItem, r.quantity, r.firstName]),
    ).toEqual([
      ['wardrobe', json.id, '1/3', 1, 'Aziz'],
      ['pedestal', json.id, '2/3', 3, 'Aziz'],
      ['desk', json.id, '3/3', 1, 'Aziz'],
    ]);
    expect(new Set(store.rows.map((r) => r.id)).size).toBe(3);
    expect(notifier.calls).toBe(1);
    expect(notifier.sent.map((s) => [s.lead.orderItem, s.png !== undefined])).toEqual([
      ['1/3', true],
      ['2/3', false],
      ['3/3', false],
    ]);
    // the row survives the sheet round trip
    expect(rowToLead(leadToRow(store.rows[1]!))).toMatchObject({ orderItem: '2/3', quantity: 3 });
  });

  it('ADR-063: a failed order message is retried as one', async () => {
    notifier.failing = true;
    await send(body({ items: items() }));
    expect(store.rows.map((r) => r.telegram)).toEqual(['failed', 'failed', 'failed']);
    notifier.failing = false;
    notifier.calls = 0;
    expect(await retryNotifications(store, notifier)).toEqual({ checked: 3, sent: 3, failed: 0 });
    expect(notifier.calls).toBe(1);
    expect(store.rows.map((r) => r.telegram)).toEqual(['sent', 'sent', 'sent']);
  });

  it('a resend with the same key stores nothing twice', async () => {
    const first = await send(body({ items: items() }));
    const again = await send(body({ items: items() }));
    expect(again.status).toBe(200);
    expect(again.json.id).toBe(first.json.id);
    expect(store.rows).toHaveLength(3);
    expect(notifier.sent).toHaveLength(3);
  });

  it('every product is checked; a bad quantity, too many or one invalid product refuse all', async () => {
    const tooMany = await send(body({ items: [...items(), ...items()] }));
    expect([tooMany.status, tooMany.json.error.fields]).toEqual([400, ['items']]);
    const qty = items();
    qty[1]!.quantity = 11;
    expect((await send(body({ items: qty }))).json.error.fields).toEqual(['items.1.quantity']);
    const odd = items();
    odd[2]!.params = { ...defaultParams(deskTemplate), width: 1370 };
    const res = await send(body({ items: odd }));
    expect([res.status, res.json.error.issues]).toEqual([422, ['NON_STANDARD_SIZE']]);
    expect(store.rows).toHaveLength(0);
  });

  it('rows written before D-25 read as a single product, one piece', () => {
    expect(rowToLead(Array<string>(23).fill('x'))).toMatchObject({
      orderId: '',
      orderItem: '',
      quantity: 1,
    });
  });
});

describe('founder 2026-12-03: the application keeps the price the customer saw', () => {
  const lines = (): NonNullable<SubmitRequest['items']> => [
    {
      product: 'modest-office',
      params: defaultParams(currentTemplate('modest-office')!),
      quantity: 2,
    },
    { product: 'modest-desk', params: defaultParams(currentTemplate('modest-desk')!) },
  ];

  /** what the review step showed: /api/quote of the whole order */
  async function quoteOf(prices: CachedPrices, items: NonNullable<SubmitRequest['items']>) {
    const res = await handleQuote(
      new Request('https://kiosk.test/api/quote', {
        method: 'POST',
        body: JSON.stringify({
          items: items.map((it) => {
            const t = currentTemplate(it.product)!;
            return {
              templateId: t.templateId,
              templateVersion: t.templateVersion,
              params: it.params,
              quantity: it.quantity ?? 1,
            };
          }),
        }),
      }),
      { prices },
    );
    return (await res.json()) as { total: number; items: { total: number }[] };
  }

  it("every product keeps its share of the order's quote (its pieces together) and the list", async () => {
    const prices = new CachedPrices(new MemoryPriceStore());
    const res = await handleSubmit(post(body({ items: lines() })), { ...deps, prices });
    expect(res.status).toBe(200);
    const quote = await quoteOf(prices, lines());
    expect(store.rows.map((r) => r.price)).toEqual([
      quote.items[0]!.total * 2,
      quote.items[1]!.total,
    ]);
    expect(store.rows[0]!.price! + store.rows[1]!.price!).toBe(quote.total);
    expect(store.rows.map((r) => r.priceList)).toEqual([
      priceListDemo.priceListVersion,
      priceListDemo.priceListVersion,
    ]);
    // and the sheet row keeps it as a number
    expect(rowToLead(leadToRow(store.rows[0]!)).price).toBe(quote.items[0]!.total * 2);
  });

  it('no price list, or one that cannot be read: saved without a price, never refused', async () => {
    await send(body());
    expect(store.rows[0]).toMatchObject({ price: null, priceList: '' });
    const down = { get: () => Promise.reject(new Error('sheets down')) };
    const res = await handleSubmit(post(body({ idempotencyKey: 'other-key-0123456789' })), {
      ...deps,
      prices: down,
    });
    expect(res.status).toBe(200);
    expect(store.rows[1]).toMatchObject({ price: null, priceList: '' });
  });
});

describe('cron retry of failed Telegram notifications', () => {
  it('a failed notification is re-sent and marked sent', async () => {
    notifier.failing = true;
    await send(body());
    notifier.failing = false;
    const report = await retryNotifications(store, notifier);
    expect(report).toEqual({ checked: 1, sent: 1, failed: 0 });
    expect(store.rows[0]!.telegram).toBe('sent');
    expect(store.rows[0]!.telegramAttempts).toBe(2);
    expect(await retryNotifications(store, notifier)).toEqual({ checked: 0, sent: 0, failed: 0 });
  });

  it('ADR-061: delivered but the note of it failed: not marked failed', async () => {
    notifier.failing = true;
    await send(body());
    notifier.failing = false;
    const states: string[] = [];
    store.updateTelegram = async (_, state) => {
      states.push(state);
      throw new Error('sheet');
    };
    expect(await retryNotifications(store, notifier)).toEqual({ checked: 1, sent: 1, failed: 0 });
    expect(states).toEqual(['sent']);
  });

  it(`gives up after ${MAX_TELEGRAM_ATTEMPTS} attempts in total`, async () => {
    notifier.failing = true;
    await send(body());
    for (let i = 0; i < 10; i++) await retryNotifications(store, notifier);
    expect(store.rows[0]!.telegramAttempts).toBe(MAX_TELEGRAM_ATTEMPTS);
    expect(store.rows[0]!.telegram).toBe('failed');
    expect(notifier.calls).toBe(MAX_TELEGRAM_ATTEMPTS);
  });
});

async function prefill() {
  const s = new MemoryLeadStore();
  await handleSubmit(post(body({ idempotencyKey: 'prefill-0123456789ab' })), { ...deps, store: s });
  return { ...s.rows[0]!, ref: undefined };
}
