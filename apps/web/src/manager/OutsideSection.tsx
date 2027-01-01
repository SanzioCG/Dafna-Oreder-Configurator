import type { PriceList } from '@dafna/engine';
import { Armchair, Layers, Wrench } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { MAX_B2B_MARKUP, isMarkup } from '../b2b/limits';
import { Button } from '../ui/Button';
import {
  FITTING_LABEL,
  KIND_LABEL,
  defaultSheet,
  draftRef,
  money,
  type CatalogDraft,
  type GoodsDraft,
} from './model';
import { useMoney } from './money';
import {
  BoardForm,
  Done,
  Field,
  FittingForm,
  Modal,
  PhotoField,
  PriceField,
  freshKey,
  need,
  unitOf,
  type CatalogProps,
} from './OutsideForms';
import { attachedTo, b2bPrice, forget, isOutside, sitePrice } from './outside';
import { usePriceMatch } from './PriceMatch';
import type { Part } from './realPrices';

type Group = 'board' | 'fitting' | 'goods';
const GROUPS: [Group, string, string, typeof Layers][] = [
  ['board', 'Plita', 'Mebel korpusi va fasadi uchun LDSP yoki MDF', Layers],
  ['fitting', 'Furnitura', 'Petlya, tutqich, oyoqcha, mexanizm, qulf va boshqalar', Wrench],
  ['goods', 'Tayyor tovar', 'Mebel yonida sotiladi: stul, kreslo, lampa', Armchair],
];

/** one line of the page: a board, a fitting or a finished good of the draft */
interface Item {
  group: Group;
  /** the fitting's own type ("handle") */
  type?: string;
  index: number;
  id?: string;
  key: string;
  name: string;
  typeName: string;
  photo?: string;
  /** a board without a photo shows its colour */
  color?: string;
  price: number;
  unit: string;
  collections: string[];
  visible: boolean;
}

function itemsOf(draft: CatalogDraft, list: PriceList): Item[] {
  const families = Object.entries(draft.collections ?? {});
  const shown = (x: { id?: string; erpArticle?: string }) =>
    isOutside(x, list) && !(x.id && draft.offList?.includes(x.id));
  return [
    ...draft.materials.flatMap((m, index): Item[] => {
      const ref = draftRef(m);
      if (!shown(m)) return [];
      return [
        {
          group: 'board',
          index,
          id: m.id,
          key: m.id ?? m.newKey ?? `m${index}`,
          name: m.name,
          typeName: `${KIND_LABEL[m.kind] ?? m.kind} ${m.thicknessMm} mm`,
          photo: m.id ? draft.textures?.[m.id]?.url : m.erpPicture,
          color: m.colorHex,
          price: (m.id ? list.boardSheets?.[m.id]?.price : m.erpPrice) ?? 0,
          unit: 'list',
          collections: families.filter(([, c]) => ref && c.decors?.includes(ref)).map(([f]) => f),
          visible: m.visible,
        },
      ];
    }),
    ...draft.hardware.flatMap((h, index): Item[] => {
      if (!shown(h)) return [];
      return [
        {
          group: 'fitting',
          type: h.kind,
          index,
          id: h.id,
          key: h.id ?? h.newKey ?? `h${index}`,
          name: `${h.brand} ${h.model}`,
          typeName: FITTING_LABEL[h.kind],
          photo: h.photoUrl,
          price: (h.id ? list.hardware[h.id] : h.erpPrice) ?? 0,
          unit: unitOf(h.kind),
          collections: attachedTo(draft.collections, draftRef(h) ?? ''),
          visible: h.visible,
        },
      ];
    }),
    ...(draft.goods ?? []).map((g, index): Item => ({
      group: 'goods',
      index,
      id: g.id,
      key: g.id ?? g.newKey ?? `g${index}`,
      name: g.name,
      typeName: 'Tayyor tovar',
      photo: g.photoUrl,
      price: (g.id ? list.hardware[g.id] : g.erpPrice) ?? 0,
      unit: 'dona',
      collections: g.collections,
      visible: g.visible,
    })),
  ];
}

/**
 * ADR-058 update 5 (founder 2027-01-01): everything 1C does not have - a board, a fitting, a
 * finished good - is added, priced and found here. A board or a fitting is the same entry that
 * "Materiallar" / "Furnitura" list; there its price is only shown.
 */
