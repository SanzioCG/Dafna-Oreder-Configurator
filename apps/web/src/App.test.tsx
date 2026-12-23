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

/** founder 2026-12-21: a product of several collections lists them as rows - open the model's */
const openCollection = (family: string) => {
  const row = document.querySelector(`[data-testid="collection-${family}"]`) as HTMLElement | null;
  if (row?.getAttribute('aria-expanded') === 'false') fireEvent.click(row);
};
const familyOf = (model: string) => (/cyber/i.test(model) ? 'CYBER' : 'MODEST');
/**
 * Renders the app and picks a collection model (ADR-025 M-2: a product's screen lists its
 * collections' models; default Garderob MODEST, sizes 50 × 40 × 183 / 50 × 40 × 220 sm, founder 2026-12-04).
 */
function renderApp(model = 'modest-wardrobe', product = 'wardrobe') {
  const r = render(<App />);
  fireEvent.click(document.querySelector(`[data-product="${product}"]`) as HTMLElement);
  openCollection(familyOf(model));
  // Figma B7: the whole model card is the button
  fireEvent.click(document.querySelector(`[data-model="${model}"]`) as HTMLElement);
  return r;
}

/** staff sign in on the kiosk with ?mode=staff; they start on the same model screens */
function renderStaff(model = 'modest-wardrobe', product = 'wardrobe') {
  setUrl('?mode=staff');
  return renderApp(model, product);
}

/** founder 2026-12-01: one row of chips per dimension - Kenglik, Chuqurlik, Balandlik */
const row = (labelKey: 'param.width' | 'param.depth' | 'param.height') =>
  screen.getByRole('radiogroup', { name: uz[labelKey] });
const chips = (labelKey: 'param.width' | 'param.depth' | 'param.height') =>
  within(row(labelKey))
    .getAllByRole('radio')
    .map((c) => [c.textContent, c.getAttribute('aria-checked')]);
const pick = (labelKey: 'param.width' | 'param.depth' | 'param.height', label: string) =>
  fireEvent.click(within(row(labelKey)).getByRole('radio', { name: label }));
/** the 140 high wardrobe */
const pickTall = () => pick('param.height', '220 sm');
const TALL = '50 × 40 × 220 sm';

// ---------------------------------------------------------------------------------------------

describe('shell', () => {
  it("Uzbek, step pills of a collection model: Joy, Ichki, Rang, Mexanizmlar, Ko'rib chiqish", () => {
    renderApp();
    expect(screen.getByText(uz['app.title'])).toBeTruthy();
    const pills = within(screen.getByRole('navigation')).getAllByRole('button');
    // founder 2026-12-01: a model with a door shows its own mechanisms before the review;
    // 2026-12-05: "Ichki" (what the compartments hold) right after "Joy"
    expect(pills.map((p) => p.textContent?.replace(/^\d/, ''))).toEqual([
      uz['step.size'],
      uz['step.interior'],
      uz['step.color'],
      uz['step.hardware'],
      uz['step.review'],
    ]);
    for (const p of pills) expect(p.hasAttribute('disabled')).toBe(false);
  });

  it('switches to Russian', () => {
    renderApp();
    fireEvent.click(screen.getByRole('button', { name: ru['lang.ru'] }));
    expect(screen.getByRole('heading', { name: ru['step.size.title.bazis'] })).toBeTruthy();
    expect(screen.getByRole('radiogroup', { name: ru['param.width'] })).toBeTruthy();
    expect(screen.getByRole('radiogroup', { name: ru['param.depth'] })).toBeTruthy();
  });
});

