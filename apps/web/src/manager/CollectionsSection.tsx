import {
  FAMILY_MODELS,
  FITTING_KINDS,
  attachedFittings,
  canReplace,
  isReplaceable,
  modelHardwareRefs,
  MAX_SIZE_VALUES,
  allMaterials,
  getMaterial,
  hardwareV1,
  decorThickness,
  isDecorBoard,
  ownDecors,
  ownValues,
  toMaterial,
  trialFitting,
  isTrialPrice,
  type CollectionSettings,
  type Material,
  type PriceList,
  type Template,
} from '@dafna/engine';
import {
  Armchair,
  ArrowLeft,
  Box,
  ChevronRight,
  Folder,
  Layers,
  Palette,
  Ruler,
  Wrench,
} from 'lucide-react';
import { useContext, useEffect, useState, type ReactNode } from 'react';
import { translate } from '../i18n/I18n';
import { Button } from '../ui/Button';
import { BoardFromErp } from './BoardFromErp';
import { ErpContext } from './erp';
import { linkErp } from './erpApply';
import { offeredModels, sameBoard } from './sameBoard';
import { itemName } from './outside';
import {
  FITTING_LABEL,
  draftRef,
  erpDecor,
  isErpDecor,
  money,
  type CatalogDraft,
  type GoodsDraft,
} from './model';
import { PRODUCTS, kindOf, type ProductId } from '../state/models';
import { TypedSizeContext } from './typedSize';

/** the size / count parameters a manager may change, in the site's order */
const SIZE_KEYS: [string, string, string][] = [
  ['width', 'Kenglik', 'mm'],
  ['depth', 'Chuqurlik', 'mm'],
  ['height', 'Balandlik', 'mm'],
  ['shelves', 'Polkalar soni', 'ta'],
  ['shelvesClosed', 'Eshik ortidagi polkalar', 'ta'],
  ['shelvesOpen', 'Ochiq qismdagi polkalar', 'ta'],
  ['drawers', 'Tortmalar soni', 'ta'],
];
/** what may be set for every model of a product type at once: the sizes, not the counts */
const TYPE_KEYS = SIZE_KEYS.filter(([, , unit]) => unit === 'mm');
const TYPE_NAME: Record<ProductId, string> = {
  wardrobe: 'Shkaflar',
  pedestal: 'Tumbalar',
  desk: 'Stollar',
};
/** the path's last step for a whole product type ("type:wardrobe"), not one model */
const TYPE_PATH = 'type:';
const typeOf = (step: string | undefined): ProductId | undefined =>
  PRODUCTS.find((k) => `${TYPE_PATH}${k}` === step);
const typeTitle = (kind: ProductId) => `Barcha ${TYPE_NAME[kind].toLowerCase()}`;

/** a size / count parameter the customer chooses from a list */
const sizeDef = (model: Template, key: string) =>
  model.parameters.find((p) => p.key === key && p.type === 'int' && p.customerValues);
/** why a typed value cannot be added, in the constructor's words; null = it can */
function refusal(text: string, min: number, max: number, unit: string): string | null {
  const v = Number(text);
  if (!Number.isInteger(v)) return 'Butun son yozing.';
  if (v >= min && v <= max) return null;
  const cm = unit === 'mm' && v * 10 >= min && v * 10 <= max;
  return `${min}–${max} ${unit} orasida bo'lsin.${cm ? ` ${v} sm = ${v * 10} mm.` : ''}`;
}
/** what a collection may replace, in this order */
const KIND_ORDER: readonly string[] = FITTING_KINDS;
const KIND_LABEL: Record<string, string> = {
  hinge: 'Petlya',
  hinge_plate: 'Petlya plankasi',
  slide: "Yo'naltiruvchi",
  handle: 'Tutqich',
  foot: 'Oyoqcha',
  hanger: 'Ilgich',
  rail: 'Shtanga',
  rail_holder: 'Shtanga tutqichi',
};
type Part = 'decors' | 'hardware' | 'goods' | 'sizes';
const PART_NAME: Record<Part, string> = {
  decors: 'Materiallar (ranglar)',
  hardware: 'Furnitura',
  goods: 'Tayyor tovarlar',
  sizes: "O'lchamlar",
};

