import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PriceResult } from '@dafna/engine';
import { uz } from '../i18n/uz';
import { priceVisible } from './PriceTag';
import type { SceneProps } from '../viewer/Scene';

vi.mock('../viewer/Scene', () => ({
  MM: 0.001,
  Scene: ({ view }: SceneProps) => <div data-testid="viewer-stub" data-width={view.widthMm} />,
}));

const { App } = await import('../App');

// D-43: these tests drive the kiosk (its own header, idle reset)
beforeEach(() => window.localStorage.setItem('dafna.kiosk', '1'));

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

/** the price the tag runs to (the shown number animates towards it) */
const priceNumber = () => Number(screen.getByTestId('price').dataset.total);

/** picks a collection model (ADR-025 M-2: no configuration from scratch) */
const pickWardrobe = () => {
  fireEvent.click(document.querySelector('[data-product="wardrobe"]') as HTMLElement); // D-24
  // founder 2026-12-21: the cabinets' collections are rows; MODEST's opens its models
  fireEvent.click(screen.getByTestId('collection-MODEST'));
  fireEvent.click(screen.getByRole('button', { name: `Garderob MODEST: ${uz['start.choose']}` }));
};

describe('D-9 price', () => {
  it('D-18: customers see the DEMO price, marked; VITE_HIDE_DEMO_PRICE=1 hides it', () => {
    const demo = { demo: true } as PriceResult;
    // showDemo = false: a deployment built with VITE_HIDE_DEMO_PRICE=1
    expect(priceVisible('customer', demo, false)).toBe(false);
    expect(priceVisible('customer', { demo: false } as PriceResult, false)).toBe(true);
    expect(priceVisible('staff', demo, false)).toBe(true);
    expect(priceVisible('customer', demo, true)).toBe(true);
    render(<App />); // no VITE_HIDE_DEMO_PRICE: the demo price is shown
    pickWardrobe();
    expect(screen.getByTestId('price').textContent).toContain(uz['price.demo']);
  });

  it("staff: the demo price, marked; the breakdown has the Bazis file's hardware (ADR-025)", () => {
    window.history.replaceState(null, '', '/?mode=staff');
    render(<App />);
    pickWardrobe();
    const tag = screen.getByTestId('price');
    expect(tag.textContent).toContain(uz['price.demo']);
    expect(priceNumber()).toBeGreaterThan(0);
    // a collection model's mechanism step only shows its hinges (the file's), nothing to choose
    expect(
      within(screen.getByRole('navigation'))
        .getAllByRole('button')
        .map((b) => b.textContent?.replace(/^\d/, '')),
    ).toEqual([
      uz['step.size'],
      uz['step.interior'],
      uz['step.color'],
      uz['step.hardware'],
      uz['step.review'],
    ]);
    fireEvent.click(screen.getByRole('button', { name: uz['staff.settings'] }));
    const breakdown = screen.getByTestId('price-breakdown').textContent ?? '';
    // 4 inset Samet hinges, a plate each, 4 Bingo feet, the hanger (founder's), the handle
    for (const ref of [
      'hinge_samet_master_18',
      'plate_samet_5',
      'foot_bingo_20',
      'hanger_pullout_350',
      'handle_rim_160',
    ])
      expect(breakdown, ref).toContain(ref);
    // D-28: connectors stay out of the price
    expect(breakdown).not.toContain('screw_confirmat_6_2x50');
  });
});
