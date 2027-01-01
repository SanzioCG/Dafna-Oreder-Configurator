import { useState } from 'react';
import { Button } from '../ui/Button';
import type { Need } from './needs';

const PAGE: Record<Need['section'], string> = {
  outside: 'Tashqi tovarlar',
  materials: 'Materiallar',
  hardware: 'Furnitura',
  services: 'Xizmatlar',
  profit: 'Foyda va narx',
};
/** more names than this are counted, not listed */
const SHOWN = 6;
/** the first ones; the day's applications stand under this card */
const FIRST = 3;

/** ADR-060: what is left to enter, on "Bosh sahifa" (needs.ts) */
export function Readiness({
  needs,
  open,
}: {
  needs: Need[];
  open: (section: Need['section']) => void;
}) {
  const [all, setAll] = useState(false);
  if (needs.length === 0)
    return (
      <div className="mgr-card mgr-ready" data-testid="mgr-ready">
        <h3>Narxlar tayyor</h3>
        <p className="mgr-note">
          Hamma narx haqiqiy. Sayt va B2B to&apos;liq hisoblaydi, hech narsa yetishmayapti.
        </p>
      </div>
    );
  return (
    <div className="mgr-card mgr-ready" data-testid="mgr-ready">
      <h3>To&apos;g&apos;ri narx chiqishi uchun kiritilishi kerak</h3>
      <p className="mgr-note">
        Avval saytga ta&apos;sir qiladiganlari turibdi. Kiritilgani ro&apos;yxatdan o&apos;zi
        chiqadi.
      </p>
      <ul>
        {(all ? needs : needs.slice(0, FIRST)).map((n) => (
          <li key={n.id} data-testid={`mgr-need-${n.id}`}>
            <div>
              <strong>{n.title}</strong>
              {n.b2bOnly && <span className="mgr-badge">faqat B2B</span>}
              <p>
                {n.names.slice(0, SHOWN).join(', ')}
                {n.names.length > SHOWN && ` va yana ${n.names.length - SHOWN} ta`}
              </p>
              <p className="mgr-sub">{n.effect}</p>
            </div>
            <Button variant="secondary" onClick={() => open(n.section)}>
              {PAGE[n.section]}
            </Button>
          </li>
        ))}
      </ul>
      {needs.length > FIRST && (
        <button
          type="button"
          className="mgr-link"
          onClick={() => setAll(!all)}
          data-testid="mgr-ready-all"
        >
          {all ? "Qisqa ko'rsatish" : `Yana ${needs.length - FIRST} tasini ko'rsatish`}
        </button>
      )}
    </div>
  );
}
