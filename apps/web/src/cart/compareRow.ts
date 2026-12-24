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
