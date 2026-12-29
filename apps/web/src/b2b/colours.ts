import {
  allMaterials,
  b2bModel,
  collectionDecors,
  currentTemplate,
  getMaterial,
  type Material,
} from '@dafna/engine';
import type { B2bLine, OwnLine } from './request';

/** ADR-048, update 2026-12-29: one colour for several lines of a request. */

const board = (id: string) => getMaterial(allMaterials, id);

/** B2B's own furniture: the boards one sees, the largest first */
function seen({ piece }: OwnLine): ('top' | 'body' | 'front')[] {
  const { shape } = b2bModel(piece.model)!;
  if (shape === 'metal') return piece.panels ? ['top', 'body'] : ['top'];
  if (shape === 'manager') return ['top', 'body', 'front'];
  const fronts =
    shape === 'pedestal' || piece.doors !== 'none' || piece.sections.some((s) => s.drawers > 0);
  return fronts ? ['front', 'body'] : ['body'];
}

/** the boards of a line, for its row: ours, or the 1C item put in the place of ours */
export function coloursOf(l: B2bLine): { id: string; name: string | null; swapped?: string }[] {
  if (l.kind === 'goods') return [];
  const ids = l.kind === 'site' ? [String(l.params.decor)] : seen(l).map((k) => l.piece[k]);
  return [...new Set(ids)].map((id) => ({
    id,
    name: board(id)?.decorName ?? null,
    ...(l.swap[id] && { swapped: l.swap[id].name }),
  }));
}

/** the boards of the collections on sale come first: one Кашемир of the two, the one sold */
let sold: ReadonlySet<string> = new Set();
export const preferBoards = (ids: Iterable<string>) => {
  sold = new Set(ids);
};

/** a board of this colour as thick as the one it replaces: the construction stays as it is */
function sameThick(id: string, colour: string): Material | undefined {
  const mm = board(id)?.thicknessMm;
  if (board(id)?.decorName === colour) return board(id);
  const all = allMaterials.materials.filter(
    (m) => m.kind === 'ldsp' && m.thicknessMm === mm && m.decorName === colour,
  );
  return all.find((m) => sold.has(m.id)) ?? all[0];
}

export interface Painted {
  line: B2bLine;
  /** the work top is not made in this colour and keeps its own */
  topKept: boolean;
}
/** the line in a colour (`decorName`); null = it cannot have it */
export function painted(l: B2bLine, colour: string): Painted | null {
  if (l.kind === 'goods') return null;
  if (l.kind === 'site') {
    const id = collectionDecors(currentTemplate(l.templateId)!, allMaterials).find(
      (d) => board(d)?.decorName === colour,
    );
    return id ? { line: { ...l, params: { ...l.params, decor: id } }, topKept: false } : null;
  }
  const parts = seen(l);
  const piece = { ...l.piece };
  let topKept = false;
  let any = false;
  // the body and the fronts, those not seen now too: opened later they are of one colour
  for (const part of ['body', 'front', 'top'] as const) {
    const to = sameThick(piece[part], colour);
    if (to) {
      piece[part] = to.id;
      any ||= parts.includes(part);
    } else if (parts.includes(part)) {
      if (part !== 'top') return null;
      topKept = true;
    }
  }
  return any ? { line: { ...l, piece }, topKept } : null;
}

/** what is said after several pieces took a colour */
export const paintedSays = (done: Painted[], name: string) => {
  const tops = done.filter((p) => p.topKept).length;
  return (
    `${done.length} ta mebel rangi: ${name}` +
    (tops > 0 ? `. ${tops} tasida stol usti o'z rangida qoldi` : '')
  );
};

export interface ColourOffer {
  colour: string;
  /** a board of it, for the picture */
  id: string;
  /** the lines that can have it */
  lines: Painted[];
}
/** every colour at least one of the lines can have, those for the most lines first */
export function coloursFor(lines: B2bLine[]): ColourOffer[] {
  const first = new Map<string, string>();
  for (const m of allMaterials.materials)
    if (m.kind === 'ldsp' && (!first.has(m.decorName) || sold.has(m.id)))
      first.set(m.decorName, m.id);
  return [...first]
    .map(([colour, id]) => ({
      colour,
      id,
      lines: lines.map((l) => painted(l, colour)).filter((p) => p !== null),
    }))
    .filter((o) => o.lines.length > 0)
    .sort(
      (a, b) => b.lines.length - a.lines.length || Number(sold.has(b.id)) - Number(sold.has(a.id)),
    );
}
