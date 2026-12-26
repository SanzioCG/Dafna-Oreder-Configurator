import { X } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';

export function Dialog({
  title,
  wide = false,
  onClose,
  children,
}: {
  title: string;
  /** many pictures */
  wide?: boolean;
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
      </div>
    </div>
  );
}
