import type { CostSettings, PriceService } from '@dafna/engine';
import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { loadCostState, saveCostSettings, type CostState } from '../b2b/b2bApi';
import { basisUnit, hardwareItems, itemName } from '../b2b/labels';
import { Button } from '../ui/Button';
import { BASIS, PRODUCTS, money } from './model';

/**
 * Founder 2026-12-25: what goes into the cost "keyin aniqlaymiz" - so the office changes the list
 * itself: every item has a switch, and B2B's own items are added and removed here. It stood on /b2b
 * until 2026-12-30: whoever makes an offer there enters no name and no price. It has a "Saqlash" of
 * its own (the tab "B2B tannarx"); the site's price is never touched.
 */
export function B2bCostSection({ fetchImpl }: { fetchImpl?: typeof fetch }) {
  const [saved, setSaved] = useState<CostState | null>(null);
  const [draft, setDraft] = useState<CostSettings | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  useEffect(() => {
    let live = true;
    void loadCostState(fetchImpl).then((r) => {
      if (!live) return;
      // an answer that is not ours must not take the whole panel down
      const ours = r.ok && r.value.settings ? r.value : null;
      setFailed(!ours);
      setSaved(ours);
    });
    return () => {
      live = false;
    };
  }, [fetchImpl, attempt]);

  const save = async () => {
    if (!draft || !saved) return;
    if (draft.extra.some((e) => !e.name.trim())) return setNote('Har bir bandga nom yozing');
    setBusy(true);
    setNote(null);
    const r = await saveCostSettings(draft, saved.version, fetchImpl);
    setBusy(false);
    if (r.ok) {
      setSaved(r.value);
      setDraft(null);
      return setDone(true);
    }
    if (r.current) {
      // a colleague saved first: theirs is shown, mine is not written over it
      setSaved(r.current);
      setDraft(null);
      return setNote(
        "Boshqa xodim ro'yxatni hozirgina o'zgartirgan. Endi uniki ko'rinib turibdi, o'zgarishingizni qayta kiriting",
      );
    }
    setNote("Saqlanmadi. Internetni tekshirib, qayta urinib ko'ring");
  };
  return (
    <div className="mgr-card mgr-b2b-cost" data-testid="mgr-b2b-cost">
      <div>
        <h3>B2B tannarxiga nimalar kiradi</h3>
        <p className="mgr-note">
          Belgisi olingan band B2B tannarxiga qo&apos;shilmaydi. Saytdagi mijoz narxi
          o&apos;zgarmaydi.
        </p>
      </div>
      {saved ? (
        <Items
          settings={draft ?? saved.settings}
          services={saved.services}
          onChange={(s) => {
            setDraft(s);
            setDone(false);
            setNote(null);
          }}
        />
      ) : failed ? (
        <div>
          <p className="mgr-error">Ro&apos;yxat ochilmadi.</p>
          <Button onClick={() => setAttempt((n) => n + 1)}>Qayta urinish</Button>
        </div>
      ) : (
        <p className="mgr-note">Yuklanmoqda…</p>
      )}
      {note && (
        <p className="mgr-error" role="alert">
          {note}
        </p>
      )}
      {saved && (
        <div className="b2b-own-row">
          <Button
            variant="primary"
            onClick={() => void save()}
            disabled={busy || !draft}
            data-testid="b2b-items-save"
          >
            {busy ? 'Saqlanmoqda…' : 'B2B hisobini saqlash'}
          </Button>
          {draft && (
            <Button
              disabled={busy}
              onClick={() => {
                setDraft(null);
                setNote(null);
              }}
            >
              Bekor qilish
            </Button>
          )}
          {done && (
            <span className="mgr-note" role="status">
              Saqlandi
            </span>
          )}
        </div>
      )}
    </div>
  );
}

function Items({
  settings,
  services,
  onChange,
}: {
  settings: CostSettings;
  services: PriceService[];
  onChange: (s: CostSettings) => void;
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
    <div className="mgr-b2b-items">
      <div className="b2b-items">
        <h4>Material va furnitura</h4>
        {['board', 'edge', ...hardware].map((i) => itemSwitch(i, itemName(i)))}
      </div>
      <div className="b2b-items">
        <h4>Ishlar</h4>
        {services.map((s) =>
          itemSwitch(
            s.id,
            s.name,
            s.price > 0 ? `${money(s.price)} ${basisUnit(s.basis)}` : 'narxi kiritilmagan',
          ),
        )}
        <p className="mgr-sub">Bularning narxi «Xizmatlar» bo&apos;limida.</p>
      </div>
      <div className="b2b-items">
        <h4>Faqat B2B uchun bandlar</h4>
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
    </div>
  );
}
