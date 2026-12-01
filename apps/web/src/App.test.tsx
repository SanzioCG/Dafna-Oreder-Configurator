import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ru } from './i18n/ru';
import { uz } from './i18n/uz';
import { CUSTOMER_BANNED_WORDS } from './ui/plainText';
import type { SceneProps } from './viewer/Scene';
import { offerBuiltInBoards, clearBoards } from './testBoards';

// WebGL is not available in jsdom: replace only the 3D scene with a stub that exposes what it
// receives. The viewer shell (buttons, dimension labels, banners) is the real one.
vi.mock('./viewer/Scene', () => ({
  MM: 0.001,
  Scene: ({
    view,
    doorsOpen,
    interactive,
    sectionBoxes,
    selectedSection,
    onSectionTap,
    cameraCommand,
    reveal,
    cameraLocked,
  }: SceneProps) => (
    <div
      data-testid="viewer-stub"
      data-reveal={reveal ? reveal.kind : ''}
      data-camera-locked={String(Boolean(cameraLocked))}
      data-camera={
        cameraCommand
          ? `${cameraCommand.kind}${cameraCommand.kind === 'selection' ? ':' + cameraCommand.id : ''}#${cameraCommand.seq}`
          : ''
      }
      data-doors-open={String(doorsOpen)}
      data-interactive={String(interactive)}
      data-selected-section={String(selectedSection)}
      data-presets={view.result.sections.map((s) => s.preset).join(',')}
      data-rails={view.result.rails.length}
      data-sections={view.result.sections.map((s) => s.innerWidthMm).join(',')}
      data-width={view.widthMm}
      data-height={view.heightMm}
      data-depth={view.depthMm}
      data-plinth={view.result.panels.some((p) => p.role === 'plinth') ? 'yes' : 'no'}
      data-door-count={view.result.panels.filter((p) => p.role === 'door').length}
      data-corpus={view.result.panels.find((p) => p.id === 'side-left')?.material}
      data-doors={[
        ...new Set(view.result.panels.filter((p) => p.role === 'door').map((p) => p.material)),
      ].join(',')}
    >
      {interactive &&
        sectionBoxes.map((b) => (
          <button
            key={b.index}
            type="button"
            data-testid={`section-hit-${b.index}`}
            onClick={() => onSectionTap(b.index)}
          />
        ))}
    </div>
  ),
}));

const { App } = await import('./App');

function setUrl(search: string) {
  window.history.replaceState(null, '', `/${search}`);
}

// D-37: the colour tests run against the built-in decors, offered as if added from 1C
beforeEach(offerBuiltInBoards);

// D-43: these tests drive the kiosk (its own header, idle reset)
beforeEach(() => window.localStorage.setItem('dafna.kiosk', '1'));

afterEach(() => {
  clearBoards();
  cleanup();
  setUrl('');
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
});

const stub = () => screen.getByTestId('viewer-stub');
const tab = (label: string) =>
  within(screen.getByRole('navigation')).getByRole('button', { name: new RegExp(label) });
const flow = () => document.querySelector('.app')?.getAttribute('data-flow');

/**
 * Renders the app and picks a collection model (ADR-025 M-2: a product's screen lists its
 * collections' models; default Garderob MODEST, sizes 55 × 180 × 40 / 55 × 140 × 40 sm).
 */
function renderApp(model = 'modest-wardrobe', product = 'wardrobe') {
  const r = render(<App />);
  fireEvent.click(document.querySelector(`[data-product="${product}"]`) as HTMLElement);
  fireEvent.click(
    within(document.querySelector(`[data-model="${model}"]`) as HTMLElement).getByRole('button', {
      name: new RegExp(uz['start.choose']),
    }),
  );
  return r;
}

/** staff sign in on the kiosk with ?mode=staff; they start on the same model screens */
function renderStaff(model = 'modest-wardrobe', product = 'wardrobe') {
  setUrl('?mode=staff');
  return renderApp(model, product);
}

