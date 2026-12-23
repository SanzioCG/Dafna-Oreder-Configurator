import { describe, expect, it } from 'vitest';
import {
  allMaterials,
  catalogForTemplate,
  computeBom,
  currentTemplate,
  defaultParams,
  FAMILY_BOARDS,
  generate,
  materialsV1_4,
  type Params,
  validate,
} from '../src/index.js';

/** ADR-042 (founder 2026-12-23): the electric height-adjustable desk */
const T = currentTemplate('lift-desk')!;
const gen = (over: Params = {}) => generate(T, { ...defaultParams(T), ...over });
const bom = (over: Params = {}) => computeBom(T, { ...defaultParams(T), ...over }, gen(over));
const part = (r: ReturnType<typeof gen>, id: string) => r.panels.find((p) => p.id === id)!;
const top = (r: ReturnType<typeof gen>) => {
  const p = part(r, 'worktop');
  return p.position[1] + p.thicknessMm / 2;
};

describe('ADR-042: the electric height-adjustable desk', () => {
  it('137 x 68, shown from 72 to 120 cm; the frame telescopes, the feet stay on the floor', () => {
    for (const height of [720, 750, 1100, 1200]) {
      const r = gen({ height });
      expect(r.issues.filter((i) => i.severity === 'error')).toEqual([]);
      expect(r.dimensions).toMatchObject({ widthMm: 1370, depthMm: 680, heightMm: height });
      expect(top(r)).toBe(height);
      expect(part(r, 'frame-foot-left').position[1]).toBe(32);
      // the outer tube keeps its length and always overlaps the inner one
      const [outer, inner] = [part(r, 'frame-column-left'), part(r, 'frame-inner-left')];
      expect(outer.lengthMm).toBe(579);
      expect(inner.position[1] + inner.lengthMm / 2).toBeGreaterThan(
        outer.position[1] - outer.lengthMm / 2,
      );
    }
    expect(T.bazis!.param!.lift).toEqual({ minMm: 720, maxMm: 1200 });
  });

  it('the height is only how it is shown: the same parts to buy and cut', () => {
    expect(bom({ height: 1200 })).toEqual(bom({ height: 720 }));
  });

  it('one board to cut, the frame is bought: never a board', () => {
    const r = gen();
    const boards = bom().filter((l) => l.kind === 'board');
    expect(boards.map((l) => l.ref)).toEqual(['ldsp_oak_wotan_16']);
    expect(r.hardware).toEqual([{ ref: 'lift_frame_2leg', qty: 1 }]);
    expect([...FAMILY_BOARDS].filter((id) => id.startsWith('metal'))).toEqual([]);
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
