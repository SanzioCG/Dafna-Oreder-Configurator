import type { GenerateResult, Panel, Template } from '@dafna/engine';

/**
 * ADR-042: the electric height-adjustable desk. The engine gives the frame as plain boxes (ids
 * below); LiftDesk.tsx draws the mechanism in detail inside them. Pure helpers (no WebGL).
 */
export interface LiftRange {
  minMm: number;
  maxMm: number;
}

/** the desk's height range, null when the model has no lifting frame */
export const liftRangeOf = (template: Template): LiftRange | null =>
  template.bazis?.param?.lift ?? null;

/** does the configuration stand on the lifting frame of LiftDesk.tsx? */
export const isLiftDesk = (panels: Panel[]): boolean =>
  panels.some((p) => p.id === 'frame-column-left');

/** the frame's catalogue item and count, for "Mexanizmlar" and the review */
export const liftFrameOf = (result: GenerateResult) =>
  result.hardware?.find((h) => h.ref === 'lift_frame_2leg') ?? null;

/** the parts that stay on the floor; everything else rides up and down with the top */
const STANDING = /^(glide-|frame-foot-|frame-inner-)/;
export const ridesUp = (p: Panel): boolean => !STANDING.test(p.id);

/** a real frame runs at 25-40 mm/s; the 3D shows it about ten times faster */
export const LIFT_SPEED_MM_S = 320;
/** the last stretch, where the motors slow down */
const LIFT_EASE_MM = 60;

/** the next shown height on the way to `target`: constant speed, a soft stop, never past it */
export function liftStep(
  current: number,
  target: number,
  dtSeconds: number,
  topSpeed = LIFT_SPEED_MM_S,
): number {
  const left = target - current;
  const distance = Math.abs(left);
  if (distance < 0.2) return target;
  const speed = topSpeed * Math.max(0.12, Math.min(1, distance / LIFT_EASE_MM));
  return current + Math.sign(left) * Math.min(distance, speed * Math.min(dtSeconds, 0.1));
}

/** the presentation shows the mechanism working (founder 2026-12-23), much faster than a real frame */
export const SHOW_SPEED_MM_S = 520;

/** the heights the desk drives to in the presentation: up, down, back to its own - once */
export const showStops = (range: LiftRange, restMm: number): number[] => [
  range.maxMm,
  range.minMm,
  restMm,
];

/** the desk's part in the presentation, handed down to LiftDesk */
export interface LiftShow {
  range: LiftRange;
  /** may it move now (the opening turn is over, nobody skipped)? */
  active: () => boolean;
  /** filled by LiftDesk: put the desk at its own height at once (before a picture is taken) */
  settle: { current: (() => void) | null };
}