const sizes = () => screen.getByTestId('bazis-sizes');
const pickSize = (label: string) =>
  fireEvent.click(within(sizes()).getByRole('radio', { name: label }));
const SMALL = '55 × 140 × 40 sm';

// ---------------------------------------------------------------------------------------------

describe('shell', () => {
  it("Uzbek, step pills of a collection model: Joy, Rang, Ko'rib chiqish", () => {
    renderApp();
    expect(screen.getByText(uz['app.title'])).toBeTruthy();
    const pills = within(screen.getByRole('navigation')).getAllByRole('button');
    expect(pills.map((p) => p.textContent?.replace(/^\d/, ''))).toEqual([
      uz['step.size'],
      uz['step.color'],
      uz['step.review'],
    ]);
    for (const p of pills) expect(p.hasAttribute('disabled')).toBe(false);
  });

  it('switches to Russian', () => {
    renderApp();
    fireEvent.click(screen.getByRole('button', { name: ru['lang.ru'] }));
    expect(screen.getByRole('heading', { name: ru['step.size.title.wardrobe'] })).toBeTruthy();
    expect(screen.getByRole('radiogroup', { name: ru['summary.size'] })).toBeTruthy();
  });
});

describe('start screen (step 0): collections, not types (ADR-025 M-2)', () => {
  it('three products; the wardrobe lists the MODEST collection, no "Noldan boshlash"', () => {
    render(<App />);
    expect(screen.getByTestId('start-screen')).toBeTruthy();
    expect(screen.getByRole('heading', { name: uz['start.whatTitle'] })).toBeTruthy();
    expect(document.querySelectorAll('[data-product]')).toHaveLength(3);
    expect([...document.querySelectorAll('.product-card-count')].map((e) => e.textContent)).toEqual(
      ['4 ta tayyor model', '2 ta tayyor model', '3 ta tayyor model'],
    );
    fireEvent.click(document.querySelector('[data-product="wardrobe"]') as HTMLElement);
    expect(screen.getByRole('heading', { name: 'MODEST kolleksiyasi' })).toBeTruthy();
    expect(screen.getAllByTestId('model-thumb')).toHaveLength(4);
    expect([...document.querySelectorAll('.model-meta h2')].map((e) => e.textContent)).toEqual([
      'Garderob MODEST',
      'Ofis shkafi MODEST',
      'Ofis shkafi MODEST, ochiq tepa',
      'Kombinatsiyalangan shkaf MODEST',
    ]);
    // two heights of the wardrobe; one size for the others
    expect([...document.querySelectorAll('.model-width')].map((e) => e.textContent)).toEqual([
      '140–180 sm',
      '72 × 180 × 35 sm',
      '72 × 140 × 35 sm',
      '80 × 180 × 40 sm',
    ]);
    expect(screen.queryByRole('button', { name: uz['start.scratch'] })).toBeNull();
  });

  it('picking a model loads it and goes to step 1', () => {
    renderApp('modest-combined');
    expect(screen.queryByTestId('start-screen')).toBeNull();
    expect(tab(uz['step.size']).getAttribute('aria-current')).toBe('step');
    expect([stub().dataset.width, stub().dataset.height, stub().dataset.depth]).toEqual([
      '800',
      '1800',
      '400',
    ]);
  });

  it('staff start on the same screens (no configuration from scratch any more)', () => {
    setUrl('?mode=staff');
    render(<App />);
    expect(screen.getByTestId('start-screen')).toBeTruthy();
    fireEvent.click(document.querySelector('[data-product="pedestal"]') as HTMLElement);
    expect([...document.querySelectorAll('.model-meta h2')].map((e) => e.textContent)).toEqual([
      'Tumba MODEST 3',
      'Tumba MODEST 2',
    ]);
  });
});

