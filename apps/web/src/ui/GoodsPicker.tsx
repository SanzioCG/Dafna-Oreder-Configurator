import { Package } from 'lucide-react';
import { useI18n } from '../i18n/I18n';
import { MAX_GOODS_QUANTITY } from '../lead/api';
import type { GoodsOffer } from '../state/goods';

const money = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

export interface GoodsChoice {
  /** the collection on the screen ("MODEST") */
  family: string;
  /** what is offered with it */
  offers: GoodsOffer[];
  /** everything taken so far, other collections' too */
  lines: GoodsOffer[];
  onQuantity: (id: string, quantity: number) => void;
}

/**
 * ADR-056: the finished goods (chairs, lamps) that go with the collection, on the review: a photo,
 * the name, the price and how many. They join the same application; the 3D does not show them.
 */
export function GoodsPicker({ family, offers, onQuantity }: GoodsChoice) {
  const { t } = useI18n();
  if (offers.length === 0) return null;
  return (
    <div className="goods" data-testid="goods-picker">
      <h2>{t('goods.title', { name: family })}</h2>
      <GoodsRows offers={offers} onQuantity={onQuantity} />
    </div>
  );
}

export function GoodsRows({
  offers,
  onQuantity,
}: {
  offers: GoodsOffer[];
  onQuantity: GoodsChoice['onQuantity'];
}) {
  const { t } = useI18n();
  return (
    <ul className="goods-list">
      {offers.map((g) => (
        <li key={g.id} className="goods-row" data-testid={`goods-${g.id}`}>
          {g.photoUrl ? (
            <img className="goods-photo" src={g.photoUrl} alt="" loading="lazy" />
          ) : (
            <span className="goods-photo" aria-hidden="true">
              <Package />
            </span>
          )}
          <span className="goods-text">
            <strong>{g.name}</strong>
            {g.info && <small>{g.info}</small>}
            <span className="goods-price">
              {g.price === null ? t('price.ask') : `${money(g.price)} ${t('price.currency')}`}
            </span>
          </span>
          {g.quantity === 0 ? (
            <button
              type="button"
              className="goods-add"
              onClick={() => onQuantity(g.id, 1)}
              aria-label={`${t('goods.add')}: ${g.name}`}
              data-testid={`goods-add-${g.id}`}
            >
              {t('goods.add')}
            </button>
          ) : (
            <span className="goods-qty" role="group" aria-label={`${t('cart.qty')}: ${g.name}`}>
              <button
                type="button"
                aria-label={t('cart.less')}
                onClick={() => onQuantity(g.id, g.quantity - 1)}
              >
                −
              </button>
              <span data-testid={`goods-qty-${g.id}`}>{g.quantity}</span>
              <button
                type="button"
                aria-label={t('cart.more')}
                disabled={g.quantity >= MAX_GOODS_QUANTITY}
                onClick={() => onQuantity(g.id, g.quantity + 1)}
              >
                +
              </button>
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
