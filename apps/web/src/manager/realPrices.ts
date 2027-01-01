import {
  B2B_HARDWARE,
  B2B_MODELS,
  allMaterials,
  boardThickness,
  buildB2b,
  collectionHardware,
  countedAtDemo,
  getMaterial,
  hardwareV1,
  newB2bPiece,
  priceListDemo,
  priceSourceOf,
  trialBoard,
  trialFitting,
  type CostSource,
  type PriceList,
  type Template,
} from '@dafna/engine';
import { b2bBoards } from '../b2b/boards';
import type { ErpItem } from './erp';
import type { ErpWant } from './erpText';
import { linkErp, takePicked, type ErpPrice, type PickedPrice } from './erpApply';
import { EDGE_BAND_KEY, defaultSheet } from './model';
import { offeredModels, usedBoards } from './sameBoard';

/**
 * ADR-054: every price a cost is made of: the boards, the edge band and the hardware of the models
 * the site sells and of B2B's own furniture, in every board B2B offers. "Materiallar" and
 * "Furnitura" list them all.
 */
export interface Part {
  id: string;
  kind: 'board' | 'edge' | 'hardware';
  /** no model of the site takes it */
  b2bOnly?: boolean;
}

/** B2B's own furniture in the forms that use every part it can have */
function b2bParts() {
  const inside = { shelves: 1, drawers: 1, rail: true };
  const thickness = boardThickness(allMaterials.materials);
  return B2B_MODELS.flatMap((m) => {
    const p = newB2bPiece(m.id);
    const cabinet = p.sections.length > 0;
    return [
      p,
      {
        ...p,
        castors: !p.castors,
        ...(cabinet ? { doors: 'full' as const, sections: [inside, inside, inside] } : {}),
      },
    ].map((x) => buildB2b(x, thickness));
  });
}

/**
 * A model's hardware at every size it is sold in: what its drawings list, and what the fills of a
 * wardrobe put in their place (a longer pull-out hanger in a deeper one, or a rail).
 */
function modelHardware(t: Template): string[] {
  const { sizes, param } = t.bazis!;
  const fill = param?.interior;
  const fills = fill
    ? [...fill.pullOuts.map((h) => h.ref), fill.rail.ref, fill.rail.holder].map((ref) => ({
        ref,
        qty: 1,
      }))
    : [];
  return [...sizes.map((s) => s.hardware), fills].flatMap((hs) =>
    collectionHardware(t, hs).map((h) => h.ref),
  );
}

/** the boards B2B's own furniture is always made of: they stay on the list */
export const b2bFixedBoards = (): Set<string> =>
  new Set(
    b2bParts().flatMap((b) => b.panels.filter((p) => p.role !== 'frame').map((p) => p.material)),
  );

/** the fittings known now: the added ones too (b2bHardware is a list of the built-in ones) */
const everyItem = () => [...hardwareV1.items, ...B2B_HARDWARE];

export function pricedParts(): Part[] {
  const own = b2bParts();
  const site = new Set([...usedBoards(), ...offeredModels().flatMap(modelHardware)]);
  const only = (id: string) => (site.has(id) ? {} : { b2bOnly: true });
  const boards = new Set([
    ...usedBoards(),
    ...b2bBoards().map((m) => m.id),
    ...own.flatMap((b) => b.panels.filter((p) => p.role !== 'frame').map((p) => p.material)),
  ]);
  const hardware = new Set([
    ...offeredModels().flatMap(modelHardware),
    ...own.flatMap((b) => (b.hardware ?? []).map((h) => h.ref)),
  ]);
  return [
    ...[...boards].map((id) => ({ id, kind: 'board' as const, ...only(id) })),
    { id: EDGE_BAND_KEY, kind: 'edge' },
    ...everyItem()
      // connectors and screws are in no price (ADR-048)
      .filter((h) => hardware.has(h.id) && h.use !== 'production')
      .map((h) => ({ id: h.id, kind: 'hardware' as const, ...only(h.id) })),
  ];
}

/** so'm: a board by the sheet, the rest by the unit; 0 = none */
export const priceOf = (p: Part, list: PriceList): number =>
  p.kind === 'board'
    ? (list.boardSheets?.[p.id]?.price ?? 0)
    : p.kind === 'edge'
      ? list.edgePerM
      : (list.hardware[p.id] ?? 0);

/** a board without a sheet price is counted by the trial price of its kind */
export const sourceOfPart = (p: Part, list: PriceList): CostSource =>
  p.kind === 'board' && priceOf(p, list) <= 0
    ? 'demo'
    : priceSourceOf({ kind: p.kind, ref: p.id }, priceOf(p, list), list);

/** ADR-060: a person says the price is right, though it equals the trial figure */
export const confirmPrice = (list: PriceList, id: string, price: number): PriceList => ({
  ...list,
  confirmed: { ...list.confirmed, [id]: price },
});

