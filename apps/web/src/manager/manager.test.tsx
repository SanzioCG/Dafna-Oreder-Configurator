import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import {
  EMPTY_EXTENSION,
  applyCatalogExtension,
  defaultParams,
  generate,
  priceListDemo,
  wardrobeTemplate,
  type CatalogExtension,
} from '@dafna/engine';
import { afterEach, describe, expect, it } from 'vitest';
import { fetchQuote } from '../state/priceSource';
import { THEME_STORAGE_KEY, ThemeProvider } from '../theme/ThemeProvider';
import { ManagerPage } from './ManagerPage';
import { ORDER_STATUSES, tashkentDay, type OrderRow } from './ordersApi';
import { LEAD_STATUSES } from '../../server/types';

afterEach(() => {
  cleanup();
  applyCatalogExtension(EMPTY_EXTENSION);
});

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

/**
 * a fake /api/auth + /api/manager (D-38): staff "aziz" / "aziz-pass-1" (a manager), keeps what is
 * PUT; D-54: "dilnoza" / "dilnoza-pass-1" is an operator
 */
const STAFF: Record<
  string,
  { password: string; user: { login: string; name: string; role: string } }
> = {
  aziz: { password: 'aziz-pass-1', user: { login: 'aziz', name: 'Aziz', role: 'manager' } },
  dilnoza: {
    password: 'dilnoza-pass-1',
    user: { login: 'dilnoza', name: 'Dilnoza', role: 'operator' },
  },
  // ADR-037: the admin (deletes applications)
  sardor: {
    password: 'sardor-pass-1',
    user: { login: 'sardor', name: 'Sardor', role: 'admin' },
  },
  // ADR-031: a manager without money
  nodira: {
    password: 'nodira-pass-1',
    user: { login: 'nodira', name: 'Nodira', role: 'assistant' },
  },
};
const PEOPLE = [
  { login: 'dilnoza', name: 'Dilnoza', role: 'operator' },
  { login: 'aziz', name: 'Aziz', role: 'manager' },
];
function fakeManagerApi(initial: { list: unknown; updatedAt: string } | null = null) {
  const calls: Call[] = [];
  let signedIn = false;
  let me = STAFF.aziz!.user;
  let saved: { list: unknown; updatedAt: string } | null = initial;
  // the server's append-only merge, simplified: new entries get ids
  let catalog: CatalogExtension = EMPTY_EXTENSION;
  // founder 2026-12-03: "Ishlab chiqarishga berildi" sends to the workshop (or fails, when down)
  let workshopDown = false;
  // D-47: two applications, one today (Tashkent) and one older (no price: before 2026-12-03)
  const orders: OrderRow[] = [
    order('DFN-251125-AAAA', `${tashkentDay()} 10:15:00`, 3, {
      firstName: 'Malika',
      price: 1_438_000,
      priceList: 'live-2026-12-01 14:03',
      // ADR-026 update: a collection model's application can be changed on the phone
      choice: {
        templateId: 'modest-office',
        values: {
          width: 720,
          depth: 350,
          height: 1800,
          shelves: 4,
          decor: 'ldsp_kashemir_5981_16',
        },
      },
    }),
    order('DFN-251101-BBBB', '2026-11-01 09:00:00', 2, {
      product: 'Stol',
      status: 'Tasdiqlandi',
      kiosk: 'k1',
      assignee: 'dilnoza',
    }),
  ];
  const impl = (async (url: string, init: RequestInit) => {
    const headers = (init.headers ?? {}) as Record<string, string>;
    if (url === '/api/auth') {
      const a = init.body ? (JSON.parse(String(init.body)) as Record<string, string>) : {};
      calls.push({ url, method: String(init.method), headers, body: a });
      const account = a.action === 'login' ? STAFF[a.login ?? ''] : undefined;
      if (account && account.password === a.password) {
        signedIn = true;
        me = account.user;
        return new Response(JSON.stringify({ user: me }));
      }
      if (a.action === 'logout') {
        signedIn = false;
        return new Response(JSON.stringify({ ok: true }));
      }
      return new Response(
        JSON.stringify({ error: { code: a.action === 'login' ? 'wrong_login' : 'unauthorized' } }),
        { status: 401 },
      );
    }
    if (url === '/api/orders') {
      const b = init.body ? (JSON.parse(String(init.body)) as Record<string, string>) : undefined;
      calls.push({ url, method: String(init.method), headers, body: b });
      if (!signedIn)
        return new Response(JSON.stringify({ error: { code: 'unauthorized' } }), { status: 401 });
      if (init.method === 'POST') {
        const o = orders.find((x) => x.ref === Number(b!.ref) && x.id === b!.id);
        if (!o)
          return new Response(JSON.stringify({ error: { code: 'row_moved' } }), { status: 409 });
        // ADR-026 update: the product changed on the phone (the server's check simplified)
        const edit = (
          b as unknown as {
            edit?: { values: Record<string, number>; quantity: number; preview?: boolean };
          }
        ).edit;
        if (edit) {
          if (edit.values.width === 600)
            return new Response(JSON.stringify({ error: { code: 'invalid_configuration' } }), {
              status: 422,
            });
          if (edit.preview)
            return new Response(
              JSON.stringify({
                preview: {
                  price: 1_600_000,
                  priceList: 'live-2026-12-01 14:03',
                  quantity: edit.quantity,
                  sizeMm: `${edit.values.width} × 350 × 1800`,
                },
              }),
            );
          o.original ??= {
            sizeMm: o.sizeMm,
            corpus: o.corpus,
            quantity: o.quantity,
            price: o.price,
            priceList: o.priceList,
          };
          Object.assign(o, {
            choice: { ...o.choice!, values: { ...o.choice!.values, ...edit.values } },
            quantity: edit.quantity,
            sizeMm: `${edit.values.width} × 350 × 1800`,
            price: 1_600_000,
            edited: '2026-12-04 12:30:00 · Aziz',
            manager: me.name,
            canRevert: true,
          });
          return new Response(JSON.stringify({ order: o }));
        }
        // ADR-037: the row goes, the rows below move up (only the admin)
        if ((b as unknown as { delete?: boolean }).delete) {
          if (me.role !== 'admin')
            return new Response(JSON.stringify({ error: { code: 'forbidden_delete' } }), {
              status: 403,
            });
          orders.splice(orders.indexOf(o), 1);
          for (const x of orders) if (x.ref > o.ref) x.ref -= 1;
          return new Response(JSON.stringify({ deleted: o.id }));
        }
        if ((b as unknown as { revert?: boolean }).revert && o.original) {
          Object.assign(o, {
            choice: { ...o.choice!, values: { ...o.choice!.values, width: 720 } },
            quantity: o.original.quantity,
            sizeMm: o.original.sizeMm,
            price: o.original.price,
            edited: '2026-12-04 12:40:00 · Aziz · asl holatga qaytarildi',
            canRevert: undefined,
          });
          return new Response(JSON.stringify({ order: o }));
        }
        const toWorkshop = b!.status === 'Ishlab chiqarishga berildi' && o.status !== b!.status;
        if (toWorkshop && workshopDown)
          return new Response(JSON.stringify({ error: { code: 'workshop_failed' } }), {
            status: 502,
          });
        Object.assign(o, b!.status ? { status: b!.status } : {}, { manager: me.name });
        if (b!.managerNote !== undefined) o.managerNote = b!.managerNote;
        if (b!.assignee !== undefined) o.assignee = b!.assignee;
        return new Response(
          JSON.stringify({ order: o, ...(toWorkshop ? { workshop: 'sent' } : {}) }),
        );
      }
      // D-54: an operator gets only their own applications
      if (me.role === 'operator')
        return new Response(
          JSON.stringify({
            orders: orders.filter((o) => o.assignee === me.login),
            sheetUrl: null,
            people: [],
          }),
        );
      // ADR-037 update: the sheet's link only for the admin
      return new Response(
        JSON.stringify({
          orders,
          sheetUrl: me.role === 'admin' ? 'https://docs.google.com/x' : null,
          people: PEOPLE,
        }),
      );
    }
    const body = init.body
      ? (JSON.parse(String(init.body)) as { list: unknown; catalog?: CatalogExtension })
      : undefined;
    calls.push({ url, method: String(init.method), headers, body });
    if (!signedIn)
      return new Response(JSON.stringify({ error: { code: 'unauthorized' } }), { status: 401 });
    if (me.role === 'operator')
      return new Response(JSON.stringify({ error: { code: 'forbidden' } }), { status: 403 });
    if (init.method === 'PUT') {
      if (body!.catalog)
        catalog = {
          materials: body!.catalog.materials.map((m, i) => ({ ...m, id: m.id ?? `x_m${i + 1}` })),
          hardware: body!.catalog.hardware.map((h, i) => ({
            ...h,
            id: h.id ?? `x_h${i + 1}`,
            brandKey: h.brandKey ?? `x_${h.brand.toLowerCase()}`,
          })),
        };
      saved = { list: { ...(body!.list as object), demo: false }, updatedAt: '2026-11-23 14:05' };
      return new Response(JSON.stringify({ ok: true, ...saved, catalog }));
    }
    return new Response(
      JSON.stringify({ ...(saved ?? { list: priceListDemo, updatedAt: null }), catalog }),
    );
  }) as unknown as typeof fetch;
  return {
    calls,
    impl,
    setWorkshopDown: (down: boolean) => {
      workshopDown = down;
    },
  };
}

