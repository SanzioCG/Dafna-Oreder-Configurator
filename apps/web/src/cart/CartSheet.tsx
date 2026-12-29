import { allMaterials, getMaterial } from '@dafna/engine';
import { useEffect, useRef } from 'react';
import { useI18n } from '../i18n/I18n';
import { summarizeParams } from '../lead/summary';
import type { Mode } from '../mode';
import { modelName, templateFor } from '../state/models';
import { ModelThumbnail } from '../start/ModelThumbnail';
import { Button } from '../ui/Button';
import { CloseIcon } from '../ui/icons';
import { priceVisible } from '../ui/PriceTag';
import { translate } from '../i18n/translate';
import type { OrderQuote } from '../state/priceSource';
import { GoodsRows, type GoodsChoice } from '../ui/GoodsPicker';
import { goodsSum } from '../state/goods';
import { MAX_QUANTITY, type CartItem } from './cart';

/** "3 139 000" (plain spaces) */
const money = (v: number) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

/**
 * D-25 "Savat": every product the customer has put in the cart (picture, name, size, decors,
 * price), with the number of pieces, "O'zgartirish" (back into the configurator) and
 * "O'chirish"; the total and "Buyurtma berish" (one contact form for the whole order).
 * D-60: the prices are the whole order's (its pieces nested together, `order`): each product with
 * its share of the sheets, the total, what cutting together saves; the office also sees the
 * sheets per board. Until that answer arrives each product shows its own price and no total.
 */
