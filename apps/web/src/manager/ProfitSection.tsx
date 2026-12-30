import {
  PRODUCT_TEMPLATES,
  allMaterials,
  catalogForTemplate,
  computeBom,
  computePrice,
  defaultParams,
  generate,
  getMaterial,
  hasOwnBoardPrice,
  kioskOptions,
  kioskParams,
  nestBoards,
  sheetSizeOf,
  type OfferInfo,
  type Params,
  type PriceList,
  type Template,
} from '@dafna/engine';
import { useMemo, useState } from 'react';
import { MAX_B2B_MARKUP, MAX_OFFER_INFO } from '../b2b/limits';
import { translate } from '../i18n/I18n';
import { startParams } from '../state/models';
import { B2bCostSection } from './B2bCostSection';
import { KIND_LABEL, money } from './model';
import { offeredModels } from './sameBoard';

/**
 * D-20 "Foyda va narx": the overall profit %, how a board is charged (D-56: always the whole
 * sheets of the raskroy x the sheet price), and what the customer pays for each product's
 * default model with the list being edited (before saving), with its sheets per board; the
 * nearest LESTER models of dafna.uz priced the same way to compare.
 */
export function ProfitSection({
  list,
  edit,
  fetchImpl,
}: {
  list: PriceList;
  edit: (l: PriceList) => void;
  fetchImpl?: typeof fetch;
}) {
  return (
    <section className="mgr-section" data-testid="mgr-profit">
      <header className="mgr-section-head">
        <div>
          <h2>Foyda va narx</h2>
          <p className="mgr-note">
            Mijoz narxi = (materiallar + kromka + furnitura + xizmatlar) + foyda. Foyda — barcha
            xarajatlar yig&apos;indisidan foiz. Mijoz faqat yakuniy narxni ko&apos;radi.
          </p>
        </div>
      </header>
      <div className="mgr-card mgr-profit">
        <label className="mgr-field">
          <span>Umumiy foyda</span>
          <span className="mgr-input mgr-input-big">
            <input
              type="number"
              min={0}
              max={300}
              step="any"
              value={list.markupPct}
              onChange={(e) => edit({ ...list, markupPct: Number(e.target.value) })}
              data-testid="mgr-markup"
            />
            <em>%</em>
          </span>
        </label>
        <p className="mgr-note">Saytdagi mijoz narxiga qo&apos;shiladi.</p>
      </div>
      <div className="mgr-card mgr-profit">
        <label className="mgr-field">
          <span>B2B: tannarxga ustama</span>
          <span className="mgr-input mgr-input-big">
            <input
              type="number"
              min={0}
              max={MAX_B2B_MARKUP}
              step="any"
              value={list.b2bMarkupPct ?? ''}
              placeholder="—"
              onChange={(e) =>
                edit({
                  ...list,
                  b2bMarkupPct: e.target.value === '' ? undefined : Number(e.target.value),
                })
              }
              data-testid="mgr-b2b-markup"
            />
            <em>%</em>
          </span>
        </label>
        <p className="mgr-note">
          B2B takliflariga o&apos;zi tushadi. U yerda foiz yozilmaydi: bo&apos;sh tursa, taklif
          narxi chiqmaydi. Saytdagi narxga ta&apos;sir qilmaydi.
        </p>
      </div>
      <OfferInfoCard list={list} edit={edit} />
      <div className="mgr-card mgr-profit">
        <label className="mgr-field">
          <span>1 AQSH dollari</span>
          <span className="mgr-input mgr-input-big">
            <input
              type="number"
              min={1}
              step="any"
              value={list.usdRate ?? ''}
              placeholder="—"
              onChange={(e) =>
                edit({
                  ...list,
                  usdRate: e.target.value === '' ? undefined : Number(e.target.value),
                })
              }
              data-testid="mgr-usd-rate"
            />
            <em>so&apos;m</em>
          </span>
        </label>
        <p className="mgr-note">
          1C da narxi dollarda turgan tovarlar shu kursda so&apos;mga aylantiriladi. Bo&apos;sh
          tursa, ularning narxi olinmaydi. Narxi so&apos;mda turganlarga ta&apos;sir qilmaydi.
        </p>
      </div>
      <B2bCostSection fetchImpl={fetchImpl} />
      <div className="mgr-card mgr-profit" data-testid="mgr-billing">
        <div className="mgr-field">
          <span>Plita (list) narxi qanday hisoblanadi</span>
          <p className="mgr-note">
            Har bir mahsulot uchun raskroy qilinadi (list 2800 × 2070 yoki plitaga kiritilgan
            o&apos;lcham, arra 4 mm, list cheti 10 mm, yog&apos;och tekstura bo&apos;ylab) va{' '}
            <strong>ketgan butun listlar soni × list narxi</strong> olinadi. List narxi kiritilmagan
            plitada: m² narxi × list maydoni. Har bir plita nechta list olishi pastdagi jadvalda.
          </p>
        </div>
      </div>
      <Preview list={list} />
      <LesterCompare list={list} />
    </section>
  );
}

