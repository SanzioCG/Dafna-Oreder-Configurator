import { X } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';

export function Dialog({
  title,
  wide = false,
  footer,
  onClose,
  children,
}: {
  title: string;
  /** many pictures */
  wide?: boolean;
  /** stays in sight under what scrolls */
  footer?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div
      className="mgr-modal b2b-modal"
      data-wide={wide || undefined}
      data-footer={footer !== undefined || undefined}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="mgr-card mgr-modal-card">
        <header className="mgr-modal-head">
          <h2>{title}</h2>
          <button type="button" className="b2b-icon-btn" aria-label="Yopish" onClick={onClose}>
            <X className="mgr-icon" aria-hidden />
          </button>
        </header>
        {children}
        {footer !== undefined && <footer className="b2b-modal-foot">{footer}</footer>}
      </div>
    </div>
  );
}
