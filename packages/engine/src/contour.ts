import type { Panel } from './types.js';

/** one corner of a board's contour, mm from the board's front-left corner */
export interface ContourCorner {
  /** along the length (left to right) */
  x: number;
  /** along the width (0 = the front edge) */
  y: number;
  /** the corner's rounding radius */
  r: number;
}

/**
 * ADR-042: the corners of a milled board, front-left going right (the order of Dafna's CNC
 * program). The openings keep their size and stay in the middle whatever the board's length; a
 * board without a contour is its plain rectangle.
 */
export function contourCorners(panel: Panel): ContourCorner[] {
  const { lengthMm: L, widthMm: W, contour } = panel;
  // a corner going round from side a to side b: rounded, or cut off in two
  const r = contour?.cornerRadiusMm ?? 0;
  const cut = contour?.cornerCutMm ?? 0;
  const corner = (x: number, y: number, a: [number, number], b: [number, number]) =>
    cut > 0
      ? [
          { x: x + a[0] * cut, y: y + a[1] * cut, r: 0 },
          { x: x + b[0] * cut, y: y + b[1] * cut, r: 0 },
        ]
      : [{ x, y, r }];
  const mid = L / 2;
  const { front, back } = contour ?? {};
  return [
    ...corner(0, 0, [0, 1], [1, 0]),
    ...(front
      ? [
          { x: mid - front.openMm / 2, y: 0, r: front.radiusMm },
          { x: mid - front.innerMm / 2, y: front.depthMm, r: front.radiusMm },
          { x: mid + front.innerMm / 2, y: front.depthMm, r: front.radiusMm },
          { x: mid + front.openMm / 2, y: 0, r: front.radiusMm },
        ]
      : []),
    ...corner(L, 0, [-1, 0], [0, 1]),
    ...corner(L, W, [0, -1], [-1, 0]),
    ...(back
      ? [
          { x: mid + back.openMm / 2, y: W, r: back.radiusMm },
          { x: mid + back.innerMm / 2, y: W - back.depthMm, r: back.radiusMm },
          { x: mid - back.innerMm / 2, y: W - back.depthMm, r: back.radiusMm },
          { x: mid - back.openMm / 2, y: W, r: back.radiusMm },
        ]
      : []),
    ...corner(0, W, [1, 0], [0, -1]),
  ];
}

/** a point of the outline with the outward normal there */
export interface ContourPoint {
  x: number;
  y: number;
  nx: number;
  ny: number;
}

/**
 * The outline as points, `steps` + 1 on every corner's arc, drawn in by `insetMm` all round (the
 * 3D's rounded edge). The points of every inset match one to one.
 */
export function contourPoints(panel: Panel, insetMm = 0, steps = 12): ContourPoint[] {
  const c = contourCorners(panel);
  const n = c.length;
  // each side's direction; the board lies on its left, the outward normal is on its right
  const dir = c.map((p, i) => {
    const q = c[(i + 1) % n]!;
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    return { x: (q.x - p.x) / d, y: (q.y - p.y) / d };
  });
  return c.flatMap((p, i) => {
    const a = dir[(i + n - 1) % n]!;
    const b = dir[i]!;
    const cross = a.x * b.y - a.y * b.x;
    const dot = a.x * b.x + a.y * b.y;
    // an inner corner's arc grows with the inset, an outer one's shrinks (to a sharp corner)
    const side = Math.sign(cross) || 1;
    const r = Math.max(0, p.r - side * insetMm);
    // where the two sides, moved in, cross
    const k = insetMm / (1 + dot);
    const x = p.x - (a.y + b.y) * k;
    const y = p.y + (a.x + b.x) * k;
    // the arc's centre lies on the corner's bisector
    const m = (side * r) / (1 + dot);
    const cx = x - (a.y + b.y) * m;
    const cy = y + (a.x + b.x) * m;
    const from = Math.atan2(-a.x, a.y);
    const turn = Math.atan2(cross, dot);
    return Array.from({ length: steps + 1 }, (_, j) => {
      const t = from + (turn * j) / steps;
      const [nx, ny] = [Math.cos(t), Math.sin(t)];
      return { x: cx + side * r * nx, y: cy + side * r * ny, nx, ny };
    });
  });
}
