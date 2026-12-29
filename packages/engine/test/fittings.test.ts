import { describe, expect, it } from 'vitest';
import places from '../catalog/fittings.v1.json';
import {
  FAMILY_MODELS,
  currentTemplate,
  defaultParams,
  fittingBox,
  generate,
  modelFittings,
  pedestalTemplate,
  type Fitting,
  type Params,
  type Template,
} from '../src/index';

/** ADR-049: handles, slides and feet as in Dafna's Bazis files. */

const at = (template: Template, params: Params = {}) => {
  const p = { ...defaultParams(template), ...params };
  const result = generate(template, p);
  return { result, fittings: modelFittings(template, result) };
};
const kind = (list: Fitting[], k: Fitting['kind']) => list.filter((f) => f.kind === k);

type Drawn = {
  size: string;
  feet: { x: number; z: number }[];
  drawnHandles: { at: number[]; along: string }[];
};
const drawn = Object.entries(places.places as unknown as Record<string, Drawn[]>).flatMap(
  ([id, sizes]) => sizes.map((s) => [id, s] as const),
);

describe('ADR-049 fittings: the drawn sizes come out as their Bazis files', () => {
  it.each(drawn)('%s %o', (id, size) => {
    const [width, height, depth] = size.size.split('x').map(Number) as [number, number, number];
    const { result, fittings } = at(currentTemplate(id)!, { width, height, depth });
    expect(result.dimensions).toMatchObject({ widthMm: width, heightMm: height, depthMm: depth });
    const feet = kind(fittings, 'foot').map((f) => ({ x: f.position[0], z: f.position[2] }));
    expect(feet).toEqual(size.feet.map(({ x, z }) => ({ x, z })));
    // the handles: the rule against the file (10 mm: the files' own spread - the low pedestal's
    // are 10 mm off the middle of the front, the 1400 wardrobe's 10 mm higher than the 1800 one's)
    const handles = kind(fittings, 'handle');
    expect(handles).toHaveLength(size.drawnHandles.length);
    for (const h of size.drawnHandles) {
      const near = handles.find((f) => f.position.every((v, i) => Math.abs(v - h.at[i]!) <= 10.6));
      expect(near, JSON.stringify([h, handles.map((f) => f.position)])).toBeDefined();
      expect(near!.rotation[2]).toBe(h.along === 'y' ? 90 : 0);
    }
  });
});

describe('ADR-049 fittings at every size', () => {
  const models = FAMILY_MODELS.filter((m) => !m.templateId.startsWith('tinario'));
  const sizes = models.flatMap((m) =>
    ['min', 'max'].map((end) => {
      const params: Params = {};
      for (const key of ['width', 'height', 'depth']) {
        const def = m.parameters.find((p) => p.key === key) as unknown as Record<string, number>;
        params[key] = def[end]!;
      }
      return [m.templateId, end, m, params] as const;
    }),
  );
  it.each(sizes)('%s %s: counted as the hardware list, inside the product', (_i, _e, m, params) => {
    const { result, fittings } = at(m, params);
    const dims = result.dimensions!;
    const qty = (prefix: string) =>
      result.hardware!.filter((h) => h.ref.startsWith(prefix)).reduce((n, h) => n + h.qty, 0);
    expect(kind(fittings, 'foot')).toHaveLength(qty('foot_') + qty('glide_'));
    expect(kind(fittings, 'handle')).toHaveLength(qty('handle_'));
    expect(kind(fittings, 'slide')).toHaveLength(2 * qty('slide_'));
    for (const f of kind(fittings, 'foot')) {
      const { min, max } = fittingBox(f);
      expect(min[0]).toBeGreaterThanOrEqual(0);
      expect(max[0]).toBeLessThanOrEqual(dims.widthMm);
      expect(min[2]).toBeGreaterThanOrEqual(0);
      expect(max[2]).toBeLessThanOrEqual(dims.depthMm);
      // it stands on the floor and holds the lowest board
      expect(min[1]).toBeCloseTo(0, 5);
    }
    for (const f of kind(fittings, 'handle')) {
      const { min, max } = fittingBox(f);
      const p = result.panels.find((q) => q.id === f.panelId)!;
      expect(min[0]).toBeGreaterThan(p.position[0] - p.lengthMm / 2);
      expect(max[0]).toBeLessThan(p.position[0] + p.lengthMm / 2);
      expect(min[1]).toBeGreaterThan(p.position[1] - p.widthMm / 2);
      expect(max[1]).toBeLessThan(p.position[1] + p.widthMm / 2);
      expect(min[2]).toBeCloseTo(p.position[2] + p.thicknessMm / 2, 1);
    }
  });

  it('a slide lies between the drawer and the carcass', () => {
    const { result, fittings } = at(currentTemplate('modest-pedestal-3')!);
    const inner = result.panels
      .filter((p) => p.role === 'side')
      .map((p) => p.position[0] + (p.position[0] < 200 ? 1 : -1) * (p.thicknessMm / 2))
      .sort((a, b) => a - b);
    for (const f of kind(fittings, 'slide')) {
      const { min, max } = fittingBox(f);
      expect(min[0]).toBeGreaterThanOrEqual(inner[0]! - 0.1);
      expect(max[0]).toBeLessThanOrEqual(inner[1]! + 0.1);
      expect(f.lengthMm).toBe(350);
    }
  });

  it('CYBER has no handles, the archived products no fittings', () => {
    expect(kind(at(currentTemplate('cyber-office')!).fittings, 'handle')).toEqual([]);
    expect(at(pedestalTemplate).fittings).toEqual([]);
  });
});
