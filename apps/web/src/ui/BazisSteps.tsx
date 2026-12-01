import { getParamDef } from '@dafna/engine';
import { useI18n } from '../i18n/I18n';
import { mainBoard } from '../lead/summary';
import type { Mode } from '../mode';
import { kindOf } from '../state/models';
import type { Configurator } from '../state/useConfigurator';
import { toDisplay, unitSystemFor } from '../viewer/dimensions';
import { MaterialSwatch } from './MaterialSwatch';

/**
 * ADR-025 step 1 "Joy" of a collection model: one of the sizes Dafna drew, as chips
 * "120 × 75 × 60 sm" (founder: the construction never changes; a model's variants that differ
 * only in size are its sizes). One size = one chip.
 */
export function BazisSizeStep({ mode, config }: { mode: Mode; config: Configurator }) {
  const { t } = useI18n();
  const units = unitSystemFor(mode);
  const unit = t(units === 'cm' ? 'unit.cm' : 'unit.mm');
  const sizes = config.template.bazis!.sizes;
  const current = String(config.params.size ?? getParamDef(config.template, 'size')?.default);
  const label = t('summary.size');
  return (
    <section className="card step-card" data-step="size" data-card="size">
      <div className="card-head">
        <h2>{t(`step.size.title.${kindOf(config.template)}`)}</h2>
        <p className="muted">{t('step.size.hint.bazis')}</p>
      </div>
      <div className="param" data-param="size">
        <span className="param-label">{label}</span>
        <div className="chips" role="radiogroup" aria-label={label} data-testid="bazis-sizes">
          {sizes.map((s) => {
            const selected = s.id === current;
            return (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={selected}
                data-value={s.id}
                className={selected ? 'segment chip active size-chip' : 'segment chip size-chip'}
                onClick={() => config.setParam('size', s.id)}
              >
                {[s.widthMm, s.heightMm, s.depthMm].map((v) => toDisplay(v, units)).join(' × ')}{' '}
                {unit}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/**
 * ADR-025 step 2 "Rang" of a collection model: its decor (MODEST: Kashemir), shown as the board's
 * swatch. One option until the collection's next decor comes as its own Bazis files.
 */
export function BazisColorStep({ config }: { config: Configurator }) {
  const { t } = useI18n();
  const board = mainBoard(config.view.result);
  const label = t('param.decor');
  return (
    <section className="card step-card" data-step="color" data-card="color">
      <div className="card-head">
        <h2>{t(`step.color.title.${kindOf(config.template)}`)}</h2>
        <p className="muted">
          {t('step.color.hint.bazis', { name: config.template.bazis!.family })}
        </p>
      </div>
      {board && (
        <div className="param" data-param="decor">
          <span className="param-label">{label}</span>
          <MaterialSwatch
            options={[board]}
            value={board}
            corpusValue={board}
            mode="customer"
            label={label}
            onChange={() => undefined}
          />
        </div>
      )}
    </section>
  );
}
