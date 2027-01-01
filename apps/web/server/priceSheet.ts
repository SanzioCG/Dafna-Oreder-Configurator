import {
  OFFER_INFO_KEYS,
  allMaterials,
  getMaterial,
  priceListDemo,
  type OfferInfo,
  type PriceList,
} from '@dafna/engine';
import { uz } from '../src/i18n/uz';
import { checkVersion, versionOf, type Versioned } from './conflict';
import { parseHeld, type PriceStore } from './prices';
import { serviceAccountJwt, type ServiceAccount } from './sheets';
import {
  TAB_FORMAT_KEY,
  TAB_FORMAT_VERSION,
  TAB_PROTECTION,
  tabFormatRequests,
  type TabLook,
} from './sheetFormat';

/**
 * D-19: the price list in the Google Sheet, tab "Narxlar", as a readable table (one row per
 * price) that the server reads back. The manager page rewrites the whole tab on every save.
 *
 *   Turi | Kod | Nomi | Narx (so'm) | Varaq uzunligi (mm) | Varaq eni (mm)
 */
export const PRICE_TAB = 'Narxlar';
export const PRICE_HEADER = [
  'Turi',
  'Kod',
  'Nomi',
  "Narx (so'm)",
  'Varaq uzunligi (mm) / hisob turi',
  'Varaq eni (mm) / mahsulotlar',
  'ERP kodi',
  // ADR-045: the exact 1C item (articles repeat in 1C)
  '1C kaliti',
];

type Row = (string | number)[];

const OFFER_INFO_LABEL: Record<keyof OfferInfo, string> = {
  phone: 'B2B taklifida: telefon',
  address: 'B2B taklifida: manzil',
  payment: "B2B taklifida: to'lov sharti",
  delivery: 'B2B taklifida: yetkazish',
  note: "B2B taklifida: qo'shimcha",
};

const boardName = (id: string) => {
  const m = getMaterial(allMaterials, id);
  if (!m) return id;
  const decor = (uz as Record<string, string>)[m.decorName] ?? m.decorName;
  return [m.code, decor, `${m.thicknessMm} mm`].filter(Boolean).join(' · ');
};

