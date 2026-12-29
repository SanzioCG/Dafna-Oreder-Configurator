import type { GenerateResult, Template } from '@dafna/engine';
import { isLiftDesk } from './viewer/liftMotion';
import { addedFittings } from './viewer/mechanisms';

/**
 * Wizard steps (D-4, ADR-010): one colored card each. Step 0 ("start", ready-made models) is
 * not a pill. "review" = the full-screen presentation. D-9: a separate "hardware" step
 * (Mexanizmlar) before review, only when the configuration has a mechanism to choose, so the
 * customer cannot miss it ("Keyingi" always lands on it).
 */
export interface StepDef {
  key: string;
  labelKey: string;
  enabled: boolean;
  /** step colour token (card fill and the pill number) */
  color: string;
  /** template uiStep values whose engineering parameters staff see on this step */
  uiSteps: string[];
}

const SIZE: StepDef = {
  key: 'size',
  labelKey: 'step.size',
  enabled: true,
  color: 'var(--step-size)',
  uiSteps: ['size'],
};
const COLOR: StepDef = {
  key: 'color',
  labelKey: 'step.color',
  enabled: true,
  color: 'var(--step-color)',
  uiSteps: ['color'],
};
const INTERIOR: StepDef = {
  key: 'interior',
  labelKey: 'step.interior',
  enabled: true,
  color: 'var(--step-interior)',
  uiSteps: ['interior', 'doors'],
};
export const HARDWARE_STEP: StepDef = {
  key: 'hardware',
  labelKey: 'step.hardware',
  enabled: true,
  color: 'var(--step-hardware)',
  uiSteps: ['hardware'],
};
const REVIEW: StepDef = {
  key: 'review',
  labelKey: 'step.review',
  enabled: true,
  color: 'var(--step-review)',
  uiSteps: [],
};

/** Steps without a mechanism choice. */
export const STEPS: StepDef[] = [SIZE, COLOR, INTERIOR, REVIEW];
const WITH_HARDWARE: StepDef[] = [SIZE, COLOR, INTERIOR, HARDWARE_STEP, REVIEW];

/** The configuration has a mechanism the customer chooses: hinges (doors), slides (drawers). */
const PRESENT: Record<string, (r: GenerateResult) => boolean> = {
  hingeBrand: (r) => r.panels.some((p) => p.role === 'door'),
  slideBrand: (r) => r.panels.some((p) => p.role === 'drawer_front'),
};

/** Hardware params of the template the configuration actually has (shown on the step). */
export function hardwareParams(template: Template, result: GenerateResult) {
  return template.parameters.filter(
    (d) => d.uiStep === 'hardware' && d.customerVisible && PRESENT[d.key]?.(result),
  );
}

/** ADR-025: a collection model - its size, its decor, the review (the construction is fixed) */
export const BAZIS_STEPS: StepDef[] = [SIZE, COLOR, REVIEW];
/**
 * Founder 2026-12-05: "Ichki" after "Joy" - what each compartment of a cabinet holds and the
 * shelves' / drawers' counts (5.0.0); only the model's own choices, no door overrides
 */
const BAZIS_INTERIOR: StepDef = { ...INTERIOR, uiSteps: ['interior'] };
/**
 * Founder 2026-12-01: a collection model with doors or drawers also shows its mechanisms (its own
 * Samet hinges / slides from the Bazis file, nothing to choose) before the review.
 */
export const BAZIS_STEPS_WITH_HARDWARE: StepDef[] = [SIZE, COLOR, HARDWARE_STEP, REVIEW];

/** the collection model has choices of its own on "Ichki" (5.0.0+) */
export const hasBazisInterior = (template: Template) =>
  template.parameters.some((d) => d.uiStep === 'interior' && d.customerVisible);

export function stepsFor(template: Template, result: GenerateResult): StepDef[] {
  if (template.bazis) {
    // ADR-042: the electric desk shows its lifting frame there
    const steps =
      result.panels.some((p) => p.role === 'door' || p.role === 'drawer_front') ||
      isLiftDesk(result.panels) ||
      // ADR-058: a plain desk has it only for a foot the staff added
      addedFittings(result, template).length > 0
        ? BAZIS_STEPS_WITH_HARDWARE
        : BAZIS_STEPS;
    return hasBazisInterior(template) ? [SIZE, BAZIS_INTERIOR, ...steps.slice(1)] : steps;
  }
  return hardwareParams(template, result).length > 0 ? WITH_HARDWARE : STEPS;
}

export function neighbourStep(
  current: string,
  dir: 1 | -1,
  steps: StepDef[] = STEPS,
): StepDef | undefined {
  const i = steps.findIndex((s) => s.key === current);
  if (i < 0) return undefined;
  for (let j = i + dir; j >= 0 && j < steps.length; j += dir) {
    const s = steps[j];
    if (s?.enabled) return s;
  }
  return undefined;
}
