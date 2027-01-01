import type { Params } from '@dafna/engine';
import type { CaptureFn } from '../viewer/renderCapture';
import { orderItems, type CartItem } from './cart';
import { numberPictures } from './numberPictures';
import type { SubmitGoods, SubmitRequest } from '../lead/api';

/** what an application is about: the product on screen, or the cart (with it or alone) */
export interface OrderSource {
  /** D-8: the product on screen (templateId) */
  product: string;
  params: Params;
  /** D-25: empty = the product on screen alone */
  cart?: CartItem[];
  includeCurrent?: boolean;
  /** ADR-058: the finished goods chosen with it */
  goods?: SubmitGoods[];
  /** data URL of the 3D view (the customer's) or of the office's picture; null when unavailable */
  captureRender?: CaptureFn;
}

/**
 * D-25: the products of a submit request - a cart goes as one order (`items`), a single product
 * keeps the single form. The render is a bonus, never a blocker.
 */
export async function orderBody({
  product,
  params,
  cart = [],
  includeCurrent = true,
  goods = [],
  captureRender,
}: OrderSource): Promise<{
  order: Pick<SubmitRequest, 'items' | 'product' | 'params' | 'renderPng' | 'goods'>;
  /** the picture for the "sent" screen */
  renderPng?: string;
}> {
  const capture = (kind: 'screen' | 'order') => {
    try {
      return includeCurrent ? (captureRender?.(kind) ?? undefined) : undefined;
    } catch {
      return undefined;
    }
  };
  const renderPng = capture('screen');
  const picture = capture('order') ?? renderPng;
  const order: Pick<SubmitRequest, 'items' | 'product' | 'params' | 'renderPng' | 'goods'> =
    cart.length > 0
      ? {
          items: await numberPictures(
            orderItems(cart, includeCurrent ? { product, params, renderPng: picture } : null),
          ),
        }
      : { product, params, ...(picture ? { renderPng: picture } : {}) };
  if (goods.length > 0) order.goods = goods;
  return { order, renderPng: renderPng ?? cart[0]?.renderPng };
}
