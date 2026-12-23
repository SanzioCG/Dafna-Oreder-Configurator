import { useI18n } from '../i18n/I18n';
import type { LiftRange } from '../viewer/liftMotion';

const cm = (mm: number) => Math.round(mm / 10);

/**
 * ADR-042 (founder 2026-12-23): "Mexanizmlar" of the electric desk - its frame, its height range.
 * No height is entered (founder, the same day): the desk is set at the customer's.
 */
export function LiftCard({ range }: { range: LiftRange }) {
  const { t } = useI18n();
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
    </div>
  );
}
