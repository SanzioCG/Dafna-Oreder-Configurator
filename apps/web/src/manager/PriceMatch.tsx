import { type PriceList } from '@dafna/engine';
import { Search } from 'lucide-react';
import { useContext, useState } from 'react';
import { SOURCE } from '../b2b/labels';
import { Button } from '../ui/Button';
import { ERP_ERRORS, ErpContext, NOT_TAKEN } from './erp';
import { inSom } from './erpApply';
import { money } from './model';
import { useMoney } from './money';
import {
  confirmPrice,
  giveTrial,
  isReal,
  linkFound,
  priceOf,
  sourceOfPart,
  wantOf,
  withoutPrice,
  type Found,
  type Part,
} from './realPrices';

/**
 * ADR-054, update 2026-12-30 (founder: a price is entered in one place, with the item itself):
 * what "Materiallar" and "Furnitura" share - which of their prices are still trial ones, and
 * the 1C items surely known, found at once and linked after a person looked at them.
 */
export function usePriceMatch(list: PriceList, edit: (l: PriceList) => void, parts: Part[]) {
  const api = useContext(ErpContext);
  const typesPrice = useMoney();
  const [found, setFound] = useState<Record<string, Found>>({});
  const [said, setSaid] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  /** the ones shown when only the trial prices are wanted: one made real meanwhile stays in sight */
  const [only, setOnly] = useState<ReadonlySet<string> | null>(null);
  const trial = parts.filter((p) => !isReal(sourceOfPart(p, list)));

  const search = async () => {
    if (!api) return;
    setBusy(true);
    setNote(null);
    setSaid({});
    const r = await api.match(trial.map(wantOf).filter((w) => w !== null));
    const items = r.ok ? Object.entries(r.value) : [];
    const p = r.ok && items.length > 0 ? await api.prices(items.map(([, i]) => i.key)) : null;
    setBusy(false);
    const bad = !r.ok ? r : p && !p.ok ? p : null;
    if (bad) return setNote(ERP_ERRORS[bad.code] ?? ERP_ERRORS.network!);
    setFound(
      Object.fromEntries(
        items.map(([id, item]) => [id, { item, price: p?.ok ? p.value[item.key] : undefined }]),
      ),
    );
    setNote(
      items.length > 0
        ? `${items.length} tasining 1C dagi aniq tovari topildi. Nomi va narxini tekshirib, ulang. Qolganining 1C artikulini o'zingiz yozing.`
        : "1C dan aniq mos tovar topilmadi. 1C artikulini yozib, Enter'ni bosing.",
    );
  };
  const take = (ids: string[]) => {
    const r = linkFound(
      list,
      ids.map((id) => [id, found[id]!]),
    );
    edit(r.list);
    setFound(Object.fromEntries(Object.entries(found).filter(([id]) => !ids.includes(id))));
    if (ids.length === Object.keys(found).length)
      setNote(
        'Topilganlari ulandi. Yuqoridagi «Saqlash»ni bosing. Qolganining 1C artikulini yozing.',
      );
    setSaid((s) => ({
      ...s,
      ...Object.fromEntries(
        ids.map((id) => {
          const no = r.refused[id];
          const { item } = found[id]!;
          return [
            id,
            no && no !== 'taken'
              ? `${item.name}: ${NOT_TAKEN[no]}.`
              : `1C dan olindi: ${item.name}. Oxirida «Saqlash»ni bosing.`,
          ];
        }),
      ),
    }));
  };
  const ready = Object.keys(found);
  const unpriced = withoutPrice(list, parts);

  const bar = (
    <>
      <div className="mgr-card mgr-match" data-testid="mgr-match">
        <p>
          {trial.length === 0 ? (
            <b className="mgr-yes">Hamma narx haqiqiy</b>
          ) : (
            <>
              <b data-testid="mgr-trial-count">{trial.length}</b> tasi hali sinov narxida yoki
              narxsiz
            </>
          )}
        </p>
        <span className="mgr-inline">
          {(trial.length > 0 || only) && (
            <Button
              variant="secondary"
              aria-pressed={only !== null}
              onClick={() => setOnly(only ? null : new Set(trial.map((p) => p.id)))}
              data-testid="mgr-trial-only"
            >
              {only ? "Hammasini ko'rsatish" : "Faqat shularni ko'rsatish"}
            </Button>
          )}
          {typesPrice && unpriced.length > 0 && (
            <Button
              variant="secondary"
              onClick={() => {
                edit(giveTrial(list, unpriced));
                setNote(
                  `${unpriced.length} tasiga sinov narxi qo'yildi, «sinov» deb belgilanib turadi. «Saqlash»ni bosing, haqiqiy narxini keyin yozasiz.`,
                );
              }}
              data-testid="mgr-trial-give"
            >
              Narxi yo&apos;q {unpriced.length} tasiga sinov narxi
            </Button>
          )}
          {ready.length > 0 && (
            <Button variant="primary" onClick={() => take(ready)} data-testid="mgr-match-all">
              Topilgan {ready.length} tasini ulash
            </Button>
          )}
          {api && trial.length > 0 && ready.length === 0 && (
            <Button
              variant="primary"
              icon={<Search className="mgr-icon" aria-hidden />}
              onClick={() => void search()}
              disabled={busy}
              data-testid="mgr-match-search"
            >
              {busy ? 'Qidirilmoqda…' : '1C dan aniq mosini topish'}
            </Button>
          )}
        </span>
      </div>
      {note && (
        <p className="mgr-note mgr-erp-note" role="status" data-testid="mgr-match-note">
          {note}
        </p>
      )}
    </>
  );

  /** the 1C item found for a row, to be looked at, or what became of it */
  const line = (id: string) => {
    const f = found[id];
    if (!f) return said[id] ? <small role="status">{said[id]}</small> : null;
    const som = f.price ? inSom(f.price, list.usdRate) : null;
    return (
      <span className="mgr-match-found">
        <span>
          {f.item.name}
          <small>
            {[f.item.article, som !== null ? `${money(som)} so'm` : "1C da narxi yo'q"]
              .filter(Boolean)
              .join(' · ')}
          </small>
        </span>
        <Button
          onClick={(e) => {
            // the row under it opens its card
            e.stopPropagation();
            take([id]);
          }}
          data-testid={`mgr-match-${id}`}
        >
          Ulash
        </Button>
      </span>
    );
  };

  /** where the price comes from; nothing for an item that is in no price */
  const badge = (id: string) => {
    const part = parts.find((p) => p.id === id);
    if (!part) return null;
    const source = sourceOfPart(part, list);
    const price = priceOf(part, list);
    return (
      <>
        <span
          className={isReal(source) ? 'mgr-source' : 'mgr-badge warn'}
          title={SOURCE[source].title}
          data-testid={`mgr-source-${id}`}
        >
          {SOURCE[source].label}
        </span>
        {source === 'demo' && price > 0 && typesPrice && (
          <ConfirmPrice id={id} onConfirm={() => edit(confirmPrice(list, id, price))} />
        )}
      </>
    );
  };

  return { bar, line, badge, shows: (id: string | undefined) => !only || (!!id && only.has(id)) };
}

/** ADR-060: the price shown is the real one, though it equals the trial figure */
export function ConfirmPrice({ id, onConfirm }: { id: string; onConfirm: () => void }) {
  return (
    <button
      type="button"
      className="mgr-link"
      title="Bu haqiqiy narx, sinov raqami bilan bir xil chiqqan"
      onClick={(e) => {
        // the row under it opens its card
        e.stopPropagation();
        onConfirm();
      }}
      data-testid={`mgr-confirm-${id}`}
    >
      Narx to&apos;g&apos;ri
    </button>
  );
}
