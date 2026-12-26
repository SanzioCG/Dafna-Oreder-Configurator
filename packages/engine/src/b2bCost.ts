import { b2bHardware } from './b2bFurniture.js';
import {
  computeBom,
  computePrice,
  sheetSizeOf,
  type HardwareCatalog,
  type PriceList,
} from './bom.js';
import {
  NO_COST_SETTINGS,
  costOf,
  type CostLine,
  type CostResult,
  type CostSettings,
} from './cost.js';
import { nestOrder } from './nesting.js';
import type { GenerateResult, Material, MaterialCatalog, Template } from './types.js';

/**
 * ADR-048: the cost of a whole B2B request: many pieces, each a site model or one of B2B's own,
 * cut together on the same sheets. Any board, edge band or hardware of a piece may be replaced by
 * any 1C item, its count changed, and any 1C item added. The calculation is the site's
 * (computePrice, nestOrder) without the profit %.
 */
export interface CostPick {
  /** erpPickId(1C key) */
  id: string;
  name: string;
  /** so'm for one unit of the line it stands in (a board: one sheet); 0 = 1C has no price */
  price: number;
  /** a board */
  board?: { lengthMm: number; widthMm: number; thicknessMm: number; grain: boolean };
}
export const ERP_PICK = 'x1c_';
export const erpPickId = (key: string) => `${ERP_PICK}${key.replace(/-/g, '')}`;

export interface CostPiece {
  /** a site model; absent for B2B's own */
  template?: Template;
  productType: string;
  result: GenerateResult;
  quantity: number;
  /** a material / edge band / hardware id of the piece -> the 1C item instead of it */
  swap: Record<string, CostPick>;
  /** a hardware id of the piece -> its count, changed by hand */
  counts: Record<string, number>;
  added: { pick: CostPick; qty: number }[];
}

/** the parts of a request nested at once (about a third of a second) */
const MOST_PARTS = 1200;

export interface PieceLine extends CostLine {
  /** the piece's own id of this line, before a 1C item took its place */
  own?: string;
  /** the index in `added` */
  added?: number;
  /** the count was changed by hand */
  counted?: boolean;
}
export interface PieceCost extends CostResult {
  lines: PieceLine[];
  /** one piece cut alone */
  alone: number;
  /** boards with a part larger than the sheet: the cost lacks them */
  tooLarge: string[];
}

const pseudo = (productType: string): Template => ({
  templateId: 'b2b',
  templateVersion: '1',
  productType,
  generator: 'b2b',
  units: 'mm',
  parameters: [],
  constants: {},
  constructionRules: [],
});

