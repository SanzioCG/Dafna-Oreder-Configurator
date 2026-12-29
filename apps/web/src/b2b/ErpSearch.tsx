import { Search } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { money } from '../manager/model';
import { Button } from '../ui/Button';
import { searchErp } from './b2bApi';
import type { ErpFound, ErpWhat } from './request';

const ERRORS: Record<string, string> = {
  erp_not_configured: '1C ulanmagan',
  erp_unavailable: "1C javob bermadi. Birozdan keyin qayta urinib ko'ring",
  rate_limited: "So'rovlar juda ko'p. Bir necha daqiqadan keyin urinib ko'ring",
  unauthorized: 'Kirish muddati tugadi. Sahifani yangilab, qayta kiring',
};
const EXAMPLE: Record<ErpWhat, string> = {
  board: 'ЛДСП Дуб',
  edge: 'Кромка 0.4',
  hardware: 'Петля Blum',
  goods: 'Кресло',
};

/** Any item of 1C by its name or article, with 1C's price and stock. */
export function ErpSearch({
  what,
  onPick,
  count,
  fetchImpl,
}: {
  what: ErpWhat;
  onPick: (f: ErpFound) => void;
  /** how many of it the request has already */
  count?: (f: ErpFound) => number;
  fetchImpl?: typeof fetch;
}) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<ErpFound[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const search = async (e: FormEvent) => {
    e.preventDefault();
    if (q.trim().length < 2) return setError('Kamida 2 ta harf yozing');
    setBusy(true);
    setError(null);
    const r = await searchErp(q.trim(), what, fetchImpl);
    setBusy(false);
    setFound(r.ok ? r.value.items : null);
    if (!r.ok)
      setError(ERRORS[r.code] ?? "Qidirilmadi. Internetni tekshirib, qayta urinib ko'ring");
  };
  return (
    <div className="b2b-erp">
      <form onSubmit={(e) => void search(e)}>
        <input
          type="search"
          value={q}
          autoFocus
          placeholder={`1C nomi yoki artikuli, masalan: ${EXAMPLE[what]}`}
          aria-label="1C dan qidirish"
          onChange={(e) => setQ(e.target.value)}
          data-testid="b2b-erp-q"
        />
        <Button
          type="submit"
          variant="primary"
          disabled={busy}
          icon={<Search className="mgr-icon" aria-hidden />}
        >
          {busy ? 'Qidirilmoqda…' : 'Topish'}
        </Button>
      </form>
      {error && (
        <p className="mgr-error" role="alert">
          {error}
        </p>
      )}
      {found?.length === 0 && (
        <p className="mgr-sub">Topilmadi. Nomini qisqaroq yoki 1C dagidek ruscha yozing.</p>
      )}
      {found && found.length > 0 && (
        <ul>
          {found.map((f) => (
            <li key={f.key}>
              <button type="button" onClick={() => onPick(f)} data-testid="b2b-erp-item">
                <span>
                  {f.name}
                  <small>
                    {[f.article, f.stock === null ? null : `qoldiq ${money(f.stock)} ${f.unit}`]
                      .filter(Boolean)
                      .join(', ')}
                  </small>
                </span>
                <strong>
                  {count && count(f) > 0 && (
                    <em className="b2b-tag erp">so&apos;rovda {count(f)} dona</em>
                  )}{' '}
                  {f.price === null
                    ? "narxi yo'q"
                    : `${money(f.price)} / ${what === 'board' ? 'list' : f.unit || 'dona'}`}
                </strong>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
