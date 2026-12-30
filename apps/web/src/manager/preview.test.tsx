import { cleanup, render, screen } from '@testing-library/react';
import { priceListDemo, priceOrder, type PriceList } from '@dafna/engine';
import { afterEach, describe, expect, it } from 'vitest';
import { startParams } from '../state/models';
import { Preview } from './ProfitSection';
import { offeredModels } from './sameBoard';

afterEach(cleanup);

/** User 2026-12-29: the work and service prices typed on /manager are seen on what is sold */
describe('"Foyda va narx": the models of the site', () => {
  const list: PriceList = {
    ...priceListDemo,
    demo: false,
    boardBilling: 'sheets',
    laborPerM2: 0,
    markupPct: 30,
    services: [
      { id: 's_labor', name: 'Kesish', basis: 'm2', products: [], price: 45000 },
      { id: 's_edge', name: 'Kromkalash', basis: 'edge_m', products: [], price: 2000 },
      { id: 's_1', name: 'Soliq', basis: 'pct', products: [], price: 7.5 },
    ],
  };

  it('every model on sale is listed with the price its customer gets', () => {
    render(<Preview list={list} />);
    const models = offeredModels();
    expect(document.querySelectorAll('[data-testid^="mgr-total-"]').length).toBe(models.length);
    for (const template of models) {
      const { total } = priceOrder(
        [{ template, params: startParams(template), quantity: 1 }],
        list,
      );
      const shown = screen.getByTestId(`mgr-total-${template.templateId}`).textContent!;
      expect(Number(shown.replace(/\D/g, '')), template.templateId).toBe(total);
      expect(total).toBeGreaterThan(0);
    }
  });
});
