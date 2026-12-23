import { useMemo } from 'react';
import { useI18n } from '../i18n/I18n';
import { summarizeResult } from '../lead/summary';
import { isBazis, kindOf } from '../state/models';
import type { Configurator } from '../state/useConfigurator';
import { stepsFor } from '../steps';
import { liftFrameOf } from '../viewer/liftMotion';
import { modelHangers, modelMechanisms } from '../viewer/mechanisms';
import { Button } from './Button';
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
 * presentation over the 3D (this panel is never rendered there). Hardware rows come later.
 */
export function ReviewPanel({
  config,
  price,
  cartCount,
  orderTotal,
  canAddMore,
  onConfirm,
  onAddMore,
  onEdit,
  onStep,
}: {
  config: Configurator;
  /** the price the customer may see (null: none yet, or not shown; 'ask': the manager tells it) */
  price: number | 'ask' | null;
  /** other products already in the cart */
  cartCount: number;
  /** D-60: the whole order with this product (its pieces nested together; null: not known) */
  orderTotal: number | 'ask' | null;
  canAddMore: boolean;
  onConfirm: () => void;
  onAddMore: () => void;
  onEdit: () => void;
  /** D-63: a step pill (computer) takes the customer back to that step */
  onStep: (step: string) => void;
}) {
  const { t, lang } = useI18n();
  const { template, params, view } = config;
  const summary = useMemo(
    () => summarizeResult(params, view.result, lang, template),
    [params, view.result, lang, template],
  );
  const steps = stepsFor(template, view.result);
  const product = template.templateId;
  const bazis = isBazis(template);
  // the two decors are named per product (as in the summary line)
  const [mainLabel, secondLabel] =
    product === 'desk'
      ? [
          t('present.top'),
          // the legs' decor or the lift frame's colour (never the legs row's word: "Опоры" twice)
          t(params.legs === 'metal_lift' ? 'param.frameColor' : 'param.legMaterial'),
        ]
      : product === 'pedestal'
        ? [t('present.corpus'), t('present.front')]
        : [t('present.corpus'), t('present.door')];
  const sectionsLabel =
    product === 'desk'
      ? t('param.legs')
      : product === 'pedestal'
        ? t('param.layout')
        : t('summary.sectionsRow');
  // ADR-025: a collection model - the model, its size, its decor (founder 2026-12-01: and its
  // own mechanisms, "Samet Master 18 mm — 4 ta · Camet SO Class — 1 juft")
  const mechs = bazis
    ? modelMechanisms(view.result, template)
        .map((m) => `${m.name} — ${t(`hw.bazis.count.${m.kind}`, { count: m.qty })}`)
        // founder 2026-12-05 (Figma B4): and the hanger the price includes
        .concat(
          modelHangers(view.result, template).map(
            (h) =>
              `${t(`hw.hanger.${h.kind}`, { length: h.lengthMm })} — ${t('hw.bazis.count.hinge', { count: h.count })}`,
          ),
        )
        .join(' · ')
    : '';
  const rows: [string, string][] = bazis
    ? [
        [t('summary.model'), summary.productName],
        [t('summary.size'), summary.sizeCm],
        // ADR-042: the electric desk's top and its frame's colour
        [t(summary.door ? 'param.topMaterial' : 'param.decor'), summary.corpus],
        ...(summary.door ? ([[t('param.frameColor'), summary.door]] as [string, string][]) : []),
        // founder 2026-12-01: "Polkalar soni: 5" / "Tortmalar soni: 4" where it is a choice
        ...summary.sections
          .split(' · ')
          .filter(Boolean)
          .map((s) => s.split(': ') as [string, string]),
        ...(liftFrameOf(view.result)
          ? ([[t('hw.lift.title'), t('hw.lift.name')]] as [string, string][])
          : []),
        ...(mechs ? ([[t('summary.mechanisms'), mechs]] as [string, string][]) : []),
      ]
    : [
        [t('summary.size'), summary.sizeCm],
        [mainLabel, summary.corpus],
        ...(summary.door ? ([[secondLabel, summary.door]] as [string, string][]) : []),
        ...(summary.sections ? ([[sectionsLabel, summary.sections]] as [string, string][]) : []),
      ];

  return (
    <section className="review-panel" data-testid="review-panel">
      <div className="step-progress review-progress">
        <p>
          <strong>
            {steps.length} / {steps.length} · {t('step.review')}
          </strong>
          <span>{t('nav.nextLabel', { label: t('contact.title') })}</span>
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
          product={isBazis(template) ? kindOf(template) : product}
          steps={steps}
        />
      </div>
      <div className="review-card">
        <h1 className="review-title">{t('present.title')}</h1>
        <p className="review-sub">{t(presentSubtitleKey(kindOf(template)))}</p>
        {price !== null && (
          <div className="review-price" data-testid="review-price">
            <span>{t('price.total')}</span>
            <strong>
              {price === 'ask' ? t('price.ask') : `${money(price)} ${t('price.currency')}`}
            </strong>
          </div>
        )}
        <dl className="review-specs" data-testid="review-specs">
          {rows.map(([k, v], i) => (
            <div key={i}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        {cartCount > 0 && (
          <p className="present-cart-note">{t('cart.note', { count: cartCount })}</p>
        )}
        {cartCount > 0 && orderTotal !== null && (
          <div className="review-order" data-testid="review-order-total">
            <span>{t('cart.orderTotal')}</span>
            <strong>
              {orderTotal === 'ask'
                ? t('price.ask')
                : `${money(orderTotal)} ${t('price.currency')}`}
            </strong>
          </div>
        )}
      </div>
      <div className="review-actions">
        <Button variant="success" large onClick={onConfirm} data-testid="review-confirm">
          {t(cartCount > 0 ? 'cart.orderAll' : 'present.confirm')}
        </Button>
        {canAddMore && (
          <Button variant="secondary" onClick={onAddMore} data-testid="review-cart-add">
            {t('cart.addMore')}
          </Button>
        )}
        <Button variant="text" onClick={onEdit} data-testid="review-edit">
          {t('present.edit')}
        </Button>
      </div>
    </section>
  );
}
