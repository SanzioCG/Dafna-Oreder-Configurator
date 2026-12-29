import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { EMPTY_EXTENSION, applyCatalogExtension, hardwareV1, priceListDemo } from '@dafna/engine';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MemoryCostSettingsStore,
  handleB2b,
  type B2bDeps,
  type B2bErp,
} from '../../server/b2bCost';
import { CachedPrices, MemoryPriceStore } from '../../server/prices';
import { RateLimiter } from '../../server/rateLimit';
import type { StaffUser } from '../../server/staffAuth';
import { priceName } from '../manager/PriceAlerts';
import { ThemeProvider } from '../theme/ThemeProvider';
import { B2bPage } from './B2bPage';
import { DEMO_MARK, DEMO_URL } from './demo';
import type { SiteGoods } from './request';
import { STUDIO_URL } from './studioLink';

// jsdom has no canvas
vi.mock('./pictureFile', () => ({ readPicture: async () => TINY }));
const { TINY, saved } = vi.hoisted(() => ({
  TINY: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDACgcHiMeGSgjISMtKygwPGRBPDc3PHtYXUlkkYCZlo+AjIqgtObDoKrarYqMyP/L2u71////m8H////6/+b9//j/wAALCAACAAIBAREA/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/9oACAEBAAA/AL1f/9k=',
  saved: [] as File[],
}));
vi.mock('./saveFile', () => ({ saveFile: (f: File) => saved.push(f) }));

afterEach(() => {
  cleanup();
  applyCatalogExtension(EMPTY_EXTENSION);
  localStorage.clear();
  saved.length = 0;
});

const KEY = '00000001-0000-0000-0000-000000000000';
const slide = { name: 'Направляющие Blum', unit: 'пара', article: 'B1' };
const erp: B2bErp = {
  search: async () => [{ key: KEY, ...slide }],
  prices: async (keys) =>
    Object.fromEntries(
      keys.map((k) => [k, { ...slide, price: 300_000, currency: 'сум', stock: 12 }]),
    ),
};

let chair = 1_040_000;
const shop: () => Promise<SiteGoods[]> = async () => [
  {
    article: '19452',
    name: 'AIRPORT kutish zonasi skamyasi',
    nameRu: 'Скамья AIRPORT',
    price: 900_000,
    url: 'skamya-airport',
    image: '',
  },
  {
    article: '04552',
    name: 'FLEXION xodimlar kreslosi',
    nameRu: 'Кресло для персонала FLEXION бело-синий',
    price: chair,
    url: 'kreslo-flexion',
    image: '1.webp',
  },
];

