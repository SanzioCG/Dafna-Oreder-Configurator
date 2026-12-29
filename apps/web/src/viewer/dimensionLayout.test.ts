import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { layoutDimensions, obstacleReach, type P2, type Segment } from './dimensionLayout';
import { labelSize, type DimAxis, type DimSpec, type V3 } from './dimensions';

const FONT = { primary: 15, secondary: 13 };
const VIEW = { width: 900, height: 850 };
type Size = { widthMm: number; heightMm: number; depthMm: number };

const specs = (s: Size, sections: [number, number][] = []): DimSpec[] => [
  ...sections.map(([from, to], i): DimSpec => ({
    key: `section-${i}`,
    kind: 'secondary',
    axis: 'x',
    from,
    to,
    label: `${Math.round((to - from) / 10)} sm`,
  })),
  { key: 'width', kind: 'primary', axis: 'x', from: 0, to: s.widthMm, label: '120 sm' },
  { key: 'height', kind: 'primary', axis: 'y', from: 0, to: s.heightMm, label: '183 sm' },
  { key: 'depth', kind: 'primary', axis: 'z', from: 0, to: s.depthMm, label: '60 sm' },
];

/** the product seen from `azimuth` / `elevation` degrees, like the orbit camera */
function look(
  size: Size,
  azimuth: number,
  elevation: number,
  opts: {
    obstacles?: V3[][];
    sections?: [number, number][];
    previous?: Map<DimAxis, string>;
    view?: { width: number; height: number };
    /** the camera's distance, in the largest size of the product */
    away?: number;
  } = {},
) {
  const view = opts.view ?? VIEW;
  const { widthMm: W, heightMm: H, depthMm: D } = size;
  const cam = new PerspectiveCamera(32, view.width / view.height, 10, 100000);
  const a = (azimuth * Math.PI) / 180;
  const e = (elevation * Math.PI) / 180;
  const dist = (opts.away ?? 2.8) * Math.max(W, H, D);
  cam.position.set(
    W / 2 + dist * Math.sin(a) * Math.cos(e),
    H / 2 + dist * Math.sin(e),
    D / 2 + dist * Math.cos(a) * Math.cos(e),
  );
  cam.lookAt(W / 2, H / 2, D / 2);
  cam.updateMatrixWorld();
  const project = (p: V3) => {
    const v = new Vector3(...p).project(cam);
    return {
      x: ((v.x + 1) / 2) * view.width,
      y: ((1 - v.y) / 2) * view.height,
      front: v.z < 1,
    };
  };
  const dims = specs(size, opts.sections);
  const layout = layoutDimensions({
    size,
    dims,
    project,
    camera: [cam.position.x, cam.position.y, cam.position.z],
    obstacles: opts.obstacles ?? [],
    viewport: view,
    bottomInset: 0,
    fontPx: FONT,
    previous: opts.previous ?? new Map(),
  });
  return { ...layout, dims, project };
}

/** the convex outline of the projected box */
function hull(points: P2[]): P2[] {
  const p = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (list: P2[]) => {
    const out: P2[] = [];
    for (const q of list) {
      while (out.length > 1) {
        const [a, b] = [out[out.length - 2]!, out[out.length - 1]!];
        if ((b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x) > 0) break;
        out.pop();
      }
      out.push(q);
    }
    return out.slice(0, -1);
  };
  return [...half(p), ...half(p.reverse())];
}
const inside = (poly: P2[], q: P2) =>
  poly.every((a, i) => {
    const b = poly[(i + 1) % poly.length]!;
    return (b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x) > 0.01;
  });
const along = ([a, b]: Segment) =>
  Array.from({ length: 21 }, (_, i) => ({
    x: a.x + ((b.x - a.x) * i) / 20,
    y: a.y + ((b.y - a.y) * i) / 20,
  }));
/** a grid over the label's box */
const over = (c: P2, text: string, font: number) => {
  const { w, h } = labelSize(text, font);
  return [-0.5, -0.25, 0, 0.25, 0.5].flatMap((i) =>
    [-0.5, 0, 0.5].map((j) => ({ x: c.x + i * w, y: c.y + j * h })),
  );
};

const WARDROBE: Size = { widthMm: 800, heightMm: 1830, depthMm: 400 };
const DESK: Size = { widthMm: 1200, heightMm: 750, depthMm: 600 };

