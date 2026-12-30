import type { FittingKind, PriceList } from '@dafna/engine';
import { notBoard } from './boardType';
import type { KindGroup } from './erp';
import { isPack } from './erpApply';
import {
  NEW_HARDWARE,
  NEW_MATERIAL,
  sheetFromName,
  type HardwareDraft,
  type MaterialDraft,
} from './model';

/** What a 1C item is on our pages, guessed from its 1C name (D-31). */
export interface ErpKind {
  key: string;
  name: string;
  folder: boolean;
  /** D-32: top kinds only - the default group by name */
  group?: KindGroup;
}
export interface ErpRow {
  key: string;
  name: string;
  article: string;
  unit: string;
  price: number | null;
  currency: string | null;
  stock: number | null;
}

type AddKind = 'ldsp' | 'mdf' | 'hinge' | 'slide';
export const THICKNESS = [16, 16.7, 18, 22, 25];

/** D-31: a first guess of what a 1C item is, from its name */
export function guessFromName(name: string): {
  kind: AddKind;
  thicknessMm: number;
  brand: string;
  softClose: boolean;
  group: 'wood' | 'plain';
  sheet: { lengthMm: number; widthMm: number };
} {
  const n = name.toLowerCase();
  const kind: AddKind = /петл|hinge/.test(n)
    ? 'hinge'
    : /направляющ|slide/.test(n)
      ? 'slide'
      : /мдф|mdf/.test(n) && !/лдсп/.test(n)
        ? 'mdf'
        : 'ldsp';
  const t = Number((/(\d{1,2}(?:[.,]\d)?)\s*мм/i.exec(name)?.[1] ?? '16').replace(',', '.'));
  const thicknessMm = THICKNESS.includes(t) ? t : 16;
  const BRANDS: [RegExp, string][] = [
    [/кроностар|kronostar/i, 'Kronostar'],
    [/эггер|egger/i, 'Egger'],
    [/кастамону|kastamonu/i, 'Kastamonu'],
    [/кроноспан|kronospan/i, 'Kronospan'],
    [/свисс\s*крон|swiss\s*krono/i, 'Swiss Krono'],
    [/ультрадекор|ultradecor/i, 'Ultradecor'],
    [/старвуд|starwood/i, 'Starwood'],
    [/деконекст|deconext/i, 'Deconext'],
    [/samet|самет/i, 'Samet'],
    [/camet|камет/i, 'Camet'],
    [/hettich|хеттих/i, 'Hettich'],
    [/blum|блюм/i, 'Blum'],
    [/master/i, 'Samet'],
  ];
  const brand = BRANDS.find(([re]) => re.test(name))?.[1] ?? '';
  const softClose = /доводчик|soft\s*close/i.test(name);
  const group = /дуб|орех|ясень|клён|клен|вяз|сосна|бук|oak|wood|walnut/i.test(name)
    ? 'wood'
    : 'plain';
  // the sheet size from the 1C name: "5,0325" m² = 2750 × 1830, "5,796" = 2800 × 2070, …
  const sheet = sheetFromName(name) ?? { lengthMm: 2800, widthMm: 2070 };
  return { kind, thicknessMm, brand, softClose, group, sheet };
}

