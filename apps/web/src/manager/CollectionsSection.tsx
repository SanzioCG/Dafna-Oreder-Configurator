import {
  FAMILY_MODELS,
  allMaterials,
  getMaterial,
  hardwareV1,
  decorThickness,
  isDecorBoard,
  ownDecors,
  ownValues,
  toMaterial,
  type CollectionSettings,
  type Material,
  type PriceList,
  type Template,
} from '@dafna/engine';
import { ArrowLeft, Box, ChevronRight, Folder, Palette, Ruler, Wrench } from 'lucide-react';
import { useContext, useState, type ReactNode } from 'react';
import { translate } from '../i18n/I18n';
import { Button } from '../ui/Button';
import { BoardFromErp } from './BoardFromErp';
import { ErpContext } from './erp';
import { linkErp } from './erpApply';
import { offeredModels, sameBoard } from './sameBoard';
import { erpDecor, isErpDecor, money, type CatalogDraft } from './model';
import { useMoney } from './money';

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
type Part = 'decors' | 'hardware' | 'sizes';
const PART_NAME: Record<Part, string> = {
  decors: 'Materiallar (ranglar)',
  hardware: 'Furnitura',
  sizes: "O'lchamlar",
};

const itemOf = (id: string) => hardwareV1.items.find((i) => i.id === id);
const itemName = (id: string) => {
  const i = itemOf(id);
  if (!i) return id;
  return i.model ? `${i.brand} ${i.model}`.trim() : translate('uz', i.nameKey);
};

/** a folder to enter: its icon, name, what it holds and whether the manager changed it */
function FolderTile({
  id,
  icon,
  name,
  meta,
  changed,
  onOpen,
}: {
  id: string;
  icon: ReactNode;
  name: string;
  meta: string;
  changed?: boolean;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      className="mgr-folder-tile"
      onClick={onOpen}
      data-testid={`mgr-folder-${id}`}
    >
      <span className="mgr-folder-icon">{icon}</span>
      <span className="mgr-folder-text">
        <strong>{name}</strong>
        <small>{meta}</small>
      </span>
      {changed && <span className="mgr-folder-badge">o&apos;zgartirilgan</span>}
      <ChevronRight className="mgr-icon mgr-folder-go" aria-hidden />
    </button>
  );
}

/** a collection's lists, the manager's draft of them and how to change them */
function useCollection(family: string, draft: CatalogDraft, setDraft: (d: CatalogDraft) => void) {
  const models = offeredModels().filter((m) => m.bazis!.family === family);
  const settings: CollectionSettings = draft.collections?.[family] ?? {};
  /** `materials`: the draft's boards after the change (a board just taken from 1C) */
  const update = (patch: Partial<CollectionSettings>, materials = draft.materials) => {
    const next = { ...settings, ...patch };
    for (const k of Object.keys(next) as (keyof CollectionSettings)[])
      if (next[k] === undefined) delete next[k];
    setDraft({ ...draft, materials, collections: { ...draft.collections, [family]: next } });
  };
  const own = [...new Set(models.flatMap(ownDecors))];
  // the decors of a thickness no sold model has (a desk not offered yet) are kept, not shown
  const thicknesses = [...new Set(models.map(decorThickness))].sort((a, b) => a - b);
  const mm = (id: string) => getMaterial(allMaterials, id)?.thicknessMm;
  const shownHere = (id: string) => mm(id) === undefined || thicknesses.includes(mm(id)!);
  const decors = (settings.decors ?? own).filter(shownHere);
  const setDecors = (next: string[], materials = draft.materials) =>
    update(
      { decors: [...next, ...(settings.decors ?? []).filter((id) => !shownHere(id))] },
      materials,
    );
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
  const sizesOf = (model: Template) => settings.sizes?.[model.templateId] ?? {};
  const countOf = (model: Template) =>
    ['width', 'depth', 'height'].reduce((n, key) => {
      const def = model.parameters.find((p) => p.key === key);
      return n * (sizesOf(model)[key] ?? (def?.customerValues ? ownValues(def) : [0])).length;
    }, 1);
  return {
    family,
    models,
    settings,
    update,
    own,
    decors,
    setDecors,
    thicknesses,
    used,
    sizesOf,
    countOf,
  };
}

