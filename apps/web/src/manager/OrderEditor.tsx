import { allMaterials, collectionDecors, currentTemplate, getMaterial } from '@dafna/engine';
import { useEffect, useRef, useState } from 'react';
import { translate } from '../i18n/I18n';
import { MAX_QUANTITY } from '../lead/api';
import { optionsOf } from '../state/models';
import { Button } from '../ui/Button';
import {
  editOrder,
  orderError,
  orderPrice,
  previewEdit,
  type EditPreview,
  type OrderRow,
} from './ordersApi';
import { useMoney } from './money';

/** the rows of a collection model's choices, in the site's order ("Joy", then "Rang") */
const ROWS: [key: string, label: string][] = [
  ['width', 'Kenglik, mm'],
  ['depth', 'Chuqurlik, mm'],
  ['height', 'Balandlik, mm'],
  ['shelves', 'Polkalar soni'],
  ['drawers', 'Tortmalar soni'],
];

/** a decor's catalog name, never translated (founder: material names stay as Dafna writes them) */
const decorName = (id: string) => {
  const m = getMaterial(allMaterials, id);
  return m ? translate('uz', m.decorName) : id;
};

/**
 * ADR-026 update: the office changes the product as agreed with the customer on the phone - a
 * collection model's sizes, shelves / drawers, decor and count, only what the site sells. The
 * server checks it like a new application, prices the whole order again and keeps what the
 * customer sent; the workshop's files follow the change.
 */
export function OrderEditor({
  order,
  fetchImpl,
  onSaved,
  onCancel,
}: {
  order: OrderRow & { choice: NonNullable<OrderRow['choice']> };
  fetchImpl?: typeof fetch;
  onSaved: (o: OrderRow) => void;
  onCancel: () => void;
}) {
  const showMoney = useMoney();
  const template = currentTemplate(order.choice.templateId);
  const [values, setValues] = useState(order.choice.values);
  const [quantity, setQuantity] = useState(order.quantity);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** the new price and size the server computes before the save (null = not asked yet) */
  const [preview, setPreview] = useState<EditPreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const asked = useRef(0);

  const changed =
    quantity !== order.quantity ||
    Object.keys(values).some((k) => values[k] !== order.choice.values[k]);

  // the office tells the customer the new price on the phone before saving: asked once the
  // choices settle (300 ms), the latest answer wins
  useEffect(() => {
    setPreview(null);
    setPreviewError(null);
    if (!changed) return;
    const n = ++asked.current;
    const timer = setTimeout(() => {
      void previewEdit(order, { values, quantity }, fetchImpl).then((r) => {
        if (n !== asked.current) return;
        if (r.ok) setPreview(r.value);
        else setPreviewError(orderError(r.code));
      });
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- order / fetchImpl are fixed while open
  }, [values, quantity, changed]);

  if (!template) return null;
  const set = (key: string, v: number | string) => {
    setValues((prev) => ({ ...prev, [key]: v }));
    setError(null);
  };
  // the stored value stays choosable even when the site no longer sells it
  const withCurrent = <T,>(list: T[], current: T) =>
    list.includes(current) ? list : [current, ...list];

  const save = async () => {
    setBusy(true);
    setError(null);
    const r = await editOrder(order, { values, quantity }, fetchImpl);
    setBusy(false);
    if (!r.ok) return setError(orderError(r.code));
    onSaved(r.value);
  };

  return (
    <div className="mgr-card mgr-order-edit" data-testid="order-edit">
      <strong>Mahsulotni o&apos;zgartirish</strong>
      <p className="mgr-note">
        Mijoz bilan telefonda kelishilganini tanlang. Narx qayta hisoblanadi, sex fayllari yangi
        holatda boradi; mijoz yuborgani saqlanib qoladi.
      </p>
      <div className="mgr-grid">
        {ROWS.map(([key, label]) => {
          if (!(key in values)) return null;
          const current = Number(values[key]);
          const options = withCurrent(optionsOf(template, key), Number(order.choice.values[key]));
          return (
            <label className="mgr-field" key={key}>
              <span>{label}</span>
              <select
                value={current}
                onChange={(e) => set(key, Number(e.target.value))}
                data-testid={`order-edit-${key}`}
              >
                {options.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          );
        })}
        {'decor' in values && (
          <label className="mgr-field">
            <span>Rang</span>
            <select
              value={String(values.decor)}
              onChange={(e) => set('decor', e.target.value)}
              data-testid="order-edit-decor"
            >
              {withCurrent(
                collectionDecors(template, allMaterials),
                String(order.choice.values.decor),
              ).map((id) => (
                <option key={id} value={id}>
                  {decorName(id)}
                </option>
              ))}
            </select>
          </label>
        )}
        {/* ADR-042: the electric desk's steel frame */}
        {'frameColor' in values && (
          <label className="mgr-field">
            <span>Karkas rangi</span>
            <select
              value={String(values.frameColor)}
              onChange={(e) => set('frameColor', e.target.value)}
              data-testid="order-edit-frameColor"
            >
              {withCurrent(
                (template.parameters.find((p) => p.key === 'frameColor')?.options ?? []).map(
                  String,
                ),
                String(order.choice.values.frameColor),
              ).map((id) => (
                <option key={id} value={id}>
                  {decorName(id)}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="mgr-field">
          <span>Soni</span>
          <select
            value={quantity}
            onChange={(e) => {
              setQuantity(Number(e.target.value));
              setError(null);
            }}
            data-testid="order-edit-quantity"
          >
            {Array.from({ length: MAX_QUANTITY }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>
      {changed && (
        <dl className="mgr-facts mgr-order-edit-preview" data-testid="order-edit-preview">
          {/* ADR-031: the prices only for those who see money */}
          {showMoney && (
            <>
              <div>
                <dt>Hozirgi narx</dt>
                <dd>{orderPrice(order) ?? '—'}</dd>
              </div>
              <div>
                <dt>Yangi narx</dt>
                <dd data-testid="order-edit-new-price">
                  {preview
                    ? (orderPrice(preview) ?? 'hisoblanmadi')
                    : previewError
                      ? '—'
                      : 'hisoblanmoqda…'}
                </dd>
              </div>
            </>
          )}
          {preview && (
            <div>
              <dt>Yangi o&apos;lcham, mm</dt>
              <dd>{preview.sizeMm}</dd>
            </div>
          )}
        </dl>
      )}
      {(error ?? previewError) && (
        <p className="mgr-error" role="alert">
          {error ?? previewError}
        </p>
      )}
      <div className="mgr-order-edit-actions">
        <Button variant="text" onClick={onCancel} disabled={busy}>
          Bekor qilish
        </Button>
        <Button
          variant="primary"
          onClick={() => void save()}
          disabled={busy || !changed || previewError !== null}
          data-testid="order-edit-save"
        >
          {busy ? 'Saqlanmoqda…' : "O'zgarishni saqlash"}
        </Button>
      </div>
    </div>
  );
}
