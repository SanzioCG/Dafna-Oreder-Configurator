import { allMaterials, collectionDecors, KASHEMIR_BOARD } from '@dafna/engine';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/I18n';
import type { Mode } from '../mode';
import { kindOf, optionsOf } from '../state/models';
import type { Configurator } from '../state/useConfigurator';
import { cmText, unitSystemFor } from '../viewer/dimensions';
import { modelMechanisms, type MechanismKind } from '../viewer/mechanisms';
import { MaterialSwatch } from './MaterialSwatch';
import { MechPhoto } from './MechPhoto';

/**
 * Founder 2026-12-01: the rows in this order - width, depth, height (a size in mm), then the
 * shelves' and the drawers' count where the model has that choice
 */
const ROWS = [
  ['width', 'param.width', true],
  ['depth', 'param.depth', true],
  ['height', 'param.height', true],
  ['shelves', 'param.shelfCount', false],
  ['drawers', 'param.drawerCount', false],
] as const;

/** "46,5 sm" (Dafna's mini desk is 46.5 deep), "120 sm"; staff in mm */
const chipValue = (mm: number, units: 'cm' | 'mm') => (units === 'mm' ? String(mm) : cmText(mm));

/**
 * Founder 2026-12-05 ("sahifani UX tomonini o'ylash kerak"): a row's values in one line that
 * scrolls sideways (8 heights no longer stack into three lines on a phone); the chosen one is
 * scrolled into view. Values that fit share the row's width.
 */
export function ChipRow({
  label,
  current,
  children,
}: {
  label: string;
  current: number;
  children: React.ReactNode;
}) {
  const row = useRef<HTMLDivElement>(null);
  // more chips to the right: the edge fades (only then)
  const [more, setMore] = useState(false);
  const measure = () => {
    const box = row.current;
    if (box) setMore(box.scrollLeft + box.clientWidth < box.scrollWidth - 2);
  };
  useEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  useEffect(() => {
    const el = row.current?.querySelector<HTMLElement>('[aria-checked="true"]');
    const box = row.current;
    if (!el || !box) return;
    // keep the chosen chip visible without moving the page (scrollIntoView would scroll it too)
    const left = el.offsetLeft - box.offsetLeft;
    if (left < box.scrollLeft || left + el.offsetWidth > box.scrollLeft + box.clientWidth)
      box.scrollTo?.({ left: left - (box.clientWidth - el.offsetWidth) / 2, behavior: 'smooth' });
  }, [current]);
  return (
    <div
      className={more ? 'chips chips-row more' : 'chips chips-row'}
      role="radiogroup"
      aria-label={label}
      ref={row}
      onScroll={measure}
    >
      {children}
    </div>
  );
}

/**
 * ADR-025 step 1 "Joy" of a collection model: one row of chips per dimension - Kenglik,
 * Chuqurlik, Balandlik (founder: "hammasi alohida qatorda", as the old size step) - and, founder
 * 2026-12-01, the shelves' / drawers' count. Every value is a choice of its own: the sizes Dafna
 * did not draw are computed from the nearest drawn one (bazis-param-v1); a row with one value
 * shows that one chip.
 */
export function BazisSizeStep({ mode, config }: { mode: Mode; config: Configurator }) {
  const { t } = useI18n();
  const units = unitSystemFor(mode);
  const unit = t(units === 'cm' ? 'unit.cm' : 'unit.mm');
  return (
    <section className="card step-card" data-step="size" data-card="size">
      <div className="card-head">
        <h2>{t(`step.size.title.${kindOf(config.template)}`)}</h2>
        <p className="muted">{t('step.size.hint.bazis')}</p>
      </div>
      {ROWS.map(([key, labelKey, isSize]) => {
        const def = config.template.parameters.find((p) => p.key === key);
        // founder 2026-12-05: the counts of a 5.0.0 model are chosen on "Ichki"
        if (!def || def.uiStep !== 'size') return null;
        const values = optionsOf(config.template, key);
        if (values.length === 0) return null;
        const current = Number(config.params[key] ?? def.default);
        const label = t(labelKey);
        return (
          <div className="param" data-param={key} key={key}>
            <span className="param-label">{label}</span>
            <ChipRow label={label} current={current}>
              {values.map((v) => {
                const selected = current === v;
                return (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    data-value={v}
                    className={selected ? 'segment chip active' : 'segment chip'}
                    onClick={() => config.setParam(key, v)}
                  >
                    {isSize ? `${chipValue(v, units)} ${unit}` : String(v)}
                  </button>
                );
              })}
            </ChipRow>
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
  const mechs = modelMechanisms(config.view.result, config.template);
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
 * ADR-025 step 2 "Rang" of a collection model: founder 2026-12-01, the collection's decors
 * (MODEST: Kashemir as drawn, white, Sonoma oak, anthracite, walnut) as swatches; every 16 mm
 * board of the model takes the chosen one.
 */
export function BazisColorStep({ config }: { config: Configurator }) {
  const { t } = useI18n();
  const label = t('param.decor');
  const options = collectionDecors(config.template, allMaterials);
  const value = String(config.params.decor ?? KASHEMIR_BOARD);
  return (
    <section className="card step-card" data-step="color" data-card="color">
      <div className="card-head">
        <h2>{t(`step.color.title.${kindOf(config.template)}`)}</h2>
        <p className="muted">
          {t('step.color.hint.bazis', { name: config.template.bazis!.family })}
        </p>
      </div>
      <div className="param" data-param="decor">
        <span className="param-label">{label}</span>
        <MaterialSwatch
          options={options}
          value={value}
          corpusValue={value}
          mode="customer"
          label={label}
          onChange={(id) => config.setParam('decor', id)}
        />
      </div>
    </section>
  );
}