/**
 * Founder 2026-12-01 "Kolleksiyalar": a collection's own assortment on the site - its decors
 * (boards that fit its 16 mm construction: built-in or taken from 1C), the hinges / slides it is
 * made with, and each model's sizes and counts within the range its construction allows. Folders
 * to enter, one level on the screen with its path on top (founder: "folder uslubida kirgan
 * yaxshi", "bunchalik hierarchy emas"): Kolleksiyalar › MODEST › O'lchamlar › Ofis shkafi.
 * Saved with "Saqlash" into the catalogue (the "Katalog" tab); the site shows it at once. Nothing
 * here changes a construction: an application keeps what it was made with.
 */
export function CollectionsSection({
  list,
  edit,
  draft,
  setDraft,
}: {
  list: PriceList;
  edit: (l: PriceList) => void;
  draft: CatalogDraft;
  setDraft: (d: CatalogDraft) => void;
}) {
  const families = [...new Set(FAMILY_MODELS.map((m) => m.bazis!.family))];
  // where the manager is: [] the collections, [family], [family, part], [family, 'sizes', model]
  const [path, setPath] = useState<string[]>([]);
  const [family, part, modelId] = path as [string?, Part?, string?];

  const crumbs = [
    'Kolleksiyalar',
    ...(family ? [family] : []),
    ...(part ? [PART_NAME[part]] : []),
    ...(modelId
      ? [FAMILY_MODELS.find((m) => m.templateId === modelId)?.bazis!.names.uz ?? modelId]
      : []),
  ];

  return (
    <section className="mgr-section" data-testid="mgr-collections">
      <header className="mgr-section-head">
        <div>
          <h2>Kolleksiyalar</h2>
          <p className="mgr-note">
            Har kolleksiya saytda qaysi ranglarda, qaysi furnitura bilan va qaysi o&apos;lchamlarda
            sotilishi. Papkaga kirib toping; konstruksiya Bazis modelidagidek qoladi.
            &quot;Saqlash&quot;dan keyin sayt darhol yangilanadi.
          </p>
        </div>
      </header>
      <div className="mgr-card">
        <nav className="mgr-path" aria-label="Papka yo'li">
          {path.length > 0 && (
            <button
              type="button"
              className="mgr-path-back"
              onClick={() => setPath(path.slice(0, -1))}
              aria-label="Orqaga"
              data-testid="mgr-path-back"
            >
              <ArrowLeft className="mgr-icon" aria-hidden />
            </button>
          )}
          {crumbs.map((c, i) => (
            <span key={i} className="mgr-path-part">
              {i > 0 && <ChevronRight className="mgr-icon mgr-path-sep" aria-hidden />}
              {i < crumbs.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setPath(path.slice(0, i))}
                  data-testid={`mgr-path-${i}`}
                >
                  {c}
                </button>
              ) : (
                <strong aria-current="page">{c}</strong>
              )}
            </span>
          ))}
        </nav>

        {!family && (
          <div className="mgr-folder-grid">
            {families.map((f) => (
              <FamilyTile
                key={f}
                family={f}
                draft={draft}
                setDraft={setDraft}
                onOpen={() => setPath([f])}
              />
            ))}
          </div>
        )}
        {family && (
          <CollectionView
            family={family}
            part={part}
            modelId={modelId}
            list={list}
            edit={edit}
            draft={draft}
            setDraft={setDraft}
            go={(p) => setPath([family, ...p])}
          />
        )}
      </div>
    </section>
  );
}

function FamilyTile({
  family,
  draft,
  setDraft,
  onOpen,
}: {
  family: string;
  draft: CatalogDraft;
  setDraft: (d: CatalogDraft) => void;
  onOpen: () => void;
}) {
  const c = useCollection(family, draft, setDraft);
  return (
    <FolderTile
      id={family}
      icon={<Folder className="mgr-icon" aria-hidden />}
      name={family}
      meta={`${c.models.length} ta model · ${c.decors.length} ta rang`}
      changed={Object.keys(c.settings).length > 0}
      onOpen={onOpen}
    />
  );
}

