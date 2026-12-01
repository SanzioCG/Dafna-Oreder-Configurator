import {
  FAMILY_MODELS,
  allMaterials,
  getMaterial,
  hardwareV1,
  isDecorBoard,
  ownDecors,
  ownValues,
  toMaterial,
  type CollectionSettings,
  type Material,
  type PriceList,
} from '@dafna/engine';
import { useState } from 'react';
import { translate } from '../i18n/I18n';
import { Button } from '../ui/Button';
import { money, type CatalogDraft } from './model';

/** the size / count parameters a manager may change, in the site's order */
const SIZE_KEYS: [string, string, string][] = [
  ['width', 'Kenglik', 'mm'],
  ['depth', 'Chuqurlik', 'mm'],
  ['height', 'Balandlik', 'mm'],
  ['shelves', 'Polkalar soni', 'ta'],
  ['drawers', 'Tortmalar soni', 'ta'],
];
/** the hardware a collection may replace (the site's "Mexanizmlar" step) */
const SWAPPABLE = ['hinge', 'slide'];
const KIND_LABEL: Record<string, string> = {
  hinge: 'Petlya',
  hinge_plate: 'Petlya plankasi',
  slide: "Yo'naltiruvchi",
  handle: 'Tutqich',
  foot: 'Oyoqcha',
  hanger: 'Shtanga',
};

const itemOf = (id: string) => hardwareV1.items.find((i) => i.id === id);
const itemName = (id: string) => {
  const i = itemOf(id);
  if (!i) return id;
  return i.model ? `${i.brand} ${i.model}`.trim() : translate('uz', i.nameKey);
};

/**
 * Founder 2026-12-01 "Kolleksiyalar": a collection's own assortment on the site - its decors
 * (boards that fit its 16 mm construction: built-in or taken from 1C), the hinges / slides it is
 * made with, and each model's sizes and counts within the range its construction allows. Saved
 * with "Saqlash" into the catalogue (the "Katalog" tab); the site shows it at once. Nothing here
 * changes a construction: an application keeps what it was made with.
 */