const OFFER_FIELDS: { key: keyof OfferInfo; label: string; example: string }[] = [
  { key: 'phone', label: 'Telefon', example: '+998 …' },
  { key: 'address', label: 'Manzil', example: "Shahar, ko'cha, uy" },
  { key: 'payment', label: "To'lov sharti", example: "Masalan: oldindan to'lov foizi" },
  { key: 'delivery', label: 'Yetkazish', example: "Masalan: narxga kiradimi, yo'qmi" },
  { key: 'note', label: "Qo'shimcha", example: 'Masalan: narxda QQS bormi' },
];

/** ADR-060: what the B2B offer says of Dafna under its prices */
function OfferInfoCard({ list, edit }: { list: PriceList; edit: (l: PriceList) => void }) {
  return (
    <div className="mgr-card mgr-offer-info" data-testid="mgr-offer-info">
      <div>
        <h3>B2B taklifining pastidagi yozuvlar</h3>
        <p className="mgr-note">
          Har bir yangi taklifga va uning PDF fayliga tushadi. Bo&apos;sh qolgani yozilmaydi.
        </p>
      </div>
      {OFFER_FIELDS.map(({ key, label, example }) => (
        <label className="mgr-field" key={key}>
          <span>{label}</span>
          <input
            type="text"
            maxLength={MAX_OFFER_INFO}
            value={list.offerInfo?.[key] ?? ''}
            placeholder={example}
            onChange={(e) => {
              const offerInfo = { ...list.offerInfo, [key]: e.target.value };
              if (!e.target.value) delete offerInfo[key];
              edit({ ...list, offerInfo });
            }}
            data-testid={`mgr-offer-${key}`}
          />
        </label>
      ))}
    </div>
  );
}

/** D-52: the board params of a product (corpus / top) */
const BOARD_PARAMS = ['corpusMaterial', 'topMaterial'];

/**
 * D-52: a product with the boards a customer gets: the kiosk default (the manager's boards from
 * 1C, never a demo decor), or `board` wherever the product offers it
 */
export function customerParams(t: Template, over: Params, board: string): Params {
  let p = kioskParams(t, { ...defaultParams(t), ...over });
  if (!board) return p;
  for (const def of t.parameters)
    if (BOARD_PARAMS.includes(def.key) && kioskOptions(def).includes(board))
      p = { ...p, [def.key]: board };
  return p;
}

const sizeText = (p: Params) =>
  [p.width, p.height, p.depth].filter((v) => v !== undefined).join(' × ');

/** the boards the products offer customers (the manager's, from 1C), each once */
export function offeredBoards(): string[] {
  const ids = new Set<string>();
  for (const t of Object.values(PRODUCT_TEMPLATES))
    for (const def of t.parameters)
      if (BOARD_PARAMS.includes(def.key))
        for (const o of kioskOptions(def)) if (typeof o === 'string') ids.add(o);
  return [...ids];
}

/** a product priced with the list being edited, and its raskroy */
function priced(t: Template, params: Params, list: PriceList) {
  const result = generate(t, params);
  const catalog = catalogForTemplate(t);
  const nests = nestBoards(result, (id) => sheetSizeOf(id, list), catalog);
  const sheets = Object.fromEntries(nests.map((n) => [n.material, n.nest.sheets.length]));
  // D-56: as the server prices it - always the whole sheets of the raskroy
  const r = computePrice(
    computeBom(t, params, result),
    catalog,
    { ...list, boardBilling: 'sheets' },
    t.productType,
    sheets,
  );
  return { r, nests };
}

