import { boardSub } from './boardType';
import { ColorField } from './ColorField';
import {
  FAMILY_BOARDS,
  allMaterials,
  type Material,
  type MaterialTexture,
  type PriceList,
} from '@dafna/engine';
import { X } from 'lucide-react';
import { useContext, useMemo, useState } from 'react';
import { translate } from '../i18n/I18n';
import { Button } from '../ui/Button';
import { usePriceMatch } from './PriceMatch';
import { b2bFixedBoards, isReal, pricedParts, sourceOfPart, type Part } from './realPrices';
import { boardPlaces, sameBoard, usedBoards } from './sameBoard';
import { TrialBoards } from './TrialBoards';
import { ErpCodeInput, ErpContext, pictureWarning, useErpLink } from './erp';
import { ErpShelf, type ShelfTarget } from './ErpShelf';
import { ListSearch } from './ListSearch';
import {
  EDGE_BAND_KEY,
  KIND_LABEL,
  draftRef,
  USAGE,
  defaultSheet,
  money,
  ERRORS,
  type CatalogDraft,
  type MaterialDraft,
  type UploadTexture,
} from './model';
import { averageLuminance, darkPhotoWarning, shrinkImage } from './image';
import { useMoney } from './money';
import { OffList } from './OffList';
import { forget, isOutside, offList } from './outside';

/**
 * D-20 "Materiallar": every board (the built-in catalog and the ones added here) with all its
 * data, its 1C code and its sheet price; the edge band price on top. A row opens its card.
 * A built-in board's catalog data is fixed (versioned catalog); an added board's construction
 * data (kind, thickness, usage, grain, moisture) is locked once saved.
 */
interface Row {
  key: string;
  /** saved id (built-in or added); undefined = new, not saved yet */
  id?: string;
  builtIn: boolean;
  draftIndex?: number;
  name: string;
  code?: string;
  brand?: string;
  kind: string;
  thicknessMm: number;
  colorHex: string;
  grain: boolean;
  moisture: boolean;
  usage: string;
  visible: boolean;
  /** it is in a price: sold on the site, or offered in B2B's own furniture */
  priced: boolean;
}

const usageOf = (m: Material) =>
  m.kind === 'hdf'
    ? 'Orqa devor, tortma tagi'
    : FAMILY_BOARDS.has(m.id)
      ? 'Oila modellari (Bazis)'
      : m.kind === 'mdf'
        ? 'Fasad'
        : 'Korpus / fasad';

/**
 * The boards of the page; `repeats`: the names of added boards that repeat a board shown; `off`:
 * the ones taken off the list
 */
function rows(
  draft: CatalogDraft,
  priced: ReadonlySet<string>,
): { shown: Row[]; repeats: string[]; off: Row[] } {
  // D-35: of the built-in boards only the back panel (HDF) stays; the demo decors are gone -
  // the boards come from 1C. ADR-025: + the boards of the family models (MODEST
  // Kashemir), so the office links each to its 1C article. User 2026-12-23: only what the sold
  // models use, and a name only once. 2026-12-30: + the boards of B2B's own furniture, last: every
  // board is priced here
  const used = usedBoards(draft.collections);
  const isOff = (r: Row) =>
    r.id !== undefined && !!draft.offList?.includes(r.id) && !used.has(r.id);
  const all: Row[] = allMaterials.materials
    .filter(
      (m) => !m.id.startsWith('x_') && (m.kind === 'hdf' || used.has(m.id) || priced.has(m.id)),
    )
    .sort((a, b) => Number(used.has(b.id)) - Number(used.has(a.id)))
    .map((m) => ({
      key: m.id,
      id: m.id,
      builtIn: true,
      name: translate('uz', m.decorName),
      code: m.code,
      brand: undefined,
      kind: m.kind,
      thicknessMm: m.thicknessMm,
      colorHex: m.colorHex,
      grain: m.group === 'wood',
      moisture: /moisture/.test(m.id),
      usage: used.has(m.id) || m.kind === 'hdf' ? usageOf(m) : 'B2B mebeli',
      visible: m.customerVisible,
      priced: used.has(m.id) || priced.has(m.id),
    }));
  const mine: Row[] = draft.materials.map((m, i) => ({
    key: m.id ?? `new-${i}`,
    id: m.id,
    builtIn: false,
    draftIndex: i,
    name: m.name || '(nomsiz)',
    code: m.code,
    brand: m.brand,
    kind: m.kind,
    thicknessMm: m.thicknessMm,
    colorHex: m.colorHex,
    grain: m.grain === true,
    moisture: m.moistureResistant === true,
    usage: USAGE.filter((u) => m.usage.includes(u.value))
      .map((u) => u.label)
      .join(', '),
    visible: m.visible,
    priced: m.id !== undefined && (m.visible || used.has(m.id)),
  }));
  const builtIn = all.filter((r) => !isOff(r));
  const added = mine.filter((r) => !isOff(r));
  // an added board that repeats one shown is left out, unless a collection sells it (or it is new)
  const inUse = (r: Row) => r.id === undefined || used.has(r.id);
  const repeat = (r: Row, i: number) =>
    !inUse(r) &&
    (builtIn.some((x) => sameBoard(x, r)) ||
      added.some((x, j) => j !== i && sameBoard(x, r) && (inUse(x) || j < i)));
  return {
    shown: [...added.filter((r, i) => !repeat(r, i)), ...builtIn],
    repeats: added.filter(repeat).map((r) => r.name),
    off: [...mine, ...all].filter(isOff),
  };
}

