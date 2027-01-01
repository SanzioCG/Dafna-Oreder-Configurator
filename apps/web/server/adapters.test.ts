// @vitest-environment node
import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { HEADERS, LAST_COLUMN, columnLetter, leadToRow, rowToLead } from './columns';
import { SHEET_FORMAT_VERSION } from './sheetFormat';
import { GoogleSheetsStore, parseServiceAccount, SHEET_TITLE } from './sheets';
import { TelegramNotifier, orderText, telegramText, workshopText } from './telegram';
import { LEAD_STATUSES, RowGoneError, type LeadRecord } from './types';

const LEAD: LeadRecord = {
  id: 'DFN-261105-K7QM',
  createdAt: '2026-11-05 14:03:12',
  status: 'Yangi',
  firstName: 'Aziz<b>',
  lastName: "G'ulomov",
  phone: '+998901234567',
  sizeMm: '1360 × 1900 × 600',
  corpus: 'Oq',
  door: 'Och eman',
  sections: '2 ta qism: 1) Shtanga + javon; 2) Javonlar',
  doors: '1) Ikki tabaqali; 2) Chap ilmoq',
  kiosk: 'chilonzor-1',
  lang: 'uz',
  telegram: 'pending',
  managerNote: '',
  paramsJson: '{"width":1360}',
  schemaVersion: 'dafna-order/0.3-draft',
  templateVersion: '0.5.0',
  engineVersion: 'abc1234',
  idempotencyKey: 'key-0123456789abcdef',
  telegramAttempts: 0,
  product: 'Shkaf',
  templateId: 'wardrobe',
  orderId: '',
  orderItem: '',
  quantity: 1,
  manager: '',
  assignee: '',
  price: null,
  priceList: '',
  edited: '',
  original: '',
  request: '',
  goods: '',
};

/** the parts of a Sheets batchUpdate request the tests look at */
type SheetRequest = {
  setDataValidation?: {
    range: { startColumnIndex: number };
    rule: { strict: boolean; condition: { values: { userEnteredValue: string }[] } };
  };
  updateDimensionProperties?: { properties: { hiddenByUser: boolean } };
};

type Call = { url: string; method: string; body: unknown };

/** fetch fake: records calls, answers with the handler's JSON */
function fakeFetch(handler: (c: Call) => { status?: number; json: unknown }) {
  const calls: Call[] = [];
  const impl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    let body: unknown = init?.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        /* form-encoded */
      }
    }
    const call = { url, method: init?.method ?? 'GET', body };
    calls.push(call);
    const r = handler(call);
    return new Response(JSON.stringify(r.json), { status: r.status ?? 200 });
  }) as typeof fetch;
  return { impl, calls };
}