export function CollectionsSection({
  list,
  draft,
  setDraft,
}: {
  list: PriceList;
  draft: CatalogDraft;
  setDraft: (d: CatalogDraft) => void;
}) {
  const families = [...new Set(FAMILY_MODELS.map((m) => m.bazis!.family))];
  const [family, setFamily] = useState(families[0]!);
  const models = FAMILY_MODELS.filter((m) => m.bazis!.family === family);
  const settings: CollectionSettings = draft.collections?.[family] ?? {};
  const update = (patch: Partial<CollectionSettings>) => {
    const next = { ...settings, ...patch };
    for (const k of Object.keys(next) as (keyof CollectionSettings)[])
      if (next[k] === undefined) delete next[k];
    setDraft({ ...draft, collections: { ...draft.collections, [family]: next } });
  };

  // ---- decors ----
  // the boards taken from 1C / added on this page (saved ones have their id)
  const added: Material[] = draft.materials.flatMap((m) =>
    m.id && m.visible !== false ? [toMaterial({ ...m, id: m.id })] : [],
  );
  const material = (id: string): Material | undefined =>
    added.find((m) => m.id === id) ?? getMaterial(allMaterials, id);
  const decorName = (m: Material) => translate('uz', m.decorName);
  const own = ownDecors(models[0]!);
  const decors = settings.decors ?? own;
  const candidates = [...allMaterials.materials, ...added]
    .filter(isDecorBoard)
    .filter((m, i, all) => !decors.includes(m.id) && all.findIndex((x) => x.id === m.id) === i);
  const [pick, setPick] = useState('');

  // ---- hardware ----
  const used = [
    ...new Set(models.flatMap((m) => m.bazis!.sizes.flatMap((s) => s.hardware.map((h) => h.ref)))),
  ]
    .filter((ref) => itemOf(ref)?.use !== 'production')
    // what may be replaced first (hinges, slides), then the rest by kind
    .sort((a, b) => {
      const rank = (ref: string) => {
        const k = itemOf(ref)!.kind;
        return SWAPPABLE.includes(k) ? SWAPPABLE.indexOf(k) : 2;
      };
      return rank(a) - rank(b) || itemOf(a)!.kind.localeCompare(itemOf(b)!.kind);
    });
  const swap = settings.hardware ?? {};
  const price = (id: string) => list.hardware[id];

  return (
    <section className="mgr-section" data-testid="mgr-collections">
      <header className="mgr-section-head">
        <div>
          <h2>Kolleksiyalar</h2>
          <p className="mgr-note">
            Har kolleksiya saytda qaysi ranglarda, qaysi furnitura bilan va qaysi o&apos;lchamlarda
            sotilishi. Konstruksiya Bazis modelidagidek qoladi; o&apos;lchamlar texnolog chegarasi
            ichida. &quot;Saqlash&quot;dan keyin sayt darhol yangilanadi.
          </p>
        </div>
        {families.length > 1 && (
          <select
            value={family}
            onChange={(e) => setFamily(e.target.value)}
            aria-label="Kolleksiya"
            data-testid="mgr-col-family"
          >
            {families.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        )}
      </header>

      {/* ---- decors ---- */}
      <div className="mgr-card" data-testid="mgr-col-decors">
        <div className="mgr-col-head">
          <h3>{family}: ranglar (materiallar)</h3>
          {settings.decors && (
            <button
              type="button"
              className="mgr-link"
              onClick={() => update({ decors: undefined })}
              data-testid="mgr-col-decors-reset"
            >
              Asl ro&apos;yxat ({own.length} ta)
            </button>
          )}
        </div>
        <p className="mgr-sub">
          Faqat 16 mm LDSP: model shu qalinlikda chizilgan. 1C&apos;dan olingan plitalar ham shu
          yerda.
        </p>
        <ul className="mgr-col-list">
          {decors.map((id) => {
            const m = material(id);
            return (
              <li key={id} data-testid={`mgr-col-decor-${id}`}>
                <span className="mgr-col-swatch" style={{ background: m?.colorHex ?? '#ccc' }} />
                <span className="mgr-col-name">
                  <strong>{m ? decorName(m) : id}</strong>
                  <small>
                    {[
                      m?.code,
                      list.erpCodes?.[id] ? `1C: ${list.erpCodes[id]}` : "1C bilan bog'lanmagan",
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </span>
                <button
                  type="button"
                  className="mgr-del"
                  disabled={decors.length === 1}
                  onClick={() => update({ decors: decors.filter((x) => x !== id) })}
                  aria-label={`${m ? decorName(m) : id}: olib tashlash`}
                >
                  Olib tashlash
                </button>
              </li>
            );
          })}
        </ul>
        <div className="mgr-col-add">
          <select
            value={pick}
            onChange={(e) => setPick(e.target.value)}
            aria-label="Qo'shiladigan rang"
            data-testid="mgr-col-decor-pick"
          >
            <option value="">Rang tanlang…</option>
            {candidates.map((m) => (
              <option key={m.id} value={m.id}>
                {decorName(m)}
                {m.code ? ` (${m.code})` : ''}
              </option>
            ))}
          </select>
          <Button
            variant="secondary"
            disabled={!pick}
            onClick={() => {
              update({ decors: [...decors, pick] });
              setPick('');
            }}
            data-testid="mgr-col-decor-add"
          >
            + Qo&apos;shish
          </Button>
        </div>
      </div>

      {/* ---- hardware ---- */}
      <div className="mgr-card mgr-table-wrap" data-testid="mgr-col-hardware">
        <div className="mgr-col-head">
          <h3>{family}: furnitura</h3>
        </div>
        <p className="mgr-sub">
          Modellar Bazis faylidagi furnitura bilan chiqadi. Petlya va yo&apos;naltiruvchini
          boshqasiga almashtirsangiz, narx va saytdagi &quot;Mexanizmlar&quot; qadami shunga
          o&apos;tadi (soni o&apos;zgarmaydi).
        </p>
        <table className="mgr-table">
          <thead>
            <tr>
              <th>Turi</th>
              <th>Bazis faylida</th>
              <th>Kolleksiyada ishlatiladi</th>
              <th>Narxi</th>
            </tr>
          </thead>
          <tbody>
            {used.map((ref) => {
              const item = itemOf(ref)!;
              const now = swap[ref] ?? ref;
              const swappable = SWAPPABLE.includes(item.kind);
              const options = hardwareV1.items.filter(
                (i) => i.kind === item.kind && i.use !== 'production',
              );
              return (
                <tr key={ref} data-testid={`mgr-col-hw-${ref}`}>
                  <td>{KIND_LABEL[item.kind] ?? item.kind}</td>
                  <td>{itemName(ref)}</td>
                  <td>
                    {swappable ? (
                      <select
                        value={now}
                        onChange={(e) => {
                          const next = { ...swap };
                          if (e.target.value === ref) delete next[ref];
                          else next[ref] = e.target.value;
                          update({ hardware: Object.keys(next).length ? next : undefined });
                        }}
                        aria-label={`${itemName(ref)}: kolleksiyada`}
                        data-testid={`mgr-col-hw-pick-${ref}`}
                      >
                        {options.map((o) => (
                          <option key={o.id} value={o.id}>
                            {itemName(o.id)}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="mgr-sub">faylidagidek</span>
                    )}
                  </td>
                  <td className="mgr-col-price">
                    {price(now) !== undefined ? `${money(price(now)!)} so'm` : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* ---- sizes ---- */}
      <div className="mgr-card" data-testid="mgr-col-sizes">
        <div className="mgr-col-head">
          <h3>{family}: o&apos;lchamlar</h3>
        </div>
        <p className="mgr-sub">
          Mijoz har qatordan tanlaydi. Chegara — konstruksiya ko&apos;taradigan eng kichik va eng
          katta qiymat (texnolog tasdiqlaydi).
        </p>
        <div className="mgr-col-models">
          {models.map((model) => (
            <ModelSizes
              key={model.templateId}
              name={model.bazis!.names.uz ?? model.templateId}
              model={model}
              values={settings.sizes?.[model.templateId] ?? {}}
              onChange={(key, values) => {
                const mine = { ...(settings.sizes?.[model.templateId] ?? {}) };
                if (values) mine[key] = values;
                else delete mine[key];
                const sizes = { ...settings.sizes, [model.templateId]: mine };
                if (Object.keys(mine).length === 0) delete sizes[model.templateId];
                update({ sizes: Object.keys(sizes).length ? sizes : undefined });
              }}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

function ModelSizes({
  name,
  model,
  values,
  onChange,
}: {
  name: string;
  model: (typeof FAMILY_MODELS)[number];
  values: Record<string, number[]>;
  /** undefined = back to the model's own list */
  onChange: (key: string, values: number[] | undefined) => void;
}) {
  const [typed, setTyped] = useState<Record<string, string>>({});
  return (
    <div className="mgr-col-model" data-testid={`mgr-col-model-${model.templateId}`}>
      <h4>{name}</h4>
      {SIZE_KEYS.map(([key, label, unit]) => {
        const def = model.parameters.find((p) => p.key === key && p.type === 'int');
        if (!def?.customerValues) return null;
        const own = ownValues(def);
        const now = values[key] ?? own;
        const fixed = def.min === def.max;
        const add = () => {
          const v = Number(typed[key]);
          if (!Number.isInteger(v) || v < def.min! || v > def.max! || now.includes(v)) return;
          onChange(
            key,
            [...now, v].sort((a, b) => a - b),
          );
          setTyped({ ...typed, [key]: '' });
        };
        const bad =
          typed[key] !== undefined &&
          typed[key] !== '' &&
          (!Number.isInteger(Number(typed[key])) ||
            Number(typed[key]) < def.min! ||
            Number(typed[key]) > def.max!);
        return (
          <div
            className="mgr-col-row"
            key={key}
            data-testid={`mgr-col-size-${model.templateId}-${key}`}
          >
            <span className="mgr-col-label">
              {label}
              <small>
                {fixed ? `${def.min} ${unit}` : `chegara ${def.min}–${def.max} ${unit}`}
              </small>
            </span>
            <span className="mgr-col-chips">
              {now.map((v) => (
                <span className="mgr-col-chip" key={v}>
                  {v}
                  {!fixed && now.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        onChange(
                          key,
                          now.filter((x) => x !== v),
                        )
                      }
                      aria-label={`${name}: ${label} ${v} olib tashlash`}
                    >
                      ×
                    </button>
                  )}
                </span>
              ))}
            </span>
            {!fixed && (
              <span className="mgr-col-add">
                <input
                  type="number"
                  min={def.min}
                  max={def.max}
                  step={def.step ?? 1}
                  value={typed[key] ?? ''}
                  placeholder={unit === 'mm' ? 'mm' : 'soni'}
                  onChange={(e) => setTyped({ ...typed, [key]: e.target.value })}
                  onKeyDown={(e) => e.key === 'Enter' && add()}
                  aria-label={`${name}: ${label} qo'shish`}
                  aria-invalid={bad || undefined}
                  data-testid={`mgr-col-size-input-${model.templateId}-${key}`}
                />
                <Button
                  variant="secondary"
                  disabled={!typed[key] || bad}
                  onClick={add}
                  data-testid={`mgr-col-size-add-${model.templateId}-${key}`}
                >
                  +
                </Button>
                {values[key] && (
                  <button
                    type="button"
                    className="mgr-link"
                    onClick={() => onChange(key, undefined)}
                  >
                    asl ro&apos;yxat
                  </button>
                )}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
