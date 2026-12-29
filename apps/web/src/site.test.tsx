import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STAFF_HINT_KEY } from './auth/staffSession';
import { uz } from './i18n/uz';
import { DAFNA_CONTACT, KIOSK_KEY, isKioskDevice } from './site';
import { clearBoards, offerBuiltInBoards } from './testBoards';

// the 3D scene is not under test here
vi.mock('./viewer/Scene', () => ({
  MM: 0.001,
  Scene: () => <div data-testid="viewer-stub" />,
}));

const { App } = await import('./App');

beforeEach(offerBuiltInBoards);
afterEach(() => {
  clearBoards();
  cleanup();
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
});

/** founder 2026-12-21: a product of several collections lists them as rows - open the model's */
const openCollection = (family: string) => {
  const row = document.querySelector(`[data-testid="collection-${family}"]`) as HTMLElement | null;
  if (row?.getAttribute('aria-expanded') === 'false') fireEvent.click(row);
};
const familyOf = (model: string) => (/cyber/i.test(model) ? 'CYBER' : 'MODEST');
/** a collection model of a product (ADR-025 M-2: no configuration from scratch) */
const start = (product: string, model: string) => {
  fireEvent.click(document.querySelector(`[data-product="${product}"]`) as HTMLElement);
  openCollection(familyOf(model));
  fireEvent.click(screen.getByRole('button', { name: `${model}: ${uz['start.choose']}` }));
};
const startWardrobe = () => start('wardrobe', 'Garderob MODEST');

