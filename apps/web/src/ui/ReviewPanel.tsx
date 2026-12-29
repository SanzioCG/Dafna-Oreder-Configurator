import { useI18n } from '../i18n/I18n';
import { isBazis, kindOf } from '../state/models';
import type { Configurator } from '../state/useConfigurator';
import { stepsFor } from '../steps';
import { PhoneForm, type Submitted } from '../contact/PhoneForm';
import type { OrderSource } from '../cart/orderBody';
import { Button } from './Button';
import { specRows } from './specRows';
import { GoodsPicker, type GoodsChoice } from './GoodsPicker';
import { StepNavigation } from './StepNavigation';

/** the review's line under "Ajoyib tanlov!": the wardrobe's, the pedestal's, the desk's */
export const presentSubtitleKey = (product: string) =>
  product === 'wardrobe' ? 'present.subtitle' : `present.subtitle.${product}`;

/** "2426250" -> "2 426 250" */
const money = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

/**
 * D-58: the website's review on a phone, as designed (Figma "Mobile / 6 Ko'rib chiqish"): once
 * the presentation has closed the doors, the 3D shrinks back to the top and this panel follows -
 * the last step's line, "Ajoyib tanlov!", the price as a big blue card, the configuration as a
 * table (size, the decors, sections) and the actions. D-63: on a computer the same panel sits on
 * the right of the 3D (Figma "Desktop / 6 Ko'rib chiqish"): the step pills, one card (headline,
 * the price as a pill, the table, "Butun buyurtma") and the actions under it. The kiosk keeps the
 * presentation over the 3D (this panel is never rendered there).
 * ADR-050: the phone form stands here, under the price and three lines about the product (87% of the
 * visitors left before the separate contact screen); the other rows are folded.
 */
export function ReviewPanel({
  config,
  price,
  cartCount,
  goods,
  orderTotal,
  canAddMore,
  source,
  onSubmitted,
  onTouched,
  onAddMore,
  onCompare,
  onEdit,
  onStep,
}: {
  config: Configurator;
  /** the price the customer may see (null: none yet, or not shown; 'ask': the manager tells it) */
  price: number | 'ask' | null;
  /** other products already in the cart */
  cartCount: number;
  /** ADR-056: the finished goods offered with this collection, and what is chosen */
  goods: GoodsChoice;
  /** D-60: the whole order with this product (its pieces nested together; null: not known) */
  orderTotal: number | 'ask' | null;
  canAddMore: boolean;
  /** ADR-050: what the form sends (the product on screen, with the cart when there is one) */
  source: OrderSource;
  onSubmitted: (outcome: Submitted) => void;
  onTouched?: () => void;
  onAddMore: () => void;
  /** ADR-046: next to what the cart holds (absent: nothing to compare with) */
  onCompare?: () => void;
  onEdit: () => void;
  /** D-63: a step pill (computer) takes the customer back to that step */
  onStep: (step: string) => void;
}) {
  const { t, lang } = useI18n();
  const { template, params, view } = config;
  const steps = stepsFor(template, view.result);
  const product = template.templateId;
  const kind = kindOf(template);
  const rows = specRows(params, view.result, lang, template);
  const specs = (list: [string, string][], testId: string) => (
    <dl className="review-specs" data-testid={testId}>
      {list.map(([k, v], i) => (
        <div key={i}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
  return (
    <section className="review-panel" data-testid="review-panel">
      <div className="step-progress review-progress">
        <p>
          <strong>
            {steps.length} / {steps.length} · {t(`step.ready.${kind}`)}
          </strong>
        </p>
        <div className="step-progress-bars" aria-hidden="true">
          {steps.map((s) => (
            <span key={s.key} className="on" style={{ '--step': s.color } as React.CSSProperties} />
          ))}
        </div>
      </div>
      <div className="review-steps">
        <StepNavigation
          step="review"
          onStepChange={onStep}
          product={isBazis(template) ? kind : product}
          steps={steps}
        />
      </div>
      <div className="review-card">
        <h1 className="review-title">{t(`review.title.${kind}`)}</h1>
        <p className="review-sub">{t('review.subtitle')}</p>
        {price !== null && (
          <div className="review-price" data-testid="review-price">
            <span>{t('price.total')}</span>
            <strong>
              {price === 'ask' ? t('price.ask') : `${money(price)} ${t('price.currency')}`}
            </strong>
          </div>
        )}
        {specs(rows.slice(0, 3), 'review-specs')}
        {rows.length > 3 && (
          <details className="review-more">
            <summary>{t('review.more')}</summary>
            {specs(rows.slice(3), 'review-specs-more')}
          </details>
        )}
        <GoodsPicker {...goods} />
        {cartCount > 0 && (
          <p className="present-cart-note">{t('cart.note', { count: cartCount })}</p>
        )}
        {(cartCount > 0 || goods.lines.length > 0) && orderTotal !== null && (
          <div className="review-order" data-testid="review-order-total">
            <span>{t('cart.orderTotal')}</span>
            <strong>
              {orderTotal === 'ask'
                ? t('price.ask')
                : `${money(orderTotal)} ${t('price.currency')}`}
            </strong>
          </div>
        )}
        <div className="review-lead">
          <h2>{t('review.leaveNumber')}</h2>
          <PhoneForm
            source={source}
            submitLabel={t('review.submit')}
            onSubmitted={onSubmitted}
            onTouched={onTouched}
          />
        </div>
      </div>
      <div className="review-actions">
        {canAddMore && (
          <Button variant="secondary" onClick={onAddMore} data-testid="review-cart-add">
            {t('cart.addMore')}
          </Button>
        )}
        {onCompare && (
          <Button variant="secondary" onClick={onCompare} data-testid="review-compare">
            {t('compare.open')}
          </Button>
        )}
        <Button variant="text" onClick={onEdit} data-testid="review-edit">
          {t('present.edit')}
        </Button>
      </div>
    </section>
  );
}