/** PriceList -> sheet rows (header first). */
export function priceListToRows(list: PriceList, updatedAt: string): Row[] {
  const rows: Row[] = [PRICE_HEADER];
  rows.push(['yangilangan', '', 'Oxirgi saqlash (Toshkent)', updatedAt, '', '', '']);
  rows.push(['foyda_foiz', '', 'Foyda, umumiy qiymatdan %', list.markupPct, '', '', '']);
  if (list.b2bMarkupPct !== undefined)
    rows.push(['b2b_foiz', '', 'B2B: tannarxga ustama, %', list.b2bMarkupPct, '', '', '']);
  for (const [id, pct] of Object.entries(list.goodsMarkupPct ?? {}))
    rows.push(['tovar_foiz', id, "Tashqi tovarning o'z foizi, %", pct, '', '', '']);
  if (list.usdRate !== undefined)
    rows.push([
      'usd_kurs',
      '',
      "1 AQSH dollari, so'm (1C dagi dollar narxlari uchun)",
      list.usdRate,
    ]);
  for (const k of OFFER_INFO_KEYS)
    if (list.offerInfo?.[k]) rows.push(['taklif', k, OFFER_INFO_LABEL[k], list.offerInfo[k]]);
  for (const [id, v] of Object.entries(list.confirmed ?? {}))
    rows.push(['tasdiqlangan', id, "Sinov narxiga teng, lekin to'g'ri deb tasdiqlangan narx", v]);
  for (const [id, v] of Object.entries(list.trial ?? {}))
    rows.push(['sinov_narxi', id, "Haqiqiy narxi noma'lum: tizim qo'ygan sinov narxi", v]);
  rows.push(['ish_haqi_m2', '', 'Ish haqi, 1 m² plita uchun', list.laborPerM2, '', '', '']);
  rows.push(['kromka_m', '', 'Kromka, 1 metr', list.edgePerM, '', '', '']);
  // D-48: boards by area (x the waste) or by the whole sheets of the raskroy
  // a whole % (a decimal "1,15" would come back in the sheet's locale)
  rows.push([
    'chiqindi_foiz',
    '',
    "Chiqindi % (ishlatilmaydi: plita butun list bo'yicha)",
    Math.round((list.wasteFactor - 1) * 100),
    '',
    '',
    '',
  ]);
  rows.push([
    'plita_hisobi',
    '',
    'Plita narxi: butun listlar (raskroydan keyin ketgan listlar soni)',
    list.boardBilling ?? 'area',
    '',
    '',
    '',
  ]);
  const erp = (id: string) => [list.erpCodes?.[id] ?? '', list.erpKeys?.[id] ?? ''];
  for (const [type, v] of Object.entries(list.assembly ?? {}))
    rows.push(['yigish', type, "Yig'ish, 1 dona mahsulot", v, '', '', '']);
  for (const [id, s] of Object.entries(list.boardSheets ?? {}))
    rows.push(['list', id, boardName(id), s.price, s.lengthMm, s.widthMm, ...erp(id)]);
  for (const [id, v] of Object.entries(list.hardware))
    rows.push(['furnitura', id, id, v, '', '', ...erp(id)]);
  // a 1C code of an item without a price row yet
  const services = new Set((list.services ?? []).map((s) => s.id));
  for (const id of Object.keys(list.erpCodes ?? {}))
    if (!services.has(id) && !list.boardSheets?.[id] && list.hardware[id] === undefined)
      rows.push(['erp_kod', id, id, '', '', '', ...erp(id)]);
  for (const sv of list.services ?? [])
    rows.push(['xizmat', sv.id, sv.name, sv.price, sv.basis, sv.products.join(','), ...erp(sv.id)]);
  // D-32: the group of a 1C kind (material / hardware / other) in the value column
  for (const [key, g] of Object.entries(list.erpKindGroups ?? {}))
    rows.push(['erp_tur', key, '1C turi guruhi', g, '', '', '']);
  // the daily 1C refresh: when, how many prices, the ids it could not price
  if (list.erpSync) {
    const s = list.erpSync;
    rows.push([
      '1c_avto',
      s.failed ? 'xato' : '',
      "1C dan avtomatik yangilanish (Toshkent): vaqt, olingan narxlar, topilmagan / narxsiz / so'm emas",
      s.at,
      s.updated,
      [
        s.notFound.join(','),
        s.noPrice.join(','),
        s.currency.join(','),
        (s.ambiguous ?? []).join(','),
      ].join(';'),
      '',
    ]);
    // ADR-045: the 1C prices that wait for the manager: id, new price, our price, sheet size
    for (const h of s.held ?? [])
      rows.push([
        '1c_kutmoqda',
        h.id,
        "1C narxi keskin o'zgargan, menejer tasdig'ini kutmoqda: yangi narx, hozirgi narx, list",
        h.to,
        h.from,
        h.sheet ? `${h.sheet.lengthMm}x${h.sheet.widthMm}` : '',
        '',
      ]);
  }
  return rows;
}

const num = (x: unknown) => {
  const n = typeof x === 'number' ? x : Number(String(x ?? '').replace(/\s/g, ''));
  return Number.isFinite(n) ? n : NaN;
};

