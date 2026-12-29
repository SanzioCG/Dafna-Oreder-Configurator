import {
  allMaterials,
  collectionDecors,
  currentTemplate,
  generate,
  type ParamDef,
  type ParamValue,
} from '@dafna/engine';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../i18n/I18n';
import { optionsOf } from '../state/models';
import { liftRangeOf } from '../viewer/liftMotion';
import { InsideField } from './InsideField';
import { frontOf, partsOf, type InsideState } from './inside';
import { ColourField, type ColourPart } from '../manager/ColourField';
import type { SiteLine } from './request';

const SIZES = [
  ['width', 'Eni'],
  ['depth', 'Chuqurligi'],
  ['height', 'Balandligi'],
] as const;

/** A site model: its size (any within the construction's range), what is inside it, its decor. */
export function FurnitureForm({
  line,
  others,
  inside,
  onChange,
}: {
  line: SiteLine;
  /** its colour for the rest of the request */
  others: ColourPart['others'];
  inside: InsideState;
  onChange: (l: SiteLine) => void;
}) {
  const { t } = useI18n();
  const template = currentTemplate(line.templateId)!;
  const { params } = line;
  const def = (key: string) => template.parameters.find((p) => p.key === key);
  const result = useMemo(() => generate(template, params), [template, params]);
  const { sections } = result;
  // a narrower cabinet has no right part
  const part = Math.max(0, Math.min(inside.part, sections.length - 1));
  const setParam = (key: string, value: ParamValue) => {
    inside.pick(def(key)?.uiStep === 'interior' ? part : null);
    onChange({ ...line, params: { ...params, [key]: value } });
  };
  const lift = liftRangeOf(template);

  const fill = sections.length > 0 ? def(`interior${part + 1}`) : undefined;
  const options = useMemo(
    () =>
      !fill?.customerVisible
        ? []
        : (fill.options ?? []).map(String).map((o) => ({
            id: o,
            title: t(`option.interior.${o}`),
            hint: t(`c.hint.${o}`),
            front: frontOf(generate(template, { ...params, [fill.key]: o })),
          })),
    [fill, template, params, t],
  );
  // counts chosen inside: shelves only for a compartment of shelves, drawers, CYBER's zones
  const counts: ParamDef[] = template.parameters.filter(
    (p) =>
      p.type === 'int' &&
      p.uiStep === 'interior' &&
      p.customerVisible &&
      (p.key !== 'shelves' || !def('interior1') || sections[part]?.preset === 'shelves'),
  );
  const front = useMemo(() => frontOf(result), [result]);
  const decors = collectionDecors(template, allMaterials);
  const frame = def('frameColor');

  return (
    <>
      {SIZES.map(([key, label]) => {
        const d = def(key);
        if (!d || (key === 'height' && lift)) return null;
        return (
          <SizeField
            // another model starts with a clean field
            key={`${line.id}-${key}`}
            name={key}
            min={d.min ?? Number(d.default)}
            max={d.max ?? Number(d.default)}
            label={label}
            value={Number(params[key] ?? d.default)}
            standard={optionsOf(template, key)}
            onChange={(v) => setParam(key, v)}
          />
        );
      })}

      {front && (options.length > 0 || counts.length > 0) && (
        <InsideField
          front={front}
          parts={partsOf(sections)}
          part={part}
          onPart={inside.pick}
          value={fill && String(params[fill.key] ?? fill.default)}
          options={options}
          onChange={(o) => setParam(fill!.key, o)}
        >
          {counts.map((d) => (
            <div className="mgr-field" key={d.key} data-param={d.key}>
              <span>{t(d.labelKey)}</span>
              <div className="b2b-chips" role="group" aria-label={t(d.labelKey)}>
                {optionsOf(template, d.key).map((v) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={Number(params[d.key] ?? d.default) === v}
                    onClick={() => setParam(d.key, v)}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </InsideField>
      )}

      <ColourField
        testId="b2b"
        side="left"
        parts={[
          {
            name: 'decor',
            label: frame ? 'Stol usti' : 'Material',
            options: decors,
            value: String(params.decor),
            onChange: (id) => setParam('decor', id),
            others,
          },
          ...(frame
            ? [
                {
                  name: 'frame',
                  label: 'Karkas rangi',
                  options: (frame.options ?? []).map(String),
                  value: String(params.frameColor ?? frame.default),
                  onChange: (id: string) => setParam('frameColor', id),
                },
              ]
            : []),
        ]}
      />
    </>
  );
}

/** A size in mm, typed freely within the construction's range, or one of the sold sizes. */
export function SizeField({
  name,
  min,
  max,
  label,
  value,
  standard,
  onChange,
}: {
  name: string;
  min: number;
  max: number;
  label: string;
  value: number;
  /** the sold sizes; another one is told to be special */
  standard: number[];
  onChange: (v: number) => void;
}) {
  const [text, setText] = useState(String(value));
  const sent = useRef(value);
  useEffect(() => {
    // changed from outside (a chip, another model), not by this field
    if (sent.current !== value) setText(String(value));
    sent.current = value;
  }, [value]);
  const typed = Number(text);
  const ok = /^\d+$/.test(text.trim()) && typed >= min && typed <= max;
  if (min === max)
    return (
      <div className="mgr-field" data-param={name}>
        <span>{label}, mm</span>
        <strong>{value}</strong>
      </div>
    );
  return (
    <div className="mgr-field" data-param={name}>
      <span>{label}, mm</span>
      <div className="b2b-size">
        <input
          type="text"
          inputMode="numeric"
          value={text}
          aria-label={`${label}, mm`}
          aria-invalid={!ok}
          onChange={(e) => {
            setText(e.target.value);
            const v = Number(e.target.value);
            if (/^\d+$/.test(e.target.value.trim()) && v >= min && v <= max) {
              sent.current = v;
              onChange(v);
            }
          }}
          onBlur={() => {
            if (!ok) setText(String(value));
          }}
          data-testid={`b2b-${name}`}
        />
        <div className="b2b-chips" role="group" aria-label={`${label}: standart`}>
          {standard.map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={v === value}
              onClick={() => {
                setText(String(v));
                onChange(v);
              }}
            >
              {v}
            </button>
          ))}
        </div>
      </div>
      {!ok ? (
        <em className="b2b-bad" role="alert">
          {min} dan {max} gacha yozing
        </em>
      ) : (
        standard.length > 0 &&
        !standard.includes(value) && (
          <em className="b2b-hint">Standart emas: ishlab chiqarish bilan kelishing</em>
        )
      )}
    </div>
  );
}