export function costPieces(
  pieces: CostPiece[],
  list: PriceList,
  materials: MaterialCatalog,
  settings: CostSettings = NO_COST_SETTINGS,
): { items: PieceCost[]; boards: { material: string; sheets: number }[] } {
  const picked = pieces.flatMap((p) => [...Object.values(p.swap), ...p.added.map((a) => a.pick)]);
  const nameOf = new Map(picked.map((p) => [p.id, p.name]));
  const boards = picked.filter((p) => p.board);
  const catalog: MaterialCatalog = {
    ...materials,
    materials: [
      ...materials.materials,
      ...boards.map((p): Material => ({
        id: p.id,
        kind: 'ldsp',
        decorName: p.name,
        thicknessMm: p.board!.thicknessMm,
        colorHex: '#cccccc',
        group: p.board!.grain ? 'wood' : 'plain',
        textureUrl: null,
        customerVisible: false,
        unconfirmed: false,
      })),
    ],
  };
  const prices: PriceList = {
    ...list,
    boardSheets: {
      ...list.boardSheets,
      ...Object.fromEntries(boards.map((p) => [p.id, { ...p.board!, price: p.price }])),
    },
    // a 1C board without a price is no trial price of its kind: it has none
    boardPerM2ById: {
      ...list.boardPerM2ById,
      ...Object.fromEntries(boards.filter((p) => p.price <= 0).map((p) => [p.id, 0])),
    },
  };
  const made = pieces.map((p) => {
    const result: GenerateResult = {
      ...p.result,
      panels: p.result.panels.map((x) =>
        p.swap[x.material]?.board ? { ...x, material: p.swap[x.material]!.id } : x,
      ),
    };
    return {
      ...p,
      result,
      bom: computeBom(p.template ?? pseudo(p.productType), {}, result, b2bHardware),
    };
  });
  // a raskroy of thousands of parts takes seconds and tells a piece the same share of a sheet as
  // that of a smaller batch in the same proportions
  const parts = made.reduce((n, m) => n + m.quantity * m.result.panels.length, 0);
  const batch = Math.max(1, parts / MOST_PARTS);
  const sheets = nestOrder(
    made.map((m) => ({
      result: m.result,
      quantity: Math.max(1, Math.round(m.quantity / batch)),
      catalog,
    })),
    (id) => sheetSizeOf(id, prices),
  );
  const boardSheets =
    batch === 1
      ? sheets.boards.map(({ material, sheets: n }) => ({ material, sheets: n }))
      : sheets.boards.map(({ material }) => ({
          material,
          sheets: Math.ceil(
            made.reduce((n, m, i) => n + m.quantity * (sheets.shares[i]![material] ?? 0), 0),
          ),
        }));
  const items = made.map((m, i): PieceCost => {
    const ownOf = new Map(Object.entries(m.swap).map(([own, pick]) => [pick.id, own]));
    const cost = (counts: Record<string, number>) => {
      const price = computePrice(m.bom, catalog, prices, m.productType, counts);
      const marks: Pick<PieceLine, 'own' | 'added' | 'counted'>[] = [];
      const kinds = new Map<string, string>();
      const lines = price.lines.map((l) => {
        if (l.kind === 'board') {
          marks.push({ own: ownOf.get(l.ref) ?? l.ref });
          return l;
        }
        const pick = m.swap[l.ref];
        const qty = l.kind === 'hardware' ? (m.counts[l.ref] ?? l.qty) : l.qty;
        const unitPrice = pick ? pick.price : l.unitPrice;
        marks.push({ own: l.ref, ...(qty !== l.qty ? { counted: true } : {}) });
        if (pick && l.kind === 'hardware')
          kinds.set(pick.id, b2bHardware.items.find((h) => h.id === l.ref)?.kind ?? 'other');
        return { ...l, ref: pick?.id ?? l.ref, qty, unitPrice, cost: Math.round(qty * unitPrice) };
      });
      m.added.forEach(({ pick, qty }, n) => {
        marks.push({ added: n });
        lines.push({
          kind: 'hardware',
          ref: pick.id,
          qty,
          unit: 'pcs',
          unitPrice: pick.price,
          cost: Math.round(qty * pick.price),
        });
      });
      const hw: HardwareCatalog = {
        ...b2bHardware,
        items: [
          ...b2bHardware.items,
          ...[...kinds].map(([id, kind]) => ({ ...b2bHardware.items[0]!, id, kind })),
        ],
      };
      const r = costOf({ ...price, lines }, prices, m.productType, settings, hw);
      return {
        ...r,
        lines: r.lines.map((l, n): PieceLine => {
          const name = l.group === 'work' ? undefined : nameOf.get(l.ref);
          return { ...l, ...(name ? { name } : {}), ...marks[n] };
        }),
      };
    };
    return {
      ...cost(sheets.shares[i]!),
      alone: cost(sheets.alone[i]!).total,
      tooLarge: sheets.tooLarge[i]!,
    };
  });
  return { items, boards: boardSheets };
}

/** A bought-in thing (a chair, a sofa): what it is bought for, nothing else. */
export function costGoods(
  name: string,
  price: number,
  from: 'erp' | 'site' | 'entered',
): PieceCost {
  return {
    lines: [
      {
        item: 'goods',
        group: 'goods',
        ref: 'goods',
        name,
        qty: 1,
        unit: 'pcs',
        unitPrice: price,
        cost: price,
        source: price <= 0 ? 'none' : from,
        on: true,
      },
    ],
    total: price,
    demo: 0,
    unpriced: price > 0 ? 0 : 1,
    alone: price,
    tooLarge: [],
  };
}
