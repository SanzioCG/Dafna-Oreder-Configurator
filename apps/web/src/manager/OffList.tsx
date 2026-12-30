/** Founder 2026-12-30: what was taken off a page's list, to be put back when needed. */
export function OffList({
  items,
  onBack,
}: {
  items: { id: string; name: string; note: string }[];
  onBack: (id: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <details className="mgr-card mgr-off" data-testid="mgr-off-list">
      <summary>Ro&apos;yxatdan chiqarilganlar ({items.length} ta)</summary>
      <ul className="mgr-col-list">
        {items.map((x) => (
          <li key={x.id}>
            <span className="mgr-col-name">
              <strong>{x.name}</strong>
              <small>{x.note}</small>
            </span>
            <button
              type="button"
              className="mgr-erp-find"
              onClick={() => onBack(x.id)}
              data-testid={`mgr-back-${x.id}`}
            >
              Qaytarish
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}
