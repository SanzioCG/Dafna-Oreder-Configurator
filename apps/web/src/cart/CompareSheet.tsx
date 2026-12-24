import { generate } from '@dafna/engine';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../i18n/I18n';
import type { Mode } from '../mode';
import type { OrderQuote } from '../state/priceSource';
import { isBazis, modelName, templateFor } from '../state/models';
import { toView } from '../state/useConfigurator';
import { Button, IconButton } from '../ui/Button';
import { ArrowLeftIcon, ArrowRightIcon, CloseIcon } from '../ui/icons';
import { money, priceVisible } from '../ui/PriceTag';
import { specRows } from '../ui/specRows';
import { CompareStage } from './CompareStage';
import { moveItem } from './compareRow';
import type { CartItem } from './cart';

/**
 * ADR-046 (founder 2026-12-24): the cart's products next to each other in one 3D scene at true
 * size, and under it the same rows (price, size, decor, inside, mechanisms) on the same lines.
 * A product's price here is its price when it is bought alone, because the customer may take only
 * that one; the foot has the price of everything together.
 */
export function CompareSheet({
  mode,
  cart,
  order,
  places,
  onPlaces,
  canAdd,
  onAdd,
  onOnly,
  onOrder,
  onEdit,
  onRemove,
  onClose,
}: {
  mode: Mode;
  cart: CartItem[];
  /** D-60: the whole cart's price (null: not known yet) */
  order: OrderQuote | null;
  /** uids left to right, as the customer placed them; products not in it follow in cart order */
  places: string[];
  onPlaces: (uids: string[]) => void;
  canAdd: boolean;
  onAdd: () => void;
  /** order this product alone */
  onOnly: (uid: string) => void;
  onOrder: () => void;
  onEdit: (uid: string) => void;
  onRemove: (uid: string) => void;
  onClose: () => void;
}) {
  const { t, lang } = useI18n();
  const [doorsOpen, setDoorsOpen] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    titleRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const products = useMemo(
    () =>
      cart.map((c, cartIndex) => {
        const template = templateFor(c.product);
        const result = generate(template, c.params);
        const rows = specRows(c.params, result, lang, template);
        return {
          ...c,
          /** the prices come in cart order */
          cartIndex,
          name: modelName(template, lang),
          view: toView(result, c.params, template),
          // a collection model's first row is its name: the card's heading already says it
          rows: isBazis(template) ? rows.slice(1) : rows,
        };
      }),
    [cart, lang],
  );
  const items = useMemo(() => {
    const at = (uid: string) => (places.includes(uid) ? places.indexOf(uid) : places.length);
    return [...products].sort((a, b) => at(a.uid) - at(b.uid) || a.cartIndex - b.cartIndex);
  }, [products, places]);
  const stage = useMemo(
    () =>
      items.map(({ uid, name, view, renderPng }) => ({
        uid,
        name,
        view,
        size: `${[view.widthMm, view.depthMm, view.heightMm].map((mm) => mm / 10).join(' × ')} ${t('unit.cm')}`,
        picture: renderPng,
      })),
    [items, t],
  );
  // the fullest product's rows give the order, so "Polkalar soni" stays under "Ichki"
  const labels = [
    ...new Set(
      [...products]
        .sort((a, b) => b.rows.length - a.rows.length)
        .flatMap((i) => i.rows.map(([label]) => label)),
    ),
  ];
  const move = (from: number, to: number) =>
    onPlaces(
      moveItem(
        items.map((i) => i.uid),
        from,
        to,
      ),
    );
  const hasDoors = items.some((i) => i.view.result.panels.some((p) => p.role === 'door'));

  const orderShown = order !== null && priceVisible(mode, order);
  const priceText = (total: number | null) =>
    total === null ? t('price.ask') : `${money(total)} ${t('price.currency')}`;
  const aloneText = (i: number): string => {
    const own = cart[i]!.price;
    if (orderShown && order.items[i]) return priceText(order.items[i].alone);
    return own && priceVisible(mode, own) ? priceText(own.total) : '';
  };
  const saving =
    orderShown && order.alone !== null && order.total !== null ? order.alone - order.total : 0;

  return (
    <section
      className="compare"
      role="dialog"
      aria-labelledby="compare-title"
      data-testid="compare"
      style={{ '--compare-rows': labels.length + 3 } as React.CSSProperties}
    >
      <header className="compare-head">
        <div className="compare-titles">
          <h1 id="compare-title" ref={titleRef} tabIndex={-1}>
            <span className="compare-long">{t('compare.title')}</span>
            <span className="compare-short">{t('compare.titleShort')}</span>
          </h1>
          <p className="compare-long">{t('compare.hint', { count: cart.length })}</p>
        </div>
        {hasDoors && (
          <Button
            variant="secondary"
            aria-pressed={doorsOpen}
            onClick={() => setDoorsOpen((o) => !o)}
            data-testid="compare-doors"
          >
            {t(doorsOpen ? 'viewer.doorsClose' : 'viewer.doorsOpen')}
          </Button>
        )}
        {canAdd && (
          <Button variant="secondary" onClick={onAdd} data-testid="compare-add">
            <span className="compare-long">{t('compare.add')}</span>
            <span className="compare-short">{t('compare.addShort')}</span>
          </Button>
        )}
        <IconButton
          label={t('compare.back')}
          onClick={onClose}
          icon={<CloseIcon />}
          data-testid="compare-close"
        />
      </header>
      <div className="compare-body">
        <CompareStage
          items={stage}
          doorsOpen={doorsOpen}
          label={t('compare.view3d')}
          hint={t('compare.tip')}
          onReorder={onPlaces}
        />
        <ul className="compare-list">
          {items.map((item, i) => (
            <li key={item.uid} className="compare-card" data-testid="compare-item">
              <h2>
                <b className="compare-number">{i + 1}</b>
                <span>{item.name}</span>
                <IconButton
                  className="compare-move"
                  label={t('compare.left', { name: item.name })}
                  icon={<ArrowLeftIcon />}
                  disabled={i === 0}
                  onClick={() => move(i, i - 1)}
                  data-testid="compare-left"
                />
                <IconButton
                  className="compare-move"
                  label={t('compare.right', { name: item.name })}
                  icon={<ArrowRightIcon />}
                  disabled={i === items.length - 1}
                  onClick={() => move(i, i + 1)}
                  data-testid="compare-right"
                />
              </h2>
              <p className="compare-price" data-testid="compare-price">
                {aloneText(item.cartIndex)}
                {item.quantity > 1 && (
                  <span className="compare-pieces">
                    {t('compare.pieces', { count: item.quantity })}
                  </span>
                )}
              </p>
              <dl>
                {labels.map((label) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{item.rows.find(([l]) => l === label)?.[1] ?? '—'}</dd>
                  </div>
                ))}
              </dl>
              <div className="compare-actions">
                <Button variant="primary" wide onClick={() => onOnly(item.uid)}>
                  {t('compare.only')}
                </Button>
                <button type="button" className="compare-edit" onClick={() => onEdit(item.uid)}>
                  {t('cart.edit')}
                </button>
                <button type="button" className="compare-remove" onClick={() => onRemove(item.uid)}>
                  {t('cart.remove')}
                </button>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <footer className="compare-foot">
        <p className="compare-together">
          <span>{t('compare.together')}</span>
          {saving > 0 && (
            <small data-testid="compare-saving">
              {t('cart.saving')}: −{priceText(saving)}
            </small>
          )}
        </p>
        {orderShown && <strong data-testid="compare-total">{priceText(order.total)}</strong>}
        <Button variant="success" onClick={onOrder} data-testid="compare-order">
          {t('cart.orderAll')}
        </Button>
      </footer>
    </section>
  );
}
