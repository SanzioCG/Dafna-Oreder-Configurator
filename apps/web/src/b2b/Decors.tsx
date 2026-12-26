import { allMaterials, getMaterial } from '@dafna/engine';
import { Search } from 'lucide-react';
import { useState } from 'react';
import { useI18n } from '../i18n/I18n';
import { chipBackground } from '../ui/MaterialSwatch';
import { Dialog } from './Dialog';
import { finds } from './find';

/** A board or a frame colour: the chosen one in the form, all of them large and by name in a dialog. */
export function Decors({
  label,
  name: part = 'decor',
  options,
  value,
  onChange,
}: {
  label: string;
  /** which boards these are, for the tests */
  name?: string;
  options: string[];
  value: string;
  onChange: (id: string) => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const about = (id: string) => {
    const m = getMaterial(allMaterials, id);
    return {
      id,
      name: m ? t(m.decorName) : id,
      more: m ? [`${m.thicknessMm} mm`, m.code].filter(Boolean).join(', ') : '',
      background: chipBackground(id, m?.colorHex ?? '#ccc'),
    };
  };
  const chosen = about(value);
  const shown = options.map(about).filter((o) => finds(q, `${o.name} ${o.more}`));
  return (
    <div className="mgr-field">
      <span>{label}</span>
      <button
        type="button"
        className="b2b-decor"
        aria-label={`${label}: ${chosen.name}`}
        onClick={() => {
          setQ('');
          setOpen(true);
        }}
        data-testid={`b2b-${part}`}
      >
        <i style={{ background: chosen.background }} />
        <span>
          <strong>{chosen.name}</strong>
          <small>{chosen.more}</small>
        </span>
        <em>Almashtirish</em>
      </button>
      {open && (
        <Dialog title={label} wide onClose={() => setOpen(false)}>
          <label className="b2b-find">
            <Search className="mgr-icon" aria-hidden />
            <input
              type="search"
              value={q}
              autoFocus
              placeholder="Material nomi, masalan: Дуб yoki dub"
              aria-label="Material nomi"
              onChange={(e) => setQ(e.target.value)}
              data-testid="b2b-decor-q"
            />
          </label>
          {shown.length === 0 ? (
            <p className="mgr-sub">
              Bunday nomli material yo&apos;q. Boshqa plitani o&apos;ng tomondagi hisobdan 1C orqali
              qo&apos;ying.
            </p>
          ) : (
            <div className="b2b-decors" role="group" aria-label={label}>
              {shown.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  aria-pressed={o.id === value}
                  onClick={() => {
                    onChange(o.id);
                    setOpen(false);
                  }}
                  data-testid={`b2b-${part}-${o.id}`}
                >
                  <i style={{ background: o.background }} />
                  <span>{o.name}</span>
                  <small>{o.more}</small>
                </button>
              ))}
            </div>
          )}
        </Dialog>
      )}
    </div>
  );
}
