import { Component, type ErrorInfo, type ReactNode } from 'react';
import { DAFNA_CONTACT } from '../site';

/**
 * The website (2026-12-05): an error in one part (the 3D: no WebGL, a phone out of GPU memory)
 * must not blank the page. The part shows `fallback`; the rest keeps working.
 */
export class ErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('render_failed', error, info.componentStack);
  }

  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** The whole page failed: both languages (the i18n may be what broke), the phone, a reload. */
export function PageFailed() {
  return (
    <div className="page-failed" role="alert">
      <p>
        <strong>Sahifada xatolik yuz berdi.</strong> Qayta yuklang yoki bizga qo'ng'iroq qiling.
      </p>
      <p>
        <strong>На странице произошла ошибка.</strong> Обновите страницу или позвоните нам.
      </p>
      <p>
        <a className="btn btn-secondary" href={DAFNA_CONTACT.tel}>
          {DAFNA_CONTACT.phone}
        </a>{' '}
        <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
          Qayta yuklash / Обновить
        </button>
      </p>
    </div>
  );
}
