import {
  B2B_HARDWARE,
  B2B_MODELS,
  collectionHardware,
  hardwareV1,
  type B2bNote,
  type CostLine,
  type CostSource,
  type PriceService,
} from '@dafna/engine';
import { BASIS, HW_KIND } from '../manager/model';
import { priceName } from '../manager/PriceAlerts';
import { offeredModels } from '../manager/sameBoard';

/** ADR-048: the cost calculator's words (staff page, Uzbek only; material names as in 1C). */

const KIND: Record<string, string> = {
  ...HW_KIND,
  foot: 'Oyoqcha',
  handle: 'Tutqich',
  push: 'Bosib ochish mexanizmi (Тип-он)',
  hanger: 'Chiqariladigan ilgich',
  tube: 'Metall profil',
  lock: 'Qulf',
  grommet: "Kabel teshigi qopqog'i",
  other: 'Boshqa furnitura',
};

const OWN: Record<string, string> = {
  ...Object.fromEntries(B2B_MODELS.map((m) => [m.id, m.name])),
  b2b_tube_30: 'Profil 30 × 30',
  b2b_lock: 'Tumba qulfi',
  b2b_grommet: KIND.grommet!,
};
/** B2B's own furniture and the parts only it has */
export const ownName = (id: string): string => OWN[id] ?? id;

export const NOTES: Record<B2bNote, string> = {
  long_shelf: "Polka 900 mm dan uzun, egilishi mumkin. Bo'lim qo'shing.",
  low_hanging: 'Kiyim osish joyi 900 mm dan past. Tortma yoki polkani kamaytiring.',
  drawers_too_high: "Tortmalar bo'limga sig'maydi. Sonini kamaytiring.",
  manager_inside: "Yon tumbaning ichi (tortma, polka, eshik) hali hisobda yo'q.",
};

/** the name of a switch: board | edge | hw_<kind>; a service keeps the name the office gave it */
export function itemName(item: string): string {
  if (item === 'board') return 'Plita';
  if (item === 'edge') return 'Kromka';
  if (item === 'labor') return 'Ish haqi';
  if (item === 'assembly') return "Yig'ish";
  const kind = item.replace(/^hw_/, '');
  return KIND[kind] ?? kind;
}

/** "pvc_white_ufa_0_4_19" -> "Kromka 0,4 mm"; CYBER's fronts have a band of their own */
const bandName = (id: string) => {
  const mm = /_(\d+(?:_\d+)?)_\d+$/.exec(id)?.[1]?.replace('_', ',');
  return `Kromka${mm ? ` ${mm} mm` : ''}${id.includes('smoky_green') ? ', Дымчатый зелёный' : ''}`;
};

export const lineName = (l: CostLine): string =>
  l.name !== undefined
    ? l.name
    : B2B_HARDWARE.some((h) => h.id === l.ref)
      ? ownName(l.ref)
      : l.group === 'work'
        ? itemName(l.item)
        : l.group === 'edge'
          ? bandName(l.ref)
          : priceName(l.ref);

export const SOURCE: Record<CostSource, { label: string; title: string }> = {
  erp: { label: '1C', title: 'Narx 1C dan olingan' },
  entered: { label: "qo'lda", title: 'Narxni xodim yozgan' },
  site: { label: 'sayt', title: 'dafna.uz dagi sotuv narxi, tannarx emas' },
  demo: { label: 'sinov', title: 'Sinov narxi, haqiqiysi hali kiritilmagan' },
  none: { label: "narx yo'q", title: 'Narx kiritilmagan, hisobda 0' },
};

const UNIT: Record<CostLine['unit'], string> = {
  m2: 'm²',
  m: 'm',
  pcs: 'dona',
  pair: 'juft',
  product: 'mahsulot',
  pct: '%',
};

/** 0.4167 -> "0,42"; 3 -> "3" */
export const amount = (v: number): string => String(Math.round(v * 100) / 100).replace('.', ',');

export const unitName = (l: CostLine) => UNIT[l.unit];
export const basisUnit = (b: PriceService['basis']) => BASIS.find((x) => x.value === b)?.unit ?? '';

/** the hardware kinds the sold models use and the price counts, as switches */
export function hardwareItems(): string[] {
  const kinds = new Set<string>();
  for (const t of offeredModels())
    for (const s of t.bazis!.sizes)
      for (const h of collectionHardware(t, s.hardware)) {
        const item = hardwareV1.items.find((i) => i.id === h.ref);
        if (item && item.use !== 'production') kinds.add(`hw_${item.kind}`);
      }
  // drawn by rule at some sizes only (a deep wardrobe's rail), or in B2B's own furniture
  for (const k of [
    'rail',
    'rail_holder',
    'hanger',
    'castor',
    'slide',
    'tube',
    'lock',
    'grommet',
    'other',
  ])
    kinds.add(`hw_${k}`);
  return [...kinds].sort((a, b) => itemName(a).localeCompare(itemName(b)));
}