/** the 1C name without the sheet area / size noise, for the kiosk */
export function cleanName(name: string): string {
  // D-37: "ЛДСП" (the usual board) is dropped; "ЛМДФ" / "МДФ" stay - 1C has the same decor as
  // both (e.g. Ультрадекор Железный камень), and an MDF board is not a pedestal / desk carcass
  return name
    .replace(/^(лдсп|дсп)\s+/i, '')
    .replace(/\s*\d[.,]\d{2,4}(\s*кв)?\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

/** so'm per sheet (boards) or per unit (hardware) from a 1C price */
export function somPrice(
  r: Pick<ErpRow, 'price' | 'currency' | 'unit'>,
  list: PriceList,
  sheet?: { lengthMm: number; widthMm: number },
): number | undefined {
  if (r.price === null || r.price <= 0) return undefined;
  let v: number | undefined;
  if (!r.currency || /сум|sum|uzs|so'?m/i.test(r.currency)) v = r.price;
  else if (/usd|доллар|\$/i.test(r.currency) && list.usdRate) v = r.price * list.usdRate;
  if (v === undefined) return undefined;
  if (sheet && /м2|м²|m2|кв/i.test(r.unit)) v = (v * sheet.lengthMm * sheet.widthMm) / 1e6;
  return Math.round(v);
}

/**
 * D-42: a 1C item taken in one click (the switch or "Saytda ko'rsatish" for several): its kind,
 * name, brand, thickness and sheet guessed from the 1C name, price from 1C. A board only from
 * the materials group, a hinge / slide only when the name says so; anything else needs the form.
 */
export function quickDraft(
  row: ErpRow,
  group: KindGroup | null,
  list: PriceList,
  picture?: string,
): Added | null {
  if (!row.article) return null;
  const g = guessFromName(row.name);
  const board = g.kind === 'ldsp' || g.kind === 'mdf';
  // a handle, a foot …: its name must say so; a rail's metre price is looked at in the form
  const fitting = group === 'hardware' ? fittingKind(row.name) : null;
  if (fitting && fitting !== 'rail')
    return {
      type: 'hardware',
      item: {
        ...NEW_HARDWARE,
        ...fittingDraft(row, list),
        kind: fitting,
        brand: g.brand || '—',
        model: cleanName(row.name),
        photoUrl: picture,
      },
    };
  if (board && (group !== 'material' || notBoard(row.name))) return null;
  if (!board && group === 'other') return null;
  const price = somPrice(row, list, board ? g.sheet : undefined);
  const erp = { erpArticle: row.article, erpKey: row.key, erpPrice: price };
  const note = `1C: ${row.name}`.slice(0, 200);
  if (board)
    return {
      type: 'material',
      item: {
        ...NEW_MATERIAL,
        kind: g.kind,
        name: cleanName(row.name),
        brand: g.brand,
        code: '',
        thicknessMm: g.thicknessMm,
        group: g.group,
        grain: g.group === 'wood',
        usage: ['corpus', 'door', 'top'],
        note,
        ...erp,
        erpSheet: g.sheet,
        erpPicture: picture,
      } as MaterialDraft,
    };
  return {
    type: 'hardware',
    item: {
      ...NEW_HARDWARE,
      kind: g.kind,
      brand: g.brand || '—',
      model: cleanName(row.name),
      softClose: g.softClose,
      note,
      photoUrl: picture,
      ...erp,
    } as HardwareDraft,
  };
}

export type Added =
  { type: 'material'; item: MaterialDraft } | { type: 'hardware'; item: HardwareDraft };

/** D-33: the kiosk model line from a 1C name: the part before "/", without the brand word */
export function modelOf(name: string, brand: string): string {
  let m = cleanName(name).split('/')[0]!.trim();
  if (brand && m.toLowerCase().startsWith(brand.toLowerCase())) m = m.slice(brand.length).trim();
  return m.slice(0, 60);
}

/** founder 2026-12-30: what kind of fitting a 1C name says; null = the person chooses */
export function fittingKind(name: string): FittingKind | null {
  const KINDS: [RegExp, FittingKind][] = [
    [/петл|hinge/i, 'hinge'],
    [/направляющ|slide/i, 'slide'],
    [/ручк/i, 'handle'],
    [/штанг/i, 'rail'],
    [/вешал/i, 'hanger'],
    [/колес|ролик/i, 'castor'],
    [/опор|ножк|подпятник/i, 'foot'],
    [/замок|замк/i, 'lock'],
  ];
  return KINDS.find(([re]) => re.test(name))?.[1] ?? null;
}

/**
 * The start of the "Yangi furnitura" form from a 1C item; `usable`: its price is for the unit we
 * count in (a rail by the metre, no pack), so the item may be linked with it
 */
export function fittingDraft(row: ErpRow, list: PriceList): Partial<HardwareDraft> {
  const { brand, softClose } = guessFromName(row.name);
  return {
    ...(fittingKind(row.name) ? { kind: fittingKind(row.name)! } : {}),
    brand,
    model: modelOf(row.name, brand),
    softClose,
    note: `1C: ${row.name}`.slice(0, 200),
    erpArticle: row.article || row.name.slice(0, 40),
    erpKey: row.key,
    erpPrice: isPack(row.unit) ? undefined : somPrice(row, list),
  };
}
