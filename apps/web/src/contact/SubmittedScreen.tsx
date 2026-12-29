import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/I18n';
import { customerPdfPath } from '../lead/api';
import type { LeadSummary } from '../lead/summary';
import { Button } from '../ui/Button';
import { QrCode } from '../ui/QrCode';
import { CheckIcon } from '../ui/icons';

/** Seconds until the kiosk returns to the start screen on its own. */
export const SUBMITTED_COUNTDOWN_S = 45;

interface Props {
  id: string;
  summary: LeadSummary;
  /** PNG data URL captured at submit time (absent when the capture failed) */
  renderPng?: string;
  /** D-12: "/api/assembly?id=…&t=…"; ADR-053: the QR code opens the customer's document */
  assemblyPath?: string;
  /**
   * D-25: a multi-product order - every product with its application ID, a one-line summary
   * and its assembly instructions link (QR each); `id` is then the order ID.
   */
  items?: { id: string; name: string; line: string; quantity: number; assemblyPath?: string }[];
  onFinish: () => void;
  /**
   * D-44: the website - no countdown (nobody is reset at home), "Yangi loyiha boshlash", and the
   * assembly instructions as a link (a phone cannot scan its own screen; a computer also shows
   * the QR for the phone)
   */
  site?: boolean;
}

/**
 * "Arizangiz yuborildi!" (D-5): the real application ID from the API, what happens next, the
 * render and a short summary. "Yakunlash" or the 45 s countdown -> full session reset.
 * ADR-053: a QR code to the customer's document (signed link, no personal data in it); the
 * assembly instructions stay as a quiet link on the website.
 */
export function SubmittedScreen({
  id,
  summary,
  renderPng,
  assemblyPath,
  items = [],
  onFinish,
  site = false,
}: Props) {
  const multi = items.length > 1;
  const { t } = useI18n();
  const [left, setLeft] = useState(SUBMITTED_COUNTDOWN_S);
  const finishRef = useRef(onFinish);
  finishRef.current = onFinish;
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    buttonRef.current?.focus();
    if (site) return;
    const started = Date.now();
    const timer = window.setInterval(() => {
      const remaining = SUBMITTED_COUNTDOWN_S - Math.floor((Date.now() - started) / 1000);
      setLeft(Math.max(0, remaining));
      if (remaining <= 0) {
        window.clearInterval(timer);
        finishRef.current();
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [site]);
  const href = (path: string) => new URL(path, window.location.origin).href;
  const pdfLink = (path: string) => (
    <>
      <a
        className="btn btn-secondary btn-wide submitted-pdf"
        href={href(customerPdfPath(path))}
        target="_blank"
        rel="noreferrer"
        data-testid="submitted-pdf"
      >
        {t('submitted.openPdf')}
      </a>
      <a
        className="submitted-guide"
        href={href(path)}
        target="_blank"
        rel="noreferrer"
        data-testid="submitted-guide"
      >
        {t('submitted.openGuide')}
      </a>
    </>
  );

  const colors = summary.colorsLine;

  return (
    <div
      className="submitted-screen"
      role="dialog"
      aria-modal="true"
      aria-labelledby="submitted-title"
      data-testid="submitted-screen"
    >
      <div className="submitted-card">
        <span className="submitted-badge" aria-hidden>
          <CheckIcon />
        </span>
        <h2 id="submitted-title">{t('submitted.title')}</h2>
        <p className="submitted-id">
          <span className="muted">{t(multi ? 'submitted.orderId' : 'submitted.id')}</span>
          <strong data-testid="submitted-id">{id}</strong>
        </p>
        <p className="submitted-text">{t('submitted.text')}</p>
        {renderPng && (
          <img className="submitted-render" src={renderPng} alt="" data-testid="submitted-render" />
        )}
        {multi ? (
          <ul className="submitted-items" data-testid="submitted-items">
            {items.map((it) => (
              <li key={it.id} className="submitted-item">
                {it.assemblyPath && (
                  <QrCode
                    value={href(customerPdfPath(it.assemblyPath))}
                    label={t('submitted.qr')}
                  />
                )}
                <p>
                  <strong>
                    {it.name}
                    {it.quantity > 1 ? ` × ${it.quantity}` : ''}
                  </strong>
                  <span className="muted">
                    {it.id} · {it.line}
                  </span>
                  {site && it.assemblyPath && pdfLink(it.assemblyPath)}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="submitted-summary" data-testid="submitted-summary">
            {summary.sizeCm} · {colors}
          </p>
        )}
        {multi && <p className="muted">{t('submitted.qrEach')}</p>}
        {!multi && assemblyPath && (
          <div className="submitted-qr" data-testid="submitted-qr">
            <QrCode value={href(customerPdfPath(assemblyPath))} label={t('submitted.qr')} />
            <p>
              <strong>{t('submitted.qr')}</strong>
              <span className="muted">{t('submitted.qrHint')}</span>
            </p>
          </div>
        )}
        {!multi && site && assemblyPath && pdfLink(assemblyPath)}
        <Button
          ref={buttonRef}
          variant="primary"
          large
          wide
          onClick={onFinish}
          data-testid="submitted-finish"
        >
          {t(site ? 'submitted.newProject' : 'submitted.finish')}
        </Button>
        {!site && (
          <p
            className="muted submitted-countdown"
            aria-live="off"
            data-testid="submitted-countdown"
          >
            {t('submitted.countdown', { s: left })}
          </p>
        )}
      </div>
    </div>
  );
}
