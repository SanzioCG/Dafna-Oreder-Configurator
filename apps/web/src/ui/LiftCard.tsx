import { useI18n } from '../i18n/I18n';
import type { LiftRange } from '../viewer/liftMotion';
import type { AddedFitting } from '../viewer/mechanisms';

const cm = (mm: number) => Math.round(mm / 10);

/**
 * ADR-042 (founder 2026-12-23): "Mexanizmlar" of the electric desk - its frame, its height range.
 * ADR-056: a frame the staff added for the collection is shown with its own name and photo.
 * No height is entered (founder, the same day): the desk is set at the customer's.
 */
export function LiftCard({ range, added }: { range: LiftRange; added?: AddedFitting }) {
  const { t } = useI18n();
  return (
    <div className="param" data-testid="mech-lift">
      <div className="hw-head">
        <span className="param-label">{t('hw.lift.title')}</span>
      </div>
      <div className="mech-card">
        <span className="mech-photo">
          <img
            src={added?.photoUrl ?? '/illustrations/models/tinario-desk-1.svg'}
            alt=""
            draggable={false}
          />
        </span>
        <span className="option-text">
          <span className="option-title">{added?.name ?? t('hw.lift.name')}</span>
          {added?.info && <span className="option-hint">{added.info}</span>}
          <span className="mech-pill">
            {t('hw.lift.range', { min: cm(range.minMm), max: cm(range.maxMm) })}
          </span>
        </span>
      </div>
    </div>
  );
}