/**
 * The 1C items the founder named for boards whose name on the site is another one (2026-12-23,
 * 2026-12-25): searched first
 */
const NAMED_IN_1C: Record<string, string> = {
  hdf_white_3: 'ЛХДФ Белый Апельсин Premium',
  ldsp_white_16: '4,575 Белый фасадный PE',
  ldsp_white_ufa_0100_16: '4,575 Белый фасадный SM',
  ldsp_oak_sonoma_16: '4,575 Дуб Сонома',
  egger_u963_st9_16: '4,575 Антрацит',
};

/**
 * ADR-045: what a board is looked for in 1C with: its article (the supplier's number after "#", or
 * the maker's code without the maker), then its name - always the original one
 */
export function erpQueries(row: Pick<Row, 'id' | 'name' | 'code' | 'kind'>): string[] {
  const code = row.code ?? '';
  const article = /#\s*(.+)$/.exec(code)?.[1] ?? code.replace(/^(egger|kronospan)\s+/i, '');
  const name = row.kind === 'hdf' ? `ХДФ ${row.name}` : row.name;
  return [NAMED_IN_1C[row.id ?? ''] ?? '', article, name]
    .map((x) => x.trim())
    .filter((x) => x.length >= 2);
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="mgr-field">
      <span>{label}</span>
      {children}
    </label>
  );
}

function YesNo({ v }: { v: boolean }) {
  return <span className={v ? 'mgr-yes' : 'mgr-no'}>{v ? 'Ha' : "Yo'q"}</span>;
}