/** the page against the real handler; `role` is signed in already */
function open(role: StaffUser['role'], prices = new MemoryPriceStore()) {
  const user = { login: 'x', name: 'Xodim', role };
  const deps: B2bDeps = {
    store: new MemoryCostSettingsStore(),
    prices: new CachedPrices(prices, 0),
    erp,
    siteGoods: shop,
    secret: 'x'.repeat(32),
    fetchImpl: async () => new Response('jpg', { headers: { 'content-type': 'image/jpeg' } }),
    auth: async () => user,
    limiter: new RateLimiter(1000, 60_000),
    now: () => new Date(),
  };
  const asked: string[] = [];
  const fetchImpl = (async (url: string, init: RequestInit = {}) => {
    asked.push(`${init.method ?? 'GET'} ${url}`);
    if (url === '/api/auth') return Response.json({ user });
    if (url.startsWith(STUDIO_URL)) {
      expect(new Headers(init.headers).get('authorization')).toMatch(/^Bearer \d{10}\./);
      if (url.includes('.png')) return new Response('picture');
      return Response.json(
        init.method === 'POST' ? [{ id: 'o1', status: 'waiting' }] : { id: 'o1', status: 'done' },
      );
    }
    return handleB2b(
      new Request(`http://x${url}`, { method: init.method, body: init.body as string }),
      deps,
    );
  }) as typeof fetch;
  render(
    <ThemeProvider fallback="light">
      <B2bPage fetchImpl={fetchImpl} />
    </ThemeProvider>,
  );
  return { deps, asked };
}
const total = () => Number(screen.getByTestId('b2b-total').textContent!.replace(/\D/g, ''));
const shown = () => waitFor(() => expect(total()).toBeGreaterThan(0), { timeout: 5000 });
/** a new request; the window to add things opens by itself */
const start = async (name = 'Sinov mijoz') => {
  fireEvent.click(await screen.findByTestId('b2b-new'));
  fireEvent.change(screen.getByTestId('b2b-name'), { target: { value: name } });
  fireEvent.click(screen.getByTestId('b2b-next'));
};
/** put in the open request, then its own page */
const add = async (model: string) => {
  if (!screen.queryByTestId('b2b-q')) fireEvent.click(await screen.findByTestId('b2b-add'));
  fireEvent.click(screen.getByTestId(`b2b-model-${model}`));
  fireEvent.click(screen.getByTestId('b2b-add-done'));
  const back = screen.queryByTestId('b2b-back');
  if (back) fireEvent.click(back);
  fireEvent.click(screen.getAllByTestId('b2b-line').at(-1)!);
  await shown();
};
const desk = async () => {
  await start();
  await add('modest-workdesk-1');
};
const requestTotal = () =>
  Number(screen.getByTestId('b2b-request-total').textContent!.replace(/\D/g, ''));

