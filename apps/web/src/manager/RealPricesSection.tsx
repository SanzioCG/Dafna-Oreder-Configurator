import { allMaterials, b2bHardware, getMaterial, type PriceList } from '@dafna/engine';
import { Search } from 'lucide-react';
import { useContext, useMemo, useState } from 'react';
import { SOURCE } from '../b2b/labels';
import { Button } from '../ui/Button';
import { ERP_ERRORS, ErpCodeInput, ErpContext, NOT_TAKEN, useErpLink } from './erp';
import { inSom } from './erpApply';
import { BASIS, UNIT_LABEL, defaultSheet, money } from './model';
import { useMoney } from './money';
import { priceName } from './PriceAlerts';
import {
  isReal,
  linkFound,
  priceOf,
  pricedParts,
  sourceOfPart,
  wantOf,
  type Found,
  type Part,
} from './realPrices';
import { boardSub } from './boardType';

const KINDS = [
  { kind: 'board', label: 'Plitalar', unit: '1 list' },
  { kind: 'edge', label: 'Kromka', unit: '1 metr' },
  { kind: 'hardware', label: 'Furnitura', unit: '' },
] as const;

const unitOf = (p: Part) =>
  p.kind === 'hardware'
    ? `1 ${UNIT_LABEL[b2bHardware.items.find((h) => h.id === p.id)?.unit ?? 'pcs']}`
    : KINDS.find((k) => k.kind === p.kind)!.unit;

const scopeOf = (p: Part) =>
  p.kind === 'board'
    ? { group: 'material' as const, sub: boardSub(getMaterial(allMaterials, p.id)?.kind) }
    : p.kind === 'edge'
      ? { group: 'material' as const, sub: 'edge' as const }
      : { group: 'hardware' as const };

/**
 * ADR-054: what stands between a cost and a real price, in one place: every part still at a trial
 * price or at none, with its 1C item found by itself where it is surely known, and the work.
 */
