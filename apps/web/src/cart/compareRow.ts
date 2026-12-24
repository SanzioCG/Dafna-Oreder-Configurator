import type { FrameBox } from '../viewer/framing';

/** free floor between two neighbours, metres */
export const ROW_GAP_M = 0.3;
export const MM = 0.001;

export interface Size {
  widthMm: number;
  heightMm: number;
  depthMm: number;
}

/**
 * ADR-046: the compared products stand on one floor in one row, fronts on one line, at true size,
 * the row centred on x = 0. `x` is each product's centre; the front line is z = 0.
 */
export function compareRow(sizes: Size[]): { x: number[]; box: FrameBox } {
  const width =
    sizes.reduce((sum, s) => sum + s.widthMm * MM, 0) + ROW_GAP_M * Math.max(0, sizes.length - 1);
  let left = -width / 2;
  const x = sizes.map((s) => {
    const centre = left + (s.widthMm * MM) / 2;
    left += s.widthMm * MM + ROW_GAP_M;
    return centre;
  });
  const max = (pick: (s: Size) => number) => Math.max(0, ...sizes.map(pick)) * MM;
  return {
    x,
    box: {
      min: [-width / 2, 0, -max((s) => s.depthMm)],
      max: [width / 2, max((s) => s.heightMm), 0],
    },
  };
}

const swap = <T>(list: T[], a: number, b: number): T[] => {
  const next = [...list];
  [next[a], next[b]] = [next[b]!, next[a]!];
  return next;
};

/**
 * The place in the row of a product dragged to `centre` (metres): it changes places with a
 * neighbour once its side has passed that neighbour's middle. The gap between two products keeps
 * it from jumping back and forth.
 */
export function placeInRow(sizes: Size[], from: number, centre: number): number {
  let row = sizes;
  let at = from;
  const half = (sizes[from]!.widthMm * MM) / 2;
  for (;;) {
    const { x } = compareRow(row);
    const to =
      at < row.length - 1 && centre + half > x[at + 1]!
        ? at + 1
        : at > 0 && centre - half < x[at - 1]!
          ? at - 1
          : at;
    if (to === at || Math.abs(to - from) < Math.abs(at - from)) return at;
    row = swap(row, at, to);
    at = to;
  }
}

/** `list` with one item moved to another place; the others keep their order. */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}
