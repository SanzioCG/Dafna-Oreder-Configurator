import { defaultParams, type Template } from '@dafna/engine';
import { useState } from 'react';
import { useI18n } from '../i18n/I18n';
import type { Mode } from '../mode';
import { PRODUCTS, modelName, modelsOf, type ProductId } from '../state/models';
import { Button } from '../ui/Button';
import { ArrowLeftIcon } from '../ui/icons';
import { toDisplay, unitSystemFor } from '../viewer/dimensions';
import { ModelThumbnail } from './ModelThumbnail';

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
export function StartScreen({
  mode,
  onPick,
  onProductChange,
  site = false,
}: {
  mode: Mode;
  /** a collection model was picked (its templateId) */
  onPick: (templateId: string) => void;
  /** D-43: the product screen (null) or a product's models - the website lays them out differently */
  onProductChange?: (product: ProductId | null) => void;
  /** D-55: the website (not a shop kiosk): the staff sign-in link */
  site?: boolean;
}) {
  const { t, lang } = useI18n();
  const [product, setProductState] = useState<ProductId | null>(null);
  const setProduct = (p: ProductId | null) => {
    setProductState(p);
    onProductChange?.(p);
  };
  const units = unitSystemFor(mode);
  const unit = t(units === 'cm' ? 'unit.cm' : 'unit.mm');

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
                {/* D-43: the designer's flat illustration on the product's pastel (Figma "Product Card") */}
                <span
                  className="product-illus"
                  style={{ background: PRODUCT_FILL[p] }}
                  aria-hidden="true"
                >
                  <img
                    className="product-icon"
                    src={`/illustrations/${p}.svg`}
                    alt=""
                    draggable={false}
                  />
                </span>
                <span className="product-card-name">{t(`product.${p}`)}</span>
                <span className="product-card-hint">{t(`start.productHint.${p}`)}</span>
                <strong className="product-card-count">{t('start.models', { count })}</strong>
                <span className="btn btn-secondary btn-wide product-card-choose" aria-hidden="true">
                  {t('start.choose')}
                </span>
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
  const collections = [...new Set(models.map((m) => m.bazis!.family))];
  // "80 × 75 × 60 sm" for one size, "80–140 sm" (widths) for several
  const sizesLine = (m: Template) => {
    const sizes = m.bazis!.sizes;
    const d = (mm: number) => toDisplay(mm, units);
    if (sizes.length === 1) {
      const s = sizes[0]!;
      return `${d(s.widthMm)} × ${d(s.depthMm)} × ${d(s.heightMm)} ${unit}`;
    }
    const pick = sizes.every((s) => s.widthMm === sizes[0]!.widthMm) ? 'heightMm' : 'widthMm';
    const values = sizes.map((s) => s[pick]);
    return `${d(Math.min(...values))}–${d(Math.max(...values))} ${unit}`;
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
      {collections.map((family) => (
        <section className="collection" key={family} data-collection={family}>
          <h2 className="collection-title">{t('start.collection', { name: family })}</h2>
          <div className="model-grid">
            {models
              .filter((m) => m.bazis!.family === family)
              .map((m, i) => {
                const name = modelName(m, lang);
                const sizes = m.bazis!.sizes.length;
                return (
                  <section
                    key={m.templateId}
                    className="card model-card"
                    style={
                      { '--card-fill': MODEL_FILLS[i % MODEL_FILLS.length] } as React.CSSProperties
                    }
                    data-model={m.templateId}
                  >
                    <ModelThumbnail params={defaultParams(m)} label={name} template={m} />
                    <div className="model-meta">
                      <h2>{name}</h2>
                      <span className="model-line">
                        <span className="model-width">{sizesLine(m)}</span>
                        {sizes > 1 && (
                          <span className="model-parts">{t('start.sizes', { count: sizes })}</span>
                        )}
                      </span>
                    </div>
                    <Button
                      variant="secondary"
                      wide
                      onClick={() => onPick(m.templateId)}
                      aria-label={`${name}: ${t('start.choose')}`}
                    >
                      {t('start.choose')}
                    </Button>
                  </section>
                );
              })}
          </div>
        </section>
      ))}
    </div>
  );
}