export function MaterialsSection({
  list,
  edit,
  draft,
  setDraft,
  uploadTexture,
  openKey,
  toOutside,
}: {
  /** the board whose card is open at once ("Tashqi tovarlar") */
  openKey?: string;
  /** opens "Tashqi tovarlar": what 1C does not have is added and priced there */
  toOutside?: () => void;
  list: PriceList;
  edit: (l: PriceList) => void;
  draft: CatalogDraft;
  setDraft: (d: CatalogDraft) => void;
  uploadTexture: UploadTexture;
}) {
  const typesPrice = useMoney();
  /** the 1C folders stand in the place of the list */
  const [browse, setBrowse] = useState(false);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('');
  const [open, setOpen] = useState<string | null>(openKey ?? null);
  const priced = useMemo(
    () => new Set(pricedParts().flatMap((p) => (p.kind === 'board' ? [p.id] : []))),
    [],
  );
  const { shown: all, repeats, off } = useMemo(() => rows(draft, priced), [draft, priced]);
  /** founder 2026-12-30: why a board cannot leave the list; null = it can */
  const places = useMemo(() => boardPlaces(draft.collections), [draft.collections]);
  const b2bFixed = useMemo(b2bFixedBoards, []);
  const staysFor = (id: string): string | null => {
    const at = [...(places.get(id) ?? []), ...(b2bFixed.has(id) ? ['B2B mebeli'] : [])];
    return at.length > 0 ? at.join(', ') : null;
  };
  const target = (r: Row): ShelfTarget => ({
    id: r.id!,
    name: r.name,
    board: { kind: r.kind, thicknessMm: r.thicknessMm },
  });
  const targets: ShelfTarget[] = [
    { id: EDGE_BAND_KEY, name: 'Kromka lentasi' },
    ...all.filter((r) => r.id).map(target),
    ...off.map((r) => ({ ...target(r), off: true })),
  ];
  const [gone, setGone] = useState<string | null>(null);
  const takeOff = (r: Row) => {
    setDraft(offList(draft, r.id!, true));
    setOpen(null);
    setGone(`«${r.name}» ro'yxatdan chiqarildi. «Saqlash»ni bosing.`);
  };
  /** founder 2027-01-01: the ones at a trial price, together */
  const trialBoards = all
    // one linked to 1C whose price waits (a jump, 1C silent) is no board without a price
    .filter((r) => r.id && r.kind !== 'hdf' && r.priced && !list.erpCodes?.[r.id])
    .filter((r) => !isReal(sourceOfPart({ id: r.id!, kind: 'board' }, list)))
    .map((r) => ({
      id: r.id!,
      name: r.name,
      note: [r.code, `${r.thicknessMm} mm`].filter(Boolean).join(', '),
      staysFor: staysFor(r.id!),
    }));
  const takeOffAll = (ids: string[]) => {
    setDraft(ids.reduce((d, id) => offList(d, id, true), draft));
    setOpen(null);
    setGone(`${ids.length} ta plita ro'yxatdan chiqarildi. «Saqlash»ni bosing.`);
  };
  const putBack = (id: string) => {
    setDraft(offList(draft, id, false));
    setGone(null);
  };
  const parts = useMemo<Part[]>(
    () => [
      { id: EDGE_BAND_KEY, kind: 'edge' },
      ...all.flatMap((r) => (r.id && r.priced ? [{ id: r.id, kind: 'board' as const }] : [])),
    ],
    [all],
  );
  const match = usePriceMatch(list, edit, parts);
  const q = query.trim().toLowerCase();
  const shown = all.filter(
    (r) =>
      match.shows(r.id) &&
      (!kind || r.kind === kind) &&
      (!q ||
        [r.name, r.code, r.brand, list.erpCodes?.[r.id ?? '']].join(' ').toLowerCase().includes(q)),
  );

  const sheet = (id: string) => list.boardSheets?.[id] ?? { price: 0, ...defaultSheet(id) };
  const putSheet = (id: string, patch: Partial<ReturnType<typeof sheet>>) =>
    edit({ ...list, boardSheets: { ...list.boardSheets, [id]: { ...sheet(id), ...patch } } });
  /** a board not saved yet keeps its price and sheet in the draft */
  const newSheet = (m: MaterialDraft | undefined) =>
    m && { price: m.erpPrice ?? 0, ...defaultSheet(''), ...m.erpSheet };
  const { link: putErp, notes } = useErpLink(list, edit);
  const setM = (i: number, patch: Partial<MaterialDraft>) =>
    setDraft({
      ...draft,
      materials: draft.materials.map((m, j) => (j === i ? { ...m, ...patch } : m)),
    });

  const putTexture = (id: string, t: MaterialTexture | null) => {
    const textures = { ...draft.textures };
    if (t) textures[id] = t;
    else delete textures[id];
    setDraft({ ...draft, textures });
  };
  /** an unsaved new material can be dropped (a saved one is never deleted, only hidden) */
  const dropNew = (i: number) => {
    setDraft({
      ...draft,
      materials: draft.materials.filter((_, j) => j !== i),
      collections: forget(draft.collections, draftRef(draft.materials[i]!) ?? ''),
    });
    setOpen(null);
  };

  const openRow = open === null ? undefined : shown.find((r) => r.key === open);

  return (
    <section className="mgr-section" data-testid="mgr-materials">
      <header className="mgr-section-head">
        <div>
          <h2>Materiallar</h2>
          <p className="mgr-note">
            Plita va kromkaning narxi shu yerda kiritiladi. Pastdagi qidiruv ro&apos;yxatdan ham, 1C
            dan ham izlaydi: 1C dan qo&apos;shilganining narxi va list o&apos;lchami o&apos;zi
            keladi. 1C da yo&apos;g&apos;i «Tashqi tovarlar»da qo&apos;shiladi, narxi ham o&apos;sha
            yerda. Keyin plitani «Kolleksiyalar»da rang sifatida biriktiring. Qatorni bossangiz,
            kartochkasi ochiladi.
          </p>
        </div>
        <span className="mgr-inline">
          <Button variant="secondary" onClick={toOutside} data-testid="mgr-material-manual">
            1C&apos;da yo&apos;g&apos;ini qo&apos;shish
          </Button>
        </span>
      </header>

      {match.bar}
      <TrialBoards boards={trialBoards} onOff={takeOffAll} />

      <div className="mgr-card mgr-edge" data-testid="mgr-edge-band">
        <strong>Kromka lentasi {match.badge(EDGE_BAND_KEY)}</strong>
        <Field label="Narxi, 1 metr">
          <span className="mgr-input">
            <input
              type="number"
              min={0}
              value={list.edgePerM}
              readOnly={!typesPrice}
              onChange={(e) => edit({ ...list, edgePerM: Number(e.target.value) })}
              data-testid="mgr-edge-price"
            />
            <em>so&apos;m</em>
          </span>
        </Field>
        <Field label="1C kodi">
          <ErpCodeInput
            value={list.erpCodes?.[EDGE_BAND_KEY] ?? ''}
            onChange={(v, key) => void putErp(EDGE_BAND_KEY, v, key)}
            label="Kromka: 1C kodi"
            testId="mgr-erp-edge"
            exact={!!list.erpKeys?.[EDGE_BAND_KEY]}
            scope={{ group: 'material', sub: 'edge' }}
          />
        </Field>
        {notes[EDGE_BAND_KEY] && (
          <p className="mgr-note" role="status">
            {notes[EDGE_BAND_KEY]}
          </p>
        )}
        <p className="mgr-note">Kromkalash ishi «Xizmatlar» bo&apos;limida (1 metr uchun).</p>
      </div>

      <ListSearch
        value={query}
        onChange={setQuery}
        browse={browse}
        onBrowse={setBrowse}
        label="Materiallarni qidirish"
        testId="mgr-material-search"
        count={`${shown.length} ta`}
      >
        <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Turi bo'yicha">
          <option value="">Barcha turlar</option>
          <option value="ldsp">LDSP</option>
          <option value="mdf">MDF / LMDF</option>
          <option value="hdf">HDF</option>
        </select>
      </ListSearch>
      {gone && (
        <p className="mgr-note mgr-erp-note" role="status" data-testid="mgr-material-gone">
          {gone}
        </p>
      )}
      {repeats.length > 0 && (
        <p className="mgr-note" data-testid="mgr-material-repeats">
          Bir nomdagi plita bir marta ko&apos;rsatiladi. Hech bir modelda ishlatilmaydigan takrori:{' '}
          {repeats.join(', ')}.
        </p>
      )}

      {!browse && (
        <div className="mgr-card mgr-table-wrap">
          <table className="mgr-table mgr-rows">
            <thead>
              <tr>
                <th>Material</th>
                <th>Turi</th>
                <th>Qalinligi</th>
                <th>Tekstura</th>
                <th>1C kodi</th>
                <th>List, mm</th>
                <th>1 list narxi</th>
                <th>1 m²</th>
                <th>Holati</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const s = r.id ? sheet(r.id) : newSheet(draft.materials[r.draftIndex!]);
                const photo = r.id
                  ? draft.textures?.[r.id]?.url
                  : draft.materials[r.draftIndex!]?.erpPicture;
                const perM2 = s && s.price > 0 ? s.price / ((s.lengthMm * s.widthMm) / 1e6) : 0;
                const isOpen = open === r.key;
                return [
                  <tr
                    key={r.key}
                    className={isOpen ? 'mgr-row open' : 'mgr-row'}
                    onClick={() => setOpen(isOpen ? null : r.key)}
                    data-testid={`mgr-material-row-${r.key}`}
                  >
                    <td>
                      <span className="mgr-mat">
                        <span
                          className="mgr-swatch"
                          style={{
                            background: photo ? `center / cover url(${photo})` : r.colorHex,
                          }}
                        />
                        <span className="mgr-name">
                          {r.name}
                          <small>
                            {[r.brand, r.code].filter(Boolean).join(' · ') || '—'}
                            {!r.builtIn && <b className="mgr-badge">qo&apos;shilgan</b>}
                            {!r.id && <b className="mgr-badge warn">saqlanmagan</b>}
                            {r.usage === 'B2B mebeli' && <b className="mgr-badge">B2B</b>}
                          </small>
                          {r.id && match.line(r.id)}
                        </span>
                      </span>
                    </td>
                    <td>{KIND_LABEL[r.kind] ?? r.kind}</td>
                    <td>{r.thicknessMm} mm</td>
                    <td>
                      <YesNo v={r.grain} />
                    </td>
                    <td>{(r.id && list.erpCodes?.[r.id]) || '—'}</td>
                    <td>{s ? `${s.lengthMm} × ${s.widthMm}` : '—'}</td>
                    <td className="mgr-price-cell">
                      {s && s.price > 0 ? money(s.price) : '—'} {r.id && match.badge(r.id)}
                    </td>
                    <td>{perM2 > 0 ? money(perM2) : '—'}</td>
                    <td>
                      {r.visible ? (
                        <span className="mgr-yes">Sotuvda</span>
                      ) : r.priced ? (
                        <span title="Mijoz tanlamaydi, lekin narxga kiradi">Narxga kiradi</span>
                      ) : (
                        <span className="mgr-no">Yashirin</span>
                      )}
                    </td>
                  </tr>,
                ];
              })}
            </tbody>
          </table>
          {shown.length === 0 && (
            <p className="mgr-empty">Ro&apos;yxatda bunday material yo&apos;q.</p>
          )}
        </div>
      )}
      <ErpShelf
        group="material"
        query={query}
        browse={browse}
        list={list}
        draft={draft}
        setDraft={setDraft}
        targets={targets}
        link={putErp}
        notes={notes}
        restore={putBack}
      />
      {!browse && (
        <OffList
          items={off.map((r) => ({
            id: r.id!,
            name: r.name,
            note: `${KIND_LABEL[r.kind] ?? r.kind}, ${r.thicknessMm} mm`,
          }))}
          onBack={putBack}
        />
      )}
      {/* D-42: the open material on the right (Figma "Materiallar — tahrirlash (drawer)") */}
      {openRow && (
        <>
          <div className="mgr-drawer-backdrop" onClick={() => setOpen(null)} aria-hidden="true" />
          <aside className="mgr-drawer" role="dialog" aria-label={openRow.name || 'Yangi material'}>
            <header className="mgr-drawer-head">
              <div>
                <h2>{openRow.name || 'Yangi material'}</h2>
                <small>
                  {[
                    openRow.brand,
                    openRow.code,
                    openRow.id && list.erpCodes?.[openRow.id]
                      ? `1C: ${list.erpCodes[openRow.id]}`
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </div>
              <button
                type="button"
                className="mgr-close"
                onClick={() => setOpen(null)}
                aria-label="Yopish"
                data-testid="mgr-drawer-close"
              >
                <X className="mgr-icon" aria-hidden />
              </button>
            </header>
            <div className="mgr-drawer-body">
              <MaterialCard
                row={openRow}
                draft={
                  openRow.draftIndex !== undefined ? draft.materials[openRow.draftIndex] : undefined
                }
                setDraft={(patch) =>
                  openRow.draftIndex !== undefined && setM(openRow.draftIndex, patch)
                }
                sheet={
                  openRow.id
                    ? sheet(openRow.id)
                    : (newSheet(draft.materials[openRow.draftIndex!]) ?? null)
                }
                putSheet={(patch) => {
                  if (openRow.id) return putSheet(openRow.id, patch);
                  const { price, ...size } = {
                    ...newSheet(draft.materials[openRow.draftIndex!])!,
                    ...patch,
                  };
                  setM(openRow.draftIndex!, { erpPrice: price, erpSheet: size });
                }}
                erp={openRow.id ? (list.erpCodes?.[openRow.id] ?? '') : ''}
                erpExact={!!(openRow.id && list.erpKeys?.[openRow.id])}
                putErp={(v, key) => openRow.id && void putErp(openRow.id, v, key)}
                erpNote={openRow.id ? notes[openRow.id] : undefined}
                texture={openRow.id ? draft.textures?.[openRow.id] : undefined}
                putTexture={(t) => openRow.id && putTexture(openRow.id, t)}
                uploadTexture={uploadTexture}
                outside={!openRow.builtIn && isOutside(draft.materials[openRow.draftIndex!]!, list)}
                staysFor={openRow.id ? staysFor(openRow.id) : null}
                onOff={openRow.id ? () => takeOff(openRow) : undefined}
                onDrop={
                  openRow.draftIndex !== undefined && !openRow.id
                    ? () => dropNew(openRow.draftIndex!)
                    : undefined
                }
              />
            </div>
            <footer className="mgr-drawer-foot">
              <p className="mgr-note">«Saqlash» bosilganda saytga chiqadi</p>
              <Button variant="primary" onClick={() => setOpen(null)} data-testid="mgr-drawer-done">
                Tayyor
              </Button>
            </footer>
          </aside>
        </>
      )}
    </section>
  );
}

