import { ArrowLeft, Phone, Send, ShoppingCart } from 'lucide-react';
import { useEffect, useState } from 'react';
import { LANGS, useI18n } from '../i18n/I18n';
import { DAFNA_CONTACT } from '../site';
import { useTheme } from '../theme/ThemeProvider';
import { Button, IconButton } from './Button';
import { CloseIcon, MoonIcon, SunIcon } from './icons';

/**
 * D-43: the website's header (Figma "Web — desktop / mobile"): logo, language, theme and
 * "Bog'lanish" (a popover on a computer, a bottom sheet on a phone). The kiosk keeps its own
 * header in the panel with "Konsultant chaqirish".
 * D-61: the cart sits here too once something is in it ("Savat 3"; the icon with its count on a
 * phone - Figma "Cart Button").
 */
export function SiteHeader({
  cart,
  staff = false,
  onCallback,
}: {
  /** pieces in the cart and opening it (null or 0 pieces: no cart button) */
  cart?: { count: number; onOpen: () => void } | null;
  /** ADR-046: a signed-in staff member (never a customer): the way back to /manager */
  staff?: boolean;
  /** ADR-050: leave a number for a call back (a product is on screen; absent = call us only) */
  onCallback?: () => void;
} = {}) {
  const { t, lang, setLang } = useI18n();
  const { theme, toggleTheme, logoUrl } = useTheme();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <header className="site-header" data-testid="site-header">
      <img className="site-logo" src={logoUrl} alt={t('app.brand')} draggable={false} />
      <div className="site-tools">
        <div className="lang-switch" role="group" aria-label={t('lang.label')}>
          {LANGS.map((l) => (
            <button
              key={l}
              type="button"
              className={l === lang ? 'lang active' : 'lang'}
              aria-pressed={l === lang}
              aria-label={t(`lang.${l}`)}
              onClick={() => setLang(l)}
            >
              <span className="lang-long">{t(`lang.${l}`)}</span>
              <span className="lang-short" aria-hidden="true">
                {l.toUpperCase()}
              </span>
            </button>
          ))}
        </div>
        {/* D-43: light / dark as a two-part pill (Figma "Theme Toggle") */}
        <div className="site-theme" role="group" aria-label={t('theme.dark')}>
          <button
            type="button"
            className={theme === 'light' ? 'active' : undefined}
            aria-pressed={theme === 'light'}
            aria-label="Light"
            onClick={() => theme !== 'light' && toggleTheme()}
          >
            <SunIcon />
          </button>
          <button
            type="button"
            className={theme === 'dark' ? 'active' : undefined}
            aria-pressed={theme === 'dark'}
            aria-label={t('theme.dark')}
            onClick={() => theme !== 'dark' && toggleTheme()}
            data-testid="theme-toggle"
          >
            <MoonIcon />
          </button>
        </div>
        {staff && (
          <a
            className="site-admin"
            href="/manager"
            aria-label={t('site.admin')}
            data-testid="site-admin"
          >
            <ArrowLeft className="icon" aria-hidden />
            <span className="site-admin-label">{t('site.admin')}</span>
          </a>
        )}
        {cart && cart.count > 0 && (
          <button
            type="button"
            className="site-cart"
            aria-haspopup="dialog"
            aria-label={`${t('cart.button')}: ${cart.count}`}
            onClick={cart.onOpen}
            data-testid="site-cart"
          >
            <ShoppingCart className="icon" aria-hidden />
            <span className="site-cart-label">{t('cart.button')}</span>
            <span className="site-cart-count">{cart.count}</span>
          </button>
        )}
        <div className="site-contact-wrap">
          <button
            type="button"
            className="site-contact-btn"
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-label={t(onCallback ? 'site.callback' : 'site.contact')}
            onClick={() => setOpen((o) => !o)}
            data-testid="site-contact"
          >
            <span className="site-contact-badge" aria-hidden="true">
              <Phone className="icon" />
            </span>
            <span className="site-contact-label">
              {t(onCallback ? 'site.callback' : 'site.contact')}
            </span>
          </button>
          {open && (
            <>
              <div
                className="site-sheet-backdrop"
                onClick={() => setOpen(false)}
                aria-hidden="true"
              />
              <div
                className="site-contact-card"
                role="dialog"
                aria-labelledby="site-contact-title"
                data-testid="site-contact-card"
              >
                <div className="site-contact-head">
                  <h2 id="site-contact-title">{t('site.contactTitle')}</h2>
                  <IconButton
                    label={t('consultant.close')}
                    onClick={() => setOpen(false)}
                    icon={<CloseIcon />}
                  />
                </div>
                <p className="muted">{t('site.contactText')}</p>
                {onCallback && (
                  <Button
                    variant="primary"
                    wide
                    onClick={() => {
                      setOpen(false);
                      onCallback();
                    }}
                    data-testid="site-callback"
                  >
                    {t('site.callbackAsk')}
                  </Button>
                )}
                <a className="btn btn-secondary consultant-btn btn-wide" href={DAFNA_CONTACT.tel}>
                  <Phone className="icon" aria-hidden />
                  <span>
                    {t('site.call')} · {DAFNA_CONTACT.phone}
                  </span>
                </a>
                {DAFNA_CONTACT.telegram && (
                  <a
                    className="btn btn-secondary btn-wide"
                    href={DAFNA_CONTACT.telegram}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Send className="icon" aria-hidden />
                    <span>{t('site.telegram')}</span>
                  </a>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
