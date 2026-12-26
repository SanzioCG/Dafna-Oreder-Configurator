import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { money } from '../manager/model';
import { Button } from '../ui/Button';
import { finds } from './find';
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

/** The goods of dafna.uz, found by name, code or kind. */
export function SiteGoodsList({
  state,
  onPick,
}: {
  state: SiteGoodsState;
  onPick: (g: SiteGoods) => void;
}) {
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<string | null>(null);
  const [most, setMost] = useState(STEP);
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
      <label className="b2b-find">
        <Search className="mgr-icon" aria-hidden />
        <input
          type="search"
          value={q}
          autoFocus
          placeholder="Nomi yoki kodi, masalan: kreslo yoki 19797"
          aria-label="Saytdagi mahsulot nomi yoki kodi"
          onChange={(e) => {
            setQ(e.target.value);
            setMost(STEP);
          }}
          data-testid="b2b-site-q"
        />
      </label>
      <div className="b2b-chips" role="group" aria-label="Mahsulot turi">
        {[null, ...KINDS.map(([k]) => k), OTHER].map((k) => (
          <button
            key={k ?? 'all'}
            type="button"
            aria-pressed={k === kind}
            onClick={() => {
              setKind(k);
              setMost(STEP);
            }}
          >
            {k ?? 'Hammasi'}
          </button>
        ))}
      </div>
      <p className="mgr-sub">
        {found.length} ta mahsulot. Narxi saytdagi sotuv narxi, tannarx emas.
      </p>
      <div className="b2b-goods">
        {found.slice(0, most).map((g) => (
          <button key={g.url} type="button" onClick={() => onPick(g)} data-testid="b2b-site-item">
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
          </button>
        ))}
      </div>
      {found.length > most && (
        <Button onClick={() => setMost((n) => n + STEP)}>Yana ko&apos;rsatish</Button>
      )}
    </>
  );
}