describe('step 1 "Joy": the sizes Dafna drew', () => {
  it('the wardrobe: 180 and 140 high; a chip changes the model', () => {
    renderApp();
    const chips = within(sizes()).getAllByRole('radio');
    expect(chips.map((c) => [c.textContent, c.getAttribute('aria-checked')])).toEqual([
      ['55 × 180 × 40 sm', 'true'],
      [SMALL, 'false'],
    ]);
    pickSize(SMALL);
    expect(stub().dataset.height).toBe('1400');
    expect(screen.getByTestId('summary').textContent).toContain(SMALL);
  });

  it('the desk: six sizes, 120 × 75 × 60 first chosen', () => {
    renderApp('modest-desk', 'desk');
    expect(
      within(sizes())
        .getAllByRole('radio')
        .map((c) => c.textContent),
    ).toEqual([
      '80 × 75 × 60 sm',
      '100 × 75 × 60 sm',
      '120 × 75 × 60 sm',
      '140 × 75 × 60 sm',
      '80 × 75 × 47 sm',
      '100 × 75 × 47 sm',
    ]);
    expect(
      within(sizes()).getByRole('radio', { name: '120 × 75 × 60 sm' }).getAttribute('aria-checked'),
    ).toBe('true');
  });

  it('a pedestal: its one size as one chip', () => {
    renderApp('modest-pedestal-3', 'pedestal');
    expect(
      within(sizes())
        .getAllByRole('radio')
        .map((c) => c.textContent),
    ).toEqual(['40 × 52 × 45 sm']);
  });
});

describe('step 2 "Rang": the collection\'s decor', () => {
  it('Kashemir, chosen; no door colour toggle', () => {
    renderApp();
    fireEvent.click(tab(uz['step.color']));
    const card = document.querySelector('[data-card="color"]') as HTMLElement;
    expect(card.textContent).toContain('MODEST kolleksiyasining rangi');
    const swatches = card.querySelectorAll('[data-material]');
    expect([...swatches].map((s) => s.getAttribute('data-material'))).toEqual([
      'ldsp_kashemir_5981_16',
    ]);
    expect(card.textContent).toContain('Kashemir');
    expect(screen.queryByRole('switch', { name: uz['c.doorsOther'] })).toBeNull();
  });
});

describe('customer words', () => {
  it.each(['size', 'color'])('step "%s" has no codes or engineering words', (step) => {
    renderApp();
    fireEvent.click(tab(uz[`step.${step}` as 'step.size']));
    const text = (document.querySelector('.panel')?.textContent ?? '').toLowerCase();
    for (const w of CUSTOMER_BANNED_WORDS) expect(text, w).not.toContain(w);
    expect(text).not.toMatch(/[a-z]+_[a-z_]+/); // no option / issue codes
  });
});

describe('units', () => {
  it('customer overlay in whole sm, staff in mm', () => {
    renderApp();
    expect(document.querySelector('[data-dim="width"]')?.textContent).toBe('55 sm');
    expect(screen.getByTestId('summary').textContent).toContain('55 × 180 × 40 sm');
    cleanup();
    renderStaff();
    expect(document.querySelector('[data-dim="width"]')?.textContent).toBe('550 mm');
    expect(screen.getByTestId('summary').textContent).toContain('550 × 1800 × 400 mm');
  });
});

describe('global customer actions', () => {
  it('"Konsultant chaqirish" and the "Orqaga" pill on steps 1–2', () => {
    renderApp();
    for (const key of ['step.size', 'step.color'] as const) {
      fireEvent.click(tab(uz[key]));
      // D-4.1: no "Tayyor — ko'rib chiqish" in the footer; the step pill opens the review
      expect(screen.queryByRole('button', { name: uz['nav.readyReview'] })).toBeNull();
      expect(screen.getByRole('button', { name: uz['consultant.call'] })).toBeTruthy();
      // "Orqaga" is a pill (shape), never a bare underlined link
      expect(screen.getByRole('button', { name: uz['nav.back'] }).className).toContain(
        'btn-secondary',
      );
    }
  });

  it('consultant: honest modal (1408), event fired, configuration kept', () => {
    const events: Event[] = [];
    const on = (e: Event) => events.push(e);
    window.addEventListener('dafna:consultant-request', on);
    try {
      renderApp();
      pickSize(SMALL);
      fireEvent.click(screen.getByRole('button', { name: uz['consultant.call'] }));
      expect(events).toHaveLength(1);
      const dialog = screen.getByRole('dialog', { name: uz['consultant.call'] });
      expect(dialog.textContent).toContain('1408');
      fireEvent.click(within(dialog).getByRole('button', { name: uz['consultant.close'] }));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(stub().dataset.height).toBe('1400');
    } finally {
      window.removeEventListener('dafna:consultant-request', on);
    }
  });

  it('staff: no consultant button', () => {
    renderStaff();
    expect(screen.queryByRole('button', { name: uz['consultant.call'] })).toBeNull();
  });
});

