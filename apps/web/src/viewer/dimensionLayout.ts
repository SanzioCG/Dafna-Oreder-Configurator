import { labelSize, type DimAxis, type DimSpec, type V3 } from './dimensions';

/**
 * Where the dimension lines go (ADR-044, founder 2026-12-23: the lines and labels crossed the
 * furniture and hurt the eye). Pure geometry, run every frame on projected points.
 *
 * The product is a box, so on the screen it is a convex shape. An edge between a face the camera
 * sees and one it does not is on that shape's outline; a line moved outwards from such an edge can
 * never cross the product, from any angle. Each dimension therefore has (up to) two free edges to
 * choose from, and its label is pushed out far enough to clear the outline as well.
 */
export interface P2 {
  x: number;
  y: number;
}
export type Segment = [P2, P2];

export interface DimPlacement {
  visible: boolean;
  /** the dimension line, in two halves around an inline label (the second may be null) */
  lines: [Segment, Segment | null];
  ticks: [Segment, Segment];
  /** extension lines from the product's edge out to the dimension line */
  ext: [Segment, Segment];
  /** label centre; null = no room for it */
  label: P2 | null;
}

export interface LayoutInput {
  size: { widthMm: number; heightMm: number; depthMm: number };
  dims: DimSpec[];
  /** product mm -> screen px; `front` = in front of the camera */
  project: (p: V3) => P2 & { front: boolean };
  /** camera position in product mm */
  camera: V3;
  /** what sticks out of the product's box (open doors, pulled-out drawers): polygons, mm */
  obstacles: V3[][];
  viewport: { width: number; height: number };
  /** px along the bottom edge taken by the view's buttons */
  bottomInset: number;
  fontPx: { primary: number; secondary: number };
  /** the edge each axis used in the last frame: kept unless another one is clearly better */
  previous: Map<DimAxis, string>;
}

/** px at a 16 px root font; scaled with the font */
const GAP = 9;
const TICK = 7;
const LABEL_PAD = 6;
const EXT_START = 4;
const MIN_LENGTH = 14;
/** px kept free above the highest label */
const TOP_EDGE = 3;
/** choosing an edge: px-like penalties */
const COST = { bottom: 45, left: 30, change: 35, offscreen: 4, overlap: 30 };

interface Edge {
  id: string;
  /** the edge's points at the axis positions 0 and max */
  at: (mm: number) => V3;
  outline: boolean;
  bottom: boolean;
}

/** The four box edges along an axis; `outline`: between a visible and a hidden face. */
export function edgesOf(axis: DimAxis, size: LayoutInput['size'], camera: V3): Edge[] {
  const max: V3 = [size.widthMm, size.heightMm, size.depthMm];
  const i = { x: 0, y: 1, z: 2 }[axis];
  const [u, v] = [0, 1, 2].filter((k) => k !== i) as [0 | 1 | 2, 0 | 1 | 2];
  const seen = (k: 0 | 1 | 2, far: boolean) => (far ? camera[k] > max[k] : camera[k] < 0);
  const out: Edge[] = [];
  for (const fu of [false, true])
    for (const fv of [false, true])
      out.push({
        id: `${axis}${fu ? 1 : 0}${fv ? 1 : 0}`,
        at: (mm) => {
          const p: V3 = [0, 0, 0];
          p[i] = mm;
          p[u] = fu ? max[u] : 0;
          p[v] = fv ? max[v] : 0;
          return p;
        },
        outline: seen(u, fu) !== seen(v, fv),
        bottom: (u === 1 && !fu) || (v === 1 && !fv),
      });
  return out;
}

const dot = (a: P2, b: P2) => a.x * b.x + a.y * b.y;
const add = (a: P2, d: P2, k: number): P2 => ({ x: a.x + d.x * k, y: a.y + d.y * k });
const mid = (a: P2, b: P2): P2 => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** How far a w × h box reaches from its centre along the unit direction `n`. */
const reach = (s: { w: number; h: number }, n: P2) =>
  (Math.abs(n.x) * s.w + Math.abs(n.y) * s.h) / 2;

