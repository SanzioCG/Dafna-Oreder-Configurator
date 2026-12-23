import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { uz } from '../i18n/uz';
import type { SceneProps } from '../viewer/Scene';
import { offerBuiltInBoards, clearBoards } from '../testBoards';

// WebGL is not available in jsdom: a stub scene that exposes the generated parts.
vi.mock('../viewer/Scene', () => ({
  MM: 0.001,
  Scene: ({ view }: SceneProps) => (
    <div
      data-testid="viewer-stub"
      data-width={view.widthMm}
      data-height={view.heightMm}
      data-roles={[...new Set(view.result.panels.map((p) => p.role))].sort().join(',')}
    />
  ),
}));

const { App } = await import('../App');

// D-37: the colour tests run against the built-in decors, offered as if added from 1C
beforeEach(offerBuiltInBoards);

// D-43: these tests drive the kiosk (its own header, idle reset)
beforeEach(() => window.localStorage.setItem('dafna.kiosk', '1'));

afterEach(() => {
  clearBoards();
  cleanup();
  window.localStorage.clear();
});

const stub = () => screen.getByTestId('viewer-stub');
const pickProduct = (id: string) =>
  fireEvent.click(document.querySelector(`[data-product="${id}"]`) as HTMLElement);
const pickModel = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name: `${name}: ${uz['start.choose']}` }));
const roles = () => stub().dataset.roles?.split(',') ?? [];
const pills = () =>
  within(screen.getByRole('navigation'))
    .getAllByRole('button')
    .map((p) => p.textContent?.replace(/^\d/, ''));

describe('ADR-025 M-2 start screen: Shkaf / Ofis tumbasi / Stol, then every collection', () => {
  it("three products; each shows its collections' models", () => {
    render(<App />);
    // D-24: first only the three products (large cards with a drawing), no models yet
    expect(
      [...document.querySelectorAll('[data-product] .product-card-name')].map((b) => b.textContent),
    ).toEqual([uz['product.wardrobe'], uz['product.pedestal'], uz['product.desk']]);
    expect(document.querySelectorAll('.product-icon')).toHaveLength(3);
    expect(document.querySelectorAll('.model-card')).toHaveLength(0);
    pickProduct('wardrobe');
    // founder 2026-12-21: MODEST and CYBER as rows; a row opens its models
    fireEvent.click(screen.getByTestId('collection-MODEST'));
    expect(document.querySelectorAll('.model-card')).toHaveLength(4);
    fireEvent.click(screen.getByTestId('start-back'));
    pickProduct('pedestal');
    expect(screen.getByRole('heading', { name: uz['start.title.pedestal'] })).toBeTruthy();
    expect(document.querySelectorAll('.model-card')).toHaveLength(2);
    fireEvent.click(screen.getByTestId('start-back'));
    pickProduct('desk');
    // ADR-042: MODEST's desks and the electric one
    fireEvent.click(screen.getByTestId('collection-MODEST'));
    expect(document.querySelectorAll('.model-card')).toHaveLength(3);
    // every card sits under its collection's heading
    expect(
      [...document.querySelectorAll('[data-collection]')].map((c) =>
        c.getAttribute('data-collection'),
      ),
    ).toEqual(['MODEST', 'TINARIO']);
  });
});