const boardName = (id: string) => {
  const m = getMaterial(allMaterials, id);
  if (!m) return id;
  const name = translate('uz', m.decorName);
  // a 1C name already says its thickness ("… 16мм")
  return /\d\s*(мм|mm)(?![a-zа-я])/i.test(name) ? name : `${name} ${m.thicknessMm}`;
};

/**
 * User 2026-12-29: what the lead manager types (work, services, profit) must be seen on what is
 * sold: every model on the site, as it opens there, priced with the list being edited.
 */
export function Preview({ list }: { list: PriceList }) {
  const rows = useMemo(
    () =>
      offeredModels().map((t) => {
        const params = startParams(t);
        return { t, params, ...priced(t, params, list) };
      }),
    [list],
  );
  return (
    <div className="mgr-card mgr-table-wrap" data-testid="mgr-preview">
      <h3>Saytdagi modellarning narxi (saqlashdan oldin ko&apos;rinadi)</h3>
      <table className="mgr-table">
        <thead>
          <tr>
            <th>Model</th>
            <th>Listlar (raskroy)</th>
            <th className="mgr-num">Plitalar</th>
            <th className="mgr-num">Kromka</th>
            <th className="mgr-num">Furnitura</th>
            <th className="mgr-num">Xizmatlar</th>
            <th className="mgr-num">Foyda</th>
            <th className="mgr-num">Mijoz ko&apos;radi</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ t, params, r, nests }) => (
            <tr key={t.templateId}>
              <td>
                {t.bazis!.names.uz ?? t.templateId}
                <small className="mgr-sheet-line">
                  {t.bazis!.family} · {sizeText(params)}
                </small>
              </td>
              <td data-testid={`mgr-sheets-${t.templateId}`}>
                {nests.map((n) => (
                  <small key={n.material} className="mgr-sheet-line">
                    {boardName(n.material)}: <strong>{n.nest.sheets.length} list</strong> ·{' '}
                    {Math.round(n.nest.utilization * 100)}%
                  </small>
                ))}
              </td>
              <td className="mgr-num">{money(r.boards)}</td>
              <td className="mgr-num">{money(r.edges)}</td>
              <td className="mgr-num">{money(r.hardware)}</td>
              <td className="mgr-num">{money(r.servicesTotal + r.labor + r.assembly)}</td>
              <td className="mgr-num">{money(r.markup)}</td>
              <td className="mgr-num">
                <strong data-testid={`mgr-total-${t.templateId}`}>
                  {money(r.total)} so&apos;m
                </strong>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mgr-note mgr-table-note">
        Listlar: har bir plita uchun nechta butun list ketadi va undan necha foizi detalga
        ishlatiladi (bitta mahsulot yangi listlardan kesilganda). Haqiqiy kesish xaritasini GibLab
        tuzadi.
      </p>
    </div>
  );
}

/**
 * D-48: the LESTER models of dafna.uz (the Bazis files the templates were built from), their
 * price on the site on 2026-11-25, and the configurator's price of the same size.
 */
export const LESTER: {
  id: string;
  name: string;
  url: string;
  price: number;
  templateId: string;
  size: string;
  params: Params;
  note?: string;
}[] = [
  {
    id: 'tumba',
    name: '3 ta tortmali LESTER tumbasi',
    url: 'https://dafna.uz/uz/product/lester-tumba-3yasht-kashemir',
    price: 842_000,
    templateId: 'pedestal',
    size: '430 × 550 × 550',
    params: { width: 430, height: 550, depth: 550 },
  },
  {
    id: 'stol',
    name: 'LESTER stoli 150',
    url: 'https://dafna.uz/uz/product/lester-stol-150-kashemir',
    price: 1_706_000,
    templateId: 'desk',
    size: '1500 × 750 × 700',
    params: { width: 1500, height: 750, depth: 700 },
  },
  {
    id: 'ofis',
    name: 'Ofis uchun LESTER shkafi',
    url: 'https://dafna.uz/uz/product/lester-shkaf-ofis-kashemir',
    price: 1_364_000,
    templateId: 'wardrobe',
    size: '800 × 1830 × 400',
    params: { width: 800, height: 1830, depth: 400 },
    note: 'ichki qismi boshqacha (ofis javoni — tokchalar), taxminiy',
  },
];