/** Half the length a w × h box covers of a line through its centre along `u`. */
const covers = (s: { w: number; h: number }, u: P2) =>
  Math.min(
    Math.abs(u.x) < 1e-6 ? Infinity : s.w / 2 / Math.abs(u.x),
    Math.abs(u.y) < 1e-6 ? Infinity : s.h / 2 / Math.abs(u.y),
  );

/** How far the polygons reach outwards (along `n`) from the edge a-b, beside that edge. */
export function obstacleReach(polygons: P2[][], a: P2, u: P2, n: P2, length: number): number {
  let far = 0;
  for (const poly of polygons)
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length]!;
      const tp = dot({ x: p.x - a.x, y: p.y - a.y }, u);
      const tq = dot({ x: q.x - a.x, y: q.y - a.y }, u);
      const hp = dot({ x: p.x - a.x, y: p.y - a.y }, n);
      const hq = dot({ x: q.x - a.x, y: q.y - a.y }, n);
      // the part of p-q beside the edge
      let k0 = 0;
      let k1 = 1;
      const d = tq - tp;
      if (Math.abs(d) < 1e-6) {
        if (tp < 0 || tp > length) return;
      } else {
        const c = [(0 - tp) / d, (length - tp) / d].sort((x, y) => x - y);
        k0 = Math.max(0, c[0]!);
        k1 = Math.min(1, c[1]!);
        if (k0 > k1) return;
      }
      far = Math.max(far, hp + (hq - hp) * k0, hp + (hq - hp) * k1);
    });
  return far;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
const overlaps = (a: Rect, b: Rect) =>
  Math.abs(a.x - b.x) * 2 < a.w + b.w && Math.abs(a.y - b.y) * 2 < a.h + b.h;

