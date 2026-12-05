import type { Section } from '@dafna/engine';
import { useI18n } from '../i18n/I18n';

/**
 * Figma B1 (founder 2026-12-05): the cabinet seen from the front with its doors off - each
 * compartment a button (its width to scale, its number 1 / 2 as in the review), drawn with what it
 * holds: long clothes, short clothes over shelves, or shelves. A picker beside the 3D: on a phone
 * a small part in 3D is hard to hit with a finger. It shares the selected part with the 3D view.
 */
export function InteriorSchema({
  sections,
  selected,
  onSelect,
  shelves,
  partLabel,
}: {
  sections: Section[];
  selected: number;
  onSelect: (index: number) => void;
  /** the shelves of a "Javonlar" compartment (the template's shelves parameter) */
  shelves: number;
  partLabel: (index: number) => string;
}) {
  const { t } = useI18n();
  return (
    <div
      className="interior-schema"
      role="radiogroup"
      aria-label={t('c.part')}
      data-testid="bazis-parts"
    >
      {sections.map((s, i) => (
        <button
          key={i}
          type="button"
          role="radio"
          aria-checked={i === selected}
          aria-label={partLabel(i)}
          title={t(`option.interior.${s.preset}`)}
          className={i === selected ? 'schema-part active' : 'schema-part'}
          style={{ flexGrow: s.innerWidthMm }}
          data-preset={s.preset}
          onClick={() => onSelect(i)}
        >
          {sections.length > 1 && (
            <span className="schema-badge" aria-hidden="true">
              {i + 1}
            </span>
          )}
          <SchemaFill preset={s.preset} shelves={shelves} />
        </button>
      ))}
    </div>
  );
}

/** what a compartment holds, drawn with lines: the hat shelf, the rail, clothes, shelves */
function SchemaFill({ preset, shelves }: { preset: string; shelves: number }) {
  if (preset === 'shelves')
    return (
      <span className="schema-fill schema-shelves" aria-hidden="true">
        {Array.from({ length: Math.max(1, Math.min(shelves, 6)) }, (_, i) => (
          <span key={i} className="schema-shelf" />
        ))}
      </span>
    );
  const short = preset === 'short_hang';
  return (
    <span className={`schema-fill schema-hang${short ? ' short' : ''}`} aria-hidden="true">
      <span className="schema-shelf" />
      <span className="schema-rail" />
      <span className="schema-clothes">
        {[0, 1, 2].map((i) => (
          <span key={i} className="schema-garment" />
        ))}
      </span>
      {short && (
        <span className="schema-below">
          <span className="schema-shelf" />
          <span className="schema-shelf" />
        </span>
      )}
    </span>
  );
}