describe('D-43 the website (konfigurator.dafna.uz) vs a shop kiosk', () => {
  it('a kiosk is opened once with ?kiosk=1 and remembered; ?kiosk=0 forgets it', () => {
    expect(isKioskDevice('')).toBe(false);
    expect(isKioskDevice('?kiosk=1')).toBe(true);
    expect(window.localStorage.getItem(KIOSK_KEY)).toBe('1');
    expect(isKioskDevice('')).toBe(true);
    expect(isKioskDevice('?kiosk=0')).toBe(false);
  });

  it('the website: its own header with "Bog\'lanish", light by default, no consultant call', () => {
    render(<App />);
    expect(document.querySelector('.app')?.className).toContain('site');
    expect(screen.getByTestId('site-header')).toBeTruthy();
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(screen.queryByTestId('consultant-button')).toBeNull();
    // the product screen has no 3D view
    expect(document.querySelector('.app')?.getAttribute('data-start')).toBe('products');
    fireEvent.click(screen.getByTestId('site-contact'));
    const card = screen.getByTestId('site-contact-card');
    expect(card.textContent).toContain(DAFNA_CONTACT.phone);
    expect(card.querySelector('a')?.getAttribute('href')).toBe(DAFNA_CONTACT.tel);
    // D-55: one address for everyone - the staff sign in from the site's product screen
    const staff = screen.getByTestId('start-staff');
    expect(staff.textContent).toBe(uz['start.staffLogin']);
    expect(staff.getAttribute('href')).toBe('/manager');
  });

  it("Figma B7: the website's products and models are rows - a model's picture, the widths, a chevron", () => {
    render(<App />);
    const wardrobe = document.querySelector('[data-product="wardrobe"]') as HTMLElement;
    expect(wardrobe.querySelector('img')?.getAttribute('src')).toBe(
      '/illustrations/models/modest-wardrobe.svg',
    );
    expect(wardrobe.querySelector('.product-card-range')?.textContent).toBe(
      // CYBER's combined cabinet: 100-140 cm wide (3.0.0, 2026-12-21)
      '· eni 50\u2060–\u2060140\u00a0sm',
    );
    expect(wardrobe.querySelector('.model-chevron')).toBeTruthy();
    fireEvent.click(wardrobe);
    fireEvent.click(screen.getByTestId('collection-MODEST'));
    fireEvent.click(screen.getByTestId('collection-CYBER'));
    const modest = screen.getByTestId('collection-MODEST');
    expect(modest.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(modest);
    const thumbs = screen.getAllByTestId('model-thumb');
    expect(thumbs.map((e) => e.querySelector('img')?.getAttribute('src'))).toEqual([
      '/illustrations/models/modest-wardrobe.svg',
      '/illustrations/models/modest-office.svg',
      '/illustrations/models/modest-office-open.svg',
      '/illustrations/models/modest-combined.svg',
    ]);
    // CYBER (2026-12-21): flat vector drawings made from the Bazis geometry
    fireEvent.click(screen.getByTestId('collection-CYBER'));
    expect(
      screen.getAllByTestId('model-thumb').map((e) => e.querySelector('img')?.getAttribute('src')),
    ).toEqual(
      ['office', 'office-small', 'wardrobe', 'wardrobe-small', 'combined'].map(
        (m) => `/illustrations/models/cyber-${m}.svg`,
      ),
    );
    expect(document.querySelector('.app')?.getAttribute('data-start')).toBe('models');
  });

  it('the website: the phone step line and "Tayyor — ko\'rib chiqish"', () => {
    render(<App />);
    startWardrobe();
    expect(screen.getByTestId('step-progress').textContent).toContain(`1 / 5 · ${uz['step.size']}`);
    expect(screen.getByTestId('step-progress').textContent).toContain(uz['step.interior']);
    expect(screen.getByTestId('to-review').textContent).toBe(uz['nav.readyReview']);
  });

  it('D-58: the review on a phone - once the doors close, a panel with the table and the actions', () => {
    render(<App />);
    startWardrobe();
    fireEvent.click(screen.getByTestId('to-review'));
    // during the presentation: no panel yet
    expect(screen.queryByTestId('review-panel')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: uz['present.skip'] }));
    const panel = screen.getByTestId('review-panel');
    expect(panel.textContent).toContain(uz['review.title.wardrobe']);
    expect(panel.textContent).toContain('5 / 5');
    // ADR-050: three rows, the others folded under "Batafsil"
    expect(screen.getByTestId('review-specs').querySelectorAll('div')).toHaveLength(3);
    const specs = [...panel.querySelectorAll('.review-specs div')].map((d) => [
      d.querySelector('dt')!.textContent,
      d.querySelector('dd')!.textContent,
    ]);
    // ADR-025: a collection model - the model, its size, its decor and its own mechanisms
    expect(specs).toEqual([
      [uz['summary.model'], 'Garderob MODEST'],
      [uz['summary.size'], '50 × 40 × 183 sm'],
      [uz['param.decor'], 'Кашемир'],
      // founder 2026-12-05: what the compartment holds
      [uz['step.interior'], uz['option.interior.long_hang']],
      // founder 2026-12-05 (Figma B4): and the hanger (40 cm deep: the pull-out 350 mm)
      [
        uz['summary.mechanisms'],
        'Samet Master 18 mm — 4 ta · Chiqib-kiruvchi ilgich 350\u00a0mm — 1 ta',
      ],
    ]);
    // "Tahrirlash" goes back to the configurator; no panel there
    fireEvent.click(screen.getByTestId('review-edit'));
    expect(screen.queryByTestId('review-panel')).toBeNull();
  });

  it('the review names the product on screen and never one row twice (the desk in Russian)', async () => {
    const { ru } = await import('./i18n/ru');
    render(<App />);
    start('desk', 'Stol MODEST');
    fireEvent.click(screen.getByTestId('to-review'));
    fireEvent.click(screen.getByRole('button', { name: uz['present.skip'] }));
    const panel = screen.getByTestId('review-panel');
    expect(panel.querySelector('.review-title')!.textContent).toBe(uz['review.title.desk']);
    expect(screen.getByTestId('present-title').textContent).toContain(uz['present.subtitle.desk']);
    const labels = () =>
      [...screen.getByTestId('review-specs').querySelectorAll('dt')].map((d) => d.textContent);
    expect(labels()).toEqual([uz['summary.model'], uz['summary.size'], uz['param.decor']]);
    fireEvent.click(screen.getByRole('button', { name: /RU|Рус/ }));
    expect(new Set(labels()).size).toBe(labels().length);
    expect(panel.querySelector('.review-title')!.textContent).toBe(ru['review.title.desk']);
  });

  it('D-63: the review on a computer - the step pills with the steps before done; a pill goes back', () => {
    render(<App />);
    startWardrobe();
    fireEvent.click(screen.getByTestId('to-review'));
    fireEvent.click(screen.getByRole('button', { name: uz['present.skip'] }));
    const pills = screen.getByTestId('review-panel').querySelectorAll('.review-steps .step-tab');
    expect([...pills].map((p) => p.className.replace('step-tab', '').trim())).toEqual([
      'done',
      'done',
      'done',
      'done',
      'active',
    ]);
    fireEvent.click(pills[0]!);
    expect(screen.queryByTestId('review-panel')).toBeNull();
    expect(document.querySelector('.app')?.getAttribute('data-flow')).toBe('configurator');
    expect(screen.getByTestId('step-progress').textContent).toContain(`1 / 5 · ${uz['step.size']}`);
  });

  it('D-61: on the website the cart is in the header ("Savat 1"), not in the panel', () => {
    render(<App />);
    expect(screen.queryByTestId('site-cart')).toBeNull();
    startWardrobe();
    fireEvent.click(screen.getByTestId('to-review'));
    fireEvent.click(screen.getByRole('button', { name: uz['present.skip'] }));
    fireEvent.click(screen.getByTestId('cart-add'));
    const button = screen.getByTestId('site-cart');
    expect(button.textContent).toBe(`${uz['cart.button']}1`);
    expect(screen.queryByTestId('cart-button')).toBeNull();
    fireEvent.click(button);
    const sheet = screen.getByTestId('cart-sheet');
    expect(sheet.querySelectorAll('[data-testid="cart-item"]')).toHaveLength(1);
    // "+" first, then the count, then "−" (Figma)
    const qty = sheet.querySelector('.cart-qty')!;
    expect([...qty.children].map((c) => c.getAttribute('aria-label') ?? c.textContent)).toEqual([
      uz['cart.more'],
      '1',
      uz['cart.less'],
    ]);
  });

  it('a kiosk keeps its own header and the consultant call', () => {
    window.localStorage.setItem(KIOSK_KEY, '1');
    render(<App />);
    expect(document.querySelector('.app')?.className).toContain('kiosk');
    expect(screen.queryByTestId('site-header')).toBeNull();
    expect(screen.getByTestId('consultant-button')).toBeTruthy();
    expect(document.documentElement.dataset.theme).toBe('dark');
    // D-55: no staff sign-in link on a shop kiosk (its staff mode: a long press on the logo)
    expect(screen.queryByTestId('start-staff')).toBeNull();
  });
});