function CollectionView({
  family,
  part,
  modelId,
  list,
  edit,
  draft,
  setDraft,
  go,
}: {
  family: string;
  part?: Part;
  modelId?: string;
  list: PriceList;
  edit: (l: PriceList) => void;
  draft: CatalogDraft;
  setDraft: (d: CatalogDraft) => void;
  go: (path: string[]) => void;
}) {
  const c = useCollection(family, draft, setDraft);
  const swap = c.settings.hardware ?? {};
  const swapped = Object.keys(swap).length;

  if (!part)
    return (
      <div className="mgr-folder-grid">
        <FolderTile
          id={`${family}-decors`}
          icon={<Palette className="mgr-icon" aria-hidden />}
          name={PART_NAME.decors}
          meta={`${c.decors.length} ta rang`}
          changed={c.settings.decors !== undefined}
          onOpen={() => go(['decors'])}
        />
        <FolderTile
          id={`${family}-hardware`}
          icon={<Wrench className="mgr-icon" aria-hidden />}
          name={PART_NAME.hardware}
          meta={`${c.used.length} ta${swapped ? ` · ${swapped} ta almashtirilgan` : ''}`}
          changed={swapped > 0}
          onOpen={() => go(['hardware'])}
        />
        <FolderTile
          id={`${family}-sizes`}
          icon={<Ruler className="mgr-icon" aria-hidden />}
          name={PART_NAME.sizes}
          meta={`${c.models.length} ta model`}
          changed={c.settings.sizes !== undefined}
          onOpen={() => go(['sizes'])}
        />
      </div>
    );

  if (part === 'decors') return <DecorsView c={c} list={list} edit={edit} draft={draft} />;
  if (part === 'hardware') return <HardwareView c={c} list={list} />;

  const model = c.models.find((m) => m.templateId === modelId);
  if (!model)
    return (
      <>
        <p className="mgr-sub">
          Mijoz har qatordan tanlaydi. Chegara — konstruksiya ko&apos;taradigan eng kichik va eng
          katta qiymat (texnolog tasdiqlaydi).
        </p>
        <div className="mgr-folder-grid">
          {c.models.map((m) => (
            <FolderTile
              key={m.templateId}
              id={`${family}-sizes-${m.templateId}`}
              icon={<Box className="mgr-icon" aria-hidden />}
              name={m.bazis!.names.uz ?? m.templateId}
              meta={`${c.countOf(m)} ta o'lcham`}
              changed={c.settings.sizes?.[m.templateId] !== undefined}
              onOpen={() => go(['sizes', m.templateId])}
            />
          ))}
        </div>
      </>
    );
  return (
    <>
      <p className="mgr-sub" data-testid={`mgr-col-count-${model.templateId}`}>
        {c.countOf(model)} ta o&apos;lcham. Chegara — konstruksiya ko&apos;taradigan eng kichik va
        eng katta qiymat (texnolog tasdiqlaydi).
      </p>
      <ModelSizes
        name={model.bazis!.names.uz ?? model.templateId}
        model={model}
        values={c.sizesOf(model)}
        onChange={(key, values) => {
          const mine = { ...c.sizesOf(model) };
          if (values) mine[key] = values;
          else delete mine[key];
          const sizes = { ...c.settings.sizes, [model.templateId]: mine };
          if (Object.keys(mine).length === 0) delete sizes[model.templateId];
          c.update({ sizes: Object.keys(sizes).length ? sizes : undefined });
        }}
      />
    </>
  );
}

type Collection = ReturnType<typeof useCollection>;

