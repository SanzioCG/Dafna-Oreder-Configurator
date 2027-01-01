import { B2B_HARDWARE, hardwareV1, trialFitting, type PriceList } from '@dafna/engine';
import { useMemo, useState } from 'react';
import { Button } from '../ui/Button';
import { ErpCodeInput, ErpThumb, useErpLink } from './erp';
import { fittingDraft } from './erpGuess';
import { ErpShelf } from './ErpShelf';
import { ListSearch } from './ListSearch';
import { useMoney } from './money';
import { OffList } from './OffList';
import { FittingForm, PhotoForm } from './OutsideForms';
import { attachedTo, forget, isOutside, offList, slotsOf, slotsWith } from './outside';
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

/** ADR-060 update: what a new one will stand at once it is saved */
const priceText = (h: HardwareDraft) =>
  h.erpPrice
    ? `${money(h.erpPrice)} so'm`
    : h.erpArticle
      ? "narxi yo'q"
      : `${money(trialFitting(h.kind))} so'm (sinov narxi)`;

export function HardwareSection({
  list,
  edit,
  draft,
  setDraft,
  uploadTexture,
  toOutside,
}: {
  /** opens "Tashqi tovarlar": what 1C does not have is added and priced there */
  toOutside?: () => void;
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
  /** the 1C folders stand in the place of the list */
  const [browse, setBrowse] = useState(false);
  /**
   * ADR-058: the form: of a new fitting (`start`: what its 1C item says), or of an added one (its
   * place in the draft)
   */
  const [form, setForm] = useState<{
    index?: number;
    start?: Partial<HardwareDraft>;
    unit?: string;
  } | null>(null);
  /** founder 2026-12-30: the photo of a built-in fitting */
  const [photoOf, setPhotoOf] = useState<{ id: string; name: string } | null>(null);
  const [gone, setGone] = useState<string | null>(null);
  const putPhoto = (id: string, url: string | undefined) => {
    const photos = { ...draft.hardwarePhotos };
    if (url) photos[id] = url;
    else delete photos[id];
    setDraft({ ...draft, hardwarePhotos: photos });
  };
  const setH = (i: number, patch: Partial<HardwareDraft>) =>
    setDraft({
      ...draft,
      hardware: draft.hardware.map((h, j) => (j === i ? { ...h, ...patch } : h)),
    });
  /** where the collections use an added fitting */
  const placesOf = (h: HardwareDraft) => {
    const chosen = slotsWith(draft.collections, slotsOf(h.kind), draftRef(h) ?? '');
    const used = slotsOf(h.kind).filter((s) => chosen.includes(s.key));
    const idle = attachedTo(draft.collections, draftRef(h) ?? '').filter(
      (family) => !used.some((s) => s.family === family),
    );
    return [
      ...used.map((s) => `${s.family}: ${s.drawn} o'rniga`),
      ...idle.map((family) => `${family}: biriktirilgan, hali ishlatilmaydi`),
    ].join(' · ');
  };
  /** one not saved yet leaves the collections with it */
  const drop = (i: number) =>
    setDraft({
      ...draft,
      hardware: draft.hardware.filter((_, j) => j !== i),
      collections: forget(draft.collections, draftRef(draft.hardware[i]!) ?? ''),
    });
  const unsaved = draft.hardware
    .map((h, i) => ({ h, i }))
    .filter(({ h }) => h.id === undefined && !isOutside(h, list));
  const q = query.trim().toLowerCase();
  // D-35: the demo hinges / slides and the stock report's items are gone; the list holds what
  // the manager took from 1C (or added by hand) and the parts of the furniture sold
  const known = [...hardwareV1.items, ...B2B_HARDWARE].filter(
    (h) =>
      draft.hardware.some((x) => x.id === h.id) || AUTO_KINDS.includes(h.kind) || priced.has(h.id),
  );
  /** only an added one leaves the list, and only while no collection uses it */
  const isOff = (id: string) => {
    const h = draft.hardware.find((x) => x.id === id);
    return !!h && !!draft.offList?.includes(id) && placesOf(h) === '';
  };
  const all = known.filter((h) => !isOff(h.id));
  const off = known.filter((h) => isOff(h.id));
  const nameOf = (h: (typeof known)[number]) => {
    const added = draft.hardware.find((x) => x.id === h.id);
    if (added) return `${added.brand} ${added.model}`;
    return h.model ? `${h.brand} ${h.model}`.trim() : priceName(h.id);
  };
  const putBack = (id: string) => {
    setDraft(offList(draft, id, false));
    setGone(null);
  };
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
            Mebelga kiradigan furnitura va uning narxi: 1C dan olinadi. 1C da yo&apos;g&apos;i
            «Tashqi tovarlar»da qo&apos;shiladi, narxi ham o&apos;sha yerda yoziladi. Pastdagi
            qidiruv ro&apos;yxatdan ham, 1C dan ham izlaydi. Yangi petlya yoki yo&apos;naltiruvchi
            kioskning «Mexanizmlar» qadamida yangi brend bo&apos;lib chiqadi. Kolleksiyaga
            «Kolleksiyalar» sahifasida, o&apos;sha kolleksiyaning «Furnitura» papkasida
            biriktiriladi. Rasm qo&apos;yilsa, konfigurator va B2B da ko&apos;rinadi.
          </p>
        </div>
        <span className="mgr-inline">
          <Button variant="secondary" onClick={toOutside} data-testid="mgr-hw-manual">
            1C&apos;da yo&apos;g&apos;ini qo&apos;shish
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
                      priceText(h),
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

      <ListSearch
        value={query}
        onChange={setQuery}
        browse={browse}
        onBrowse={setBrowse}
        label="Furniturani qidirish"
        testId="mgr-hw-search"
        count={`${items.length} ta · ${brands.length} brend`}
      />
      {gone && (
        <p className="mgr-note mgr-erp-note" role="status" data-testid="mgr-hw-gone">
          {gone}
        </p>
      )}

      {!browse && (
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
                    const name = nameOf(h);
                    const photo = added ? added.photoUrl : draft.hardwarePhotos?.[h.id];
                    const price = list.hardware[h.id] ?? 0;
                    return (
                      <tr key={h.id} data-testid={`mgr-hw-row-${h.id}`}>
                        <td>
                          <span className="mgr-erp-row">
                            <ErpThumb src={photo} alt="" />
                            <span className="mgr-name">
                              {name}
                              <small>
                                {h.erpName || h.id}
                                {added && <b className="mgr-badge">qo&apos;shilgan</b>}
                              </small>
                              {added && placesOf(added) && <small>{placesOf(added)}</small>}
                              {match.line(h.id)}
                            </span>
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
                            readOnly={!showMoney || isOutside(h, list)}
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
                          {isOutside(h, list) && (
                            <small className="mgr-sub">«Tashqi tovarlar»da yoziladi</small>
                          )}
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
                              {placesOf(added) === '' && (
                                <button
                                  type="button"
                                  className="mgr-del"
                                  onClick={() => {
                                    setDraft(offList(draft, h.id, true));
                                    setGone(`«${name}» ro'yxatdan chiqarildi. «Saqlash»ni bosing.`);
                                  }}
                                  data-testid={`mgr-hw-off-${h.id}`}
                                >
                                  Ro&apos;yxatdan chiqarish
                                </button>
                              )}
                            </span>
                          ) : (
                            <span className="mgr-inline">
                              <span className={h.use === 'kiosk' || !h.use ? 'mgr-yes' : 'mgr-sub'}>
                                {HW_USE[h.use ?? 'kiosk']}
                              </span>
                              <button
                                type="button"
                                className="mgr-erp-find"
                                onClick={() => setPhotoOf({ id: h.id, name })}
                                data-testid={`mgr-hw-photo-${h.id}`}
                              >
                                {photo ? 'Rasmi' : "Rasm qo'yish"}
                              </button>
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            ))}
          </table>
          {items.length === 0 && (
            <p className="mgr-empty">Ro&apos;yxatda bunday furnitura yo&apos;q.</p>
          )}
        </div>
      )}
      <ErpShelf
        group="hardware"
        query={query}
        browse={browse}
        list={list}
        draft={draft}
        setDraft={setDraft}
        targets={[
          ...all.map((h) => ({ id: h.id, name: nameOf(h) })),
          ...off.map((h) => ({ id: h.id, name: nameOf(h), off: true })),
        ]}
        link={link}
        notes={notes}
        restore={putBack}
        onAdd={(row, photoUrl) =>
          setForm({
            start: { ...fittingDraft(row, list), ...(photoUrl ? { photoUrl } : {}) },
            unit: row.unit,
          })
        }
      />
      {!browse && (
        <OffList
          items={off.map((h) => ({ id: h.id, name: nameOf(h), note: HW_KIND[h.kind] ?? h.kind }))}
          onBack={putBack}
        />
      )}
      {photoOf && (
        <PhotoForm
          title={photoOf.name}
          value={draft.hardwarePhotos?.[photoOf.id]}
          article={list.erpCodes?.[photoOf.id] || undefined}
          onChange={(url) => putPhoto(photoOf.id, url)}
          uploadTexture={uploadTexture}
          onClose={() => setPhotoOf(null)}
        />
      )}
      {form && (
        <FittingForm
          draft={draft}
          setDraft={setDraft}
          uploadTexture={uploadTexture}
          index={form.index}
          start={form.start}
          unit={form.unit}
          article={
            (form.index !== undefined && list.erpCodes?.[draft.hardware[form.index]?.id ?? '']) ||
            undefined
          }
          onClose={() => setForm(null)}
        />
      )}
    </section>
  );
}
