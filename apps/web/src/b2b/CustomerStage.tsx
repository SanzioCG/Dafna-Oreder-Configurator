import type { CustomerRequest, RequestsState } from './requests';

const FIELDS: {
  key: 'name' | 'who' | 'tel';
  label: string;
  hint: string;
  most: number;
}[] = [
  { key: 'name', label: 'Mijoz yoki tashkilot nomi', hint: '', most: 80 },
  { key: 'who', label: 'Kim bilan gaplashamiz', hint: 'Ismi, lavozimi', most: 80 },
  { key: 'tel', label: 'Telefon', hint: '+998 90 123 45 67', most: 40 },
];

/** Who asks, and what for: typed once, in their own words. */
export function CustomerStage({
  request,
  onNote,
}: {
  request: CustomerRequest;
  onNote: RequestsState['note'];
}) {
  return (
    <section className="b2b-customer-form" aria-label="Mijoz">
      {FIELDS.map(({ key, label, hint, most }) => (
        <label className="mgr-field" key={key}>
          <span>{label}</span>
          <input
            type="text"
            inputMode={key === 'tel' ? 'tel' : 'text'}
            value={request[key]}
            placeholder={hint}
            autoFocus={key === 'name' && request.name === '' && window.innerWidth >= 700}
            autoComplete="off"
            maxLength={most}
            onChange={(e) => onNote({ [key]: e.target.value })}
            data-testid={`b2b-${key}`}
          />
        </label>
      ))}
      <label className="mgr-field">
        <span>Nima kerak, qachonga</span>
        <textarea
          rows={5}
          value={request.need}
          placeholder="Masalan: 12 kishilik ofis, rahbar xonasi alohida, fevral boshigacha"
          maxLength={2000}
          onChange={(e) => onNote({ need: e.target.value })}
          data-testid="b2b-need"
        />
      </label>
    </section>
  );
}