describe('the website (2026-12-05): the back button goes to the previous screen, not off the site', () => {
  const back = () =>
    act(async () => {
      window.history.back();
      await new Promise((r) => setTimeout(r, 30));
    });
  const progress = () => screen.getByTestId('step-progress').textContent ?? '';

  it('steps, the models list and the products screen are history entries', async () => {
    window.history.replaceState(null, '');
    const before = window.history.length;
    render(<App />);
    startWardrobe();
    fireEvent.click(screen.getByRole('button', { name: uz['nav.next'] }));
    expect(progress()).toContain(`2 / 5 · ${uz['step.interior']}`);
    // products, models, Joy, Ichki
    expect(window.history.length).toBe(before + 3);
    await back();
    expect(progress()).toContain(`1 / 5 · ${uz['step.size']}`);
    await back();
    // the wardrobe's models list
    expect(
      screen.getByRole('button', { name: `Garderob MODEST: ${uz['start.choose']}` }),
    ).toBeTruthy();
    await back();
    expect(document.querySelector('.app')?.getAttribute('data-start')).toBe('products');
  });

  it('from the review: back to the configurator', async () => {
    window.history.replaceState(null, '');
    render(<App />);
    startWardrobe();
    fireEvent.click(screen.getByTestId('to-review'));
    fireEvent.click(screen.getByRole('button', { name: uz['present.skip'] }));
    expect(screen.getByTestId('review-panel')).toBeTruthy();
    await back();
    expect(screen.queryByTestId('review-panel')).toBeNull();
    expect(progress()).toContain(`1 / 5 · ${uz['step.size']}`);
  });
});

describe('D-44 "Arizangiz yuborildi" on the website', () => {
  it('no countdown, "Yangi loyiha boshlash", the PDFs as links', async () => {
    const { SubmittedScreen } = await import('./contact/SubmittedScreen');
    const { I18nProvider } = await import('./i18n/I18n');
    const onFinish = vi.fn();
    vi.useFakeTimers();
    render(
      <I18nProvider initial="uz">
        <SubmittedScreen
          id="DFN-261125-AB12"
          summary={{ sizeCm: '100 × 210 × 60 sm', colorsLine: 'Oq' } as never}
          assemblyPath="/api/assembly?id=DFN-261125-AB12&t=x"
          onFinish={onFinish}
          site
        />
      </I18nProvider>,
    );
    vi.advanceTimersByTime(120_000);
    vi.useRealTimers();
    expect(onFinish).not.toHaveBeenCalled();
    expect(screen.queryByTestId('submitted-countdown')).toBeNull();
    expect(screen.getByTestId('submitted-finish').textContent).toBe(uz['submitted.newProject']);
    const pdf = screen.getByTestId('submitted-pdf') as HTMLAnchorElement;
    // ADR-053: the customer's document first, the assembly guide as a quiet link
    expect(pdf.href).toContain('/api/assembly?id=DFN-261125-AB12&t=x&doc=customer');
    const guide = screen.getByTestId('submitted-guide') as HTMLAnchorElement;
    expect(guide.href).toMatch(/AB12&t=x$/);
    expect(pdf.target).toBe('_blank');
  });
});