const order = (
  id: string,
  createdAt: string,
  ref: number,
  x: Partial<OrderRow> = {},
): OrderRow => ({
  ref,
  id,
  createdAt,
  status: 'Yangi',
  firstName: 'Aziza',
  lastName: '',
  phone: '+998 90 123 45 67',
  product: 'Shkaf',
  sizeMm: '1500 × 2100 × 600',
  corpus: 'Oq',
  door: 'Oq',
  sections: '2 ta qism',
  kiosk: '',
  telegram: 'sent',
  managerNote: '',
  manager: '',
  assignee: '',
  price: null,
  priceList: '',
  orderId: id,
  orderItem: '1/1',
  quantity: 1,
  ...x,
});

/** D-47: the page opens on "Bosh sahifa"; the catalogue sections have "Saqlash" */
const openCatalog = async () => {
  fireEvent.click(await screen.findByTestId('mgr-tab-materials'));
  await screen.findByTestId('mgr-save');
};

const login = async (password: string, name = 'aziz') => {
  fireEvent.change(await screen.findByTestId('mgr-login'), { target: { value: name } });
  fireEvent.change(screen.getByTestId('mgr-password'), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: 'Kirish' }));
};

describe('D-19 manager price page', () => {
  it('D-38 a wrong password stays on the sign-in form', async () => {
    const api = fakeManagerApi();
    render(
      <ThemeProvider>
        <ManagerPage fetchImpl={api.impl} />
      </ThemeProvider>,
    );
    await login('wrong-pass');
    expect((await screen.findByRole('alert')).textContent).toContain("Login yoki parol noto'g'ri");
    expect(screen.queryByTestId('mgr-save')).toBeNull();
  });

  it('founder 2026-12-01: light / dark on the sign-in card and in the sidebar, kept on the device', async () => {
    window.localStorage.removeItem(THEME_STORAGE_KEY);
    const api = fakeManagerApi();
    render(
      <ThemeProvider fallback="light">
        <ManagerPage fetchImpl={api.impl} />
      </ThemeProvider>,
    );
    // light by default, as the website
    expect(document.documentElement.dataset.theme).toBe('light');
    fireEvent.click(await screen.findByTestId('mgr-theme-dark'));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(screen.getByTestId('mgr-theme-dark').getAttribute('aria-pressed')).toBe('true');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    await login('aziz-pass-1');
    await screen.findByTestId('mgr-user');
    expect(screen.getByTestId('mgr-theme').closest('.mgr-brand')).toBeTruthy();
    fireEvent.click(screen.getByTestId('mgr-theme-light'));
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
    window.localStorage.removeItem(THEME_STORAGE_KEY);
  });

  it('founder 2026-12-30: the way to the configurator is at the bottom, no test link in the menu', async () => {
    const api = fakeManagerApi();
    render(
      <ThemeProvider>
        <ManagerPage fetchImpl={api.impl} />
      </ThemeProvider>,
    );
    await login('aziz-pass-1');
    const bottom = await screen.findByTestId('mgr-user');
    const link = screen.getByTestId('mgr-open-site');
    expect(link.getAttribute('href')).toBe('/');
    expect(bottom.contains(link)).toBe(true);
    expect(document.querySelector('a[href*="sinov"]')).toBeNull();
  });

  it('materials: the back panel (HDF) and added boards only; a sheet price and 1C code are saved', async () => {
    const api = fakeManagerApi();
    render(
      <ThemeProvider>
        <ManagerPage fetchImpl={api.impl} />
      </ThemeProvider>,
    );
    await login('aziz-pass-1');
    await openCatalog();
    expect(screen.getByTestId('mgr-updated').textContent).toContain('hali saqlanmagan');
    // D-35: the demo decors are gone; the built-in back panel (HDF) stays; a row opens its card
    expect(screen.queryByTestId('mgr-material-row-egger_h3860_st9_16')).toBeNull();
    // 2026-12-30: a board only B2B's own furniture offers is priced here too, and says so
    expect(screen.getByTestId('mgr-material-row-egger_u727_st9_16').textContent).toContain('B2B');
    // founder 2026-12-01: a collection's decors are its boards (to link to 1C)
    expect(screen.getByTestId('mgr-material-row-ldsp_white_16').textContent).toContain(
      'Белый шагрень',
    );
    fireEvent.click(screen.getByTestId('mgr-material-row-hdf_white_3'));
    const card = screen.getByTestId('mgr-material-card');
    expect(card.textContent).toContain('Asosiy katalog');
    fireEvent.change(screen.getByTestId('mgr-sheet-hdf_white_3'), {
      target: { value: '579600' },
    });
    fireEvent.change(screen.getByTestId('mgr-erp-hdf_white_3'), { target: { value: 'LD-0001' } });
    fireEvent.change(screen.getByTestId('mgr-edge-price'), { target: { value: '4200' } });
    expect(screen.getByTestId('mgr-updated').textContent).toContain('Saqlanmagan');
    fireEvent.click(screen.getByTestId('mgr-save'));
    await waitFor(() =>
      expect(screen.getByTestId('mgr-updated').textContent).toContain('2026-11-23 14:05'),
    );
    const put = api.calls.find((c) => c.method === 'PUT')!;
    expect(put.url).toBe('/api/manager');
    // D-38: no secret in the request: the session is an HttpOnly cookie
    expect(JSON.stringify(put.headers)).not.toMatch(/pin|pass/i);
    const list = (put.body as { list: Record<string, unknown> }).list as {
      edgePerM: number;
      erpCodes: Record<string, string>;
      boardSheets: Record<string, { price: number; lengthMm: number; widthMm: number }>;
    };
    expect(list.boardSheets.hdf_white_3).toEqual({
      price: 579600,
      lengthMm: 2800,
      widthMm: 2070,
    });
    expect(list.erpCodes.hdf_white_3).toBe('LD-0001');
    expect(list.edgePerM).toBe(4200);
  });

  it('ADR-025: the MODEST Kashemir boards are listed; their 1C code and 4.57 sheet are saved', async () => {
    const api = fakeManagerApi();
    render(
      <ThemeProvider>
        <ManagerPage fetchImpl={api.impl} />
      </ThemeProvider>,
    );
    await login('aziz-pass-1');
    await openCatalog();
    expect(screen.getByTestId('mgr-material-row-ldsp_kashemir_5981_16').textContent).toContain(
      'Кашемир',
    );
    // user 2026-12-23: one Kashemir only; no boards of desks that are not sold yet
    expect(screen.queryByTestId('mgr-material-row-ldsp_kashemir_01901_16')).toBeNull();
    expect(screen.queryByTestId('mgr-material-row-top_walnut_carini_19')).toBeNull();
    expect(screen.getByTestId('mgr-material-row-egger_u963_st9_16')).toBeTruthy();
    // founder 2026-12-25: walnut H3710 is no longer offered
    expect(screen.queryByTestId('mgr-material-row-egger_h3710_st12_16')).toBeNull();
    fireEvent.click(screen.getByTestId('mgr-material-row-ldsp_kashemir_5981_16'));
    const card = screen.getByTestId('mgr-material-card');
    expect(card.textContent).toContain('Oila modellari (Bazis)');
    fireEvent.change(screen.getByTestId('mgr-erp-ldsp_kashemir_5981_16'), {
      target: { value: 'LD-5981' },
    });
    fireEvent.change(screen.getByTestId('mgr-sheet-ldsp_kashemir_5981_16'), {
      target: { value: '450000' },
    });
    fireEvent.change(within(card).getByLabelText('List uzunligi'), { target: { value: '2500' } });
    fireEvent.change(within(card).getByLabelText('List eni'), { target: { value: '1830' } });
    fireEvent.click(screen.getByTestId('mgr-save'));
    await waitFor(() => expect(api.calls.some((c) => c.method === 'PUT')).toBe(true));
    const list = (
      api.calls.find((c) => c.method === 'PUT')!.body as { list: Record<string, unknown> }
    ).list as {
      erpCodes: Record<string, string>;
      boardSheets: Record<string, { price: number; lengthMm: number; widthMm: number }>;
    };
    expect(list.erpCodes.ldsp_kashemir_5981_16).toBe('LD-5981');
    expect(list.boardSheets.ldsp_kashemir_5981_16).toEqual({
      price: 450000,
      lengthMm: 2500,
      widthMm: 1830,
    });
  });

  it("founder 2026-12-01: the daily 1C refresh's report on top of the page", async () => {
    const sync = {
      at: '2026-12-02 06:00',
      updated: 12,
      notFound: ['handle_rim_160'],
      noPrice: [],
      currency: [],
    };
    const api = fakeManagerApi({
      list: { ...priceListDemo, demo: false, erpSync: sync },
      updatedAt: '2026-12-02 06:00',
    });
    render(
      <ThemeProvider>
        <ManagerPage fetchImpl={api.impl} />
      </ThemeProvider>,
    );
    await login('aziz-pass-1');
    await openCatalog();
    expect(screen.getByTestId('mgr-erp-sync').textContent).toBe(
      '1C avtomatik (2026-12-02 06:00): 12 ta narx · 1 ta artikul topilmadi',
    );
    cleanup();
    const down = fakeManagerApi({
      list: { ...priceListDemo, demo: false, erpSync: { ...sync, updated: 0, failed: true } },
      updatedAt: '2026-12-01 10:00',
    });
    render(
      <ThemeProvider>
        <ManagerPage fetchImpl={down.impl} />
      </ThemeProvider>,
    );
    await login('aziz-pass-1');
    await openCatalog();
    expect(screen.getByTestId('mgr-erp-sync').textContent).toContain('1C javob bermadi');
  });

  it('labour and assembly are services; the profit % and services change the price', async () => {
    const api = fakeManagerApi();
    render(
      <ThemeProvider>
        <ManagerPage fetchImpl={api.impl} />
      </ThemeProvider>,
    );
    await login('aziz-pass-1');
    await openCatalog();
    fireEvent.click(screen.getByTestId('mgr-tab-profit'));
    const total = () =>
      Number(screen.getByTestId('mgr-total-modest-wardrobe').textContent?.replace(/\D/g, ''));
    const t0 = total();
    // D-48: the sheets of each board (raskroy) and the LESTER models of dafna.uz
    expect(screen.getByTestId('mgr-sheets-modest-wardrobe').textContent).toMatch(/\d+ list/);
    expect(screen.getByTestId('mgr-lester-stol').textContent).toContain('1 706 000');
    // D-56: boards always by the whole sheets of the raskroy - no m² switch, no waste %
    expect(screen.queryByTestId('mgr-billing-area')).toBeNull();
    expect(screen.queryByTestId('mgr-waste')).toBeNull();
    expect(screen.getByTestId('mgr-billing').textContent).toContain(
      'ketgan butun listlar soni × list narxi',
    );
    fireEvent.change(screen.getByTestId('mgr-markup'), { target: { value: '40' } });
    const t1 = total();
    expect(t1).toBeGreaterThan(t0);
    // the demo labour per m² became a service; edge banding per metre and assembly per m² wait
    fireEvent.click(screen.getByTestId('mgr-tab-services'));
    const names = () =>
      [...document.querySelectorAll('[data-testid^="mgr-service-name-"]')].map(
        (x) => (x as HTMLInputElement).value,
      );
    // D-29: Rover per m², the oval edge by hand
    expect(names()).toEqual([
      'Ish haqi (kesish, ishlov berish)',
      'Kromkalash',
      "Yig'ish",
      'Rover (CNC ishlov)',
      'Ovalniy kromka',
    ]);
    const basis = (i: number) =>
      (screen.getByTestId(`mgr-service-basis-${i}`) as HTMLSelectElement).value;
    expect([0, 1, 2, 3, 4].map(basis)).toEqual(['m2', 'edge_m', 'm2', 'm2', 'manual_m']);
    fireEvent.change(screen.getByTestId('mgr-service-price-1'), { target: { value: '1500' } });
    fireEvent.change(screen.getByTestId('mgr-service-price-2'), { target: { value: '20000' } });
    fireEvent.click(screen.getByTestId('mgr-tab-profit'));
    expect(total()).toBeGreaterThan(t1);
    // B2B's markup: another field, the site's price stays
    const site = total();
    fireEvent.change(screen.getByTestId('mgr-b2b-markup'), { target: { value: '30' } });
    expect(total()).toBe(site);
    fireEvent.click(screen.getByTestId('mgr-save'));
    await waitFor(() => expect(screen.getByTestId('mgr-save').textContent).toBe('Saqlandi'));
    const list = (api.calls.find((c) => c.method === 'PUT')!.body as { list: PriceListLike }).list;
    expect(list.markupPct).toBe(40);
    expect(list.b2bMarkupPct).toBe(30);
    // D-56: the server bills by the whole sheets whatever the page sends
    expect(list.boardBilling).not.toBe('area');
    expect(list.laborPerM2).toBe(0); // the labour lives in the services now (same price)
    expect(list.services.map((s) => [s.name, s.basis, s.price])).toEqual([
      ['Ish haqi (kesish, ishlov berish)', 'm2', priceListDemo.laborPerM2],
      ['Kromkalash', 'edge_m', 1500],
      ["Yig'ish", 'm2', 20000],
      ['Rover (CNC ishlov)', 'm2', 0],
      ['Ovalniy kromka', 'manual_m', 0],
    ]);
  });
});

