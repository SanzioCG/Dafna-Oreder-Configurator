import { allMaterials, getMaterial, textureFor } from '@dafna/engine';
import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { translate } from '../i18n/translate';
import { Button } from '../ui/Button';
import { ColourGrid, type Colour, type ColourWords } from '../ui/ColourGrid';
import { chipBackground } from '../ui/MaterialSwatch';

/** a decor's catalog name, never translated (founder: material names stay as Dafna writes them) */
export const decorName = (id: string) => {
  const m = getMaterial(allMaterials, id);
  return m ? translate('uz', m.decorName) : id;
};
export const swatchOf = (id: string) =>
  chipBackground(id, getMaterial(allMaterials, id)?.colorHex ?? '#cccccc');
export const COLOUR_WORDS: ColourWords = {
  find: 'Nomi yoki kodi, masalan: Дуб yoki dub',
  none: "Bunday nomli rang yo'q. Boshqa so'z yozing",
};

const colourOf = (id: string): Colour => {
  const m = getMaterial(allMaterials, id);
  return {
    id,
    name: decorName(id),
    background: swatchOf(id),
    ...(m && {
      more: [m.kind !== 'metal' && `${m.thicknessMm} mm`, m.code].filter(Boolean).join(', '),
    }),
  };
};

export interface ColourPart {
  /** for the tests */
  name: string;
  label: string;
  options: string[];
  value: string;
  onChange: (id: string) => void;
  /** the same colour for the other furniture: how many can have it, and doing it */
  others?: { count: (id: string) => number; apply: (id: string) => void } | undefined;
}

/**
 * ADR-055: the coloured parts of a piece in a form. A tap opens all the colours beside the
 * furniture; each is put on at once, so the 3D and the price show it before the window closes.
 */
export function ColourField({
  parts,
  side = 'right',
  testId,
}: {
  parts: ColourPart[];
  /** the edge of the screen the window stands at: not over the furniture */
  side?: 'left' | 'right';
  testId: string;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const from = useRef<HTMLButtonElement | null>(null);
  const part = parts.find((p) => p.name === open);
  return (
    <>
      {parts.map((p) => {
        const chosen = colourOf(p.value);
        return (
          <div className="mgr-field" key={p.name}>
            <span>{p.label}</span>
            <button
              type="button"
              className="mgr-colour"
              aria-label={`${p.label}: ${chosen.name}`}
              aria-haspopup="dialog"
              onClick={(e) => {
                from.current = e.currentTarget;
                setOpen(p.name);
              }}
              data-testid={`${testId}-${p.name}`}
            >
              <i style={{ background: chosen.background }} />
              <span>
                <strong>{chosen.name}</strong>
                <small>{chosen.more}</small>
              </span>
              <em>Almashtirish</em>
            </button>
          </div>
        );
      })}
      {part && (
        <ColourWindow
          parts={parts}
          part={part}
          side={side}
          testId={testId}
          onPart={setOpen}
          onClose={() => {
            setOpen(null);
            from.current?.focus();
          }}
        />
      )}
    </>
  );
}

function ColourWindow({
  parts,
  part,
  side,
  testId,
  onPart,
  onClose,
}: {
  parts: ColourPart[];
  part: ColourPart;
  side: 'left' | 'right';
  testId: string;
  onPart: (name: string) => void;
  onClose: () => void;
}) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);
  // the one already on stays where it can be found, wherever it stands in the list
  const all = part.options.includes(part.value) ? part.options : [part.value, ...part.options];
  const photo = all.filter((id) => textureFor(id));
  const flat = all.filter((id) => !textureFor(id));
  const others = part.others?.count(part.value) ?? 0;
  return (
    <div
      className="mgr-modal mgr-beside"
      data-side={side}
      role="dialog"
      aria-modal="true"
      aria-label={part.label}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      data-testid="colour-window"
    >
      <div className="mgr-side-card">
        <header className="mgr-modal-head">
          <div>
            <h2>{part.label}</h2>
            <p className="mgr-sub">{decorName(part.value)}</p>
          </div>
          <button type="button" className="mgr-side-close" aria-label="Yopish" onClick={onClose}>
            <X className="mgr-icon" aria-hidden />
          </button>
        </header>
        {parts.length > 1 && (
          <div className="mgr-side-tabs" role="group" aria-label="Qaysi qismi">
            {parts.map((p) => (
              <button
                key={p.name}
                type="button"
                aria-pressed={p === part}
                onClick={() => onPart(p.name)}
              >
                {p.label}
              </button>
            ))}
          </div>
        )}
        <ColourGrid
          key={part.name}
          label={part.label}
          value={part.value}
          words={COLOUR_WORDS}
          autoFocus
          testId={`${testId}-${part.name}`}
          groups={[
            { key: 'photo', title: 'Fotosi bor', colours: photo.map(colourOf) },
            { key: 'flat', title: 'Faqat rang', hint: "fotosi yo'q", colours: flat.map(colourOf) },
          ]}
          onPick={part.onChange}
        />
        <footer>
          {part.others && (
            <Button
              disabled={others === 0}
              onClick={() => part.others!.apply(part.value)}
              data-testid="colour-others"
            >
              {others > 0 ? `Qolgan ${others} ta mebelga ham` : 'Qolgan mebelga ham'}
            </Button>
          )}
          <Button variant="primary" onClick={onClose} data-testid="colour-done">
            Tayyor
          </Button>
        </footer>
      </div>
    </div>
  );
}