/** Sheet rows -> PriceList (null when the tab holds no saved list). */
export function rowsToPriceList(rows: unknown[][]): { list: PriceList; updatedAt: string } | null {
  let updatedAt = '';
  const list: PriceList = {
    ...priceListDemo,
    demo: false,
    boardSheets: {},
    assembly: {},
    hardware: { ...priceListDemo.hardware },
    services: [],
    // the demo list's rate is a guess: a dollar price waits for the office's own (ADR-060)
    usdRate: undefined,
    erpCodes: {},
    erpKeys: {},
    erpKindGroups: {},
  };
  const BASES = ['m2', 'edge_m', 'product', 'pct', 'manual_m'] as const;
  for (const r of rows.slice(1)) {
    const [type, code, name, value, len, wid, erpCode, erpKey] = r;
    if (code && erpCode) list.erpCodes![String(code)] = String(erpCode);
    if (code && erpCode && erpKey) list.erpKeys![String(code)] = String(erpKey);
    const v = num(value);
    const id = String(code ?? '');
    switch (type) {
      case 'yangilangan':
        updatedAt = String(value ?? '');
        break;
      case 'foyda_foiz':
        if (v >= 0) list.markupPct = v;
        break;
      case 'b2b_foiz':
        // an emptied cell is no answer, not 0 %
        if (String(value ?? '').trim() !== '' && v >= 0) list.b2bMarkupPct = v;
        break;
      case 'tovar_foiz':
        if (id && String(value ?? '').trim() !== '' && v >= 0) (list.goodsMarkupPct ??= {})[id] = v;
        break;
      case 'usd_kurs':
        if (v > 0) list.usdRate = v;
        break;
      case 'taklif': {
        const key = OFFER_INFO_KEYS.find((k) => k === id);
        const text = String(value ?? '').trim();
        if (key && text) (list.offerInfo ??= {})[key] = text;
        break;
      }
      case 'tasdiqlangan':
        if (id && v > 0) (list.confirmed ??= {})[id] = v;
        break;
      case 'sinov_narxi':
        if (id && v > 0) (list.trial ??= {})[id] = v;
        break;
      case 'ish_haqi_m2':
        if (v >= 0) list.laborPerM2 = v;
        break;
      case 'kromka_m':
        if (v >= 0) list.edgePerM = v;
        break;
      case 'chiqindi_foiz':
        if (v >= 0 && v <= 100) list.wasteFactor = 1 + v / 100;
        break;
      case 'plita_hisobi':
        if (value === 'area' || value === 'sheets') list.boardBilling = value;
        break;
      case 'yigish':
        if (id && v >= 0) list.assembly![id] = v;
        break;
      case 'list':
        if (id && v >= 0 && num(len) > 0 && num(wid) > 0)
          list.boardSheets![id] = { price: v, lengthMm: num(len), widthMm: num(wid) };
        break;
      case 'furnitura':
        if (id && v >= 0) list.hardware[id] = v;
        break;
      case 'erp_tur': {
        const g = String(value ?? '').trim();
        if (id && (g === 'material' || g === 'hardware' || g === 'other'))
          list.erpKindGroups![id] = g;
        break;
      }
      case 'xizmat': {
        const basis = BASES.find((b) => b === len);
        if (id && v >= 0 && basis)
          list.services!.push({
            id,
            name: String(name ?? id),
            basis,
            products: String(wid ?? '')
              .split(',')
              .map((x) => x.trim())
              .filter(Boolean),
            price: v,
          });
        break;
      }
      case '1c_kutmoqda': {
        const size = /^(\d+)x(\d+)$/.exec(String(wid ?? ''));
        const h = parseHeld({
          id,
          to: num(value),
          from: num(len),
          ...(size ? { sheet: { lengthMm: Number(size[1]), widthMm: Number(size[2]) } } : {}),
        });
        if (h && list.erpSync) (list.erpSync.held ??= []).push(h);
        break;
      }
      case '1c_avto': {
        const ids = (s: string | undefined) => (s ? s.split(',').filter(Boolean) : []);
        const [notFound, noPrice, currency, ambiguous] = String(wid ?? '').split(';');
        if (value)
          list.erpSync = {
            at: String(value),
            updated: num(len) >= 0 ? num(len) : 0,
            notFound: ids(notFound),
            noPrice: ids(noPrice),
            currency: ids(currency),
            ...(ids(ambiguous).length > 0 ? { ambiguous: ids(ambiguous) } : {}),
            ...(id === 'xato' ? { failed: true } : {}),
          };
        break;
      }
    }
  }
  if (!updatedAt) return null;
  list.priceListVersion = `live-${updatedAt}`;
  return { list, updatedAt };
}

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const API = 'https://sheets.googleapis.com/v4/spreadsheets';
const RETRY_AFTER_MS = 300;

