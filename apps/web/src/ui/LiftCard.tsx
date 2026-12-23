import { useI18n } from '../i18n/I18n';
import type { Configurator } from '../state/useConfigurator';
import type { LiftRange } from '../viewer/liftMotion';

/** the two positions the card drives to: working height sitting and standing (mm) */
export const SIT_MM = 750;
export const STAND_MM = 1100;

const cm = (mm: number) => Math.round(mm / 10);

/**
 * ADR-042 (founder 2026-12-23): "Mexanizmlar" of the electric desk - its frame, its height range
 * and two buttons that drive the desk in 3D. They set the shown height (the same parameter as on
 * "Joy"): the parts and the price do not depend on it.
 */
export function LiftCard({ config, range }: { config: Configurator; range: LiftRange }) {
  const { t } = useI18n();
  const height = Number(config.params.height);
  return (
    <div className="param" data-testid="mech-lift">
      <div className="hw-head">
        <span className="param-label">{t('hw.lift.title')}</span>
      </div>
      <div className="mech-card">
        <span className="mech-photo">
          <img src="/illustrations/models/tinario-desk-1.svg" alt="" draggable={false} />
        </span>
        <span className="option-text">
          <span className="option-title">{t('hw.lift.name')}</span>
          <span className="mech-pill">
            {t('hw.lift.range', { min: cm(range.minMm), max: cm(range.maxMm) })}
          </span>
        </span>
      </div>
      <div
        className="chips size-chips lift-moves"
        role="radiogroup"
        aria-label={t('hw.lift.title')}
      >
        {(
          [
            ['down', SIT_MM],
            ['up', STAND_MM],
          ] as const
        ).map(([key, mm]) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={height === mm}
            className={height === mm ? 'segment chip active' : 'segment chip'}
            data-testid={`lift-${key}`}
            onClick={() => config.setParam('height', mm)}
          >
            {t(`hw.lift.${key}`, { height: cm(mm) })}
          </button>
        ))}
      </div>
    </div>
  );
}
