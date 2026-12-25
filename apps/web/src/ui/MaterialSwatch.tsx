import { getMaterial, SAME_AS_CORPUS, textureFor, type ParamValue } from '@dafna/engine';
import { useI18n } from '../i18n/I18n';
import type { Mode } from '../mode';
import { CATALOG } from '../state/useConfigurator';
import { CheckIcon } from './icons';
import { Toggle } from './Toggle';

interface MaterialSwatchProps {
  /** material ids, possibly including 'same_as_corpus' */
  options: readonly ParamValue[];
  value: ParamValue;
  /** current corpus material: shown as the effective decor while "same as corpus" is on */
  corpusValue: ParamValue;
  mode: Mode;
  label: string;
  onChange: (value: ParamValue) => void;
}

/**
 * Large colour swatches for a material parameter. If the options contain 'same_as_corpus',
 * a toggle sits above the swatches. While it is on, the door decor follows the corpus and the
 * door swatches are hidden (UX audit); turning it off shows them with the corpus decor selected.
 * Staff-only catalog entries (customerVisible=false) are hidden in customer mode.
 */
export function MaterialSwatch({
  options,
  value,
  corpusValue,
  mode,
  label,
  onChange,
}: MaterialSwatchProps) {
  const { t } = useI18n();
  const hasSame = options.includes(SAME_AS_CORPUS);
  const same = hasSame && value === SAME_AS_CORPUS;
  const effective = same ? corpusValue : value;
  const materials = options
    .filter((o) => o !== SAME_AS_CORPUS)
    .map((o) => getMaterial(CATALOG, o))
    .filter((m) => m !== undefined)
    .filter((m) => mode === 'staff' || m.customerVisible || m.id === effective);
  // catalog 1.0.0: plain colours first, then wood decors, each under a small heading
  const groups = (['plain', 'wood', undefined] as const)
    .map((g) => ({ g, items: materials.filter((m) => m.group === g) }))
    .filter((x) => x.items.length > 0);
  const grouped = groups.length > 1;

  return (
    <div className="swatch-picker">
      {hasSame && (
        <Toggle checked={same} onChange={(on) => onChange(on ? SAME_AS_CORPUS : corpusValue)}>
          {t('color.sameAsCorpus')}
        </Toggle>
      )}
      {/* same as corpus: the door follows the corpus decor; door swatches are hidden */}
      {!same && (
        <div className="swatch-groups" role="radiogroup" aria-label={label}>
          {groups.map(({ g, items }) => (
            <div className="swatch-group" key={g ?? 'other'} data-group={g ?? 'other'}>
              {grouped && g && <p className="swatch-group-title">{t(`color.group.${g}`)}</p>}
              <div className="swatches">
                {items.map((m) => {
                  // selection contract: while "same as corpus" is on, the toggle carries the state and
                  // no door swatch is shown as selected (opacity is reserved for "disabled")
                  const selected = !same && m.id === effective;
                  const name = t(m.decorName);
                  // staff: board thickness and the supplier code (EGGER …) for production
                  const extra =
                    mode === 'staff'
                      ? ` ${m.thicknessMm} ${t('unit.mm')}${m.code ? ` · ${m.code}` : ''}`
                      : '';
                  return (
                    <button
                      key={m.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={`${name}${extra}`}
                      data-material={m.id}
                      className={selected ? 'swatch selected' : 'swatch'}
                      onClick={() => onChange(m.id)}
                    >
                      <span
                        className="swatch-chip"
                        style={{ background: chipBackground(m.id, m.colorHex) }}
                      >
                        {selected && (
                          <span className="swatch-check">
                            <CheckIcon />
                          </span>
                        )}
                      </span>
                      <span className="swatch-name">
                        {name}
                        {extra && <small>{extra}</small>}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** D-21: the decor photo (manager page) as the swatch, else the decor colour */
export function chipBackground(id: string, colorHex: string): string {
  const t = textureFor(id);
  return t ? `${colorHex} center / cover url("${t.url}")` : colorHex;
}