/** the parts that stand at 0; a board nobody ever priced is counted at a trial price already */
export const withoutPrice = (list: PriceList, parts: Part[]): Part[] =>
  parts.filter((p) => priceOf(p, list) <= 0 && !(p.kind === 'board' && countedAtDemo(p.id, list)));

/** ADR-060 update (founder 2027-01-01): a trial price for what nobody has a price of yet */
export function giveTrial(list: PriceList, parts: Part[]): PriceList {
  const next: PriceList = {
    ...list,
    hardware: { ...list.hardware },
    boardSheets: { ...list.boardSheets },
    trial: { ...list.trial },
  };
  for (const p of withoutPrice(list, parts)) {
    if (p.kind === 'edge') {
      next.edgePerM = priceListDemo.edgePerM;
      continue;
    }
    let price: number;
    if (p.kind === 'board') {
      const m = getMaterial(allMaterials, p.id);
      if (!m) continue;
      const sheet = list.boardSheets?.[p.id] ?? defaultSheet(p.id);
      price = trialBoard(m, sheet);
      next.boardSheets![p.id] = { ...sheet, price };
    } else {
      price = trialFitting(everyItem().find((h) => h.id === p.id)?.kind ?? 'other');
      next.hardware[p.id] = price;
    }
    next.trial![p.id] = price;
  }
  return next;
}

export const isReal = (s: CostSource) => s === 'erp' || s === 'entered';

const UD = ['Ультрадекор', '4,575'];
const EGGER = ['ЛДСП', 'Эггер', '16мм'];
/**
 * What each board is in 1C, as agreed with the founder on 2026-12-25 (names and articles from his
 * screenshots of 1C). A board not named here is for a person to choose. A person looks at every
 * item found before it is linked.
 */
const BOARDS: Record<string, Omit<ErpWant, 'id'>> = {
  hdf_white_3: { article: '0101 PE', words: ['ЛХДФ', '2800', '2070', 'Апельсин'] },
  ldsp_kashemir_5981_16: { article: '5981 BS', words: [...UD, 'Кашемир'] },
  ldsp_white_16: { article: '0101 PE', words: [...UD, 'Белый'] },
  ldsp_white_ufa_0100_16: { article: '0101 SM', words: [...UD, 'Белый'] },
  ldsp_oak_sonoma_16: { article: '3025 PR', words: [...UD, 'Сонома'] },
  ldsp_smoky_green_c521_16: { article: 'C521 SU', words: ['Ультрадекор', '5,796', 'Зеленый'] },
  egger_u963_st9_16: { article: '0164 PE', words: [...UD, 'Антрацит'] },
  kronospan_k001_16: { article: 'K001 PW', words: UD },
  kronospan_k002_16: { article: 'K002 PW', words: UD },
  kronospan_k004_16: { article: 'K004 PW', words: UD },
  kronospan_k015_16: { article: 'K015 PW', words: UD },
  ldsp_white_22: { article: '0101 PE', words: ['ЛДСП', 'Ультрадекор', 'Белый', '22мм'] },
  // B2B's further boards: the maker's own code and structure, in our thickness (2026-12-30)
  egger_u702_st9_16: { article: 'U702 ST9', words: EGGER },
  egger_u727_st9_16: { article: 'U727 ST9', words: EGGER },
  egger_u788_st9_16: { article: 'U788 ST9', words: EGGER },
  egger_f765_st20_16: { article: 'F765 ST20', words: EGGER },
  egger_u335_st9_16: { article: 'U335 ST9', words: EGGER },
  egger_h3730_st10_16: { article: 'H3730 ST10', words: EGGER },
  egger_h3133_st12_16: { article: 'H3133 ST12', words: EGGER },
};

/** what 1C is asked for a part; null = nothing sure is known of its 1C item */
export function wantOf({ id, kind }: Part): ErpWant | null {
  if (kind === 'board') return BOARDS[id] ? { id, ...BOARDS[id] } : null;
  const h = everyItem().find((i) => i.id === id);
  if (!h) return null;
  // the drawing office names a part with its 1C article: "Ручка рим 160 мм (FR014)"
  const article = /\(((?=[^)]*\d)[A-Za-z\d]{4,})\)\s*$/.exec(h.model ?? '')?.[1];
  if (article) return { id, article };
  // the stock report's name, the Russian half of it
  const name = h.erpName?.split('/')[0]!.trim();
  return name ? { id, name } : null;
}

export interface Found {
  item: ErpItem;
  price: ErpPrice | undefined;
}

/** links the parts found and takes their prices; one whose price cannot be taken stays as it was */
export function linkFound(list: PriceList, found: [id: string, f: Found][]) {
  const refused: Record<string, PickedPrice> = {};
  let next = list;
  for (const [id, { item, price }] of found) {
    const linked = linkErp(next, id, item.article || item.name.slice(0, 60), item.key);
    const r = takePicked(linked, id, price);
    if (r.outcome === 'taken') next = r.list;
    else refused[id] = r.outcome;
  }
  return { list: next, refused };
}
