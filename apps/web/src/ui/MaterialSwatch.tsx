import { getMaterial, SAME_AS_CORPUS, textureFor, type ParamValue } from '@dafna/engine';
import { useI18n } from '../i18n/I18n';
import type { Mode } from '../mode';
import { CATALOG } from '../state/useConfigurator';
import { ColourGrid } from './ColourGrid';
import { Toggle } from './Toggle';

/** so few colours need no headings between them */
const UNTITLED = 6;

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
  // catalog 1.0.0: plain colours first, then wood decors; a heading only where it saves looking
  const groups = (['plain', 'wood', undefined] as const)
    .map((g) => ({ g, items: materials.filter((m) => m.group === g) }))
    .filter((x) => x.items.length > 0);
  const titled = groups.length > 1 && materials.length > UNTITLED;

  return (
    <div className="swatch-picker">
      {hasSame && (
        <Toggle checked={same} onChange={(on) => onChange(on ? SAME_AS_CORPUS : corpusValue)}>
          {t('color.sameAsCorpus')}
        </Toggle>
      )}
      {/* same as corpus: the door follows the corpus decor; door swatches are hidden */}
      {!same && (
        <ColourGrid
          label={label}
          value={String(effective)}
          words={{ find: t('color.find'), none: t('color.none') }}
          groups={(titled ? groups : [{ g: undefined, items: groups.flatMap((x) => x.items) }]).map(
            ({ g, items }) => ({
              key: g ?? 'other',
              ...(titled && g && { title: t(`color.group.${g}`) }),
              colours: items.map((m) => ({
                id: m.id,
                name: t(m.decorName),
                background: chipBackground(m.id, m.colorHex),
                // staff: board thickness and the supplier code (EGGER …) for production
                ...(mode === 'staff' && {
                  more: `${m.thicknessMm} ${t('unit.mm')}${m.code ? ` · ${m.code}` : ''}`,
                }),
              })),
            }),
          )}
          onPick={onChange}
        />
      )}
    </div>
  );
}

/** D-21: the decor photo (manager page) as the swatch, else the decor colour */
export function chipBackground(id: string, colorHex: string): string {
  const t = textureFor(id);
  return t ? `${colorHex} center / cover url("${t.url}")` : colorHex;
}
