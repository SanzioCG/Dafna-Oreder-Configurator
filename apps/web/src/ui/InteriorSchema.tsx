import type { Section } from '@dafna/engine';
import type { CSSProperties, ReactNode } from 'react';
import { useI18n } from '../i18n/I18n';

/**
 * Figma B1 (founder 2026-12-05): the cabinet seen from the front with its doors off - each
 * compartment a button (its number 1 / 2 as in the review), drawn with what it holds: long
 * clothes, short clothes over shelves, or shelves. A picker beside the 3D: on a phone a small part
 * in 3D is hard to hit with a finger. It shares the selected part with the 3D view.
 *
 * The designer's measures (px at 100 %; a phone shows it at 80 %): a 280 × 220 frame, the grey
 * body on a floor line; the height to scale (1 cm ≈ 0.84 px: 220 cm -> 184 px parts), the width
 * not (a part is 120 px of two, 150 px alone, never under 104 - a 50 cm cabinet must stay tappable).
 */
const PX_PER_CM = 0.836;
const INSET = 6;
const PLINTH = 14;
const GAP = 8;

const partWidth = (n: number) => (n <= 1 ? 150 : Math.max(104, (248 - GAP * (n - 1)) / n));
const partHeight = (heightMm: number) =>
  Math.round(Math.min(184, Math.max(90, (heightMm / 10) * PX_PER_CM)));

export function InteriorSchema({
  sections,
  selected,
  onSelect,
  heightMm,
  partLabel,
}: {
  sections: Section[];
  selected: number;
  onSelect: (index: number) => void;
  /** the cabinet's height: the schema is drawn to scale in height */
  heightMm: number;
  partLabel: (index: number) => string;
}) {
  const { t } = useI18n();
  const n = sections.length;
  const pw = partWidth(n);
  const body = {
    '--body-w': 2 * INSET + n * pw + GAP * (n - 1),
    '--body-h': partHeight(heightMm) + INSET + PLINTH,
  } as CSSProperties;
  return (
    <div className="interior-schema">
      <div
        className="schema-body"
        style={body}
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
            data-preset={s.preset}
            onClick={() => onSelect(i)}
          >
            <SchemaFill preset={s.preset} />
            {n > 1 && (
              <span className="schema-badge" aria-hidden="true">
                {i + 1}
              </span>
            )}
          </button>
        ))}
      </div>
      <span className="schema-floor" aria-hidden="true" />
    </div>
  );
}

/** Figma B1 "Ichki / Sxema tumba": a pedestal's drawers, equal heights (display only) */
export function PedestalSchema({ drawers }: { drawers: number }) {
  return (
    <div className="interior-schema pedestal-schema" aria-hidden="true">
      <div className="schema-body" data-testid="pedestal-schema">
        {Array.from({ length: Math.max(1, drawers) }, (_, i) => (
          <span key={i} className="schema-drawer" />
        ))}
      </div>
      <span className="schema-floor" />
    </div>
  );
}

/** the designer's drawing of a compartment's fill, 104 × 184, stretched to the part */
function SchemaFill({ preset }: { preset: string }) {
  return (
    <svg
      className="schema-fill"
      viewBox="0 0 104 184"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable={false}
    >
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={0.6}
      >
        {FILLS[preset] ?? FILLS.shelves}
      </g>
    </svg>
  );
}

const line = (d: string) => <path key={d} d={d} vectorEffect="non-scaling-stroke" />;
const box = (x: number, y: number, w: number, h: number) => (
  <rect
    key={`${x},${y}`}
    x={x}
    y={y}
    width={w}
    height={h}
    rx={2}
    vectorEffect="non-scaling-stroke"
  />
);
/** a hanger on the rod and the garment under it */
const garment = (x: number, rod: number, end: number) => [
  line(`M${x} ${rod}V${rod + 5}`),
  line(`M${x - 11} ${rod + 11}L${x} ${rod + 5}L${x + 11} ${rod + 11}Z`),
  box(x - 9, rod + 11, 18, end - rod - 11),
];

const FILLS: Record<string, ReactNode[]> = {
  long_hang: [
    line('M0 28H104'),
    line('M8 38H96'),
    ...garment(28, 38, 158),
    ...garment(52, 38, 150),
    ...garment(76, 38, 162),
  ],
  short_hang: [
    line('M8 16H96'),
    ...garment(28, 16, 84),
    ...garment(52, 16, 78),
    ...garment(76, 16, 88),
    line('M0 112H104'),
    box(30, 98, 44, 14),
    line('M0 148H104'),
    box(30, 134, 44, 14),
  ],
  shelves: [
    ...[37, 74, 111, 148].flatMap((y) => [line(`M0 ${y}H104`), box(28, y - 15, 48, 15)]),
    box(28, 169, 48, 15),
  ],
};
