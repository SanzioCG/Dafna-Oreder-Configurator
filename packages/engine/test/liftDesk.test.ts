import { describe, expect, it } from 'vitest';
import {
  allMaterials,
  applyCatalogExtension,
  catalogForTemplate,
  collectionDecors,
  computeBom,
  contourCorners,
  contourPoints,
  computePrice,
  currentTemplate,
  defaultParams,
  EMPTY_EXTENSION,
  FAMILY_BOARDS,
  generate,
  getMaterial,
  materialsV1_4,
  priceListDemo,
  textureFor,
  type Params,
  validate,
} from '../src/index.js';

/** ADR-042 (founder 2026-12-23): the electric height-adjustable desk */
const RECT = currentTemplate('tinario-desk-1')!;
const T = currentTemplate('tinario-desk-2')!;
const T3 = currentTemplate('tinario-desk-3')!;
const gen = (over: Params = {}) => generate(T, { ...defaultParams(T), ...over });
const bom = (over: Params = {}) => computeBom(T, { ...defaultParams(T), ...over }, gen(over));
const part = (r: ReturnType<typeof gen>, id: string) => r.panels.find((p) => p.id === id)!;
const top = (r: ReturnType<typeof gen>) => {
  const p = part(r, 'worktop');
  return p.position[1] + p.thicknessMm / 2;
};

