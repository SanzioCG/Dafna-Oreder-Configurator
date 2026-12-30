// @vitest-environment node
import { currentTemplate, priceListDemo, resolveParams } from '@dafna/engine';
import { describe, expect, it } from 'vitest';
import { FakeNotifier, MemoryLeadStore } from './memory';
import { handleOrders, type OrderRow } from './orders';
import { headerAuth, usersAuth } from './testAuth';
import type { LeadRecord } from './types';

const lead = (id: string, createdAt: string, extra: Partial<LeadRecord> = {}): LeadRecord => ({
  id,
  createdAt,
  status: 'Yangi',
  firstName: 'Aziza',
  lastName: '',
  phone: '+998901234567',
  sizeMm: '1500 × 2100 × 600',
  corpus: 'Oq',
  door: 'Oq',
  sections: '2 ta qism',
  doors: '',
  kiosk: '',
  lang: 'uz',
  telegram: 'sent',
  managerNote: '',
  paramsJson: '{"secret":"engine params"}',
  schemaVersion: '',
  templateVersion: '',
  engineVersion: '',
  idempotencyKey: 'k-' + id,
  telegramAttempts: 1,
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
  ...extra,
});

async function setup() {
  const store = new MemoryLeadStore();
  await store.append(lead('DFN-1', '2026-11-24 10:00:00'));
  await store.append(lead('DFN-2', '2026-11-25 09:30:00', { product: 'Stol' }));
  const deps = {
    store,
    auth: headerAuth('ok'),
    sheetUrl: 'https://docs.google.com/x',
    linkSecret: 's',
  };
  return { store, deps };
}
const req = (method: string, body?: unknown, key = 'ok') =>
  new Request('http://x/api/orders', {
    method,
    headers: { 'x-test-staff': key, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

describe('D-47 "Buyurtmalar": the applications for signed-in staff', () => {
  it('signed-in staff only; newest first; no technical columns', async () => {
    const { deps } = await setup();
    expect((await handleOrders(req('GET', undefined, 'nope'), deps)).status).toBe(401);
    const r = await handleOrders(req('GET'), deps);
    const body = (await r.json()) as { orders: OrderRow[]; sheetUrl: string };
    expect(body.orders.map((o) => o.id)).toEqual(['DFN-2', 'DFN-1']);
    // ADR-037 update: a manager gets no link to the sheet
    expect(body.sheetUrl).toBeNull();
    // the customer's assembly PDF, signed like the QR code's link
    expect(body.orders[0]!.pdfPath).toMatch(/^\/api\/assembly\?id=DFN-2&t=/);
    // ADR-051 update: the 3D page, under the same token
    expect(body.orders[0]!.modelPath).toBe(
      body.orders[0]!.pdfPath!.replace('/api/assembly', '/3d'),
    );
    expect(JSON.stringify(body)).not.toContain('engine params');
    expect(JSON.stringify(body)).not.toContain('k-DFN');
  });

  it('the status and note are written with who changed them', async () => {
    const { store, deps } = await setup();
    const r = await handleOrders(
      req('POST', { ref: 2, id: 'DFN-1', status: 'Tasdiqlandi', managerNote: "O'lchov ertaga" }),
      deps,
    );
    expect(r.status).toBe(200);
    expect(((await r.json()) as { order: OrderRow }).order).toMatchObject({
      status: 'Tasdiqlandi',
      managerNote: "O'lchov ertaga",
      manager: 'Test',
    });
    expect(store.rows[0]).toMatchObject({ status: 'Tasdiqlandi', manager: 'Test' });
  });

  it('an unknown status or a moved row is refused', async () => {
    const { deps } = await setup();
    expect(
      (await handleOrders(req('POST', { ref: 2, id: 'DFN-1', status: 'Boss' }), deps)).status,
    ).toBe(400);
    // row 2 holds DFN-1, not DFN-2 (the sheet was sorted by hand)
    const moved = await handleOrders(
      req('POST', { ref: 2, id: 'DFN-2', status: 'Tasdiqlandi' }),
      deps,
    );
    expect(moved.status).toBe(409);
  });

  it('founder 2026-12-03: the price the customer saw comes with the application', async () => {
    const store = new MemoryLeadStore();
    await store.append(
      lead('DFN-1', '2026-12-03 10:00:00', { price: 1_438_000, priceList: 'live-1' }),
    );
    await store.append(lead('DFN-0', '2026-11-20 10:00:00'));
    const body = (await (
      await handleOrders(req('GET'), { store, auth: headerAuth('ok'), sheetUrl: null })
    ).json()) as { orders: OrderRow[] };
    expect(body.orders.map((o) => [o.id, o.price, o.priceList])).toEqual([
      ['DFN-1', 1_438_000, 'live-1'],
      ['DFN-0', null, ''],
    ]);
  });
});

describe('founder 2026-12-03: the workshop gets the files only when given to production', () => {
  async function production() {
    const { store, deps } = await setup();
    const workshop = new FakeNotifier();
    return { store, workshop, deps: { ...deps, workshop } };
  }
  const toProduction = (managerNote?: string) =>
    req('POST', {
      ref: 2,
      id: 'DFN-1',
      status: 'Ishlab chiqarishga berildi',
      ...(managerNote ? { managerNote } : {}),
    });

  it('"Ishlab chiqarishga berildi" sends the application (with the new note) first, then saves', async () => {
    const { store, workshop, deps } = await production();
    const r = await handleOrders(toProduction('Eni 10 sm kengroq'), deps);
    expect(r.status).toBe(200);
    expect(((await r.json()) as { workshop?: string }).workshop).toBe('sent');
    expect(workshop.workshop).toHaveLength(1);
    expect(workshop.workshop[0]!.by).toBe('Test');
    expect(workshop.workshop[0]!.lead).toMatchObject({
      id: 'DFN-1',
      managerNote: 'Eni 10 sm kengroq',
    });
    expect(store.rows[0]).toMatchObject({ status: 'Ishlab chiqarishga berildi' });
  });

  it('any other status, or saving it again, sends nothing', async () => {
    const { workshop, deps } = await production();
    for (const status of ["Qo'ng'iroq qilindi", 'Tasdiqlandi', 'Bekor qilindi']) {
      const r = await handleOrders(req('POST', { ref: 2, id: 'DFN-1', status }), deps);
      expect((await r.json()) as object).not.toHaveProperty('workshop');
    }
    await handleOrders(toProduction(), deps);
    await handleOrders(toProduction(), deps);
    await handleOrders(req('POST', { ref: 2, id: 'DFN-1', managerNote: 'Tayyor' }), deps);
    expect(workshop.workshop).toHaveLength(1);
  });

  it('a failed send changes nothing and says so (the office chooses the status again)', async () => {
    const { store, workshop, deps } = await production();
    workshop.failing = true;
    const r = await handleOrders(toProduction('Izoh'), deps);
    expect(r.status).toBe(502);
    expect(((await r.json()) as { error: { code: string } }).error.code).toBe('workshop_failed');
    expect(store.rows[0]).toMatchObject({ status: 'Yangi', managerNote: '' });
    workshop.failing = false;
    expect((await handleOrders(toProduction('Izoh'), deps)).status).toBe(200);
    expect(workshop.workshop).toHaveLength(1);
  });

  it('ADR-061: a row deleted above during the send: the status still lands on its own application', async () => {
    const { store, workshop, deps } = await production();
    await store.append(lead('DFN-3', '2026-11-26 09:30:00'));
    const send = workshop.sendToWorkshop.bind(workshop);
    workshop.sendToWorkshop = async (l, by) => {
      await send(l, by);
      await store.deleteRow({ ref: 2, id: 'DFN-1' });
    };
    const status = 'Ishlab chiqarishga berildi';
    const r = await handleOrders(req('POST', { ref: 3, id: 'DFN-2', status }), deps);
    expect(r.status).toBe(200);
    expect(((await r.json()) as { order: OrderRow }).order).toMatchObject({ id: 'DFN-2', ref: 2 });
    expect(store.rows.map((x) => [x.id, x.status])).toEqual([
      ['DFN-2', status],
      ['DFN-3', 'Yangi'],
    ]);
  });

  it('ADR-061: the application itself deleted during the send: 409, no other row touched', async () => {
    const { store, workshop, deps } = await production();
    const events: string[] = [];
    workshop.sendToWorkshop = () => store.deleteRow({ ref: 2, id: 'DFN-1' });
    const r = await handleOrders(toProduction(), { ...deps, log: (e) => events.push(e) });
    expect(r.status).toBe(409);
    expect(events).toEqual(['workshop_sent_unsaved']);
    expect(store.rows.map((x) => [x.id, x.status])).toEqual([['DFN-2', 'Yangi']]);
  });

  it('no Telegram (dev): the status changes and the answer says nothing was sent', async () => {
    const { store, deps } = await setup();
    const r = await handleOrders(toProduction(), deps);
    expect(((await r.json()) as { workshop?: string }).workshop).toBe('off');
    expect(store.rows[0]!.status).toBe('Ishlab chiqarishga berildi');
  });
});

describe('D-54 roles: the office gives applications to operators', () => {
  const users = {
    adm: { login: 'admin', name: 'Admin', role: 'admin' as const },
    man: { login: 'malika', name: 'Malika', role: 'manager' as const },
    ast: { login: 'nodira', name: 'Nodira', role: 'assistant' as const },
    op1: { login: 'aziz', name: 'Aziz', role: 'operator' as const },
    op2: { login: 'dilnoza', name: 'Dilnoza', role: 'operator' as const },
  };
  const people = [
    { login: 'malika', name: 'Malika', role: 'manager' as const },
    { login: 'aziz', name: 'Aziz', role: 'operator' as const },
    { login: 'dilnoza', name: 'Dilnoza', role: 'operator' as const },
  ];
  async function roles() {
    const store = new MemoryLeadStore();
    await store.append(
      lead('DFN-1', '2026-11-24 10:00:00', {
        assignee: 'aziz',
        price: 1_200_000,
        priceList: 'live-1',
      }),
    );
    await store.append(
      lead('DFN-2', '2026-11-25 09:30:00', { price: 900_000, priceList: 'live-1' }),
    );
    const deps = {
      store,
      auth: usersAuth(users),
      sheetUrl: 'https://docs.google.com/x',
      people: async () => people,
    };
    return { store, deps };
  }
  const list = async (deps: Parameters<typeof handleOrders>[1], key: string) =>
    (await (await handleOrders(req('GET', undefined, key), deps)).json()) as {
      orders: OrderRow[];
      sheetUrl: string | null;
      people: unknown[];
    };

  it('the admin and managers see every application and who can take one', async () => {
    const { deps } = await roles();
    for (const key of ['adm', 'man']) {
      const body = await list(deps, key);
      expect(body.orders.map((o) => [o.id, o.assignee])).toEqual([
        ['DFN-2', ''],
        ['DFN-1', 'aziz'],
      ]);
      expect(body.people).toEqual(people);
      // ADR-037 update: the sheet's link only for the admin
      expect(body.sheetUrl).toBe(key === 'adm' ? 'https://docs.google.com/x' : null);
    }
  });

  it('ADR-037: only the admin deletes an application; the rows below move up', async () => {
    const { store, deps } = await roles();
    await store.append(lead('DFN-3', '2026-11-26 09:30:00'));
    const del = (key: string, ref: number, id: string) =>
      handleOrders(req('POST', { ref, id, delete: true }, key), deps);
    for (const key of ['man', 'ast', 'op1']) {
      const r = await del(key, 3, 'DFN-2');
      expect(r.status).toBe(403);
      expect(await r.json()).toEqual({ error: { code: 'forbidden_delete' } });
    }
    expect(store.rows.map((r) => r.id)).toEqual(['DFN-1', 'DFN-2', 'DFN-3']);
    // a row that is no longer this application is never deleted
    expect((await del('adm', 3, 'DFN-1')).status).toBe(409);
    const ok = await del('adm', 3, 'DFN-2');
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ deleted: 'DFN-2' });
    expect(store.rows.map((r) => [r.id, r.ref])).toEqual([
      ['DFN-1', 2],
      ['DFN-3', 3],
    ]);
  });

  it('ADR-031: the price of an application only for the admin and managers', async () => {
    const { deps } = await roles();
    for (const key of ['adm', 'man'])
      expect((await list(deps, key)).orders.map((o) => o.price)).toEqual([900_000, 1_200_000]);
    // an assistant: every application, as a manager - with no money in it
    const ast = await list(deps, 'ast');
    expect(ast.orders.map((o) => [o.id, o.price, o.priceList])).toEqual([
      ['DFN-2', null, ''],
      ['DFN-1', null, ''],
    ]);
    expect(ast.people).toEqual(people);
    expect(JSON.stringify(ast)).not.toContain('900000');
    // an operator: no price either, and no sheet link (the sheet holds the prices)
    expect((await list(deps, 'op1')).orders.map((o) => o.price)).toEqual([null, null]);
    expect((await list(deps, 'ast')).sheetUrl).toBeNull();
    // the answer to a change carries no price either
    const r = await handleOrders(
      req('POST', { ref: 3, id: 'DFN-2', managerNote: 'qo‘ng‘iroq' }, 'ast'),
      deps,
    );
    expect(r.status).toBe(200);
    expect(((await r.json()) as { order: OrderRow }).order.price).toBeNull();
  });

  it('ADR-031: an operator sees every application - no sheet link, no staff list', async () => {
    const { deps } = await roles();
    for (const key of ['op1', 'op2']) {
      const body = await list(deps, key);
      expect(body.orders.map((o) => [o.id, o.assignee])).toEqual([
        ['DFN-2', ''],
        ['DFN-1', 'aziz'],
      ]);
      expect(body).toMatchObject({ sheetUrl: null, people: [] });
    }
  });

  it('a manager gives an application to an operator (written to the sheet), or takes it back', async () => {
    const { store, deps } = await roles();
    const ok = await handleOrders(
      req('POST', { ref: 3, id: 'DFN-2', assignee: ' Dilnoza ' }, 'man'),
      deps,
    );
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { order: OrderRow }).order).toMatchObject({
      assignee: 'dilnoza',
      manager: 'Malika',
    });
    expect(store.rows[1]).toMatchObject({ assignee: 'dilnoza', manager: 'Malika' });
    // back to nobody
    await handleOrders(req('POST', { ref: 3, id: 'DFN-2', assignee: '' }, 'adm'), deps);
    expect(store.rows[1]!.assignee).toBe('');
  });

  it('only to an active manager / operator', async () => {
    const { deps } = await roles();
    for (const assignee of ['admin', 'ghost'])
      expect(
        (await handleOrders(req('POST', { ref: 3, id: 'DFN-2', assignee }, 'man'), deps)).status,
      ).toBe(400);
  });

  it('ADR-031: an operator changes the status / note of any application, never who has it', async () => {
    const { store, deps } = await roles();
    const own = await handleOrders(
      req(
        'POST',
        { ref: 2, id: 'DFN-1', status: "Qo'ng'iroq qilindi", managerNote: 'Ertaga' },
        'op1',
      ),
      deps,
    );
    expect(own.status).toBe(200);
    expect(store.rows[0]).toMatchObject({
      status: "Qo'ng'iroq qilindi",
      managerNote: 'Ertaga',
      manager: 'Aziz',
      assignee: 'aziz',
    });
    // ADR-031: also one given to nobody (or to someone else)
    const other = await handleOrders(
      req('POST', { ref: 3, id: 'DFN-2', status: 'Tasdiqlandi' }, 'op1'),
      deps,
    );
    expect(other.status).toBe(200);
    expect(store.rows[1]!.status).toBe('Tasdiqlandi');
    const pass = await handleOrders(
      req('POST', { ref: 2, id: 'DFN-1', assignee: 'dilnoza' }, 'op1'),
      deps,
    );
    expect(pass.status).toBe(403);
    expect(store.rows[0]!.assignee).toBe('aziz');
  });
});

