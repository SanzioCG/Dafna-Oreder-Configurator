import {
  allMaterials,
  getMaterial,
  type CollectionProject,
  type CollectionSettings,
  type CustomGoods,
  type CustomHardware,
  type CustomMaterial,
  type FittingKind,
  type MaterialTexture,
  type PriceList,
  type PriceService,
} from '@dafna/engine';

/** D-19 / D-20 manager page: shared data helpers (Uzbek-only office page). */

export const PRODUCTS: { type: string; label: string }[] = [
  { type: 'wardrobe', label: 'Shkaf' },
  { type: 'pedestal', label: 'Ofis tumbasi' },
  { type: 'desk', label: 'Stol' },
];

export const BASIS: { value: PriceService['basis']; label: string; unit: string }[] = [
  { value: 'm2', label: '1 m² plita', unit: "so'm / m²" },
  { value: 'edge_m', label: '1 metr kromka', unit: "so'm / m" },
  { value: 'product', label: '1 dona mahsulot', unit: "so'm / dona" },
  { value: 'pct', label: 'Xarajatlardan %', unit: '%' },
  // D-29: a per-metre job typed by hand (oval edge of curved parts)
  { value: 'manual_m', label: "1 metr — qo'lda (avtomatik hisoblanmaydi)", unit: "so'm / m" },
];

/** ADR-058: the types a new fitting is chosen from, with the word the workshop uses beside it */
export const FITTING_LABEL: Record<FittingKind, string> = {
  hinge: 'Petlya (eshik uchun)',
  slide: "Yo'naltiruvchi (tortma uchun, juft)",
  handle: 'Tutqich (ruchka)',
  foot: 'Oyoqcha (nojka)',
  castor: "G'ildirak",
  rail: 'Shtanga (kiyim trubasi, metrda)',
  hanger: 'Ilgich (chiqib-kiruvchi)',
  lock: 'Qulf',
  lift_frame: "Stol ko'tarish mexanizmi",
  other: 'Boshqa',
};

export const KIND_LABEL: Record<string, string> = {
  ldsp: 'LDSP',
  mdf: 'MDF / LMDF',
  hdf: 'HDF',
  metal: 'Metall',
};

export const HW_KIND: Record<string, string> = {
  hinge: 'Petlya',
  other: 'Boshqa',
  slide: "Yo'naltiruvchi",
  handle: 'Tutqich',
  foot: 'Oyoqcha',
  push: 'Bosib ochish mexanizmi',
  hanger: 'Ilgich',
  tube: 'Metall profil',
  lock: 'Qulf',
  grommet: "Kabel teshigi qopqog'i",
  castor: "G'ildirak",
  lift_frame: "Stol ko'tarish mexanizmi",
  rail: 'Shtanga',
  rail_holder: 'Shtanga tutqichi',
  // D-28: from Dafna's stock report
  hinge_plate: 'Montaj planka',
  slide_lock: "Yo'naltiruvchi qulfi",
  sliding: 'Siljiydigan eshik mexanizmi',
  connector: 'Biriktirgich',
  screw: 'Vint / shurup',
};

/** D-28: what an item is for (hardware catalog `use`) */
export const HW_USE: Record<string, string> = {
  kiosk: 'Sotuvda',
  production: 'Ishlab chiqarish uchun',
  legacy: 'Eski (faqat eski arizalar)',
};

export const UNIT_LABEL: Record<string, string> = {
  pcs: 'dona',
  pair: 'juft',
  m: 'metr',
};

export const USAGE: { value: CustomMaterial['usage'][number]; label: string }[] = [
  { value: 'corpus', label: 'Korpus' },
  { value: 'door', label: 'Fasad / eshik' },
  { value: 'top', label: 'Stoleshnitsa' },
];

/** ADR-048: parts only B2B's own furniture has */
export const B2B_PART: Record<string, string> = {
  b2b_tube_30: 'Metall profil 30 × 30',
  b2b_lock: 'Tumba qulfi',
  b2b_grommet: "Kabel teshigi qopqog'i",
};

/** the 1C code key of the edge band (one edge band price today) */
export const EDGE_BAND_KEY = 'edge_band';

export const money = (v: number) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

type Sheet = { lengthMm: number; widthMm: number };

/** a sheet's area in a 1C name (m², as Dafna writes it) -> its size */
const SHEET_AREAS: [RegExp, Sheet][] = [
  [/5[.,]79\d?|5[.,]8/, { lengthMm: 2800, widthMm: 2070 }],
  [/5[.,]03(?:25)?/, { lengthMm: 2750, widthMm: 1830 }],
  // ADR-025: MODEST's Kashemir - "4.57 кв. УФА", "Кроношпан 4,57" (4.575 m²)
  [/4[.,]57(?:5)?/, { lengthMm: 2500, widthMm: 1830 }],
  [/5[.,]17(?:5)?/, { lengthMm: 2500, widthMm: 2070 }],
  [/3[.,]41(?:6)?/, { lengthMm: 2800, widthMm: 1220 }],
];