describe('theme', () => {
  it('customer: Dark by default; Light / Dark switch available, configuration kept', () => {
    renderApp();
    expect(document.documentElement.dataset.theme).toBe('dark');
    pickSize(SMALL);
    fireEvent.click(screen.getByRole('button', { name: uz['theme.dark'] }));
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(stub().dataset.height).toBe('1400');
    expect(tab(uz['step.size']).getAttribute('aria-current')).toBe('step');
  });

  it('staff switch keeps the configuration; logo swaps', () => {
    renderStaff();
    const logo = () => screen.getByAltText(uz['app.brand']).getAttribute('src') ?? '';
    pickSize('550 × 1400 × 400 mm');
    expect(logo()).toMatch(/dafna-logo-white\.svg$/);
    fireEvent.click(screen.getByRole('button', { name: uz['theme.dark'] }));
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(logo()).toMatch(/dafna-logo\.svg$/);
    expect(stub().dataset.height).toBe('1400');
  });
});

describe('staff engineering controls', () => {
  const settings = () => screen.getByTestId('staff-settings');
  const openSettings = () =>
    fireEvent.click(within(settings()).getByRole('button', { name: uz['staff.settings'] }));

  it('"Xodim sozlamalari" is collapsed by default; customers never see it', () => {
    renderStaff();
    expect(
      within(settings())
        .getByRole('button', { name: uz['staff.settings'] })
        .getAttribute('aria-expanded'),
    ).toBe('false');
    cleanup();
    setUrl('');
    renderApp();
    expect(screen.queryByTestId('staff-settings')).toBeNull();
  });

  it("a collection model's parameters (size, decor), the issues and the order draft JSON", () => {
    renderStaff();
    openSettings();
    const seen = new Set<string>();
    const collect = () =>
      settings()
        .querySelectorAll('[data-param]')
        .forEach((e) => seen.add(e.getAttribute('data-param') ?? ''));
    collect();
    expect(within(settings()).getByRole('button', { name: uz['staff.download'] })).toBeTruthy();
    expect(within(settings()).getByText(uz['staff.issues'])).toBeTruthy();
    fireEvent.click(tab(uz['step.color']));
    collect(); // the open state is kept between steps
    expect([...seen].sort()).toEqual(['decor', 'size']);
  });
});

