import { useState } from 'react';
import { Button } from '../ui/Button';

export interface TrialBoard {
  id: string;
  name: string;
  /** the maker's code, thickness */
  note: string;
  /** where it is used, so it cannot leave the list; null = it can */
  staysFor: string | null;
}

/**
 * Founder 2027-01-01 ("narxi aniq materiallarni qoldiramiz"): the boards that still stand at a trial
 * price and are used nowhere leave the list together, not card by card. The names are shown first;
 * one still wanted is unticked. What is used stays, and it says where.
 */
export function TrialBoards({
  boards,
  onOff,
}: {
  boards: TrialBoard[];
  onOff: (ids: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [kept, setKept] = useState<ReadonlySet<string>>(new Set());
  const free = boards.filter((b) => b.staysFor === null);
  const used = boards.filter((b) => b.staysFor !== null);
  const going = free.filter((b) => !kept.has(b.id));
  if (free.length === 0) return null;
  if (!open)
    return (
      <div className="mgr-card mgr-match" data-testid="mgr-trial-boards">
        <p>
          Narxi aniq bo&apos;lmagan, hech bir modelda ishlatilmaydigan plita: <b>{free.length}</b>{' '}
          ta
        </p>
        <Button
          variant="secondary"
          onClick={() => setOpen(true)}
          data-testid="mgr-trial-boards-open"
        >
          Ro&apos;yxatdan chiqarish
        </Button>
      </div>
    );
  return (
    <div className="mgr-card mgr-trial-boards" data-testid="mgr-trial-boards">
      <strong>Qaysilari ro&apos;yxatdan chiqsin?</strong>
      <ul>
        {free.map((b) => (
          <li key={b.id}>
            <label>
              <input
                type="checkbox"
                checked={!kept.has(b.id)}
                onChange={(e) => {
                  const next = new Set(kept);
                  if (e.target.checked) next.delete(b.id);
                  else next.add(b.id);
                  setKept(next);
                }}
                data-testid={`mgr-trial-board-${b.id}`}
              />
              {b.name} <small>{b.note}</small>
            </label>
          </li>
        ))}
      </ul>
      {used.length > 0 && (
        <p className="mgr-note" data-testid="mgr-trial-boards-used">
          Bular ishlatilyapti, shuning uchun qoladi:{' '}
          {used.map((b) => `${b.name} (${b.staysFor})`).join(', ')}.
        </p>
      )}
      <p className="mgr-note">
        Ular konfiguratorda ham, B2B da ham taklif qilinmaydi. Eski buyurtmalar ochilaveradi,
        istalgan payt pastdagi ro&apos;yxatdan qaytarasiz.
      </p>
      <span className="mgr-inline">
        <Button
          variant="primary"
          disabled={going.length === 0}
          onClick={() => {
            onOff(going.map((b) => b.id));
            setOpen(false);
          }}
          data-testid="mgr-trial-boards-off"
        >
          {going.length} tasini chiqarish
        </Button>
        <Button
          variant="secondary"
          onClick={() => setOpen(false)}
          data-testid="mgr-trial-boards-no"
        >
          Bekor qilish
        </Button>
      </span>
    </div>
  );
}
