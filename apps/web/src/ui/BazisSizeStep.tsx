import type { GenerateResult, ParamDef, Template } from '@dafna/engine';
import { useI18n } from '../i18n/I18n';
import type { Mode } from '../mode';
import { optionsOf } from '../state/models';
import type { Configurator } from '../state/useConfigurator';
import { cmText, formatSize, unitSystemFor } from '../viewer/dimensions';
import { liftRangeOf } from '../viewer/liftMotion';
import { Button, IconButton } from './Button';
import { ArrowRightIcon, MinusIcon, PlusIcon } from './icons';
import { NoteIcon } from './interiorIcons';
import { blockingIssue } from './optionAvailability';
import { customerReason } from './plainText';
import { money, priceVisible, usePrice } from './PriceTag';

/**
 * Founder 2026-12-01: the rows in this order - width, depth, height (a size in mm), then the
 * shelves' and the drawers' count where the model has that choice on this step (before 5.0.0)
 */
const ROWS = [
  ['width', 'param.width', true],
  ['depth', 'param.depth', true],
  ['height', 'param.height', true],
  ['shelves', 'param.shelfCount', false],
  ['drawers', 'param.drawerCount', false],
] as const;

type RowKey = (typeof ROWS)[number][0];

/** "46,5 sm" (Dafna's mini desk is 46.5 deep), "120 sm"; staff in mm */
const chipValue = (mm: number, units: 'cm' | 'mm') => (units === 'mm' ? String(mm) : cmText(mm));

/**
 * Founder 2026-12-05 (the "Joy" UX task): a row's chips in a grid that wraps - 3 columns on a
 * phone (CSS), on a wider panel all in one row up to 6, more in balanced rows (8 heights: 4 + 4).
 * Never a sideways scroll.
 */
export const chipColumns = (n: number) =>
  n <= 6 ? Math.max(n, 1) : Math.ceil(n / Math.ceil(n / 6));

/**
 * What the chosen size does to the construction, read from the template's own rules (never
 * written per model): the post from its width, a door in two leaves over the widest door, the
 * hanger of a shallow garderob. Returns i18n keys per row.
 */
export function sizeHints(
  template: Template,
  result: GenerateResult,
): Partial<Record<RowKey, string[]>> {
  const rules = template.bazis?.param;
  if (!rules) return {};
  const width: string[] = [];
  const depth: string[] = [];
  const posts = result.panels.filter((p) => p.role === 'partition').length;
  if (rules.post && posts > 0) width.push('c.hint.post');
  const doors = result.panels.filter((p) => p.role === 'door').length;
  if (rules.doorMaxMm && doors > posts + 1) width.push('c.hint.twoLeaves');
  const hanging = rules.interior?.drawn.some((f) => f !== 'shelves');
  // Figma B2: a shallow cabinet hangs the clothes on a pull-out hanger, a deep one on a rail
  if (hanging && rules.interior)
    depth.push(
      Number(result.dimensions?.depthMm) < rules.interior.rail.fromDepthMm
        ? 'c.hint.pullOut'
        : 'c.hint.flangeRail',
    );
  return { width, depth };
}

/**
 * ADR-025 step 1 "Joy" of a collection model (founder 2026-12-05, the "Joy" UX task):
 * "O'lchamni tanlang" - one row per dimension, "Kenglik · 80 sm" over the row's chips (the
 * template's customerValues only); a value the model cannot take is disabled with its reason; what
 * the size does to the construction is said under the row; the size and the price at the bottom.
 * Staff: a long row (the 8 heights) is a stepper with its construction range in mm.
 */
export function BazisSizeStep({
  mode,
  config,
  onHelp,
}: {
  mode: Mode;
  config: Configurator;
  /** ADR-049: "Yordam beramiz" (customers of the website) */
  onHelp?: () => void;
}) {
  const { t } = useI18n();
  const staff = mode === 'staff';
  const units = unitSystemFor(mode);
  const unit = t(units === 'cm' ? 'unit.cm' : 'unit.mm');
  const hints = sizeHints(config.template, config.view.result);
  // ADR-042: the electric desk - only its top is sized, by its length and width
  const top = liftRangeOf(config.template);
  // ADR-044: one size only - it is told, not offered as a choice of one
  const fixed = ROWS.every(([key]) => {
    const def = config.template.parameters.find((p) => p.key === key);
    return def?.uiStep !== 'size' || optionsOf(config.template, key).length <= 1;
  });
  return (
    <section className="card step-card" data-step="size" data-card="size">
      <div className="card-head">
        <h2>
          {t(
            top
              ? fixed
                ? 'step.size.title.fixed'
                : 'step.size.title.top'
              : 'step.size.title.bazis',
          )}
        </h2>
        <p className="muted">
          {top
            ? t(fixed ? 'step.size.hint.fixed' : 'step.size.hint.top', {
                min: cmText(top.minMm),
                max: cmText(top.maxMm),
              })
            : t('step.size.hint.bazis')}
        </p>
      </div>
      {ROWS.map(([key, labelKey, isSize]) => {
        const def = config.template.parameters.find((p) => p.key === key);
        // founder 2026-12-05: the counts of a 5.0.0 model are chosen on "Ichki"
        if (!def || def.uiStep !== 'size') return null;
        const values = optionsOf(config.template, key);
        if (values.length === 0) return null;
        const current = Number(config.params[key] ?? def.default);
        const label = t(top ? `param.top.${key}` : labelKey);
        const text = (v: number) => (isSize ? `${chipValue(v, units)} ${unit}` : String(v));
        const notes = hints[key] ?? [];
        return (
          <div className="param" data-param={key} key={key}>
            <span className="param-label">
              {label} · <strong data-testid={`chosen-${key}`}>{text(current)}</strong>
            </span>
            {staff && values.length > 6 ? (
              <ValueStepper
                label={label}
                values={values}
                current={current}
                text={text}
                range={`${def.min ?? values[0]}–${def.max ?? values.at(-1)} mm`}
                onChange={(v) => config.setParam(key, v)}
              />
            ) : values.length === 1 && values[0] === current ? null : (
              <SizeChips
                def={def}
                label={label}
                values={values}
                current={current}
                text={text}
                mode={mode}
                config={config}
              />
            )}
            {notes.map((k) => (
              <p className="size-note" key={k} data-testid={`note-${k}`}>
                <span className="size-note-icon" aria-hidden="true">
                  <NoteIcon note={k} />
                </span>
                {t(k)}
              </p>
            ))}
          </div>
        );
      })}
      <SizePriceLine mode={mode} config={config} />
      {/* one size only: there is nothing to hesitate about */}
      {onHelp && !fixed && <SizeHelp onHelp={onHelp} />}
    </section>
  );
}