/** ADR-058: what to keep in mind when an added fitting takes a drawn one's place */
const FIT_HINT: Partial<Record<string, string>> = {
  hinge: "o'rniga qo'yiladigani bilan bir xil turda bo'lsin (0 mm yoki 18 mm)",
  slide: "uzunligi modeldagi tortmaga mos bo'lsin",
  hanger: "uzunligi eskisinikidek bo'lsin, aks holda shkafga sig'masligi mumkin",
  handle: "teshiklari orasi eskisinikidek bo'lsin, aks holda teshik mos kelmaydi",
  foot: "balandligi eskisinikidek bo'lsin, aks holda mebel balandligi o'zgaradi",
};

const itemOf = (id: string) => hardwareV1.items.find((i) => i.id === id);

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
  const used = [...new Set(models.flatMap(modelHardwareRefs))]
    .filter((ref) => itemOf(ref)?.use !== 'production')
    // what may be replaced first, then the rest by kind
    .sort((a, b) => {
      const rank = (ref: string) => {
        const i = itemOf(ref)!;
        return isReplaceable(i) ? KIND_ORDER.indexOf(i.kind) : KIND_ORDER.length;
      };
      return rank(a) - rank(b) || itemOf(a)!.kind.localeCompare(itemOf(b)!.kind);
    });
  const sizesOf = (model: Template) => settings.sizes?.[model.templateId] ?? {};
  /** a model's list of one parameter as it is now */
  const valuesOf = (model: Template, key: string): number[] => {
    const def = sizeDef(model, key);
    return sizesOf(model)[key] ?? (def ? ownValues(def) : []);
  };
  /** new lists of one parameter, by model; undefined (or the model's own list) = no setting */
  const setValues = (key: string, lists: [Template, number[] | undefined][]) => {
    const sizes = { ...settings.sizes };
    for (const [model, values] of lists) {
      const mine = { ...sizes[model.templateId] };
      const own = ownValues(sizeDef(model, key)!);
      if (values && String(values) !== String(own)) mine[key] = values;
      else delete mine[key];
      if (Object.keys(mine).length) sizes[model.templateId] = mine;
      else delete sizes[model.templateId];
    }
    update({ sizes: Object.keys(sizes).length ? sizes : undefined });
  };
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
    valuesOf,
    setValues,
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
  // or [family, 'sizes', 'type:wardrobe'] (every cabinet of the collection at once)
  const [path, setPath] = useState<string[]>([]);
  const [family, part, modelId] = path as [string?, Part?, string?];

  const kind = typeOf(modelId);
  const crumbs = [
    'Kolleksiyalar',
    ...(family ? [family] : []),
    ...(part ? [PART_NAME[part]] : []),
    ...(modelId
      ? [
          kind
            ? typeTitle(kind)
            : (FAMILY_MODELS.find((m) => m.templateId === modelId)?.bazis!.names.uz ?? modelId),
        ]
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
  const attached = attachedFittings(c.settings).length;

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
          meta={`${c.used.length} ta${attached ? ` · ${attached} ta biriktirilgan` : ''}${swapped ? ` · ${swapped} ta almashtirilgan` : ''}`}
          changed={swapped + attached > 0}
          onOpen={() => go(['hardware'])}
        />
        <FolderTile
          id={`${family}-goods`}
          icon={<Armchair className="mgr-icon" aria-hidden />}
          name={PART_NAME.goods}
          meta={`${goodsIn(draft, family).length} ta tovar`}
          onOpen={() => go(['goods'])}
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
  if (part === 'hardware') return <HardwareView family={family} c={c} list={list} draft={draft} />;
  if (part === 'goods')
    return <GoodsView family={family} list={list} draft={draft} setDraft={setDraft} />;

  const kind = typeOf(modelId);
  if (kind) return <TypeSizes c={c} kind={kind} />;
  const model = c.models.find((m) => m.templateId === modelId);
  if (!model)
    return (
      <>
        <p className="mgr-sub">
          Mijoz faqat shu yerda belgilangan o&apos;lchamlardan tanlaydi. Bitta modelni oching yoki
          bir turdagi hammasini birdan belgilang.
        </p>
        {PRODUCTS.map((k) => {
          const models = c.models.filter((m) => kindOf(m) === k);
          if (models.length === 0) return null;
          return (
            <section className="mgr-col-type" key={k} data-testid={`mgr-col-type-${k}`}>
              <h3>{TYPE_NAME[k]}</h3>
              <div className="mgr-folder-grid">
                {models.length > 1 && (
                  <FolderTile
                    id={`${family}-sizes-${k}`}
                    icon={<Layers className="mgr-icon" aria-hidden />}
                    name={typeTitle(k)}
                    meta={`${models.length} ta modelga birdan`}
                    onOpen={() => go(['sizes', `${TYPE_PATH}${k}`])}
                  />
                )}
                {models.map((m) => (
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
            </section>
          );
        })}
      </>
    );
  return (
    <>
      <p className="mgr-sub" data-testid={`mgr-col-count-${model.templateId}`}>
        {c.countOf(model)} ta o&apos;lcham. Chegara — konstruksiya ko&apos;taradigan eng kichik va
        eng katta qiymat (texnolog tasdiqlaydi).
      </p>
      <ModelSizes c={c} model={model} />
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
    const id = draftRef(m);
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
      // one typed by hand was gathered on "Materiallar": it stays there
      used ? undefined : draft.materials.filter((m) => m.id || m.newKey || draftRef(m) !== id),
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
    // founder 2026-12-30: not one taken off "Materiallar"
    .filter((m) => !draft.offList?.includes(m.id))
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
                        : id.startsWith('new:')
                          ? 'hali saqlanmagan'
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

/** an added fitting, as the collection's list shows it */
interface AddedFitting {
  id: string;
  kind: string;
  name: string;
  photoUrl?: string;
  /** undefined = none */
  price?: number;
  trial: boolean;
  saved: boolean;
}

/**
 * ADR-058 update 4 (founder 2027-01-01: fittings are attached as the boards are): the drawn
 * fittings are the collection's base; the added ones are attached from the "Furnitura" list, any
 * number of a type, and the office marks which one stands in a drawn one's place.
 */
function HardwareView({
  family,
  c,
  list,
  draft,
}: {
  family: string;
  c: Collection;
  list: PriceList;
  draft: CatalogDraft;
}) {
  const [pick, setPick] = useState('');
  const added: AddedFitting[] = draft.hardware.flatMap((h) => {
    const id = draftRef(h);
    if (!id) return [];
    const saved = h.id !== undefined;
    // one not saved yet gets its trial price from the server, unless 1C is asked for it
    const willTry = !saved && !h.erpPrice && !h.erpArticle;
    const price = (saved ? list.hardware[id] : willTry ? trialFitting(h.kind) : h.erpPrice) || 0;
    return [
      {
        id,
        kind: h.kind,
        name: `${h.brand} ${h.model}`,
        photoUrl: h.photoUrl,
        price: price > 0 ? price : undefined,
        trial: willTry || isTrialPrice(id, price, list),
        saved,
      },
    ];
  });
  const byId = (id: string) => added.find((h) => h.id === id);
  const swap = c.settings.hardware ?? {};
  const attached = attachedFittings(c.settings);
  const rest = added.filter(
    (h) =>
      !attached.includes(h.id) && draft.hardware.some((x) => draftRef(x) === h.id && x.visible),
  );
  const slots = (kind: string) =>
    c.used.filter((ref) => itemOf(ref)!.kind === kind && isReplaceable(itemOf(ref)!));
  const save = (fittings: string[], hardware: Record<string, string>) =>
    c.update({
      fittings: fittings.length ? fittings : undefined,
      hardware: Object.keys(hardware).length ? hardware : undefined,
    });
  /** what stands in the place of a drawn one; the drawn one itself = as in the file */
  const use = (ref: string, id: string) => {
    const next = { ...swap };
    if (id === ref) delete next[ref];
    else next[ref] = id;
    save(attached, next);
  };
  const priceText = (h: AddedFitting | undefined, id: string) => {
    const price = h ? h.price : list.hardware[id];
    return price ? `${money(price)} so'm` : undefined;
  };
  const kinds = FITTING_KINDS.filter((k) => rest.some((h) => h.kind === k));

  return (
    <div data-testid="mgr-col-hardware" className="mgr-col-view">
      <p className="mgr-sub">
        Yangi furnitura avval ro&apos;yxatga qo&apos;shiladi: 1C&apos;da bori «Furnitura»da,
        yo&apos;g&apos;i «Tashqi tovarlar»da. Keyin shu yerda kolleksiyaga biriktiriladi. Bir turdan
        bir nechtasini biriktirish mumkin, lekin mebelda bittasi ishlatiladi: uni siz belgilaysiz,
        mijoz tanlamaydi.
      </p>

      <h3>Biriktirilgan furnitura</h3>
      {attached.length === 0 ? (
        <p className="mgr-note" data-testid="mgr-col-fit-none">
          Hali hech narsa biriktirilmagan. Modellar Bazis faylidagi furnitura bilan chiqadi.
        </p>
      ) : (
        <ul className="mgr-col-list mgr-out-list">
          {attached.map((id) => {
            const h = byId(id);
            const name = h?.name ?? itemName(id);
            const places = h ? slots(h.kind) : [];
            const inUse = places.filter((ref) => swap[ref] === id);
            return (
              <li key={id} data-testid={`mgr-col-fit-${id}`}>
                {h?.photoUrl ? (
                  <img src={h.photoUrl} alt="" className="mgr-out-photo" />
                ) : (
                  <span className="mgr-out-photo" />
                )}
                <span className="mgr-col-name">
                  <strong>{name}</strong>
                  <small>
                    {[
                      h && FITTING_LABEL[h.kind as keyof typeof FITTING_LABEL],
                      priceText(h, id) ?? "narxi yo'q",
                      h && !h.saved && 'hali saqlanmagan',
                    ]
                      .filter(Boolean)
                      .join(' · ')}{' '}
                    {h?.trial && <b className="mgr-badge warn">sinov</b>}
                  </small>
                  {places.length === 0 ? (
                    <small>
                      <span className="mgr-warn-text" data-testid={`mgr-col-fit-noplace-${id}`}>
                        {family} modellarida bunday furnitura turadigan joy yo&apos;q. Model
                        o&apos;zgartirilmaguncha konfiguratorda chiqmaydi va narxga
                        qo&apos;shilmaydi.
                      </span>
                    </small>
                  ) : inUse.length > 0 ? (
                    <small>
                      <b className="mgr-yes" data-testid={`mgr-col-fit-used-${id}`}>
                        Ishlatiladi: {inUse.map((ref) => `${itemName(ref)} o'rniga`).join(', ')}
                      </b>
                    </small>
                  ) : (
                    <small>Hozir ishlatilmaydi.</small>
                  )}
                </span>
                <span className="mgr-inline">
                  {places
                    .filter((ref) => swap[ref] !== id)
                    .map((ref) => (
                      <Button
                        key={ref}
                        variant="secondary"
                        onClick={() => use(ref, id)}
                        data-testid={`mgr-col-fit-use-${id}-${ref}`}
                      >
                        {places.length > 1 ? `${itemName(ref)} o'rniga ishlatish` : 'Ishlatish'}
                      </Button>
                    ))}
                  <button
                    type="button"
                    className="mgr-del"
                    onClick={() =>
                      save(
                        attached.filter((x) => x !== id),
                        Object.fromEntries(Object.entries(swap).filter(([, to]) => to !== id)),
                      )
                    }
                    aria-label={`${name}: ${family}dan olib tashlash`}
                  >
                    Olib tashlash
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {rest.length > 0 ? (
        <div className="mgr-col-add">
          <select
            value={pick}
            onChange={(e) => setPick(e.target.value)}
            aria-label="Qo'shiladigan furnitura"
            data-testid="mgr-col-fit-pick"
          >
            <option value="">Furnitura tanlang…</option>
            {kinds.map((k) => (
              <optgroup key={k} label={FITTING_LABEL[k]}>
                {rest
                  .filter((h) => h.kind === k)
                  .map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
          <Button
            variant="secondary"
            disabled={!pick}
            onClick={() => {
              save([...attached, pick], swap);
              setPick('');
            }}
            data-testid="mgr-col-fit-add"
          >
            + Qo&apos;shish
          </Button>
        </div>
      ) : (
        <p className="mgr-note" data-testid="mgr-col-fit-empty">
          {added.length === 0
            ? "Ro'yxatda hali yangi furnitura yo'q. 1C'da borini «Furnitura»da, yo'g'ini «Tashqi tovarlar»da qo'shing."
            : "Qo'shilgan furnituraning hammasi biriktirilgan."}
        </p>
      )}

      <h3>Mebelda ishlatiladigan furnitura</h3>
      <p className="mgr-sub">
        Kolleksiyaning asosi Bazis faylidagi furnitura. Boshqasi belgilansa, narx va saytdagi
        «Mexanizmlar» qadami shunga o&apos;tadi, soni o&apos;zgarmaydi. 3D&apos;da avvalgisi
        chizilgan holda qoladi.
      </p>
      <div className="mgr-table-wrap mgr-col-table">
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
            {c.used.map((ref) => {
              const item = itemOf(ref)!;
              const now = swap[ref] ?? ref;
              const options = [
                ...hardwareV1.items
                  .filter((i) => canReplace(item, i) && !i.id.startsWith('x_'))
                  .map((i) => ({ id: i.id, name: itemName(i.id) })),
                ...attached.flatMap((id) => {
                  const h = byId(id);
                  return h?.kind === item.kind ? [{ id, name: h.name }] : [];
                }),
              ];
              return (
                <tr key={ref} data-testid={`mgr-col-hw-${ref}`}>
                  <td>{KIND_LABEL[item.kind] ?? item.kind}</td>
                  <td>{itemName(ref)}</td>
                  <td>
                    {isReplaceable(item) && options.length > 1 ? (
                      <select
                        value={now}
                        onChange={(e) => use(ref, e.target.value)}
                        aria-label={`${itemName(ref)}: kolleksiyada`}
                        data-testid={`mgr-col-hw-pick-${ref}`}
                      >
                        {options.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="mgr-sub">faylidagidek</span>
                    )}
                    {now !== ref && FIT_HINT[item.kind] && (
                      <small
                        className="mgr-sub mgr-col-hint"
                        data-testid={`mgr-col-hw-hint-${ref}`}
                      >
                        Tekshiring: {FIT_HINT[item.kind]}.
                      </small>
                    )}
                  </td>
                  <td className="mgr-col-price">{priceText(byId(now), now) ?? '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const goodsIn = (draft: CatalogDraft, family: string) =>
  (draft.goods ?? []).filter((g) => g.collections.includes(family));

/**
 * ADR-058 (user 2026-12-30): the finished goods are gathered on "Tashqi tovarlar"; here they are
 * put next to the collection's furniture, or taken away from it. The list keeps them either way.
 */
function GoodsView({
  family,
  list,
  draft,
  setDraft,
}: {
  family: string;
  list: PriceList;
  draft: CatalogDraft;
  setDraft: (d: CatalogDraft) => void;
}) {
  const goods = draft.goods ?? [];
  const here = goodsIn(draft, family);
  const others = goods.filter((g) => !here.includes(g));
  const put = (g: GoodsDraft, inside: boolean) =>
    setDraft({
      ...draft,
      goods: goods.map((x) =>
        x === g
          ? {
              ...g,
              collections: inside
                ? [...g.collections, family]
                : g.collections.filter((f) => f !== family),
            }
          : x,
      ),
    });
  const row = (g: GoodsDraft, inside: boolean) => {
    const cost = g.id === undefined ? g.erpPrice : list.hardware[g.id];
    return (
      <li key={g.id ?? g.newKey} data-testid={`mgr-col-goods-${g.id ?? 'new'}`}>
        {g.photoUrl ? (
          <img src={g.photoUrl} alt="" className="mgr-out-photo" />
        ) : (
          <span className="mgr-out-photo" />
        )}
        <span className="mgr-col-name">
          <strong>{g.name}</strong>
          <small>
            {[
              cost ? `tannarxi ${money(cost)} so'm` : 'narxi yozilmagan',
              g.visible ? null : 'sotuvda emas, mijozga chiqmaydi',
              g.id === undefined ? 'hali saqlanmagan' : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </small>
        </span>
        {inside ? (
          <button
            type="button"
            className="mgr-del"
            onClick={() => put(g, false)}
            aria-label={`${g.name}: ${family}dan olib tashlash`}
          >
            Olib tashlash
          </button>
        ) : (
          <Button
            variant="secondary"
            onClick={() => put(g, true)}
            data-testid={`mgr-col-goods-add-${g.id ?? 'new'}`}
          >
            + Qo&apos;shish
          </Button>
        )}
      </li>
    );
  };
  return (
    <div data-testid="mgr-col-goods" className="mgr-col-view">
      <p className="mgr-sub">
        Mijoz {family} mebelini tanlaganda yonida taklif qilinadigan tovarlar. Olib tashlansa ham
        «Tashqi tovarlar» ro&apos;yxatida qoladi.
      </p>
      {here.length > 0 ? (
        <ul className="mgr-col-list">{here.map((g) => row(g, true))}</ul>
      ) : (
        <p className="mgr-note">Bu kolleksiyada hali tovar yo&apos;q.</p>
      )}
      <h3>Ro&apos;yxatdan qo&apos;shish</h3>
      {others.length > 0 ? (
        <ul className="mgr-col-list">{others.map((g) => row(g, false))}</ul>
      ) : (
        <p className="mgr-note" data-testid="mgr-col-goods-none">
          {goods.length === 0
            ? "Ro'yxat bo'sh. Avval «Tashqi tovarlar» sahifasida tovar qo'shing."
            : "Ro'yxatdagi hamma tovar shu kolleksiyada bor."}
        </p>
      )}
    </div>
  );
}

/** one model's lists: a row of chips per size / count */
function ModelSizes({ c, model }: { c: Collection; model: Template }) {
  const name = model.bazis!.names.uz ?? model.templateId;
  return (
    <div className="mgr-col-rows" data-testid={`mgr-col-model-${model.templateId}`}>
      {SIZE_KEYS.map(([key, label, unit]) => {
        const def = sizeDef(model, key);
        if (!def) return null;
        const now = c.valuesOf(model, key);
        const fixed = def.min === def.max;
        return (
          <SizeRow
            key={key}
            id={`${model.templateId}-${key}`}
            name={name}
            label={label}
            unit={unit}
            min={def.min!}
            max={def.max!}
            step={def.step}
            chips={now.map((v) => ({ value: v, removable: !fixed && now.length > 1 }))}
            full={now.length >= MAX_SIZE_VALUES}
            changed={c.sizesOf(model)[key] !== undefined}
            onAdd={(v) => c.setValues(key, [[model, sorted([...now, v])]])}
            onRemove={(v) => c.setValues(key, [[model, now.filter((x) => x !== v)]])}
            onReset={() => c.setValues(key, [[model, undefined]])}
          />
        );
      })}
    </div>
  );
}

const sorted = (values: number[]) => [...values].sort((a, b) => a - b);

/**
 * User 2026-12-23: the constructors set the sizes by product type too - one list for every
 * cabinet (desk, pedestal) of the collection. A value goes only to the models whose construction
 * takes it; the ones that do not are named, and a chip says how many models have it.
 */
function TypeSizes({ c, kind }: { c: Collection; kind: ProductId }) {
  const [note, setNote] = useState<string | null>(null);
  const models = c.models.filter((m) => kindOf(m) === kind);
  const nameOf = (m: Template) => m.bazis!.names.uz ?? m.templateId;
  const names = (list: Template[]) => list.map(nameOf).join(', ');
  return (
    <>
      <p className="mgr-sub">
        {models.length} ta model: {names(models)}. O&apos;lcham faqat konstruksiyasi
        ko&apos;taradigan modellarga qo&apos;shiladi. &quot;2/5&quot; — 5 modeldan 2 tasida bor;
        bossangiz, qolganlariga ham qo&apos;shiladi.
      </p>
      <div className="mgr-col-rows" data-testid={`mgr-col-model-${kind}`}>
        {TYPE_KEYS.map(([key, label, unit]) => {
          const sized = models.filter((m) => sizeDef(m, key));
          if (sized.length === 0) return null;
          const range = (m: Template) => sizeDef(m, key)!;
          const holders = (v: number) => sized.filter((m) => c.valuesOf(m, key).includes(v));
          const all = sorted([...new Set(sized.flatMap((m) => c.valuesOf(m, key)))]);
          const add = (v: number) => {
            const missing = sized.filter((m) => !c.valuesOf(m, key).includes(v));
            const fits = missing.filter((m) => v >= range(m).min! && v <= range(m).max!);
            const takes = fits.filter((m) => c.valuesOf(m, key).length < MAX_SIZE_VALUES);
            c.setValues(
              key,
              takes.map((m) => [m, sorted([...c.valuesOf(m, key), v])]),
            );
            const out = missing.filter((m) => !fits.includes(m));
            const full = fits.filter((m) => !takes.includes(m));
            setNote(
              [
                `${label} ${v} mm: ${takes.length} ta modelga qo'shildi.`,
                out.length > 0 &&
                  `Konstruksiyasi ko'tarmaydi: ${out
                    .map((m) => `${nameOf(m)} (${range(m).min}–${range(m).max})`)
                    .join(', ')}.`,
                full.length > 0 && `Ro'yxati to'lgan: ${names(full)}.`,
              ]
                .filter(Boolean)
                .join(' '),
            );
          };
          const remove = (v: number) => {
            const last = holders(v).filter((m) => c.valuesOf(m, key).length === 1);
            const from = holders(v).filter((m) => !last.includes(m));
            c.setValues(
              key,
              from.map((m) => [m, c.valuesOf(m, key).filter((x) => x !== v)]),
            );
            setNote(
              [
                `${label} ${v} mm: ${from.length} ta modeldan olindi.`,
                last.length > 0 && `Yagona o'lchami bo'lgani uchun qoldi: ${names(last)}.`,
              ]
                .filter(Boolean)
                .join(' '),
            );
          };
          const min = Math.min(...sized.map((m) => range(m).min!));
          const max = Math.max(...sized.map((m) => range(m).max!));
          return (
            <SizeRow
              key={key}
              id={`${kind}-${key}`}
              name={typeTitle(kind)}
              label={label}
              unit={unit}
              min={min}
              max={max}
              step={range(sized[0]!).step}
              chips={all.map((v) => {
                const have = holders(v);
                const rest = sized.filter(
                  (m) =>
                    !have.includes(m) &&
                    v >= range(m).min! &&
                    v <= range(m).max! &&
                    c.valuesOf(m, key).length < MAX_SIZE_VALUES,
                );
                return {
                  value: v,
                  removable: have.some((m) => c.valuesOf(m, key).length > 1),
                  share: have.length < sized.length ? `${have.length}/${sized.length}` : undefined,
                  title: have.length < sized.length ? names(have) : undefined,
                  spread: rest.length > 0,
                };
              })}
              changed={sized.some((m) => c.sizesOf(m)[key] !== undefined)}
              onAdd={add}
              onRemove={remove}
              onReset={() => {
                c.setValues(
                  key,
                  sized.map((m) => [m, undefined]),
                );
                setNote(null);
              }}
            />
          );
        })}
      </div>
      {note && (
        <p className="mgr-note" role="status" data-testid="mgr-col-type-note">
          {note}
        </p>
      )}
    </>
  );
}

interface SizeChip {
  value: number;
  removable: boolean;
  /** "2/5": how many of the type's models have it; none = all */
  share?: string;
  title?: string;
  /** a model without it could take it: the chip adds it there */
  spread?: boolean;
}

/** "Kenglik · chegara 500–1000 mm": the values sold as chips, a field to add one */
function SizeRow({
  id,
  name,
  label,
  unit,
  min,
  max,
  step,
  chips,
  full,
  changed,
  onAdd,
  onRemove,
  onReset,
}: {
  id: string;
  name: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  step?: number;
  chips: SizeChip[];
  /** the list holds as many values as the server keeps */
  full?: boolean;
  changed: boolean;
  onAdd: (v: number) => void;
  onRemove: (v: number) => void;
  onReset: () => void;
}) {
  const [typed, setTyped] = useState('');
  const fixed = min === max;
  const known = chips.find((x) => String(x.value) === typed);
  const why =
    typed === ''
      ? null
      : full
        ? `Ko'pi bilan ${MAX_SIZE_VALUES} ta qiymat.`
        : (refusal(typed, min, max, unit) ??
          (known && !known.spread ? "Bu qiymat ro'yxatda bor." : null));
  const add = () => {
    if (typed === '' || why) return;
    onAdd(Number(typed));
    setTyped('');
  };
  // leaving the field adds what was typed ("Saqlash" pressed without "+"); a value that cannot be
  // added stays with its reason and the page does not save
  const leave = () => {
    if (known && !known.spread) setTyped('');
    else add();
  };
  const report = useContext(TypedSizeContext);
  useEffect(() => {
    report(id, typed === '' ? null : { what: `${label} ${typed}`, why });
    return () => report(id, null);
  }, [report, id, label, typed, why]);
  return (
    <div className="mgr-col-row" data-testid={`mgr-col-size-${id}`}>
      <span className="mgr-col-label">
        {label}
        <small>{fixed ? `faqat ${min} ${unit}` : `chegara ${min}–${max} ${unit}`}</small>
      </span>
      <span className="mgr-col-chips">
        {chips.map(({ value: v, removable, share, title, spread }) => (
          <span className="mgr-col-chip" key={v} title={title}>
            {spread ? (
              <button
                type="button"
                className="mgr-col-chip-share"
                onClick={() => onAdd(v)}
                aria-label={`${name}: ${label} ${v} qolgan modellarga ham`}
              >
                {v} <small>{share}</small>
              </button>
            ) : (
              <>
                {v}
                {share && <small> {share}</small>}
              </>
            )}
            {removable && (
              <button
                type="button"
                onClick={() => onRemove(v)}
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
              min={min}
              max={max}
              step={step ?? 1}
              value={typed}
              placeholder={unit === 'mm' ? 'mm' : 'soni'}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && add()}
              onBlur={leave}
              aria-label={`${name}: ${label} qo'shish`}
              aria-invalid={why !== null || undefined}
              data-testid={`mgr-col-size-input-${id}`}
            />
            <Button
              variant="secondary"
              disabled={typed === '' || why !== null}
              onClick={add}
              data-testid={`mgr-col-size-add-${id}`}
            >
              +
            </Button>
            {changed && (
              <button type="button" className="mgr-link" onClick={onReset}>
                asl ro&apos;yxat
              </button>
            )}
          </span>
        )}
        {why && (
          <small className="mgr-col-why" role="alert" data-testid={`mgr-col-size-why-${id}`}>
            {why}
          </small>
        )}
      </span>
    </div>
  );
}
