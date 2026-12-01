import { afterEach, describe, expect, it } from 'vitest';
import {
  BAZIS_ARCHIVE,
  EMPTY_EXTENSION,
  FAMILY_MODELS,
  allMaterials,
  applyCatalogExtension,
  collectionDecors,
  computeBom,
  defaultParams,
  generate,
  hingeCount,
  type GenerateResult,
  type Panel,
  type Params,
  type Template,
} from '../src/index.js';

/** founder 2026-12-01: the parametric collection models (bazis-param-v1, templates 2.0.0) */
const v2 = (id: string) => FAMILY_MODELS.find((m) => m.templateId === id)!;
const v1 = (id: string) => BAZIS_ARCHIVE[id]!['1.0.0']!;
const gen = (t: Template, p: Params) => generate(t, { ...defaultParams(t), ...p });
const qty = (r: GenerateResult, ref: string) => r.hardware?.find((h) => h.ref === ref)?.qty ?? 0;

function box(p: Panel) {
  const [l, w, t] = [p.lengthMm, p.widthMm, p.thicknessMm];
  const ext = p.rotation[2] === 90 ? [t, l, w] : p.rotation[0] === 90 ? [l, w, t] : [l, t, w];
  return {
    min: p.position.map((c, i) => c - ext[i]! / 2),
    max: p.position.map((c, i) => c + ext[i]! / 2),
  };
}

/** every board inside the product's box, every size positive */
function sane(r: GenerateResult) {
  const d = r.dimensions!;
  const size = [d.widthMm, d.heightMm, d.depthMm];
  for (const p of r.panels) {
    expect(Math.min(p.lengthMm, p.widthMm, p.thicknessMm), p.id).toBeGreaterThan(0);
    const b = box(p);
    for (let i = 0; i < 3; i++) {
      expect(b.min[i]!, `${p.id} axis ${i}`).toBeGreaterThanOrEqual(-0.5);
      expect(b.max[i]!, `${p.id} axis ${i}`).toBeLessThanOrEqual(size[i]! + 0.5);
    }
  }
}