/** ADR-049: almost half of the visitors left on this step - an offer of help right where it is */
function SizeHelp({ onHelp }: { onHelp: () => void }) {
  const { t } = useI18n();
  return (
    <div className="size-help" data-testid="size-help">
      <span className="size-help-icon" aria-hidden="true">
        ?
      </span>
      <div>
        <h3>{t('help.box.title')}</h3>
        <p>{t('help.box.text')}</p>
        <Button
          variant="secondary"
          iconAfter={<ArrowRightIcon />}
          onClick={onHelp}
          data-testid="size-help-open"
        >
          {t('help.box.button')}
        </Button>
      </div>
    </div>
  );
}

/** the row's chips; a value the model cannot take is disabled, its reason under it */
export function SizeChips({
  def,
  label,
  values,
  current,
  text,
  mode,
  config,
}: {
  def: ParamDef;
  label: string;
  values: number[];
  current: number;
  text: (v: number) => string;
  mode: Mode;
  config: Configurator;
}) {
  const { t } = useI18n();
  return (
    <div
      className="chips size-chips"
      role="radiogroup"
      aria-label={label}
      style={{ '--cols': chipColumns(values.length) } as React.CSSProperties}
    >
      {values.map((v) => {
        const selected = current === v;
        const code = selected ? null : blockingIssue(def, v, config.params, mode, config.template);
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={code !== null}
            data-value={v}
            className={selected ? 'segment chip active' : 'segment chip'}
            onClick={() => config.setParam(def.key, v)}
          >
            {text(v)}
            {code && <small className="chip-hint">{customerReason(t, code)}</small>}
          </button>
        );
      })}
    </div>
  );
}

/** staff: "−  1830 mm  +" over the sold values, the construction's range (min–max mm) below */
function ValueStepper({
  label,
  values,
  current,
  text,
  range,
  onChange,
}: {
  label: string;
  values: number[];
  current: number;
  text: (v: number) => string;
  range: string;
  onChange: (v: number) => void;
}) {
  const { t } = useI18n();
  // a value between two sold ones (a kept old application) steps to its neighbours
  const below = [...values].reverse().find((v) => v < current);
  const above = values.find((v) => v > current);
  return (
    <div className="value-stepper" role="group" aria-label={label} data-testid="value-stepper">
      <div className="param-row">
        <IconButton
          label={`${label}: ${t('control.decrease')}`}
          icon={<MinusIcon />}
          disabled={below === undefined}
          onClick={() => below !== undefined && onChange(below)}
        />
        <output className="number-field stepper-value" aria-live="polite" data-value={current}>
          {text(current)}
        </output>
        <IconButton
          label={`${label}: ${t('control.increase')}`}
          icon={<PlusIcon />}
          disabled={above === undefined}
          onClick={() => above !== undefined && onChange(above)}
        />
      </div>
      <small className="stepper-range">{range}</small>
    </div>
  );
}

/** "50 × 40 × 183 sm · 1 323 000 so'm" at the card's bottom (width × depth × height, Dafna's order) */
function SizePriceLine({ mode, config }: { mode: Mode; config: Configurator }) {
  const { t } = useI18n();
  const price = usePrice(config);
  const d = config.view.result.dimensions;
  if (!d) return null;
  const size = formatSize(
    d.widthMm,
    liftRangeOf(config.template) ? null : d.heightMm,
    d.depthMm,
    'cm',
    t('unit.cm'),
  );
  const shown = price && priceVisible(mode, price) && !config.hasErrors;
  return (
    <p className="size-price-line" data-testid="size-price">
      <span>{size}</span>
      {shown && (
        <>
          {' · '}
          <strong>
            {price.total === null ? t('price.ask') : `${money(price.total)} ${t('price.currency')}`}
          </strong>
        </>
      )}
    </p>
  );
}
