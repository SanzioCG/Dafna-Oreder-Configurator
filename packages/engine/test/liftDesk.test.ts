import { describe, expect, it } from 'vitest';
import {
  allMaterials,
  catalogForTemplate,
  computeBom,
  computePrice,
  currentTemplate,
  defaultParams,
  FAMILY_BOARDS,
  generate,
  materialsV1_4,
  priceListDemo,
  type Params,
  validate,
} from '../src/index.js';

/** ADR-042 (founder 2026-12-23): the electric height-adjustable desk */
const T = currentTemplate('tinario-desk')!;
const gen = (over: Params = {}) => generate(T, { ...defaultParams(T), ...over });
const bom = (over: Params = {}) => computeBom(T, { ...defaultParams(T), ...over }, gen(over));
const part = (r: ReturnType<typeof gen>, id: string) => r.panels.find((p) => p.id === id)!;
const top = (r: ReturnType<typeof gen>) => {
  const p = part(r, 'worktop');
  return p.position[1] + p.thicknessMm / 2;
};

describe('ADR-042: the electric height-adjustable desk', () => {
  it('137 x 68, shown from 70 to 120 cm; the frame telescopes, the feet stay on the floor', () => {
    for (const height of [700, 750, 1100, 1200]) {
      const r = gen({ height });
      expect(r.issues.filter((i) => i.severity === 'error')).toEqual([]);
      expect(r.dimensions).toMatchObject({ widthMm: 1370, depthMm: 680, heightMm: height });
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
    expect(boards.map((l) => l.ref)).toEqual(['ldsp_oak_wotan_16']);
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
    const r = gen({ decor: 'egger_h3710_st12_16', frameColor: 'metal_grey' });
    expect(part(r, 'worktop').material).toBe('egger_h3710_st12_16');
    expect(new Set(r.panels.filter((p) => p.role === 'frame').map((p) => p.material))).toEqual(
      new Set(['metal_grey']),
    );
    expect(part(gen(), 'frame-column-left').material).toBe('metal_black');
    const codes = validate({ ...defaultParams(T), frameColor: 'ldsp_white_16' }, T);
    expect(codes.some((i) => i.severity === 'error')).toBe(true);
  });

  it('catalog 1.5.0 = every 1.4.0 entry unchanged + the grey frame', () => {
    expect(catalogForTemplate(T).catalogVersion).toBe('1.5.0');
    const n = materialsV1_4.materials.length;
    expect(allMaterials.materials.slice(0, n)).toEqual(materialsV1_4.materials);
    expect(allMaterials.materials.slice(n).map((m) => m.id)).toEqual(['metal_grey']);
  });
});