/**
 * A board's sheet size from its 1C name, as Dafna writes it there: the size ("2800*2070",
 * "2,8×2,07") or the sheet's area in m² ("5,796", "4.57 кв"); null when the name states none.
 */
export function sheetFromName(name: string): Sheet | null {
  const mm = /(?<!\d)(\d{4})\s*[*xх×]\s*(\d{4})(?!\d)/i.exec(name);
  const m = /(?<![\d.,])(\d)[.,](\d{1,2})\s*[*xх×]\s*(\d)[.,](\d{1,3})(?![\d.,])/i.exec(name);
  const size = mm
    ? [Number(mm[1]), Number(mm[2])]
    : m
      ? [Number(`${m[1]}.${m[2]}`) * 1000, Number(`${m[3]}.${m[4]}`) * 1000]
      : null;
  if (size && size.every((v) => v >= 500 && v <= 4000))
    return { lengthMm: Math.max(size[0]!, size[1]!), widthMm: Math.min(size[0]!, size[1]!) };
  for (const [re, sheet] of SHEET_AREAS)
    if (new RegExp(`(?<![\\d.,])(?:${re.source})(?![\\d])`).test(name)) return { ...sheet };
  return null;
}

/** the sheet size GibLab assumes (server/giblab.ts sheetSize): EGGER and HDF/MDF 2800 × 2070,
 * other chipboard 2750 × 1830 — the manager corrects it per board */
export const defaultSheet = (id: string) => {
  const m = getMaterial(allMaterials, id);
  return m && m.kind === 'ldsp' && !m.code
    ? { lengthMm: 2750, widthMm: 1830 }
    : { lengthMm: 2800, widthMm: 2070 };
};

/** a material being added (no id until saved) or a saved one */
/**
 * D-31: an entry taken from 1C carries its 1C article and so'm price until it is saved (the
 * server then links them to the new id in the price list; they are not kept in the catalog)
 */
interface ErpFields {
  erpArticle?: string;
  /** ADR-045: the exact 1C item */
  erpKey?: string;
  erpPrice?: number;
  erpSheet?: { lengthMm: number; widthMm: number };
  /** D-34: the eman.uz picture copied into our store (a board's decor photo) */
  erpPicture?: string;
  /**
   * ADR-058: this entry's name until "Saqlash" gives it an id, so that a collection can take it in
   * the same save (outsideDecor). Without `erpArticle`, `erpPrice` is a price typed by hand
   */
  newKey?: string;
}
export type MaterialDraft = Omit<CustomMaterial, 'id'> & { id?: string } & ErpFields;
export type HardwareDraft = Omit<CustomHardware, 'id' | 'brandKey'> & {
  id?: string;
  brandKey?: string;
} & Omit<ErpFields, 'erpSheet' | 'erpPicture'>;
export type GoodsDraft = Omit<CustomGoods, 'id'> & { id?: string } & Pick<
    ErpFields,
    'erpPrice' | 'newKey'
  > & {
    /** its own %, until "Saqlash"; then in PriceList.goodsMarkupPct */
    markupPct?: number;
  };
export type ProjectDraft = Omit<CollectionProject, 'id'> & { id?: string };
export interface CatalogDraft {
  materials: MaterialDraft[];
  hardware: HardwareDraft[];
  /** D-21: material id -> decor photo */
  textures?: Record<string, MaterialTexture>;
  /** founder 2026-12-01: a collection's decors, hardware and sizes ("Kolleksiyalar") */
  collections?: Record<string, CollectionSettings>;
  /** ADR-058: finished things sold next to the furniture ("Tashqi tovarlar") */
  goods?: GoodsDraft[];
  /** ADR-057: collections being prepared ("Kolleksiyalar") */
  projects?: ProjectDraft[];
  /** founder 2026-12-30: boards and fittings taken off the lists (CatalogExtension.offList) */
  offList?: string[];
  /** founder 2026-12-30: built-in fitting id -> its photo */
  hardwarePhotos?: Record<string, string>;
}

/** D-21: uploads a decor photo for a material, returns its URL or an error code */
export type UploadTexture = (
  materialId: string,
  image: Blob,
) => Promise<{ ok: true; url: string } | { ok: false; code: string }>;

export const NEW_MATERIAL: MaterialDraft = {
  kind: 'ldsp',
  name: '',
  code: '',
  brand: '',
  thicknessMm: 16,
  colorHex: '#c8b49a',
  group: 'wood',
  usage: ['corpus', 'door'],
  grain: true,
  moistureResistant: false,
  visible: true,
  note: '',
};

export const NEW_HARDWARE: HardwareDraft = {
  kind: 'hinge',
  brand: '',
  model: '',
  softClose: true,
  visible: true,
  note: '',
};

/**
 * Labour and assembly are services on this page ("Ish haqi — 1 m²", "Yig'ish — 1 m²", …): a
 * list saved before D-20 (labour per m², assembly per product) is turned into services, the same
 * price. A list never saved (DEMO) also gets the usual services to fill in.
 */