describe('Telegram notifier', () => {
  it('D-25: a product of a multi-product order names the order, its place and the pieces', () => {
    const text = telegramText({
      ...LEAD,
      orderId: 'DFN-261105-AAAA',
      orderItem: '2/3',
      quantity: 3,
    });
    expect(text).toContain('🧾 Buyurtma <b>DFN-261105-AAAA</b> · 2/3 mahsulot');
    expect(text).toContain('🔢 Soni: <b>3</b> ta');
    expect(telegramText(LEAD)).not.toContain('Buyurtma');
  });

  it('ADR-051: both messages open the 3D model; without an address there is no line', () => {
    const url = 'https://example.test/3d?id=DFN-1&t=abc';
    const line = '<a href="https://example.test/3d?id=DFN-1&amp;t=abc">3D modelni ochish</a>';
    expect(telegramText(LEAD, url)).toContain(line);
    expect(workshopText(LEAD, 'Malika', { pdf: false, giblab: false }, url)).toContain(line);
    expect(telegramText(LEAD)).not.toContain('3D modelni');
  });

  it('message: ID, escaped name, tappable +998 phone, size, colours, interior, kiosk, status', () => {
    const text = telegramText(LEAD);
    expect(text).toContain('DFN-261105-K7QM');
    expect(text).toContain('Aziz&lt;b&gt;');
    expect(text).not.toContain('Aziz<b>');
    expect(text).toContain('+998901234567');
    expect(text).toContain('136 × 190 × 60 sm');
    expect(text).toContain('Korpus: Oq · Eshik: Och eman');
    expect(text).toContain('Shtanga + javon');
    expect(text).toContain('chilonzor-1');
    expect(text).toContain('Holat: <b>Yangi</b>');
  });

  it('ADR-061: an application the sheet did not take says so, without the 3D link', async () => {
    const f = fakeFetch(() => ({ json: { ok: true } }));
    const n = new TelegramNotifier({
      token: 'T',
      chatId: '1',
      fetch: f.impl,
      modelUrl: () => 'https://example.test/3d',
    });
    await n.notify(LEAD, undefined, { unsaved: true });
    await n.notify(LEAD);
    const [unsaved, saved] = f.calls.map((c) => (c.body as { text: string }).text);
    expect(unsaved).toContain('Jadvalga yozilmadi');
    expect(unsaved).toContain('+998901234567');
    expect(unsaved).not.toContain('example.test');
    expect(saved).not.toContain('Jadvalga yozilmadi');
    expect(saved).toContain('example.test');
  });

  it('with a render: sendPhoto with caption; without: sendMessage', async () => {
    const f = fakeFetch(() => ({ json: { ok: true } }));
    const n = new TelegramNotifier({ token: 'T0KEN', chatId: '-100', fetch: f.impl });
    await n.notify(LEAD, new Uint8Array([0x89, 0x50, 0x4e, 0x47]));
    await n.notify(LEAD);
    expect(f.calls.map((c) => c.url.split('/').pop())).toEqual(['sendPhoto', 'sendMessage']);
    expect(f.calls[0]!.body).toBeInstanceOf(FormData);
    expect((f.calls[1]!.body as { chat_id: string }).chat_id).toBe('-100');
  });

  describe('ADR-063: several products of one order', () => {
    const order = (n: number, over: Partial<typeof LEAD> = {}) =>
      Array.from({ length: n }, (_, i) => ({
        lead: {
          ...LEAD,
          id: `DFN-261105-000${i + 1}`,
          orderId: 'DFN-261105-0001',
          orderItem: `${i + 1}/${n}`,
          quantity: i + 1,
          price: 1_000_000 * (i + 1),
          priceList: 'live-1',
          ...over,
        },
        render: new Uint8Array([0xff, 0xd8, 0xff]),
      }));
    const setup = (fail: string[] = []) => {
      const f = fakeFetch((c) =>
        fail.some((m) => c.url.endsWith(m))
          ? { status: 400, json: { ok: false } }
          : { json: { ok: true } },
      );
      const n = new TelegramNotifier({
        token: 'T',
        chatId: '-1',
        fetch: f.impl,
        orderPdf: async () => new Uint8Array([0x25]),
        modelUrl: (l) => `https://example.test/3d?id=${l.id}&t=${'x'.repeat(300)}`,
      });
      return { n, calls: f.calls, methods: () => f.calls.map((c) => c.url.split('/').pop()) };
    };
    const media = (c: Call) =>
      JSON.parse(String((c.body as FormData).get('media'))) as { type: string; caption?: string }[];

    it('one album with the customer once, every product and the sum; the drawings together', async () => {
      const { n, calls, methods } = setup();
      await n.notifyOrder(order(3));
      expect(methods()).toEqual(['sendMediaGroup', 'sendMediaGroup']);
      const photos = media(calls[0]!);
      expect(photos.map((m) => m.type)).toEqual(['photo', 'photo', 'photo']);
      const text = photos[0]!.caption!;
      expect(photos[1]!.caption).toBeUndefined();
      expect(text.match(/998901234567/g)).toHaveLength(1);
      expect(text).toContain('Aziz&lt;b&gt;');
      for (const i of [1, 2, 3]) expect(text).toContain(`<b>${i}. Shkaf</b>`);
      expect(text).toContain("2 × 1 000 000 = 2 000 000 so'm");
      expect(text).toContain("Jami: 6 000 000 so'm");
      expect(text).toContain('3 xil, 6 dona');
      expect(((calls[0]!.body as FormData).get('file2') as File).type).toBe('image/jpeg');
      expect(media(calls[1]!).map((m) => m.type)).toEqual(['document', 'document', 'document']);
      expect(((calls[1]!.body as FormData).get('file1') as File).name).toBe(
        'Dafna-DFN-261105-0002.pdf',
      );
    });

    it('pictures or drawings refused: the order still arrives as text', async () => {
      const { n, calls, methods } = setup(['sendMediaGroup']);
      await n.notifyOrder(order(2));
      expect(methods()).toEqual(['sendMediaGroup', 'sendMessage', 'sendMediaGroup']);
      expect((calls[1]!.body as { text: string }).text).toContain('+998901234567');
      const down = setup(['sendMediaGroup', 'sendMessage']);
      await expect(down.n.notifyOrder(order(2))).rejects.toThrow();
    });

    it('too long for a caption: the text first, then the album without it', async () => {
      const { n, calls, methods } = setup();
      await n.notifyOrder(order(5, { sections: 'Javonlar '.repeat(20) }));
      expect(methods()).toEqual(['sendMessage', 'sendMediaGroup', 'sendMediaGroup']);
      expect(media(calls[1]!).every((m) => m.caption === undefined)).toBe(true);
    });

    it('one picture, none, one product; unknown prices and a part of an order are said', async () => {
      const one = setup();
      const parts = order(2);
      await one.n.notifyOrder([parts[0]!, { lead: parts[1]!.lead }]);
      expect(one.methods()).toEqual(['sendPhoto', 'sendMediaGroup']);
      const none = setup();
      await none.n.notifyOrder(parts.map(({ lead }) => ({ lead })));
      expect(none.methods()).toEqual(['sendMessage', 'sendMediaGroup']);
      const single = setup();
      await single.n.notifyOrder(order(1, { orderItem: '', orderId: '' }));
      expect(single.methods()).toEqual(['sendPhoto', 'sendDocument']);

      const leads = order(3).map((p) => p.lead);
      const text = orderText([{ ...leads[1]!, price: null }, leads[2]!]);
      expect(text).toContain("Jami: 3 000 000 so'm</b> (narxi yo'qlari kirmagan)");
      expect(text).toContain('Buyurtmada jami 3 xil mahsulot');
      expect(text).toContain('<b>2. Shkaf</b>');
      expect(orderText(leads, undefined, { unsaved: true })).toContain('Jadvalga yozilmadi');
    });
  });

  it('photo rejected -> falls back to text; Telegram error -> throws without the token', async () => {
    const f = fakeFetch((c) =>
      c.url.endsWith('sendPhoto') ? { status: 400, json: { ok: false } } : { json: { ok: true } },
    );
    await new TelegramNotifier({ token: 'T0KEN', chatId: '1', fetch: f.impl }).notify(
      LEAD,
      new Uint8Array([1]),
    );
    expect(f.calls.map((c) => c.url.split('/').pop())).toEqual(['sendPhoto', 'sendMessage']);

    const down = fakeFetch(() => ({
      status: 502,
      json: { ok: false, description: 'Bad Gateway' },
    }));
    const err = await new TelegramNotifier({ token: 'T0KEN', chatId: '1', fetch: down.impl })
      .notify(LEAD)
      .catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).not.toContain('T0KEN');
  });

  it('D-11: the order PDF follows the summary as a document; a PDF failure never fails it', async () => {
    const f = fakeFetch((c) =>
      c.url.endsWith('sendDocument')
        ? { status: 400, json: { ok: false } }
        : { json: { ok: true } },
    );
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46]);
    const n = new TelegramNotifier({
      token: 'T',
      chatId: '1',
      fetch: f.impl,
      orderPdf: async () => pdf,
    });
    await n.notify(LEAD);
    expect(f.calls.map((c) => c.url.split('/').pop())).toEqual(['sendMessage', 'sendDocument']);
    const doc = (f.calls[1]!.body as FormData).get('document') as File;
    expect(doc.name).toBe('Dafna-DFN-261105-K7QM.pdf');
    expect(doc.type).toBe('application/pdf');

    const broken = new TelegramNotifier({
      token: 'T',
      chatId: '1',
      fetch: fakeFetch(() => ({ json: { ok: true } })).impl,
      orderPdf: () => Promise.reject(new Error('engine')),
    });
    await expect(broken.notify(LEAD)).resolves.toBeUndefined();
  });

  it('founder 2026-12-03: a new application never carries the GibLab file (only summary + PDF)', async () => {
    const f = fakeFetch(() => ({ json: { ok: true } }));
    const giblab = async () => new TextEncoder().encode('<?xml version="1.0"?><project />');
    const n = new TelegramNotifier({
      token: 'T',
      chatId: '1',
      fetch: f.impl,
      orderPdf: async () => new Uint8Array([0x25]),
      giblab,
    });
    await n.notify(LEAD);
    expect(f.calls.map((c) => c.url.split('/').pop())).toEqual(['sendMessage', 'sendDocument']);
    const doc = (f.calls[1]!.body as FormData).get('document') as File;
    expect(doc.name).toBe('Dafna-DFN-261105-K7QM.pdf');
  });

  it("ADR-035: the assemblers' card goes with the hand-off; a card that fails is named", async () => {
    const f = fakeFetch(() => ({ json: { ok: true } }));
    await new TelegramNotifier({
      token: 'T',
      chatId: '-100sales',
      workshopChatId: '-100workshop',
      fetch: f.impl,
      orderPdf: async () => new Uint8Array([0x25]),
      assemblyPdf: async () => new Uint8Array([0x25, 0x50]),
    }).sendToWorkshop(LEAD, 'Malika');
    expect(f.calls.map((c) => c.url.split('/').pop())).toEqual([
      'sendMessage',
      'sendDocument',
      'sendDocument',
    ]);
    const card = f.calls[2]!.body as FormData;
    expect(card.get('caption')).toContain('ustalar uchun chizma');
    expect((card.get('document') as File).name).toBe('Dafna-DFN-261105-K7QM-chizma.pdf');
    const g = fakeFetch(() => ({ json: { ok: true } }));
    await new TelegramNotifier({
      token: 'T',
      chatId: '-100sales',
      fetch: g.impl,
      assemblyPdf: async () => null,
    }).sendToWorkshop(LEAD, 'Malika');
    expect((g.calls[0]!.body as { text: string }).text).toContain(
      'ustalar chizmasi fayli yaratilmadi',
    );
  });

  it('founder 2026-12-03: given to production -> message, PDF and GibLab in the workshop chat', async () => {
    const f = fakeFetch(() => ({ json: { ok: true } }));
    const n = new TelegramNotifier({
      token: 'T',
      chatId: '-100sales',
      workshopChatId: '-100workshop',
      fetch: f.impl,
      orderPdf: async () => new Uint8Array([0x25]),
      giblab: async () => new TextEncoder().encode('<?xml version="1.0"?><project />'),
    });
    await n.sendToWorkshop({ ...LEAD, managerNote: 'Eni 10 sm kengroq' }, 'Malika');
    expect(f.calls.map((c) => c.url.split('/').pop())).toEqual([
      'sendMessage',
      'sendDocument',
      'sendDocument',
    ]);
    const message = f.calls[0]!.body as { chat_id: string; text: string };
    expect(message.chat_id).toBe('-100workshop');
    expect(message.text).toContain('Ishlab chiqarishga: DFN-261105-K7QM');
    expect(message.text).toContain('Eni 10 sm kengroq');
    expect(message.text).toContain('Topshirdi: Malika');
    const files = [1, 2].map((i) => f.calls[i]!.body as FormData);
    expect(files.map((d) => d.get('chat_id'))).toEqual(['-100workshop', '-100workshop']);
    expect(files.map((d) => (d.get('document') as File).name)).toEqual([
      'Dafna-DFN-261105-K7QM.pdf',
      'Dafna-DFN-261105-K7QM.project',
    ]);

    // no workshop chat set: the sales chat gets it
    const sales = fakeFetch(() => ({ json: { ok: true } }));
    await new TelegramNotifier({
      token: 'T',
      chatId: '-100sales',
      fetch: sales.impl,
    }).sendToWorkshop(LEAD, 'Malika');
    expect((sales.calls[0]!.body as { chat_id: string }).chat_id).toBe('-100sales');
  });

  it('founder 2026-12-03: the workshop send fails loudly; a file that cannot be built is named', async () => {
    const down = fakeFetch((c) =>
      c.url.endsWith('sendDocument')
        ? { status: 502, json: { ok: false } }
        : { json: { ok: true } },
    );
    const n = new TelegramNotifier({
      token: 'T0KEN',
      chatId: '1',
      fetch: down.impl,
      orderPdf: async () => new Uint8Array([0x25]),
    });
    const err = await n.sendToWorkshop(LEAD, 'Malika').catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).not.toContain('T0KEN');

    const f = fakeFetch(() => ({ json: { ok: true } }));
    await new TelegramNotifier({
      token: 'T',
      chatId: '1',
      fetch: f.impl,
      orderPdf: async () => new Uint8Array([0x25]),
      giblab: () => Promise.reject(new Error('engine')),
    }).sendToWorkshop(LEAD, 'Malika');
    expect(f.calls.map((c) => c.url.split('/').pop())).toEqual(['sendMessage', 'sendDocument']);
    expect((f.calls[0]!.body as { text: string }).text).toContain('GibLab fayli yaratilmadi');
  });

  it("founder 2026-12-03: the workshop's message has no customer name, phone or price", () => {
    const text = workshopText({ ...LEAD, price: 1_438_000, priceList: 'live-1' }, 'Malika', {
      pdf: false,
      giblab: false,
    });
    expect(text).not.toContain('Aziz');
    expect(text).not.toContain('+998');
    expect(text).not.toContain('438');
    expect(text).toContain('136 × 190 × 60 sm');
    expect(text).not.toContain('yaratilmadi');
    expect(text).not.toContain("o'zgartirilgan");
  });

  it('ADR-026 update: the workshop reads that the product was changed on the phone', () => {
    const text = workshopText(
      { ...LEAD, edited: '2026-12-04 12:30:00 · Malika', original: '{"price":1}' },
      'Malika',
      { pdf: false, giblab: false },
    );
    expect(text).toContain(
      "✏️ Telefonda o'zgartirilgan (2026-12-04 12:30:00 · Malika): fayllar yangi holatda",
    );
    expect(text).not.toContain('price');
  });

  it('founder 2026-12-03: the sales message shows the price the customer saw', () => {
    expect(telegramText(LEAD)).not.toContain('Narx');
    expect(
      telegramText({ ...LEAD, price: 1_438_000, priceList: 'live-2026-12-01 14:03' }),
    ).toContain("💰 Narx: <b>1 438 000 so'm</b>");
    const two = telegramText({ ...LEAD, price: 1_438_000, priceList: 'demo-2026-11', quantity: 2 });
    expect(two).toContain("💰 Narx: <b>1 438 000 so'm</b> (2 × 719 000) · sinov narxi");
  });

  it('forceFail (preview-only failure simulation) never calls Telegram', async () => {
    const f = fakeFetch(() => ({ json: { ok: true } }));
    const n = new TelegramNotifier({ token: 'T', chatId: '1', fetch: f.impl, forceFail: true });
    await expect(n.notify(LEAD)).rejects.toThrow();
    expect(f.calls).toHaveLength(0);
  });
});