describe('ADR-042: the electric height-adjustable desk', () => {
  it('138 x 68, shown from 70 to 120 cm; the frame telescopes, the feet stay on the floor', () => {
    for (const height of [700, 750, 1100, 1200]) {
      const r = gen({ height });
      expect(r.issues.filter((i) => i.severity === 'error')).toEqual([]);
      expect(r.dimensions).toMatchObject({ widthMm: 1380, depthMm: 680, heightMm: height });
      expect(top(r)).toBe(height);
      expect(part(r, 'frame-foot-left').position[1]).toBe(32);
      // the outer tube keeps its length and always overlaps the inner one
      const [outer, inner] = [part(r, 'frame-column-left'), part(r, 'frame-inner-left')];
      expect(outer.lengthMm).toBe(605);
      expect(inner.position[1] + inner.lengthMm / 2).toBeGreaterThan(
        outer.position[1] - outer.lengthMm / 2,
      );
    }
    expect(T.bazis!.param!.lift).toEqual({ minMm: 700, maxMm: 1200 });
  });

  it("the customer sizes the top: it grows, the bought frame's legs and feet keep their size", () => {
    const drawn = gen();
    for (const width of [1100, 1200, 1500, 1600, 1800])
      for (const depth of [680, 700, 800]) {
        const r = gen({ width, depth });
        expect(r.issues.filter((i) => i.severity === 'error')).toEqual([]);
        expect(part(r, 'worktop')).toMatchObject({ lengthMm: width, widthMm: depth });
        for (const p of r.panels.filter((x) => x.role === 'frame')) {
          const was = part(drawn, p.id);
          expect(p.widthMm, p.id).toBe(was.widthMm);
          if (!p.id.startsWith('frame-beam')) expect(p.lengthMm, p.id).toBe(was.lengthMm);
          // nothing sticks out from under the top
          expect(p.position[2] - p.widthMm / 2).toBeGreaterThanOrEqual(0);
          expect(p.position[2] + p.widthMm / 2).toBeLessThanOrEqual(depth);
        }
        // the legs stay symmetric under the top
        const [l, ri] = [part(r, 'frame-column-left'), part(r, 'frame-column-right')];
        expect(l.position[0] + ri.position[0]).toBeCloseTo(width, 3);
      }
  });

  it('the height is only how it is shown: the same parts to buy and cut', () => {
    expect(bom({ height: 1200 })).toEqual(bom({ height: 700 }));
  });

  it('one board to cut, the frame is bought: never a board', () => {
    const r = gen();
    const boards = bom().filter((l) => l.kind === 'board');
    expect(boards.map((l) => l.ref)).toEqual(['top_walnut_carini_19']);
    expect(r.hardware).toEqual([{ ref: 'lift_frame_2leg', qty: 1 }]);
    expect([...FAMILY_BOARDS].filter((id) => id.startsWith('metal'))).toEqual([]);
  });

  it("the frame costs the founder's 1 300 000 so'm (2026-12-23), the markup comes on top", () => {
    const price = computePrice(bom(), catalogForTemplate(T), priceListDemo);
    expect(price.hardware).toBe(1_300_000);
    expect(price.missing).toEqual([]);
    expect(price.markup).toBe(Math.round((price.subtotal * priceListDemo.markupPct) / 100));
  });

  it("the decor colours the top only, the frame's colour the steel only", () => {
    const r = gen({ decor: 'top_oak_wotan_19', frameColor: 'metal_grey' });
    expect(part(r, 'worktop').material).toBe('top_oak_wotan_19');
    expect(new Set(r.panels.filter((p) => p.role === 'frame').map((p) => p.material))).toEqual(
      new Set(['metal_grey']),
    );
    expect(part(gen(), 'frame-column-left').material).toBe('metal_black');
    const codes = validate({ ...defaultParams(T), frameColor: 'ldsp_white_16' }, T);
    expect(codes.some((i) => i.severity === 'error')).toBe(true);
  });

  it('catalog 1.5.0 = every 1.4.0 entry unchanged + the grey frame and the desk tops', () => {
    expect(catalogForTemplate(T).catalogVersion).toBe('1.5.0');
    const n = materialsV1_4.materials.length;
    expect(allMaterials.materials.slice(0, n)).toEqual(materialsV1_4.materials);
    expect(allMaterials.materials.slice(n).map((m) => m.id)).toEqual([
      'metal_grey',
      'top_oak_wotan_19',
      'top_maple_champagne_19',
      'top_walnut_carini_19',
      'top_stone_grey_19',
      'kronospan_k001_16',
      'kronospan_k002_16',
      'kronospan_k004_16',
      'kronospan_k015_16',
    ]);
  });

  it("the top's contour is the CNC program's (1V_stol_1380_680_10_L.MPR)", () => {
    const points = contourPoints(part(gen(), 'worktop'));
    const near = (x: number, y: number) =>
      Math.min(...points.map((p) => Math.hypot(p.x - x, p.y - y)));
    for (const [x, y] of [
      [50, 0],
      [324.5615, 0],
      [348.9735, 12.5629],
      [381.0265, 57.4371],
      [405.4385, 70],
      [974.5615, 70],
      [998.9735, 57.4371],
      [1031.0265, 12.5629],
      [1055.4385, 0],
      [1380, 50],
      [1330, 680],
      [740, 680],
      [735.5279, 677.2361],
      [728.2918, 662.7639],
      [723.8197, 660],
      [656.1803, 660],
      [640, 680],
      [0, 630],
    ] as const)
      expect(near(x, y), `${x},${y}`).toBeLessThan(0.02);
  });

  it('another size keeps the openings as drawn, in the middle; the blank is the full rectangle', () => {
    const top = part(gen({ width: 1800, depth: 800 }), 'worktop');
    expect(top.contour).toEqual(part(gen(), 'worktop').contour);
    const xs = contourCorners(top).map((c) => c.x);
    expect(Math.min(...xs) + Math.max(...xs)).toBe(1800);
    expect(xs[1]! + xs[4]!).toBeCloseTo(1800);
    // drawn in for the rounded edge the outline stays inside and never crosses itself
    const drawn = contourPoints(top);
    contourPoints(top, 9).forEach((p, i) => {
      const o = drawn[i]!;
      const depth = (o.x - p.x) * p.nx + (o.y - p.y) * p.ny;
      expect(depth).toBeGreaterThan(8.99 - 0.01);
    });
  });

  it('only a board as thick as the drawn top can be its decor', () => {
    const codes = validate({ ...defaultParams(T), decor: 'ldsp_oak_wotan_16' }, T);
    expect(codes.some((i) => i.severity === 'error')).toBe(true);
  });

  it('TINARIO 3 = the same desk under the straight-lined top (1V_stol_1380_680_5_L.MPR)', () => {
    const r = generate(T3, defaultParams(T3));
    const top3 = part(r, 'worktop');
    expect(top3).toMatchObject({ lengthMm: 1380, widthMm: 680, thicknessMm: 19 });
    const xy = contourCorners(top3).map((c) => [c.x, c.y]);
    const file = [
      [0, 40],
      [40, 0],
      [340, 0],
      [390, 70],
      [990, 70],
      [1040, 0],
      [1340, 0],
      [1380, 40],
      [1380, 640],
      [1340, 680],
      [736.91, 680],
      [726.91, 660],
      [653.09, 660],
      [643.09, 680],
      [40, 680],
      [0, 640],
    ];
    expect(xy).toHaveLength(file.length);
    xy.forEach((p, i) => p.forEach((v, k) => expect(v).toBeCloseTo(file[i]![k]!, 2)));
    const frame = (x: typeof r) => x.panels.filter((p) => p.role === 'frame');
    expect(frame(r)).toEqual(frame(gen()));
  });

  it('TINARIO 1 = the plain rectangle: a 16 mm board, banded all round, nothing milled', () => {
    const params = defaultParams(RECT);
    const r = generate(RECT, params);
    expect(r.issues.filter((i) => i.severity === 'error')).toEqual([]);
    const board = part(r, 'worktop');
    expect(board).toMatchObject({ lengthMm: 1380, widthMm: 680, thicknessMm: 16 });
    expect(board.contour).toBeUndefined();
    expect(Object.values(board.edges).every((e) => e.thicknessMm === 1)).toBe(true);
    expect(contourCorners(board).map((p) => [p.x, p.y])).toEqual([
      [0, 0],
      [1380, 0],
      [1380, 680],
      [0, 680],
    ]);
    const codes = validate({ ...params, decor: 'top_oak_wotan_19' }, RECT);
    expect(codes.some((i) => i.severity === 'error')).toBe(true);
  });

  it("the manager's list is the collection's: each desk offers the boards of its own thickness", () => {
    const at = (decors?: string[]) => {
      applyCatalogExtension({ ...EMPTY_EXTENSION, collections: { TINARIO: { decors } } });
      return [RECT, T].map((t) => collectionDecors(t, allMaterials));
    };
    try {
      expect(at(['ldsp_white_16', 'top_stone_grey_19'])).toEqual([
        ['ldsp_white_16'],
        ['top_stone_grey_19'],
      ]);
      // nothing listed in 19 mm: the desk keeps its own decors
      expect(at(['ldsp_white_16'])[1]).toEqual(at()[1]);
    } finally {
      applyCatalogExtension(EMPTY_EXTENSION);
    }
  });

  it("TINARIO 1 is offered in its standard size and the founder's four 1C decors, each with its photo", () => {
    const values = (key: string) => RECT.parameters.find((p) => p.key === key)!.customerValues;
    expect([values('width'), values('depth')]).toEqual([[1380], [680]]);
    const decors = collectionDecors(RECT, allMaterials);
    expect(decors.map((id) => getMaterial(allMaterials, id)!.code)).toEqual([
      'KRONOSPAN K001 PW',
      'KRONOSPAN K002 PW',
      'KRONOSPAN K004 PW',
      'KRONOSPAN K015 PW',
    ]);
    for (const id of decors) expect(textureFor(id)?.url).toMatch(/^\/textures\/k\d{3}\.jpg$/);
    // the office adds a size on /manager; the construction takes it already
    try {
      applyCatalogExtension({
        ...EMPTY_EXTENSION,
        textures: { [decors[0]!]: { url: '/x.jpg', widthMm: 1, heightMm: 1 } },
        collections: { TINARIO: { sizes: { 'tinario-desk-1': { width: [1380, 1600] } } } },
      });
      expect(values('width')).toEqual([1380, 1600]);
      expect(textureFor(decors[0]!)?.url).toBe('/x.jpg');
    } finally {
      applyCatalogExtension(EMPTY_EXTENSION);
    }
    const r = generate(RECT, { ...defaultParams(RECT), width: 1600, depth: 800 });
    expect(r.issues.filter((i) => i.severity === 'error')).toEqual([]);
  });
});