/** Places every dimension; also returns the edge used per axis (the next frame's `previous`). */
export function layoutDimensions(input: LayoutInput): {
  placements: Map<string, DimPlacement>;
  edges: Map<DimAxis, string>;
} {
  const { size, dims, project, camera, viewport, fontPx, previous } = input;
  const px = fontPx.primary / 16;
  const placements = new Map<string, DimPlacement>();
  const edges = new Map<DimAxis, string>();
  const taken: Rect[] = [];
  const corners = [0, size.widthMm].flatMap((x) =>
    [0, size.heightMm].flatMap((y) => [0, size.depthMm].map((z) => project([x, y, z]))),
  );
  if (corners.some((c) => !c.front)) return { placements, edges };
  const centre = {
    x: corners.reduce((n, c) => n + c.x, 0) / 8,
    y: corners.reduce((n, c) => n + c.y, 0) / 8,
  };
  const obstacles = input.obstacles
    .map((poly) => poly.map(project))
    .filter((poly) => poly.every((p) => p.front));

  for (const axis of ['y', 'x', 'z'] as const) {
    const primary = dims.find((d) => d.axis === axis && d.kind === 'primary');
    if (!primary) continue;
    const parts = dims.filter((d) => d.axis === axis && d.kind === 'secondary');
    const label = labelSize(primary.label, fontPx.primary);

    const options = edgesOf(axis, size, camera)
      .filter((e) => e.outline)
      .flatMap((edge) => {
        const a = project(edge.at(primary.from));
        const b = project(edge.at(primary.to));
        const length = Math.hypot(b.x - a.x, b.y - a.y);
        if (length < MIN_LENGTH * px) return [];
        const u = { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
        let n = { x: -u.y, y: u.x };
        if (dot(n, { x: a.x - centre.x, y: a.y - centre.y }) < 0) n = { x: -n.x, y: -n.y };
        const free = obstacleReach(obstacles, a, u, n, length);

        // the sections' widths: a row between the product and its overall width
        const small = parts.map((d) => {
          const pa = project(edge.at(d.from));
          const pb = project(edge.at(d.to));
          return { d, pa, pb, box: labelSize(d.label, fontPx.secondary) };
        });
        const room = small.map((s) => Math.hypot(s.pb.x - s.pa.x, s.pb.y - s.pa.y));
        const row =
          small.length > 1 && small.every((s, i) => room[i]! > 2 * covers(s.box, u) + 16 * px);
        const smallReach = row ? Math.max(...small.map((s) => reach(s.box, n))) : 0;
        const rowAt = free + GAP * px + smallReach;

        const inline = length > 2 * covers(label, u) + 26 * px;
        const own = reach(label, n);
        const start = row ? rowAt + smallReach : free;
        const lineAt = start + GAP * px + (inline ? own : 0);
        const labelAt = inline ? lineAt : lineAt + LABEL_PAD * px + own;
        const m = add(mid(a, b), n, labelAt);
        const box = { ...m, ...label };
        const outside =
          Math.max(0, box.w / 2 - m.x) +
          Math.max(0, m.x + box.w / 2 - viewport.width) +
          Math.max(0, box.h / 2 - m.y) +
          Math.max(0, m.y + box.h / 2 - (viewport.height - input.bottomInset));
        const cost =
          free +
          (edge.bottom ? COST.bottom : 0) +
          (axis === 'y' && n.x < 0 ? COST.left : 0) +
          outside * COST.offscreen +
          (taken.some((r) => overlaps(r, box)) ? COST.overlap : 0) -
          (previous.get(axis) === edge.id ? COST.change : 0);
        return [
          { edge, a, b, u, n, inline, lineAt, labelAt, box, cost, small: row ? small : [], rowAt },
        ];
      });
    const best = options.sort((p, q) => p.cost - q.cost)[0];
    if (!best) continue;
    edges.set(axis, best.edge.id);

    const { a, b, u, n } = best;
    // two labels on one spot: the later one moves further out, away from the product
    let push = 0;
    for (let i = 0; i < 4; i++) {
      const at = add(best.box, n, push);
      if (!taken.some((r) => overlaps(r, { ...best.box, ...at }))) break;
      push += label.h;
    }
    const place = (
      pa: P2,
      pb: P2,
      lineAt: number,
      labelPoint: P2,
      box: { w: number; h: number },
      inline: boolean,
    ): DimPlacement => {
      const la = add(pa, n, lineAt);
      const lb = add(pb, n, lineAt);
      const hole = covers(box, u) + LABEL_PAD * px;
      const tick = (p: P2): Segment => [add(p, n, (-TICK / 2) * px), add(p, n, (TICK / 2) * px)];
      const ext = (p: P2): Segment => [add(p, n, EXT_START * px), add(p, n, lineAt)];
      return {
        visible: true,
        lines: inline
          ? [
              [la, add(labelPoint, u, -hole)],
              [add(labelPoint, u, hole), lb],
            ]
          : [[la, lb], null],
        ticks: [tick(la), tick(lb)],
        ext: [ext(pa), ext(pb)],
        label: labelPoint,
      };
    };
    const at = add(best.box, n, push);
    // a phone's low 3D zone: the label pushed over the top edge comes back beside the other one
    const top = label.h / 2 + TOP_EDGE;
    if (!best.inline && at.y < top) {
      at.y = top;
      const other = taken.find((r) => overlaps(r, { ...label, ...at }));
      if (other)
        at.x =
          other.x + Math.sign(at.x - other.x || 1) * ((other.w + label.w) / 2 + LABEL_PAD * px);
    }
    placements.set(
      primary.key,
      place(a, b, best.lineAt + (best.inline ? push : 0), at, label, best.inline),
    );
    taken.push({ ...at, ...label });
    for (const s of best.small) {
      const p = add(mid(s.pa, s.pb), n, best.rowAt);
      placements.set(s.d.key, place(s.pa, s.pb, best.rowAt, p, s.box, true));
      taken.push({ ...p, ...s.box });
    }
  }
  return { placements, edges };
}
