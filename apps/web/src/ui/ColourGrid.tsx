import { Search } from 'lucide-react';
import { useState } from 'react';
import { finds } from './find';
import { CheckIcon } from './icons';

export interface Colour {
  id: string;
  name: string;
  /** said under the name: thickness, the maker's code */
  more?: string;
  /** the photo or the plain colour, a CSS background */
  background: string;
}
export interface ColourGroup {
  key: string;
  title?: string;
  hint?: string;
  colours: Colour[];
}
export interface ColourWords {
  /** what the search asks for */
  find: string;
  none: string;
}

/** up to this many are all in sight: nothing to look for */
const NO_SEARCH = 3;

/**
 * ADR-055 (founder 2026-12-29: "har yerda rang tanlash kattaroq bo'lishi kerak va search
 * bo'lsin"): the one way to choose a colour - large pictures, found by name or code in Cyrillic
 * or Latin letters. The configurator, /b2b and /manager show it; the picture studio's own page
 * (tools/render/cloud/page.html) looks and searches the same.
 */
export function ColourGrid({
  groups,
  value,
  label,
  words,
  autoFocus = false,
  testId,
  onPick,
}: {
  groups: ColourGroup[];
  /** the chosen one; undefined = none is chosen, a tap is an action */
  value?: string | undefined;
  label: string;
  words: ColourWords;
  autoFocus?: boolean;
  testId?: string | undefined;
  onPick: (id: string) => void;
}) {
  const [q, setQ] = useState('');
  const count = groups.reduce((n, g) => n + g.colours.length, 0);
  const shown = groups
    .map((g) => ({ ...g, colours: g.colours.filter((c) => finds(q, `${c.name} ${c.more ?? ''}`)) }))
    .filter((g) => g.colours.length > 0);
  const found = shown.flatMap((g) => g.colours);
  return (
    <div className="colours">
      {count > NO_SEARCH && (
        <label className="colours-find">
          <Search className="icon" aria-hidden />
          <input
            type="search"
            value={q}
            autoFocus={autoFocus}
            placeholder={words.find}
            aria-label={words.find}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              if (found.length === 1) onPick(found[0]!.id);
            }}
            data-testid="colour-q"
          />
        </label>
      )}
      {found.length === 0 && (
        <p className="colours-none" role="status">
          {words.none}
        </p>
      )}
      <div className="swatch-groups" role="radiogroup" aria-label={label}>
        {shown.map((g) => (
          <div className="swatch-group" key={g.key} data-group={g.key}>
            {g.title && (
              <p className="swatch-group-title">
                {g.title}
                {g.hint && <small>{g.hint}</small>}
              </p>
            )}
            <div className="swatches">
              {g.colours.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  role="radio"
                  aria-checked={c.id === value}
                  aria-label={[c.name, c.more].filter(Boolean).join(' ')}
                  className={c.id === value ? 'swatch selected' : 'swatch'}
                  onClick={() => onPick(c.id)}
                  data-material={c.id}
                  data-testid={testId && `${testId}-${c.id}`}
                >
                  <span className="swatch-chip" style={{ background: c.background }}>
                    {c.id === value && (
                      <span className="swatch-check">
                        <CheckIcon />
                      </span>
                    )}
                  </span>
                  <span className="swatch-name">
                    {c.name}
                    {c.more && <small>{c.more}</small>}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