describe('start screen (step 0): collections, not types (ADR-025 M-2)', () => {
  it('three products; the wardrobe lists the MODEST collection, no "Noldan boshlash"', () => {
    render(<App />);
    expect(screen.getByTestId('start-screen')).toBeTruthy();
    expect(screen.getByRole('heading', { name: uz['start.whatTitle'] })).toBeTruthy();
    expect(document.querySelectorAll('[data-product]')).toHaveLength(3);
    expect([...document.querySelectorAll('.product-card-count')].map((e) => e.textContent)).toEqual(
      // + CYBER's five cabinets (2026-12-21)
      // + the electric desk (ADR-042)
      ['9 ta tayyor model', '2 ta tayyor model', '4 ta tayyor model'],
    );
    fireEvent.click(document.querySelector('[data-product="wardrobe"]') as HTMLElement);
    // founder 2026-12-21: the collections are rows; MODEST's opens its four models
    expect(screen.getByTestId('collection-CYBER')).toBeTruthy();
    fireEvent.click(screen.getByTestId('collection-MODEST'));
    expect(screen.getAllByTestId('model-thumb')).toHaveLength(4);
    // MODEST's four (CYBER's five: src/start/products.test.tsx)
    const modest = '[data-collection="MODEST"] ';
    expect(
      [...document.querySelectorAll(`${modest}.model-name`)].map((e) => e.textContent),
    ).toEqual([
      'Garderob MODEST',
      'Ofis shkafi MODEST',
      'Ofis shkafi MODEST, ochiq tepa',
      'Kombinatsiyalangan shkaf MODEST',
    ]);
    // founder 2026-12-01: each model's widths, and how many sizes it is sold in
    const widths = [...document.querySelectorAll(`${modest}.model-width`)].map(
      (e) => e.textContent!,
    );
    // Figma B7: a range never breaks after "–" nor before its unit
    expect(widths[0]).toBe('50\u2060–\u2060100 × 40\u2060–\u206060 × 150\u2060–\u2060220\u00a0sm');
    expect(widths.map((w) => w.replace(/\u2060/g, '').replace(/\u00a0/g, ' '))).toEqual([
      // Figma B7: every dimension's range
      '50–100 × 40–60 × 150–220 sm',
      '50–100 × 40–60 × 150–220 sm',
      '50–100 × 40–60 × 150–220 sm',
      '80–100 × 40–60 × 150–220 sm',
    ]);
    expect(
      [...document.querySelectorAll(`${modest}.model-parts`)].map((e) => e.textContent),
    ).toEqual(["240 xil o'lcham", "240 xil o'lcham", "240 xil o'lcham", "120 xil o'lcham"]);
    expect(screen.queryByRole('button', { name: uz['start.scratch'] })).toBeNull();
  });

  it('picking a model loads it and goes to step 1', () => {
    renderApp('modest-combined');
    expect(screen.queryByTestId('start-screen')).toBeNull();
    expect(tab(uz['step.size']).getAttribute('aria-current')).toBe('step');
    expect([stub().dataset.width, stub().dataset.height, stub().dataset.depth]).toEqual([
      '800',
      '1830',
      '400',
    ]);
  });

  it('staff start on the same screens (no configuration from scratch any more)', () => {
    setUrl('?mode=staff');
    render(<App />);
    expect(screen.getByTestId('start-screen')).toBeTruthy();
    fireEvent.click(document.querySelector('[data-product="pedestal"]') as HTMLElement);
    expect([...document.querySelectorAll('.model-name')].map((e) => e.textContent)).toEqual([
      'Tumba MODEST 3',
      'Tumba MODEST 2',
    ]);
  });
});

