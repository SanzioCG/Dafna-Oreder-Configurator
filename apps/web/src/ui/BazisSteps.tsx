import { getParamDef } from '@dafna/engine';
import { useI18n } from '../i18n/I18n';
import { mainBoard } from '../lead/summary';
import type { Mode } from '../mode';
import { kindOf } from '../state/models';
import type { Configurator } from '../state/useConfigurator';
import { cmText, unitSystemFor } from '../viewer/dimensions';
import { modelMechanisms, type MechanismKind } from '../viewer/mechanisms';
import { MaterialSwatch } from './MaterialSwatch';
import { MechPhoto } from './MechPhoto';

/** founder 2026-12-01: the rows in this order - width, depth, height */
const DIMS = [
  ['widthMm', 'width', 'param.width'],
  ['depthMm', 'depth', 'param.depth'],
  ['heightMm', 'height', 'param.height'],
] as const;
type DimKey = (typeof DIMS)[number][0];

/** "46,5 sm" (Dafna's mini desk is 46.5 deep), "120 sm"; staff in mm */
const chipValue = (mm: number, units: 'cm' | 'mm') => (units === 'mm' ? String(mm) : cmText(mm));

/**
 * ADR-025 step 1 "Joy" of a collection model: the sizes Dafna drew, one row of chips per
 * dimension - Kenglik, Chuqurlik, Balandlik (founder: "hammasi alohida qatorda", as the old size
 * step). A chip picks the drawn size with that value that keeps the other dimensions closest
 * (the mini desk is 46,5 deep only at 80 and 100 wide: choosing 46,5 from 120 gives 100). The
 * construction never changes; a dimension with one value shows that one chip.
 */
export function BazisSizeStep({ mode, config }: { mode: Mode; config: Configurator }) {
  const { t } = useI18n();
  const units = unitSystemFor(mode);
  const unit = t(units === 'cm' ? 'unit.cm' : 'unit.mm');
  const sizes = config.template.bazis!.sizes;
  const id = String(config.params.size ?? getParamDef(config.template, 'size')?.default);
  const current = sizes.find((s) => s.id === id) ?? sizes[0]!;
  const pick = (key: DimKey, value: number) => {
    const away = (s: (typeof sizes)[number]) =>
      DIMS.reduce((d, [k]) => d + (k === key ? 0 : Math.abs(s[k] - current[k])), 0);
    const best = sizes.filter((s) => s[key] === value).sort((a, b) => away(a) - away(b))[0];
    if (best) config.setParam('size', best.id);
  };
  return (
    <section className="card step-card" data-step="size" data-card="size">
      <div className="card-head">
        <h2>{t(`step.size.title.${kindOf(config.template)}`)}</h2>
        <p className="muted">{t('step.size.hint.bazis')}</p>
      </div>
      {DIMS.map(([key, param, labelKey]) => {
        const values = [...new Set(sizes.map((s) => s[key]))].sort((a, b) => a - b);
        const label = t(labelKey);
        return (
          <div className="param" data-param={param} key={key}>
            <span className="param-label">{label}</span>
            <div className="chips" role="radiogroup" aria-label={label}>
              {values.map((v) => {
                const selected = current[key] === v;
                return (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    data-value={v}
                    className={selected ? 'segment chip active' : 'segment chip'}
                    onClick={() => pick(key, v)}
                  >
                    {`${chipValue(v, units)} ${unit}`}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </section>
  );
}

/**
 * Founder 2026-12-01: "Mexanizmlar" of a collection model - its own hinges and slides as the
 * Bazis file has them (Samet), with their count; nothing to choose. The 3D view opens the doors
 * and pulls the drawers out with the mechanisms highlighted; "Yopilishini ko'rish" plays how one
 * closes (soft close or not, from the catalogue).
 */
export function BazisMechanismStep({
  config,
  onDemo,
}: {
  config: Configurator;
  onDemo?: (kind: MechanismKind, brand: string) => void;
}) {
  const { t } = useI18n();
  const mechs = modelMechanisms(config.view.result);
  return (
    <section
      className="card step-card hardware-card"
      data-step="hardware"
      data-card="hardware"
      data-testid="hardware"
    >
      <div className="card-head">
        <h2>{t('hw.title')}</h2>
        <p className="muted">{t('hw.hint.bazis')}</p>
      </div>
      {mechs.map((m) => (
        <div className="param" key={m.ref} data-testid={`mech-${m.kind}`}>
          <div className="hw-head">
            <span className="param-label">{t(`hw.bazis.${m.kind}`)}</span>
            {onDemo && (
              <button
                type="button"
                className="btn btn-secondary hw-demo"
                data-testid={`demo-${m.kind}`}
                onClick={() => onDemo(m.kind, m.brand)}
              >
                ▶ {t(`hw.demo.${m.kind}`)}
              </button>
            )}
          </div>
          <div className="option-row active hw-current">
            <MechPhoto kind={m.kind} brand={m.brand} alt={m.name} />
            <span className="option-text">
              <span className="option-title">{m.name}</span>
              <span className="option-hint">
                {[
                  t(`hw.bazis.count.${m.kind}`, { count: m.qty }),
                  ...(m.softClose ? [t('hw.softClose')] : []),
                ].join(' · ')}
              </span>
            </span>
          </div>
        </div>
      ))}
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