export function CartSheet({
  mode,
  cart,
  goods,
  order,
  onQuantity,
  onRemove,
  onEdit,
  onOrder,
  onCompare,
  onClose,
}: {
  mode: Mode;
  cart: CartItem[];
  /** ADR-058: the finished goods chosen with the furniture */
  goods: Pick<GoodsChoice, 'lines' | 'onQuantity'>;
  /** D-60: the order's price for exactly this cart (null: not known yet) */
  order: OrderQuote | null;
  onQuantity: (uid: string, quantity: number) => void;
  onRemove: (uid: string) => void;
  onEdit: (uid: string) => void;
  onOrder: () => void;
  /** ADR-046: the products next to each other (offered from two products on) */
  onCompare: () => void;
  onClose: () => void;
}) {
  const { t, lang } = useI18n();
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const shown = (p: CartItem['price']) => p !== null && priceVisible(mode, p);
  const orderShown = order !== null && priceVisible(mode, order);
  /** one piece: its share of the order, else its own price */
  const pieceTotal = (c: CartItem, i: number): number | null =>
    orderShown ? (order.items[i]?.total ?? null) : shown(c.price) ? c.price!.total : null;
  const saving =
    orderShown && order.alone !== null && order.total !== null ? order.alone - order.total : 0;
  /** ADR-045: this product's price is known not to be known: the manager tells it */
  const asks = (c: CartItem, i: number) =>
    orderShown ? order.items[i]?.total === null : shown(c.price) && c.price!.total === null;
  const boardName = (id: string) => {
    const m = getMaterial(allMaterials, id);
    if (!m) return id;
    const name = translate(lang, m.decorName);
    // a 1C name already says its thickness ("… 16мм")
    return /\d\s*(мм|mm)(?![a-zа-я])/i.test(name) ? name : `${name} ${m.thicknessMm}`;
  };
  /** ADR-058: the goods' sum joins the order's ('null' = one of them has no price) */
  const sum = goodsSum(goods.lines);
  const total = !orderShown || order.total === null || sum === null ? null : order.total + sum;
  const pieces = cart.reduce((n, c) => n + c.quantity, 0);

  return (
    <div
      className="modal-backdrop cart-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="cart-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cart-title"
        data-testid="cart-sheet"
      >
        <header className="cart-head">
          <h2 id="cart-title">
            {t('cart.title')} <span className="cart-count">{pieces}</span>
          </h2>
          <button
            ref={closeRef}
            type="button"
            className="cart-close"
            aria-label={t('cart.close')}
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </header>
        <ul className="cart-list">
          {cart.map((c, i) => {
            const each = pieceTotal(c, i);
            const template = templateFor(c.product);
            const s = summarizeParams(c.params, lang, template);
            return (
              <li key={c.uid} className="cart-item" data-testid="cart-item">
                {c.renderPng ? (
                  <img className="cart-thumb" src={c.renderPng} alt="" />
                ) : (
                  <span className="cart-thumb">
                    <ModelThumbnail params={c.params} label={s.productName} template={template} />
                  </span>
                )}
                <div className="cart-info">
                  <strong className="cart-name">{modelName(template, lang)}</strong>
                  <span className="cart-line">
                    {s.sizeCm} · {s.colorsLine}
                  </span>
                  {each !== null && (
                    <span className="cart-price" data-testid="cart-price">
                      {money(each)} {t('price.currency')}
                    </span>
                  )}
                  {each === null && asks(c, i) && (
                    <span className="cart-price" data-testid="cart-price">
                      {t('price.ask')}
                    </span>
                  )}
                  <div className="cart-actions">
                    <button type="button" className="cart-edit" onClick={() => onEdit(c.uid)}>
                      {t('cart.edit')}
                    </button>
                    <button type="button" className="cart-remove" onClick={() => onRemove(c.uid)}>
                      {t('cart.remove')}
                    </button>
                  </div>
                </div>
                <div className="cart-qty" role="group" aria-label={t('cart.qty')}>
                  <button
                    type="button"
                    className="stepper-btn"
                    aria-label={t('cart.more')}
                    disabled={c.quantity >= MAX_QUANTITY}
                    onClick={() => onQuantity(c.uid, c.quantity + 1)}
                  >
                    +
                  </button>
                  <span className="cart-qty-n" data-testid="cart-qty">
                    {c.quantity}
                  </span>
                  <button
                    type="button"
                    className="stepper-btn"
                    aria-label={t('cart.less')}
                    disabled={c.quantity <= 1}
                    onClick={() => onQuantity(c.uid, c.quantity - 1)}
                  >
                    −
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
        {goods.lines.length > 0 && (
          <div className="cart-goods" data-testid="cart-goods">
            <h3>{t('goods.chosen')}</h3>
            <GoodsRows offers={goods.lines} onQuantity={goods.onQuantity} />
          </div>
        )}
        <footer className="cart-foot">
          {orderShown && saving > 0 && (
            <p className="cart-saving" data-testid="cart-saving">
              <span>{t('cart.saving')}</span>
              <strong>
                −{money(saving)} {t('price.currency')}
              </strong>
            </p>
          )}
          {orderShown && (
            <p className="cart-total" data-testid="cart-total">
              <span>{t('cart.total')}</span>
              <strong>
                {total === null ? t('price.ask') : `${money(total)} ${t('price.currency')}`}
              </strong>
            </p>
          )}
          {mode === 'staff' && order?.boards && order.boards.length > 0 && (
            <div className="cart-boards" data-testid="cart-boards">
              <p className="cart-boards-head">
                <strong>{t('cart.boards')}</strong>
                <span className="cart-staff-badge">{t('cart.staff')}</span>
              </p>
              <ul>
                {order.boards.map((b) => (
                  <li key={b.material}>
                    {t('cart.boardLine', {
                      name: boardName(b.material),
                      sheets: b.sheets,
                      apart: b.apart,
                      pct: Math.round(b.utilization * 100),
                    })}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {cart.length > 1 && (
            <Button variant="secondary" wide onClick={onCompare} data-testid="cart-compare">
              {t('compare.open')}
            </Button>
          )}
          <Button variant="primary" large wide onClick={onOrder} data-testid="cart-order">
            {t('cart.order')}
          </Button>
        </footer>
      </div>
    </div>
  );
}
