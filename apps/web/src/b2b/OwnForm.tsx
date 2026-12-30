import {
  MAX_B2B_DRAWERS,
  MAX_B2B_SECTIONS,
  MAX_B2B_SHELVES,
  b2bModel,
  type B2bPiece,
  type B2bSection,
} from '@dafna/engine';
import { Minus, Plus } from 'lucide-react';
import { useMemo } from 'react';
import { useI18n } from '../i18n/I18n';
import { ColourField, type ColourPart } from '../manager/ColourField';
import { b2bBoards } from './boards';
import { SizeField } from './FurnitureForm';
import { InsideField } from './InsideField';
import {
  INSIDE_KINDS,
  frontOf,
  kindOf,
  ownParts,
  sectionFor,
  withSection,
  type InsideState,
} from './inside';

const SIZES = [
  ['width', 'Eni'],
  ['depth', 'Chuqurligi'],
  ['height', 'Balandligi'],
] as const;

/** the boards a body or a work top may be of (another one: from 1C, in the cost); `now` stays */
const boards = (from: number, to: number, now: string) => {
  const ids = b2bBoards()
    .filter((m) => m.thicknessMm >= from && m.thicknessMm <= to)
    .map((m) => m.id);
  return ids.includes(now) ? ids : [now, ...ids];
};

