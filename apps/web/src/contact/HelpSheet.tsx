import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/I18n';
import type { HelpRequest } from '../lead/api';
import type { OrderSource } from '../cart/orderBody';
import { Button, IconButton } from '../ui/Button';
import { CheckIcon, CloseIcon } from '../ui/icons';
import { PhoneForm } from './PhoneForm';

/**
 * ADR-050: "Yordam beramiz" (every step) and "Qayta qo'ng'iroq" (the header) on the website: the
 * visitor leaves the number, the manager gets the product as it is on screen. It closes back to
 * the same step with nothing lost, so the visitor can also go on alone.
 */
export function HelpSheet({
  request,
  source,
  productLine,
  onClose,
}: {
  request: HelpRequest;
  source: OrderSource;
  /** "Garderob MODEST · 70 × 40 × 183 sm" */
  productLine: string;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [sentId, setSentId] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    cardRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      before?.focus?.();
    };
  }, []);
  return (
    <div
      className="modal-backdrop help-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="help-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="help-title"
        tabIndex={-1}
        ref={cardRef}
        data-testid="help-sheet"
      >
        <div className="help-head">
          <h2 id="help-title">{t(sentId ? 'help.sent.title' : `help.${request.kind}.title`)}</h2>
          <IconButton label={t('consultant.close')} icon={<CloseIcon />} onClick={onClose} />
        </div>
        {sentId ? (
          <div className="help-sent" role="status" data-testid="help-sent">
            <span className="help-sent-badge" aria-hidden>
              <CheckIcon />
            </span>
            <p>{t('help.sent.text')}</p>
            <p className="muted">
              {t('submitted.id')}: <strong>{sentId}</strong>
            </p>
            <Button variant="primary" large wide onClick={onClose} data-testid="help-continue">
              {t('help.sent.continue')}
            </Button>
          </div>
        ) : (
          <>
            <p className="muted">{t(`help.${request.kind}.text`)}</p>
            <p className="help-product" data-testid="help-product">
              {productLine}
            </p>
            <PhoneForm
              source={source}
              request={request}
              submitLabel={t('help.submit')}
              onSubmitted={(o) => setSentId(o.id)}
            />
          </>
        )}
      </div>
    </div>
  );
}
