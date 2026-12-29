import { useI18n } from '../i18n/I18n';
import { Button } from './Button';
import { ArrowRightIcon } from './icons';

/**
 * ADR-050: "Ikkilanyapsizmi? Tanlashga yordam beramiz" above the card of every step on the website
 * (under the sizes, as first drawn, it was below the screen's edge).
 */
export function HelpRow({ onHelp }: { onHelp: () => void }) {
  const { t } = useI18n();
  return (
    <div className="help-row" data-testid="help-row">
      <span className="help-row-icon" aria-hidden="true">
        ?
      </span>
      <h3>{t('help.box.title')}</h3>
      <Button
        variant="secondary"
        iconAfter={<ArrowRightIcon />}
        onClick={onHelp}
        data-testid="help-open"
      >
        {t('help.box.button')}
      </Button>
    </div>
  );
}