interface PriceListLike {
  markupPct: number;
  b2bMarkupPct?: number;
  boardBilling?: string;
  laborPerM2: number;
  services: { name: string; basis: string; price: number }[];
}

describe('D-20 manager adds materials, hardware and services', () => {
  it('a new board (all its data) and a new hinge become kiosk options with price rows', async () => {
    const api = fakeManagerApi();
    render(
      <ThemeProvider>
        <ManagerPage fetchImpl={api.impl} />
      </ThemeProvider>,
    );
    await login('aziz-pass-1');
    await openCatalog();
    // a board 1C does not have: its form
    fireEvent.click(screen.getByTestId('mgr-material-manual'));
    fireEvent.click(screen.getByTestId('out-add'));
    fireEvent.click(screen.getByTestId('out-pick-board'));
    fireEvent.change(screen.getByTestId('out-name'), {
      target: { value: 'Дуб Гладстоун табак' },
    });
    fireEvent.click(screen.getByTestId('out-done'));
    // a hinge
    fireEvent.click(screen.getByTestId('mgr-tab-hardware'));
    // D-33: a new item is found in 1C by the page's search; one 1C does not have is added by hand
    fireEvent.click(screen.getByTestId('mgr-hw-manual'));
    fireEvent.click(screen.getByTestId('out-add'));
    fireEvent.click(screen.getByTestId('out-pick-fitting'));
    fireEvent.change(screen.getByTestId('out-type'), { target: { value: 'hinge' } });
    fireEvent.change(screen.getByTestId('out-brand'), { target: { value: 'Blum' } });
    fireEvent.change(screen.getByTestId('out-model'), {
      target: { value: 'Clip Top Blumotion' },
    });
    fireEvent.click(screen.getByTestId('out-done'));
    fireEvent.click(screen.getByTestId('mgr-save'));
    await waitFor(() => expect(screen.getByTestId('mgr-save').textContent).toBe('Saqlandi'));
    const put = api.calls.find((c) => c.method === 'PUT')!.body as { catalog: CatalogExtension };
    expect(put.catalog.materials[0]).toMatchObject({
      name: 'Дуб Гладстоун табак',
      kind: 'ldsp',
      thicknessMm: 16,
      grain: true,
      moistureResistant: false,
      usage: ['corpus', 'door'],
    });
    expect(put.catalog.materials[0]!.id).toBeUndefined(); // the server assigns ids
    // the saved catalog is applied: the kiosk templates offer the new board and brand
    const opts = (key: string) =>
      wardrobeTemplate.parameters.find((p) => p.key === key)?.options ?? [];
    expect(opts('corpusMaterial')).toContain('x_m1');
    expect(opts('hingeBrand')).toContain('x_blum');
    // the hinge now has its price and 1C code row
    fireEvent.click(screen.getByTestId('mgr-tab-hardware'));
    expect(screen.getByTestId('mgr-hw-x_h1')).toBeTruthy();
    expect(screen.getByTestId('mgr-erp-x_h1')).toBeTruthy();
    // the board's card has its price fields now
    fireEvent.click(screen.getByTestId('mgr-tab-materials'));
    fireEvent.click(screen.getByTestId('mgr-material-row-x_m1'));
    expect(screen.getByTestId('mgr-sheet-x_m1')).toBeTruthy();
    expect(screen.getByTestId('mgr-erp-x_m1')).toBeTruthy();
  });
});

