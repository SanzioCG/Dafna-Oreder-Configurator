import type { CostSettings, PriceService } from '@dafna/engine';
import { Plus, Trash2 } from 'lucide-react';
import { useMemo } from 'react';
import { BASIS, PRODUCTS, money } from '../manager/model';
import { Button } from '../ui/Button';
import { basisUnit, hardwareItems, itemName } from './labels';

/**
 * Founder 2026-12-25: what goes into the cost "keyin aniqlaymiz" - so the office changes the list
 * itself: every item has a switch, and B2B's own items are added and removed here. Everything
 * counts at once in the total above; "Saqlash" makes it so for everyone. The site's price is
 * never touched.
 */
export function CostItems({
  settings,
  services,
  total,
  stale,
  busy,
  note,
  onChange,
  onSave,
  onCancel,
}: {
  settings: CostSettings;
  services: PriceService[];
  total: number | null;
  stale: boolean;
  busy: boolean;
  note: string | null;
  onChange: (s: CostSettings) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const hardware = useMemo(hardwareItems, []);
  const toggle = (item: string) =>
    onChange({
      ...settings,
      off: settings.off.includes(item)
        ? settings.off.filter((x) => x !== item)
        : [...settings.off, item],
    });
  const set = (id: string, patch: Partial<PriceService>) =>
    onChange({
      ...settings,
      extra: settings.extra.map((e) => (e.id === id ? { ...e, ...patch } : e)),
    });
  const add = () =>
    onChange({
      ...settings,
      extra: [
        ...settings.extra,
        // not a running number: two people adding at once must not get the same id
        { id: `b_${Date.now().toString(36)}`, name: '', basis: 'product', products: [], price: 0 },
      ],
    });
  const remove = (id: string) =>
    onChange({
      off: settings.off.filter((x) => x !== id),
      extra: settings.extra.filter((e) => e.id !== id),
    });
  const itemSwitch = (item: string, label: string, hint?: string) => (
    <label className="b2b-switch" key={item}>
      <input
        type="checkbox"
        checked={!settings.off.includes(item)}
        onChange={() => toggle(item)}
        data-testid={`b2b-item-${item}`}
      />
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
    </label>
  );
  return (
    <section className="b2b-cost" aria-label="Hisobga nimalar kiradi" data-testid="b2b-items">
      <div>
        <h2>Hisobga nimalar kiradi</h2>
        <p className="mgr-sub">
          Belgisi olingan band tannarxga qo&apos;shilmaydi. Saytdagi mijoz narxi o&apos;zgarmaydi.
        </p>
      </div>
      <div className="b2b-total" data-stale={stale || undefined}>
        <div>
          <span>Tannarx, 1 dona</span>
          <strong>{total === null ? '—' : `${money(total)} so'm`}</strong>
        </div>
      </div>

      <div className="b2b-items">
        <h3>Material va furnitura</h3>
        {['board', 'edge', ...hardware].map((i) => itemSwitch(i, itemName(i)))}
      </div>
      <div className="b2b-items">
        <h3>Ishlar</h3>
        {services.map((s) =>
          itemSwitch(
            s.id,
            s.name,
            s.price > 0 ? `${money(s.price)} ${basisUnit(s.basis)}` : 'narxi kiritilmagan',
          ),
        )}
        <p className="mgr-sub">Bularning narxi boshqaruv sahifasida, «Xizmatlar» bo&apos;limida.</p>
      </div>
      <div className="b2b-items">
        <h3>Faqat B2B uchun bandlar</h3>
        {settings.extra.map((e) => (
          <div className="b2b-own" key={e.id} data-testid="b2b-own">
            <div className="b2b-own-row">
              <input
                type="checkbox"
                checked={!settings.off.includes(e.id)}
                onChange={() => toggle(e.id)}
                aria-label="Hisobga olinsin"
              />
              <input
                type="text"
                value={e.name}
                maxLength={80}
                placeholder="Nomi, masalan: Qadoqlash"
                aria-label="Band nomi"
                onChange={(ev) => set(e.id, { name: ev.target.value })}
              />
              <button
                type="button"
                className="b2b-icon-btn"
                aria-label="Bandni o'chirish"
                title="O'chirish"
                onClick={() => remove(e.id)}
              >
                <Trash2 className="mgr-icon" aria-hidden />
              </button>
            </div>
            <div className="b2b-own-row">
              <input
                type="text"
                inputMode="decimal"
                defaultValue={e.price || ''}
                placeholder="0"
                aria-label="Narxi"
                onChange={(ev) => {
                  const v = Number(ev.target.value.replace(/\s/g, '').replace(',', '.'));
                  const most = e.basis === 'pct' ? 100 : 1e9;
                  if (Number.isFinite(v) && v >= 0) set(e.id, { price: Math.min(v, most) });
                }}
              />
              <select
                value={e.basis}
                aria-label="Nimaga qarab hisoblanadi"
                onChange={(ev) => {
                  const basis = ev.target.value as PriceService['basis'];
                  set(e.id, {
                    basis,
                    price: basis === 'pct' ? Math.min(e.price, 100) : e.price,
                  });
                }}
              >
                {BASIS.filter((b) => b.value !== 'manual_m').map((b) => (
                  <option key={b.value} value={b.value}>
                    {b.label}
                  </option>
                ))}
              </select>
              <select
                value={e.products[0] ?? ''}
                aria-label="Qaysi mebelga"
                onChange={(ev) => set(e.id, { products: ev.target.value ? [ev.target.value] : [] })}
              >
                <option value="">Hamma mebelga</option>
                {PRODUCTS.map((p) => (
                  <option key={p.type} value={p.type}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        ))}
        <Button
          icon={<Plus className="mgr-icon" aria-hidden />}
          onClick={add}
          disabled={settings.extra.length >= 50}
          data-testid="b2b-own-add"
        >
          Yangi band qo&apos;shish
        </Button>
      </div>
      {note && (
        <p className="mgr-error" role="alert">
          {note}
        </p>
      )}
      <div className="b2b-actions">
        <Button variant="primary" onClick={onSave} disabled={busy} data-testid="b2b-items-save">
          {busy ? 'Saqlanmoqda…' : 'Saqlash'}
        </Button>
        <Button onClick={onCancel} disabled={busy}>
          Bekor qilish
        </Button>
      </div>
    </section>
  );
}
