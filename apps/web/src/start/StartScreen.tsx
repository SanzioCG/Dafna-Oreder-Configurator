import { defaultParams, type Template } from '@dafna/engine';
import { useState } from 'react';
import { useI18n } from '../i18n/I18n';
import type { Mode } from '../mode';
import {
  PRODUCTS,
  modelName,
  modelsOf,
  sizeCount,
  sizeOptions,
  type ProductId,
} from '../state/models';
import { Button } from '../ui/Button';
import { ArrowLeftIcon, ChevronIcon, ChevronRightIcon } from '../ui/icons';
import { toDisplay, unitSystemFor } from '../viewer/dimensions';
import { ModelThumbnail } from './ModelThumbnail';
import { MODEL_PICTURES, PRODUCT_PICTURES } from './modelPictures';

/** D-24: card colour of each product on the first start screen */
const PRODUCT_FILL: Record<ProductId, string> = {
  wardrobe: 'var(--step-size)',
  pedestal: 'var(--step-color)',
  desk: 'var(--step-interior)',
};

/** model cards take the step colours in turn (bento) */
const MODEL_FILLS = [
  'var(--step-size)',
  'var(--step-color)',
  'var(--step-interior)',
  'var(--accent-peach)',
];

/**
 * Step 0, in two screens (D-24):
 * 1. "Nima buyurtma qilmoqchisiz?" - three large product cards (Shkaf / Ofis tumbasi / Stol);
 * 2. ADR-025 M-2 (founder 2026-12-01): the product's models of EVERY collection, collection after
 *    collection (a heading per collection, e.g. "MODEST kolleksiyasi"), each a card with a
 *    front-view thumbnail, the model's name, its sizes and "Tanlash" - no types, no "Noldan
 *    boshlash"; "Mahsulotlar" goes back to screen 1.
 * D-55: the website's product screen ends with a quiet "Xodimlar uchun kirish" (/manager).
 */
/**
 * founder 2026-12-21: the open collection outlives the screen, so the back button from a model
 * returns to the list as it was; picking a product closes it again
 */
let openFamily: string | null = null;

