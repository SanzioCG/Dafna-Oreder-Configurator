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
  it('nine models, each the current version 3.0.0 of its v1 Bazis import (2.0.0 archived)', () => {
    expect(FAMILY_MODELS).toHaveLength(9);
    for (const m of FAMILY_MODELS) {
      expect(m.templateVersion).toBe('3.0.0');
      expect(m.generator).toBe('bazis-param-v2');
      expect(BAZIS_ARCHIVE[m.templateId]!['1.0.0']).toBeTruthy();
      expect(BAZIS_ARCHIVE[m.templateId]!['2.0.0']!.generator).toBe('bazis-param-v1');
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

describe('founder 2026-12-02: a size changes, the construction stays exactly the drawn one', () => {
  /** the drawn size a wanted one is computed from (the generator's rule) */
  const drawnFor = (m: Template, w: number, h: number, d: number) =>
    [...m.bazis!.sizes].sort(
      (a, b) =>
        Math.abs(a.widthMm - w) +
        Math.abs(a.heightMm - h) +
        Math.abs(a.depthMm - d) -
        (Math.abs(b.widthMm - w) + Math.abs(b.heightMm - h) + Math.abs(b.depthMm - d)),
    )[0]!;

  /**
   * every joint, gap, overlap and setback between two boards facing each other (up to 30 mm:
   * a door's gap, two doors' gap, a back's groove, a shelf's setback, a drawer's slide gap)
   */
  function joints(panels: Panel[]) {
    const out = new Map<string, number>();
    const boxes = panels.map((p) => [p.id, box(p)] as const);
    for (const [a, A] of boxes)
      for (const [b, B] of boxes) {
        if (a >= b) continue;
        for (let axis = 0; axis < 3; axis++) {
          const others = [0, 1, 2].filter((i) => i !== axis);
          const facing = others.every(
            (i) => Math.min(A.max[i]!, B.max[i]!) - Math.max(A.min[i]!, B.min[i]!) > 0.5,
          );
          if (!facing) continue;
          const gap = Math.max(B.min[axis]! - A.max[axis]!, A.min[axis]! - B.max[axis]!);
          if (Math.abs(gap) <= 30) out.set(`${a}|${b}|${axis}`, Math.round(gap * 10) / 10);
        }
      }
    return out;
  }

  it('every variant: the same boards (thickness, turn, board, edge bands, name) and the same joints', () => {
    let checked = 0;
    for (const m of FAMILY_MODELS) {
      const values = (k: string) => {
        const def = m.parameters.find((p) => p.key === k);
        return def ? [...new Set([...def.customerValues!, def.min!, def.max!])] : [undefined];
      };
      for (const width of values('width'))
        for (const height of values('height'))
          for (const depth of values('depth')) {
            const s = drawnFor(m, width ?? 0, height ?? 0, depth ?? 0);
            const drawn = gen(m, { width: s.widthMm, height: s.heightMm, depth: s.depthMm });
            const r = gen(m, { width, height, depth } as Params);
            const what = `${m.templateId} ${width}x${height}x${depth} from ${s.id}`;
            const by = new Map(r.panels.map((p) => [p.id, p]));
            for (const p of drawn.panels) {
              const q = by.get(p.id);
              // a shelf group spread over another height keeps its count (only its places move)
              expect(q, `${what}: ${p.id}`).toBeTruthy();
              expect(
                [q!.thicknessMm, q!.rotation, q!.material, q!.label, q!.edges, q!.grainDirection],
                `${what}: ${p.id}`,
              ).toEqual([
                p.thicknessMm,
                p.rotation,
                p.material,
                p.label,
                p.edges,
                p.grainDirection,
              ]);
            }
            expect(r.panels.length, what).toBe(drawn.panels.length);
            // the joints: a shelf spread evenly moves along the height only (its side joints stay)
            const spread = new Set(m.bazis!.param?.shelfGroup ?? []);
            const was = joints(drawn.panels);
            const now = joints(r.panels);
            for (const [key, gap] of was) {
              const [a, b, axis] = key.split('|');
              if (axis === '1' && (spread.has(a!) || spread.has(b!))) continue;
              expect(now.get(key), `${what}: ${key}`).toBe(gap);
            }
            // the same hardware items (their count follows the size: hinges by a door's height)
            expect(
              r.hardware!.map((h) => h.ref),
              what,
            ).toEqual(drawn.hardware!.map((h) => h.ref));
            checked++;
          }
    }
    expect(checked).toBeGreaterThan(150);
  });

  it('more or fewer shelves: the fixed shelf stays (2nd, front band), the removable ones are copies', () => {
    const office = v2('modest-office');
    const drawn = gen(office, {});
    const removable = drawn.panels.find((p) => p.id === 'shelf-1')!;
    const fixed = drawn.panels.find((p) => p.id === 'shelf-2')!;
    // Dafna's office: shelf 2 is screwed (banded at the front only), the others sit on pins
    expect(Object.values(fixed.edges).filter((e) => e.bandId)).toHaveLength(1);
    expect(Object.values(removable.edges).filter((e) => e.bandId)).toHaveLength(4);
    const same = (s: Panel, like: Panel) =>
      expect([
        s.lengthMm,
        s.widthMm,
        s.thicknessMm,
        s.edges,
        s.label,
        box(s).min[0],
        box(s).max[0],
        box(s).min[2],
        box(s).max[2],
      ]).toEqual([
        like.lengthMm,
        like.widthMm,
        like.thicknessMm,
        like.edges,
        like.label,
        box(like).min[0],
        box(like).max[0],
        box(like).min[2],
        box(like).max[2],
      ]);
    for (const n of [3, 5]) {
      const r = gen(office, { shelves: n, height: 2000 });
      const shelves = r.panels
        .filter((p) => p.role === 'shelf')
        .sort((a, b) => a.position[1]! - b.position[1]!);
      expect(shelves).toHaveLength(n);
      expect(shelves[1]!.id).toBe('shelf-2');
      shelves.forEach((s, i) => same(s, i === 1 ? fixed : removable));
      // 4 pins a removable shelf, the fixed one's confirmats as drawn
      expect(qty(r, 'shelf_pin_kp003')).toBe(4 * (n - 1));
      expect(qty(r, 'screw_confirmat_6_2x50')).toBe(qty(drawn, 'screw_confirmat_6_2x50'));
    }
    const ped = v2('modest-pedestal-3');
    const three = gen(ped, {});
    const four = gen(ped, { drawers: 4 });
    const fronts = (r: GenerateResult) =>
      r.panels
        .filter((p) => p.role === 'drawer_front')
        .sort((a, b) => a.position[1]! - b.position[1]!);
    // the gap between fronts, the front's overhang and the box's slide gap: as drawn
    const gaps = (r: GenerateResult) =>
      fronts(r)
        .slice(1)
        .map((f, i) => Math.round((box(f).min[1]! - box(fronts(r)[i]!).max[1]!) * 10) / 10);
    expect(new Set(gaps(four))).toEqual(new Set(gaps(three)));
    const side = (r: GenerateResult, n: number) =>
      r.panels.find((p) => p.id === `s1-drawer-${n}-side-left`)!;
    expect([box(side(four, 4)).min[0], box(side(four, 4)).min[2], side(four, 4).widthMm]).toEqual([
      box(side(three, 1)).min[0],
      box(side(three, 1)).min[2],
      side(three, 1).widthMm,
    ]);
  });
});
