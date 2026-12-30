import {
  MAX_B2B_DRAWERS,
  MAX_B2B_SHELVES,
  allMaterials,
  boardThickness,
  buildB2b,
  type B2bPiece,
  type B2bSection,
  type GenerateResult,
  type InteriorPreset,
  type Section,
} from '@dafna/engine';
import { panelBox } from '../viewer/mechanisms';

/**
 * ADR-059: what is inside a cabinet, chosen by B2B staff who are no constructors: by what will be
 * kept in it and by a drawing, as on the customer's "Ichki" step, not by names in a list.
 */
export type InsideKind = Extract<
  InteriorPreset,
  'long_hang' | 'short_hang' | 'short_hang_drawers' | 'shelves' | 'drawers_shelves' | 'empty'
>;

/** a compartment, left to right: its clear width, mm */
export interface Part {
  x0: number;
  x1: number;
}
interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** a cabinet from the front with its doors off, mm, y from the floor up */
export interface Front {
  width: number;
  height: number;
  boards: Rect[];
  drawers: Rect[];
  /** a rail and how far down the clothes on it may hang */
  rails: { x: number; y: number; free: number }[];
}

export function frontOf(result: GenerateResult): Front | null {
  const d = result.dimensions;
  if (!d) return null;
  const front: Front = { width: d.widthMm, height: d.heightMm, boards: [], drawers: [], rails: [] };
  for (const p of result.panels) {
    if (p.role === 'door' || p.role === 'back') continue;
    if (p.role.startsWith('drawer') && p.role !== 'drawer_front') continue;
    const { min, max } = panelBox(p);
    const r = { x: min[0], y: min[1], w: max[0] - min[0], h: max[1] - min[1] };
    (p.role === 'drawer_front' ? front.drawers : front.boards).push(r);
  }
  const all = [...front.boards, ...front.drawers];
  front.rails = result.rails.map(({ position: [x, y] }) => ({
    x,
    y,
    free:
      y -
      Math.max(0, ...all.filter((r) => r.x < x && r.x + r.w > x && r.y < y).map((r) => r.y + r.h)),
  }));
  return front;
}

export const partsOf = (sections: Section[]): Part[] =>
  sections.map((s) => ({ x0: s.xStartMm, x1: s.xStartMm + s.innerWidthMm }));

const thickness = boardThickness(allMaterials.materials);

/** the compartments of a piece put together freely, as buildB2b divides it */
export function ownParts(p: B2bPiece): Part[] {
  const t = thickness(p.body);
  const n = p.sections.length;
  const wide = (p.width - (n + 1) * t) / n;
  return p.sections.map((_, i) => {
    const x0 = t + i * (wide + t);
    return { x0, x1: x0 + wide };
  });
}

/** what a compartment is for, whatever its counts are */
export const kindOf = (s: B2bSection): InsideKind =>
  s.rail
    ? s.drawers > 0
      ? 'short_hang_drawers'
      : s.shelves > 1
        ? 'short_hang'
        : 'long_hang'
    : s.drawers > 0
      ? 'drawers_shelves'
      : s.shelves > 0
        ? 'shelves'
        : 'empty';

/** the counts to try for it, the fullest first; the piece's height decides */
const TRIES: Record<InsideKind, (height: number) => B2bSection[]> = {
  long_hang: () => [{ rail: true, shelves: 1, drawers: 0 }],
  short_hang: () => [3, 2].map((shelves) => ({ rail: true, shelves, drawers: 0 })),
  short_hang_drawers: () => [3, 2, 1].map((drawers) => ({ rail: true, shelves: 1, drawers })),
  shelves: (h) => [{ rail: false, shelves: shelvesIn(h - 60), drawers: 0 }],
  drawers_shelves: (h) =>
    [3, 2, 1].map((drawers) => ({
      rail: false,
      shelves: shelvesIn(h - 60 - drawers * 180),
      drawers,
    })),
  empty: () => [{ rail: false, shelves: 0, drawers: 0 }],
};
/** about 35 cm from one to the next, as in the collections */
const shelvesIn = (free: number) =>
  Math.max(1, Math.min(MAX_B2B_SHELVES, Math.round(free / 360) - 1));
export const INSIDE_KINDS = Object.keys(TRIES) as InsideKind[];

/** too low for clothes, or for the drawers: buildB2b's own notes */
export const fits = (p: B2bPiece, s: B2bSection) =>
  s.drawers <= MAX_B2B_DRAWERS &&
  !buildB2b({ ...p, sections: [s] }, thickness).notes.some(
    (n) => n === 'low_hanging' || n === 'drawers_too_high',
  );

/** a compartment of this kind for this piece; null = its height does not take one */
export const sectionFor = (p: B2bPiece, kind: InsideKind): B2bSection | null =>
  TRIES[kind](p.height).find((s) => fits(p, s)) ?? null;

/** the piece with this in one compartment, as built */
export const withSection = (p: B2bPiece, i: number, s: B2bSection): GenerateResult =>
  buildB2b({ ...p, sections: p.sections.map((x, k) => (k === i ? s : x)) }, thickness);

/** The compartments of a free piece for the 3D (buildB2b names none): to click and to mark one. */
export function ownSections(p: B2bPiece): Section[] {
  return ownParts(p).map(({ x0, x1 }, index) => ({
    index,
    innerWidthMm: x1 - x0,
    innerHeightMm: p.height,
    innerDepthMm: p.depth,
    xStartMm: x0,
    doorType: 'none',
    preset: kindOf(p.sections[index]!),
    presetSource: 'chosen',
    shelves: [],
    rails: [],
    drawers: [],
    clearHangingHeightMm: null,
  }));
}

/** the compartment being filled: marked in the drawing and in the 3D, whose doors open for it */
export interface InsideState {
  part: number;
  /** null = something else is being chosen: the doors close again */
  pick: (part: number | null) => void;
}
