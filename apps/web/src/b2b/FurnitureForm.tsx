import {
  allMaterials,
  collectionDecors,
  getMaterial,
  type ParamDef,
  type Template,
} from '@dafna/engine';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/I18n';
import { offeredModels } from '../manager/sameBoard';
import { modelName, optionsOf } from '../state/models';
import type { Configurator } from '../state/useConfigurator';
import { MODEL_PICTURES } from '../start/modelPictures';
import { chipBackground } from '../ui/MaterialSwatch';
import { liftRangeOf } from '../viewer/liftMotion';

const SIZES = [
  ['width', 'Eni'],
  ['depth', 'Chuqurligi'],
  ['height', 'Balandligi'],
] as const;

/** The model, its size (any within the construction's range), what is inside it, its decor. */
export function FurnitureForm({ config }: { config: Configurator }) {
  const { t } = useI18n();
  const { template, params, setParam, switchProduct } = config;
  const models = offeredModels();
  const families = [...new Set(models.map((m) => m.bazis!.family))];
  const family = template.bazis!.family;
  const def = (key: string) => template.parameters.find((p) => p.key === key);
  const sections = config.view.result.sections;
  const lift = liftRangeOf(template);

  // counts chosen inside: shelves only while a compartment has them, drawers, CYBER's zones
  const counts: ParamDef[] = template.parameters.filter(
    (p) =>
      p.type === 'int' &&
      p.uiStep === 'interior' &&
      p.customerVisible &&
      (p.key !== 'shelves' || !def('interior1') || sections.some((s) => s.preset === 'shelves')),
  );
  const interiors = sections
    .map((_, i) => def(`interior${i + 1}`))
    .filter((p): p is ParamDef => p !== undefined && p.customerVisible);
  const decors = collectionDecors(template, allMaterials);
  const frame = def('frameColor');

  return (
    <section className="b2b-form" aria-label="Mebel">
      <div className="b2b-tabs" role="group" aria-label="Kolleksiya">
        {families.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={f === family}
            onClick={() => {
              if (f !== family)
                switchProduct(models.find((m) => m.bazis!.family === f)!.templateId);
            }}
          >
            {f}
          </button>
        ))}
      </div>
      <div className="b2b-models" role="group" aria-label="Mebel turi">
        {models
          .filter((m) => m.bazis!.family === family)
          .map((m) => (
            <button
              key={m.templateId}
              type="button"
              aria-pressed={m.templateId === template.templateId}
              onClick={() => switchProduct(m.templateId)}
              data-testid={`b2b-model-${m.templateId}`}
            >
              <img src={MODEL_PICTURES[m.templateId]} alt="" draggable={false} />
              <span>{shortName(m)}</span>
            </button>
          ))}
      </div>

      {SIZES.map(([key, label]) => {
        const d = def(key);
        if (!d || (key === 'height' && lift)) return null;
        return (
          <SizeField
            // another model starts with a clean field
            key={`${template.templateId}-${key}`}
            def={d}
            label={label}
            value={Number(params[key] ?? d.default)}
            standard={optionsOf(template, key)}
            onChange={(v) => setParam(key, v)}
          />
        );
      })}

      {interiors.map((d, i) => (
        <label className="mgr-field" key={d.key}>
          <span>
            {interiors.length === 1
              ? 'Ichki tuzilishi'
              : `Ichki tuzilishi, ${i === 0 ? 'chap' : "o'ng"} tomon`}
          </span>
          <select
            value={String(params[d.key] ?? d.default)}
            onChange={(e) => setParam(d.key, e.target.value)}
            data-testid={`b2b-${d.key}`}
          >
            {(d.options ?? []).map(String).map((o) => (
              <option key={o} value={o}>
                {t(`option.interior.${o}`)}
              </option>
            ))}
          </select>
        </label>
      ))}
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

      <Decors
        label={frame ? 'Stol usti' : 'Material'}
        options={decors}
        value={String(params.decor)}
        onChange={(id) => setParam('decor', id)}
      />
      {frame && (
        <Decors
          label="Karkas rangi"
          options={(frame.options ?? []).map(String)}
          value={String(params.frameColor ?? frame.default)}
          onChange={(id) => setParam('frameColor', id)}
        />
      )}
    </section>
  );
}

/** "Garderob MODEST" -> "Garderob": the collection is already chosen above */
const shortName = (m: Template) =>
  modelName(m, 'uz')
    .replace(new RegExp(`\\s*${m.bazis!.family}\\s*(?=,)|${m.bazis!.family}`, 'i'), '')
    // the long word does not fit its tile
    .replace('Kombinatsiyalangan', 'Kombi')
    .replace(/\s+/g, ' ')
    .trim();

/** A size in mm, typed freely within the construction's range, or one of the sold sizes. */
function SizeField({
  def,
  label,
  value,
  standard,
  onChange,
}: {
  def: ParamDef;
  label: string;
  value: number;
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
  const min = def.min ?? value;
  const max = def.max ?? value;
  const typed = Number(text);
  const ok = /^\d+$/.test(text.trim()) && typed >= min && typed <= max;
  if (min === max)
    return (
      <div className="mgr-field" data-param={def.key}>
        <span>{label}, mm</span>
        <strong>{value}</strong>
      </div>
    );
  return (
    <div className="mgr-field" data-param={def.key}>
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
          data-testid={`b2b-${def.key}`}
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

function Decors({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: string[];
  value: string;
  onChange: (id: string) => void;
}) {
  const { t } = useI18n();
  const name = (id: string) => {
    const m = getMaterial(allMaterials, id);
    return m ? t(m.decorName) : id;
  };
  return (
    <div className="mgr-field">
      <span>{label}</span>
      <div className="b2b-decors" role="group" aria-label={label}>
        {options.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === value}
            aria-label={name(id)}
            title={name(id)}
            style={{
              background: chipBackground(id, getMaterial(allMaterials, id)?.colorHex ?? '#ccc'),
            }}
            onClick={() => onChange(id)}
            data-testid={`b2b-decor-${id}`}
          />
        ))}
      </div>
      <strong className="b2b-decor-name">{name(value)}</strong>
    </div>
  );
}