describe('D-21 unsaved new materials', () => {
  it('a new board shows its price and can be dropped before saving', async () => {
    const api = fakeManagerApi();
    render(
      <ThemeProvider>
        <ManagerPage fetchImpl={api.impl} />
      </ThemeProvider>,
    );
    await login('aziz-pass-1');
    await openCatalog();
    const blanks = () => document.querySelectorAll('[data-testid^="mgr-material-row-new-"]').length;
    fireEvent.click(screen.getByTestId('mgr-material-manual'));
    fireEvent.click(screen.getByTestId('out-add'));
    fireEvent.click(screen.getByTestId('out-pick-board'));
    fireEvent.change(screen.getByTestId('out-name'), { target: { value: 'Xitoy' } });
    fireEvent.change(screen.getByTestId('out-cost'), { target: { value: '300000' } });
    fireEvent.click(screen.getByTestId('out-done'));
    fireEvent.change(screen.getByTestId('out-price-new'), { target: { value: '310000' } });
    // its card on "Materiallar": the price is typed on "Tashqi tovarlar" only
    fireEvent.click(screen.getByTestId('out-edit-new'));
    expect(blanks()).toBe(1);
    const price = screen.getByTestId('mgr-sheet-new') as HTMLInputElement;
    expect(price.value).toBe('310000');
    expect(price.readOnly).toBe(true);
    expect(screen.getByTestId('mgr-material-row-new-0').textContent).toContain('310 000');
    fireEvent.click(screen.getByTestId('mgr-material-drop'));
    expect(blanks()).toBe(0);
  });
});

