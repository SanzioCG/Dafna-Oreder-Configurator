import type { InteriorPreset } from '@dafna/engine';
import { useI18n } from '../i18n/I18n';
import type { Mode } from '../mode';
import { optionsOf } from '../state/models';
import type { Configurator } from '../state/useConfigurator';
import { SizeChips } from './BazisSizeStep';
import { DrawersIcon, InteriorIcon } from './interiorIcons';
import { InteriorSchema, PedestalSchema } from './InteriorSchema';
import { blockingIssue } from './optionAvailability';
import { customerReason } from './plainText';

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
  // founder 2026-12-05 ("polkalar sonini cheklash kerak, ko'paytirsa ham ishlamayapti"): the count
  // is the shelves of a "Javonlar" compartment - shown only while one holds shelves (short clothes
  // keep their own shelves under the hanging zone)
  // Figma B1: the count belongs to the selected "Javonlar" compartment
  const withShelves = sections[sel]?.preset === 'shelves';
  const counter = (key: string, labelKey: string) => {
    const d = config.template.parameters.find((p) => p.key === key && p.uiStep === 'interior');
    const values = optionsOf(config.template, key);
    if (!d || values.length < 2) return null;
    const current = Number(config.params[key] ?? d.default);
    const label = t(labelKey);
    return (
      <div className="param" data-param={key}>
        <span className="param-label">{label}</span>
        <SizeChips
          def={d}
          label={label}
          values={values}
          current={current}
          text={String}
          mode={mode}
          config={config}
        />
      </div>
    );
  };
  const partLabel = (i: number) =>
    count === 2 ? t(i === 0 ? 'c.partLeft' : 'c.partRight') : String(i + 1);
  const heightMm = Number(config.params.height ?? 2200);
  // Figma B1: a pedestal's drawers as rows with a drawing of each (not count chips)
  const drawersDef = config.template.parameters.find(
    (p) => p.key === 'drawers' && p.uiStep === 'interior',
  );
  const drawerValues = drawersDef ? optionsOf(config.template, 'drawers') : [];
  const drawers = Number(config.params.drawers ?? drawersDef?.default ?? 3);
  const withDrawers = !def && drawersDef !== undefined && drawerValues.length > 1;
  // CYBER (founder 2026-12-21, bazis-param-v6): the office's shelf count behind the doors / in
  // the open part (a zone each)
  const zones = (config.template.bazis?.param?.zones ?? [])
    .map((z) => config.template.parameters.find((p) => p.key === z.key && p.customerVisible))
    .filter((p) => p !== undefined);
  const withZones = !def && !withDrawers && zones.length > 0;

  return (
    <section className="card step-card" data-step="interior" data-card="interior">
      <div className="card-head">
        <h2>
          {t(
            def
              ? 'step.interior.title'
              : withDrawers
                ? 'step.interior.title.drawers'
                : withZones
                  ? 'step.interior.title.zones'
                  : 'step.interior.title.pedestal',
          )}
        </h2>
        <p className="muted">
          {t(
            def
              ? 'step.interior.hint.bazis'
              : withZones
                ? 'step.interior.hint.zones'
                : 'step.interior.hint.bazisDrawers',
          )}
        </p>
      </div>

      {/* Figma B1: the schema - each compartment drawn with what it holds, tapped to pick it */}
      {def && count > 0 && (
        <InteriorSchema
          sections={sections}
          selected={sel}
          onSelect={onSelect}
          heightMm={heightMm}
          partLabel={partLabel}
        />
      )}
      {withDrawers && <PedestalSchema drawers={drawers} />}

      {def && value && (
        <p className="param-label" data-testid="bazis-part-title">
          {count > 1 ? t('c.partFillNamed', { part: partLabel(sel) }) : t('c.partFillOne')}
        </p>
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
                  <InteriorIcon preset={o as InteriorPreset} />
                </span>
                <span className="option-text">
                  <span className="option-title">{t(`option.interior.${o}`)}</span>
                  <span className="option-hint">{t(`c.hint.${o}`)}</span>
                </span>
                <span className="option-radio" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      )}

      {withShelves && counter('shelves', 'param.shelfCount')}
      {withZones && zones.map((z) => <div key={z.key}>{counter(z.key, z.labelKey)}</div>)}
      {withDrawers && drawersDef ? (
        <div
          className="option-list"
          role="radiogroup"
          aria-label={t('param.drawerCount')}
          data-testid="bazis-drawers"
        >
          {drawerValues.map((v) => {
            const active = v === drawers;
            const code = active
              ? null
              : blockingIssue(drawersDef, v, config.params, mode, config.template);
            const hintKey = `c.drawers.hint.${v}`;
            const hint = t(hintKey);
            return (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={t('c.drawers', { count: v })}
                disabled={code !== null}
                data-value={v}
                className={active ? 'option-row active' : 'option-row'}
                onClick={() => config.setParam(drawersDef.key, v)}
              >
                <span className="icon-badge option-badge">
                  <DrawersIcon count={v} />
                </span>
                <span className="option-text">
                  <span className="option-title">{t('c.drawers', { count: v })}</span>
                  {code ? (
                    <span className="option-hint option-reason">{customerReason(t, code)}</span>
                  ) : (
                    hint !== hintKey && <span className="option-hint">{hint}</span>
                  )}
                </span>
                <span className="option-radio" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      ) : (
        counter('drawers', 'param.drawerCount')
      )}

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