describe('presentation and flow', () => {
  const skip = () => screen.queryByRole('button', { name: uz['present.skip'] });

  it('configurator -> presentation -> ready_to_confirm -> contact; panel hidden', () => {
    renderApp();
    fireEvent.click(tab(uz['step.review']));
    expect(flow()).toBe('presentation');
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(stub().dataset.reveal).toBe('full');
    fireEvent.click(skip() as HTMLElement);
    expect(flow()).toBe('ready_to_confirm');
    fireEvent.click(screen.getByRole('button', { name: uz['present.confirm'] }));
    expect(flow()).toBe('contact');
    expect(screen.getByRole('dialog', { name: uz['contact.title'] })).toBeTruthy();
    expect(screen.getByTestId('contact-submit')).toBeTruthy();
  });

  it('the review pill opens the presentation; edit returns to the last step (Rang) with nothing lost', () => {
    renderApp();
    pickSize(SMALL);
    fireEvent.click(tab(uz['step.review']));
    expect(flow()).toBe('presentation');
    fireEvent.click(skip() as HTMLElement);
    fireEvent.click(screen.getByRole('button', { name: uz['present.edit'] }));
    expect(flow()).toBe('configurator');
    expect(tab(uz['step.color']).getAttribute('aria-current')).toBe('step');
    expect(stub().dataset.height).toBe('1400');
  });

  it('same configuration again: no animation; after an edit: short version', () => {
    renderApp();
    fireEvent.click(tab(uz['step.review']));
    fireEvent.click(skip() as HTMLElement);
    fireEvent.click(screen.getByRole('button', { name: uz['present.edit'] }));
    fireEvent.click(tab(uz['step.review']));
    expect(stub().dataset.reveal).toBe('none');
    fireEvent.click(screen.getByRole('button', { name: uz['present.edit'] }));
    fireEvent.click(tab(uz['step.size']));
    pickSize(SMALL);
    fireEvent.click(tab(uz['step.review']));
    expect(stub().dataset.reveal).toBe('short');
  });

  it('prefers-reduced-motion: final state directly', () => {
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }));
    try {
      renderApp();
      fireEvent.click(tab(uz['step.review']));
      expect(stub().dataset.reveal).toBe('instant');
      expect(skip()).toBeNull();
      expect(flow()).toBe('ready_to_confirm');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('presentation — designer final (D-4)', () => {
  const skip = () => screen.queryByRole('button', { name: uz['present.skip'] });

  it('candy layer present, no success icon, no dimension overlay; title + size and decor line', () => {
    renderApp();
    fireEvent.click(tab(uz['step.review']));
    expect(document.querySelector('canvas.confetti')).not.toBeNull(); // candy celebration layer
    expect(document.querySelector('.present-title-icon')).toBeNull();
    expect(document.querySelectorAll('[data-dim]').length).toBe(0);
    const head = screen.getByTestId('present-title');
    expect(head.textContent).toContain(uz['present.title']);
    expect(head.textContent).toContain(uz['present.subtitle']);
    // D-5: overall size (sm) next to the decor
    expect(screen.getByTestId('present-summary-line').textContent).toBe(
      '55 × 180 × 40 sm · Rang: Kashemir',
    );
  });

  it('a desk: its own line under the title', () => {
    renderApp('modest-desk', 'desk');
    fireEvent.click(tab(uz['step.review']));
    expect(screen.getByTestId('present-title').textContent).toContain(uz['present.subtitle.desk']);
    expect(screen.getByTestId('present-summary-line').textContent).toBe(
      '120 × 75 × 60 sm · Rang: Kashemir',
    );
  });

  it('"Tasdiqlash" (success) appears only after the doors close; skip is a text button', () => {
    renderApp();
    fireEvent.click(tab(uz['step.review']));
    expect(screen.queryByRole('button', { name: uz['present.confirm'] })).toBeNull();
    expect(skip()?.className).toContain('btn-secondary');
    fireEvent.click(skip() as HTMLElement);
    const confirm = screen.getByRole('button', { name: uz['present.confirm'] });
    expect(confirm.className).toContain('btn-success');
    expect(screen.getByRole('button', { name: uz['present.edit'] }).className).toContain(
      'btn-secondary',
    );
    expect(skip()).toBeNull();
  });

  it('staff: size in mm + decor line', () => {
    renderStaff();
    fireEvent.click(tab(uz['step.review']));
    expect(screen.getByTestId('present-summary-line').textContent).toBe(
      '550 × 1800 × 400 mm · Rang: Kashemir',
    );
  });
});

describe('D-4.1 navigation', () => {
  it('"Orqaga" on step 1 returns to the start screen (customers and staff)', () => {
    renderApp();
    fireEvent.click(screen.getByRole('button', { name: uz['nav.back'] }));
    expect(screen.getByTestId('start-screen')).toBeTruthy();
    cleanup();
    renderStaff();
    fireEvent.click(screen.getByRole('button', { name: uz['nav.back'] }));
    expect(screen.getByTestId('start-screen')).toBeTruthy();
  });
});

describe('D-13 kiosk safety: idle reset and the staff sign-in (D-38)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const fake = () =>
    vi.useFakeTimers({
      toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'Date'],
    });
  const wait = (s: number) =>
    act(() => {
      vi.advanceTimersByTime(s * 1000);
    });

  it('a customer who walks away: warning, a touch keeps the session, then a full reset', () => {
    fake();
    renderApp();
    wait(99);
    expect(screen.queryByTestId('idle-warning')).toBeNull();
    wait(2);
    expect(screen.getByTestId('idle-warning').textContent).toContain(uz['idle.title']);
    fireEvent.pointerDown(document.body);
    wait(1);
    expect(screen.queryByTestId('idle-warning')).toBeNull();
    wait(121);
    // back on the start screen of a fresh session
    expect(screen.getByRole('heading', { name: uz['start.whatTitle'] })).toBeTruthy(); // D-24
    expect(screen.queryByTestId('idle-warning')).toBeNull();
  });

  it('the untouched start screen never shows the idle warning', () => {
    fake();
    render(<App />);
    wait(300);
    expect(screen.queryByTestId('idle-warning')).toBeNull();
  });

  it('holding the logo asks for a staff sign-in (D-38); the server decides; leaving signs out', async () => {
    let good = false;
    const calls: { url: string; body: Record<string, unknown> }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        const body = JSON.parse(String(init.body ?? '{}')) as Record<string, unknown>;
        calls.push({ url, body });
        if (body.action === 'logout') return new Response(JSON.stringify({ ok: true }));
        return new Response(
          JSON.stringify(
            good
              ? { user: { login: 'aziz', name: 'Aziz', role: 'manager' } }
              : { error: { code: 'wrong_login' } },
          ),
          { status: good ? 200 : 401 },
        );
      }),
    );
    fake();
    renderApp();
    const logo = screen.getByTestId('brand-logo');
    fireEvent.pointerDown(logo);
    wait(1);
    fireEvent.pointerUp(logo); // released early: nothing
    expect(screen.queryByTestId('staff-login')).toBeNull();
    fireEvent.pointerDown(logo);
    wait(3);
    expect(screen.getByTestId('staff-login')).toBeTruthy();
    vi.useRealTimers();
    const enter = (password: string) => {
      fireEvent.change(screen.getByTestId('staff-login-name'), { target: { value: 'aziz' } });
      fireEvent.change(screen.getByTestId('staff-login-password'), {
        target: { value: password },
      });
      fireEvent.click(screen.getByTestId('pin-ok'));
    };
    enter('wrong-pass');
    expect(await screen.findByText(uz['pin.error.wrong_login'])).toBeTruthy();
    expect(screen.queryByTestId('staff-exit')).toBeNull();
    good = true;
    enter('right-pass');
    expect(await screen.findByTestId('staff-exit')).toBeTruthy();
    const signIns = calls.filter((c) => c.url === '/api/auth' && c.body.action === 'login');
    expect(signIns.map((c) => c.body.password)).toEqual(['wrong-pass', 'right-pass']);
    // the password is never part of the page
    expect(document.body.innerHTML).not.toContain('right-pass');
    fireEvent.click(screen.getByTestId('staff-exit'));
    expect(screen.queryByTestId('staff-exit')).toBeNull();
    expect(screen.getByRole('heading', { name: uz['start.whatTitle'] })).toBeTruthy(); // D-24
    // a kiosk is shared: leaving staff mode signs out
    expect(calls.some((c) => c.body.action === 'logout')).toBe(true);
  });

  it('the logo really takes a press (no pointer-events: none on it)', async () => {
    const css = (await import('./styles.css?raw')).default;
    const rule = /\.brand-logo\s*\{([^}]*)\}/.exec(css)![1]!;
    expect(rule).not.toMatch(/pointer-events:\s*none/);
  });
});
