import { B2B_HARDWARE, hardwareV1, type PriceList } from '@dafna/engine';
import { useMemo, useState } from 'react';
import { Button } from '../ui/Button';
import { ErpCodeInput, useErpLink } from './erp';
import { HardwareFromErp } from './HardwareFromErp';
import { useMoney } from './money';
import { FittingForm } from './OutsideForms';
import { forget, slotsOf, slotsWith } from './outside';
import { usePriceMatch } from './PriceMatch';
import { priceName } from './PriceAlerts';
import { pricedParts, type Part } from './realPrices';
import {
  FITTING_LABEL,
  HW_KIND,
  HW_USE,
  draftRef,
  UNIT_LABEL,
  money,
  type CatalogDraft,
  type HardwareDraft,
  type UploadTexture,
} from './model';

/**
 * D-20 "Furnitura": every hardware item (built-in and added) with its 1C code and price. Hinges
 * and slides can be added (they become brands in the kiosk's "Mexanizmlar" step); other kinds
 * (handles, legs, …) need product rules first and come later.
 */
/** D-35: built-in parts the products add by themselves (priced here, not chosen by customers) */
const AUTO_KINDS = ['castor', 'lift_frame', 'rail', 'rail_holder'];

export function HardwareSection({
  list,
  edit,
  draft,
  setDraft,
  uploadTexture,
}: {
  list: PriceList;
  edit: (l: PriceList) => void;
  draft: CatalogDraft;
  setDraft: (d: CatalogDraft) => void;
  /** D-33: uploads a photo (the same store as the decor photos) */
  uploadTexture?: UploadTexture;
}) {
  const showMoney = useMoney();
  const { link, notes } = useErpLink(list, edit);
  const [query, setQuery] = useState('');
  // 2026-12-30: every fitting a price counts is priced here, B2B's own too
  const priced = useMemo(
    () => new Set(pricedParts().flatMap((p) => (p.kind === 'hardware' ? [p.id] : []))),
    [],
  );
  /** D-33: "+ Yangi furnitura" picks from 1C first */
  const [fromErp, setFromErp] = useState(false);
  /** D-53: a picture of the last item from 1C that was not saved */
  const [pictureNote, setPictureNote] = useState<string | null>(null);
  /** ADR-058: the form: of a new fitting, or of an added one (its place in the draft) */
  const [form, setForm] = useState<{ index?: number } | null>(null);
  const setH = (i: number, patch: Partial<HardwareDraft>) =>
    setDraft({
      ...draft,
      hardware: draft.hardware.map((h, j) => (j === i ? { ...h, ...patch } : h)),
    });
  /** where the collections use an added fitting */
  const placesOf = (h: HardwareDraft) => {
    const chosen = slotsWith(draft.collections, slotsOf(h.kind), draftRef(h) ?? '');
    return slotsOf(h.kind)
      .filter((s) => chosen.includes(s.key))
      .map((s) => `${s.family}: ${s.drawn} o'rniga`)
      .join(' · ');
  };
  /** one not saved yet leaves the collections with it */
  const drop = (i: number) =>
    setDraft({
      ...draft,
      hardware: draft.hardware.filter((_, j) => j !== i),
      collections: forget(draft.collections, draftRef(draft.hardware[i]!) ?? ''),
    });
  const unsaved = draft.hardware.map((h, i) => ({ h, i })).filter(({ h }) => h.id === undefined);
  const q = query.trim().toLowerCase();
  // D-35: the demo hinges / slides and the stock report's items are gone; the list holds what
  // the manager took from 1C (or added by hand) and the parts of the furniture sold
  const all = [...hardwareV1.items, ...B2B_HARDWARE].filter(
    (h) =>
      draft.hardware.some((x) => x.id === h.id) || AUTO_KINDS.includes(h.kind) || priced.has(h.id),
  );
  const parts: Part[] = all
    .filter((h) => draft.hardware.find((x) => x.id === h.id)?.visible !== false)
    .map((h) => ({ id: h.id, kind: 'hardware' }));
  const match = usePriceMatch(list, edit, parts);
  const items = all.filter((h) => {
    const added = draft.hardware.find((x) => x.id === h.id);
    if (!match.shows(h.id)) return false;
    const text = [
      HW_KIND[h.kind],
      h.brand,
      h.model,
      h.erpName,
      added?.model,
      list.erpCodes?.[h.id],
      h.id,
      priceName(h.id),
    ].join(' ');
    return !q || text.toLowerCase().includes(q);
  });
  // D-28: grouped by brand (A-Z, items without a brand last), then kind, then model
  const brandOf = (h: (typeof items)[number]) => h.brand || 'Brendsiz';
  const sorted = [...items].sort(
    (a, b) =>
      Number(!a.brand) - Number(!b.brand) ||
      brandOf(a).localeCompare(brandOf(b)) ||
      (HW_KIND[a.kind] ?? a.kind).localeCompare(HW_KIND[b.kind] ?? b.kind) ||
      (a.model ?? a.id).localeCompare(b.model ?? b.id),
  );
  const brands = [...new Set(sorted.map(brandOf))];

  return (
    <section className="mgr-section" data-testid="mgr-hardware">
      <header className="mgr-section-head">
        <div>
          <h2>Furnitura</h2>
          <p className="mgr-note">
            Mebelga kiradigan hamma furnitura narxi shu yerda: 1C dan olinadi, 1C da
            yo&apos;g&apos;iniki qo&apos;lda yoziladi. Yangi petlya yoki yo&apos;naltiruvchi
            kioskning «Mexanizmlar» qadamida yangi brend bo&apos;lib chiqadi. Tutqich, oyoqcha,
            ilgich va boshqalarini qaysi kolleksiya ishlatishi qo&apos;shganda belgilanadi.
            Furnitura o&apos;chirilmaydi, faqat mijozdan yashiriladi.
          </p>
        </div>
        <span className="mgr-inline">
          <Button variant="secondary" onClick={() => setForm({})} data-testid="mgr-hw-manual">
            Qo&apos;lda qo&apos;shish
          </Button>
          <Button variant="primary" onClick={() => setFromErp(true)} data-testid="mgr-hw-add">
            + Yangi furnitura (1C dan)
          </Button>
        </span>
      </header>

      {match.bar}

      {unsaved.length > 0 && (
        <div className="mgr-card" data-testid="mgr-hw-new">
          <h3>Yangi (saqlanmagan)</h3>
          <ul className="mgr-col-list mgr-out-list">
            {unsaved.map(({ h, i }) => (
              <li key={h.newKey ?? i} data-testid="mgr-hw-new-row">
                {h.photoUrl ? (
                  <img src={h.photoUrl} alt="" className="mgr-out-photo" />
                ) : (
                  <span className="mgr-out-photo" />
                )}
                <span className="mgr-col-name">
                  <strong>
                    {h.brand} {h.model}
                  </strong>
                  <small>
                    {[
                      FITTING_LABEL[h.kind],
                      h.erpArticle && `1C: ${h.erpArticle}`,
                      h.erpPrice ? `${money(h.erpPrice)} so'm` : "narxi yo'q",
                      placesOf(h),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </span>
                <button
                  type="button"
                  className="mgr-erp-find"
                  onClick={() => setForm({ index: i })}
                  data-testid="mgr-hw-new-edit"
                >
                  O&apos;zgartirish
                </button>
                <button
                  type="button"
                  className="mgr-del"
                  onClick={() => drop(i)}
                  aria-label={`${h.brand} ${h.model}: olib tashlash`}
                >
                  Olib tashlash
                </button>
              </li>
            ))}
          </ul>
          <p className="mgr-note">
            «Saqlash»dan keyin saytda chiqadi (1C dan olinganlari narxi bilan).
          </p>
        </div>
      )}

      {pictureNote && (
        <p className="mgr-note mgr-warn-text" role="status" data-testid="hw-picture-note">
          {pictureNote}. «Saqlash»ni bosing.
        </p>
      )}
      <div className="mgr-toolbar">
        <input
          type="search"
          placeholder="Qidirish: nomi, brend, 1C kodi"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Furniturani qidirish"
        />
        <span className="mgr-count">
          {items.length} ta · {brands.length} brend
        </span>
      </div>

      <div className="mgr-card mgr-table-wrap">
        <table className="mgr-table">
          <thead>
            <tr>
              <th>Nomi</th>
              <th>Turi</th>
              <th>Birlik</th>
              <th>Yumshoq yopiladi</th>
              <th>1C kodi</th>
              <th>Narxi, so&apos;m</th>
              <th>Holati</th>
            </tr>
          </thead>
          {brands.map((b) => (
            <tbody key={b} data-testid={`mgr-hw-brand-${b}`}>
              <tr className="mgr-group-row">
                <th colSpan={7}>
                  {b} <small>({sorted.filter((h) => brandOf(h) === b).length} ta)</small>
                </th>
              </tr>
              {sorted
                .filter((h) => brandOf(h) === b)
                .map((h) => {
                  const di = draft.hardware.findIndex((x) => x.id === h.id);
                  const added = di >= 0 ? draft.hardware[di] : undefined;
                  const name = added
                    ? `${added.brand} ${added.model}`
                    : h.model
                      ? `${h.brand} ${h.model}`.trim()
                      : priceName(h.id);
                  const price = list.hardware[h.id] ?? 0;
                  return (
                    <tr key={h.id} data-testid={`mgr-hw-row-${h.id}`}>
                      <td>
                        <span className="mgr-name">
                          {name}
                          <small>
                            {h.erpName || h.id}
                            {added && <b className="mgr-badge">qo&apos;shilgan</b>}
                          </small>
                          {added && placesOf(added) && <small>{placesOf(added)}</small>}
                          {match.line(h.id)}
                        </span>
                      </td>
                      <td>{HW_KIND[h.kind] ?? h.kind}</td>
                      <td>{UNIT_LABEL[h.unit] ?? h.unit}</td>
                      <td>{h.softClose ? 'Ha' : "Yo'q"}</td>
                      <td>
                        <ErpCodeInput
                          value={list.erpCodes?.[h.id] ?? ''}
                          onChange={(v, key) => void link(h.id, v, key)}
                          label={`${name}: 1C kodi`}
                          testId={`mgr-erp-${h.id}`}
                          exact={!!list.erpKeys?.[h.id]}
                          scope={{
                            group: 'hardware',
                            // D-32: a hinge row looks among hinges, a slide row among slides
                            sub: h.kind === 'hinge' || h.kind === 'slide' ? h.kind : undefined,
                          }}
                        />
                        {notes[h.id] && (
                          <small className="mgr-sub" role="status">
                            {notes[h.id]}
                          </small>
                        )}
                      </td>
                      <td>
                        <input
                          type="number"
                          min={0}
                          value={price}
                          readOnly={!showMoney}
                          onChange={(e) =>
                            edit({
                              ...list,
                              hardware: { ...list.hardware, [h.id]: Number(e.target.value) },
                            })
                          }
                          aria-label={`${name}: narxi`}
                          data-testid={`mgr-hw-${h.id}`}
                        />
                        <small className="mgr-sub">
                          {price > 0 && money(price)} {match.badge(h.id)}
                        </small>
                      </td>
                      <td>
                        {added ? (
                          <span className="mgr-inline">
                            <label className="mgr-inline">
                              <input
                                type="checkbox"
                                checked={added.visible}
                                onChange={(e) => setH(di, { visible: e.target.checked })}
                                aria-label={`${name}: sotuvda`}
                              />
                              {added.visible ? 'Sotuvda' : 'Yashirin'}
                            </label>
                            <button
                              type="button"
                              className="mgr-erp-find"
                              onClick={() => setForm({ index: di })}
                              data-testid={`mgr-hw-info-${h.id}`}
                            >
                              O&apos;zgartirish
                            </button>
                          </span>
                        ) : (
                          <span className={h.use === 'kiosk' || !h.use ? 'mgr-yes' : 'mgr-sub'}>
                            {HW_USE[h.use ?? 'kiosk']}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          ))}
        </table>
      </div>

      {fromErp && (
        <HardwareFromErp
          list={list}
          onAdd={(h, warning) => {
            setDraft({ ...draft, hardware: [...draft.hardware, h] });
            setFromErp(false);
            setPictureNote(warning ?? null);
          }}
          onManual={() => {
            setFromErp(false);
            setForm({});
          }}
          onClose={() => setFromErp(false)}
        />
      )}
      {form && (
        <FittingForm
          draft={draft}
          setDraft={setDraft}
          uploadTexture={uploadTexture}
          index={form.index}
          onClose={() => setForm(null)}
        />
      )}
    </section>
  );
}