describe('D-47 "Bosh sahifa" and "Buyurtmalar"', () => {
  it('the page statuses are the sheet statuses', () => {
    expect([...ORDER_STATUSES]).toEqual([...LEAD_STATUSES]);
  });

  it('home counts the applications of today; a row opens it; a new status is saved with a note', async () => {
    const api = fakeManagerApi();
    render(
      <ThemeProvider>
        <ManagerPage fetchImpl={api.impl} />
      </ThemeProvider>,
    );
    await login('aziz-pass-1');
    await screen.findByTestId('mgr-home');
    // no catalogue "Saqlash" on the home page
    expect(screen.queryByTestId('mgr-save')).toBeNull();
    await waitFor(() =>
      expect(screen.getByTestId('home-stat-today').querySelector('strong')!.textContent).toBe('1'),
    );
    expect(screen.getByTestId('home-stat-fresh').querySelector('strong')!.textContent).toBe('1');
    expect(screen.getByTestId('home-stat-confirmed').querySelector('strong')!.textContent).toBe(
      '1',
    );

    fireEvent.click(screen.getByTestId('home-row-DFN-251125-AAAA'));
    const drawer = await screen.findByTestId('order-drawer');
    expect(drawer.textContent).toContain('Malika');
    fireEvent.change(screen.getByTestId('order-status'), {
      target: { value: "Qo'ng'iroq qilindi" },
    });
    fireEvent.change(screen.getByTestId('order-note'), { target: { value: "Ertaga o'lchov" } });
    fireEvent.click(screen.getByTestId('order-save'));
    await waitFor(() =>
      expect(screen.getByTestId('orders-row-DFN-251125-AAAA').textContent).toContain(
        "Qo'ng'iroq qilindi",
      ),
    );
    expect(screen.getByTestId('order-drawer').textContent).toContain('Oxirgi o‘zgartirganAziz');
    const post = api.calls.find((c) => c.url === '/api/orders' && c.method === 'POST')!;
    expect(post.body).toEqual({
      ref: 3,
      id: 'DFN-251125-AAAA',
      status: "Qo'ng'iroq qilindi",
      managerNote: "Ertaga o'lchov",
    });
  });

  it('tabs count by status; search and the source filter narrow the list', async () => {
    const api = fakeManagerApi();
    render(
      <ThemeProvider>
        <ManagerPage fetchImpl={api.impl} />
      </ThemeProvider>,
    );
    await login('aziz-pass-1');
    fireEvent.click(await screen.findByTestId('mgr-tab-orders'));
    await screen.findByTestId('orders-row-DFN-251101-BBBB');
    expect(screen.getByTestId('orders-tab-all').textContent).toBe('Hammasi2');
    expect(screen.getByTestId('orders-tab-2').textContent).toBe('Tasdiqlandi1');
    // ADR-037 update: a manager has no link to the sheet
    expect(screen.queryByTestId('orders-sheet')).toBeNull();
    fireEvent.click(screen.getByTestId('orders-tab-2'));
    expect(screen.queryByTestId('orders-row-DFN-251125-AAAA')).toBeNull();
    fireEvent.click(screen.getByTestId('orders-tab-all'));
    fireEvent.change(screen.getByTestId('orders-search'), { target: { value: 'malika' } });
    expect(screen.queryByTestId('orders-row-DFN-251101-BBBB')).toBeNull();
    expect(screen.getByTestId('orders-row-DFN-251125-AAAA')).toBeTruthy();
    fireEvent.change(screen.getByTestId('orders-search'), { target: { value: '' } });
    fireEvent.change(screen.getByTestId('orders-source'), { target: { value: 'kiosk' } });
    expect(screen.queryByTestId('orders-row-DFN-251125-AAAA')).toBeNull();
    expect(screen.getByTestId('orders-range').textContent).toContain('1–1 / 1');
  });
});

describe('founder 2026-12-03: the price the customer saw and the hand-off to the workshop', () => {
  const openOrders = async () => {
    const api = fakeManagerApi();
    render(
      <ThemeProvider>
        <ManagerPage fetchImpl={api.impl} />
      </ThemeProvider>,
    );
    await login('aziz-pass-1');
    fireEvent.click(await screen.findByTestId('mgr-tab-orders'));
    await screen.findByTestId('orders-row-DFN-251101-BBBB');
    return api;
  };
  const toProduction = () =>
    fireEvent.change(screen.getByTestId('order-status'), {
      target: { value: 'Ishlab chiqarishga berildi' },
    });

  it('the list and the drawer show the price ("—" for an application from before)', async () => {
    await openOrders();
    expect(screen.getByTestId('orders-price-DFN-251125-AAAA').textContent).toBe('1 438 000');
    expect(screen.getByTestId('orders-price-DFN-251101-BBBB').textContent).toBe('—');
    fireEvent.click(screen.getByTestId('orders-row-DFN-251125-AAAA'));
    expect(screen.getByTestId('order-drawer').textContent).toContain("Narx1 438 000 so'm");
  });

  it('"Ishlab chiqarishga berildi" says the files go to the workshop, then that they went', async () => {
    const api = await openOrders();
    fireEvent.click(screen.getByTestId('orders-row-DFN-251101-BBBB'));
    expect(screen.queryByTestId('order-workshop-hint')).toBeNull();
    toProduction();
    expect(screen.getByTestId('order-workshop-hint').textContent).toContain('sexga');
    expect(screen.getByTestId('order-save').textContent).toBe('Sexga topshirish');
    fireEvent.click(screen.getByTestId('order-save'));
    await screen.findByText('Sexga yuborildi: PDF va GibLab');
    expect(screen.queryByTestId('order-workshop-hint')).toBeNull();
    expect(screen.getByTestId('orders-row-DFN-251101-BBBB').textContent).toContain(
      'Ishlab chiqarishga berildi',
    );
    const post = api.calls.find((c) => c.url === '/api/orders' && c.method === 'POST')!;
    expect(post.body).toEqual({
      ref: 2,
      id: 'DFN-251101-BBBB',
      status: 'Ishlab chiqarishga berildi',
    });
  });

  it('a failed send: the reason is shown and the status stays', async () => {
    const api = await openOrders();
    api.setWorkshopDown(true);
    fireEvent.click(screen.getByTestId('orders-row-DFN-251101-BBBB'));
    toProduction();
    fireEvent.click(screen.getByTestId('order-save'));
    expect((await screen.findByRole('alert')).textContent).toContain("Sexga yuborib bo'lmadi");
    expect(screen.getByTestId('orders-row-DFN-251101-BBBB').textContent).toContain('Tasdiqlandi');
  });
});