function DecorsView({
  c,
  list,
  edit,
  draft,
}: {
  c: Collection;
  list: PriceList;
  edit: (l: PriceList) => void;
  draft: CatalogDraft;
}) {
  // the boards taken from 1C / added on this page (saved ones have their id)
  // a board just taken from 1C has no id until "Saqlash": it goes by its 1C key
  const added: Material[] = draft.materials.flatMap((m) => {
    const id = m.id ?? (m.erpKey ? erpDecor(m.erpKey) : undefined);
    return id && m.visible !== false ? [toMaterial({ ...m, id })] : [];
  });
  const [note, setNote] = useState<string | null>(null);
  const [finding, setFinding] = useState(false);
  const remove = (id: string) => {
    // a board not saved yet leaves the draft too, unless another collection took it
    const used = Object.entries(draft.collections ?? {}).some(
      ([f, x]) => f !== c.family && x.decors?.includes(id),
    );
    c.setDecors(
      c.decors.filter((x) => x !== id),
      used ? undefined : draft.materials.filter((m) => m.id || erpDecor(m.erpKey ?? '') !== id),
    );
  };
  const material = (id: string): Material | undefined =>
    added.find((m) => m.id === id) ?? getMaterial(allMaterials, id);
  const decorName = (m: Material) => translate('uz', m.decorName);
  const named = (m: Material) => ({ name: decorName(m), thicknessMm: m.thicknessMm });
  const same = (a: Material, b: Material | undefined) =>
    b !== undefined && (a.id === b.id || sameBoard(named(a), named(b)));
  // ADR-042: TINARIO has desks of 16 and of 19 mm; each takes the decors of its own thickness
  const { thicknesses } = c;
  const mixed = thicknesses.length > 1;
  const candidates = [...allMaterials.materials, ...added]
    .filter((m) => thicknesses.some((mm) => isDecorBoard(m, mm)))
    .filter((m, i, all) => !c.decors.includes(m.id) && all.findIndex((x) => x.id === m.id) === i)
    // user 2026-12-23: a name only once - in the collection or in the list to choose from
    .filter(
      (m, i, all) =>
        !c.decors.some((id) => same(m, material(id))) && all.findIndex((x) => same(m, x)) === i,
    );
  const candidatesOf = (id: string) => c.decors.includes(id) || candidates.some((m) => m.id === id);
  const [pick, setPick] = useState('');
  const api = useContext(ErpContext);
  return (
    <div data-testid="mgr-col-decors" className="mgr-col-view">
      <p className="mgr-sub">
        Faqat {thicknesses.join(' va ')} mm LDSP:{' '}
        {mixed ? "har model o'z qalinligida" : 'model shu qalinlikda'} chizilgan. 1C&apos;dan
        olingan plitalar ham shu yerda.
        {c.settings.decors && (
          <>
            {' '}
            <button
              type="button"
              className="mgr-link"
              onClick={() => c.update({ decors: undefined })}
              data-testid="mgr-col-decors-reset"
            >
              Asl ro&apos;yxat ({c.own.length} ta)
            </button>
          </>
        )}
      </p>
      <ul className="mgr-col-list">
        {c.decors.map((id) => {
          const m = material(id);
          return (
            <li key={id} data-testid={`mgr-col-decor-${id}`}>
              <span className="mgr-col-swatch" style={{ background: m?.colorHex ?? '#ccc' }} />
              <span className="mgr-col-name">
                <strong>{m ? decorName(m) : id}</strong>
                <small>
                  {[
                    mixed && m ? `${m.thicknessMm} mm` : null,
                    m?.code,
                    list.erpCodes?.[id]
                      ? `1C: ${list.erpCodes[id]}`
                      : isErpDecor(id)
                        ? '1C dan, hali saqlanmagan'
                        : "1C bilan bog'lanmagan",
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </span>
              <button
                type="button"
                className="mgr-del"
                disabled={c.decors.length === 1}
                onClick={() => remove(id)}
                aria-label={`${m ? decorName(m) : id}: olib tashlash`}
              >
                Olib tashlash
              </button>
            </li>
          );
        })}
      </ul>
      {note && (
        <p className="mgr-note" role="status" data-testid="mgr-col-note">
          {note}
        </p>
      )}
      {finding && (
        <BoardFromErp
          list={list}
          thicknesses={thicknesses}
          onClose={() => setFinding(false)}
          onAdd={(board, warning) => {
            setFinding(false);
            const key = board.erpKey!;
            // the same 1C item is never added twice: its board here is taken
            const known =
              Object.entries(list.erpKeys ?? {}).find(
                ([id, k]) => k === key && candidatesOf(id),
              )?.[0] ?? (draft.materials.some((m) => m.erpKey === key) ? erpDecor(key) : undefined);
            const id = known ?? erpDecor(key);
            if (c.decors.includes(id)) return setNote("Bu plita ro'yxatda bor.");
            // a decor of this name is here already: it takes the 1C item instead of a second row
            const twin = known
              ? undefined
              : [...c.decors.map(material), ...candidates].find(
                  (m) => m && !isErpDecor(m.id) && sameBoard(named(m), board),
                );
            if (twin) {
              const linked = linkErp(list, twin.id, board.erpArticle!, key);
              edit(
                board.erpPrice === undefined || !board.erpSheet
                  ? linked
                  : {
                      ...linked,
                      boardSheets: {
                        ...linked.boardSheets,
                        [twin.id]: { price: board.erpPrice, ...board.erpSheet },
                      },
                    },
              );
              if (!c.decors.includes(twin.id)) c.setDecors([...c.decors, twin.id]);
              return setNote(
                [
                  `«${decorName(twin)}» bitta bo'lib qoldi: tanlangan 1C tovariga ulandi`,
                  warning,
                  '«Saqlash»ni bosing.',
                ]
                  .filter(Boolean)
                  .join('. '),
              );
            }
            c.setDecors([...c.decors, id], known ? undefined : [...draft.materials, board]);
            setNote([warning, '«Saqlash»ni bosing.'].filter(Boolean).join('. '));
          }}
        />
      )}
      <div className="mgr-col-add">
        {api && (
          <Button variant="primary" onClick={() => setFinding(true)} data-testid="mgr-col-erp">
            + 1C dan izlab qo&apos;shish
          </Button>
        )}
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
              {mixed ? ` · ${m.thicknessMm} mm` : ''}
            </option>
          ))}
        </select>
        <Button
          variant="secondary"
          disabled={!pick}
          onClick={() => {
            c.setDecors([...c.decors, pick]);
            setPick('');
          }}
          data-testid="mgr-col-decor-add"
        >
          + Qo&apos;shish
        </Button>
      </div>
    </div>
  );
}