describe('step 1 "Joy": a row per dimension, every value a choice (founder 2026-12-01)', () => {
  it('the wardrobe (founder 2026-12-04/05): Kenglik 50-100, Chuqurlik 40-60, Balandlik 150-220', () => {
    renderApp();
    expect(chips('param.width')).toEqual([
      ['50 sm', 'true'],
      ['60 sm', 'false'],
      ['70 sm', 'false'],
      ['80 sm', 'false'],
      ['90 sm', 'false'],
      ['100 sm', 'false'],
    ]);
    expect(chips('param.depth')).toEqual([
      ['40 sm', 'true'],
      ['45 sm', 'false'],
      ['50 sm', 'false'],
      ['55 sm', 'false'],
      ['60 sm', 'false'],
    ]);
    expect(chips('param.height')).toEqual([
      ['150 sm', 'false'],
      ['160 sm', 'false'],
      ['170 sm', 'false'],
      ['183 sm', 'true'],
      ['190 sm', 'false'],
      ['200 sm', 'false'],
      ['210 sm', 'false'],
      ['220 sm', 'false'],
    ]);
    // the rows in this order: width, depth, height
    expect(
      [...document.querySelectorAll('[data-card="size"] [data-param]')].map((e) =>
        e.getAttribute('data-param'),
      ),
    ).toEqual(['width', 'depth', 'height']);
    pickTall();
    expect(stub().dataset.height).toBe('2200');
    expect(screen.getByTestId('summary').textContent).toContain(TALL);
    // a chip changes that dimension only
    pick('param.width', '60 sm');
    pick('param.depth', '50 sm');
    expect([stub().dataset.width, stub().dataset.depth, stub().dataset.height]).toEqual([
      '600',
      '500',
      '2200',
    ]);
  });

  it('the desk: 5 widths, 4 depths (46,5 as Dafna draws it), 70 / 75 / 80 / 85 high', () => {
    renderApp('modest-desk', 'desk');
    expect(chips('param.width').map(([v]) => v)).toEqual([
      '80 sm',
      '100 sm',
      '120 sm',
      '140 sm',
      '160 sm',
    ]);
    expect(chips('param.depth')).toEqual([
      ['46,5 sm', 'false'],
      ['50 sm', 'false'],
      ['60 sm', 'true'],
      ['70 sm', 'false'],
    ]);
    expect(chips('param.height')).toEqual([
      ['70 sm', 'false'],
      ['75 sm', 'true'],
      ['80 sm', 'false'],
      ['85 sm', 'false'],
    ]);
    pick('param.width', '160 sm');
    pick('param.depth', '46,5 sm');
    expect([stub().dataset.width, stub().dataset.depth]).toEqual(['1600', '465']);
  });

  it('a pedestal: 3 widths and, on "Tortmalar", its drawers 2 / 3 / 4; the office its shelves 3 / 4 / 5', () => {
    renderApp('modest-pedestal-3', 'pedestal');
    expect(chips('param.width')).toEqual([
      ['40 sm', 'true'],
      ['45 sm', 'false'],
      ['50 sm', 'false'],
    ]);
    // ADR-044: one depth and one height only - told, not offered as a choice of one
    for (const key of ['param.depth', 'param.height'] as const)
      expect(screen.queryByRole('radiogroup', { name: uz[key] })).toBeNull();
    expect(screen.getByTestId('chosen-depth').textContent).toBe('45 sm');
    expect(screen.getByTestId('chosen-height').textContent).toBe('52 sm');
    const counts = (labelKey: 'param.drawerCount' | 'param.shelfCount') =>
      within(screen.getByRole('radiogroup', { name: uz[labelKey] }))
        .getAllByRole('radio')
        .map((c) => [
          c.getAttribute('aria-label') ?? c.textContent,
          c.getAttribute('aria-checked'),
        ]);
    // founder 2026-12-05: the counts are chosen on the next step, not on "Joy"
    expect(screen.queryByRole('radiogroup', { name: uz['param.drawerCount'] })).toBeNull();
    fireEvent.click(tab(uz['step.interior.pedestal']));
    // Figma B1: "Nechta tortma kerak?" - the drawers drawn, a row per count with what it suits
    expect(screen.getByRole('heading', { name: uz['step.interior.title.drawers'] })).toBeTruthy();
    expect(screen.getByTestId('pedestal-schema').children).toHaveLength(3);
    expect(counts('param.drawerCount')).toEqual([
      ['2 tortma', 'false'],
      ['3 tortma', 'true'],
      ['4 tortma', 'false'],
    ]);
    expect(screen.getByTestId('bazis-drawers').textContent).toContain(uz['c.drawers.hint.4']);
    fireEvent.click(
      within(screen.getByRole('radiogroup', { name: uz['param.drawerCount'] })).getByRole('radio', {
        name: '4 tortma',
      }),
    );
    expect(counts('param.drawerCount')[2]).toEqual(['4 tortma', 'true']);
    expect(screen.getByTestId('pedestal-schema').children).toHaveLength(4);
    cleanup();
    renderApp('modest-office');
    fireEvent.click(tab(uz['step.interior']));
    expect(counts('param.shelfCount')).toEqual([
      ['3', 'false'],
      ['4', 'true'],
      ['5', 'false'],
    ]);
  });
});