export interface PriceSheetConfig {
  sheetId: string;
  account: ServiceAccount;
  fetch?: typeof fetch;
  now?: () => Date;
}

/** One tab of the spreadsheet, read and rewritten whole (REST API v4, no SDK). */
export class SheetTab {
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => Date;
  private token: { value: string; exp: number } | null = null;
  private tabReady = false;
  private formatChecked = false;

  constructor(
    private readonly config: PriceSheetConfig,
    private readonly title: string,
    /** D-46: the tab's look (header, zebra, widths, hidden columns), applied once */
    private readonly look?: TabLook,
  ) {
    this.fetchImpl = config.fetch ?? fetch;
    this.now = config.now ?? (() => new Date());
  }

  private async accessToken(): Promise<string> {
    const nowSec = Math.floor(this.now().getTime() / 1000);
    if (this.token && this.token.exp - 60 > nowSec) return this.token.value;
    const res = await this.fetchImpl(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: serviceAccountJwt(this.config.account, nowSec),
      }),
      signal: AbortSignal.timeout(8000),
    });
    const data = (await res.json().catch(() => null)) as {
      access_token?: string;
      expires_in?: number;
    } | null;
    if (!res.ok || !data?.access_token) throw new Error(`google auth failed: ${res.status}`);
    this.token = { value: data.access_token, exp: nowSec + (data.expires_in ?? 3600) };
    return data.access_token;
  }

  private async api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
    const ask = async () =>
      this.fetchImpl(`${API}/${this.config.sheetId}${path}`, {
        method: init.method ?? 'GET',
        headers: {
          authorization: `Bearer ${await this.accessToken()}`,
          'content-type': 'application/json',
        },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        signal: AbortSignal.timeout(8000),
      });
    let res = await ask();
    // ADR-045 update 4: Google answers a read with 503 now and then; a write is never repeated
    if (res.status >= 500 && !init.method) {
      await new Promise((r) => setTimeout(r, RETRY_AFTER_MS));
      res = await ask();
    }
    if (!res.ok)
      throw new Error(`sheets ${init.method ?? 'GET'} ${path.split('?')[0]}: ${res.status}`);
    return (await res.json()) as T;
  }

  /** creates the tab on the first use (reading a missing tab is a 400) */
  private async ensureTab(): Promise<void> {
    if (this.tabReady) return;
    const meta = await this.api<{ sheets?: { properties: { title: string } }[] }>(
      '?fields=sheets(properties(title))',
    );
    if (!meta.sheets?.some((s) => s.properties.title === this.title)) {
      await this.api(':batchUpdate', {
        method: 'POST',
        body: { requests: [{ addSheet: { properties: { title: this.title } } }] },
      });
    }
    this.tabReady = true;
  }

  private range(a1: string) {
    return encodeURIComponent(`${this.title}!${a1}`);
  }

  async read(a1 = 'A1:Z'): Promise<unknown[][]> {
    await this.ensureTab();
    const data = await this.api<{ values?: unknown[][] }>(`/values/${this.range(a1)}`);
    return data.values ?? [];
  }

  /** ADR-030: the rows and their version (a save may name it to refuse a lost update) */
  async readVersioned(): Promise<Versioned<unknown[][]>> {
    const rows = await this.read();
    return { value: rows, version: versionOf(rows) };
  }

  /**
   * Rewrites the tab in ONE request: the new rows, padded with empty cells over whatever the
   * tab held beyond them. It used to clear the tab first and then write: a failed or timed-out
   * write left "Xodimlar" / "Narxlar" / "Katalog" empty. Now a failure leaves the old content.
   * ADR-030: with `expectVersion`, the write is refused (TabConflict) when the tab no longer
   * holds what the caller read (someone saved in between).
   */
  async write(rows: (string | number | boolean)[][], expectVersion?: string): Promise<void> {
    await this.ensureTab();
    const old = await this.read();
    checkVersion(this.title, versionOf(old), expectVersion);
    const width = Math.max(1, ...rows.map((r) => r.length), ...old.map((r) => r.length));
    const height = Math.max(rows.length, old.length);
    const grid = Array.from({ length: height }, (_, i) => {
      const row = rows[i] ?? [];
      return Array.from({ length: width }, (_, j) => row[j] ?? '');
    });
    await this.api(`/values/${this.range('A1')}?valueInputOption=RAW`, {
      method: 'PUT',
      body: { values: grid },
    });
    await this.ensureFormat(rows[0]?.length ?? 1);
  }

  /**
   * ADR-032: adds rows after the tab's last one (one request, no read), for an append-only log
   * ("Statistika"). Never rewrites what is there.
   */
  async append(rows: (string | number | boolean)[][]): Promise<void> {
    await this.ensureTab();
    await this.api(
      `/values/${this.range('A1')}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
      { method: 'POST', body: { values: rows } },
    );
  }

  /**
   * D-46: the tab's look, once (developer metadata). Never fails a save: a formatting error is
   * swallowed - the data is already written.
   */
  private async ensureFormat(columnCount: number): Promise<void> {
    if (!this.look || this.formatChecked) return;
    try {
      const meta = await this.api<{
        sheets?: {
          properties: { sheetId: number; title: string };
          developerMetadata?: { metadataId: number; metadataKey: string; metadataValue: string }[];
          bandedRanges?: { bandedRangeId: number }[];
          protectedRanges?: { protectedRangeId: number; description?: string }[];
        }[];
      }>(
        '?fields=sheets(properties(sheetId,title),developerMetadata(metadataId,metadataKey,metadataValue),bandedRanges(bandedRangeId),protectedRanges(protectedRangeId,description))',
      );
      const own = meta.sheets?.find((s) => s.properties.title === this.title);
      if (!own) return;
      const marks = (own.developerMetadata ?? []).filter((m) => m.metadataKey === TAB_FORMAT_KEY);
      if (marks.some((m) => m.metadataValue === TAB_FORMAT_VERSION)) {
        this.formatChecked = true;
        return;
      }
      await this.api(':batchUpdate', {
        method: 'POST',
        body: {
          requests: tabFormatRequests(
            own.properties.sheetId,
            columnCount,
            {
              bandedRangeIds: (own.bandedRanges ?? []).map((b) => b.bandedRangeId),
              protectedRangeIds: (own.protectedRanges ?? [])
                .filter((p) => p.description === TAB_PROTECTION)
                .map((p) => p.protectedRangeId),
              metadataIds: marks.map((m) => m.metadataId),
            },
            this.look,
          ),
        },
      });
      this.formatChecked = true;
    } catch {
      // the look is cosmetic: the next save tries again
    }
  }
}

export class GoogleSheetsPriceStore implements PriceStore {
  private readonly tab: SheetTab;
  constructor(config: PriceSheetConfig) {
    this.tab = new SheetTab(config, PRICE_TAB, {
      widths: [110, 170, 280, 120, 100, 160, 140, 260],
    });
  }
  async load() {
    return rowsToPriceList(await this.tab.read());
  }
  async loadVersioned() {
    const { value, version } = await this.tab.readVersioned();
    return { value: rowsToPriceList(value), version };
  }
  async save(list: PriceList, updatedAt: string, expectVersion?: string) {
    await this.tab.write(priceListToRows(list, updatedAt), expectVersion);
  }
}
