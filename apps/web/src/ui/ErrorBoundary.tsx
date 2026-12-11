import { Component, type ErrorInfo, type ReactNode } from 'react';
import { DAFNA_CONTACT } from '../site';
import { isWebGLError } from '../viewer/webgl';

/**
 * The website (2026-12-05): an error in one part (the 3D: no WebGL, a phone out of GPU memory)
 * must not blank the page. The part shows `fallback`; the rest keeps working.
 */
export class ErrorBoundary extends Component<
  { fallback: ReactNode | ((error: unknown) => ReactNode); children: ReactNode },
  { failed: boolean; error: unknown }
> {
  override state: { failed: boolean; error: unknown } = { failed: false, error: null };

  static getDerivedStateFromError(error: unknown) {
    return { failed: true, error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    // 2026-12-11: no WebGL is the visitor's browser setting, not our bug - one quiet line
    if (isWebGLError(error)) console.warn('webgl_unavailable', error.message);
    else console.error('render_failed', error, info.componentStack);
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    const { fallback } = this.props;
    return typeof fallback === 'function' ? fallback(this.state.error) : fallback;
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
