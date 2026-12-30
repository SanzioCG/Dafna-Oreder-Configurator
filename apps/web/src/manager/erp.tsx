import type { BoardType } from './boardType';
import { createContext, useContext, useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '../ui/Button';
import { inSom, linkErp, takePicked, type ErpPrice, type PickedPrice } from './erpApply';
import type { ErpWant } from './erpText';
import { money } from './model';
import type { PriceList } from '@dafna/engine';

/**
 * D-30: Dafna's 1C on the manager page. Dafna takes only part of 1C (laminate, chipboard, some
 * hardware): the manager searches 1C next to a "1C kodi" field and links that item; the
 * "1C narxlarini olish" button then pulls the current price of every linked item into the
 * fields (saved with "Saqlash" as usual).
 */
export const ERP_URL = '/api/erp';

export interface ErpItem {
  key: string;
  name: string;
  article: string;
  unit: string;
  /** D-32: the item's kind path in 1C (a search within a group) */
  kind?: string;
}

/** D-32: what a search looks for: materials or hardware (hinges / slides only) */
export type KindGroup = 'material' | 'hardware' | 'other';

export interface SearchScope {
  group?: 'material' | 'hardware';
  /** a board's search shows boards of its type only (no films, edge bands, work tops) */
  sub?: 'hinge' | 'slide' | 'edge' | 'board' | 'service' | BoardType;
}
export type { ErpPrice } from './erpApply';

export type ErpOutcome<T> = { ok: true; value: T } | { ok: false; code: string };

async function post<T>(
  body: unknown,
  pick: (d: Record<string, unknown>) => T | undefined,
  fetchImpl: typeof fetch = fetch,
): Promise<ErpOutcome<T>> {
  try {
    const res = await fetchImpl(ERP_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    const value = data ? pick(data) : undefined;
    if (res.ok && value !== undefined) return { ok: true, value };
    const code = (data?.error as { code?: string } | undefined)?.code;
    return { ok: false, code: code ?? 'network' };
  } catch {
    return { ok: false, code: 'network' };
  }
}

export interface ErpKindRow {
  key: string;
  name: string;
  folder: boolean;
  /** D-32: top kinds only - the default group by name */
  group?: KindGroup;
}
export type ErpItemRow = ErpItem & Omit<ErpPrice, 'name' | 'unit'>;

export interface ErpApi {
  search: (q: string, scope?: SearchScope) => Promise<ErpOutcome<ErpItem[]>>;
  /** the same with price and stock in one answer (the pages' own search) */
  find: (q: string, scope?: SearchScope) => Promise<ErpOutcome<ErpItemRow[]>>;
  prices: (articles: string[]) => Promise<ErpOutcome<Record<string, ErpPrice>>>;
  /** the one 1C item each of these surely is (server/erp1c.ts erpMatch) */
  match: (wants: ErpWant[]) => Promise<ErpOutcome<Record<string, ErpItem>>>;
  /** D-34: the eman.uz picture of each article (null = none) */
  pictures: (articles: string[]) => Promise<ErpOutcome<Record<string, string | null>>>;
  /** D-34: copies the eman.uz picture of an article into our photo store */
  copyPicture: (article: string) => Promise<ErpOutcome<string>>;
  /** D-31: the kinds under a kind folder ('' = the top) */
  kinds: (parent: string) => Promise<ErpOutcome<ErpKindRow[]>>;
  /** D-50: items per kind, sub-kinds included (the numbers next to the folders) */
  counts: () => Promise<ErpOutcome<Record<string, number>>>;
  /** D-31: a page of the items of a kind, with price and stock */
  items: (
    kind: string,
    skip: number,
  ) => Promise<ErpOutcome<{ items: ErpItemRow[]; total: number }>>;
}

export function erpApi(
  fetchImpl?: typeof fetch,
  /** D-32: the manager's group of each top 1C kind */
  groups: Record<string, KindGroup> = {},
): ErpApi {
  const asked = (q: string, scope?: SearchScope) => ({
    action: 'search',
    q,
    ...(scope?.group || scope?.sub ? { ...scope, groups } : {}),
  });
  return {
    search: (q, scope) => post(asked(q, scope), (d) => d.items as ErpItem[] | undefined, fetchImpl),
    find: (q, scope) =>
      post(
        { ...asked(q, scope), prices: true },
        (d) => d.items as ErpItemRow[] | undefined,
        fetchImpl,
      ),
    prices: (articles) =>
      post(
        { action: 'prices', articles },
        (d) => d.prices as Record<string, ErpPrice> | undefined,
        fetchImpl,
      ),
    match: (wants) =>
      post(
        { action: 'match', wants },
        (d) => d.matches as Record<string, ErpItem> | undefined,
        fetchImpl,
      ),
    pictures: (articles) =>
      post(
        { action: 'pictures', articles },
        (d) => d.pictures as Record<string, string | null> | undefined,
        fetchImpl,
      ),
    copyPicture: (article) =>
      post(
        { action: 'copyPicture', q: article },
        (d) => (typeof d.url === 'string' ? d.url : undefined),
        fetchImpl,
      ),
    kinds: (parent) =>
      post(
        parent ? { action: 'kinds', parent } : { action: 'kinds' },
        (d) => d.kinds as ErpKindRow[] | undefined,
        fetchImpl,
      ),
    counts: () =>
      post({ action: 'counts' }, (d) => d.counts as Record<string, number> | undefined, fetchImpl),
    items: (kind, skip) =>
      post(
        { action: 'items', kind, skip },
        (d) =>
          Array.isArray(d.items)
            ? { items: d.items as ErpItemRow[], total: Number(d.total ?? 0) }
            : undefined,
        fetchImpl,
      ),
  };
}

export const ErpContext = createContext<ErpApi | null>(null);

export const ERP_ERRORS: Record<string, string> = {
  erp_not_configured: "1C ulanmagan: Vercel'da EMAN_1C_TOKEN qo'shilmagan",
  erp_unavailable: "1C javob bermadi, keyinroq urinib ko'ring",
  rate_limited: "Juda ko'p so'rov: biroz kuting",
  unauthorized: 'Kirish muddati tugadi — qayta kiring',
  network: "Internet yoki server bilan aloqa yo'q",
};
const errText = (code: string) => ERP_ERRORS[code] ?? ERP_ERRORS.network!;

/**
 * D-53: why an eman.uz picture was not copied into our photo store (the item is still added,
 * shown with its colour) - the manager must know, not find a plain swatch later
 */
export const PICTURE_ERRORS: Record<string, string> = {
  storage_not_configured:
    'rasm ombori ulanmagan (Vercel → Storage → Blob, BLOB_READ_WRITE_TOKEN). Ulangach, rasmni materialning kartochkasidan qayta oling',
  no_picture: 'eman.uz da rasm topilmadi',
};
export const pictureWarning = (code: string) =>
  `Rasm saqlanmadi: ${PICTURE_ERRORS[code] ?? errText(code)}`;

export const NOT_TAKEN: Record<Exclude<PickedPrice, 'taken'>, string> = {
  notFound: '1C bu tovarni bermadi, narx olinmadi',
  noPrice: "1C da narxi yo'q, narx olinmadi",
  currency:
    "1C dagi narxi so'mda emas, narx olinmadi. Dollarda bo'lsa, «Foyda va narx»da dollar kursini kiriting",
  ambiguous: 'Bu tovar plita emas, narx olinmadi',
  unit: "1C da narx boshqa o'lchov birligi uchun, narx olinmadi. Narxini qo'lda yozing",
  held: "1C da narx qadoq uchun ko'rsatilgan, narx olinmadi",
};

/**
 * Links our item to a 1C item. One picked in the search (it has a key) brings its price, and a
 * board its sheet size, at once; `notes` say per item what 1C gave, to be checked before "Saqlash".
 */
export function useErpLink(list: PriceList, edit: (l: PriceList) => void) {
  const api = useContext(ErpContext);
  const [notes, setNotes] = useState<Record<string, string>>({});
  // the answer goes into the list as it is when it comes, not as it was when asked
  const now = useRef<{ list: PriceList; edit: typeof edit } | null>(null);
  useEffect(() => {
    now.current = { list, edit };
  });
  useEffect(
    () => () => {
      now.current = null;
    },
    [],
  );
  const link = async (id: string, article: string, key?: string) => {
    const say = (text: string) => setNotes((n) => ({ ...n, [id]: text }));
    edit(linkErp(list, id, article, key));
    say('');
    if (!api || !key) return;
    say('1C dan narx olinmoqda…');
    const r = await api.prices([key]);
    // another item was picked meanwhile, or the page was left: "1C narxlarini olish" still works
    if (now.current?.list.erpKeys?.[id] !== key) return;
    if (!r.ok) return say(errText(r.code));
    const price = r.value[key];
    const taken = takePicked(now.current.list, id, price);
    if (taken.outcome !== 'taken') return say(`${NOT_TAKEN[taken.outcome]}.`);
    now.current.edit(taken.list);
    const sheet = taken.list.boardSheets?.[id];
    const facts = sheet
      ? ` · ${sheet.lengthMm} × ${sheet.widthMm} mm · ${money(sheet.price)} so'm`
      : '';
    say(`1C dan olindi: ${price!.name}${facts}. Tekshirib, «Saqlash»ni bosing.`);
  };
  return { link, notes };
}

const SCOPE_LABEL: Record<string, string> = {
  material: 'materiallar',
  hardware: 'furnitura',
  hinge: 'petlyalar',
  slide: "yo'naltiruvchilar",
  edge: 'kromkalar',
  ldsp: 'ЛДСП plitalar',
  mdf: 'МДФ plitalar',
  hdf: 'ХДФ plitalar',
};

/** "1C kodi" field with a "1C dan topish" button (a search over 1C's items) */
export function ErpCodeInput({
  value,
  onChange,
  testId,
  label,
  scope,
  suggest = [],
  exact,
}: {
  value: string;
  /** ADR-045: `key` = the exact 1C item picked; none when the article was typed */
  onChange: (article: string, key?: string) => void;
  testId?: string;
  label?: string;
  /** D-32: the search looks only here (the Materials page: materials, …) */
  scope?: SearchScope;
  /** ADR-045: searched by itself on opening, one after another until 1C has something */
  suggest?: string[];
  /** the exact 1C item is known; an article alone may name several (5981 BS: seven boards) */
  exact?: boolean;
}) {
  const api = useContext(ErpContext);
  const [open, setOpen] = useState(false);
  // user 2026-12-30: "1C artikuli orqali o'zim to'ldiraman": the article typed is searched, its
  // item is picked by name and price
  const typed = !exact && value.trim().length >= 2;
  return (
    <span className="mgr-erp-wrap">
      <input
        type="text"
        className="mgr-erp"
        value={value}
        placeholder="Artikul"
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || !api || !typed) return;
          e.preventDefault();
          setOpen(true);
        }}
        aria-label={label}
        data-testid={testId}
      />
      {api && (
        <button
          type="button"
          className="mgr-erp-find"
          onClick={() => setOpen(true)}
          data-testid={testId ? `${testId}-find` : undefined}
        >
          {typed ? 'Topish' : '1C'}
        </button>
      )}
      {open && api && (
        <ErpPicker
          api={api}
          scope={scope}
          suggest={typed ? [value.trim(), ...suggest] : suggest}
          onPick={(a, key) => {
            onChange(a, key);
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </span>
  );
}

export function ErpPicker({
  api,
  scope,
  suggest = [],
  onPick,
  onClose,
}: {
  api: ErpApi;
  scope?: SearchScope;
  suggest?: string[];
  onPick: (article: string, key: string, item: ErpItem) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState(suggest[0] ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<ErpItem[] | null>(null);
  /** the prices of the items shown: one article may be on several (null = not known yet) */
  const [prices, setPrices] = useState<Record<string, ErpPrice> | null>(null);
  /** a search started later wins over the answer of an earlier one */
  const run = useRef(0);
  const search = async (queries: string[]) => {
    const mine = ++run.current;
    setBusy(true);
    setError(null);
    setPrices(null);
    let shown: ErpItem[] = [];
    for (const [i, query] of queries.entries()) {
      if (i > 0) setQ(query);
      const r = await api.search(query, scope);
      if (mine !== run.current) return;
      if (!r.ok) {
        setBusy(false);
        return setError(errText(r.code));
      }
      shown = r.value;
      setItems(shown);
      if (shown.length > 0) break;
    }
    setBusy(false);
    if (shown.length === 0) return;
    const p = await api.prices(shown.map((x) => x.key));
    if (mine === run.current && p.ok) setPrices(p.value);
  };
  const priceText = (key: string) => {
    const p = prices?.[key];
    if (!p) return null;
    const som = inSom(p);
    if (som !== null) return `${money(som)} so'm`;
    return p.price ? `${money(p.price)} ${p.currency ?? ''}`.trim() : "narxi yo'q";
  };
  const find = (e: FormEvent) => {
    e.preventDefault();
    if (q.trim().length >= 2) void search([q.trim()]);
  };
  // ADR-045: the board's own code and name are searched at once, nothing to type
  useEffect(() => {
    if (suggest.length > 0) void search(suggest);
    // on opening only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="mgr-modal" role="dialog" aria-label="1C dan topish" data-testid="erp-picker">
      <div className="mgr-card mgr-modal-card">
        <header className="mgr-modal-head">
          <h3>
            1C dan topish
            {scope?.group && (
              <small className="mgr-sub" data-testid="erp-scope">
                {' '}
                · faqat {SCOPE_LABEL[scope.sub ?? scope.group]}
              </small>
            )}
          </h3>
          <Button variant="secondary" onClick={onClose}>
            Yopish
          </Button>
        </header>
        <form className="mgr-toolbar" onSubmit={find}>
          <input
            type="search"
            autoFocus
            value={q}
            placeholder="Nomi yoki artikul: masalan «ЛДСП 16 белый», «MASTER 18MM»"
            onChange={(e) => setQ(e.target.value)}
            data-testid="erp-q"
          />
          <Button variant="primary" type="submit" disabled={busy || q.trim().length < 2}>
            {busy ? 'Qidirilmoqda…' : 'Qidirish'}
          </Button>
        </form>
        {error && (
          <p className="mgr-error" role="alert">
            {error}
          </p>
        )}
        {items && items.length === 0 && <p className="mgr-note">Hech narsa topilmadi.</p>}
        {items && items.length > 0 && (
          <ul className="mgr-erp-list">
            {items.map((it) => (
              <li key={it.key}>
                <button
                  type="button"
                  // an item without an article is linked by its key; its name stands for the code
                  onClick={() => onPick(it.article || it.name.slice(0, 60), it.key, it)}
                  data-testid={`erp-item-${it.article || it.key}`}
                >
                  <span>{it.name}</span>
                  <small>
                    {it.article ? `artikul ${it.article}` : "artikuli yo'q"}
                    {it.unit && ` · ${it.unit}`}
                    {it.kind && ` · ${it.kind}`}
                  </small>
                  {prices && <b data-testid={`erp-price-${it.key}`}>{priceText(it.key)}</b>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

// D-30: the 1C prices into the price list - shared with the daily refresh (server/erpRefresh.ts)
export { acceptHeld, applyErpPrices, erpRefs, linkErp, type ErpApplyResult } from './erpApply';

/** D-34: the eman.uz pictures of the shown 1C articles (loaded after the list) */
export function usePictures(articles: string[]): Record<string, string | null> {
  const api = useContext(ErpContext);
  const [pics, setPics] = useState<Record<string, string | null>>({});
  const key = articles.filter(Boolean).join('|');
  useEffect(() => {
    if (!api || !key) return;
    let live = true;
    void api.pictures(key.split('|').slice(0, 60)).then((r) => {
      if (live && r.ok) setPics((p) => ({ ...p, ...r.value }));
    });
    return () => {
      live = false;
    };
  }, [api, key]);
  return pics;
}

/** D-34: a small picture of a 1C item from eman.uz (nothing when it has none) */
export function ErpThumb({ src, alt }: { src: string | null | undefined; alt: string }) {
  if (!src) return <span className="mgr-thumb mgr-thumb-empty" aria-hidden="true" />;
  return <img className="mgr-thumb" src={src} alt={alt} loading="lazy" />;
}

/** D-34: "take the eman.uz picture" in the add forms; returns the stored URL or undefined */
export function PictureChoice({
  src,
  take,
  setTake,
}: {
  src: string | null | undefined;
  take: boolean;
  setTake: (v: boolean) => void;
}) {
  if (!src) return <p className="mgr-note">eman.uz da bu mahsulotning rasmi yo&apos;q.</p>;
  return (
    <label className="mgr-inline mgr-pic-choice">
      <img className="mgr-pic" src={src} alt="" />
      <span>
        <input
          type="checkbox"
          checked={take}
          onChange={(e) => setTake(e.target.checked)}
          data-testid="erp-take-picture"
        />{' '}
        eman.uz dagi rasmini olish
      </span>
    </label>
  );
}