function LesterCompare({ list }: { list: PriceList }) {
  /** D-52: '' = each product's kiosk default board */
  const [board, setBoard] = useState('');
  // the manager's boards change only on "Saqlash" (a re-render), so no memo
  const boards = offeredBoards();
  const rows = useMemo(
    () =>
      LESTER.map((l) => {
        const t = PRODUCT_TEMPLATES[l.templateId]!;
        const params = customerParams(t, l.params, board);
        const { r } = priced(t, params, list);
        const used = String(params.topMaterial ?? params.corpusMaterial ?? '');
        return { l, ours: r.total, used, fits: !board || used === board };
      }),
    [list, board],
  );
  const kindOf = (id: string) => {
    const m = getMaterial(allMaterials, id);
    return m ? (KIND_LABEL[m.kind] ?? m.kind) : '';
  };
  return (
    <div className="mgr-card mgr-table-wrap" data-testid="mgr-lester">
      <header className="mgr-card-head">
        <h3>dafna.uz bilan solishtirish (LESTER seriyasi)</h3>
        <label className="mgr-inline mgr-lester-board">
          <span className="mgr-count">Plita</span>
          <select
            value={board}
            onChange={(e) => setBoard(e.target.value)}
            data-testid="mgr-lester-board"
          >
            <option value="">Mijozga standart chiqadigan plita</option>
            {boards.map((id) => (
              <option key={id} value={id}>
                {boardName(id)} · {kindOf(id)}
                {hasOwnBoardPrice(id, list) ? '' : ' (narxi kiritilmagan)'}
              </option>
            ))}
          </select>
        </label>
      </header>
      <table className="mgr-table">
        <thead>
          <tr>
            <th>dafna.uz dagi mahsulot</th>
            <th>O&apos;lcham, mm</th>
            <th>Plita</th>
            <th className="mgr-num">Saytdagi narx</th>
            <th className="mgr-num">Konfigurator</th>
            <th className="mgr-num">Farq</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ l, ours, used, fits }) => {
            const diff = Math.round(((ours - l.price) / l.price) * 100);
            return (
              <tr key={l.id} data-testid={`mgr-lester-${l.id}`}>
                <td>
                  <a href={l.url} target="_blank" rel="noopener noreferrer" className="mgr-link">
                    {l.name}
                  </a>
                  {l.note && <small className="mgr-sheet-line">{l.note}</small>}
                </td>
                <td className="mgr-dim">{l.size}</td>
                <td data-testid={`mgr-lester-board-${l.id}`}>
                  {boardName(used)} <span className="mgr-dim">· {kindOf(used)}</span>
                  {!hasOwnBoardPrice(used, list) && (
                    <small className="mgr-sheet-line mgr-warn-text">
                      narxi kiritilmagan — {kindOf(used)} uchun sinov narxi olindi
                    </small>
                  )}
                  {!fits && (
                    <small className="mgr-sheet-line mgr-warn-text">
                      tanlangan plita bu mahsulotga mos emas
                    </small>
                  )}
                </td>
                <td className="mgr-num">{money(l.price)}</td>
                <td className="mgr-num">
                  <strong>{money(ours)}</strong>
                </td>
                <td className="mgr-num">
                  <span className="mgr-pill" data-tone={Math.abs(diff) <= 10 ? 'ok' : 'warn'}>
                    {diff > 0 ? '+' : ''}
                    {diff}%
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mgr-note mgr-table-note">
        Saytdagi narxlar 2026-11-25 holatiga (kashmir rang). Konfigurator xuddi shu o&apos;lchamni
        mijoz tanlaydigan plita (siz 1C dan qo&apos;shganlar) va hozirgi narxlar bilan hisoblaydi.
        Farq katta bo&apos;lsa, plita narxi, xizmatlar yoki foyda foizini tekshiring.
      </p>
    </div>
  );
}