export function OutsideSection(
  props: CatalogProps & {
    /** opens a board's card on "Materiallar" (its key there) */
    onOpenBoard?: (key: string) => void;
  },
) {
  const { list, edit, draft, setDraft, onOpenBoard } = props;
  const showMoney = useMoney();
  /** the form: of a new thing (no index), or of one of the list; 'pick' = what is it? */
  const [open, setOpen] = useState<'pick' | { group: Group; index?: number } | null>(null);
  const [group, setGroup] = useState<Group | ''>('');
  const [type, setType] = useState('');
  const [query, setQuery] = useState('');
  const all = itemsOf(draft, list);
  const parts = all.flatMap((x): Part[] =>
    x.id && x.group !== 'goods'
      ? [{ id: x.id, kind: x.group === 'board' ? 'board' : 'hardware' }]
      : [],
  );
  const { badge } = usePriceMatch(list, edit, parts);
  const q = query.trim().toLowerCase();
  const items = all.filter(
    (x) =>
      (!group || x.group === group) &&
      (!type || x.type === type) &&
      (!q || `${x.name} ${x.typeName}`.toLowerCase().includes(q)),
  );
  const count = (g: Group) => all.filter((x) => x.group === g).length;
  const types = [...new Set(all.flatMap((x) => (x.type ? [x.type] : [])))];
  const filter = (g: Group | '') => {
    setGroup(g);
    setType('');
  };

  const setPrice = (x: Item, v: number) => {
    const { id, index } = x;
    const at = <T,>(xs: T[]) => xs.map((y, j) => (j === index ? { ...y, erpPrice: v } : y));
    if (id === undefined)
      setDraft({
        ...draft,
        ...(x.group === 'board'
          ? { materials: at(draft.materials) }
          : x.group === 'fitting'
            ? { hardware: at(draft.hardware) }
            : { goods: at(draft.goods ?? []) }),
      });
    else if (x.group === 'board')
      edit({
        ...list,
        boardSheets: {
          ...list.boardSheets,
          [id]: { ...(list.boardSheets?.[id] ?? defaultSheet(id)), price: v },
        },
      });
    else edit({ ...list, hardware: { ...list.hardware, [id]: v } });
  };
  /** one not saved yet leaves the list, and the collections with it */
  const drop = (x: Item) => {
    const rest = <T,>(xs: T[]) => xs.filter((_, j) => j !== x.index);
    if (x.group === 'goods') return setDraft({ ...draft, goods: rest(draft.goods ?? []) });
    const entry = x.group === 'board' ? draft.materials[x.index]! : draft.hardware[x.index]!;
    setDraft({
      ...draft,
      ...(x.group === 'board'
        ? { materials: rest(draft.materials) }
        : { hardware: rest(draft.hardware) }),
      collections: forget(draft.collections, draftRef(entry) ?? ''),
    });
  };
  const metaOf = (x: Item) => {
    const g = x.group === 'goods' ? draft.goods![x.index]! : undefined;
    const own = g && ownPct(g, list);
    return [
      x.typeName,
      x.collections.join(', ') || 'Hech bir kolleksiyada emas',
      g && showMoney && x.price > 0
        ? `saytda ${money(sitePrice(x.price, own ?? list.markupPct, list))} so'm${own === undefined ? '' : ` (o'z foizi ${own}%)`}`
        : null,
      !g && x.id === undefined && x.price <= 0 ? "saqlansa, sinov narxi qo'yiladi" : null,
      x.visible ? null : 'sotuvda emas',
    ]
      .filter(Boolean)
      .join(' · ');
  };
  const form = open !== null && open !== 'pick' ? open : null;

  return (
    <section className="mgr-section" data-testid="mgr-outside">
      <header className="mgr-section-head">
        <div>
          <h2>Tashqi tovarlar</h2>
          <p className="mgr-note">
            1C&apos;da yo&apos;q hamma narsa: mahalliy do&apos;kondan olingan yoki chetdan
            keltirilgan plita, furnitura va tayyor tovarlar. Narxi faqat shu yerda yoziladi. Keyin
            «Kolleksiyalar»da MODEST yoki boshqa kolleksiyani ochib, ro&apos;yxatdan qo&apos;shasiz.
          </p>
        </div>
        <Button
          variant="primary"
          onClick={() => setOpen(group ? { group } : 'pick')}
          data-testid="out-add"
        >
          + Qo&apos;shish
        </Button>
      </header>

      {all.length > 0 && (
        <div className="mgr-out-filter">
          <div className="mgr-inline" role="group" aria-label="Turi bo'yicha">
            <Button
              variant={group === '' ? 'primary' : 'secondary'}
              aria-pressed={group === ''}
              onClick={() => filter('')}
              data-testid="out-filter-all"
            >
              Hammasi {all.length}
            </Button>
            {GROUPS.map(([g, name]) => (
              <Button
                key={g}
                variant={group === g ? 'primary' : 'secondary'}
                aria-pressed={group === g}
                onClick={() => filter(g)}
                data-testid={`out-filter-${g}`}
              >
                {name} {count(g)}
              </Button>
            ))}
          </div>
          {group === 'fitting' && types.length > 1 && (
            <select
              value={type}
              onChange={(e) => setType(e.target.value)}
              aria-label="Furnitura turi"
              data-testid="out-filter-type"
            >
              <option value="">Hamma furnitura</option>
              {types.map((t) => (
                <option key={t} value={t}>
                  {FITTING_LABEL[t as keyof typeof FITTING_LABEL]}
                </option>
              ))}
            </select>
          )}
          <input
            type="search"
            value={query}
            placeholder="Nomi bo'yicha qidirish"
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Tashqi tovarlarni qidirish"
            data-testid="out-search"
          />
        </div>
      )}

      <div className="mgr-card">
        {items.length === 0 ? (
          <p className="mgr-sub" data-testid="out-empty">
            {all.length === 0 ? "Hali tovar yo'q." : "Bunday tovar yo'q."}
          </p>
        ) : (
          <ul className="mgr-col-list mgr-out-list">
            {items.map((x) => (
              <Row
                key={x.key}
                id={x.id ?? 'new'}
                photo={x.photo}
                color={x.color}
                name={x.name}
                meta={metaOf(x)}
                fresh={x.id === undefined}
                onEdit={() =>
                  x.group === 'board'
                    ? onOpenBoard?.(x.id ?? `new-${x.index}`)
                    : setOpen({ group: x.group, index: x.index })
                }
                onRemove={() => drop(x)}
              >
                <span className="mgr-out-price">
                  <label className="mgr-inline">
                    <input
                      type="number"
                      min={0}
                      value={x.price || ''}
                      placeholder="Narxi"
                      readOnly={!showMoney}
                      onChange={(e) => setPrice(x, Math.max(0, Math.round(Number(e.target.value))))}
                      aria-label={`${x.name}: narxi`}
                      data-testid={`out-price-${x.id ?? 'new'}`}
                    />
                    <span className="mgr-sub">so&apos;m / {x.unit}</span>
                  </label>
                  {x.id && x.group !== 'goods' && <small>{badge(x.id)}</small>}
                </span>
              </Row>
            ))}
          </ul>
        )}
      </div>

      {open === 'pick' && (
        <Modal title="Nima qo'shasiz?" onClose={() => setOpen(null)}>
          <div className="mgr-folder-grid">
            {GROUPS.map(([g, name, about, Icon]) => (
              <button
                key={g}
                type="button"
                className="mgr-folder-tile"
                onClick={() => setOpen({ group: g })}
                data-testid={`out-pick-${g}`}
              >
                <span className="mgr-folder-icon">
                  <Icon className="mgr-icon" aria-hidden />
                </span>
                <span className="mgr-folder-text">
                  <strong>{name}</strong>
                  <small>{about}</small>
                </span>
              </button>
            ))}
          </div>
        </Modal>
      )}
      {form?.group === 'board' && <BoardForm {...props} onClose={() => setOpen(null)} />}
      {form?.group === 'fitting' && (
        <FittingForm {...props} index={form.index} onClose={() => setOpen(null)} />
      )}
      {form?.group === 'goods' && (
        <GoodsForm {...props} index={form.index} onClose={() => setOpen(null)} />
      )}
    </section>
  );
}

/** the good's own %; undefined = the general ones count */
const ownPct = (g: GoodsDraft, list: PriceList) =>
  g.id === undefined ? g.markupPct : list.goodsMarkupPct?.[g.id];

function Row({
  id,
  photo,
  color,
  name,
  meta,
  fresh,
  onEdit,
  onRemove,
  children,
}: {
  id: string;
  photo?: string;
  color?: string;
  name: string;
  meta: string;
  /** not saved yet: it may still be taken out (a saved one is only hidden) */
  fresh: boolean;
  onEdit: () => void;
  onRemove: () => void;
  children: ReactNode;
}) {
  return (
    <li data-testid={`out-row-${id}`}>
      {photo ? (
        <img src={photo} alt="" className="mgr-out-photo" />
      ) : (
        <span className="mgr-out-photo" style={{ background: color }} />
      )}
      <span className="mgr-col-name">
        <strong>
          {name} {fresh && <b className="mgr-badge">saqlanmagan</b>}
        </strong>
        <small>{meta}</small>
      </span>
      {children}
      <button
        type="button"
        className="mgr-erp-find"
        onClick={onEdit}
        data-testid={`out-edit-${id}`}
      >
        O&apos;zgartirish
      </button>
      {fresh && (
        <button
          type="button"
          className="mgr-del"
          onClick={onRemove}
          aria-label={`${name}: olib tashlash`}
        >
          Olib tashlash
        </button>
      )}
    </li>
  );
}

function GoodsForm({
  list,
  edit,
  draft,
  setDraft,
  uploadTexture,
  index,
  onClose,
}: CatalogProps & { index?: number; onClose: () => void }) {
  const showMoney = useMoney();
  const goods = draft.goods ?? [];
  const old = index === undefined ? undefined : goods[index];
  const [g, setG] = useState<GoodsDraft>(
    old ?? { name: '', collections: [], visible: true, newKey: freshKey() },
  );
  const [cost, setCost] = useState(
    old?.id === undefined ? (old?.erpPrice ?? 0) : (list.hardware[old.id] ?? 0),
  );
  /** as typed; empty = the general % */
  const [pct, setPct] = useState(() => String((old && ownPct(old, list)) ?? ''));
  const own = pct.trim() === '' ? undefined : Number(pct);
  const okPct = own === undefined || isMarkup(own);
  const office = own ?? list.b2bMarkupPct;
  const [busy, setBusy] = useState(false);
  const put = (p: Partial<GoodsDraft>) => setG((x) => ({ ...x, ...p }));

  return (
    <Modal title={old ? 'Tovarni o‘zgartirish' : 'Yangi tayyor tovar'} onClose={onClose}>
      <Field label="Nomi *">
        <input
          type="text"
          maxLength={80}
          value={g.name}
          placeholder="Masalan: Ofis stuli CH-12"
          onChange={(e) => put({ name: e.target.value })}
          data-testid="out-name"
        />
      </Field>
      <div className="mgr-grid">
        <PriceField label="Tannarxi, so'm / dona" value={cost} onChange={setCost} />
        {showMoney && (
          <Field label="Foizi, %">
            <input
              type="number"
              min={0}
              max={MAX_B2B_MARKUP}
              step="any"
              value={pct}
              placeholder={`umumiy: ${list.markupPct}`}
              onChange={(e) => setPct(e.target.value)}
              data-testid="out-pct"
            />
          </Field>
        )}
      </div>
      {showMoney && (
        <div className="mgr-out-sum" data-testid="out-customer">
          <p>
            <span>Mijoz narxi, saytda</span>
            <strong>
              {cost > 0 && okPct
                ? `${money(sitePrice(cost, own ?? list.markupPct, list))} so'm`
                : '—'}
            </strong>
          </p>
          <p>
            <span>Mijoz narxi, B2B&apos;da</span>
            <strong>
              {cost > 0 && okPct && office !== undefined
                ? `${money(b2bPrice(cost, office))} so'm`
                : '—'}
            </strong>
          </p>
          <small>
            {own === undefined
              ? `Foiz bo'sh: «Foyda va narx»dagi umumiy foizlar ishlaydi (sayt ${list.markupPct}%, B2B ${list.b2bMarkupPct === undefined ? 'hali yozilmagan' : `${list.b2bMarkupPct}%`}).`
              : "Shu foiz bu tovar uchun saytda ham, B2B'da ham umumiy foiz o'rniga ishlaydi."}
          </small>
        </div>
      )}
      <PhotoField
        value={g.photoUrl}
        onChange={(photoUrl) => put({ photoUrl })}
        onBusy={setBusy}
        uploadTexture={uploadTexture}
      />
      <Field label="Mijoz uchun ma'lumot">
        <textarea
          rows={2}
          maxLength={400}
          value={g.info ?? ''}
          onChange={(e) => put({ info: e.target.value })}
        />
      </Field>
      <div className="mgr-inline">
        <button
          type="button"
          role="switch"
          className="mgr-switch"
          aria-checked={g.visible}
          aria-label="Sotuvda"
          onClick={() => put({ visible: !g.visible })}
          data-testid="out-visible"
        />
        <span>Sotuvda (o&apos;chirilsa, mijozga chiqmaydi)</span>
      </div>
      <Done
        missing={need([g.name.trim() !== '', 'nomi'], [okPct, `foiz (0-${MAX_B2B_MARKUP})`])}
        busy={busy}
        onDone={() => {
          const item = {
            ...g,
            name: g.name.trim(),
            ...(g.id === undefined ? { erpPrice: cost, markupPct: own } : {}),
          };
          setDraft({
            ...draft,
            goods: old ? goods.map((x, i) => (i === index ? item : x)) : [...goods, item],
          });
          if (
            item.id !== undefined &&
            (cost !== (list.hardware[item.id] ?? 0) || own !== ownPct(item, list))
          ) {
            const goodsMarkupPct = { ...list.goodsMarkupPct };
            if (own === undefined) delete goodsMarkupPct[item.id];
            else goodsMarkupPct[item.id] = own;
            edit({
              ...list,
              hardware: { ...list.hardware, [item.id]: cost },
              goodsMarkupPct,
            });
          }
          onClose();
        }}
      />
    </Modal>
  );
}