describe('ADR-026 update: the office changes the product as agreed on the phone', () => {
  const office = currentTemplate('modest-office')!;
  const desk = currentTemplate('modest-desk')!;
  const paramsOf = (t: typeof office, p: Record<string, unknown> = {}) =>
    JSON.stringify(resolveParams(t, p).params);
  const prices = { get: async () => ({ list: priceListDemo }) };

  async function modest(extra: Partial<LeadRecord> = {}) {
    const store = new MemoryLeadStore();
    await store.append(
      lead('DFN-1', '2026-12-04 10:00:00', {
        product: 'Ofis shkafi MODEST',
        templateId: 'modest-office',
        templateVersion: office.templateVersion,
        // sent before 2026-12-04: 35 cm deep and 180 cm high are no longer sold
        paramsJson: paramsOf(office, { width: 720, depth: 350, height: 1800, shelves: 4 }),
        sizeMm: '720 × 350 × 1800',
        corpus: 'Кашемир',
        price: 1_000_000,
        priceList: 'live-1',
        ...extra,
      }),
    );
    const deps = {
      store,
      auth: headerAuth('ok'),
      sheetUrl: null,
      prices,
      engineVersion: 'abc123',
      now: () => new Date('2026-12-04T07:30:00Z'),
    };
    return { store, deps };
  }
  const edit = (values: Record<string, unknown>, quantity = 1, ref = 2, id = 'DFN-1') =>
    req('POST', { ref, id, edit: { values, quantity } });

  it("a collection model's application carries its choices; a Lester one has none", async () => {
    const { store, deps } = await modest();
    await store.append(lead('DFN-0', '2026-11-20 10:00:00'));
    const body = (await (await handleOrders(req('GET'), deps)).json()) as { orders: OrderRow[] };
    expect(body.orders[0]!.choice).toEqual({
      templateId: 'modest-office',
      values: {
        width: 720,
        depth: 350,
        height: 1800,
        shelves: 4,
        decor: 'ldsp_kashemir_5981_16',
      },
    });
    expect(body.orders[1]!.choice).toBeUndefined();
    expect(body.orders[0]!.edited).toBe('');
    expect(JSON.stringify(body)).not.toContain('paramsJson');
  });

  it('the change is checked, priced again and written; what the customer sent is kept once', async () => {
    const { store, deps } = await modest();
    const r = await handleOrders(edit({ width: 800, shelves: 5 }, 2), deps);
    expect(r.status).toBe(200);
    const { order } = (await r.json()) as { order: OrderRow };
    const row = store.rows[0]!;
    expect(JSON.parse(row.paramsJson)).toMatchObject({ width: 800, shelves: 5, depth: 350 });
    expect(row.sizeMm).toMatch(/^800 × 350 × 1800/);
    expect(row.quantity).toBe(2);
    expect(row.templateVersion).toBe(office.templateVersion);
    expect(row.engineVersion).toBe('abc123');
    // the demo list here: a new number, its list named
    expect(row.price).toBeGreaterThan(0);
    expect(row.price).not.toBe(1_000_000);
    expect(row.priceList).toMatch(/^demo/);
    expect(row.edited).toBe('2026-12-04 12:30:00 · Test');
    expect(row.manager).toBe('Test');
    expect(JSON.parse(row.original)).toMatchObject({
      sizeMm: '720 × 350 × 1800',
      quantity: 1,
      price: 1_000_000,
      priceList: 'live-1',
    });
    expect(order).toMatchObject({
      quantity: 2,
      edited: '2026-12-04 12:30:00 · Test',
      original: { sizeMm: '720 × 350 × 1800', price: 1_000_000, quantity: 1 },
      choice: { values: { width: 800, shelves: 5 } },
    });
    // a second change keeps what the customer sent, not the first change
    expect((await handleOrders(edit({ width: 600 }, 1), deps)).status).toBe(200);
    expect(JSON.parse(store.rows[0]!.original)).toMatchObject({ sizeMm: '720 × 350 × 1800' });
  });

  it('only what the site sells: another size, an unknown choice or a bad count is refused', async () => {
    const { store, deps } = await modest();
    const before = { ...store.rows[0]! };
    const bad = await handleOrders(edit({ width: 750 }), deps);
    expect(bad.status).toBe(422);
    expect(((await bad.json()) as { error: { issues: string[] } }).error.issues).toContain(
      'NON_STANDARD_SIZE',
    );
    // founder 2026-12-04: the sizes it was sold in stay (35 cm deep), not another unsold one
    const unsold = await handleOrders(edit({ depth: 360 }), deps);
    expect(unsold.status).toBe(422);
    expect((await handleOrders(edit({ drawers: 3 }), deps)).status).toBe(400);
    expect((await handleOrders(edit({ legs: 'x' }), deps)).status).toBe(400);
    expect((await handleOrders(edit({ width: 800 }, 0), deps)).status).toBe(400);
    expect((await handleOrders(edit({ width: 800 }, 11), deps)).status).toBe(400);
    expect((await handleOrders(edit({ width: 800 }, 1, 2, 'DFN-9'), deps)).status).toBe(409);
    expect(store.rows[0]).toEqual(before);
  });

  it('never once given to production, and never a Lester application', async () => {
    const { store, deps } = await modest({ status: 'Ishlab chiqarishga berildi' });
    await store.append(lead('DFN-0', '2026-11-20 10:00:00'));
    const sent = await handleOrders(edit({ width: 800 }), deps);
    expect(sent.status).toBe(409);
    expect(((await sent.json()) as { error: { code: string } }).error.code).toBe('in_production');
    const lester = await handleOrders(edit({ width: 800 }, 1, 3, 'DFN-0'), deps);
    expect(((await lester.json()) as { error: { code: string } }).error.code).toBe('not_editable');
  });

  it('an order of several products is priced together; the others keep their price', async () => {
    const { store, deps } = await modest({ orderId: 'DFN-1', orderItem: '1/2' });
    await store.append(
      lead('DFN-2', '2026-12-04 10:00:00', {
        templateId: 'modest-desk',
        templateVersion: desk.templateVersion,
        paramsJson: paramsOf(desk),
        orderId: 'DFN-1',
        orderItem: '2/2',
        price: 700_000,
        priceList: 'live-1',
      }),
    );
    expect((await handleOrders(edit({ width: 800 }), deps)).status).toBe(200);
    expect(store.rows[0]!.price).toBeGreaterThan(0);
    expect(store.rows[1]!.price).toBe(700_000);
  });

  it('no price list: the change is saved without a price', async () => {
    const { store, deps } = await modest();
    const r = await handleOrders(edit({ width: 800 }), { ...deps, prices: undefined });
    expect(r.status).toBe(200);
    expect(store.rows[0]).toMatchObject({ price: null, priceList: '' });
  });

  it('ADR-031: an operator changes the product of any application', async () => {
    const { deps } = await modest({ assignee: 'aziz' });
    const auth = usersAuth({
      a: { login: 'aziz', name: 'Aziz', role: 'operator' as const },
      d: { login: 'dilnoza', name: 'Dilnoza', role: 'operator' as const },
    });
    expect(
      (
        await handleOrders(
          req('POST', { ref: 2, id: 'DFN-1', edit: { values: { width: 800 }, quantity: 1 } }, 'd'),
          { ...deps, auth },
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await handleOrders(
          req('POST', { ref: 2, id: 'DFN-1', edit: { values: { width: 800 }, quantity: 1 } }, 'a'),
          { ...deps, auth },
        )
      ).status,
    ).toBe(200);
  });

  it('preview: the new price and size before saving, nothing written', async () => {
    const { store, deps } = await modest();
    const before = { ...store.rows[0]! };
    const r = await handleOrders(
      req('POST', {
        ref: 2,
        id: 'DFN-1',
        edit: { values: { width: 800 }, quantity: 2, preview: true },
      }),
      deps,
    );
    expect(r.status).toBe(200);
    const { preview } = (await r.json()) as {
      preview: { price: number; priceList: string; quantity: number; sizeMm: string };
    };
    expect(preview.price).toBeGreaterThan(0);
    expect(preview.priceList).toMatch(/^demo/);
    expect(preview.quantity).toBe(2);
    expect(preview.sizeMm).toMatch(/^800 × 350 × 1800/);
    expect(store.rows[0]).toEqual(before);
    // the same number the save then writes
    await handleOrders(edit({ width: 800 }, 2), deps);
    expect(store.rows[0]!.price).toBe(preview.price);
  });

  it('back to what the customer sent: every column and the price they saw', async () => {
    const { store, deps } = await modest();
    const sent = { ...store.rows[0]! };
    const fresh = (await (await handleOrders(req('GET'), deps)).json()) as { orders: OrderRow[] };
    expect(fresh.orders[0]!.canRevert).toBeUndefined();
    // nothing changed yet: nothing to go back to
    const none = await handleOrders(req('POST', { ref: 2, id: 'DFN-1', revert: true }), deps);
    expect(((await none.json()) as { error: { code: string } }).error.code).toBe('not_edited');

    const changed = await handleOrders(edit({ width: 800, shelves: 5 }, 3), deps);
    expect(((await changed.json()) as { order: OrderRow }).order.canRevert).toBe(true);
    const r = await handleOrders(req('POST', { ref: 2, id: 'DFN-1', revert: true }), deps);
    expect(r.status).toBe(200);
    const row = store.rows[0]!;
    for (const key of [
      'paramsJson',
      'templateVersion',
      'quantity',
      'sizeMm',
      'corpus',
      'door',
      'sections',
      'doors',
      'product',
      'price',
      'priceList',
    ] as const)
      expect(row[key]).toEqual(sent[key]);
    expect(row.edited).toBe('2026-12-04 12:30:00 · Test · asl holatga qaytarildi');
    expect(JSON.parse(row.original)).toMatchObject({ sizeMm: sent.sizeMm, price: 1_000_000 });
    const { order } = (await r.json()) as { order: OrderRow };
    expect(order.canRevert).toBeUndefined();
    expect(order.choice!.values).toMatchObject({ width: 720, shelves: 4 });
  });

  it('a cancelled application is neither changed nor put back', async () => {
    const { store, deps } = await modest();
    await handleOrders(edit({ width: 800 }), deps);
    store.rows[0]!.status = 'Bekor qilindi';
    const before = { ...store.rows[0]! };
    const changed = await handleOrders(edit({ width: 600 }), deps);
    expect(changed.status).toBe(409);
    expect(((await changed.json()) as { error: { code: string } }).error.code).toBe('cancelled');
    const back = await handleOrders(req('POST', { ref: 2, id: 'DFN-1', revert: true }), deps);
    expect(((await back.json()) as { error: { code: string } }).error.code).toBe('cancelled');
    expect(store.rows[0]).toEqual(before);
    const list = (await (await handleOrders(req('GET'), deps)).json()) as { orders: OrderRow[] };
    expect(list.orders[0]!.canRevert).toBeUndefined();
  });

  it('never back once given to production', async () => {
    const { store, deps } = await modest();
    await handleOrders(edit({ width: 800 }), deps);
    store.rows[0]!.status = 'Ishlab chiqarishga berildi';
    const r = await handleOrders(req('POST', { ref: 2, id: 'DFN-1', revert: true }), deps);
    expect(((await r.json()) as { error: { code: string } }).error.code).toBe('in_production');
  });

  it("the workshop's order PDF to check before the hand-off (ADR-031: an operator too)", async () => {
    const { deps } = await modest({ assignee: 'aziz' });
    const seen: string[] = [];
    const orderPdf = async (l: LeadRecord) => {
      seen.push(l.id);
      return new Uint8Array([0x25, 0x50, 0x44, 0x46]);
    };
    const get = (id: string, key = 'ok') => req('GET', undefined, key).url + `?pdf=${id}`;
    const r = await handleOrders(new Request(get('DFN-1'), { headers: { 'x-test-staff': 'ok' } }), {
      ...deps,
      orderPdf,
    });
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('application/pdf');
    expect(r.headers.get('content-disposition')).toContain('Dafna-DFN-1.pdf');
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(new Uint8Array([0x25, 0x50, 0x44, 0x46]));
    expect(seen).toEqual(['DFN-1']);
    const missing = await handleOrders(
      new Request(get('DFN-9'), { headers: { 'x-test-staff': 'ok' } }),
      { ...deps, orderPdf },
    );
    expect(missing.status).toBe(404);
    const failed = await handleOrders(
      new Request(get('DFN-1'), { headers: { 'x-test-staff': 'ok' } }),
      { ...deps, orderPdf: async () => null },
    );
    expect(((await failed.json()) as { error: { code: string } }).error.code).toBe('pdf_failed');
    const auth = usersAuth({ d: { login: 'dilnoza', name: 'Dilnoza', role: 'operator' as const } });
    const other = await handleOrders(
      new Request(get('DFN-1'), { headers: { 'x-test-staff': 'd' } }),
      { ...deps, auth, orderPdf },
    );
    // ADR-031: an operator checks any application's PDF
    expect(other.status).toBe(200);
  });

  it("ADR-035: the assemblers' card of an application (an operator too)", async () => {
    const { deps } = await modest({ assignee: 'aziz' });
    const get = (id: string) => `http://x/api/orders?assembly=${id}`;
    const auth = usersAuth({ d: { login: 'dilnoza', name: 'Dilnoza', role: 'operator' as const } });
    const r = await handleOrders(new Request(get('DFN-1'), { headers: { 'x-test-staff': 'd' } }), {
      ...deps,
      auth,
    });
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('application/pdf');
    expect(r.headers.get('content-disposition')).toContain('Dafna-DFN-1-chizma.pdf');
    const head = new TextDecoder().decode(new Uint8Array(await r.arrayBuffer()).slice(0, 5));
    expect(head).toBe('%PDF-');
    const missing = await handleOrders(
      new Request(get('DFN-9'), { headers: { 'x-test-staff': 'ok' } }),
      deps,
    );
    expect(missing.status).toBe(404);
    const failed = await handleOrders(
      new Request(get('DFN-1'), { headers: { 'x-test-staff': 'ok' } }),
      { ...deps, assemblyPdf: async () => null },
    );
    expect(((await failed.json()) as { error: { code: string } }).error.code).toBe('pdf_failed');
    const anon = await handleOrders(new Request(get('DFN-1')), deps);
    expect(anon.status).toBe(401);
  });

  it("the real order PDF builds from a collection model's application", async () => {
    const { deps } = await modest();
    const r = await handleOrders(
      new Request('http://x/api/orders?pdf=DFN-1', { headers: { 'x-test-staff': 'ok' } }),
      deps,
    );
    expect(r.status).toBe(200);
    const head = new TextDecoder().decode(new Uint8Array(await r.arrayBuffer()).slice(0, 5));
    expect(head).toBe('%PDF-');
  });
});
