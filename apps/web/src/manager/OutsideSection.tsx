import type { PriceList } from '@dafna/engine';
import { useState, type ReactNode } from 'react';
import { MAX_B2B_MARKUP, isMarkup } from '../b2b/limits';
import { Button } from '../ui/Button';
import { money, type GoodsDraft } from './model';
import { useMoney } from './money';
import {
  Done,
  Field,
  Modal,
  PhotoField,
  PriceField,
  freshKey,
  need,
  type CatalogProps,
} from './OutsideForms';
import { b2bPrice, sitePrice } from './outside';

/**
 * ADR-058 (user 2026-12-29): the finished things Dafna buys and sells next to its furniture (a
 * chair, a lamp), with their photo, cost and collections. A fitting that 1C does not have is
 * added on "Furnitura", a board on "Materiallar": each price is entered in one place.
 */
export function OutsideSection(props: CatalogProps) {
  const { list, edit, draft, setDraft } = props;
  const showMoney = useMoney();
  /** the form: of a new thing, or of one of the list */
  const [open, setOpen] = useState<{ index?: number } | null>(null);
  const goods = draft.goods ?? [];
  const setPrice = (g: GoodsDraft, i: number, v: number) =>
    g.id === undefined
      ? setDraft({ ...draft, goods: goods.map((x, j) => (j === i ? { ...x, erpPrice: v } : x)) })
      : edit({ ...list, hardware: { ...list.hardware, [g.id]: v } });

  const metaOf = (g: GoodsDraft) => {
    const cost = (g.id === undefined ? g.erpPrice : list.hardware[g.id]) ?? 0;
    const own = ownPct(g, list);
    return [
      g.collections.join(', ') || 'Hech bir kolleksiyada emas',
      showMoney && cost > 0
        ? `saytda ${money(sitePrice(cost, own ?? list.markupPct, list))} so'm${own === undefined ? '' : ` (o'z foizi ${own}%)`}`
        : null,
      g.visible ? null : 'sotuvda emas',
    ]
      .filter(Boolean)
      .join(' · ');
  };

  return (
    <section className="mgr-section" data-testid="mgr-outside">
      <header className="mgr-section-head">
        <div>
          <h2>Tashqi tovarlar</h2>
          <p className="mgr-note">
            Mebel yonida sotiladigan tayyor tovarlar (stul, kreslo, lampa) avval shu yerda
            yig&apos;iladi. Keyin «Kolleksiyalar»da kolleksiyani ochib, ro&apos;yxatdan
            qo&apos;shasiz: shunda konfiguratorda chiqadi. B2B&apos;da esa ro&apos;yxatdagi hammasi
            chiqadi.
          </p>
        </div>
        <Button variant="primary" onClick={() => setOpen({})} data-testid="out-add">
          + Tovar qo&apos;shish
        </Button>
      </header>

      <div className="mgr-card">
        {goods.length === 0 ? (
          <p className="mgr-sub">Hali tovar yo&apos;q.</p>
        ) : (
          <ul className="mgr-col-list mgr-out-list">
            {goods.map((g, i) => (
              <Row
                key={g.id ?? g.newKey}
                id={g.id ?? 'new'}
                photo={g.photoUrl}
                name={g.name}
                meta={metaOf(g)}
                fresh={g.id === undefined}
                onEdit={() => setOpen({ index: i })}
                onRemove={() => setDraft({ ...draft, goods: goods.filter((_, j) => j !== i) })}
              >
                <label className="mgr-inline">
                  <input
                    type="number"
                    min={0}
                    value={(g.id === undefined ? g.erpPrice : list.hardware[g.id]) || ''}
                    placeholder="Narxi"
                    readOnly={!showMoney}
                    onChange={(e) =>
                      setPrice(g, i, Math.max(0, Math.round(Number(e.target.value))))
                    }
                    aria-label={`${g.name}: narxi`}
                    data-testid={`out-price-${g.id ?? 'new'}`}
                  />
                  <span className="mgr-sub">so&apos;m / dona</span>
                </label>
              </Row>
            ))}
          </ul>
        )}
      </div>

      {open && <GoodsForm {...props} index={open.index} onClose={() => setOpen(null)} />}
    </section>
  );
}

/** the good's own %; undefined = the general ones count */
const ownPct = (g: GoodsDraft, list: PriceList) =>
  g.id === undefined ? g.markupPct : list.goodsMarkupPct?.[g.id];

function Row({
  id,
  photo,
  name,
  meta,
  fresh,
  onEdit,
  onRemove,
  children,
}: {
  id: string;
  photo?: string;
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
        <span className="mgr-out-photo" />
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