function MaterialCard({
  row,
  draft,
  setDraft,
  sheet,
  putSheet,
  erp,
  erpExact,
  putErp,
  erpNote,
  texture,
  putTexture,
  uploadTexture,
  onDrop,
  staysFor,
  onOff,
  outside,
}: {
  /** its price is typed on "Tashqi tovarlar" */
  outside: boolean;
  texture?: MaterialTexture;
  putTexture: (t: MaterialTexture | null) => void;
  uploadTexture: UploadTexture;
  onDrop?: () => void;
  /** where a saved board is used, so it stays on the list */
  staysFor: string | null;
  onOff?: () => void;
  row: Row;
  draft?: MaterialDraft;
  setDraft: (patch: Partial<MaterialDraft>) => void;
  sheet: { price: number; lengthMm: number; widthMm: number } | null;
  putSheet: (patch: Partial<{ price: number; lengthMm: number; widthMm: number }>) => void;
  erp: string;
  erpExact: boolean;
  putErp: (v: string, key?: string) => void;
  /** what 1C gave for the item just picked */
  erpNote?: string;
}) {
  const typesPrice = useMoney();
  const locked = row.builtIn || draft?.id !== undefined;
  const perM2 =
    sheet && sheet.price > 0 ? sheet.price / ((sheet.lengthMm * sheet.widthMm) / 1e6) : 0;
  return (
    <div className="mgr-detail" data-testid="mgr-material-card">
      <div className="mgr-detail-col">
        <h3>Ma&apos;lumotlar</h3>
        {row.builtIn && (
          <p className="mgr-note">
            Asosiy katalog materiali: ma&apos;lumotlari dasturda (versiyalangan katalog). Bu yerda
            narxi va 1C kodi kiritiladi.
          </p>
        )}
        {locked && !row.builtIn && (
          <p className="mgr-note">
            Turi, qalinligi, tekstura, namlikka chidamliligi va ishlatilishi saqlangandan keyin
            o&apos;zgarmaydi: sexga ketgan arizalar shunga bog&apos;liq.
          </p>
        )}
        <div className="mgr-grid">
          <Field label="Nomi *">
            <input
              type="text"
              value={draft ? draft.name : row.name}
              disabled={!draft}
              onChange={(e) => setDraft({ name: e.target.value })}
              data-testid="mgr-material-name"
            />
          </Field>
          <Field label="Ishlab chiqaruvchi">
            <input
              type="text"
              value={draft ? (draft.brand ?? '') : (row.brand ?? '')}
              disabled={!draft}
              placeholder="Egger, Kronospan…"
              onChange={(e) => setDraft({ brand: e.target.value })}
            />
          </Field>
          <Field label="Dekor kodi">
            <input
              type="text"
              value={draft ? (draft.code ?? '') : (row.code ?? '')}
              disabled={!draft}
              placeholder="H3157 ST12"
              onChange={(e) => setDraft({ code: e.target.value })}
            />
          </Field>
          <Field label="Turi">
            <select
              value={row.kind}
              disabled={locked}
              onChange={(e) => setDraft({ kind: e.target.value as MaterialDraft['kind'] })}
            >
              <option value="ldsp">LDSP</option>
              <option value="mdf">MDF / LMDF</option>
              {row.kind === 'hdf' && <option value="hdf">HDF</option>}
            </select>
          </Field>
          <Field label="Qalinligi">
            <select
              value={row.thicknessMm}
              disabled={locked}
              onChange={(e) => setDraft({ thicknessMm: Number(e.target.value) })}
            >
              {[3, 16, 16.7, 18, 22, 25]
                .filter((t) => t !== 3 || row.thicknessMm === 3)
                .map((t) => (
                  <option key={t} value={t}>
                    {t} mm
                  </option>
                ))}
            </select>
          </Field>
          {/* founder 2026-12-24: a board with a decor photo needs no colour (the photo is shown) */}
          <Field label={texture ? 'Dekor' : 'Rangi'}>
            <span className="mgr-color">
              {!texture && (
                <ColorField
                  value={row.colorHex}
                  disabled={!draft}
                  onChange={(hex) => setDraft({ colorHex: hex })}
                  testId="mgr-material-hex"
                />
              )}
              <select
                value={draft ? draft.group : row.grain ? 'wood' : 'plain'}
                disabled={!draft}
                onChange={(e) => setDraft({ group: e.target.value as 'plain' | 'wood' })}
              >
                <option value="plain">Bir rang</option>
                <option value="wood">Yog&apos;och dekor</option>
              </select>
            </span>
          </Field>
        </div>
        <div className="mgr-grid">
          <Field label="Tekstura yo'nalishi bor">
            <input
              type="checkbox"
              checked={row.grain}
              disabled={locked}
              onChange={(e) => setDraft({ grain: e.target.checked })}
            />
          </Field>
          <Field label="Namlikka chidamli">
            <input
              type="checkbox"
              checked={row.moisture}
              disabled={locked}
              onChange={(e) => setDraft({ moistureResistant: e.target.checked })}
            />
          </Field>
          <Field label="Mijozga ko'rinadi (sotuvda)">
            <input
              type="checkbox"
              checked={row.visible}
              disabled={!draft}
              onChange={(e) => setDraft({ visible: e.target.checked })}
            />
          </Field>
        </div>
        <Field label="Qayerda ishlatiladi *">
          {draft ? (
            <span className="mgr-checks">
              {USAGE.map((u) => (
                <label key={u.value}>
                  <input
                    type="checkbox"
                    disabled={locked}
                    checked={draft.usage.includes(u.value)}
                    onChange={(e) =>
                      setDraft({
                        usage: e.target.checked
                          ? [...draft.usage, u.value]
                          : draft.usage.filter((x) => x !== u.value),
                      })
                    }
                  />
                  {u.label}
                </label>
              ))}
            </span>
          ) : (
            <span>{row.usage}</span>
          )}
        </Field>
        {draft && (
          <Field label="Izoh (yetkazib beruvchi, muddat…)">
            <input
              type="text"
              value={draft.note ?? ''}
              onChange={(e) => setDraft({ note: e.target.value })}
            />
          </Field>
        )}
      </div>

      <div className="mgr-detail-col">
        <h3>Narx va 1C</h3>
        {sheet ? (
          <>
            {row.id && (
              <Field label="1C kodi: artikulni yozib, Enter'ni bosing">
                <ErpCodeInput
                  value={erp}
                  onChange={putErp}
                  label="1C kodi"
                  testId={`mgr-erp-${row.id}`}
                  scope={{ group: 'material', sub: boardSub(row.kind) }}
                  suggest={erpQueries(row)}
                  exact={erpExact}
                />
              </Field>
            )}
            {erpNote && (
              <p className="mgr-note" role="status" data-testid="mgr-erp-picked">
                {erpNote}
              </p>
            )}
            <Field label="1 list narxi">
              <span className="mgr-input">
                <input
                  type="number"
                  min={0}
                  value={sheet.price}
                  readOnly={!typesPrice || outside}
                  onChange={(e) => putSheet({ price: Number(e.target.value) })}
                  data-testid={`mgr-sheet-${row.id ?? 'new'}`}
                />
                <em>so&apos;m</em>
              </span>
            </Field>
            {outside && (
              <p className="mgr-note" data-testid="mgr-sheet-outside">
                1C&apos;da yo&apos;q plita: narxi «Tashqi tovarlar»da yoziladi.
              </p>
            )}
            <Field label="List o'lchami, mm">
              <span className="mgr-size">
                <input
                  type="number"
                  min={500}
                  value={sheet.lengthMm}
                  onChange={(e) => putSheet({ lengthMm: Number(e.target.value) })}
                  aria-label="List uzunligi"
                />
                ×
                <input
                  type="number"
                  min={500}
                  value={sheet.widthMm}
                  onChange={(e) => putSheet({ widthMm: Number(e.target.value) })}
                  aria-label="List eni"
                />
              </span>
            </Field>
            {!row.id && (
              <p className="mgr-note">
                1C kodi va boshqa rasm «Saqlash»dan keyin shu yerda qo&apos;yiladi.
              </p>
            )}
            <p className="mgr-big">
              1 m²: <strong>{perM2 > 0 ? `${money(perM2)} so'm` : "narxi yo'q"}</strong>
            </p>
          </>
        ) : null}
        {row.id && (
          <TextureBlock
            id={row.id}
            texture={texture}
            putTexture={putTexture}
            uploadTexture={uploadTexture}
            erp={erp}
            colorHex={row.builtIn ? row.colorHex : undefined}
          />
        )}
        {onOff &&
          (staysFor ? (
            <p className="mgr-note" data-testid="mgr-material-stays">
              Ro&apos;yxatdan chiqarib bo&apos;lmaydi, hozir ishlatilyapti: {staysFor}.
              {staysFor.includes('ranglari') &&
                ' Avval «Kolleksiyalar»da shu kolleksiya ranglaridan olib tashlang.'}
            </p>
          ) : (
            <div>
              <button
                type="button"
                className="mgr-del"
                onClick={onOff}
                data-testid="mgr-material-off"
              >
                Ro&apos;yxatdan chiqarish
              </button>
              <p className="mgr-note">
                Endi konfiguratorda ham, B2B da ham taklif qilinmaydi. Eski buyurtmalar
                ochilaveradi, istalgan payt qaytarsa bo&apos;ladi.
              </p>
            </div>
          ))}
        {onDrop && (
          <button
            type="button"
            className="mgr-del"
            onClick={onDrop}
            data-testid="mgr-material-drop"
          >
            Bekor qilish (saqlanmagan materialni olib tashlash)
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * D-21: the decor photo: shown on the 3D model and on the kiosk swatch. The photo shows a real
 * area of the board (width x height, mm), so the 3D view tiles it at true scale.
 */
function TextureBlock({
  id,
  texture,
  putTexture,
  uploadTexture,
  erp,
  colorHex,
}: {
  id: string;
  texture?: MaterialTexture;
  putTexture: (t: MaterialTexture | null) => void;
  uploadTexture: UploadTexture;
  /** D-53: the board's 1C article - its eman.uz picture can be taken again */
  erp?: string;
  /** ADR-039: the catalogue colour a new photo is compared with (a built-in board's only: an
      added one with a photo is not asked for its colour) */
  colorHex?: string;
}) {
  const api = useContext(ErpContext);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dark, setDark] = useState<string | null>(null);
  /** D-53: the eman.uz picture (e.g. after the photo store was connected) */
  const fromEman = async () => {
    if (!api || !erp) return;
    setBusy(true);
    setError(null);
    const r = await api.copyPicture(erp);
    setBusy(false);
    if (!r.ok) return setError(pictureWarning(r.code));
    putTexture({
      url: r.value,
      widthMm: texture?.widthMm ?? 1000,
      heightMm: texture?.heightMm ?? 1000,
    });
  };
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    setDark(null);
    try {
      const image = await shrinkImage(file);
      const r = await uploadTexture(id, image);
      if (!r.ok) setError(ERRORS[r.code] ?? ERRORS.network!);
      else {
        if (colorHex) setDark(darkPhotoWarning(await averageLuminance(image), colorHex));
        putTexture({
          url: r.url,
          widthMm: texture?.widthMm ?? 1000,
          heightMm: texture?.heightMm ?? 1000,
        });
      }
    } catch {
      setError("Rasmni o'qib bo'lmadi");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mgr-texture" data-testid="mgr-texture">
      <h3>Tekstura (dekor rasmi)</h3>
      <p className="mgr-note">
        Rasm 3D ko&apos;rinishda va saytdagi rang tanlovida chiqadi. Dekorning tekis, yorug&apos;
        rasmini yuklang (JPG yoki PNG); katta rasm avtomatik kichraytiriladi.
      </p>
      {texture && (
        <img
          className="mgr-texture-img"
          src={texture.url}
          alt="Tekstura"
          data-testid="mgr-texture-img"
        />
      )}
      <label className="mgr-upload">
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          onChange={(e) => void pick(e.target.files?.[0])}
          data-testid="mgr-texture-file"
        />
        <span>{busy ? 'Yuklanmoqda…' : texture ? 'Boshqa rasm yuklash' : 'Rasm yuklash'}</span>
      </label>
      {api && erp && (
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => void fromEman()}
          data-testid="mgr-texture-eman"
        >
          eman.uz dagi rasmini olish
        </Button>
      )}
      {texture && (
        <>
          <label className="mgr-field">
            <span>Rasm qancha joyni ko&apos;rsatadi, mm (eni × bo&apos;yi)</span>
            <span className="mgr-size">
              <input
                type="number"
                min={50}
                value={texture.widthMm}
                onChange={(e) => putTexture({ ...texture, widthMm: Number(e.target.value) })}
                aria-label="Rasm eni, mm"
              />
              ×
              <input
                type="number"
                min={50}
                value={texture.heightMm}
                onChange={(e) => putTexture({ ...texture, heightMm: Number(e.target.value) })}
                aria-label="Rasm bo'yi, mm"
              />
            </span>
          </label>
          <button type="button" className="mgr-del" onClick={() => putTexture(null)}>
            Teksturani olib tashlash
          </button>
        </>
      )}
      {dark && (
        <p className="mgr-warning" role="status" data-testid="mgr-texture-dark">
          {dark}
        </p>
      )}
      {error && (
        <p className="mgr-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
