import { ChevronRight, Folder, FolderOpen } from 'lucide-react';
import { useContext, useEffect, useRef, useState } from 'react';
import type { PriceList } from '@dafna/engine';
import { Button } from '../ui/Button';
import { notBoard } from './boardType';
import { ColorField } from './ColorField';
import {
  ERP_ERRORS,
  ErpContext,
  ErpThumb,
  PictureChoice,
  pictureWarning,
  usePictures,
  type KindGroup,
  type SearchScope,
} from './erp';
import {
  THICKNESS,
  cleanName,
  guessFromName,
  quickDraft,
  somPrice,
  type ErpKind,
  type ErpRow,
} from './erpGuess';
import { NEW_MATERIAL, money, type CatalogDraft, type MaterialDraft } from './model';
import { sameBoard } from './sameBoard';

/**
 * Founder 2026-12-30 ("1C katalogini alohida qilmasdan, materiallarni o'zidan search qiladigan
 * qilsak ... 2 ta ish bo'lmasligi uchun"): Dafna's 1C under the list of "Materiallar", "Furnitura"
 * and "Xizmatlar". The page's one search box looks in the list and in 1C at once; what is found is
 * added to the list or linked to what stands there already, with its price. The 1C folders (D-31,
 * the former "1C katalogi" page) open in the place of the list.
 */
export type ShelfGroup = 'material' | 'hardware' | 'service';

/** where the page's search looks in 1C, one after another until something is found */
const SCOPES: Record<ShelfGroup, (SearchScope | undefined)[]> = {
  // never all of 1C: a film or a facade of the same decor is no board (founder 2026-12-23)
  material: [
    { group: 'material', sub: 'board' },
    { group: 'material', sub: 'edge' },
  ],
  hardware: [{ group: 'hardware' }, undefined],
  service: [{ sub: 'service' }, undefined],
};
const FOLDERS: Record<ShelfGroup, { id: KindGroup; label: string }[]> = {
  material: [
    { id: 'material', label: 'Materiallar' },
    { id: 'other', label: 'Boshqa' },
  ],
  hardware: [
    { id: 'hardware', label: 'Furnitura' },
    { id: 'other', label: 'Boshqa' },
  ],
  service: [{ id: 'other', label: 'Boshqa' }],
};
const PAGE = 50;
/** the server gives this many at most */
const MOST_FOUND = 30;
const WAIT_MS = 600;

/** what stands in the page's list: a 1C item may be linked to it */
export interface ShelfTarget {
  id: string;
  name: string;
  /** a board: a decor stands in the list once (founder 2026-12-23) */
  board?: { kind: string; thicknessMm: number };
  /** taken off the list: comes back when a 1C item is linked to it */
  off?: boolean;
}

/** D-42: a folder of the 1C tree (a group of top kinds, or a kind) */
type Node = { id: string; name: string; kind?: ErpKind; group?: KindGroup };

