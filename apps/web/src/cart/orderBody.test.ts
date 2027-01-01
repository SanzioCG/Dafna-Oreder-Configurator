import { describe, expect, it, vi } from 'vitest';
import type { CartItem } from './cart';
import { orderBody } from './orderBody';

const item = (uid: string, over: Partial<CartItem> = {}): CartItem => ({
  uid,
  product: 'modest-desk',
  params: {},
  quantity: 1,
  price: null,
  ...over,
});

describe('ADR-063: which picture goes where', () => {
  const captureRender = (kind?: string) => `data:${kind}`;

  it('the office gets the order picture, the "sent" screen the customer\'s own view', async () => {
    const one = await orderBody({ product: 'modest-desk', params: {}, captureRender });
    expect(one.order.renderPng).toBe('data:order');
    expect(one.renderPng).toBe('data:screen');
  });

  it('the cart: its order pictures; one that cannot be numbered is sent as it is', async () => {
    vi.stubGlobal('createImageBitmap', () => Promise.reject(new Error('no')));
    const { order } = await orderBody({
      product: 'modest-desk',
      params: {},
      captureRender,
      cart: [item('a', { renderPng: 'data:a', orderPicture: 'data:A' }), item('b')],
    });
    vi.unstubAllGlobals();
    expect(order.items!.map((i) => i.renderPng)).toEqual(['data:A', undefined, 'data:order']);
  });

  it('no order picture: the view; a capture that throws never stops the order', async () => {
    const view = (kind?: string) => (kind === 'order' ? null : 'data:screen');
    const a = await orderBody({ product: 'x', params: {}, captureRender: view });
    expect(a.order.renderPng).toBe('data:screen');
    const broken = () => {
      throw new Error('lost');
    };
    const b = await orderBody({ product: 'x', params: {}, captureRender: broken });
    expect(b.order).toEqual({ product: 'x', params: {} });
  });
});