describe('MODEST pedestals', () => {
  it("Tumba MODEST 3: three drawers, on feet (no castors); steps Joy / Tortmalar / Rang / Mexanizmlar / Ko'rib chiqish", () => {
    render(<App />);
    pickProduct('pedestal');
    pickModel('Tumba MODEST 3');
    expect(pills()).toEqual([
      uz['step.size'],
      uz['step.interior.pedestal'],
      uz['step.color'],
      uz['step.hardware'],
      uz['step.review'],
    ]);
    expect([stub().dataset.width, stub().dataset.height]).toEqual(['400', '520']);
    expect(roles().filter((r) => r === 'drawer_front')).toHaveLength(1); // roles are a set
    expect(roles()).not.toContain('frame');
    expect(roles()).not.toContain('door');
  });

  it('Tumba MODEST 2: a drawer over a door with a shelf', () => {
    render(<App />);
    pickProduct('pedestal');
    pickModel('Tumba MODEST 2');
    for (const r of ['drawer_front', 'door', 'shelf']) expect(roles()).toContain(r);
  });

  it("founder 2026-12-01: 'Mexanizmlar' shows the model's own Samet hinges and slides, nothing to choose", () => {
    render(<App />);
    pickProduct('pedestal');
    pickModel('Tumba MODEST 2');
    fireEvent.click(
      within(screen.getByRole('navigation')).getByRole('button', {
        name: new RegExp(uz['step.hardware']),
      }),
    );
    const card = screen.getByTestId('hardware');
    expect(within(card).getByTestId('mech-hinge').textContent).toContain('Samet Master 0 mm');
    expect(within(card).getByTestId('mech-hinge').textContent).toContain('2 ta');
    expect(within(card).getByTestId('mech-hinge').textContent).toContain(uz['hw.softClose']);
    expect(within(card).getByTestId('mech-slide').textContent).toContain('Camet SO Class');
    expect(within(card).getByTestId('mech-slide').textContent).toContain('1 juft');
    // a brand to show, never a brand to pick
    expect(within(card).queryByTestId('hw-open-hingeBrand')).toBeNull();
    expect(
      within(card)
        .getAllByRole('button')
        .map((b) => b.dataset.testid),
    ).toEqual(['demo-hinge', 'demo-slide']);
  });
});

describe('Figma B4: the clothes hanger card', () => {
  it('a 40 cm deep wardrobe: the 350 mm pull-out hanger, "for a 40 cm deep cabinet", 1 piece', () => {
    render(<App />);
    pickProduct('wardrobe');
    fireEvent.click(screen.getByTestId('collection-MODEST'));
    pickModel('Garderob MODEST');
    fireEvent.click(
      within(screen.getByRole('navigation')).getByRole('button', {
        name: new RegExp(uz['step.hardware']),
      }),
    );
    const hanger = within(screen.getByTestId('hardware')).getByTestId('mech-pullout');
    expect(hanger.querySelector('.option-title')?.textContent).toBe(
      'Chiqib-kiruvchi ilgich 350\u00a0mm',
    );
    expect(hanger.querySelector('.option-hint')?.textContent).toBe('Chuqurligi 40 sm shkaf uchun');
    expect(hanger.querySelector('.mech-pill')?.textContent).toBe('1 ta');
  });
});

describe('MODEST desks', () => {
  it('Stol MODEST: a top, two legs and the modesty panel; the work desks add a drawer / a pedestal', () => {
    render(<App />);
    pickProduct('desk');
    fireEvent.click(screen.getByTestId('collection-MODEST'));
    pickModel('Stol MODEST');
    expect(roles()).toEqual(['leg', 'modesty', 'worktop']);
    // no door, no drawer: no mechanism step
    expect(pills()).toEqual([uz['step.size'], uz['step.color'], uz['step.review']]);
    fireEvent.click(screen.getByRole('button', { name: uz['nav.back'] }));
    pickProduct('desk');
    fireEvent.click(screen.getByTestId('collection-MODEST'));
    pickModel('Ish stoli MODEST 2');
    for (const r of ['worktop', 'leg', 'door', 'drawer_front', 'shelf', 'back'])
      expect(roles()).toContain(r);
  });
});