describe('ADR-048 the B2B cost page', () => {
  it('a role without money sees no cost and asks for none', async () => {
    const { asked } = open('assistant');
    await screen.findByTestId('b2b-closed');
    expect(asked.some((a) => a.includes('/api/b2b'))).toBe(false);
  });

  it('a size and a quantity change the cost; a size outside the range is not taken', async () => {
    open('manager');
    await desk();
    const before = total();
    expect(screen.getByTestId('b2b-trust').textContent).toContain('sinov narxida');
    fireEvent.change(screen.getByTestId('b2b-width'), { target: { value: '1850' } });
    await waitFor(() => expect(total()).not.toBe(before), { timeout: 5000 });
    expect(screen.getByText(/Standart emas/)).toBeTruthy();
    fireEvent.change(screen.getByTestId('b2b-width'), { target: { value: '5000' } });
    expect(screen.getByRole('alert').textContent).toContain('1000 dan 2000 gacha');
    expect(screen.getByText('1850 × 600 × 750 mm')).toBeTruthy();
    fireEvent.change(screen.getByTestId('b2b-quantity'), { target: { value: '10' } });
    await waitFor(() => expect(screen.getByTestId('b2b-order').textContent).toMatch(/\d/), {
      timeout: 5000,
    });
  });

  it('a request of several pieces, one put together freely with a 1C part', async () => {
    open('manager');
    await screen.findByText("Hali so'rov yo'q");
    await desk();
    const first = total();
    await add('b2b-wardrobe');
    expect(screen.getAllByTestId('b2b-strip-line')).toHaveLength(2);
    // the second line's own cost, and both in the request's
    await waitFor(() => expect(requestTotal()).toBeGreaterThan(first), { timeout: 5000 });
    const plain = total();
    const section = within(screen.getByTestId('b2b-section-1'));
    fireEvent.click(section.getByRole('button', { name: "Tortmalar: ko'paytirish" }));
    await waitFor(() => expect(total()).toBeGreaterThan(plain), { timeout: 5000 });
    const before = total();
    fireEvent.click(await screen.findByTestId('b2b-swap-slide_samet_so_ball'));
    fireEvent.change(screen.getByTestId('b2b-erp-q'), { target: { value: 'Blum' } });
    fireEvent.click(screen.getByRole('button', { name: 'Topish' }));
    fireEvent.click(await screen.findByTestId('b2b-erp-item'));
    await waitFor(() => expect(total()).toBeGreaterThan(before + 200_000), { timeout: 5000 });
    const line = within(screen.getByTestId('b2b-item-line-slide_samet_so_ball'));
    expect(line.getByText('Направляющие Blum')).toBeTruthy();
    // back to ours
    fireEvent.click(line.getByRole('button', { name: /asliga qaytarish/ }));
    await waitFor(() => expect(total()).toBe(before), { timeout: 5000 });
    fireEvent.click(screen.getByTestId('b2b-remove'));
    expect(screen.getAllByTestId('b2b-line')).toHaveLength(1);
  });

  it("the office's own goods: name, photo and price from /manager, nothing typed here", async () => {
    applyCatalogExtension({
      ...EMPTY_EXTENSION,
      goods: [
        {
          id: 'x_g1',
          name: 'Kreslo Xitoy',
          photoUrl: 'https://p.test/1.jpg',
          collections: ['MODEST'],
          visible: true,
        },
        { id: 'x_g2', name: 'Eski lampa', collections: ['MODEST'], visible: false },
      ],
    });
    const prices = new MemoryPriceStore();
    const list = { ...priceListDemo, hardware: { ...priceListDemo.hardware, x_g1: 600_000 } };
    await prices.save(list, '2026-12-30 10:00');
    open('manager', prices);
    await start();
    fireEvent.click(screen.getByRole('button', { name: 'Tashqi tovarlar' }));
    expect(screen.queryByText('Eski lampa')).toBeNull();
    expect(screen.queryByTestId('b2b-goods-typed')).toBeNull();
    expect(screen.getByTestId('b2b-outside-hint').querySelector('a')!.getAttribute('href')).toBe(
      '/manager#tovarlar',
    );
    await waitFor(
      () =>
        expect(screen.getByRole('dialog').textContent!.replace(/\s/g, '')).toContain("600000so'm"),
      { timeout: 5000 },
    );
    fireEvent.click(screen.getByTestId('b2b-outside-x_g1'));
    fireEvent.click(screen.getByTestId('b2b-add-done'));
    fireEvent.click(screen.getByTestId('b2b-line'));
    fireEvent.change(screen.getByTestId('b2b-quantity'), { target: { value: '4' } });
    await waitFor(() => expect(requestTotal()).toBe(2_400_000), { timeout: 5000 });
    expect(screen.queryByTestId('b2b-goods-price')).toBeNull();
    // the office changes the price: the kept request follows
    await prices.save(
      { ...list, hardware: { ...list.hardware, x_g1: 700_000 } },
      '2026-12-30 11:00',
    );
    cleanup();
    open('manager', prices);
    expect((await screen.findByTestId('b2b-line')).textContent).toContain('Kreslo Xitoy');
    await waitFor(() => expect(requestTotal()).toBe(2_800_000), { timeout: 5000 });
    expect(screen.getByRole('heading', { name: 'Sinov mijoz' })).toBeTruthy();
    expect(document.querySelector('.b2b-pic img')!.getAttribute('src')).toBe(
      'https://p.test/1.jpg',
    );
  });

  it("a product of dafna.uz: found by name, at the shop's price of today", async () => {
    chair = 1_040_000;
    open('manager');
    await start();
    fireEvent.click(screen.getByRole('button', { name: 'Tayyor mahsulotlar' }));
    expect(await screen.findAllByTestId('b2b-site-item')).toHaveLength(2);
    fireEvent.change(screen.getByTestId('b2b-q'), { target: { value: 'kreslo siniy' } });
    fireEvent.click(screen.getByTestId('b2b-site-item'));
    fireEvent.click(screen.getByTestId('b2b-add-done'));
    fireEvent.click(screen.getByTestId('b2b-line'));
    await waitFor(() => expect(requestTotal()).toBe(1_040_000), { timeout: 5000 });
    expect(screen.getByText('sayt')).toBeTruthy();
    expect(screen.getByTestId('b2b-site-note').textContent).toContain('tannarx emas');
    // the shop changes its price: the kept request follows
    cleanup();
    chair = 1_200_000;
    open('manager');
    await waitFor(() => expect(requestTotal()).toBe(1_200_000), { timeout: 5000 });
  });

  it('a board is chosen by its name, typed in Latin letters too', async () => {
    open('manager');
    await start();
    await add('b2b-wardrobe');
    fireEvent.click(screen.getByTestId('b2b-body'));
    const all = screen.getAllByTestId(/^b2b-body-/).length;
    fireEvent.change(screen.getByTestId('colour-q'), { target: { value: 'dub' } });
    const found = screen.getAllByTestId(/^b2b-body-/);
    expect(found.length).toBeGreaterThan(0);
    expect(found.length).toBeLessThan(all);
    const other = found.find((b) => b.getAttribute('aria-checked') === 'false')!;
    const name = other.querySelector('.swatch-name')!.textContent!;
    fireEvent.click(other);
    // several may be tried on the furniture beside it, so the window stays
    fireEvent.click(screen.getByTestId('colour-done'));
    expect(screen.queryByTestId('colour-window')).toBeNull();
    expect(screen.getByTestId('b2b-body').textContent).toContain(name);
  });

  it('the colour of one piece goes on the others too, and can be taken back', async () => {
    open('manager');
    await start();
    fireEvent.click(screen.getByTestId('b2b-model-b2b-wardrobe'));
    fireEvent.click(screen.getByTestId('b2b-model-modest-desk'));
    fireEvent.click(screen.getByTestId('b2b-add-done'));
    fireEvent.click(screen.getAllByTestId('b2b-line')[0]!);
    fireEvent.click(screen.getByTestId('b2b-body'));
    fireEvent.change(screen.getByTestId('colour-q'), { target: { value: 'антрацит' } });
    fireEvent.click(screen.getAllByTestId(/^b2b-body-/)[0]!);
    const others = () => screen.getByTestId('colour-others') as HTMLButtonElement;
    fireEvent.click(others());
    // done: nothing more to do, until it is taken back
    expect(others().disabled).toBe(true);
    fireEvent.click(screen.getByTestId('b2b-undo'));
    expect(others().textContent).toBe('Qolgan 1 ta mebelga ham');
    fireEvent.click(others());
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('colour-window')).toBeNull();
    fireEvent.click(screen.getByTestId('b2b-back'));
    expect(screen.getAllByTestId('b2b-line')[1]!.closest('li')!.textContent).toContain('Антрацит');
  });

  it('several things at once with their quantities; the window stays open, nothing is doubled', async () => {
    open('manager');
    await start('Birinchi mijoz');
    fireEvent.click(screen.getByTestId('b2b-model-modest-desk'));
    fireEvent.click(screen.getByTestId('b2b-model-b2b-wardrobe'));
    const window = within(screen.getByRole('dialog'));
    const n = window.getByRole('textbox', { name: 'Garderob shkafi: soni' });
    fireEvent.change(n, { target: { value: '6' } });
    expect(screen.getByTestId('b2b-added').textContent).toBe('2 xil, 7 dona');
    // down to none: out of the request
    fireEvent.click(window.getByRole('button', { name: 'Stol MODEST: bitta kam' }));
    expect(screen.getByTestId('b2b-added').textContent).toBe('1 xil, 6 dona');
    // the price of one is told before it is added
    await waitFor(
      () =>
        expect(screen.getByTestId('b2b-model-modest-desk').parentElement!.textContent).toMatch(
          /\d so'm/,
        ),
      { timeout: 5000 },
    );
    fireEvent.click(screen.getByTestId('b2b-add-done'));
    await waitFor(() => expect(requestTotal()).toBeGreaterThan(0), { timeout: 5000 });
    // a second customer's request leaves the first as it was
    fireEvent.click(screen.getByTestId('b2b-home'));
    await start('Ikkinchi mijoz');
    fireEvent.click(screen.getByTestId('b2b-add-done'));
    expect(screen.queryByTestId('b2b-line')).toBeNull();
    fireEvent.click(screen.getByTestId('b2b-home'));
    const [second, first] = screen.getAllByTestId('b2b-request');
    expect(second!.textContent).toContain('Ikkinchi mijoz');
    expect(first!.textContent).toMatch(/Birinchi mijoz.*1 xil, 6 dona.*so'm/);
  });

  it('one colour for several lines; what cannot have it keeps its own; there is a way back', async () => {
    open('manager');
    await start();
    fireEvent.click(screen.getByTestId('b2b-model-modest-desk'));
    fireEvent.click(screen.getByTestId('b2b-model-b2b-wardrobe'));
    fireEvent.click((await screen.findAllByTestId('b2b-site-item'))[0]!);
    fireEvent.click(screen.getByTestId('b2b-add-done'));
    const rows = () => screen.getAllByTestId('b2b-line').map((b) => b.closest('li')!.textContent);
    expect(rows()[0]).toContain('Кашемир');
    expect(rows()[1]).toContain('Дуб Сонома');
    fireEvent.click(screen.getByTestId('b2b-all'));
    fireEvent.click(screen.getByTestId('b2b-paint'));
    expect(screen.getByText("1 ta tayyor mahsulotning rangi o'zgarmaydi.")).toBeTruthy();
    const kashemir = screen
      .getAllByTestId(/^b2b-colour-/)
      .filter((b) => b.querySelector('.swatch-name')!.textContent === 'Кашемир');
    expect(kashemir).toHaveLength(1);
    expect(kashemir[0]!.closest('.swatch-group')!.textContent).toContain('Hammasiga mos');
    fireEvent.click(kashemir[0]!);
    expect(rows()[1]).toContain('Кашемир');
    fireEvent.click(screen.getByTestId('b2b-undo'));
    expect(rows()[1]).toContain('Дуб Сонома');
  });

  it('the one request kept before there were several is still there', async () => {
    localStorage.setItem(
      'dafna-b2b-request',
      JSON.stringify([
        { id: 'a', kind: 'goods', quantity: 3, name: 'Eski kreslo', price: 5, pick: null },
        { id: 'b', kind: 'site', quantity: 1, templateId: 'modest-desk', templateVersion: '0.0.1' },
      ]),
    );
    open('manager');
    expect((await screen.findByTestId('b2b-line')).textContent).toContain('Eski kreslo');
    // a line of a model changed since is not dropped in silence
    expect(screen.getByTestId('b2b-lost').textContent).toContain('1 ta qator');
  });

  it('from the customer to the agreement: goods with furniture, a picture, a price, an answer', async () => {
    chair = 1_040_000;
    open('manager');
    await start('Kelishuv mijozi');
    fireEvent.click(screen.getByTestId('b2b-model-modest-desk'));
    fireEvent.click(screen.getByTestId('b2b-add-done'));
    // two chairs with every desk, and three desks
    fireEvent.click(screen.getByTestId('b2b-attach'));
    fireEvent.click((await screen.findAllByTestId('b2b-site-item'))[1]!);
    const window_ = within(screen.getByRole('dialog'));
    fireEvent.click(window_.getByRole('button', { name: /bitta ko'p/ }));
    fireEvent.click(screen.getByTestId('b2b-add-done'));
    fireEvent.click(screen.getByRole('button', { name: "Stol MODEST: bitta ko'p" }));
    fireEvent.click(screen.getByRole('button', { name: "Stol MODEST: bitta ko'p" }));
    const rows = screen.getAllByTestId('b2b-line');
    expect(rows[1]!.closest('li')!.textContent).toContain('jami 6 dona');

    fireEvent.click(screen.getByTestId('b2b-next'));
    expect(screen.getByTestId('b2b-missing').textContent).toContain('1 ta mebelning rasmi');
    // asked for here, and it comes back by itself
    fireEvent.click(screen.getByTestId('b2b-draw-all'));
    expect(screen.queryByTestId('b2b-draw-all')).toBeNull();
    await screen.findByText('Rasm tayyor', undefined, { timeout: 5000 });

    fireEvent.click(screen.getByTestId('b2b-next'));
    const give = () => screen.getByTestId<HTMLButtonElement>('b2b-give');
    // no markup of our own invention: nothing is offered before the staff say it
    expect(give().disabled).toBe(true);
    expect(screen.getByTestId('b2b-missing').textContent).toContain('ustama');
    fireEvent.change(screen.getByTestId('b2b-markup'), { target: { value: '25' } });
    await waitFor(() => expect(give().disabled).toBe(false), { timeout: 5000 });
    const sheet = screen.getByTestId('b2b-sheet').textContent!;
    expect(sheet).toContain('Kelishuv mijozi');
    expect(sheet.replace(/\s/g, '')).toContain('6240000');
    expect(sheet).not.toMatch(/tannarx|ustama|%/i);
    fireEvent.click(give());
    await waitFor(() => expect(saved).toHaveLength(1), { timeout: 8000 });
    expect(saved[0]!.name).toBe('Dafna taklif, Kelishuv mijozi, 1-variant.pdf');
    expect(saved[0]!.size).toBeGreaterThan(5000);

    // the customer wants it otherwise: written down, seen while the furniture is changed
    fireEvent.click(screen.getByTestId('b2b-change'));
    fireEvent.change(screen.getByTestId('b2b-feedback'), { target: { value: 'Stol uzunroq' } });
    fireEvent.click(screen.getAllByTestId('b2b-sheet-edit')[0]!);
    expect(screen.getByTestId('b2b-asked').textContent).toContain('Stol uzunroq');
    await waitFor(() => expect(screen.getByTestId('b2b-line-sell')).toBeTruthy(), {
      timeout: 5000,
    });
    fireEvent.click(screen.getByRole('button', { name: '1400' }));
    fireEvent.click(screen.getByTestId('b2b-back'));
    // the new variant starts from the changed furniture, its picture is known to be old
    await waitFor(() => expect(give().disabled).toBe(false), { timeout: 5000 });
    expect(screen.getByTestId('b2b-sheet').textContent).toContain('2-variant');
    expect(screen.getByTestId('b2b-sheet').textContent).toContain('1400 ×');
    expect(screen.getByTestId('b2b-outdated').textContent).toContain('1 ta mebel');
    fireEvent.click(screen.getByText('Rasmlarni yangilash'));
    fireEvent.click(screen.getByTestId('b2b-draw-all'));
    await screen.findByText('Rasm tayyor', undefined, { timeout: 5000 });
    fireEvent.click(screen.getByTestId('b2b-next'));
    expect(screen.queryByTestId('b2b-outdated')).toBeNull();
    fireEvent.click(give());
    await waitFor(() => expect(saved).toHaveLength(2), { timeout: 8000 });
    expect(saved[1]!.name).toContain('2-variant');
    expect(screen.queryByTestId('b2b-asked')).toBeNull();
    // the first one is as it was, and can be given again
    fireEvent.click(screen.getAllByTestId('b2b-variant')[0]!);
    expect(screen.getByTestId('b2b-sheet').textContent).toContain('1200 ×');
    expect(screen.queryByTestId('b2b-sheet-edit')).toBeNull();
    expect(screen.getByTestId<HTMLTextAreaElement>('b2b-feedback').value).toBe('Stol uzunroq');
    fireEvent.click(screen.getAllByTestId('b2b-variant')[1]!);

    fireEvent.click(screen.getByTestId('b2b-agreed'));
    expect(screen.getByTestId('b2b-missing').textContent).toContain('CRM');

    // the agreed paper is kept as it was; more furniture makes another
    fireEvent.click(screen.getByTestId('b2b-stage-furniture'));
    fireEvent.click(screen.getByRole('button', { name: "Stol MODEST: bitta ko'p" }));
    fireEvent.click(screen.getByTestId('b2b-stage-offer'));
    await screen.findByText('3-variant, yangi', undefined, { timeout: 5000 });
    expect(screen.getByTestId('b2b-sheet').textContent!.replace(/\s/g, '')).toContain('6240000');
    fireEvent.click(screen.getByTestId('b2b-home'));
    expect(screen.getByTestId('b2b-request').textContent).toContain('Kelishildi');
  }, 30_000);

  it("the lead manager's markup makes the price; another may be typed for one customer", async () => {
    const store = new MemoryPriceStore();
    await store.save({ ...priceListDemo, demo: false, b2bMarkupPct: 30 }, '2026-12-30 03:00');
    open('manager', store);
    await start();
    fireEvent.click(screen.getByTestId('b2b-model-modest-desk'));
    fireEvent.click(screen.getByTestId('b2b-add-done'));
    fireEvent.click(screen.getByTestId('b2b-stage-offer'));
    const sell = () => Number(screen.getByTestId('b2b-sell').textContent!.replace(/\D/g, ''));
    await waitFor(() => expect(sell()).toBeGreaterThan(0), { timeout: 5000 });
    const usual = sell();
    const field = screen.getByTestId<HTMLInputElement>('b2b-markup');
    expect([field.value, field.placeholder]).toEqual(['', '30']);
    expect(screen.getByTestId<HTMLButtonElement>('b2b-give').disabled).toBe(false);
    // typed figure by figure, in one and the same field
    fireEvent.change(field, { target: { value: '1' } });
    fireEvent.change(field, { target: { value: '10' } });
    expect(screen.getByTestId('b2b-markup')).toBe(field);
    await waitFor(() => expect(sell()).toBeLessThan(usual), { timeout: 5000 });
    expect(screen.getByTestId('b2b-office-markup').textContent).toContain('30%');
    // emptied: the office's again
    fireEvent.change(field, { target: { value: '' } });
    await waitFor(() => expect(sell()).toBe(usual), { timeout: 5000 });
  }, 20_000);

  it('the furniture goes with its goods; nothing about the customer is sent', async () => {
    const bodies: string[] = [];
    const real = JSON.stringify;
    const spy = vi.spyOn(JSON, 'stringify').mockImplementation(((v: unknown, ...r: []) => {
      const text = real(v, ...r);
      if (v && typeof v === 'object' && 'settings' in v && 'lines' in v) bodies.push(text);
      return text;
    }) as typeof JSON.stringify);
    open('manager');
    await start('Maxfiy mijoz');
    fireEvent.click(screen.getByTestId('b2b-model-modest-desk'));
    fireEvent.click(screen.getByTestId('b2b-add-done'));
    fireEvent.click(screen.getByTestId('b2b-attach'));
    fireEvent.click((await screen.findAllByTestId('b2b-site-item'))[0]!);
    fireEvent.click(screen.getByTestId('b2b-add-done'));
    await waitFor(() => expect(requestTotal()).toBeGreaterThan(0), { timeout: 5000 });
    expect(bodies.length).toBeGreaterThan(0);
    expect(bodies.join()).not.toContain('Maxfiy');
    spy.mockRestore();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Stol MODEST: belgilash' }));
    fireEvent.click(screen.getByTestId('b2b-remove-marked'));
    expect(screen.queryByTestId('b2b-line')).toBeNull();
    fireEvent.click(screen.getByTestId('b2b-undo'));
    expect(screen.getAllByTestId('b2b-line')).toHaveLength(2);
  });

  it('a fitting chosen once goes to the other furniture too', async () => {
    open('manager');
    await start();
    await add('b2b-pedestal');
    fireEvent.click(screen.getByTitle('Nusxa olish'));
    await shown();
    const fit = await screen.findAllByTestId(/^b2b-fit-slide/);
    fireEvent.click(fit[0]!);
    fireEvent.change(screen.getByTestId('b2b-erp-q'), { target: { value: 'Blum' } });
    fireEvent.click(screen.getByRole('button', { name: 'Topish' }));
    fireEvent.click(await screen.findByTestId('b2b-erp-item'));
    fireEvent.click(await screen.findByTestId('b2b-fit-all'));
    await waitFor(() => expect(screen.queryByTestId('b2b-fit-all')).toBeNull());
    expect(screen.getByTestId('b2b-undo')).toBeTruthy();
  });

  it('no part is shown by its key', () => {
    for (const { id } of hardwareV1.items) expect(priceName(id)).not.toMatch(/^hw\.|_/);
  });

  it('an item is switched off, one is added, and both are saved for everyone', async () => {
    const { deps } = open('admin');
    await desk();
    const before = total();
    fireEvent.click(screen.getByTestId('b2b-items-open'));
    fireEvent.click(screen.getByTestId('b2b-item-edge'));
    fireEvent.click(screen.getByTestId('b2b-own-add'));
    const own = within(screen.getByTestId('b2b-own'));
    // no name yet: not saved
    fireEvent.click(screen.getByTestId('b2b-items-save'));
    expect(screen.getByRole('alert').textContent).toContain('nom yozing');
    fireEvent.change(own.getByLabelText('Band nomi'), { target: { value: 'Qadoqlash' } });
    fireEvent.change(own.getByLabelText('Narxi'), { target: { value: '1 000 000' } });
    fireEvent.click(screen.getByTestId('b2b-items-save'));
    await screen.findByTestId('b2b-total');
    await waitFor(() => expect(total()).toBeGreaterThan(before + 900_000), { timeout: 5000 });
    expect(
      within(screen.getByTestId('b2b-group-edge')).getAllByText('hisobga olinmaydi'),
    ).toBeTruthy();
    const { value } = await deps.store.loadVersioned();
    expect(value.off).toEqual(['edge']);
    expect(value.extra).toMatchObject([{ name: 'Qadoqlash', price: 1_000_000 }]);
  });

  it('ADR-056 the demo keeps to itself: its requests, its settings, a mark on its offer', async () => {
    localStorage.setItem('dafna-b2b-requests', '"real"');
    window.history.replaceState(null, '', DEMO_URL);
    try {
      const { deps, asked } = open('manager');
      await start('Namuna mijoz');
      // its frame has no price in any list yet
      await add('b2b-loft-desk');
      expect(screen.getByTestId('b2b-demo')).toBeTruthy();
      const before = total();
      fireEvent.click(screen.getByTestId('b2b-items-open'));
      fireEvent.click(screen.getByTestId('b2b-item-edge'));
      fireEvent.click(screen.getByTestId('b2b-items-save'));
      await waitFor(() => expect(total()).toBeLessThan(before), { timeout: 5000 });
      expect((await deps.store.loadVersioned()).value.off).toEqual([]);

      fireEvent.click(screen.getByTestId('b2b-back'));
      fireEvent.click(screen.getByTestId('b2b-stage-offer'));
      fireEvent.change(screen.getByTestId('b2b-markup'), { target: { value: '25' } });
      expect(screen.getByTestId('b2b-sheet').textContent).toContain(DEMO_MARK);
      const give = screen.getByTestId<HTMLButtonElement>('b2b-give');
      await waitFor(() => expect(give.disabled).toBe(false), { timeout: 5000 });
      fireEvent.click(give);
      await waitFor(() => expect(saved[0]?.name).toMatch(/^Namuna, /), { timeout: 15_000 });

      expect(asked.some((a) => a.startsWith('PUT'))).toBe(false);
      expect(localStorage.getItem('dafna-b2b-requests')).toBe('"real"');
      expect(localStorage.getItem('dafna-b2b-requests-namoyish')).toContain('Namuna mijoz');
    } finally {
      window.history.replaceState(null, '', '/');
    }
  }, 30_000);
});