describe('"Joy" UX (founder 2026-12-05): chips only, the chosen value, notes from the rules', () => {
  it('customer: chips only (no stepper, no range), "Kenglik · 50 sm", the size and price line', () => {
    renderApp();
    expect(screen.getByRole('heading', { name: uz['step.size.title.bazis'] })).toBeTruthy();
    expect(screen.getByText(uz['step.size.hint.bazis'])).toBeTruthy();
    expect(screen.queryByTestId('value-stepper')).toBeNull();
    expect(document.querySelector('.stepper-range')).toBeNull();
    expect(document.querySelector('[data-card="size"] input[type="range"]')).toBeNull();
    // every row its template's customerValues, in a grid that wraps (8 heights: 4 + 4)
    expect(chips('param.height')).toHaveLength(8);
    expect(row('param.height').style.getPropertyValue('--cols')).toBe('4');
    expect(row('param.width').style.getPropertyValue('--cols')).toBe('6');
    expect(screen.getByTestId('chosen-width').textContent).toBe('50 sm');
    pick('param.width', '80 sm');
    expect(screen.getByTestId('chosen-width').textContent).toBe('80 sm');
    expect(screen.getByTestId('size-price').textContent).toContain('80 × 40 × 183 sm');
  });

  it('the notes follow the template: the post from 90, two leaves over 60, the pull-out under 55', () => {
    renderApp();
    const note = (k: string) => screen.queryByTestId(`note-${k}`);
    // 50 wide, 40 deep: one door, no post; the clothes on the pull-out hanger
    expect(note('c.hint.post')).toBeNull();
    expect(note('c.hint.twoLeaves')).toBeNull();
    expect(note('c.hint.pullOut')?.textContent).toBe(uz['c.hint.pullOut']);
    // 70: the door in two leaves (a door is at most 60 cm), no post yet
    pick('param.width', '70 sm');
    expect(note('c.hint.twoLeaves')?.textContent).toBe(uz['c.hint.twoLeaves']);
    expect(note('c.hint.post')).toBeNull();
    // 90: the post in the middle
    pick('param.width', '90 sm');
    expect(note('c.hint.post')?.textContent).toBe(uz['c.hint.post']);
    // 60 deep: a rail across, no pull-out note
    pick('param.depth', '60 sm');
    expect(note('c.hint.pullOut')).toBeNull();
    expect(note('c.hint.flangeRail')?.textContent).toBe(uz['c.hint.flangeRail']);
    // Figma B2: each note has its icon
    expect(note('c.hint.post')?.querySelector('.size-note-icon svg')).toBeTruthy();
    expect(note('c.hint.flangeRail')?.querySelector('.size-note-icon svg')).toBeTruthy();
    // the office (shelves, no hanging) never says it
    cleanup();
    renderApp('modest-office');
    expect(note('c.hint.pullOut')).toBeNull();
    expect(note('c.hint.flangeRail')).toBeNull();
  });
});

