import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ru } from '../i18n/ru';
import { uz } from '../i18n/uz';
import type { SceneProps } from '../viewer/Scene';

// WebGL is not available in jsdom: a stub scene that exposes the configured size.
vi.mock('../viewer/Scene', () => ({
  MM: 0.001,
  Scene: ({ view }: SceneProps) => (
    <div data-testid="viewer-stub" data-width={view.widthMm} data-height={view.heightMm} />
  ),
}));

const { App } = await import('../App');

type Sent = { url: string; body: Record<string, unknown> };
let sent: Sent[] = [];

/** fetch stub for /api/submit: each call takes the next answer */
function stubFetch(...answers: (() => Promise<Response>)[]) {
  sent = [];
  let i = 0;
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    sent.push({ url, body: JSON.parse(String(init.body)) as Record<string, unknown> });
    const answer = answers[Math.min(i++, answers.length - 1)]!;
    return answer();
  });
}
const ok =
  (id = 'DFN-261105-K7QM') =>
  () =>
    Promise.resolve(new Response(JSON.stringify({ id, status: 'submitted' }), { status: 200 }));
const down = () => () => Promise.reject(new TypeError('Failed to fetch'));

// D-43: these tests drive the kiosk (its own header, idle reset)
beforeEach(() => window.localStorage.setItem('dafna.kiosk', '1'));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
});

const flow = () => document.querySelector('.app')?.getAttribute('data-flow');
const stub = () => screen.getByTestId('viewer-stub');
const tab = (label: string) =>
  within(screen.getByRole('navigation')).getByRole('button', { name: new RegExp(label) });
const key = (k: string) =>
  fireEvent.click(document.querySelector(`.kb-key[data-key="${k}"]`) as HTMLElement);
const typeKeys = (text: string) => [...text].forEach((ch) => key(ch));
const field = (id: string) => document.getElementById(`contact-${id}`) as HTMLInputElement;
const submitBtn = () => screen.getByTestId('contact-submit') as HTMLButtonElement;
const next = () => fireEvent.click(screen.getByTestId('kb-next'));
/** founder 2026-12-04: Garderob MODEST is sold 183-220 high (183 by default) */
const pickTall = () =>
  fireEvent.click(
    within(screen.getByRole('radiogroup', { name: uz['param.height'] })).getByRole('radio', {
      name: '220 sm',
    }),
  );
/** founder 2026-12-21: a product of several collections lists them as rows - open the model's */
const openCollection = (family: string) => {
  const row = document.querySelector(`[data-testid="collection-${family}"]`) as HTMLElement | null;
  if (row?.getAttribute('aria-expanded') === 'false') fireEvent.click(row);
};
const familyOf = (model: string) => (/cyber/i.test(model) ? 'CYBER' : 'MODEST');
const pickModel = (product: string, model: string) => {
  fireEvent.click(document.querySelector(`[data-product="${product}"]`) as HTMLElement); // D-24
  openCollection(familyOf(model));
  fireEvent.click(screen.getByRole('button', { name: `${model}: ${uz['start.choose']}` }));
};

function start() {
  render(<App />);
  pickModel('wardrobe', 'Garderob MODEST');
}

function toContact(dict: Record<string, string> = uz) {
  fireEvent.click(tab(dict['step.review']!));
  fireEvent.click(screen.getByRole('button', { name: dict['present.skip']! }));
  fireEvent.click(screen.getByRole('button', { name: dict['present.confirm']! }));
  return screen.getByTestId('contact-screen');
}

function fillValid(name = 'aziz') {
  typeKeys(name);
  next(); // -> surname
  next(); // -> phone
  typeKeys('901234567');
  fireEvent.click(screen.getByTestId('contact-consent'));
}