describe('self-test 2026-12-11: the 3D behind a models list is that product', () => {
  it('a desk list shows a desk, a wardrobe list a wardrobe; a chosen model is kept', () => {
    render(<App />);
    const app = () => document.querySelector('.app')!;
    fireEvent.click(document.querySelector('[data-product="desk"]') as HTMLElement);
    expect(app().getAttribute('data-start')).toBe('models');
    expect(app().getAttribute('data-config-model')).toBe('modest-desk');
    // ADR-042: two desk collections - a row each
    fireEvent.click(screen.getByTestId('collection-MODEST'));
    fireEvent.click(screen.getByRole('button', { name: `Stol MODEST: ${uz['start.choose']}` }));
    expect(app().getAttribute('data-config-model')).toBe('modest-desk');
  });
});

describe('ADR-050 help where the visitors stop', () => {
  /** answers of /api/submit, in order; the bodies sent to it */
  const stubSubmit = (...statuses: number[]) => {
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
      if (url !== '/api/submit') return Promise.reject(new TypeError('offline'));
      bodies.push(JSON.parse(String(init!.body)) as Record<string, unknown>);
      const status = statuses[Math.min(bodies.length, statuses.length) - 1]!;
      return Promise.resolve(
        new Response(
          JSON.stringify(
            status === 200
              ? { id: 'DFN-261229-HELP', status: 'submitted' }
              : { error: { code: 'storage_failed' } },
          ),
          { status },
        ),
      );
    });
    return bodies;
  };
  afterEach(() => vi.unstubAllGlobals());
  const send = () => act(async () => fireEvent.click(screen.getByTestId('phone-form-submit')));
  const phone = (v: string) =>
    fireEvent.change(screen.getByTestId('phone-form-phone'), { target: { value: v } });
  const flow = () => document.querySelector('.app')?.getAttribute('data-flow');
  const toReview = () => {
    startWardrobe();
    fireEvent.click(screen.getByTestId('to-review'));
    fireEvent.click(screen.getByRole('button', { name: uz['present.skip'] }));
  };

  it('the review: the number and the consent alone send the application', async () => {
    const bodies = stubSubmit(503, 200);
    render(<App />);
    toReview();
    await send();
    expect(screen.getByText(uz['contact.err.phone.required'])).toBeTruthy();
    expect(screen.getByText(uz['contact.err.consent.required'])).toBeTruthy();
    expect(bodies).toHaveLength(0);
    phone('+998 90 123 45 67');
    fireEvent.click(screen.getByTestId('phone-form-consent'));
    await send();
    // refused by the server: the number stays, a retry has the same key
    expect(screen.getByTestId('phone-form-fail').textContent).toContain(uz['contact.fail.generic']);
    await send();
    expect(bodies[1]!.idempotencyKey).toBe(bodies[0]!.idempotencyKey);
    expect(bodies[1]).toMatchObject({
      product: 'modest-wardrobe',
      params: { width: 500 },
      contact: { firstName: '', phone: '901234567', consent: true },
    });
    expect(bodies[1]!.request).toBeUndefined();
    expect(flow()).toBe('submitted');
    expect(screen.getByTestId('submitted-id').textContent).toBe('DFN-261229-HELP');
  });

  it('the review with a cart sends the whole order', async () => {
    const bodies = stubSubmit(200);
    render(<App />);
    toReview();
    fireEvent.click(screen.getByTestId('cart-add'));
    // the wardrobe's models again: another one of them
    openCollection('MODEST');
    fireEvent.click(
      screen.getByRole('button', { name: `Ofis shkafi MODEST: ${uz['start.choose']}` }),
    );
    fireEvent.click(screen.getByTestId('to-review'));
    fireEvent.click(screen.getByRole('button', { name: uz['present.skip'] }));
    phone('901234567');
    fireEvent.click(screen.getByTestId('phone-form-consent'));
    await send();
    expect((bodies[0]!.items as { product: string }[]).map((i) => i.product)).toEqual([
      'modest-wardrobe',
      'modest-office',
    ]);
  });

  it('the size step: help sends the chosen size and the visitor stays on the step', async () => {
    const bodies = stubSubmit(200);
    render(<App />);
    startWardrobe();
    fireEvent.click(document.querySelector('[data-param="width"] [data-value="700"]')!);
    fireEvent.click(screen.getByTestId('help-open'));
    expect(screen.getByTestId('help-product').textContent).toBe(
      'Garderob MODEST · 70 × 40 × 183 sm',
    );
    phone('901234567');
    fireEvent.click(screen.getByTestId('phone-form-consent'));
    await send();
    expect(bodies[0]).toMatchObject({
      request: { kind: 'help', step: 'size', notChosen: ['interior', 'color'] },
      params: { width: 700 },
    });
    expect(screen.getByTestId('help-sent').textContent).toContain('DFN-261229-HELP');
    fireEvent.click(screen.getByTestId('help-continue'));
    expect(screen.queryByTestId('help-sheet')).toBeNull();
    expect(flow()).toBe('configurator');
    expect(screen.getByTestId('chosen-width').textContent).toBe('70 sm');
  });

  it('every step has it, in both languages; the request says where the visitor stopped', async () => {
    const { ru } = await import('./i18n/ru');
    const bodies = stubSubmit(200);
    render(<App />);
    startWardrobe();
    const next = () => fireEvent.click(document.querySelector('.panel-footer .btn-primary')!);
    for (let i = 0; i < 3; i++) {
      expect(screen.getByTestId('help-row').textContent).toContain(uz['help.box.title']);
      next();
    }
    // "Mexanizm"; back on "Rang"
    expect(screen.getByTestId('help-row')).toBeTruthy();
    fireEvent.click(document.querySelector('.panel-footer .btn-back')!);
    fireEvent.click(document.querySelectorAll('.site-header .lang')[1]!);
    expect(screen.getByTestId('help-row').textContent).toContain(ru['help.box.title']);
    fireEvent.click(screen.getByTestId('help-open'));
    phone('901234567');
    fireEvent.click(screen.getByTestId('phone-form-consent'));
    await send();
    expect(bodies[0]).toMatchObject({
      lang: 'ru',
      request: { kind: 'help', step: 'color', notChosen: [] },
    });
  });

  it('the header: a call back once a product is on screen; Escape closes the sheet', () => {
    render(<App />);
    fireEvent.click(screen.getByTestId('site-contact'));
    expect(screen.queryByTestId('site-callback')).toBeNull();
    fireEvent.click(screen.getByTestId('site-contact'));
    startWardrobe();
    fireEvent.click(screen.getByTestId('site-contact'));
    fireEvent.click(screen.getByTestId('site-callback'));
    expect(screen.getByTestId('help-sheet').textContent).toContain(uz['help.callback.title']);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('help-sheet')).toBeNull();
  });

  it('a kiosk has its consultant instead', () => {
    window.localStorage.setItem(KIOSK_KEY, '1');
    render(<App />);
    startWardrobe();
    expect(screen.queryByTestId('help-row')).toBeNull();
  });
});