/**
 * D-29: Rover (CNC) per m²; oval edge per metre - only for curved (not straight, not radial)
 * parts, typed by hand, never counted. Drilling (prisadka) is left as it is for now.
 */
export const D29_SERVICES: PriceService[] = [
  { id: 's_rover', name: 'Rover (CNC ishlov)', basis: 'm2', products: [], price: 0 },
  { id: 's_oval', name: 'Ovalniy kromka', basis: 'manual_m', products: [], price: 0 },
];

export function toServiceModel(list: PriceList): PriceList {
  const services = [...(list.services ?? [])];
  const has = (id: string) => services.some((s) => s.id === id);
  if (list.laborPerM2 > 0 && !has('s_labor'))
    services.unshift({
      id: 's_labor',
      name: 'Ish haqi (kesish, ishlov berish)',
      basis: 'm2',
      products: [],
      price: list.laborPerM2,
    });
  for (const [type, price] of Object.entries(list.assembly ?? {}))
    if (price > 0 && !has(`s_asm_${type}`))
      services.push({
        id: `s_asm_${type}`,
        name: "Yig'ish",
        basis: 'product',
        products: [type],
        price,
      });
  if (list.demo) {
    if (!has('s_edge'))
      services.push({ id: 's_edge', name: 'Kromkalash', basis: 'edge_m', products: [], price: 0 });
    if (!has('s_assembly'))
      services.push({ id: 's_assembly', name: "Yig'ish", basis: 'm2', products: [], price: 0 });
    // D-29: the services the founder listed (2026-11-24); prices are the manager's to fill in. One
    // taken off a saved list stays off (ADR-060): back at 0 it would keep B2B's offers from a price
    for (const sv of D29_SERVICES) if (!has(sv.id)) services.push({ ...sv });
  }
  return { ...list, laborPerM2: 0, assembly: {}, services };
}

export const ERRORS: Record<string, string> = {
  unauthorized: 'Kirish muddati tugadi — qayta kiring',
  rate_limited: "Juda ko'p urinish: 10 daqiqadan keyin qayta urining",
  not_configured: 'Server sozlanmagan',
  invalid_price: "Narxlardan biri noto'g'ri",
  invalid_catalog: "Yangi material yoki furnituraning majburiy maydoni to'ldirilmagan",
  storage_not_configured:
    'Rasm saqlash joyi ulanmagan (Vercel: Storage → Blob, BLOB_READ_WRITE_TOKEN)',
  invalid_texture: 'Rasm JPG, PNG yoki WebP bo‘lishi kerak',
  too_large: 'Rasm juda katta',
  file_too_large: 'Fayl juda katta: siqilganda 4 MB dan oshmasin',
  invalid_file: 'Bu turdagi fayl qabul qilinmaydi (b3d, pdf, dwg, dxf, step, obj, glb, fbx, zip)',
  // ADR-030: others keep saving at this very moment (the page merges and tries again by itself)
  conflict: 'Hozir boshqa xodim ham saqlayapti. Bir ozdan keyin «Saqlash»ni yana bosing',
  network: "Server bilan aloqa yo'q",
};

/** "services.2" -> "Xizmatlar: 3-qator" (the manager sees where the problem is) */
export function fieldText(field: string | undefined): string {
  if (!field) return '';
  const [part, n] = field.split('.');
  const row = n !== undefined && /^\d+$/.test(n) ? `${Number(n) + 1}-qator` : n;
  const where: Record<string, string> = {
    services: 'Xizmatlar',
    textures: 'Tekstura',
    materials: 'Yangi materiallar',
    hardware: 'Yangi furnitura',
    goods: 'Tashqi tovarlar',
    projects: 'Yangi kolleksiyalar',
    boardSheets: 'Listlar',
    hardwareprice: 'Furnitura',
    markupPct: 'Foyda %',
    b2bMarkupPct: 'B2B ustamasi %',
    goodsMarkupPct: 'Tashqi tovar foizi',
  };
  return ` — ${where[part ?? ''] ?? part}${row ? `: ${row}` : ''}`;
}

/**
 * ADR-045: a board taken from 1C on "Kolleksiyalar" gets its id on "Saqlash"; until then the
 * collection names it by its 1C key and the server puts the new id in (server/catalog.ts)
 */
export const erpDecor = (key: string) => `erp:${key}`;
/** ADR-058: the same for an entry typed by hand on "Tashqi tovarlar" */
export const newRef = (key: string) => `new:${key}`;
/** how a collection names an entry of the draft: its id, or until "Saqlash" its 1C / own key */
export const draftRef = (x: { id?: string; erpKey?: string; newKey?: string }) =>
  x.id ?? (x.erpKey ? erpDecor(x.erpKey) : x.newKey ? newRef(x.newKey) : undefined);
export const isErpDecor = (id: string) => id.startsWith('erp:');