describe('D-5 contact screen', () => {
  it('name field focused on entry, Latin keyboard; sending too early says what is missing (ADR-044)', () => {
    start();
    toContact();
    expect(document.activeElement).toBe(field('firstName'));
    expect(screen.getByTestId('keyboard').dataset.layout).toBe('latin');
    fireEvent.click(submitBtn());
    expect(screen.getByText(uz['contact.err.firstName.required'])).toBeTruthy();
    expect(screen.getByText(uz['contact.err.consent.required'])).toBeTruthy();
    expect(document.activeElement).toBe(field('firstName'));
    typeKeys('aziz');
    expect(field('firstName').value).toBe('Aziz'); // auto-capital at the start
    next();
    expect(document.activeElement).toBe(field('lastName'));
    next();
    expect(screen.getByTestId('keyboard').dataset.layout).toBe('numeric');
    typeKeys('901234567');
    expect(field('phone').value).toBe('90 123 45 67');
    expect(screen.getByText('+998')).toBeTruthy();
    fireEvent.click(submitBtn()); // consent missing: nothing is sent
    expect(screen.getByTestId('contact-screen').dataset.state).toBe('editing');
    fireEvent.click(screen.getByTestId('contact-consent'));
    expect(screen.queryByText(uz['contact.err.consent.required'])).toBeNull();
    expect(submitBtn().textContent).toBe(uz['contact.submit']);
  });

  it('Cyrillic layout; errors only after blur; "Batafsil" opens the consent text', () => {
    start();
    toContact();
    fireEvent.click(screen.getByTestId('kb-script'));
    expect(screen.getByTestId('keyboard').dataset.layout).toBe('cyrillic');
    expect(document.querySelector('.kb-key[data-key="ў"]')).toBeTruthy();
    expect(screen.queryByText(uz['contact.err.firstName.required'])).toBeNull();
    fireEvent.blur(field('firstName'));
    expect(screen.getByText(uz['contact.err.firstName.required'])).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: uz['contact.consentMore'] }));
    expect(screen.getByTestId('consent-text').textContent).toBe(uz['contact.consentText']);
  });

  it('submits once: real ID on the submitted screen, size (sm) + colours, no secrets sent', async () => {
    stubFetch(ok());
    start();
    toContact();
    fillValid();
    await act(async () => fireEvent.click(submitBtn()));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.url).toBe('/api/submit');
    const body = sent[0]!.body;
    expect(body.contact).toEqual({
      firstName: 'Aziz',
      lastName: '',
      phone: '901234567',
      consent: true,
    });
    expect(body.lang).toBe('uz');
    expect(String(body.idempotencyKey).length).toBeGreaterThanOrEqual(16);
    expect(body.product).toBe('modest-wardrobe');
    // founder 2026-12-01: each dimension a parameter of its own
    expect(body.params).toMatchObject({ width: 500, depth: 400, height: 1830 });
    expect(body.website).toBeUndefined(); // honeypot stays empty
    expect(JSON.stringify(body)).not.toMatch(/TOKEN|private_key|SHEET/i);
    expect(flow()).toBe('submitted');
    expect(screen.getByTestId('submitted-id').textContent).toBe('DFN-261105-K7QM');
    expect(screen.getByText(uz['submitted.title'])).toBeTruthy();
    expect(screen.getByText(uz['submitted.text'])).toBeTruthy();
    expect(screen.getByTestId('submitted-summary').textContent).toBe(
      '50 × 40 × 183 sm · Rang: Кашемир',
    );
  });

  it('submitting locks the form; an error keeps the data; "Qayta urinish" reuses the key', async () => {
    let release: (r: Response) => void = () => {};
    stubFetch(down(), () => new Promise<Response>((r) => (release = r)));
    start();
    toContact();
    fillValid();
    await act(async () => fireEvent.click(submitBtn()));
    expect(screen.getByTestId('contact-fail').textContent).toContain(uz['contact.fail.network']);
    expect(submitBtn().textContent).toBe(uz['contact.retry']);
    expect(field('firstName').value).toBe('Aziz');
    expect(field('phone').value).toBe('90 123 45 67');

    await act(async () => fireEvent.click(submitBtn()));
    expect(screen.getByTestId('contact-screen').dataset.state).toBe('submitting');
    expect(submitBtn().disabled).toBe(true);
    expect(submitBtn().getAttribute('aria-busy')).toBe('true');
    expect(field('firstName').disabled).toBe(true);
    expect((screen.getByTestId('contact-back') as HTMLButtonElement).disabled).toBe(true);
    expect(sent[1]!.body.idempotencyKey).toBe(sent[0]!.body.idempotencyKey);

    await act(async () =>
      release(new Response(JSON.stringify({ id: 'DFN-261105-ABCD', status: 'submitted' }))),
    );
    expect(screen.getByTestId('submitted-id').textContent).toBe('DFN-261105-ABCD');
  });

  it('server-side configuration error shows its own message', async () => {
    stubFetch(() =>
      Promise.resolve(
        new Response(JSON.stringify({ error: { code: 'invalid_configuration' } }), { status: 422 }),
      ),
    );
    start();
    toContact();
    fillValid();
    await act(async () => fireEvent.click(submitBtn()));
    expect(screen.getByTestId('contact-fail').textContent).toContain(
      uz['contact.fail.invalid_configuration'],
    );
  });

  it('"Konfiguratsiyaga qaytish": back to the presentation, nothing lost', () => {
    start();
    pickTall();
    toContact();
    fireEvent.click(screen.getByTestId('contact-back'));
    expect(flow()).toBe('ready_to_confirm');
    fireEvent.click(screen.getByRole('button', { name: uz['present.edit'] }));
    expect(stub().dataset.height).toBe('2200');
  });
});

