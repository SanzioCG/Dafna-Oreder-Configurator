import type { InteriorPreset } from '@dafna/engine';
import { useI18n } from '../i18n/I18n';
import type { Mode } from '../mode';
import { optionsOf } from '../state/models';
import type { Configurator } from '../state/useConfigurator';
import { ChipRow } from './BazisSteps';
import { PresetIcon } from './icons';
import { SelectionGrid } from './SelectionGrid';

interface BazisInteriorStepProps {
  mode: Mode;
  config: Configurator;
  /** 0-based selected compartment (shared with the 3D view) */
  selected: number;
  onSelect: (index: number) => void;
}

/**
 * Founder 2026-12-05 ("shkaf ichidagi tuzilishini ham edit qila olishi kerak", "hamma shkaf va
 * tumbalar uchun"): step 2 "Ichki" of a collection model. A cabinet: its compartments (left /
 * right, also a tap in 3D), what each one holds - long clothes, short clothes + shelves, shelves -
 * and the shelves' count while a compartment has shelves; a pedestal: its drawers' count. The
 * engine parameters: interior1 / interior2, shelves, drawers (template 5.0.0, bazis-param-v4).
 */
export function BazisInteriorStep({ mode, config, selected, onSelect }: BazisInteriorStepProps) {
  const { t } = useI18n();
  const staff = mode === 'staff';
  const sections = config.view.result.sections;
  const count = sections.length;
  const sel = Math.max(0, Math.min(selected, count - 1));
  const def = config.template.parameters.find(
    (p) => p.key === `interior${sel + 1}` && p.customerVisible,
  );
  const value = def ? String(config.params[def.key] ?? def.default) : null;
  // the shelves' count matters while a compartment holds shelves
  const withShelves = sections.some((s) => s.preset !== 'long_hang');
  const counter = (key: 'shelves' | 'drawers', labelKey: string) => {
    const d = config.template.parameters.find((p) => p.key === key && p.uiStep === 'interior');
    const values = optionsOf(config.template, key);
    if (!d || values.length < 2) return null;
    const current = Number(config.params[key] ?? d.default);
    const label = t(labelKey);
    return (
      <div className="param" data-param={key}>
        <span className="param-label">{label}</span>
        <ChipRow label={label} current={current}>
          {values.map((v) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={current === v}
              data-value={v}
              className={current === v ? 'segment chip active' : 'segment chip'}
              onClick={() => config.setParam(key, v)}
            >
              {String(v)}
            </button>
          ))}
        </ChipRow>
      </div>
    );
  };
  const partLabel = (i: number) =>
    count === 2 ? t(i === 0 ? 'c.partLeft' : 'c.partRight') : String(i + 1);

  return (
    <section className="card step-card" data-step="interior" data-card="interior">
      <div className="card-head">
        <h2>{t(def ? 'step.interior.title' : 'step.interior.title.pedestal')}</h2>
        <p className="muted">
          {t(def ? 'step.interior.hint.bazis' : 'step.interior.hint.bazisDrawers')}
        </p>
      </div>

      {def && count > 1 && (
        <div className="param" data-testid="bazis-parts">
          <span className="param-label">{t('c.part')}</span>
          <SelectionGrid
            options={sections.map((_, i) => i)}
            value={sel}
            onChange={onSelect}
            label={partLabel}
            ariaLabel={t('c.part')}
          />
        </div>
      )}

      {def && value && (
        <div
          className="option-list"
          role="radiogroup"
          aria-label={t('c.partFill', { n: sel + 1 })}
          data-testid="bazis-fills"
        >
          {(def.options ?? []).map(String).map((o) => {
            const active = o === value;
            return (
              <button
                key={o}
                type="button"
                role="radio"
                aria-checked={active}
                data-preset={o}
                className={active ? 'option-row active' : 'option-row'}
                onClick={() => config.setParam(def.key, o)}
              >
                <span className="icon-badge option-badge">
                  <PresetIcon preset={o as InteriorPreset} />
                </span>
                <span className="option-text">
                  <span className="option-title">{t(`option.interior.${o}`)}</span>
                  <span className="option-hint">{t(`c.hint.${o}`)}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      {withShelves && counter('shelves', 'param.shelfCount')}
      {counter('drawers', 'param.drawerCount')}

      {staff && sections[sel] && (
        <p className="param-note" data-testid="interior-details">
          {sections[sel].preset} ({sections[sel].presetSource}) · {sections[sel].innerWidthMm} ×{' '}
          {sections[sel].innerHeightMm} × {sections[sel].innerDepthMm} mm ·{' '}
          {t('interior.details.shelves', {
            count: sections[sel].shelves.length,
            positions: sections[sel].shelves.map((s) => `${s.yMm}`).join(', ') || '—',
          })}
        </p>
      )}
    </section>
  );
}