/** ADR-048: a piece put together freely: its size, its compartments, its boards. */
export function OwnForm({
  id,
  piece,
  others,
  inside,
  onChange,
}: {
  id: string;
  piece: B2bPiece;
  /** a colour of it for the rest of the request */
  others: ColourPart['others'];
  inside: InsideState;
  onChange: (p: B2bPiece) => void;
}) {
  const model = b2bModel(piece.model)!;
  const { t } = useI18n();
  // a narrower cabinet has fewer compartments
  const part = Math.max(0, Math.min(inside.part, piece.sections.length - 1));
  const set = (patch: Partial<B2bPiece>) => {
    inside.pick(patch.sections ? part : null);
    onChange({ ...piece, ...patch });
  };
  const setSection = (i: number, patch: Partial<B2bSection>) =>
    set({ sections: piece.sections.map((s, k) => (k === i ? { ...s, ...patch } : s)) });
  const cabinet = model.shape === 'cabinet';
  const section = piece.sections[part];
  const front = useMemo(
    () => (cabinet && section ? frontOf(withSection(piece, part, section)) : null),
    [cabinet, piece, part, section],
  );
  const options = useMemo(
    () =>
      // over the doors below there is room for shelves only
      !cabinet || piece.doors === 'lower'
        ? []
        : INSIDE_KINDS.map((id) => {
            const s = sectionFor(piece, id);
            return {
              id,
              title: t(`option.interior.${id}`),
              hint: s ? t(`c.hint.${id}`) : "Bu balandlikka sig'maydi",
              front: s && frontOf(withSection(piece, part, s)),
            };
          }),
    [cabinet, piece, part, t],
  );
  const most = Math.min(MAX_B2B_SECTIONS, Math.floor(piece.width / 250));
  const lowerFits = piece.height >= 1200 && piece.depth >= 350;
  const { shape } = model;
  const fronts =
    shape === 'pedestal' ||
    shape === 'manager' ||
    piece.doors !== 'none' ||
    piece.sections.some((s) => s.drawers > 0);
  const colours: ColourPart[] = [
    (shape === 'metal' || shape === 'manager') && {
      name: 'top',
      label: 'Stol usti',
      options: boards(16, 40, piece.top),
      value: piece.top,
      onChange: (top: string) => set({ top }),
      others,
    },
    (shape !== 'metal' || piece.panels) && {
      name: 'body',
      label: shape === 'metal' ? 'Oraliq plita' : 'Korpus',
      options: boards(16, 18, piece.body),
      value: piece.body,
      // one colour until another is chosen for the fronts
      onChange: (body: string) =>
        set({ body, ...(piece.front === piece.body ? { front: body } : {}) }),
      others,
    },
    fronts && {
      name: 'front',
      label: shape === 'manager' ? 'Yon tumba va oyoq' : 'Eshik va tortma',
      options: boards(16, 18, piece.front),
      value: piece.front,
      onChange: (front: string) => set({ front }),
      others,
    },
  ].filter((p) => p !== false);
  return (
    <>
      <div className="b2b-sizes">
        {SIZES.map(([key, label]) => (
          <SizeField
            key={`${id}-${key}`}
            name={key}
            label={label}
            min={model[key][0]}
            max={model[key][1]}
            value={piece[key]}
            standard={[]}
            onChange={(v) => {
              const next = { ...piece, [key]: v };
              // what no longer fits goes with the size
              if (cabinet) next.sections = next.sections.slice(0, Math.floor(next.width / 250));
              if (next.doors === 'lower' && (next.height < 1200 || next.depth < 350))
                next.doors = 'none';
              inside.pick(null);
              onChange(next);
            }}
          />
        ))}
      </div>

      {model.shape === 'metal' && (
        <label className="b2b-switch">
          <input
            type="checkbox"
            checked={piece.panels}
            onChange={() => set({ panels: !piece.panels })}
          />
          <span>Oyoqlar orasida plita</span>
        </label>
      )}

      {model.shape === 'pedestal' && (
        <>
          <Stepper
            label="Tortmalar"
            value={piece.drawers}
            min={1}
            max={MAX_B2B_DRAWERS}
            onChange={(drawers) => set({ drawers })}
          />
          <Choice
            label="Tagi"
            value={piece.castors ? 'castor' : 'foot'}
            options={[
              ['castor', "G'ildirak"],
              ['foot', 'Oyoqcha'],
            ]}
            onChange={(v) => set({ castors: v === 'castor' })}
          />
        </>
      )}

      {cabinet && (
        <>
          <Choice
            label="Eshik"
            value={piece.doors}
            options={[
              ['none', "Yo'q"],
              ['full', "To'liq"],
              ...(lowerFits ? [['lower', 'Faqat pastda'] as const] : []),
            ]}
            onChange={(doors) => set({ doors })}
          />
          <Stepper
            label="Bo'limlar"
            value={piece.sections.length}
            min={1}
            max={most}
            onChange={(n) =>
              set({
                sections: Array.from({ length: n }, (_, i) => ({
                  ...(piece.sections[i] ?? piece.sections.at(-1)!),
                })),
              })
            }
          />
          {front && section && (
            <InsideField
              front={front}
              parts={ownParts(piece)}
              part={part}
              onPart={inside.pick}
              value={kindOf(section)}
              options={options}
              onChange={(id) => {
                const s = sectionFor(piece, id as (typeof INSIDE_KINDS)[number]);
                // the same one again: its counts, set by hand, stay
                if (s && id !== kindOf(section)) setSection(part, s);
              }}
            >
              <div className="b2b-inside-counts" data-testid={`b2b-section-${part + 1}`}>
                <Stepper
                  label={piece.doors === 'lower' ? 'Tepadagi polkalar' : 'Polkalar'}
                  value={section.shelves}
                  min={0}
                  max={MAX_B2B_SHELVES}
                  onChange={(shelves) => setSection(part, { shelves })}
                />
                {piece.doors !== 'lower' && (
                  <Stepper
                    label="Tortmalar"
                    value={section.drawers}
                    min={0}
                    max={MAX_B2B_DRAWERS}
                    onChange={(drawers) => setSection(part, { drawers })}
                  />
                )}
              </div>
            </InsideField>
          )}
        </>
      )}

      <ColourField testId="b2b" side="left" parts={colours} />
      <p className="mgr-sub">
        Ro&apos;yxatda yo&apos;q plitani o&apos;ng tomondagi hisobdan 1C orqali almashtiring.
      </p>
    </>
  );
}

function Stepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="b2b-stepper" role="group" aria-label={label}>
      <span>{label}</span>
      <button
        type="button"
        className="b2b-icon-btn"
        aria-label={`${label}: kamaytirish`}
        disabled={value <= min}
        onClick={() => onChange(value - 1)}
      >
        <Minus className="mgr-icon" aria-hidden />
      </button>
      <strong>{value}</strong>
      <button
        type="button"
        className="b2b-icon-btn"
        aria-label={`${label}: ko'paytirish`}
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
      >
        <Plus className="mgr-icon" aria-hidden />
      </button>
    </div>
  );
}

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: (readonly [T, string])[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="mgr-field">
      <span>{label}</span>
      <div className="b2b-chips" role="group" aria-label={label}>
        {options.map(([v, text]) => (
          <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}