describe('D-5 session reset', () => {
  it('"Yakunlash": start screen, default configuration, kiosk theme, nothing kept', async () => {
    stubFetch(ok());
    start();
    fireEvent.click(screen.getByTestId('theme-toggle')); // customer picks Light
    expect(document.documentElement.dataset.theme).toBe('light');
    pickTall();
    toContact();
    fillValid();
    await act(async () => fireEvent.click(submitBtn()));
    fireEvent.click(screen.getByTestId('submitted-finish'));
    expect(screen.getByRole('heading', { name: uz['start.whatTitle'] })).toBeTruthy();
    expect(document.documentElement.dataset.theme).toBe('dark'); // kiosk default
    expect(window.localStorage.getItem('dafna.theme')).toBeNull();
    expect(screen.queryByTestId('contact-screen')).toBeNull();
    pickModel('wardrobe', 'Garderob MODEST');
    expect(stub().dataset.height).toBe('1830');
  });

  it('the 45 s countdown also resets the session, language back to uz', async () => {
    stubFetch(ok());
    start();
    fireEvent.click(screen.getByRole('button', { name: ru['lang.ru'] }));
    toContact(ru);
    expect(screen.getByTestId('keyboard').dataset.layout).toBe('cyrillic'); // ru -> Cyrillic
    fillValid('азиз');
    expect(field('firstName').value).toBe('Азиз');
    vi.useFakeTimers();
    await act(async () => fireEvent.click(submitBtn()));
    expect(screen.getByTestId('submitted-countdown').textContent).toContain('45');
    await act(async () => vi.advanceTimersByTime(44_000));
    expect(screen.getByTestId('submitted-screen')).toBeTruthy();
    await act(async () => vi.advanceTimersByTime(1_500));
    expect(screen.queryByTestId('submitted-screen')).toBeNull();
    expect(screen.getByRole('heading', { name: uz['start.whatTitle'] })).toBeTruthy();
  });
});