describe('ADR-046 the "Admin" button on the site', () => {
  const answer = (status: number, body: unknown) => {
    const f = vi.fn<(url: string) => Promise<Response>>(() =>
      Promise.resolve(new Response(JSON.stringify(body), { status })),
    );
    vi.stubGlobal('fetch', f);
    return () => f.mock.calls.filter(([url]) => url === '/api/auth').length;
  };
  afterEach(() => vi.unstubAllGlobals());

  it('a customer: no button and no request', () => {
    const asked = answer(200, { user: { login: 'aziz', name: 'Aziz', role: 'manager' } });
    render(<App />);
    expect(screen.queryByTestId('site-admin')).toBeNull();
    expect(asked()).toBe(0);
  });

  it('a signed-in staff member: straight back to /manager', async () => {
    window.localStorage.setItem(STAFF_HINT_KEY, '1');
    answer(200, { user: { login: 'aziz', name: 'Aziz', role: 'manager' } });
    render(<App />);
    expect((await screen.findByTestId('site-admin')).getAttribute('href')).toBe('/manager');
  });

  it('the session is over: no button, and the next visit does not ask', async () => {
    window.localStorage.setItem(STAFF_HINT_KEY, '1');
    answer(401, { error: { code: 'unauthorized' } });
    render(<App />);
    await act(async () => {});
    await vi.waitFor(() => expect(window.localStorage.getItem(STAFF_HINT_KEY)).toBeNull());
    expect(screen.queryByTestId('site-admin')).toBeNull();
  });

  it('a shop kiosk never shows it', async () => {
    window.localStorage.setItem(KIOSK_KEY, '1');
    window.localStorage.setItem(STAFF_HINT_KEY, '1');
    const asked = answer(200, { user: { login: 'aziz', name: 'Aziz', role: 'manager' } });
    render(<App />);
    await act(async () => {});
    expect(screen.queryByTestId('site-admin')).toBeNull();
    expect(asked()).toBe(0);
  });
});
