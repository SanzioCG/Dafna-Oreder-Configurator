import { useId, useMemo, useRef, useState } from 'react';
import { useI18n } from '../i18n/I18n';
import {
  newIdempotencyKey,
  submitApplication,
  type HelpRequest,
  type SubmitErrorCode,
  type SubmitOutcome,
  type SubmitRequest,
} from '../lead/api';
import { validateContact, type ContactField } from '../lead/contact';
import { failKey } from '../lead/failKey';
import { orderBody, type OrderSource } from '../cart/orderBody';
import { PHONE_COUNTRY_CODE, formatPhoneDigits, normalizePhoneDigits } from '../lead/phone';
import { Button } from '../ui/Button';
import { CheckIcon, SpinnerIcon, WarningIcon } from '../ui/icons';

export type Submitted = Extract<SubmitOutcome, { ok: true }> & { renderPng?: string };

/**
 * ADR-050: the website's short form - the phone number, the consent, one button. It stands on the
 * review itself and in the help sheet; the name is asked by the manager on the phone. Same request
 * and same retry rule as the contact screen (a retry reuses the idempotency key).
 */
export function PhoneForm({
  source,
  request,
  submitLabel,
  onSubmitted,
  onTouched,
  submit = submitApplication,
}: {
  source: OrderSource;
  /** absent = an ordinary application */
  request?: HelpRequest;
  submitLabel: string;
  onSubmitted: (outcome: Submitted) => void;
  /** the visitor went into the phone field (the funnel's "contact" screen) */
  onTouched?: () => void;
  /** injectable for tests */
  submit?: (body: SubmitRequest) => Promise<SubmitOutcome>;
}) {
  const { t, lang } = useI18n();
  const id = useId();
  const [phone, setPhone] = useState('');
  const [consent, setConsent] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [sending, setSending] = useState(false);
  const [failCode, setFailCode] = useState<SubmitErrorCode | null>(null);
  const keyRef = useRef(newIdempotencyKey());
  const phoneRef = useRef<HTMLInputElement>(null);
  const consentRef = useRef<HTMLInputElement>(null);

  const contact = useMemo(() => ({ firstName: '', phone, consent }), [phone, consent]);
  const errors = useMemo(() => validateContact(contact, { nameOptional: true }), [contact]);

  const send = async () => {
    if (sending) return;
    if (Object.keys(errors).length > 0) {
      setShowErrors(true);
      (errors.phone ? phoneRef : consentRef).current?.focus();
      return;
    }
    setSending(true);
    setFailCode(null);
    const { order, renderPng } = await orderBody(source);
    const outcome = await submit({
      idempotencyKey: keyRef.current,
      ...order,
      contact,
      lang,
      ...(request ? { request } : {}),
      ...(honeypot ? { website: honeypot } : {}),
    });
    setSending(false);
    if (outcome.ok) {
      onSubmitted({ ...outcome, ...(renderPng ? { renderPng } : {}) });
    } else setFailCode(outcome.code);
  };

  const errorText = (f: ContactField) =>
    showErrors && errors[f] ? (
      <span className="contact-error" id={`${id}-${f}-error`} role="alert">
        {t(`contact.err.${f}.${errors[f]}`)}
      </span>
    ) : null;
  const described = (f: ContactField) =>
    showErrors && errors[f]
      ? { 'aria-invalid': true, 'aria-describedby': `${id}-${f}-error` }
      : undefined;

  return (
    <form
      className="phone-form"
      noValidate
      data-testid="phone-form"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <label
        className={`contact-field contact-phone${showErrors && errors.phone ? ' has-error' : ''}`}
      >
        <span className="contact-label">{t('contact.phone')}</span>
        <span className="phone-box">
          <span className="phone-code">{PHONE_COUNTRY_CODE}</span>
          <input
            ref={phoneRef}
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            value={formatPhoneDigits(phone)}
            placeholder="90 123 45 67"
            disabled={sending}
            data-testid="phone-form-phone"
            onFocus={onTouched}
            onChange={(e) => {
              setPhone(normalizePhoneDigits(e.target.value));
              setFailCode(null);
            }}
            {...described('phone')}
          />
        </span>
        {errorText('phone')}
      </label>
      <label className="consent-check">
        <input
          ref={consentRef}
          type="checkbox"
          checked={consent}
          disabled={sending}
          data-testid="phone-form-consent"
          onChange={(e) => setConsent(e.target.checked)}
          {...described('consent')}
        />
        <span className="consent-box" aria-hidden>
          {consent && <CheckIcon />}
        </span>
        <span>{t('lead.consent')}</span>
      </label>
      {errorText('consent')}
      {/* honeypot: invisible to people (and screen readers); bots fill every field */}
      <input
        className="contact-hp"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        value={honeypot}
        onChange={(e) => setHoneypot(e.target.value)}
      />
      {failCode && (
        <div className="contact-fail" role="alert" data-testid="phone-form-fail">
          <WarningIcon />
          <span>{t(failKey(failCode))}</span>
        </div>
      )}
      <Button
        type="submit"
        variant="success"
        large
        wide
        disabled={sending}
        aria-busy={sending || undefined}
        icon={sending ? <SpinnerIcon className="icon spin" /> : undefined}
        data-testid="phone-form-submit"
      >
        {sending ? t('contact.submitting') : failCode ? t('contact.retry') : submitLabel}
      </Button>
      <p className="phone-form-note">{t('lead.noPayment')}</p>
    </form>
  );
}