describe('Google Sheets store', () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const account = {
    client_email: 'kiosk@test.iam.gserviceaccount.com',
    private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  };

  function sheet(rows: unknown[][] = [], header: string[] = HEADERS) {
    return fakeFetch((c) => {
      if (c.url.startsWith('https://oauth2'))
        return { json: { access_token: 'AT', expires_in: 3600 } };
      if (c.url.includes('?fields=sheets')) {
        return { json: { sheets: [{ properties: { sheetId: 7, title: SHEET_TITLE } }] } };
      }
      if (c.url.includes(encodeURIComponent(`${SHEET_TITLE}!A1:`)) && c.method === 'GET') {
        return { json: { values: [header] } };
      }
      if (c.url.includes(':append')) {
        return {
          json: {
            updates: { updatedRange: `${SHEET_TITLE}!A${rows.length + 2}:U${rows.length + 2}` },
          },
        };
      }
      if (c.method === 'GET') return { json: { values: rangeOf(rows, c.url) } };
      return { json: {} };
    });
  }

  /** ADR-029: the fake answers a column or a single row as the API does, not always every row */
  function rangeOf(rows: unknown[][], url: string): unknown[][] {
    const m = /!([A-Z]+)(\d+):([A-Z]+)(\d*)/.exec(decodeURIComponent(url));
    if (!m) return rows;
    const [, from, top, to, bottom] = m;
    const index = (letters: string) =>
      [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
    const first = Number(top) - 2;
    const picked = bottom ? rows.slice(first, Number(bottom) - 1) : rows.slice(first);
    if (from === to) return picked.map((r) => [r[index(from!)] ?? '']);
    return picked;
  }

  it('service account JSON: parsed, escaped newlines in the key restored', () => {
    const raw = JSON.stringify({
      ...account,
      private_key: account.private_key.replace(/\n/g, '\\n'),
    });
    expect(parseServiceAccount(raw)?.private_key).toBe(account.private_key);
    expect(parseServiceAccount('{')).toBeNull();
    expect(parseServiceAccount(undefined)).toBeNull();
  });

  it('append: one RAW row in column order, row reference from the API', async () => {
    const f = sheet();
    const store = new GoogleSheetsStore({ sheetId: 'S1', account, fetch: f.impl });
    const stored = await store.append(LEAD);
    expect(stored.ref).toBe(2);
    const append = f.calls.find((c) => c.url.includes(':append'))!;
    expect(append.url).toContain('valueInputOption=RAW');
    expect((append.body as { values: unknown[][] }).values[0]![0]).toBe(LEAD.id);
    expect((append.body as { values: unknown[][] }).values[0]![5]).toBe('+998901234567');
    expect(f.calls.every((c) => !c.url.includes('oauth2') || c.method === 'POST')).toBe(true);
    // header already correct: no rewrite
    expect(f.calls.some((c) => c.method === 'PUT')).toBe(false);
  });

  it("the first application under the header gets dark letters, not the header's white ones", async () => {
    type Req = {
      repeatCell: {
        range: { startRowIndex: number; endRowIndex: number };
        cell: { userEnteredFormat: { textFormat?: { foregroundColor?: { red: number } } } };
        fields: string;
      };
    };
    const formats = (f: ReturnType<typeof sheet>) =>
      f.calls
        .filter((c) => c.url.endsWith(':batchUpdate') && !c.url.includes('/values'))
        .map((c) => (c.body as { requests: Req[] }).requests)
        .filter((r) => r[0]?.repeatCell?.range.endRowIndex === 2);
    const first = sheet();
    await new GoogleSheetsStore({ sheetId: 'S1', account, fetch: first.impl }).append(LEAD);
    expect(formats(first)).toHaveLength(1);
    const { range, cell, fields } = formats(first)[0]![0]!.repeatCell;
    expect(range).toMatchObject({ startRowIndex: 1, endRowIndex: 2 });
    expect(cell.userEnteredFormat.textFormat!.foregroundColor!.red).toBeLessThan(0.2);
    expect(fields).toContain('textFormat.foregroundColor');
    expect(fields).toContain('backgroundColor');

    const second = sheet([leadToRow(LEAD)]);
    await new GoogleSheetsStore({ sheetId: 'S1', account, fetch: second.impl }).append(LEAD);
    expect(formats(second)).toHaveLength(0);
  });

  it('a failed look never fails the application', async () => {
    const f = sheet();
    const impl = (async (url: RequestInfo | URL, init?: RequestInit) =>
      String(init?.body).includes('"endRowIndex":2')
        ? new Response('{}', { status: 500 })
        : f.impl(url, init)) as typeof fetch;
    const stored = await new GoogleSheetsStore({ sheetId: 'S1', account, fetch: impl }).append(
      LEAD,
    );
    expect(stored.ref).toBe(2);
  });

  it('ADR-037: deleting an application removes its whole row of the "Arizalar" tab', async () => {
    const rowOf = (id: string) => leadToRow({ ...LEAD, id });
    const f = sheet(['DFN-A', 'DFN-B', 'DFN-C', 'DFN-D'].map(rowOf));
    const store = new GoogleSheetsStore({ sheetId: 'S1', account, fetch: f.impl });
    // ADR-061: last seen in row 6, since moved up to row 5: found by its ID
    await store.deleteRow({ ref: 6, id: 'DFN-D' });
    const del = f.calls
      .filter((c) => c.url.endsWith(':batchUpdate'))
      .flatMap((c) => (c.body as { requests: SheetRequest[] }).requests)
      .find((r) => (r as { deleteDimension?: unknown }).deleteDimension);
    expect(del).toEqual({
      deleteDimension: { range: { sheetId: 7, dimension: 'ROWS', startIndex: 4, endIndex: 5 } },
    });
    const before = f.calls.filter((c) => c.method === 'POST').length;
    await expect(store.deleteRow({ ref: 2, id: 'DFN-GONE' })).rejects.toThrow(RowGoneError);
    expect(f.calls.filter((c) => c.method === 'POST')).toHaveLength(before);
  });

  it('ADR-061: of the same request stored twice the first row stays, only the exact repeat goes', async () => {
    const other = leadToRow({ ...LEAD, id: 'DFN-X', idempotencyKey: 'other' });
    const deleted = (f: ReturnType<typeof sheet>) =>
      f.calls
        .filter((c) => JSON.stringify(c.body ?? '').includes('deleteDimension'))
        .map((c) => JSON.stringify(c.body));
    const twice = sheet([other, leadToRow(LEAD), leadToRow(LEAD)]);
    const store = new GoogleSheetsStore({ sheetId: 'S1', account, fetch: twice.impl });
    expect(await store.settleRepeat({ ...LEAD, ref: 3 })).toBeNull();
    expect(deleted(twice)).toHaveLength(0);
    expect((await store.settleRepeat({ ...LEAD, ref: 4 }))?.ref).toBe(3);
    expect(deleted(twice)).toHaveLength(1);
    expect(deleted(twice)[0]).toContain('"startIndex":3,"endIndex":4');

    // one row that moved up since it was written is no repeat
    const once = sheet([other, leadToRow(LEAD)]);
    const moved = new GoogleSheetsStore({ sheetId: 'S1', account, fetch: once.impl });
    expect(await moved.settleRepeat({ ...LEAD, ref: 4 })).toBeNull();
    expect(deleted(once)).toHaveLength(0);
  });

  it('setup: header, frozen row, "Holat" dropdown with the 5 statuses, hidden technical columns', async () => {
    const f = sheet([], []);
    const store = new GoogleSheetsStore({ sheetId: 'S1', account, fetch: f.impl });
    expect(await store.ensureSchema()).toEqual({
      created: false,
      headerWritten: true,
      formatted: true,
    });
    const put = f.calls.find((c) => c.method === 'PUT')!;
    expect((put.body as { values: string[][] }).values[0]).toEqual(HEADERS);
    const requests = f.calls
      .filter((c) => c.url.endsWith(':batchUpdate'))
      .flatMap((c) => (c.body as { requests: SheetRequest[] }).requests);
    const validation = requests.find((r) => r.setDataValidation)!.setDataValidation!;
    expect(validation.range.startColumnIndex).toBe(2); // column C = Holat
    expect(
      validation.rule.condition.values.map((v: { userEnteredValue: string }) => v.userEnteredValue),
    ).toEqual([...LEAD_STATUSES]);
    expect(validation.rule.strict).toBe(true);
    expect(requests.some((r) => r.updateDimensionProperties?.properties.hiddenByUser)).toBe(true);
  });

  it('D-11b: an existing sheet is re-formatted once, then left alone', async () => {
    let version: string | null = null;
    const f = fakeFetch((c) => {
      if (c.url.startsWith('https://oauth2'))
        return { json: { access_token: 'AT', expires_in: 3600 } };
      if (c.url.includes('?fields=sheets')) {
        const developerMetadata = version
          ? [{ metadataId: 1, metadataKey: 'dafna.sheetFormat', metadataValue: version }]
          : [];
        return {
          json: { sheets: [{ properties: { sheetId: 7, title: SHEET_TITLE }, developerMetadata }] },
        };
      }
      if (c.method === 'GET') return { json: { values: [HEADERS] } };
      if (
        c.url.endsWith(':batchUpdate') &&
        JSON.stringify(c.body).includes('createDeveloperMetadata')
      )
        version = SHEET_FORMAT_VERSION;
      return { json: {} };
    });
    const store = new GoogleSheetsStore({ sheetId: 'S1', account, fetch: f.impl });
    expect(await store.ensureSchema()).toEqual({
      created: false,
      headerWritten: false,
      formatted: true,
    });
    expect(f.calls.some((c) => c.method === 'PUT')).toBe(false);
    expect(await store.ensureSchema()).toEqual({
      created: false,
      headerWritten: false,
      formatted: false,
    });
    expect(f.calls.filter((c) => c.url.endsWith(':batchUpdate'))).toHaveLength(2);
  });

  it('D-11b: a formatting error never stops saving (the setup script still reports it)', async () => {
    const f = fakeFetch((c) => {
      if (c.url.startsWith('https://oauth2'))
        return { json: { access_token: 'AT', expires_in: 3600 } };
      if (c.url.includes('?fields=sheets'))
        return { json: { sheets: [{ properties: { sheetId: 7, title: SHEET_TITLE } }] } };
      if (c.url.endsWith(':batchUpdate') && JSON.stringify(c.body).includes('addBanding'))
        return { status: 400, json: { error: { code: 400 } } };
      if (c.url.includes(':append'))
        return { json: { updates: { updatedRange: `${SHEET_TITLE}!A2:W2` } } };
      if (c.method === 'GET') return { json: { values: [HEADERS] } };
      return { json: {} };
    });
    const store = new GoogleSheetsStore({ sheetId: 'S1', account, fetch: f.impl });
    expect((await store.append(LEAD)).ref).toBe(2);
    const strict = new GoogleSheetsStore({ sheetId: 'S1', account, fetch: f.impl });
    await expect(strict.ensureSchema({ strict: true })).rejects.toThrow();
  });

  it('fresh spreadsheet without the "Arizalar" tab: the first lookup creates it (was a 400)', async () => {
    let tabExists = false;
    const f = fakeFetch((c) => {
      if (c.url.startsWith('https://oauth2'))
        return { json: { access_token: 'AT', expires_in: 3600 } };
      if (c.url.includes('?fields=sheets')) {
        return {
          json: {
            sheets: [
              { properties: { sheetId: 0, title: 'Sheet1' } },
              ...(tabExists ? [{ properties: { sheetId: 9, title: SHEET_TITLE } }] : []),
            ],
          },
        };
      }
      if (c.url.endsWith(':batchUpdate') && JSON.stringify(c.body).includes('addSheet')) {
        tabExists = true;
        return { json: { replies: [{ addSheet: { properties: { sheetId: 9 } } }] } };
      }
      // Google answers 400 "Unable to parse range" for a tab that does not exist
      if (c.url.includes(encodeURIComponent(`${SHEET_TITLE}!`)) && !tabExists) {
        return { status: 400, json: { error: { code: 400 } } };
      }
      if (c.method === 'GET') return { json: {} };
      return { json: {} };
    });
    const store = new GoogleSheetsStore({ sheetId: 'S1', account, fetch: f.impl });
    expect(await store.findByKey('nope-0123456789ab')).toBeNull();
    expect(tabExists).toBe(true);
    const put = f.calls.find((c) => c.method === 'PUT')!;
    expect((put.body as { values: string[][] }).values[0]).toEqual(HEADERS);
  });

  it('idempotency lookup, Telegram bookkeeping and retry selection read the sheet', async () => {
    const row = (over: Partial<LeadRecord>) => leadToRow({ ...LEAD, ...over });
    const f = sheet([
      row({ id: 'DFN-261105-AAAA', telegram: 'sent', telegramAttempts: 1 }),
      row({
        id: 'DFN-261105-BBBB',
        idempotencyKey: 'k2-0123456789abcd',
        telegram: 'failed',
        telegramAttempts: 2,
      }),
      row({
        id: 'DFN-261105-CCCC',
        idempotencyKey: 'k3-0123456789abcd',
        telegram: 'failed',
        telegramAttempts: 5,
      }),
      row({
        id: 'DFN-261105-DDDD',
        idempotencyKey: 'k4-0123456789abcd',
        telegram: 'pending',
        createdAt: '2026-11-05 14:00:00',
      }),
      row({
        id: 'DFN-261105-EEEE',
        idempotencyKey: 'k5-0123456789abcd',
        telegram: 'pending',
        createdAt: '2026-11-05 14:09:30',
      }),
    ]);
    const store = new GoogleSheetsStore({
      sheetId: 'S1',
      account,
      fetch: f.impl,
      now: () => new Date('2026-11-05T09:10:00Z'), // 14:10:00 Tashkent
    });
    expect((await store.findByKey('k2-0123456789abcd'))?.ref).toBe(3);
    expect(await store.findByKey('nope-0123456789ab')).toBeNull();
    expect((await store.findById('DFN-261105-DDDD'))?.ref).toBe(5);
    expect((await store.findByRef(4))?.id).toBe('DFN-261105-CCCC');
    expect(await store.findByRef(1)).toBeNull();
    expect(await store.findByRef(99)).toBeNull();
    // ADR-029: a lookup reads one column and one row, never the whole tab
    const reads = f.calls.filter((c) => c.method === 'GET' && c.url.includes('/values/'));
    expect(reads.some((c) => decodeURIComponent(c.url).includes(`!A2:${LAST_COLUMN}`))).toBe(false);
    // failed with attempts left + pending stuck > 2 min; not exhausted, not fresh pending
    expect((await store.listForRetry()).map((l) => l.id)).toEqual([
      'DFN-261105-BBBB',
      'DFN-261105-DDDD',
    ]);
    await store.updateTelegram({ ref: 3, id: 'DFN-261105-BBBB' }, 'sent', 3);
    const upd = f.calls.find((c) => c.url.endsWith('/values:batchUpdate'))!;
    expect((upd.body as { data: { range: string; values: unknown[][] }[] }).data).toEqual([
      { range: `${SHEET_TITLE}!N3`, values: [['sent']] },
      { range: `${SHEET_TITLE}!U3`, values: [[3]] },
    ]);
    // D-54: the manager page writes who changed it (AA) and who has it now (AB, "Mas'ul")
    // ADR-061: from a stale row number too: the ID decides
    const at = await store.updateByManager(
      { ref: 4, id: 'DFN-261105-BBBB' },
      { status: 'Tasdiqlandi', assignee: 'aziz', manager: 'Malika' },
    );
    expect(at).toBe(3);
    const byManager = f.calls.filter((c) => c.url.endsWith('/values:batchUpdate')).at(-1)!;
    expect((byManager.body as { data: unknown[] }).data).toEqual([
      { range: `${SHEET_TITLE}!AA3`, values: [['Malika']] },
      { range: `${SHEET_TITLE}!C3`, values: [['Tasdiqlandi']] },
      { range: `${SHEET_TITLE}!AB3`, values: [['aziz']] },
    ]);
    // D-8: + Mahsulot, templateId; D-25: + Buyurtma, Buyurtmada, Soni; D-47: + Menejer; D-54: + Mas'ul
    // founder 2026-12-03: + Narx, so'm (AC), Narxlar (AD)
    // ADR-026 update: + O'zgartirildi (AE), Asl ariza (AF)
    // ADR-050: + So'rov (AG)
    // ADR-058: + Qo'shimcha tovarlar (AH)
    expect(LAST_COLUMN).toBe('AH');
  });

  it("founder 2026-12-03: the price is a number in the sheet and reads back however it's shown", () => {
    const row = leadToRow({ ...LEAD, price: 1_438_000, priceList: 'live-2026-12-01 14:03' });
    expect(row[HEADERS.indexOf("Narx, so'm")]).toBe(1_438_000);
    expect(row[HEADERS.indexOf('Narxlar')]).toBe('live-2026-12-01 14:03');
    // before that day (an empty cell) and anything typed by hand: no price
    expect(leadToRow(LEAD)[HEADERS.indexOf("Narx, so'm")]).toBe('');
    const read = (cell: unknown) => {
      const r = [...row];
      r[HEADERS.indexOf("Narx, so'm")] = cell as never;
      return rowToLead(r).price;
    };
    expect(read(1438000)).toBe(1_438_000);
    expect(read('1438000')).toBe(1_438_000);
    expect(read('1,438,000')).toBe(1_438_000);
    expect(read('1 438 000')).toBe(1_438_000);
    expect(read('')).toBeNull();
    expect(read(undefined)).toBeNull();
    expect(read('kelishilgan')).toBeNull();
    expect(rowToLead(row).priceList).toBe('live-2026-12-01 14:03');
  });

  it('D-47: column letters past Z; a 26-column tab is widened before the header is read', async () => {
    expect([0, 25, 26, 27, 51, 52].map(columnLetter)).toEqual(['A', 'Z', 'AA', 'AB', 'AZ', 'BA']);
    expect(() => columnLetter(702)).toThrow();
    const f = fakeFetch((c) => {
      if (c.url.startsWith('https://oauth2'))
        return { json: { access_token: 'AT', expires_in: 3600 } };
      if (c.url.includes('?fields=sheets'))
        return {
          json: {
            sheets: [
              {
                properties: { sheetId: 7, title: SHEET_TITLE, gridProperties: { columnCount: 26 } },
              },
            ],
          },
        };
      if (c.method === 'GET') return { json: { values: [HEADERS] } };
      return { json: {} };
    });
    const store = new GoogleSheetsStore({ sheetId: 'S1', account, fetch: f.impl });
    await store.listAll();
    const widen = f.calls.findIndex((c) =>
      JSON.stringify(c.body ?? '').includes('appendDimension'),
    );
    const header = f.calls.findIndex((c) =>
      c.url.includes(encodeURIComponent(`${SHEET_TITLE}!A1:AH1`)),
    );
    expect(widen).toBeGreaterThan(-1);
    expect(widen).toBeLessThan(header);
    expect(
      (f.calls[widen]!.body as { requests: { appendDimension: unknown }[] }).requests[0]!
        .appendDimension,
    ).toEqual({ sheetId: 7, dimension: 'COLUMNS', length: 8 });
  });
});
