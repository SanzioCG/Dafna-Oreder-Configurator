import type { Params } from '@dafna/engine';
import { orderItems, type CartItem } from './cart';
import type { SubmitGoods, SubmitRequest } from '../lead/api';

/** what an application is about: the product on screen, or the cart (with it or alone) */
export interface OrderSource {
  /** D-8: the product on screen (templateId) */
  product: string;
  params: Params;
  /** D-25: empty = the product on screen alone */
  cart?: CartItem[];
  includeCurrent?: boolean;
  /** ADR-056: the finished goods chosen with it */
  goods?: SubmitGoods[];
  /** PNG data URL of the 3D view (~1280 px wide), or null when unavailable */
  captureRender?: () => string | null;
}

/**
 * D-25: the products of a submit request - a cart goes as one order (`items`), a single product
 * keeps the single form. The render is a bonus, never a blocker.
 */
export function orderBody({
  product,
  params,
  cart = [],
  includeCurrent = true,
  goods = [],
  captureRender,
}: OrderSource): {
  order: Pick<SubmitRequest, 'items' | 'product' | 'params' | 'renderPng' | 'goods'>;
  /** the picture for the "sent" screen */
  renderPng?: string;
} {
  let renderPng: string | undefined;
  try {
    renderPng = includeCurrent ? (captureRender?.() ?? undefined) : undefined;
  } catch {
    renderPng = undefined;
  }
  const order: Pick<SubmitRequest, 'items' | 'product' | 'params' | 'renderPng' | 'goods'> =
    cart.length > 0
      ? { items: orderItems(cart, includeCurrent ? { product, params, renderPng } : null) }
      : { product, params, ...(renderPng ? { renderPng } : {}) };
  if (goods.length > 0) order.goods = goods;
  return { order, renderPng: renderPng ?? cart[0]?.renderPng };
}
