import { isTrialWork, type PriceList, type PriceService } from '@dafna/engine';
import { useContext, useState } from 'react';
import { Button } from '../ui/Button';
import { ErpCodeInput, ErpContext, NOT_TAKEN, useErpLink } from './erp';
import { linkErp, takePicked, unitFits } from './erpApply';
import type { ErpRow } from './erpGuess';
import { ErpShelf } from './ErpShelf';
import { ListSearch } from './ListSearch';
import { BASIS, PRODUCTS, type CatalogDraft } from './model';
import { ConfirmPrice } from './PriceMatch';
import { confirmPrice } from './realPrices';

/**
 * D-20 "Xizmatlar": the work and services added to the price, each by its unit — per m² of
 * board (labour, assembly…), per metre of edge band (edge banding), per product (delivery…)
 * or a % of the other costs. Limited to some products, or every product.
 * Founder 2026-12-30: 1C is searched here too; a job linked to a 1C service takes its price.
 */
export function ServicesSection({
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
  const services = list.services ?? [];
  const api = useContext(ErpContext);
  const [query, setQuery] = useState('');
  const [browse, setBrowse] = useState(false);
  const { link, notes } = useErpLink(list, edit);
  const [added, setAdded] = useState<string | null>(null);
  const q = query.trim().toLowerCase();
  const shown = services
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => !q || `${s.name} ${list.erpCodes?.[s.id] ?? ''}`.toLowerCase().includes(q));
  const set = (i: number, patch: Partial<PriceService>) =>
    edit({ ...list, services: services.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const newId = () => {
    // not a running number: two people adding a service at once must not get the same id
    let n = Date.now();
    while (services.some((s) => s.id === `s_${n.toString(36)}`)) n++;
    return `s_${n.toString(36)}`;
  };
  const add = () => {
    // a filter would hide the empty row
    setQuery('');
    setBrowse(false);
    edit({
      ...list,
      services: [...services, { id: newId(), name: '', basis: 'm2', products: [], price: 0 }],
    });
  };
  /** a service of 1C becomes a row with its price; counted as its 1C unit says */
  const addFromErp = (r: ErpRow) => {
    const id = newId();
    const basis =
      (['m2', 'edge_m', 'product'] as const).find((b) => unitFits(b, r.unit)) ?? 'product';
    const row: PriceService = { id, name: r.name.slice(0, 80), basis, products: [], price: 0 };
    const next = linkErp(
      { ...list, services: [...services, row] },
      id,
      r.article || r.name.slice(0, 40),
      r.key,
    );
    const t = takePicked(next, id, r);
    edit(t.outcome === 'taken' ? t.list : next);
    setAdded(
      `«${row.name}» ro'yxatga qo'shildi. ${
        t.outcome === 'taken' ? '' : `${NOT_TAKEN[t.outcome]}. `
      }Nimaga qarab hisoblanishini tekshirib, «Saqlash»ni bosing.`,
    );
  };
  /** counted another way, the 1C price is no longer its price */
  const setBasis = (i: number, basis: PriceService['basis']) => {
    const { id } = services[i]!;
    const next = {
      ...list,
      services: services.map((s, j) => (j === i ? { ...s, basis } : s)),
    };
    edit(list.erpCodes?.[id] ? linkErp(next, id, '') : next);
  };
  return (
    <section className="mgr-section" data-testid="mgr-services">
      <header className="mgr-section-head">
        <div>
          <h2>Xizmatlar</h2>
          <p className="mgr-note">
            Narxga qo&apos;shiladigan ishlar. Har biri o&apos;z birligida hisoblanadi: masalan
            kromkalash — 1 metr kromka uchun, yig&apos;ish va ish haqi — 1 m² plita uchun, yetkazish
            — 1 dona mahsulot uchun. Mahsulot belgilanmasa — hamma mahsulotga qo&apos;llanadi.
            {api && " 1C dagi xizmat shu yerdan izlanadi, narxi o'zi keladi."}
          </p>
        </div>
        <Button variant="primary" onClick={add} data-testid="mgr-service-add">
          + Yangi xizmat
        </Button>
      </header>

      <ListSearch
        value={query}
        onChange={setQuery}
        browse={browse}
        onBrowse={setBrowse}
        label="Xizmatlarni qidirish"
        testId="mgr-service-search"
        count={`${shown.length} ta`}
      />
      {added && (
        <p className="mgr-note mgr-erp-note" role="status" data-testid="mgr-service-note">
          {added}
        </p>
      )}

      {!browse && (
        <div className="mgr-card mgr-table-wrap">
          {shown.length === 0 ? (
            <p className="mgr-empty">
              {services.length === 0 ? "Hali xizmat yo'q." : "Ro'yxatda bunday xizmat yo'q."}
            </p>
          ) : (
            <table className="mgr-table">
              <thead>
                <tr>
                  <th>Xizmat nomi</th>
                  <th>Nimaga qarab hisoblanadi</th>
                  <th>1C kodi</th>
                  <th>Narxi</th>
                  <th>Qaysi mahsulotlarga</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {shown.map(({ s, i }) => (
                  <tr key={s.id} data-testid={`mgr-service-${i}`}>
                    <td>
                      <input
                        type="text"
                        value={s.name}
                        placeholder="Masalan: Kromkalash"
                        onChange={(e) => set(i, { name: e.target.value })}
                        aria-label={`${i + 1}-xizmat: nomi`}
                        data-testid={`mgr-service-name-${i}`}
                        className="mgr-w-name"
                      />
                    </td>
                    <td>
                      <select
                        value={s.basis}
                        onChange={(e) => setBasis(i, e.target.value as PriceService['basis'])}
                        aria-label={`${i + 1}-xizmat: hisob birligi`}
                        data-testid={`mgr-service-basis-${i}`}
                      >
                        {BASIS.map((b) => (
                          <option key={b.value} value={b.value}>
                            {b.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <ErpCodeInput
                        value={list.erpCodes?.[s.id] ?? ''}
                        onChange={(v, key) => void link(s.id, v, key)}
                        label={`${i + 1}-xizmat: 1C kodi`}
                        testId={`mgr-erp-${s.id}`}
                        exact={!!list.erpKeys?.[s.id]}
                      />
                      {notes[s.id] && (
                        <small className="mgr-sub" role="status">
                          {notes[s.id]}
                        </small>
                      )}
                    </td>
                    <td>
                      <span className="mgr-input">
                        <input
                          type="number"
                          min={0}
                          value={s.price}
                          onChange={(e) => set(i, { price: Number(e.target.value) })}
                          aria-label={`${i + 1}-xizmat: narxi`}
                          data-testid={`mgr-service-price-${i}`}
                          className="mgr-w-price"
                        />
                        <em>{BASIS.find((b) => b.value === s.basis)?.unit}</em>
                      </span>
                      {s.price <= 0 && s.basis !== 'manual_m' && (
                        <span className="mgr-badge warn">0, narxga qo&apos;shilmaydi</span>
                      )}
                      {isTrialWork(s, list) && (
                        <>
                          <span className="mgr-badge warn">sinov</span>
                          <ConfirmPrice
                            id={s.id}
                            onConfirm={() => edit(confirmPrice(list, s.id, s.price))}
                          />
                        </>
                      )}
                    </td>
                    <td>
                      <span className="mgr-checks">
                        {PRODUCTS.map((p) => (
                          <label key={p.type}>
                            <input
                              type="checkbox"
                              checked={s.products.includes(p.type)}
                              onChange={(e) =>
                                set(i, {
                                  products: e.target.checked
                                    ? [...s.products, p.type]
                                    : s.products.filter((x) => x !== p.type),
                                })
                              }
                            />
                            {p.label}
                          </label>
                        ))}
                        {s.products.length === 0 && <em className="mgr-sub">hammasi</em>}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="mgr-del"
                        onClick={() =>
                          edit({ ...list, services: services.filter((_, j) => j !== i) })
                        }
                        aria-label={`${i + 1}-xizmatni o'chirish`}
                      >
                        O&apos;chirish
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
      <ErpShelf
        group="service"
        query={query}
        browse={browse}
        list={list}
        draft={draft}
        setDraft={setDraft}
        targets={services.map((s) => ({ id: s.id, name: s.name || 'nomsiz' }))}
        link={link}
        notes={notes}
        onAdd={addFromErp}
      />
    </section>
  );
}
