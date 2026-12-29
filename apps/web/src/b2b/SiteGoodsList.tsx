import { useMemo, useState, type ReactNode } from 'react';
import { money } from '../manager/model';
import { Button } from '../ui/Button';
import { finds } from '../ui/find';
import type { SiteGoods } from './request';
import { sitePicture, type SiteGoodsState } from './siteGoods';

const KINDS: [string, RegExp][] = [
  ['Kreslo', /кресл/i],
  ['Stul', /стул|табурет/i],
  ['Divan', /диван|пуф|банкет/i],
  ['Stol', /стол/i],
  ['Shkaf va tumba', /шкаф|стеллаж|тумб|комод|полк|этажерк/i],
];
const OTHER = 'Boshqa';
/** what a product is: the word that stands first in its Russian name */
export function kindOf(g: SiteGoods): string {
  let best = { at: Infinity, kind: OTHER };
  for (const [kind, word] of KINDS) {
    const at = g.nameRu.search(word);
    if (at >= 0 && at < best.at) best = { at, kind };
  }
  return best.kind;
}

const STEP = 48;
/** among everything else: the first few */
const FEW = 12;

/** The goods of dafna.uz, found by name, code or kind. */
export function SiteGoodsList({
  state,
  q,
  onAll,
  put,
}: {
  state: SiteGoodsState;
  q: string;
  /** shown among everything else: a few, and the way to all of them */
  onAll?: () => void;
  /** how many of it are in the request */
  put: (g: SiteGoods) => ReactNode;
}) {
  const [kind, setKind] = useState<string | null>(null);
  const [more, setMore] = useState({ q, steps: 1 });
  // another word starts the list anew
  const steps = more.q === q ? more.steps : 1;
  const most = onAll ? FEW : STEP * steps;
  const { goods, failed, retry } = state;
  const found = useMemo(
    () =>
      (goods ?? []).filter(
        (g) =>
          (kind === null || kindOf(g) === kind) && finds(q, `${g.name} ${g.nameRu} ${g.article}`),
      ),
    [goods, kind, q],
  );
  if (failed)
    return (
      <div className="b2b-failed" role="alert">
        <p className="mgr-error">
          dafna.uz mahsulotlari ochilmadi. Birozdan keyin qayta urinib ko&apos;ring
        </p>
        <Button onClick={retry}>Qayta urinish</Button>
      </div>
    );
  if (!goods)
    return (
      <p className="mgr-sub">
        dafna.uz mahsulotlari yuklanmoqda, 20 soniyagacha vaqt olishi mumkin…
      </p>
    );
  return (
    <>
      {!onAll && (
        <div className="b2b-chips" role="group" aria-label="Mahsulot turi">
          {[null, ...KINDS.map(([k]) => k), OTHER].map((k) => (
            <button
              key={k ?? 'all'}
              type="button"
              aria-pressed={k === kind}
              onClick={() => {
                setKind(k);
                setMore({ q, steps: 1 });
              }}
            >
              {k ?? 'Hammasi'}
            </button>
          ))}
        </div>
      )}
      <p className="mgr-sub">
        {found.length} ta mahsulot. Narxi saytdagi sotuv narxi, tannarx emas.
      </p>
      <div className="b2b-goods">
        {found.slice(0, most).map((g) => (
          <article key={g.url}>
            {g.image ? (
              <img src={sitePicture(g.image, 256)} alt="" loading="lazy" draggable={false} />
            ) : (
              <i />
            )}
            <span>{g.name}</span>
            <small title={g.nameRu}>
              {g.article}, {g.nameRu}
            </small>
            <strong>{money(g.price)} so&apos;m</strong>
            {put(g)}
          </article>
        ))}
      </div>
      {found.length > most && (
        <Button onClick={onAll ?? (() => setMore({ q, steps: steps + 1 }))}>
          {onAll ? `Hammasini ko'rish, ${found.length} ta` : "Yana ko'rsatish"}
        </Button>
      )}
    </>
  );
}
