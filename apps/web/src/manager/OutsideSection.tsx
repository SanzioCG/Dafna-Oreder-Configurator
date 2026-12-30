import { useState, type ReactNode } from 'react';
import { Button } from '../ui/Button';
import { money, type GoodsDraft } from './model';
import { useMoney } from './money';
import {
  Done,
  Families,
  Field,
  Modal,
  PhotoField,
  PriceField,
  freshKey,
  need,
  type CatalogProps,
} from './OutsideForms';
import { customerPrice, goodsFamilies } from './outside';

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

  return (
    <section className="mgr-section" data-testid="mgr-outside">
      <header className="mgr-section-head">
        <div>
          <h2>Tashqi tovarlar</h2>
          <p className="mgr-note">
            Mebel yonida sotiladigan tayyor tovarlar: stul, kreslo, lampa. «Saqlash»dan keyin
            konfiguratorda va B2B&apos;da rasmi bilan chiqadi. 1C&apos;da yo&apos;q furnitura
            «Furnitura»da, plita «Materiallar»da qo&apos;shiladi.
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
                meta={`${g.collections.join(', ')}${g.visible ? '' : ' · yashirin'}`}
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
  const [busy, setBusy] = useState(false);
  const put = (p: Partial<GoodsDraft>) => setG((x) => ({ ...x, ...p }));

  return (
    <Modal title={old ? 'Tovarni o‘zgartirish' : 'Yangi tayyor tovar'} onClose={onClose}>
      <div className="mgr-grid">
        <Field label="Nomi *">
          <input
            type="text"
            maxLength={80}
            value={g.name}
            onChange={(e) => put({ name: e.target.value })}
            data-testid="out-name"
          />
        </Field>
        <PriceField label="Tannarxi, so'm / dona" value={cost} onChange={setCost} />
      </div>
      {showMoney && cost > 0 && (
        <p className="mgr-note" data-testid="out-customer">
          Mijoz ko&apos;radi: {money(customerPrice(cost, list))} so&apos;m (foyda {list.markupPct}
          %).
        </p>
      )}
      <PhotoField
        value={g.photoUrl}
        onChange={(photoUrl) => put({ photoUrl })}
        onBusy={setBusy}
        uploadTexture={uploadTexture}
      />
      <Field label="Mijoz uchun ma'lumot">
        <input
          type="text"
          maxLength={400}
          value={g.info ?? ''}
          onChange={(e) => put({ info: e.target.value })}
        />
      </Field>
      <Families
        legend="Qaysi kolleksiya bilan taklif qilinsin? *"
        all={goodsFamilies()}
        value={g.collections}
        onChange={(collections) => put({ collections })}
      />
      <label className="mgr-inline">
        <input
          type="checkbox"
          checked={g.visible}
          onChange={(e) => put({ visible: e.target.checked })}
          data-testid="out-visible"
        />
        Sotuvda (mijozga ko&apos;rinadi)
      </label>
      <Done
        missing={need([g.name.trim() !== '', 'nomi'], [g.collections.length > 0, 'kolleksiya'])}
        busy={busy}
        onDone={() => {
          const item = {
            ...g,
            name: g.name.trim(),
            ...(g.id === undefined ? { erpPrice: cost } : {}),
          };
          setDraft({
            ...draft,
            goods: old ? goods.map((x, i) => (i === index ? item : x)) : [...goods, item],
          });
          if (item.id !== undefined && cost !== (list.hardware[item.id] ?? 0))
            edit({ ...list, hardware: { ...list.hardware, [item.id]: cost } });
          onClose();
        }}
      />
    </Modal>
  );
}
