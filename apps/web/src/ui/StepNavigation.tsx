import { useI18n } from '../i18n/I18n';
import { STEPS, type StepDef } from '../steps';
import { CheckIcon } from './icons';

/**
 * StepNavigation: the step pills (4, or 5 with "Mexanizmlar") (number dot in the step colour). The current one uses the
 * selection contract (--ink fill, white text). D-63: the steps before it are done - a check in
 * the dot instead of the number (Figma "Step Pill / Done").
 */
export function StepNavigation({
  step,
  onStepChange,
  product = 'wardrobe',
  steps = STEPS,
}: {
  step: string;
  onStepChange: (step: string) => void;
  /** D-8: step 3 is "Ichki" (wardrobe), "Tortmalar" (pedestal), "Oyoqlar" (desk) */
  product?: string;
  /** D-9: the configuration's steps (stepsFor) */
  steps?: StepDef[];
}) {
  const { t } = useI18n();
  const current = steps.findIndex((s) => s.key === step);
  return (
    <nav className="steps" aria-label={t('nav.steps')}>
      {steps.map((s, i) => {
        const name =
          s.key === 'interior' && product !== 'wardrobe'
            ? t(`step.interior.${product}`)
            : s.key === 'review' && s.key === step
              ? t(`step.ready.${product}`)
              : t(s.labelKey);
        return (
          <button
            key={s.key}
            // a done step shows only its check
            aria-label={name}
            title={i < current ? name : undefined}
            type="button"
            className={
              s.key === step ? 'step-tab active' : i < current ? 'step-tab done' : 'step-tab'
            }
            disabled={!s.enabled}
            aria-current={s.key === step ? 'step' : undefined}
            onClick={() => onStepChange(s.key)}
          >
            <span className="step-num" style={{ '--step': s.color } as React.CSSProperties}>
              {i < current ? <CheckIcon className="icon step-check" /> : i + 1}
            </span>
            <span className="step-label">{name}</span>
            {!s.enabled && <span className="step-soon">{t('step.comingSoon')}</span>}
          </button>
        );
      })}
    </nav>
  );
}
