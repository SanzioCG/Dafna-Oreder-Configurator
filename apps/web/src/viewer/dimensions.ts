import type { Section } from '@dafna/engine';

/**
 * Dimension annotations (D-3a): what is measured, and how it is written. Where the lines go on
 * the screen is decided per frame by dimensionLayout.ts (ADR-044).
 */
export type V3 = [number, number, number];

export type DimKind = 'primary' | 'secondary';
/** product axes, mm, origin bottom-left-back like the engine: x width, y height, z depth */
export type DimAxis = 'x' | 'y' | 'z';

/** One measured span along a product axis; the layout picks the edge it is drawn beside. */
export interface DimSpec {
  key: string;
  kind: DimKind;
  axis: DimAxis;
  /** start and end along the axis, product mm */
  from: number;
  to: number;
  label: string;
}

export type UnitSystem = 'cm' | 'mm';

/**
 * Units shown in the UI (D-4): customers see whole centimetres, staff millimetres. The engine
 * always works in mm.
 */
export function unitSystemFor(mode: 'customer' | 'staff'): UnitSystem {
  return mode === 'staff' ? 'mm' : 'cm';
}

/**
 * mm -> display units. cm: rounded to the nearest whole centimetre (half up), so 1365 -> 137,
 * 656 -> 66. Customer steppers move in 10 mm steps, so customer-set sizes are exact.
 */
export function toDisplay(mm: number, units: UnitSystem): number {
  return units === 'cm' ? Math.round(mm / 10) : mm;
}

/** display units -> mm (cm x 10). */
export function fromDisplay(value: number, units: UnitSystem): number {
  return units === 'cm' ? Math.round(value * 10) : value;
}

/**
 * Formats an engine length (mm). cm: whole centimetres (toDisplay rounding), e.g.
 * 1360 -> "136 sm", 656 -> "66 sm" - except a length of exactly half a centimetre, which Dafna
 * writes so (MODEST's mini desk: 465 -> "46,5 sm"); mm: as is (half millimetres with a decimal
 * comma).
 */
export function formatLength(mm: number, units: UnitSystem, unitLabel: string): string {
  if (units === 'mm') return `${Math.round(mm * 2) / 2} ${unitLabel}`.replace('.', ',');
  return `${cmText(mm)} ${unitLabel}`;
}

/** "47" for 470 mm, "46,5" for exactly 465 mm, "66" for 656 mm */
export function cmText(mm: number): string {
  return Math.abs(mm % 10) === 5 ? String(mm / 10).replace('.', ',') : String(toDisplay(mm, 'cm'));
}

/** Overall size as one string, e.g. "136 × 190 × 60 sm". */
export function formatSize(
  w: number,
  /** null: not a size of the product (ADR-042, a desk on a lifting frame) */
  h: number | null,
  d: number,
  units: UnitSystem,
  unitLabel: string,
): string {
  const n = (mm: number) => formatLength(mm, units, '').trim();
  // founder 2026-12-01: written as Dafna writes it - width × depth × height
  return `${[w, d, ...(h === null ? [] : [h])].map(n).join(' × ')} ${unitLabel}`;
}

export interface DimVisibility {
  primary: boolean;
  secondary: boolean;
}

/**
 * Primary (overall width / height / depth) is always shown. Secondary (section widths) only
 * on the interior and doors steps, and only while the sections are visible (no doors, or doors
 * open); never in presentation mode.
 */
export function dimensionVisibility(opts: {
  step: string;
  presentation: boolean;
  hasDoors: boolean;
  doorsOpen: boolean;
}): DimVisibility {
  const sectionsVisible = !opts.hasDoors || opts.doorsOpen;
  return {
    // D-4: no dimension overlay at all in the presentation
    primary: !opts.presentation,
    secondary:
      !opts.presentation && (opts.step === 'interior' || opts.step === 'doors') && sectionsVisible,
  };
}

/**
 * Builds the dimension specs from ENGINE output only: overall `widthMm / heightMm / depthMm`
 * and each section's `innerWidthMm` / `xStartMm`.
 */
export function buildDimensions(
  size: { widthMm: number; heightMm: number; depthMm: number },
  sections: Section[],
  format: (mm: number) => string,
  visibility: DimVisibility,
): DimSpec[] {
  const { widthMm: W, heightMm: H, depthMm: D } = size;
  const out: DimSpec[] = [];
  if (visibility.secondary) {
    for (const s of sections) {
      out.push({
        key: `section-${s.index}`,
        kind: 'secondary',
        axis: 'x',
        from: s.xStartMm,
        to: s.xStartMm + s.innerWidthMm,
        label: format(s.innerWidthMm),
      });
    }
  }
  if (visibility.primary) {
    out.push(
      { key: 'width', kind: 'primary', axis: 'x', from: 0, to: W, label: format(W) },
      { key: 'height', kind: 'primary', axis: 'y', from: 0, to: H, label: format(H) },
      { key: 'depth', kind: 'primary', axis: 'z', from: 0, to: D, label: format(D) },
    );
  }
  return out;
}

/** Label size in px: a width estimate from the text (no DOM measuring per frame). */
export function labelSize(text: string, fontPx: number): { w: number; h: number } {
  return { w: Math.ceil(text.length * fontPx * 0.58), h: Math.ceil(fontPx * 1.2) };
}