describe('D-25 several products in one order (cart)', () => {
  const toPresentation = () => {
    fireEvent.click(tab(uz['step.review']));
    fireEvent.click(screen.getByRole('button', { name: uz['present.skip'] }));
  };
  const pickDesk = () => pickModel('desk', 'Stol MODEST');

  it('a wardrobe into the cart, then a desk: one contact form sends both as one order', async () => {
    const multi = () =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            id: 'DFN-261105-AAAA',
            status: 'submitted',
            ids: ['DFN-261105-AAAA', 'DFN-261105-BBBB'],
          }),
          { status: 200 },
        ),
      );
    stubFetch(multi);
    start();
    toPresentation();
    fireEvent.click(screen.getByTestId('cart-add'));
    // back to the product cards; the cart button shows one piece
    expect(screen.getByRole('heading', { name: uz['start.whatTitle'] })).toBeTruthy();
    expect(screen.getByTestId('cart-button').textContent).toContain('1');
    pickDesk();
    toPresentation();
    expect(screen.getByTestId('present-cart-note').textContent).toContain('1');
    // D-60: the whole order (wardrobe + desk) priced as one raskroy
    expect(screen.getByTestId('present-order-total').textContent).toContain(uz['cart.orderTotal']);
    fireEvent.click(screen.getByRole('button', { name: uz['cart.orderAll'] }));
    fillValid();
    await act(async () => fireEvent.click(submitBtn()));
    const body = sent[0]!.body as { items: { product: string; quantity: number }[] };
    expect(body.items.map((i) => [i.product, i.quantity])).toEqual([
      ['modest-wardrobe', 1],
      ['modest-desk', 1],
    ]);
    expect('params' in body).toBe(false);
    expect(screen.getByTestId('submitted-id').textContent).toBe('DFN-261105-AAAA');
    expect(screen.getByText(uz['submitted.orderId'])).toBeTruthy();
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      expect.stringContaining('DFN-261105-AAAA'),
      expect.stringContaining('DFN-261105-BBBB'),
    ]);
  });

  it('the cart: pieces +/-, remove, edit; "Buyurtma berish" sends the cart alone', async () => {
    stubFetch(ok());
    start();
    toPresentation();
    fireEvent.click(screen.getByTestId('cart-add'));
    fireEvent.click(screen.getByTestId('cart-button'));
    const sheet = screen.getByTestId('cart-sheet');
    expect(within(sheet).getAllByTestId('cart-item')).toHaveLength(1);
    fireEvent.click(within(sheet).getByRole('button', { name: uz['cart.more'] }));
    fireEvent.click(within(sheet).getByRole('button', { name: uz['cart.more'] }));
    expect(within(sheet).getByTestId('cart-qty').textContent).toBe('3');
    // D-60: the total is the whole order's (3 pieces nested together)
    const n = (el: HTMLElement) => Number(el.textContent!.replace(/\D/g, ''));
    expect(n(within(sheet).getByTestId('cart-total'))).toBe(
      3 * n(within(sheet).getByTestId('cart-price')),
    );
    expect(screen.getByTestId('cart-button').textContent).toContain('3');
    fireEvent.click(within(sheet).getByTestId('cart-order'));
    expect(flow()).toBe('contact');
    // back from a cart checkout returns to the configurator
    fireEvent.click(screen.getByRole('button', { name: uz['contact.back'] }));
    expect(flow()).toBe('configurator');
    fireEvent.click(screen.getByTestId('cart-button'));
    fireEvent.click(screen.getByTestId('cart-order'));
    fillValid();
    await act(async () => fireEvent.click(submitBtn()));
    const body = sent[0]!.body as { items: { product: string; quantity: number }[] };
    expect(body.items.map((i) => [i.product, i.quantity])).toEqual([['modest-wardrobe', 3]]);
  });

  it('"O\'zgartirish" puts the product back into the configurator; removing the last closes', () => {
    start();
    pickTall();
    toPresentation();
    fireEvent.click(screen.getByTestId('cart-add'));
    pickDesk();
    fireEvent.click(screen.getByTestId('cart-button'));
    fireEvent.click(screen.getByRole('button', { name: uz['cart.edit'] }));
    expect(stub().dataset.height).toBe('2200');
    expect(screen.queryByTestId('cart-button')).toBeNull();
  });

  it('ADR-046: side by side - all in one 3D scene, the same rows; "Faqat shuni olish" sends that one', async () => {
    stubFetch(ok());
    start();
    toPresentation();
    // nothing to compare the first product with
    expect(screen.queryByTestId('present-compare')).toBeNull();
    fireEvent.click(screen.getByTestId('cart-add'));
    fireEvent.click(screen.getByTestId('cart-button'));
    expect(screen.queryByTestId('cart-compare')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: uz['cart.close'] }));
    pickDesk();
    toPresentation();
    fireEvent.click(screen.getByTestId('present-compare'));
    const compare = screen.getByTestId('compare');
    const cards = within(compare).getAllByTestId('compare-item');
    expect(cards.map((c) => c.querySelector('h2')!.textContent)).toEqual([
      '1Garderob MODEST',
      '2Stol MODEST',
    ]);
    expect(within(compare).getAllByTestId('compare-stage')).toHaveLength(1);
    // one line per fact: both cards have the same labels in the same order
    const labels = cards.map((c) => [...c.querySelectorAll('dt')].map((d) => d.textContent));
    expect(labels[0]).toEqual(labels[1]);
    expect(labels[0]).toContain(uz['summary.size']);
    for (const p of within(compare).getAllByTestId('compare-price'))
      expect(p.textContent).toMatch(/\d/);
    expect(screen.getByTestId('compare-total').textContent).toMatch(/\d/);

    // the arrows change places: name, number and price move together
    const facts = () =>
      within(compare)
        .getAllByTestId('compare-item')
        .map((c) => [
          c.querySelector('h2')!.textContent!.slice(1),
          within(c).getByTestId('compare-price').textContent,
        ]);
    const before = facts();
    expect(within(cards[0]!).getByTestId('compare-left')).toHaveProperty('disabled', true);
    fireEvent.click(within(cards[0]!).getByTestId('compare-right'));
    expect(facts()).toEqual([before[1], before[0]]);
    fireEvent.click(within(compare).getAllByTestId('compare-left')[1]!);
    expect(facts()).toEqual(before);

    fireEvent.click(within(cards[1]!).getByRole('button', { name: uz['compare.only'] }));
    expect(flow()).toBe('contact');
    // back: nothing is lost from the cart
    fireEvent.click(screen.getByRole('button', { name: uz['contact.back'] }));
    expect(screen.getByTestId('cart-button').textContent).toContain('2');
    fireEvent.click(screen.getByTestId('cart-button'));
    fireEvent.click(screen.getByTestId('cart-compare'));
    fireEvent.click(screen.getAllByRole('button', { name: uz['compare.only'] })[1]!);
    fillValid();
    await act(async () => fireEvent.click(submitBtn()));
    const body = sent[0]!.body as { items: { product: string }[] };
    expect(body.items.map((i) => i.product)).toEqual(['modest-desk']);
  });

  it('ADR-046: removing down to one product goes back to the cart', () => {
    start();
    toPresentation();
    fireEvent.click(screen.getByTestId('cart-add'));
    pickDesk();
    toPresentation();
    fireEvent.click(screen.getByTestId('present-compare'));
    fireEvent.click(screen.getAllByRole('button', { name: uz['cart.remove'] })[0]!);
    expect(screen.queryByTestId('compare')).toBeNull();
    expect(within(screen.getByTestId('cart-sheet')).getAllByTestId('cart-item')).toHaveLength(1);
  });
});