describe('ADR-026 update: the office changes the product agreed on the phone', () => {
  const open = async (id: string) => {
    const api = fakeManagerApi();
    render(
      <ThemeProvider>
        <ManagerPage fetchImpl={api.impl} />
      </ThemeProvider>,
    );
    await login('aziz-pass-1');
    fireEvent.click(await screen.findByTestId('mgr-tab-orders'));
    fireEvent.click(await screen.findByTestId(`orders-row-${id}`));
    return api;
  };

  it("a collection model's choices: what the site sells, saved and priced again", async () => {
    const api = await open('DFN-251125-AAAA');
    fireEvent.click(screen.getByTestId('order-edit-open'));
    const width = screen.getByTestId('order-edit-width') as HTMLSelectElement;
    // what the site sells (founder 2026-12-04), the size it was sold in first
    expect([...width.options].map((o) => o.value)).toEqual([
      '720',
      '500',
      '600',
      '700',
      '800',
      '900',
      '1000',
    ]);
    expect(screen.getByTestId('order-edit-shelves')).toBeTruthy();
    expect(screen.queryByTestId('order-edit-drawers')).toBeNull();
    fireEvent.click(screen.getByTestId('order-edit-decor'));
    expect(screen.getAllByTestId(/^order-edit-decor-/).length).toBeGreaterThan(1);
    fireEvent.click(screen.getByTestId('colour-done'));
    expect((screen.getByTestId('order-edit-save') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(width, { target: { value: '800' } });
    fireEvent.change(screen.getByTestId('order-edit-quantity'), { target: { value: '2' } });
    // the new price before saving (the office tells the customer)
    expect(screen.getByTestId('order-edit-preview').textContent).toContain("1 438 000 so'm");
    await waitFor(() =>
      expect(screen.getByTestId('order-edit-new-price').textContent).toBe(
        "2 × 800 000 = 1 600 000 so'm",
      ),
    );
    expect(screen.getByTestId('order-edit-preview').textContent).toContain('800 × 350 × 1800');
    expect(
      api.calls.filter((c) => c.method === 'POST' && JSON.stringify(c.body).includes('preview')),
    ).toHaveLength(1);
    fireEvent.click(screen.getByTestId('order-edit-save'));
    expect((await screen.findByTestId('order-edit-done')).textContent).toContain(
      "2 × 800 000 = 1 600 000 so'm",
    );
    const post = api.calls.filter((c) => c.url === '/api/orders' && c.method === 'POST').at(-1)!;
    expect(post.body).toEqual({
      ref: 3,
      id: 'DFN-251125-AAAA',
      edit: {
        values: {
          width: 800,
          depth: 350,
          height: 1800,
          shelves: 4,
          decor: 'ldsp_kashemir_5981_16',
        },
        quantity: 2,
      },
    });
    const drawer = screen.getByTestId('order-drawer').textContent;
    expect(drawer).toContain("Mahsulot o'zgartirildi2026-12-04 12:30:00 · Aziz");
    expect(drawer).toContain('Mijoz yuborgan');
    expect(drawer).toContain("1 438 000 so'm");
  });

  it('back to what the customer sent, after one more question', async () => {
    const api = await open('DFN-251125-AAAA');
    expect(screen.queryByTestId('order-revert-open')).toBeNull();
    fireEvent.click(screen.getByTestId('order-edit-open'));
    fireEvent.change(screen.getByTestId('order-edit-width'), { target: { value: '800' } });
    fireEvent.click(screen.getByTestId('order-edit-save'));
    await screen.findByTestId('order-edit-done');
    fireEvent.click(screen.getByTestId('order-revert-open'));
    expect(screen.getByTestId('order-revert').textContent).toContain("1 438 000 so'm");
    fireEvent.click(screen.getByTestId('order-revert-confirm'));
    await screen.findByTestId('order-revert-done');
    expect(screen.queryByTestId('order-revert-open')).toBeNull();
    expect(screen.getByTestId('order-drawer').textContent).toContain("Narx1 438 000 so'm");
    const post = api.calls.filter((c) => c.method === 'POST').at(-1)!;
    expect(post.body).toEqual({ ref: 3, id: 'DFN-251125-AAAA', revert: true });
  });

  it('ADR-037: only the admin deletes an application, after one more question', async () => {
    await open('DFN-251125-AAAA');
    // a manager: no delete
    expect(screen.queryByTestId('order-delete-open')).toBeNull();
  });

  it('ADR-037: the admin deletes a test application; the list is loaded again', async () => {
    const api = fakeManagerApi();
    render(
      <ThemeProvider>
        <ManagerPage fetchImpl={api.impl} />
      </ThemeProvider>,
    );
    await login('sardor-pass-1', 'sardor');
    fireEvent.click(await screen.findByTestId('mgr-tab-orders'));
    fireEvent.click(await screen.findByTestId('orders-row-DFN-251125-AAAA'));
    // the admin alone opens the Google Sheet
    expect(screen.getByTestId('orders-sheet').getAttribute('href')).toBe(
      'https://docs.google.com/x',
    );
    fireEvent.click(screen.getByTestId('order-delete-open'));
    expect(screen.getByTestId('order-delete').textContent).toContain('DFN-251125-AAAA');
    // nothing is sent before the second click
    expect(api.calls.some((c) => c.method === 'POST' && c.url === '/api/orders')).toBe(false);
    fireEvent.click(screen.getByTestId('order-delete-confirm'));
    await waitFor(() => expect(screen.queryByTestId('order-drawer')).toBeNull());
    await waitFor(() => expect(screen.queryByTestId('orders-row-DFN-251125-AAAA')).toBeNull());
    expect(screen.getByTestId('orders-row-DFN-251101-BBBB')).toBeTruthy();
    const post = api.calls.filter((c) => c.method === 'POST' && c.url === '/api/orders').at(-1)!;
    expect(post.body).toEqual({ ref: 3, id: 'DFN-251125-AAAA', delete: true });
  });

  it("the workshop's PDF can be opened before the hand-off", async () => {
    await open('DFN-251101-BBBB');
    expect(screen.getByTestId('order-workshop-pdf').getAttribute('href')).toBe(
      '/api/orders?pdf=DFN-251101-BBBB',
    ); // ADR-035: and the assemblers' card
    expect(screen.getByTestId('order-workshop-assembly').getAttribute('href')).toBe(
      '/api/orders?assembly=DFN-251101-BBBB',
    );
  });

  it('a refused change says why and keeps the editor open', async () => {
    await open('DFN-251125-AAAA');
    fireEvent.click(screen.getByTestId('order-edit-open'));
    fireEvent.change(screen.getByTestId('order-edit-width'), { target: { value: '600' } });
    fireEvent.click(screen.getByTestId('order-edit-save'));
    expect((await screen.findByRole('alert')).textContent).toContain('boshqa o');
    expect(screen.getByTestId('order-edit')).toBeTruthy();
  });

  it('a cancelled application has no change button', async () => {
    await open('DFN-251125-AAAA');
    fireEvent.change(screen.getByTestId('order-status'), { target: { value: 'Bekor qilindi' } });
    fireEvent.click(screen.getByTestId('order-save'));
    await screen.findByText('Jadvalga yozildi');
    expect(screen.queryByTestId('order-edit-open')).toBeNull();
  });

  it('an application without choices (an old model) has no change button', async () => {
    await open('DFN-251101-BBBB');
    expect(screen.queryByTestId('order-edit-open')).toBeNull();
  });
});

describe('D-54 roles: a manager gives applications to operators', () => {
  it("a manager gives an application to an operator in its row; the Mas'ul filter finds it", async () => {
    const api = fakeManagerApi();
    render(
      <ThemeProvider>
        <ManagerPage fetchImpl={api.impl} />
      </ThemeProvider>,
    );
    await login('aziz-pass-1');
    fireEvent.click(await screen.findByTestId('mgr-tab-orders'));
    const select = (await screen.findByTestId(
      'orders-assign-DFN-251125-AAAA',
    )) as HTMLSelectElement;
    expect(select.value).toBe('');
    expect([...select.options].map((o) => o.textContent)).toEqual([
      '— Biriktirilmagan —',
      'Dilnoza',
      'Aziz',
    ]);
    fireEvent.change(screen.getByTestId('orders-who'), { target: { value: 'none' } });
    expect(screen.queryByTestId('orders-row-DFN-251101-BBBB')).toBeNull();
    fireEvent.change(select, { target: { value: 'dilnoza' } });
    await waitFor(() => expect(screen.queryByTestId('orders-row-DFN-251125-AAAA')).toBeNull());
    const post = api.calls.find((c) => c.url === '/api/orders' && c.method === 'POST')!;
    expect(post.body).toEqual({ ref: 3, id: 'DFN-251125-AAAA', assignee: 'dilnoza' });
    fireEvent.change(screen.getByTestId('orders-who'), { target: { value: 'dilnoza' } });
    expect(screen.getByTestId('orders-range').textContent).toContain('1–2 / 2');
    // the drawer gives it too
    fireEvent.click(screen.getByTestId('orders-row-DFN-251101-BBBB'));
    expect((screen.getByTestId('order-assignee') as HTMLSelectElement).value).toBe('dilnoza');
  });

  it('ADR-031: an assistant sees the parts with their prices (typing none), no services, profit % or order price', async () => {
    const api = fakeManagerApi();
    render(
      <ThemeProvider>
        <ManagerPage fetchImpl={api.impl} />
      </ThemeProvider>,
    );
    await login('nodira-pass-1', 'nodira');
    await screen.findByTestId('mgr-home');
    expect(screen.getByTestId('mgr-user').textContent).toContain('Menejer (narxsiz)');
    const tabs = screen.getAllByTestId(/^mgr-tab-/).map((b) => b.dataset.testid);
    expect(tabs).toContain('mgr-tab-materials');
    expect(tabs).toContain('mgr-tab-hardware');
    expect(tabs).not.toContain('mgr-tab-services');
    expect(tabs).not.toContain('mgr-tab-profit');
    expect(tabs).not.toContain('mgr-tab-staff');
    fireEvent.click(screen.getByTestId('mgr-tab-materials'));
    await screen.findByTestId('mgr-edge-band');
    expect((screen.getByTestId('mgr-edge-price') as HTMLInputElement).readOnly).toBe(true);
    expect(screen.getByTestId('mgr-erp-pull')).toBeTruthy();
    fireEvent.click(screen.getByTestId('mgr-tab-orders'));
    await screen.findByTestId('orders-row-DFN-251101-BBBB');
    expect(screen.queryByTestId('orders-price-DFN-251101-BBBB')).toBeNull();
    expect(screen.queryByText("Narx, so'm")).toBeNull();
  });

  it('an operator sees only "Bosh sahifa" and "Buyurtmalar", only their own, never prices', async () => {
    const api = fakeManagerApi();
    render(
      <ThemeProvider>
        <ManagerPage fetchImpl={api.impl} />
      </ThemeProvider>,
    );
    await login('dilnoza-pass-1', 'dilnoza');
    await screen.findByTestId('mgr-home');
    expect(screen.getByTestId('mgr-user').textContent).toContain('Operator');
    expect(screen.getAllByTestId(/^mgr-tab-/).map((b) => b.dataset.testid)).toEqual([
      'mgr-tab-home',
      'mgr-tab-orders',
    ]);
    // the price list is never asked for
    expect(api.calls.some((c) => c.url === '/api/manager')).toBe(false);
    fireEvent.click(screen.getByTestId('mgr-tab-orders'));
    await screen.findByTestId('orders-row-DFN-251101-BBBB');
    expect(screen.queryByTestId('orders-row-DFN-251125-AAAA')).toBeNull();
    expect(screen.queryByTestId('orders-assign-DFN-251101-BBBB')).toBeNull();
    expect(screen.queryByTestId('orders-who')).toBeNull();
    expect(screen.queryByTestId('orders-sheet')).toBeNull();
    expect(screen.queryByTestId('mgr-save')).toBeNull();
    fireEvent.click(screen.getByTestId('orders-row-DFN-251101-BBBB'));
    expect(screen.queryByTestId('order-assignee')).toBeNull();
    fireEvent.change(screen.getByTestId('order-note'), { target: { value: "Qo'ng'iroq qildim" } });
    fireEvent.click(screen.getByTestId('order-save'));
    await screen.findByText('Jadvalga yozildi');
    const post = api.calls.find((c) => c.url === '/api/orders' && c.method === 'POST')!;
    expect(post.body).toEqual({
      ref: 2,
      id: 'DFN-251101-BBBB',
      managerNote: "Qo'ng'iroq qildim",
    });
  });
});

describe('D-19 kiosk price request', () => {
  const input = () => {
    const params = defaultParams(wardrobeTemplate);
    return { template: wardrobeTemplate, params, result: generate(wardrobeTemplate, params) };
  };
  const capture = () => {
    const seen: Call[] = [];
    const impl = (async (url: string, init: RequestInit) => {
      seen.push({
        url,
        method: String(init.method),
        headers: init.headers as Record<string, string>,
        body: JSON.parse(String(init.body)),
      });
      return new Response(
        JSON.stringify({ total: 2571000, currency: 'UZS', demo: false, priceListVersion: 'live' }),
      );
    }) as unknown as typeof fetch;
    return { seen, impl };
  };

  it('a customer sends the product and its params only, no secret (D-38: staff = a cookie)', async () => {
    const { seen, impl } = capture();
    const q = await fetchQuote(input(), undefined, impl);
    expect(q?.total).toBe(2571000);
    expect(Object.keys(seen[0]!.headers)).toEqual(['content-type']);
    expect(Object.keys(seen[0]!.body as object).sort()).toEqual([
      'params',
      'templateId',
      'templateVersion',
    ]);
  });

  it('the server unreachable -> no price (never a made-up one)', async () => {
    const down = (() =>
      Promise.reject(new TypeError('Failed to fetch'))) as unknown as typeof fetch;
    expect(await fetchQuote(input(), undefined, down)).toBeNull();
  });
});

describe('founder 2026-12-01: "Kolleksiyalar" - a collection\'s decors, hardware and sizes', () => {
  it('MODEST: a decor taken out and one added, the hinge replaced, a width added; saved', async () => {
    const api = fakeManagerApi();
    render(
      <ThemeProvider>
        <ManagerPage fetchImpl={api.impl} />
      </ThemeProvider>,
    );
    await login('aziz-pass-1');
    fireEvent.click(await screen.findByTestId('mgr-tab-collections'));
    // folders to enter (founder: "folder uslubida kirgan yaxshi"), one level on the screen
    const path = () => screen.getByRole('navigation', { name: "Papka yo'li" }).textContent;
    const folder = (id: string) => screen.getByTestId(`mgr-folder-${id}`);
    expect(folder('MODEST').textContent).toContain('9 ta model · 4 ta rang');
    expect(screen.queryByTestId('mgr-folder-MODEST-decors')).toBeNull();
    fireEvent.click(folder('MODEST'));
    expect(path()).toBe('KolleksiyalarMODEST');
    expect(screen.queryByTestId('mgr-col-decors')).toBeNull();
    // Materiallar: the models' own four decors, Kashemir first
    fireEvent.click(folder('MODEST-decors'));
    expect(path()).toBe('KolleksiyalarMODESTMateriallar (ranglar)');
    const decors = screen.getByTestId('mgr-col-decors');
    expect(
      [...decors.querySelectorAll('[data-testid^="mgr-col-decor-"]')]
        .map((e) => e.getAttribute('data-testid'))
        .filter((id) => !/pick|add|reset/.test(id ?? '')),
    ).toEqual([
      'mgr-col-decor-ldsp_kashemir_5981_16',
      'mgr-col-decor-ldsp_white_16',
      'mgr-col-decor-ldsp_oak_sonoma_16',
      'mgr-col-decor-egger_u963_st9_16',
    ]);
    // only 16 mm boards can be added (no 22 mm table top)
    const pick = screen.getByTestId('mgr-col-decor-pick') as HTMLSelectElement;
    const offered = [...pick.options].map((o) => o.value);
    expect(offered).toContain('egger_u727_st9_16');
    expect(offered).not.toContain('ldsp_oak_sonoma_light_22');
    expect(offered).not.toContain('ldsp_white_16');
    fireEvent.change(pick, { target: { value: 'egger_u727_st9_16' } });
    fireEvent.click(screen.getByTestId('mgr-col-decor-add'));
    fireEvent.click(
      within(screen.getByTestId('mgr-col-decor-egger_u963_st9_16')).getByRole('button'),
    );
    // back one level (the arrow), into Furnitura: Samet Master 18 mm -> 8 mm; feet stay as drawn
    fireEvent.click(screen.getByTestId('mgr-path-back'));
    expect(folder('MODEST-decors').textContent).toContain("o'zgartirilgan");
    fireEvent.click(folder('MODEST-hardware'));
    fireEvent.change(screen.getByTestId('mgr-col-hw-pick-hinge_samet_master_18'), {
      target: { value: 'hinge_samet_master_8' },
    });
    expect(screen.queryByTestId('mgr-col-hw-pick-foot_bingo_20')).toBeNull();
    expect(screen.getByTestId('mgr-col-hw-foot_bingo_20')).toBeTruthy();
    // the path's "MODEST", then O'lchamlar: a folder per model
    fireEvent.click(screen.getByTestId('mgr-path-1'));
    expect(folder('MODEST-hardware').textContent).toContain('1 ta almashtirilgan');
    fireEvent.click(folder('MODEST-sizes'));
    expect(folder('MODEST-sizes-modest-office').textContent).toContain("240 ta o'lcham");
    expect(screen.queryByTestId('mgr-col-model-modest-office')).toBeNull();
    fireEvent.click(folder('MODEST-sizes-modest-office'));
    expect(path()).toBe("KolleksiyalarMODESTO'lchamlarOfis shkafi MODEST");
    // the office: 65 cm wide added (its range is 50-100 cm); 105 cm is refused
    const input = screen.getByTestId('mgr-col-size-input-modest-office-width');
    fireEvent.change(input, { target: { value: '1050' } });
    expect(
      (screen.getByTestId('mgr-col-size-add-modest-office-width') as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.change(input, { target: { value: '650' } });
    fireEvent.click(screen.getByTestId('mgr-col-size-add-modest-office-width'));
    expect(screen.getByTestId('mgr-col-size-modest-office-width').textContent).toContain('650');
    expect(screen.getByTestId('mgr-col-count-modest-office').textContent).toContain(
      "280 ta o'lcham",
    );
    fireEvent.click(screen.getByTestId('mgr-path-back'));
    expect(folder('MODEST-sizes-modest-office').textContent).toContain("o'zgartirilgan");
    // the first crumb goes back to the collections
    fireEvent.click(screen.getByTestId('mgr-path-0'));
    expect(folder('MODEST').textContent).toContain("o'zgartirilgan");
    fireEvent.click(screen.getByTestId('mgr-save'));
    await waitFor(() => expect(api.calls.some((c) => c.method === 'PUT')).toBe(true));
    const put = api.calls.find((c) => c.method === 'PUT')!.body as { catalog: CatalogExtension };
    expect(put.catalog.collections).toEqual({
      MODEST: {
        decors: [
          'ldsp_kashemir_5981_16',
          'ldsp_white_16',
          'ldsp_oak_sonoma_16',
          'egger_u727_st9_16',
        ],
        hardware: { hinge_samet_master_18: 'hinge_samet_master_8' },
        sizes: { 'modest-office': { width: [500, 600, 650, 700, 800, 900, 1000] } },
      },
    });
  });

  it('user 2026-12-23: the sizes of every cabinet of a collection at once, by product type', async () => {
    const api = fakeManagerApi();
    render(
      <ThemeProvider>
        <ManagerPage fetchImpl={api.impl} />
      </ThemeProvider>,
    );
    await login('aziz-pass-1');
    fireEvent.click(await screen.findByTestId('mgr-tab-collections'));
    const folder = (id: string) => screen.getByTestId(`mgr-folder-${id}`);
    fireEvent.click(folder('MODEST'));
    fireEvent.click(folder('MODEST-sizes'));
    // the models under their product type
    expect(within(screen.getByTestId('mgr-col-type-pedestal')).getAllByRole('button').length).toBe(
      3,
    );
    fireEvent.click(folder('MODEST-sizes-wardrobe'));
    const row = () => screen.getByTestId('mgr-col-size-wardrobe-width');
    const input = screen.getByTestId('mgr-col-size-input-wardrobe-width');
    const add = () => screen.getByTestId('mgr-col-size-add-wardrobe-width') as HTMLButtonElement;
    // centimetres typed for millimetres: said, not added
    fireEvent.change(input, { target: { value: '65' } });
    expect(add().disabled).toBe(true);
    expect(screen.getByTestId('mgr-col-size-why-wardrobe-width').textContent).toContain(
      '65 sm = 650 mm',
    );
    // 650 mm: every cabinet but the combined one (its construction starts at 700)
    fireEvent.change(input, { target: { value: '650' } });
    fireEvent.click(add());
    expect(row().textContent).toContain('650 3/4');
    expect(screen.getByTestId('mgr-col-type-note').textContent).toMatch(
      /3 ta modelga qo'shildi\. Konstruksiyasi ko'tarmaydi: .*\(700–1000\)/,
    );
    // 500 taken off all; then the chip "700 3/4" gives 700 to the one without it
    fireEvent.click(within(row()).getByRole('button', { name: /500 olib tashlash/ }));
    fireEvent.click(within(row()).getByRole('button', { name: /700 qolgan modellarga ham/ }));
    fireEvent.click(screen.getByTestId('mgr-save'));
    await waitFor(() => expect(api.calls.some((c) => c.method === 'PUT')).toBe(true));
    const put = api.calls.find((c) => c.method === 'PUT')!.body as { catalog: CatalogExtension };
    const width = [600, 650, 700, 800, 900, 1000];
    expect(put.catalog.collections!.MODEST!.sizes).toEqual({
      'modest-wardrobe': { width },
      'modest-office': { width },
      'modest-office-open': { width },
      'modest-combined': { width: [700, 800, 900, 1000] },
    });
  });

  it('user 2026-12-23: a size typed without "+" is added by "Saqlash", or refused aloud', async () => {
    const api = fakeManagerApi();
    render(
      <ThemeProvider>
        <ManagerPage fetchImpl={api.impl} />
      </ThemeProvider>,
    );
    await login('aziz-pass-1');
    fireEvent.click(await screen.findByTestId('mgr-tab-collections'));
    for (const id of ['TINARIO', 'TINARIO-sizes', 'TINARIO-sizes-tinario-desk-1'])
      fireEvent.click(screen.getByTestId(`mgr-folder-${id}`));
    const input = screen.getByTestId('mgr-col-size-input-tinario-desk-1-depth');
    const save = () => {
      fireEvent.blur(input);
      fireEvent.click(screen.getByTestId('mgr-save'));
    };
    // out of the range: nothing is saved, the page says why
    fireEvent.change(input, { target: { value: '70' } });
    save();
    expect(screen.getByText(/Saqlanmadi\. Chuqurlik 70: .*70 sm = 700 mm/)).toBeTruthy();
    expect(api.calls.some((c) => c.method === 'PUT')).toBe(false);
    fireEvent.change(input, { target: { value: '700' } });
    save();
    await waitFor(() => expect(api.calls.some((c) => c.method === 'PUT')).toBe(true));
    const put = api.calls.find((c) => c.method === 'PUT')!.body as { catalog: CatalogExtension };
    expect(put.catalog.collections!.TINARIO!.sizes).toEqual({
      'tinario-desk-1': { depth: [680, 700] },
    });
  });
});