describe('ADR-042: the electric height-adjustable desk', () => {
  const step = (name: string) =>
    fireEvent.click(
      within(screen.getByRole('navigation')).getByRole('button', { name: new RegExp(name) }),
    );

  it("TINARIO: only the top is sized; its frame's colour next to the top's; Mexanizmlar moves it; the review says the range", () => {
    // the website's review (the kiosk shows the presentation instead)
    window.localStorage.setItem('dafna.kiosk', '0');
    render(<App />);
    pickProduct('desk');
    fireEvent.click(screen.getByTestId('collection-TINARIO'));
    pickModel("Balandligi sozlanadigan stol TINARIO 1 (to'rtburchak)");
    expect(roles()).toEqual(['frame', 'worktop']);
    expect(pills()).toEqual([
      uz['step.size'],
      uz['step.color'],
      uz['step.hardware'],
      uz['step.review'],
    ]);
    // founder 2026-12-23: the customer chooses the top's length and width, never a height
    expect(
      [...document.querySelectorAll('[data-step="size"] [data-param]')].map((e) =>
        e.getAttribute('data-param'),
      ),
    ).toEqual(['width', 'depth']);
    // the standard size only, until the office adds others on /manager: told, not a choice of one
    expect(document.querySelectorAll('[data-step="size"] [data-value]')).toHaveLength(0);
    expect(screen.getByRole('heading', { name: uz['step.size.title.fixed'] })).toBeTruthy();
    expect(screen.getByTestId('chosen-width').textContent).toBe('138 sm');
    expect(screen.getByTestId('chosen-depth').textContent).toBe('68 sm');
    expect(screen.getByTestId('summary').textContent).toBe('138 × 68 sm');
    step(uz['step.color']);
    const frame = document.querySelector('[data-param="frameColor"]')!;
    expect(
      [...frame.querySelectorAll('[data-material]')].map((b) => b.getAttribute('data-material')),
    ).toEqual(['metal_grey', 'metal_black']);
    fireEvent.click(frame.querySelector('[data-material="metal_grey"]')!);
    step(uz['step.hardware']);
    fireEvent.click(screen.getByTestId('lift-up'));
    expect(stub().dataset.height).toBe('1100');
    fireEvent.click(screen.getByTestId('lift-down'));
    expect(stub().dataset.height).toBe('750');
    // the height tried here does not go into the presentation
    fireEvent.click(screen.getByTestId('lift-up'));
    step(uz['step.review']);
    expect(stub().dataset.height).toBe('750');
    fireEvent.click(screen.getByRole('button', { name: uz['present.skip'] }));
    const review = screen.getByTestId('review-panel').textContent!;
    expect(review).toContain('70–120 sm');
    expect(review).toContain('138 × 68 sm');
    expect(review).not.toContain('× 75');
    expect(review).toContain(uz['decor.metalGrey']);
    expect(review).toContain(uz['hw.lift.name']);
  });
});

describe('MODEST wardrobes', () => {
  it('the combined cabinet: a door on the left, open shelves on the right', () => {
    render(<App />);
    pickProduct('wardrobe');
    fireEvent.click(screen.getByTestId('collection-MODEST'));
    pickModel('Kombinatsiyalangan shkaf MODEST');
    for (const r of ['door', 'shelf', 'partition', 'back']) expect(roles()).toContain(r);
    expect(stub().dataset.width).toBe('800');
  });
});

describe('founder 2026-12-21: choosing a cabinet by collection (a menu that opens)', () => {
  const row = (f: string) => screen.getByTestId(`collection-${f}`);
  const cards = () => document.querySelectorAll('.model-card').length;

  it('the cabinets: MODEST and CYBER as closed rows; a tap opens its models, one at a time', () => {
    render(<App />);
    pickProduct('wardrobe');
    expect(
      [...document.querySelectorAll('.collection-toggle')].map((b) => [
        b.querySelector('.collection-toggle-name')?.textContent,
        b.querySelector('.collection-toggle-count')?.textContent,
        b.getAttribute('aria-expanded'),
      ]),
    ).toEqual([
      ['MODEST kolleksiyasi', '4 ta model', 'false'],
      ['CYBER kolleksiyasi', '5 ta model', 'false'],
    ]);
    expect(cards()).toBe(0);
    fireEvent.click(row('CYBER'));
    expect(row('CYBER').getAttribute('aria-expanded')).toBe('true');
    expect(cards()).toBe(5);
    fireEvent.click(row('MODEST'));
    expect(row('CYBER').getAttribute('aria-expanded')).toBe('false');
    expect(cards()).toBe(4);
    fireEvent.click(row('MODEST'));
    expect(cards()).toBe(0);
    fireEvent.click(row('CYBER'));
    pickModel('Garderob CYBER');
    expect(roles()).toContain('door');
    expect(stub().dataset.height).toBe('1830');
  });

  it('a product of one collection lists its models at once; going back closes the rows', () => {
    render(<App />);
    pickProduct('pedestal');
    expect(document.querySelector('.collection-toggle')).toBeNull();
    expect(cards()).toBe(2);
    fireEvent.click(screen.getByTestId('start-back'));
    pickProduct('wardrobe');
    fireEvent.click(row('CYBER'));
    fireEvent.click(screen.getByTestId('start-back'));
    pickProduct('wardrobe');
    expect(cards()).toBe(0);
  });
});
