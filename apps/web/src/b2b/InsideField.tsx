import type { ReactNode } from 'react';
import type { Front, Part } from './inside';
import { InsideDrawing } from './InsideDrawing';

export interface InsideOption {
  id: string;
  title: string;
  hint: string;
  /** the furniture with it; null = it cannot be made so, `hint` says why */
  front: Front | null;
}

/** px: the column is 320 wide */
const MOST = { w: 262, h: 200 };

/** The cabinet as it will be made, a compartment of it to click, and what may go in there. */
export function InsideField({
  front,
  parts,
  part,
  onPart,
  value,
  options,
  onChange,
  children,
}: {
  front: Front;
  parts: Part[];
  /** the chosen compartment */
  part: number;
  /** also when the same one is clicked: the 3D opens its doors */
  onPart: (i: number) => void;
  value?: string;
  /** none = its counts only */
  options: InsideOption[];
  onChange?: (id: string) => void;
  /** the counts of the chosen compartment */
  children?: ReactNode;
}) {
  const k = Math.min(MOST.w / front.width, MOST.h / front.height);
  const [w, h] = [Math.round(front.width * k), Math.round(front.height * k)];
  const name = (i: number) =>
    parts.length === 2 ? (i === 0 ? 'Chap qism' : "O'ng qism") : `${i + 1}-bo'lim`;
  return (
    <div className="b2b-inside" role="group" aria-label="Ichki tuzilishi" data-testid="b2b-inside">
      <p className="b2b-inside-label">
        <span>Ichki tuzilishi</span>
        {parts.length > 1 && <small>Qismni rasmda bosib tanlang</small>}
      </p>
      <div className="b2b-inside-front" style={{ width: w + 2, height: h + 2 }}>
        <InsideDrawing front={front} parts={parts} width={w} height={h} />
        {parts.length > 1 &&
          parts.map((p, i) => (
            <button
              key={i}
              type="button"
              aria-pressed={i === part}
              aria-label={name(i)}
              title={name(i)}
              style={{ left: p.x0 * k + 1, width: (p.x1 - p.x0) * k }}
              onClick={() => onPart(i)}
              data-testid={`b2b-part-${i + 1}`}
            >
              <i>{i + 1}</i>
            </button>
          ))}
      </div>
      {parts.length > 1 && (
        <strong className="b2b-inside-part">
          {name(part)}
          {options.length > 0 && ': ichida nima?'}
        </strong>
      )}
      {options.length > 0 && (
        <div
          role="radiogroup"
          aria-label={`${parts.length > 1 ? `${name(part)}: ` : ''}ichida nima turadi`}
        >
          {options.map((o) => (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={o.id === value}
              disabled={!o.front}
              onClick={() => onChange?.(o.id)}
              data-testid={`b2b-fill-${o.id}`}
            >
              <span className="b2b-inside-tile">
                {o.front && (
                  <InsideDrawing
                    front={o.front}
                    parts={parts}
                    only={parts[part]}
                    width={44}
                    height={64}
                  />
                )}
              </span>
              <span>
                <strong>{o.title}</strong>
                <small>{o.hint}</small>
              </span>
            </button>
          ))}
        </div>
      )}
      {children}
    </div>
  );
}