export function ErpShelf({
  group,
  query,
  browse,
  list,
  draft,
  setDraft,
  targets,
  link,
  notes,
  restore,
  onAdd,
}: {
  group: ShelfGroup;
  /** what stands in the page's search box */
  query: string;
  /** the 1C folders are open */
  browse: boolean;
  list: PriceList;
  draft: CatalogDraft;
  setDraft: (d: CatalogDraft) => void;
  targets: ShelfTarget[];
  /** useErpLink of the page: links and takes the price; `notes` say what 1C gave */
  link: (id: string, article: string, key?: string) => Promise<void>;
  notes: Record<string, string>;
  /** puts an item back on the list */
  restore?: (id: string) => void;
  /** adds one item the page's own way (a fitting's form, a service's row); boards have theirs here */
  onAdd?: (row: ErpRow, picture?: string) => void;
}) {
  const api = useContext(ErpContext);
  const groupOfKind = (k: ErpKind): KindGroup => list.erpKindGroups?.[k.key] ?? k.group ?? 'other';
  /** the tree: kinds under each loaded kind ('' = the top), which folders are open */
  const [children, setChildren] = useState<Record<string, ErpKind[]>>({});
  const [expanded, setExpanded] = useState<Set<string>>(
    () => new Set([`g:${FOLDERS[group][0]!.id}`]),
  );
  const [loadingKind, setLoadingKind] = useState<string | null>(null);
  /** D-50: items per kind (sub-kinds included); null until 1C answers (they come after the tree) */
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  /** the folder whose items are shown */
  const [selected, setSelected] = useState<{ kind: ErpKind; group: KindGroup | null } | null>(null);
  const [rows, setRows] = useState<ErpRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [skip, setSkip] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  /** the item the last 1C item was linked to: what 1C gave for it is said here too */
  const [linked, setLinked] = useState<string | null>(null);
  /** found outside the page's own part of 1C */
  const [wide, setWide] = useState(false);
  const [adding, setAdding] = useState<ErpRow | null>(null);
  const [checked, setChecked] = useState<Set<string>>(() => new Set());
  /** a request started later wins over the answer of an earlier one */
  const run = useRef(0);

  // D-34: eman.uz pictures of the rows shown
  const pics = usePictures((rows ?? []).map((r) => r.article));

  const clear = () => {
    run.current++;
    setRows(null);
    setBusy(false);
    setError(null);
    setNote(null);
    setLinked(null);
    setWide(false);
    setChecked(new Set());
  };

  // the page's search: in 1C too, a moment after the last letter
  const q = query.trim();
  useEffect(() => {
    if (browse) return;
    clear();
    if (!api || q.length < 3) return;
    const mine = run.current;
    setBusy(true);
    const timer = setTimeout(() => {
      void (async () => {
        let found: ErpRow[] = [];
        let scope: SearchScope | undefined;
        for (scope of SCOPES[group]) {
          const r = await api.find(q, scope);
          if (mine !== run.current) return;
          if (!r.ok) {
            setBusy(false);
            return setError(ERP_ERRORS[r.code] ?? ERP_ERRORS.network!);
          }
          found = r.value;
          if (found.length > 0) break;
        }
        setBusy(false);
        setRows(found);
        setTotal(found.length);
        setWide(found.length > 0 && scope === undefined);
      })();
    }, WAIT_MS);
    return () => clearTimeout(timer);
  }, [api, q, browse, group]);

  /** loads the kinds under a kind ('' = the top) once */
  const loadKinds = async (parent: string) => {
    if (!api || children[parent]) return;
    setLoadingKind(parent);
    const r = await api.kinds(parent);
    setLoadingKind(null);
    if (!r.ok) return setError(ERP_ERRORS[r.code] ?? ERP_ERRORS.network!);
    setChildren((c) => ({ ...c, [parent]: r.value }));
  };

  // the folders are read when they are opened
  useEffect(() => {
    if (!browse || !api) return;
    clear();
    setSelected(null);
    void loadKinds('');
    // D-50: the numbers next to the folders (a slower read; the tree does not wait for it)
    let live = true;
    if (!counts)
      void api.counts().then((r) => {
        if (live && r.ok) setCounts(r.value);
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, browse]);

  /** D-50: a kind's items, or a group's (the sum of its top kinds) */
  const countOf = (n: Node): number | null => {
    if (!counts) return null;
    if (n.kind) return counts[n.kind.key] ?? 0;
    return (children[''] ?? [])
      .filter((k) => groupOfKind(k) === n.group)
      .reduce((sum, k) => sum + (counts[k.key] ?? 0), 0);
  };

  // the items of the folder chosen
  useEffect(() => {
    if (!api || !browse || !selected) return;
    const mine = ++run.current;
    setBusy(true);
    setError(null);
    void api.items(selected.kind.key, skip).then((r) => {
      if (mine !== run.current) return;
      setBusy(false);
      if (!r.ok) return setError(ERP_ERRORS[r.code] ?? ERP_ERRORS.network!);
      setRows(r.value.items);
      setTotal(r.value.total);
    });
  }, [api, browse, selected, skip]);

  if (!api) return null;
  if (!browse && q.length < 3) return null;

  /** what of ours this 1C item stands for: the id, or a board / fitting not saved yet */
  const linkOf = ({ article, key }: ErpRow): { id?: string } | null => {
    // ADR-045: by the exact item; by the article only for a link made before keys were kept
    const id = Object.entries(list.erpCodes ?? {}).find(([i, a]) =>
      list.erpKeys?.[i] ? list.erpKeys[i] === key : a !== '' && a === article,
    )?.[0];
    if (id && targets.some((x) => x.id === id)) return { id };
    return [...draft.materials, ...draft.hardware].some((x) => x.erpKey === key) ? {} : null;
  };

  /** user 2026-12-23: the board of this name the list already has (a name only once) */
  const twinOf = (r: ErpRow, fresh = draft.materials): { id?: string; name: string } | null => {
    if (group !== 'material' || notBoard(r.name)) return null;
    const { kind, thicknessMm } = guessFromName(r.name);
    const is = (m: { name: string; kind: string; thicknessMm: number }) =>
      m.kind === kind && sameBoard(m, { name: r.name, thicknessMm });
    return (
      targets.find((x) => x.board && is({ name: x.name, ...x.board })) ??
      fresh.filter((m) => m.id === undefined).find(is) ??
      null
    );
  };

  const nameOf = (id: string) => targets.find((x) => x.id === id)?.name ?? id;
  const linkTo = (r: ErpRow, id: string) => {
    if (targets.find((x) => x.id === id)?.off) restore?.(id);
    setNote(null);
    setLinked(id);
    // an item without an article is linked by its key; its name stands for the code
    void link(id, r.article || r.name.slice(0, 40), r.key);
  };

  /** D-34: the eman.uz picture goes into our photo store first; `warning` = why it did not */
  const copyOf = async (r: ErpRow): Promise<{ url?: string; code?: string }> => {
    if (!pics[r.article]) return {};
    const c = await api.copyPicture(r.article);
    return c.ok ? { url: c.value } : { code: c.code };
  };

  const add = async (r: ErpRow) => {
    setLinked(null);
    setNote(null);
    if (!onAdd) return setAdding(r);
    setBusy(true);
    const picture = group === 'hardware' ? await copyOf(r) : {};
    setBusy(false);
    if (picture.code) setNote(`${pictureWarning(picture.code)}.`);
    onAdd(r, picture.url);
  };

  /** D-42: several at once, each as its 1C name tells (quickDraft) */
  const addAll = async (chosen: ErpRow[]) => {
    let next = draft;
    let taken = 0;
    let noPicture = 0;
    let pictureCode = '';
    const skipped: string[] = [];
    setBusy(true);
    for (const r of chosen) {
      if (linkOf(r)) continue;
      const where = group === 'material' ? (selected?.group ?? 'material') : 'hardware';
      const plain = quickDraft(r, where, list);
      if (!plain || twinOf(r, next.materials)) {
        skipped.push(r.name);
        continue;
      }
      const picture = await copyOf(r);
      if (picture.code) {
        noPicture++;
        pictureCode = picture.code;
      }
      const d = quickDraft(r, where, list, picture.url)!;
      next =
        d.type === 'material'
          ? { ...next, materials: [...next.materials, d.item] }
          : { ...next, hardware: [...next.hardware, d.item] };
      taken++;
    }
    setBusy(false);
    if (taken > 0) setDraft(next);
    setChecked(new Set());
    setNote(
      [
        taken > 0 && `${taken} tasi ro'yxatga qo'shildi, «Saqlash»ni bosing`,
        skipped.length > 0 &&
          `${skipped.length} tasini birdaniga qo'shib bo'lmadi (turi aniq emas yoki shu nomlisi bor), ularni bittalab qo'shing`,
        noPicture > 0 && `${noPicture} ta: ${pictureWarning(pictureCode)}`,
      ]
        .filter(Boolean)
        .join('. ') || null,
    );
  };

  const nodeKids = (n: Node): Node[] => {
    if (n.group)
      return (children[''] ?? [])
        .filter((k) => groupOfKind(k) === n.group)
        .map((k) => ({ id: k.key, name: k.name, kind: k }));
    if (n.kind?.folder)
      return (children[n.kind.key] ?? []).map((k) => ({ id: k.key, name: k.name, kind: k }));
    return [];
  };

  const open = (n: Node, path: Node[]) => {
    if (n.group || n.kind?.folder) {
      const isOpen = expanded.has(n.id);
      const next = new Set(expanded);
      if (isOpen) next.delete(n.id);
      else next.add(n.id);
      setExpanded(next);
      if (n.kind?.folder && !isOpen) void loadKinds(n.kind.key);
      return;
    }
    if (n.kind) {
      clear();
      setSkip(0);
      setSelected({ kind: n.kind, group: path.find((p) => p.group)?.group ?? null });
    }
  };

  const renderNode = (n: Node, path: Node[], depth: number) => {
    const isFolder = !!(n.group || n.kind?.folder);
    const isOpen = expanded.has(n.id);
    const active = selected?.kind ? selected.kind.key === n.kind?.key : false;
    const kids = isOpen ? nodeKids(n) : [];
    return (
      <li key={n.id}>
        <button
          type="button"
          className={active ? 'mgr-tree-item active' : 'mgr-tree-item'}
          style={{ paddingLeft: 8 + depth * 16 }}
          onClick={() => open(n, [...path, n])}
          aria-expanded={isFolder ? isOpen : undefined}
          data-testid={`erp-kind-${n.name}`}
        >
          {isFolder ? (
            <ChevronRight
              className={isOpen ? 'mgr-icon mgr-chev open' : 'mgr-icon mgr-chev'}
              aria-hidden
            />
          ) : (
            <span className="mgr-chev-space" aria-hidden="true" />
          )}
          {isFolder && isOpen ? (
            <FolderOpen className="mgr-icon" aria-hidden />
          ) : (
            <Folder className="mgr-icon" aria-hidden />
          )}
          <span className="mgr-tree-name">{n.name}</span>
          {countOf(n) !== null && (
            <span className="mgr-tree-count" data-testid={`erp-count-${n.name}`}>
              {countOf(n)}
            </span>
          )}
        </button>
        {isOpen && (
          <ul>
            {n.kind && loadingKind === n.kind.key && (
              <li className="mgr-tree-note" style={{ paddingLeft: 32 + depth * 16 }}>
                Yuklanmoqda…
              </li>
            )}
            {kids.map((k) => renderNode(k, [...path, n], depth + 1))}
          </ul>
        )}
      </li>
    );
  };

  /** what can be done with a 1C item */
  const actions = (r: ErpRow) => {
    const l = linkOf(r);
    const target = l?.id ? targets.find((x) => x.id === l.id) : undefined;
    if (target?.off)
      return (
        <Button
          variant="secondary"
          onClick={() => restore?.(target.id)}
          data-testid={`erp-back-${r.article || r.key}`}
        >
          Ro&apos;yxatga qaytarish
        </Button>
      );
    if (l)
      return (
        <span className="mgr-name">
          <b className="mgr-yes">Ro&apos;yxatda</b>
          <small>{target ? target.name : 'saqlanmagan'}</small>
        </span>
      );
    const twin = twinOf(r);
    if (twin)
      return twin.id ? (
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => linkTo(r, twin.id!)}
          data-testid={`erp-link-${r.article || r.key}`}
        >
          «{twin.name}»ga ulash
        </Button>
      ) : (
        <span className="mgr-sub">Shu nomlisi qo&apos;shilgan, saqlanmagan</span>
      );
    const canAdd = group !== 'material' || !notBoard(r.name);
    return (
      <span className="mgr-inline">
        {canAdd && (
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => void add(r)}
            data-testid={`erp-add-${r.article || r.key}`}
          >
            Qo&apos;shish
          </Button>
        )}
        <select
          value=""
          disabled={busy}
          onChange={(e) => linkTo(r, e.target.value)}
          aria-label={`${r.name}: ro'yxatdagisiga ulash`}
          data-testid={`erp-to-${r.article || r.key}`}
        >
          <option value="">Boriga ulash…</option>
          {targets
            .filter((x) => !x.off)
            .map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
                {x.board ? `, ${x.board.thicknessMm} mm` : ''}
              </option>
            ))}
        </select>
      </span>
    );
  };

  const shown = rows ?? [];
  // a service is added one by one: how it is counted must be looked at
  const many = group !== 'service';
  const free = shown.filter((r) => r.article && !linkOf(r));
  const chosen = free.filter((r) => checked.has(r.key));
  const says = linked ? notes[linked] : null;

  const results = (
    <div className="mgr-erp-main">
      {chosen.length > 0 && (
        <div className="mgr-bulk" data-testid="erp-bulk">
          <strong>{chosen.length} ta tanlandi</strong>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => void addAll(chosen)}
            data-testid="erp-bulk-show"
          >
            Hammasini qo&apos;shish
          </Button>
          <Button variant="secondary" onClick={() => setChecked(new Set())}>
            Bekor qilish
          </Button>
        </div>
      )}
      {error && (
        <p className="mgr-error" role="alert">
          {error}
        </p>
      )}
      {(note || says) && (
        <p className="mgr-note mgr-erp-note" role="status" data-testid="erp-note">
          {says ? `${nameOf(linked!)}. ${says}` : note}
        </p>
      )}
      {wide && (
        <p className="mgr-note" data-testid="erp-wide">
          1C ning {group === 'hardware' ? 'furnitura' : 'xizmatlar'} bo&apos;limida topilmadi, bular
          boshqa bo&apos;limlardan.
        </p>
      )}
      {!error && (
        <div className="mgr-card mgr-table-wrap">
          {!rows ? (
            <p className="mgr-empty">
              {busy ? '1C dan qidirilmoqda…' : 'Chapdagi papkadan bo‘limni tanlang.'}
            </p>
          ) : rows.length === 0 ? (
            <p className="mgr-empty" data-testid="erp-none">
              {browse
                ? "Bu papka bo'sh."
                : "1C dan topilmadi. Boshqacha yozib ko'ring yoki qo'lda qo'shing."}
            </p>
          ) : (
            <table className="mgr-table">
              <thead>
                <tr>
                  {many && (
                    <th className="mgr-col-check">
                      <input
                        type="checkbox"
                        aria-label="Hammasini tanlash"
                        disabled={free.length === 0}
                        checked={free.length > 0 && chosen.length === free.length}
                        onChange={(e) =>
                          setChecked(new Set(e.target.checked ? free.map((r) => r.key) : []))
                        }
                      />
                    </th>
                  )}
                  <th>1C dagi nomi</th>
                  <th>Artikul</th>
                  <th className="mgr-num">Narxi</th>
                  <th className="mgr-num">Qoldiq</th>
                  <th>Ro&apos;yxatga</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr
                    key={r.key}
                    className={checked.has(r.key) ? 'checked' : undefined}
                    data-testid={`erp-row-${r.article || r.key}`}
                  >
                    {many && (
                      <td className="mgr-col-check">
                        <input
                          type="checkbox"
                          aria-label={`${r.name}: tanlash`}
                          disabled={!free.includes(r)}
                          checked={checked.has(r.key)}
                          onChange={(e) => {
                            const next = new Set(checked);
                            if (e.target.checked) next.add(r.key);
                            else next.delete(r.key);
                            setChecked(next);
                          }}
                        />
                      </td>
                    )}
                    <td>
                      <span className="mgr-erp-row">
                        {many && <ErpThumb src={pics[r.article]} alt="" />}
                        <span className="mgr-name">
                          {r.name}
                          <small>{r.unit}</small>
                        </span>
                      </span>
                    </td>
                    <td>{r.article || '—'}</td>
                    <td className="mgr-num">
                      {r.price ? `${money(r.price)} ${r.currency ?? ''}` : '—'}
                    </td>
                    <td className="mgr-num">{r.stock ?? '—'}</td>
                    <td>{actions(r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {browse && selected && rows && total > PAGE && (
            <footer className="mgr-pager">
              <span className="mgr-count">
                {skip + 1}–{Math.min(skip + PAGE, total)} / {total} ta
              </span>
              <span className="mgr-inline">
                <Button
                  variant="secondary"
                  disabled={skip === 0 || busy}
                  onClick={() => setSkip(Math.max(0, skip - PAGE))}
                  aria-label="Oldingi sahifa"
                >
                  ‹
                </Button>
                <span className="mgr-count">
                  {Math.floor(skip / PAGE) + 1} / {Math.ceil(total / PAGE)}
                </span>
                <Button
                  variant="secondary"
                  disabled={skip + PAGE >= total || busy}
                  onClick={() => setSkip(skip + PAGE)}
                  aria-label="Keyingi sahifa"
                >
                  ›
                </Button>
              </span>
            </footer>
          )}
        </div>
      )}
      {!browse && rows && rows.length >= MOST_FOUND && (
        <p className="mgr-note">
          Birinchi {MOST_FOUND} tasi ko&apos;rsatildi. Kerakligi bo&apos;lmasa, nomini
          to&apos;liqroq yoki artikulini yozing.
        </p>
      )}
    </div>
  );

  return (
    <section className="mgr-shelf" aria-label="1C dan" data-testid="mgr-erp-shelf">
      <h3>{browse ? '1C papkalari' : `1C dan: «${q}»`}</h3>
      {browse ? (
        <div className="mgr-erp-layout">
          <nav className="mgr-card mgr-tree" aria-label="1C papkalari" data-testid="erp-kinds">
            <p className="mgr-tree-title">Papkalar</p>
            {!children[''] && loadingKind === '' && <p className="mgr-tree-note">Yuklanmoqda…</p>}
            <ul>
              {FOLDERS[group].map((g) =>
                renderNode({ id: `g:${g.id}`, name: g.label, group: g.id }, [], 0),
              )}
            </ul>
          </nav>
          {results}
        </div>
      ) : (
        results
      )}
      {adding && (
        <AddBoard
          row={adding}
          picture={pics[adding.article]}
          list={list}
          onCancel={() => setAdding(null)}
          onAdd={(m, warning) => {
            setDraft({ ...draft, materials: [...draft.materials, m] });
            setAdding(null);
            // D-53: the item is added; a picture that was not saved is said
            setNote(
              `«${m.name}» ro'yxatga qo'shildi${warning ? `. ${warning}` : ''}. «Saqlash»ni bosing.`,
            );
          }}
        />
      )}
    </section>
  );
}

/** the form that turns a 1C item into a board of the site */
function AddBoard({
  row,
  picture,
  list,
  onAdd,
  onCancel,
}: {
  row: ErpRow;
  /** D-34: its eman.uz picture */
  picture?: string | null;
  list: PriceList;
  /** D-53: `warning` = the picture was not saved (why) */
  onAdd: (m: MaterialDraft, warning?: string) => void;
  onCancel: () => void;
}) {
  const api = useContext(ErpContext);
  const [take, setTake] = useState(true);
  const [busy, setBusy] = useState(false);
  const g = guessFromName(row.name);
  const [kind, setKind] = useState<'ldsp' | 'mdf'>(g.kind === 'mdf' ? 'mdf' : 'ldsp');
  const [name, setName] = useState(cleanName(row.name));
  const [brand, setBrand] = useState(g.brand);
  const [thicknessMm, setThickness] = useState(g.thicknessMm);
  const [colorHex, setColor] = useState(NEW_MATERIAL.colorHex);
  const [group, setGroup] = useState<'wood' | 'plain'>(g.group);
  const [usage, setUsage] = useState<MaterialDraft['usage']>(['corpus', 'door', 'top']);
  const price = somPrice(row, list, g.sheet);

  const add = async () => {
    // D-34: the eman.uz picture is copied into our photo store first
    let pic: string | undefined;
    let warning: string | undefined;
    if (take && picture && api) {
      setBusy(true);
      const r = await api.copyPicture(row.article);
      setBusy(false);
      if (r.ok) pic = r.value;
      else warning = pictureWarning(r.code);
    }
    onAdd(
      {
        ...NEW_MATERIAL,
        kind,
        name,
        brand,
        code: '',
        thicknessMm,
        colorHex,
        group,
        grain: group === 'wood',
        usage,
        note: `1C: ${row.name}`.slice(0, 200),
        erpArticle: row.article || row.name.slice(0, 40),
        erpKey: row.key,
        erpPrice: price,
        erpSheet: g.sheet,
        erpPicture: pic,
      },
      warning,
    );
  };

  return (
    <div className="mgr-modal" role="dialog" aria-label="Ro'yxatga qo'shish" data-testid="erp-add">
      <div className="mgr-card mgr-modal-card">
        <header className="mgr-modal-head">
          <h3>Ro&apos;yxatga qo&apos;shish</h3>
          <Button variant="secondary" onClick={onCancel}>
            Bekor qilish
          </Button>
        </header>
        <p className="mgr-note">
          1C: {row.name} · artikul {row.article}
          {price !== undefined && ` · ${money(price)} so'm / list`}
        </p>
        <PictureChoice src={picture} take={take} setTake={setTake} />
        <div className="mgr-grid">
          <label className="mgr-field">
            <span>Turi</span>
            <select value={kind} onChange={(e) => setKind(e.target.value as 'ldsp' | 'mdf')}>
              <option value="ldsp">LDSP</option>
              <option value="mdf">MDF / LMDF</option>
            </select>
          </label>
          <label className="mgr-field">
            <span>Saytdagi nomi</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              data-testid="erp-add-name"
            />
          </label>
          <label className="mgr-field">
            <span>Brend</span>
            <input value={brand} onChange={(e) => setBrand(e.target.value)} />
          </label>
          <label className="mgr-field">
            <span>Qalinligi</span>
            <select value={thicknessMm} onChange={(e) => setThickness(Number(e.target.value))}>
              {THICKNESS.map((t) => (
                <option key={t} value={t}>
                  {t} mm
                </option>
              ))}
            </select>
          </label>
          <div className="mgr-field">
            <span>Rangi</span>
            <span className="mgr-color">
              <ColorField value={colorHex} onChange={setColor} />
            </span>
          </div>
          <label className="mgr-field">
            <span>Guruh</span>
            <select value={group} onChange={(e) => setGroup(e.target.value as 'wood' | 'plain')}>
              <option value="plain">Bir rang</option>
              <option value="wood">Yog&apos;och</option>
            </select>
          </label>
          <fieldset className="mgr-field">
            <span>Qayerda</span>
            {(
              [
                ['corpus', 'Korpus'],
                ['door', 'Fasad / eshik'],
                ['top', 'Stoleshnitsa'],
              ] as const
            ).map(([u, label]) => (
              <label key={u} className="mgr-inline">
                <input
                  type="checkbox"
                  checked={usage.includes(u)}
                  onChange={(e) =>
                    setUsage(e.target.checked ? [...usage, u] : usage.filter((x) => x !== u))
                  }
                />
                {label}
              </label>
            ))}
          </fieldset>
        </div>
        <p className="mgr-note">
          Rasm dekor fotosi bo&apos;ladi (1 m × 1 m deb olinadi): o&apos;lchamini «Materiallar»
          bo&apos;limida to&apos;g&apos;rilaysiz.
        </p>
        <Button
          variant="primary"
          onClick={() => void add()}
          disabled={busy || !name.trim() || usage.length === 0}
          data-testid="erp-add-confirm"
        >
          Qo&apos;shish
        </Button>
      </div>
    </div>
  );
}