function HardwareView({ c, list }: { c: Collection; list: PriceList }) {
  const swap = c.settings.hardware ?? {};
  const price = (id: string) => list.hardware[id];
  const showMoney = useMoney();
  return (
    <div data-testid="mgr-col-hardware" className="mgr-col-view">
      <p className="mgr-sub">
        Modellar Bazis faylidagi furnitura bilan chiqadi. Petlya va yo&apos;naltiruvchini boshqasiga
        almashtirsangiz, narx va saytdagi &quot;Mexanizmlar&quot; qadami shunga o&apos;tadi (soni
        o&apos;zgarmaydi).
      </p>
      <div className="mgr-table-wrap mgr-col-table">
        <table className="mgr-table">
          <thead>
            <tr>
              <th>Turi</th>
              <th>Bazis faylida</th>
              <th>Kolleksiyada ishlatiladi</th>
              {showMoney && <th>Narxi</th>}
            </tr>
          </thead>
          <tbody>
            {c.used.map((ref) => {
              const item = itemOf(ref)!;
              const now = swap[ref] ?? ref;
              const options = hardwareV1.items.filter(
                (i) => i.kind === item.kind && i.use !== 'production',
              );
              return (
                <tr key={ref} data-testid={`mgr-col-hw-${ref}`}>
                  <td>{KIND_LABEL[item.kind] ?? item.kind}</td>
                  <td>{itemName(ref)}</td>
                  <td>
                    {SWAPPABLE.includes(item.kind) ? (
                      <select
                        value={now}
                        onChange={(e) => {
                          const next = { ...swap };
                          if (e.target.value === ref) delete next[ref];
                          else next[ref] = e.target.value;
                          c.update({ hardware: Object.keys(next).length ? next : undefined });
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
                  {showMoney && (
                    <td className="mgr-col-price">
                      {price(now) !== undefined ? `${money(price(now)!)} so'm` : '—'}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ModelSizes({
  name,
  model,
  values,
  onChange,
}: {
  name: string;
  model: Template;
  values: Record<string, number[]>;
  /** undefined = back to the model's own list */
  onChange: (key: string, values: number[] | undefined) => void;
}) {
  const [typed, setTyped] = useState<Record<string, string>>({});
  return (
    <div className="mgr-col-rows" data-testid={`mgr-col-model-${model.templateId}`}>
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
            </span>
          </div>
        );
      })}
    </div>
  );
}