describe('step 2 "Ichki": what each compartment holds (founder 2026-12-05)', () => {
  const fills = () =>
    within(screen.getByTestId('bazis-fills'))
      .getAllByRole('radio')
      .map((c) => [c.getAttribute('data-preset'), c.getAttribute('aria-checked')]);
  // Figma B1: the schema's compartments (named by their part, drawn with their fill)
  const parts = () =>
    within(screen.getByTestId('bazis-parts'))
      .getAllByRole('radio')
      .map((c) => c.getAttribute('aria-label'));
  const drawn = () =>
    within(screen.getByTestId('bazis-parts'))
      .getAllByRole('radio')
      .map((c) => c.getAttribute('data-preset'));

  it('the wardrobe: one compartment up to 80 cm, left / right from 90; each its own fill', () => {
    renderApp();
    fireEvent.click(tab(uz['step.interior']));
    // the doors open on this step, the compartments can be tapped in 3D
    expect(stub().dataset.doorsOpen).toBe('true');
    // one compartment: the schema has one part, no number badge
    expect(parts()).toEqual(['1']);
    expect(document.querySelector('.schema-badge')).toBeNull();
    expect(fills()).toEqual([
      ['long_hang', 'true'],
      ['short_hang', 'false'],
      ['shelves', 'false'],
    ]);
    // long clothes everywhere: no shelves' count to choose
    expect(screen.queryByRole('radiogroup', { name: uz['param.shelfCount'] })).toBeNull();
    fireEvent.click(tab(uz['step.size']));
    pick('param.width', '100 sm');
    fireEvent.click(tab(uz['step.interior']));
    expect(parts()).toEqual([uz['c.partLeft'], uz['c.partRight']]);
    expect(stub().dataset.presets).toBe('long_hang,long_hang');
    expect(stub().dataset.rails).toBe('2');
    // the right one: shelves - the count appears, the left keeps its long clothes
    fireEvent.click(
      within(screen.getByTestId('bazis-parts')).getByRole('radio', { name: uz['c.partRight'] }),
    );
    fireEvent.click(document.querySelector('[data-testid="bazis-fills"] [data-preset="shelves"]')!);
    expect(stub().dataset.presets).toBe('long_hang,shelves');
    expect(drawn()).toEqual(['long_hang', 'shelves']);
    expect(stub().dataset.rails).toBe('1');
    expect(fills()[2]).toEqual(['shelves', 'true']);
    const count = screen.getByRole('radiogroup', { name: uz['param.shelfCount'] });
    expect(
      within(count)
        .getAllByRole('radio')
        .map((c) => c.textContent),
    ).toEqual(['3', '4', '5']);
    // the left: short clothes + shelves
    fireEvent.click(
      within(screen.getByTestId('bazis-parts')).getByRole('radio', { name: uz['c.partLeft'] }),
    );
    fireEvent.click(
      document.querySelector('[data-testid="bazis-fills"] [data-preset="short_hang"]')!,
    );
    expect(stub().dataset.presets).toBe('short_hang,shelves');
    expect(drawn()).toEqual(['short_hang', 'shelves']);
    // Figma B1: the shelves' count is the selected "Javonlar" compartment's
    expect(screen.queryByRole('radiogroup', { name: uz['param.shelfCount'] })).toBeNull();
  });

  it('CYBER office (2026-12-21): the shelves behind the doors and in the open part', () => {
    renderApp('cyber-office');
    fireEvent.click(tab(uz['step.interior']));
    expect(screen.getByText(uz['step.interior.title.zones'])).toBeTruthy();
    const closed = document.querySelector('[data-param="shelvesClosed"]') as HTMLElement;
    const open = document.querySelector('[data-param="shelvesOpen"]') as HTMLElement;
    expect([...closed.querySelectorAll('button')].map((b) => b.textContent)).toEqual([
      '0',
      '1',
      '2',
    ]);
    expect([...open.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['1', '2', '3']);
    expect(screen.queryByTestId('bazis-fills')).toBeNull();
  });
});

describe('step 2 "Rang": the collection\'s decors (founder 2026-12-01)', () => {
  it('five decors, Kashemir chosen; no door colour toggle; a swatch recolours the boards', () => {
    renderApp();
    fireEvent.click(tab(uz['step.color']));
    const card = document.querySelector('[data-card="color"]') as HTMLElement;
    expect(card.textContent).toContain(uz['step.color.hint.bazis'].replace('{name}', 'MODEST'));
    const swatches = () => [...card.querySelectorAll('[data-material]')];
    expect(
      swatches()
        .map((s) => s.getAttribute('data-material'))
        .sort(),
    ).toEqual([
      'egger_h3710_st12_16',
      'egger_u963_st9_16',
      'ldsp_kashemir_5981_16',
      'ldsp_oak_sonoma_16',
      'ldsp_white_16',
    ]);
    expect(card.textContent).toContain('Kashemir');
    expect(screen.queryByRole('switch', { name: uz['c.doorsOther'] })).toBeNull();
    fireEvent.click(
      swatches().find((s) => s.getAttribute('data-material') === 'ldsp_oak_sonoma_16')!,
    );
    expect(screen.getByTestId('summary').textContent).toBeTruthy();
    fireEvent.click(tab(uz['step.review']));
    fireEvent.click(screen.getByRole('button', { name: uz['present.skip'] }));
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
    expect(document.querySelector('[data-dim="width"]')?.textContent).toBe('50 sm');
    expect(screen.getByTestId('summary').textContent).toContain('50 × 40 × 183 sm');
    cleanup();
    renderStaff();
    expect(document.querySelector('[data-dim="width"]')?.textContent).toBe('500 mm');
    expect(screen.getByTestId('summary').textContent).toContain('500 × 400 × 1830 mm');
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
      pickTall();
      fireEvent.click(screen.getByRole('button', { name: uz['consultant.call'] }));
      expect(events).toHaveLength(1);
      const dialog = screen.getByRole('dialog', { name: uz['consultant.call'] });
      expect(dialog.textContent).toContain('1408');
      fireEvent.click(within(dialog).getByRole('button', { name: uz['consultant.close'] }));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(stub().dataset.height).toBe('2200');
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
    pickTall();
    fireEvent.click(screen.getByRole('button', { name: uz['theme.dark'] }));
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(stub().dataset.height).toBe('2200');
    expect(tab(uz['step.size']).getAttribute('aria-current')).toBe('step');
  });

  it('staff switch keeps the configuration; logo swaps', () => {
    renderStaff();
    const logo = () => screen.getByAltText(uz['app.brand']).getAttribute('src') ?? '';
    // staff: the 8 heights are a stepper (founder 2026-12-05), 1830 -> 1900 -> ... -> 2200
    for (let i = 0; i < 5; i++)
      fireEvent.click(
        screen.getByRole('button', { name: `${uz['param.height']}: ${uz['control.increase']}` }),
      );
    expect(logo()).toMatch(/dafna-logo-white\.svg$/);
    fireEvent.click(screen.getByRole('button', { name: uz['theme.dark'] }));
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(logo()).toMatch(/dafna-logo\.svg$/);
    expect(stub().dataset.height).toBe('2200');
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
    expect([...seen].sort()).toEqual(['decor', 'depth', 'height', 'width']);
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
    pickTall();
    fireEvent.click(tab(uz['step.review']));
    expect(flow()).toBe('presentation');
    fireEvent.click(skip() as HTMLElement);
    fireEvent.click(screen.getByRole('button', { name: uz['present.edit'] }));
    expect(flow()).toBe('configurator');
    expect(tab(uz['step.color']).getAttribute('aria-current')).toBe('step');
    expect(stub().dataset.height).toBe('2200');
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
    pickTall();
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
      '50 × 40 × 183 sm · Rang: Kashemir',
    );
  });

  it('a desk: its own line under the title', () => {
    renderApp('modest-desk', 'desk');
    fireEvent.click(tab(uz['step.review']));
    expect(screen.getByTestId('present-title').textContent).toContain(uz['present.subtitle.desk']);
    expect(screen.getByTestId('present-summary-line').textContent).toBe(
      '120 × 60 × 75 sm · Rang: Kashemir',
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
      '500 × 400 × 1830 mm · Rang: Kashemir',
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