describe('founder 2026-12-01: MODEST models in more sizes, shelves, drawers and decors', () => {
  it('nine models, each the current version 2.0.0 of its v1 Bazis import', () => {
    expect(FAMILY_MODELS).toHaveLength(9);
    for (const m of FAMILY_MODELS) {
      expect(m.templateVersion).toBe('2.0.0');
      expect(m.generator).toBe('bazis-param-v1');
      expect(BAZIS_ARCHIVE[m.templateId]!['1.0.0']).toBeTruthy();
    }
  });

  it('a drawn size with its drawn counts comes out exactly as its Bazis file (v1)', () => {
    for (const m of FAMILY_MODELS) {
      for (const s of m.bazis!.sizes) {
        const a = gen(m, { width: s.widthMm, height: s.heightMm, depth: s.depthMm });
        const b = generate(v1(m.templateId), { ...defaultParams(v1(m.templateId)), size: s.id });
        expect(
          a.issues.filter((i) => i.severity === 'error'),
          `${m.templateId} ${s.id}`,
        ).toEqual([]);
        expect(a.panels, `${m.templateId} ${s.id}`).toEqual(b.panels);
        expect(a.hardware, `${m.templateId} ${s.id}`).toEqual(b.hardware);
      }
    }
  });

  it("a v1 application's params (size, 'kashemir') still give its drawn model", () => {
    const old = { size: '550x1400x400', decor: 'kashemir' };
    const a = generate(v2('modest-wardrobe'), old);
    expect(a.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(a.dimensions?.heightMm).toBe(1400);
    expect(a.panels).toEqual(generate(v1('modest-wardrobe'), old).panels);
  });

  it('every offered value of every model generates, every board inside the product', () => {
    for (const m of FAMILY_MODELS) {
      const opts = (k: string) =>
        m.parameters.find((p) => p.key === k)?.customerValues ?? [undefined];
      for (const width of opts('width'))
        for (const height of opts('height'))
          for (const depth of opts('depth'))
            for (const shelves of opts('shelves'))
              for (const drawers of opts('drawers')) {
                const r = gen(m, { width, height, depth, shelves, drawers } as Params);
                const what = `${m.templateId} ${width}x${height}x${depth} s${shelves} d${drawers}`;
                expect(
                  r.issues.filter((i) => i.severity === 'error'),
                  what,
                ).toEqual([]);
                expect(r.dimensions, what).toMatchObject({
                  widthMm: width,
                  heightMm: height,
                  depthMm: depth,
                });
                sane(r);
              }
    }
  });

  it('the ends of every range (what staff may type) generate, every board inside', () => {
    for (const m of FAMILY_MODELS) {
      const ends = (k: string) => {
        const def = m.parameters.find((p) => p.key === k);
        return def ? [def.min!, def.max!] : [undefined];
      };
      for (const width of ends('width'))
        for (const height of ends('height'))
          for (const depth of ends('depth'))
            for (const shelves of ends('shelves'))
              for (const drawers of ends('drawers')) {
                const r = gen(m, { width, height, depth, shelves, drawers } as Params);
                const what = `${m.templateId} ${width}x${height}x${depth} s${shelves} d${drawers}`;
                expect(
                  r.issues.filter((i) => i.severity === 'error'),
                  what,
                ).toEqual([]);
                sane(r);
                // one door leaf never wider than 60 cm
                for (const d of r.panels.filter((p) => p.role === 'door'))
                  expect(d.lengthMm, what).toBeLessThanOrEqual(600);
              }
      // outside the range: refused
      const w = m.parameters.find((p) => p.key === 'width')!;
      expect(gen(m, { width: w.max! + 10 }).issues.some((i) => i.severity === 'error')).toBe(true);
    }
  });

  it('office 80 x 45 x 200, five shelves: spread evenly, two doors share the width', () => {
    const r = gen(v2('modest-office'), { width: 800, height: 2000, depth: 450, shelves: 5 });
    const shelves = r.panels
      .filter((p) => p.role === 'shelf')
      .sort((a, b) => a.position[1]! - b.position[1]!);
    expect(shelves).toHaveLength(5);
    expect(shelves.every((s) => s.lengthMm === 764 && s.widthMm === 411.5)).toBe(true);
    // equal gaps from the bottom's top face (36) to the top's lower face (1984)
    const edges = [36, ...shelves.flatMap((s) => [box(s).min[1]!, box(s).max[1]!]), 1984];
    const gaps = [];
    for (let i = 0; i < edges.length; i += 2) gaps.push(edges[i + 1]! - edges[i]!);
    for (const g of gaps) expect(g).toBeCloseTo(gaps[0]!, 0);
    const doors = r.panels.filter((p) => p.role === 'door');
    expect(doors.map((d) => [d.lengthMm, d.widthMm])).toEqual([
      [377, 1942],
      [377, 1942],
    ]);
    // hinges by the door's height (the rule the Bazis files follow), a plate each; 4 pins a shelf
    expect(qty(r, 'hinge_samet_master_18')).toBe(2 * hingeCount(1942));
    expect(qty(r, 'plate_samet_5')).toBe(2 * hingeCount(1942));
    expect(qty(r, 'shelf_pin_kp003')).toBe(16);
    expect(qty(r, 'handle_rim_160')).toBe(2);
  });

  it('pedestal 3 with two and four drawers: the front zone shared evenly, a slide pair each', () => {
    for (const n of [2, 4]) {
      const r = gen(v2('modest-pedestal-3'), { drawers: n, width: 450 });
      const fronts = r.panels.filter((p) => p.role === 'drawer_front');
      expect(fronts).toHaveLength(n);
      const hf = (501 - 38 - (n - 1) * 3) / n;
      for (const f of fronts) expect(f.widthMm).toBeCloseTo(hf, 0);
      expect(r.panels.filter((p) => p.role === 'drawer_side')).toHaveLength(2 * n);
      expect(qty(r, 'slide_samet_so_ball')).toBe(n);
      expect(qty(r, 'handle_rim_160')).toBe(n);
      expect(qty(r, 'screw_confirmat_6_2x50')).toBe(4 * n);
      expect(qty(r, 'dowel_wood_8x40')).toBe(4 * n);
      // each box stays within its own front's height
      for (const f of fronts) {
        const k = /-drawer-(\d+)-/.exec(f.id)![1];
        const fb = box(f);
        for (const p of r.panels.filter((x) => x.id.includes(`-drawer-${k}-`))) {
          expect(box(p).min[1]!).toBeGreaterThanOrEqual(fb.min[1]! - 0.5);
          expect(box(p).max[1]!).toBeLessThanOrEqual(fb.max[1]! + 0.5);
        }
      }
    }
  });

  it('desk 160 x 70: the right leg moves, the top and the modesty panel grow', () => {
    const r = gen(v2('modest-desk'), { width: 1600, depth: 700 });
    const part = (id: string) => r.panels.find((p) => p.id === id)!;
    expect([part('worktop').lengthMm, part('worktop').widthMm]).toEqual([1600, 700]);
    expect(box(part('leg-right')).max[0]).toBeCloseTo(1575, 0);
    expect(part('leg-left').widthMm).toBe(650);
    expect(part('modesty').lengthMm).toBe(1518);
  });

  it('wardrobe 60 x 50 x 200: the hat shelf keeps its place under the top', () => {
    const r = gen(v2('modest-wardrobe'), { width: 600, height: 2000, depth: 500 });
    const hat = r.panels.find((p) => p.id === 'shelf-2')!;
    expect(2000 - box(hat).max[1]!).toBeCloseTo(1800 - 1534, 0);
    expect(r.panels.find((p) => p.role === 'door')!.lengthMm).toBe(558);
    expect(qty(r, 'hinge_samet_master_18')).toBe(hingeCount(1942));
  });

  it('a decor replaces every 16 mm board and its edge bands; HDF stays', () => {
    const r = gen(v2('modest-pedestal-2'), { decor: 'ldsp_white_16' });
    for (const p of r.panels) {
      if (p.thicknessMm === 16) expect(p.material, p.id).toBe('ldsp_white_16');
      else expect(p.material, p.id).toMatch(/^hdf_/);
      for (const e of Object.values(p.edges))
        if (e.bandId) expect(e.bandId, p.id).toMatch(/^pvc_ldsp_white_16_/);
    }
    // Kashemir keeps each model's own drawn board (pedestal 2 is drawn in UFA #01901)
    const k = gen(v2('modest-pedestal-2'), {});
    expect(new Set(k.panels.map((p) => p.material))).toContain('ldsp_kashemir_01901_16');
  });

  it('a board of another thickness is no decor', () => {
    const r = gen(v2('modest-desk'), { decor: 'ldsp_oak_sonoma_light_22' });
    expect(r.issues.some((i) => i.severity === 'error')).toBe(true);
  });
});

describe("founder 2026-12-01: a collection's assortment from the manager page", () => {
  const office = () => v2('modest-office');
  const width = () => office().parameters.find((p) => p.key === 'width')!;
  afterEach(() => applyCatalogExtension(EMPTY_EXTENSION));

  it('its decors, its sizes (within the range) and its hinges / slides replace the models own', () => {
    expect(collectionDecors(office(), allMaterials)).toEqual([
      'ldsp_kashemir_5981_16',
      'ldsp_white_16',
      'ldsp_oak_sonoma_16',
      'egger_u963_st9_16',
      'egger_h3710_st12_16',
    ]);
    applyCatalogExtension({
      ...EMPTY_EXTENSION,
      collections: {
        MODEST: {
          // a 22 mm board is no decor of a 16 mm construction: left out
          decors: ['egger_u727_st9_16', 'ldsp_white_16', 'ldsp_oak_sonoma_light_22'],
          sizes: { 'modest-office': { width: [900, 655, 600, 950, 655] } },
          hardware: { hinge_samet_master_18: 'hinge_samet_master_8' },
        },
      },
    });
    expect(collectionDecors(office(), allMaterials)).toEqual([
      'egger_u727_st9_16',
      'ldsp_white_16',
    ]);
    // a decor of the list generates; 950 is beyond the office's 900
    const r = gen(office(), { decor: 'egger_u727_st9_16', width: 655 });
    expect(r.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(width().customerValues).toEqual([600, 655, 900]);
    const bom = computeBom(office(), defaultParams(office()), r);
    const refs = bom.filter((l) => l.kind === 'hardware').map((l) => l.ref);
    expect(refs).toContain('hinge_samet_master_8');
    expect(refs).not.toContain('hinge_samet_master_18');
    // the generated parts never change: the replacement is the collection's assortment
    expect(qty(r, 'hinge_samet_master_18')).toBe(8);
    // no list: the models' own again
    applyCatalogExtension(EMPTY_EXTENSION);
    expect(width().customerValues).toEqual([600, 720, 800]);
    expect(collectionDecors(office(), allMaterials)).toHaveLength(5);
  });
});
