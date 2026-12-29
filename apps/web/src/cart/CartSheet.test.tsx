import { PRODUCT_TEMPLATES, defaultParams } from '@dafna/engine';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18n';
import { uz } from '../i18n/uz';
import type { OrderQuote } from '../state/priceSource';
import { CartSheet } from './CartSheet';
import type { CartItem } from './cart';

afterEach(cleanup);

const item = (product: string, quantity: number, total: number): CartItem => ({
  uid: product,
  product,
  params: defaultParams(PRODUCT_TEMPLATES[product]!),
  quantity,
  price: { total, demo: false, currency: 'UZS' },
});

const cart = [item('wardrobe', 1, 3_735_000), item('pedestal', 2, 1_344_000)];
const order: OrderQuote = {
  total: 3_100_000 + 2 * 900_000,
  alone: 3_735_000 + 2 * 1_344_000,
  currency: 'UZS',
  demo: false,
  priceListVersion: 'live',
  items: [
    { total: 3_100_000, alone: 3_735_000 },
    { total: 900_000, alone: 1_344_000 },
  ],
};

const show = (o: OrderQuote | null, mode: 'customer' | 'staff' = 'customer') =>
  render(
    <I18nProvider initial="uz">
      <CartSheet
        mode={mode}
        cart={cart}
        goods={{ lines: [], onQuantity: vi.fn() }}
        order={o}
        onQuantity={vi.fn()}
        onRemove={vi.fn()}
        onEdit={vi.fn()}
        onOrder={vi.fn()}
        onCompare={vi.fn()}
        onClose={vi.fn()}
      />
    </I18nProvider>,
  );

const text = (id: string) => screen.getByTestId(id).textContent;
const prices = () => screen.getAllByTestId('cart-price').map((e) => e.textContent);

describe('D-60 the cart is priced as one raskroy', () => {
  it("each product with its share of the order's sheets, the total, what cutting together saves", () => {
    show(order);
    expect(prices()).toEqual(["3 100 000 so'm", "900 000 so'm"]);
    expect(text('cart-total')).toContain('4 900 000');
    expect(text('cart-saving')).toContain(uz['cart.saving']);
    expect(text('cart-saving')).toContain('−1 523 000');
    // a customer never sees the sheets
    expect(screen.queryByTestId('cart-boards')).toBeNull();
  });

  it('until the order is priced: each product its own price and no total', () => {
    show(null);
    expect(prices()).toEqual(["3 735 000 so'm", "1 344 000 so'm"]);
    expect(screen.queryByTestId('cart-total')).toBeNull();
    expect(screen.queryByTestId('cart-saving')).toBeNull();
  });

  it('nothing saved: no saving line', () => {
    show({ ...order, alone: order.total });
    expect(screen.queryByTestId('cart-saving')).toBeNull();
  });

  it('the office sees the sheets per board: together / apart', () => {
    const priced = {
      ...order,
      boards: [{ material: 'ldsp_white_16', sheets: 3, apart: 5, utilization: 0.81 }],
    };
    // ADR-046: a signed-in staff member showing the site to a customer: still no sheets
    show(priced);
    expect(screen.queryByTestId('cart-boards')).toBeNull();
    cleanup();
    show(priced, 'staff');
    expect(text('cart-boards')).toContain('3 list (alohida 5) · 81%');
  });

  it('ADR-045: a product without a sure price: the manager tells it, and no total', () => {
    show({
      ...order,
      total: null,
      alone: null,
      incomplete: true,
      items: [order.items[0]!, { total: null, alone: null }],
    });
    expect(prices()).toEqual(["3 100 000 so'm", uz['price.ask']]);
    expect(text('cart-total')).toContain(uz['price.ask']);
    expect(text('cart-total')).not.toMatch(/\d/);
    expect(screen.queryByTestId('cart-saving')).toBeNull();
  });
});