describe('dimension lines keep off the product (ADR-044)', () => {
  it.each([
    ['wardrobe', WARDROBE],
    ['desk', DESK],
  ])('%s: no line or label over it, from any side', (_name, size) => {
    let placed = 0;
    for (let azimuth = 0; azimuth < 360; azimuth += 7)
      for (const elevation of [3, 17, 40, 70]) {
        const { placements, dims, project } = look(size, azimuth, elevation);
        const outline = hull(
          [0, size.widthMm].flatMap((x) =>
            [0, size.heightMm].flatMap((y) => [0, size.depthMm].map((z) => project([x, y, z]))),
          ),
        );
        for (const d of dims) {
          const p = placements.get(d.key);
          if (!p) continue;
          placed += 1;
          const points = [...p.lines, ...p.ticks, ...p.ext].flatMap((s) => (s ? along(s) : []));
          if (p.label) points.push(...over(p.label, d.label, FONT[d.kind]));
          const bad = points.filter((q) => inside(outline, q));
          expect(bad, `${d.key} at ${azimuth}/${elevation}`).toEqual([]);
        }
      }
    expect(placed).toBeGreaterThan(500);
  });

  it("a phone's low 3D zone: no label is cut off at its top, none over another", () => {
    const narrow: Size = { widthMm: 500, heightMm: 1830, depthMm: 400 };
    for (let azimuth = 10; azimuth <= 80; azimuth += 5) {
      const { placements, dims } = look(narrow, azimuth, 12, {
        view: { width: 390, height: 260 },
        away: 2.35,
      });
      const boxes = dims.flatMap((d) => {
        const c = placements.get(d.key)?.label;
        return c ? [{ c, ...labelSize(d.label, 15) }] : [];
      });
      boxes.forEach((a, i) => {
        expect(a.c.y - a.h / 2, `at ${azimuth}`).toBeGreaterThanOrEqual(0);
        for (const b of boxes.slice(i + 1))
          expect(
            Math.abs(a.c.x - b.c.x) >= (a.w + b.w) / 2 ||
              Math.abs(a.c.y - b.c.y) >= (a.h + b.h) / 2 - 2,
            `over each other at ${azimuth}`,
          ).toBe(true);
      });
    }
  });

  it('the usual view: all three sizes, the labels apart', () => {
    const { placements, dims } = look(DESK, 27, 15);
    const boxes = dims.map((d) => ({
      c: placements.get(d.key)!.label!,
      ...labelSize(d.label, 15),
    }));
    expect(boxes).toHaveLength(3);
    boxes.forEach((a, i) =>
      boxes.slice(i + 1).forEach((b) => {
        const apart =
          Math.abs(a.c.x - b.c.x) * 2 >= a.w + b.w || Math.abs(a.c.y - b.c.y) * 2 >= a.h + b.h;
        expect(apart).toBe(true);
      }),
    );
  });

  it('straight from the front there is no depth to show', () => {
    expect(look(DESK, 0, 3).placements.has('depth')).toBe(false);
  });

  it('the sections are a row between the product and its overall width', () => {
    const { placements } = look(WARDROBE, 27, 15, {
      sections: [
        [16, 500],
        [516, 784],
      ],
    });
    const y = (key: string) => placements.get(key)!.label!.y;
    expect(y('width')).toBeLessThan(y('section-0'));
    expect(y('width')).toBeLessThan(y('section-1'));
  });

  it('keeps the edge it used while it can (no jumping back and forth)', () => {
    const first = look(DESK, 27, 15);
    const next = look(DESK, 24, 14, { previous: first.edges });
    expect(next.edges).toEqual(first.edges);
  });

  it('keeps off an open door too', () => {
    // a leaf hinged on the right side, open to the right-front
    const door: V3[] = [
      [800, 0, 400],
      [800, 1830, 400],
      [1150, 1830, 600],
      [1150, 0, 600],
    ];
    const { placements, project } = look(WARDROBE, 20, 10, { obstacles: [door] });
    const leaf = hull(door.map(project));
    const p = placements.get('height')!;
    const points = [...p.lines, ...p.ticks].flatMap((s) => (s ? along(s) : []));
    points.push(...over(p.label!, '183 sm', FONT.primary));
    expect(points.filter((q) => inside(leaf, q))).toEqual([]);
  });

  it('obstacleReach: only what is beside the edge counts', () => {
    const a = { x: 0, y: 0 };
    const u = { x: 1, y: 0 };
    const n = { x: 0, y: 1 };
    const tri = (x: number) => [
      { x, y: 0 },
      { x: x + 10, y: 30 },
      { x: x + 20, y: 0 },
    ];
    expect(obstacleReach([tri(10)], a, u, n, 100)).toBe(30);
    expect(obstacleReach([tri(200)], a, u, n, 100)).toBe(0);
    expect(obstacleReach([tri(-10)], a, u, n, 100)).toBe(30);
    expect(obstacleReach([], a, u, n, 100)).toBe(0);
  });
});