export function RealPricesSection({
  list,
  edit,
}: {
  list: PriceList;
  edit: (l: PriceList) => void;
}) {
  const api = useContext(ErpContext);
  const typesPrice = useMoney();
  const { link, notes } = useErpLink(list, edit);
  const parts = useMemo(pricedParts, []);
  const [found, setFound] = useState<Record<string, Found>>({});
  const [said, setSaid] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  /** the ones made real here stay where they are until the page is opened again */
  const [first] = useState(
    () => new Set(parts.filter((p) => isReal(sourceOfPart(p, list))).map((p) => p.id)),
  );
  const real = parts.filter((p) => isReal(sourceOfPart(p, list))).length;
  const works = (list.services ?? []).filter((s) => s.basis !== 'manual_m');

  const search = async () => {
    if (!api) return;
    setBusy(true);
    setNote(null);
    setSaid({});
    const wants = parts
      .filter((p) => !isReal(sourceOfPart(p, list)))
      .map(wantOf)
      .filter((w) => w !== null);
    const r = await api.match(wants);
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
        ? `${items.length} tasining 1C dagi aniq tovari topildi. Nomini tekshirib, ulang. Qolganini «1C» tugmasi bilan tanlang.`
        : "1C dan aniq mos tovar topilmadi. «1C» tugmasi bilan o'zingiz tanlang.",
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
        'Topilganlari ulandi. Yuqoridagi «Saqlash»ni bosing. Qolganini «1C» tugmasi bilan tanlang yoki narxini yozing.',
      );
    setSaid((s) => ({
      ...s,
      ...Object.fromEntries(
        ids.map((id) => {
          const no = r.refused[id];
          const f = found[id]!;
          return [
            id,
            no && no !== 'taken'
              ? `${f.item.name}: ${NOT_TAKEN[no]}.`
              : `1C dan olindi: ${f.item.name}. Oxirida «Saqlash»ni bosing.`,
          ];
        }),
      ),
    }));
  };

  const sheet = (id: string) => list.boardSheets?.[id] ?? { price: 0, ...defaultSheet(id) };
  /** the office's own price; a board linked to 1C takes its price and size from there */
  const typePrice = (p: Part, n: number) =>
    edit(
      p.kind === 'edge'
        ? { ...list, edgePerM: n }
        : p.kind === 'board'
          ? {
              ...list,
              boardSheets: { ...list.boardSheets, [p.id]: { ...sheet(p.id), price: n } },
            }
          : { ...list, hardware: { ...list.hardware, [p.id]: n } },
    );

  const row = (p: Part) => {
    const source = sourceOfPart(p, list);
    const price = priceOf(p, list);
    const name = priceName(p.id);
    const f = found[p.id];
    const som = f?.price ? inSom(f.price, list.usdRate) : null;
    const says = said[p.id] || notes[p.id];
    return (
      <tr key={p.id} data-testid={`real-${p.id}`}>
        <td>
          <span className="mgr-name">
            {name}
            {says && <small role="status">{says}</small>}
          </span>
          {f && (
            <span className="mgr-real-found">
              <span>
                {f.item.name}
                <small>
                  {[f.item.article, som !== null ? `${money(som)} so'm` : "1C da narxi yo'q"]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </span>
              <Button onClick={() => take([p.id])} data-testid={`real-take-${p.id}`}>
                Ulash
              </Button>
            </span>
          )}
        </td>
        <td>
          <span
            className={isReal(source) ? 'mgr-yes' : 'mgr-badge warn'}
            title={SOURCE[source].title}
          >
            {SOURCE[source].label}
          </span>
        </td>
        <td>
          <ErpCodeInput
            value={list.erpCodes?.[p.id] ?? ''}
            onChange={(v, key) => {
              setSaid((s) => ({ ...s, [p.id]: '' }));
              void link(p.id, v, key);
            }}
            label={`${name}: 1C kodi`}
            testId={`real-erp-${p.id}`}
            scope={scopeOf(p)}
          />
        </td>
        <td>
          {!typesPrice || (p.kind === 'board' && list.erpCodes?.[p.id]) ? (
            <strong>{price > 0 ? money(price) : '—'}</strong>
          ) : (
            <input
              type="number"
              min={0}
              value={price || ''}
              placeholder="0"
              onChange={(e) => typePrice(p, Math.max(0, Number(e.target.value) || 0))}
              aria-label={`${name}: narxi`}
              data-testid={`real-price-${p.id}`}
            />
          )}
          <small className="mgr-sub">
            so&apos;m, {unitOf(p)}
            {p.kind === 'board' && ` (${sheet(p.id).lengthMm} × ${sheet(p.id).widthMm})`}
          </small>
        </td>
      </tr>
    );
  };
  const table = (shown: Part[]) => (
    <div className="mgr-card mgr-table-wrap">
      <table className="mgr-table mgr-real">
        <thead>
          <tr>
            <th>Nomi</th>
            <th>Narxi qayerdan</th>
            <th>1C kodi</th>
            <th>Narxi</th>
          </tr>
        </thead>
        {KINDS.map(({ kind, label }) => {
          const rows = shown.filter((p) => p.kind === kind);
          if (rows.length === 0) return null;
          return (
            <tbody key={kind}>
              <tr className="mgr-group-row">
                <th colSpan={4}>{label}</th>
              </tr>
              {rows.map(row)}
            </tbody>
          );
        })}
      </table>
    </div>
  );
  const ready = Object.keys(found);

  return (
    <section className="mgr-section" data-testid="mgr-real">
      <header className="mgr-section-head">
        <div>
          <h2>Real narxlar</h2>
          <p className="mgr-note">
            Tannarx va KP shu narxlardan hisoblanadi. <b data-testid="real-count">{real}</b> tasi
            real, <b>{parts.length - real}</b> tasi hali sinov narxida yoki narxsiz. Bular saytdagi
            narxga ham ta&apos;sir qiladi.
          </p>
        </div>
        <span className="mgr-inline">
          {ready.length > 0 && (
            <Button variant="primary" onClick={() => take(ready)} data-testid="real-take-all">
              Topilgan {ready.length} tasini ulash
            </Button>
          )}
          {api && (
            <Button
              variant={ready.length > 0 ? 'secondary' : 'primary'}
              icon={<Search className="mgr-icon" aria-hidden />}
              onClick={() => void search()}
              disabled={busy || real === parts.length}
              data-testid="real-search"
            >
              {busy ? 'Qidirilmoqda…' : '1C dan aniq mosini topish'}
            </Button>
          )}
        </span>
      </header>
      {note && (
        <p className="mgr-note mgr-erp-note" role="status" data-testid="real-note">
          {note}
        </p>
      )}
      {parts.some((p) => !first.has(p.id)) && table(parts.filter((p) => !first.has(p.id)))}
      {typesPrice && works.length > 0 && (
        <>
          <h3>Sex ishlari</h3>
          <div className="mgr-card mgr-table-wrap">
            <table className="mgr-table mgr-real" data-testid="real-works">
              <tbody>
                {works.map((s) => (
                  <tr key={s.id}>
                    <td>{s.name}</td>
                    <td>
                      {s.price > 0 ? null : (
                        <span className="mgr-badge warn">0, hisobda yo&apos;q</span>
                      )}
                    </td>
                    <td>
                      <input
                        type="number"
                        min={0}
                        value={s.price || ''}
                        placeholder="0"
                        onChange={(e) =>
                          edit({
                            ...list,
                            services: list.services!.map((x) =>
                              x.id === s.id
                                ? { ...x, price: Math.max(0, Number(e.target.value) || 0) }
                                : x,
                            ),
                          })
                        }
                        aria-label={`${s.name}: narxi`}
                        data-testid={`real-work-${s.id}`}
                      />
                      <small className="mgr-sub">
                        {BASIS.find((b) => b.value === s.basis)?.unit}
                      </small>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {first.size > 0 && (
        <details className="mgr-real-done">
          <summary>Real narxdagilar: {first.size} ta</summary>
          {table(parts.filter((p) => first.has(p.id)))}
        </details>
      )}
    </section>
  );
}
