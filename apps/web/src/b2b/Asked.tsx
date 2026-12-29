import { useState } from 'react';
import type { CustomerRequest } from './requests';

/**
 * What the customer asked for, in sight while the furniture is chosen and offered: their need, and
 * what they said of the last variant until a new one answers it.
 */
export function Asked({
  request: { need, offers },
  answered = false,
}: {
  request: Pick<CustomerRequest, 'need' | 'offers'>;
  /** what they said of the last variant is on screen already */
  answered?: boolean;
}) {
  const [whole, setWhole] = useState(false);
  const last = offers.at(-1);
  const said = !answered && last?.state === 'change' ? (last.feedback ?? '').trim() : '';
  const rows = [
    said && ([`${last!.no}-variantga fikri`, said] as const),
    need.trim() && (['Talabi', need.trim()] as const),
  ].filter((r) => !!r);
  if (rows.length === 0) return null;
  return (
    <button
      type="button"
      className="b2b-asked"
      aria-expanded={whole}
      aria-label="Mijoz nima so'ragani"
      onClick={() => setWhole(!whole)}
      data-testid="b2b-asked"
    >
      {rows.map(([label, text]) => (
        <span key={label}>
          <b>{label}</b>
          <span>{text}</span>
        </span>
      ))}
    </button>
  );
}