export function StartScreen({
  mode,
  onPick,
  onProductChange,
  product: shown,
  site = false,
}: {
  mode: Mode;
  /** a collection model was picked (its templateId) */
  onPick: (templateId: string) => void;
  /** D-43: the product screen (null) or a product's models - the website lays them out differently */
  onProductChange?: (product: ProductId | null) => void;
  /**
   * the website (2026-12-05): the screen shown, kept by the app so the back button and "Orqaga"
   * return to the models list; undefined = the screen keeps it itself
   */
  product?: ProductId | null;
  /** D-55: the website (not a shop kiosk): the staff sign-in link */
  site?: boolean;
}) {
  const { t, lang } = useI18n();
  const [own, setOwn] = useState<ProductId | null>(shown ?? null);
  const product = shown !== undefined ? shown : own;
  /** founder 2026-12-21: the open collection (null = every collection closed) */
  const [family, setOpenFamily] = useState<string | null>(openFamily);
  const setFamily = (f: string | null) => {
    openFamily = f;
    setOpenFamily(f);
  };
  const setProduct = (p: ProductId | null) => {
    setOwn(p);
    setFamily(null);
    onProductChange?.(p);
  };
  const units = unitSystemFor(mode);
  const unit = t(units === 'cm' ? 'unit.cm' : 'unit.mm');
  // Figma B7: a range never breaks after "–" (word joiners) nor before its unit (no-break space)
  const d = (mm: number) => toDisplay(mm, units);
  const range = (v: number[]) =>
    v.length > 1 ? `${d(Math.min(...v))}\u2060–\u2060${d(Math.max(...v))}` : `${d(v[0]!)}`;
  /** the website's product row: "eni 50–100 sm" over all its models */
  const widthRange = (p: ProductId) => {
    const widths = modelsOf(p).flatMap((m) => sizeOptions(m).width);
    return t('start.widthRange', { range: `${range(widths)}\u00a0${unit}` });
  };

  if (product === null)
    return (
      <div className="start" data-testid="start-screen">
        <div className="step-intro">
          <h1>{t('start.whatTitle')}</h1>
          <p className="muted">{t('start.whatHint')}</p>
        </div>
        <div className="product-grid" aria-label={t('start.product')}>
          {PRODUCTS.map((p) => {
            const count = modelsOf(p).length;
            return (
              <button
                key={p}
                type="button"
                className="card product-card"
                data-product={p}
                aria-label={`${t(`product.${p}`)}: ${t('start.choose')}`}
                onClick={() => setProduct(p)}
              >
                {/* D-43: the designer's flat illustration on the product's pastel (Figma "Product Card");
                    Figma B7 (website): a model's picture on a grey tile, the row's chevron */}
                <span
                  className="product-illus"
                  style={site ? undefined : { background: PRODUCT_FILL[p] }}
                  aria-hidden="true"
                >
                  <img
                    className="product-icon"
                    src={site ? PRODUCT_PICTURES[p] : `/illustrations/${p}.svg`}
                    alt=""
                    draggable={false}
                  />
                </span>
                <span className="product-card-name">{t(`product.${p}`)}</span>
                <span className="product-card-hint">
                  {t(`start.productHint.${p}`)}
                  {site && ' '}
                  {site && <span className="product-card-range">· {widthRange(p)}</span>}
                </span>
                <strong className="product-card-count">{t('start.models', { count })}</strong>
                <span className="btn btn-secondary btn-wide product-card-choose" aria-hidden="true">
                  {t('start.choose')}
                </span>
                {site && <ChevronRightIcon className="model-chevron" />}
              </button>
            );
          })}
        </div>
        {site && (
          <a className="btn btn-secondary start-staff" href="/manager" data-testid="start-staff">
            {t('start.staffLogin')}
          </a>
        )}
      </div>
    );

  const models = modelsOf(product);
  const all = [...new Set(models.map((m) => m.bazis!.family))];
  // founder 2026-12-21 (CYBER): "dropdown emas, ustiga bosganda turlari chiqadi" - with more than
  // one collection each is a row that opens its models (one open at a time)
  const accordion = all.length > 1;
  const active = family && all.includes(family) ? family : null;
  // Figma B7 (2026-12-05): every dimension's range, width × depth × height -
  // "50–100 × 40–60 × 150–220 sm"; one value stays one number ("40 × 45 × 52 sm")
  const sizesLine = (m: Template) => {
    const s = sizeOptions(m);
    // ADR-042: the electric desk is sized by its top only
    const sides = [s.width, s.depth, s.height].filter((v) => v.length > 0);
    return `${sides.map(range).join(' × ')}\u00a0${unit}`;
  };

  return (
    <div className="start" data-testid="start-screen">
      <Button
        variant="text"
        icon={<ArrowLeftIcon />}
        onClick={() => setProduct(null)}
        data-testid="start-back"
      >
        {t('start.products')}
      </Button>
      <div className="step-intro">
        <h1>{t(`start.title.${product}`)}</h1>
        <p className="muted">{t('start.hint.collections')}</p>
      </div>
      {all.map((family) => {
        const open = !accordion || family === active;
        const count = models.filter((m) => m.bazis!.family === family).length;
        return (
          <section
            className={accordion ? 'collection collection-fold' : 'collection'}
            key={family}
            data-collection={family}
            data-open={open}
          >
            {accordion ? (
              <button
                type="button"
                className="card collection-toggle"
                aria-expanded={open}
                data-testid={`collection-${family}`}
                onClick={() => setFamily(open ? null : family)}
              >
                <span className="collection-toggle-name">
                  {t('start.collection', { name: family })}
                </span>
                {/* ADR-044: a collection's name says nothing to a new customer - its models do */}
                {!open && (
                  <span className="collection-peek" aria-hidden="true">
                    {models
                      .filter((m) => m.bazis!.family === family && MODEL_PICTURES[m.templateId])
                      .slice(0, 3)
                      .map((m) => (
                        <img
                          key={m.templateId}
                          src={MODEL_PICTURES[m.templateId]}
                          alt=""
                          draggable={false}
                        />
                      ))}
                  </span>
                )}
                <span className="collection-toggle-count muted">
                  {t('start.modelCount', { count })}
                </span>
                <ChevronIcon className="collection-chevron" />
              </button>
            ) : (
              <h2 className="collection-title">{t('start.collection', { name: family })}</h2>
            )}
            {open && (
              <div className="model-grid">
                {models
                  .filter((m) => m.bazis!.family === family)
                  .map((m, i) => {
                    const name = modelName(m, lang);
                    const sizes = sizeCount(m);
                    // Figma B7: the whole card is the choice (a row with a chevron on a phone)
                    return (
                      <button
                        type="button"
                        key={m.templateId}
                        className="card model-card"
                        style={
                          {
                            '--card-fill': MODEL_FILLS[i % MODEL_FILLS.length],
                          } as React.CSSProperties
                        }
                        data-model={m.templateId}
                        aria-label={`${name}: ${t('start.choose')}`}
                        onClick={() => onPick(m.templateId)}
                      >
                        <ModelPicture template={m} label={name} />
                        <span className="model-meta">
                          <span className="model-name">{name}</span>
                          <span className="model-line">
                            <span className="model-width">{sizesLine(m)}</span>
                            {sizes > 1 && (
                              <span className="model-parts">
                                {t('start.sizes', { count: sizes })}
                              </span>
                            )}
                          </span>
                        </span>
                        <span
                          className="btn btn-secondary btn-wide model-choose"
                          aria-hidden="true"
                        >
                          {t('start.choose')}
                        </span>
                        <ChevronRightIcon className="model-chevron" />
                      </button>
                    );
                  })}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

/**
 * Figma B7 (2026-12-05): the designer's drawing of each MODEST model (four cabinets told apart at
 * a glance); a model without one is drawn from its geometry as before.
 */
function ModelPicture({ template, label }: { template: Template; label: string }) {
  const src = MODEL_PICTURES[template.templateId];
  if (!src)
    return <ModelThumbnail params={defaultParams(template)} label={label} template={template} />;
  return (
    <span className="model-thumb model-picture" data-testid="model-thumb">
      <img src={src} alt="" draggable={false} />
    </span>
  );
}
