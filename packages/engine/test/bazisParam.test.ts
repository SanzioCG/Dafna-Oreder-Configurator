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

/**
 * founder 2026-12-01: the parametric collection models. The site's are 5.0.0 (bazis-param-v4,
 * founder 2026-12-05); `v2` is the archived 3.0.0 (bazis-param-v2: frozen, its applications
 * regenerate with it), `v3` the archived 4.0.0 (bazis-param-v3, frozen), `cur` the current one.
 */
const v2 = (id: string) => BAZIS_ARCHIVE[id]!['3.0.0']!;
const cur = (id: string) => FAMILY_MODELS.find((m) => m.templateId === id)!;
// MODEST's parametric models (CYBER's: test/cyber.test.ts)
const MODEST = FAMILY_MODELS.filter((m) => m.bazis!.family === 'MODEST');
const V2_MODELS = MODEST.map((m) => v2(m.templateId));
const v3 = (id: string) => BAZIS_ARCHIVE[id]!['4.0.0']!;
const v1 = (id: string) => BAZIS_ARCHIVE[id]!['1.0.0']!;
const gen = (t: Template, p: Params) => generate(t, { ...defaultParams(t), ...p });
/** 6.0.0 (founder 2026-12-23) put the two models drawn in UFA #01901 on the one Kashemir board */
const oneKashemir = (panels: Panel[]) =>
  panels.map((p) =>
    p.material === 'ldsp_kashemir_01901_16' ? { ...p, material: 'ldsp_kashemir_5981_16' } : p,
  );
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
  it('nine models, each the current version (5.0.0; two are 6.0.0: one Kashemir board) of its v1 Bazis import (2.0.0-4.0.0 archived)', () => {
    expect(MODEST).toHaveLength(9);
    for (const m of MODEST) {
      const one = ['modest-desk', 'modest-pedestal-2'].includes(m.templateId);
      expect(m.templateVersion).toBe(one ? '6.0.0' : '5.0.0');
      expect(m.generator).toBe('bazis-param-v4');
      expect(BAZIS_ARCHIVE[m.templateId]!['4.0.0']!.generator).toBe('bazis-param-v3');
      expect(BAZIS_ARCHIVE[m.templateId]!['1.0.0']).toBeTruthy();
      expect(BAZIS_ARCHIVE[m.templateId]!['2.0.0']!.generator).toBe('bazis-param-v1');
      expect(BAZIS_ARCHIVE[m.templateId]!['3.0.0']!.generator).toBe('bazis-param-v2');
    }
  });

  it('founder 2026-12-23: one Kashemir board, #5981 BS; only the board differs from 5.0.0', () => {
    const UFA = /ldsp_kashemir_01901_16/g;
    for (const m of FAMILY_MODELS) expect(JSON.stringify(m.bazis)).not.toMatch(UFA);
    for (const id of ['modest-desk', 'modest-pedestal-2'])
      for (const s of cur(id).bazis!.sizes) {
        const size = { width: s.widthMm, height: s.heightMm, depth: s.depthMm };
        const old = gen(BAZIS_ARCHIVE[id]!['5.0.0']!, size);
        const now = gen(cur(id), size);
        expect(JSON.stringify(now.panels)).toBe(
          JSON.stringify(old.panels).replace(UFA, 'ldsp_kashemir_5981_16'),
        );
        expect(now.hardware).toEqual(old.hardware);
      }
  });

  it('a drawn size with its drawn counts comes out exactly as its Bazis file (v1)', () => {
    for (const m of [...MODEST, ...V2_MODELS]) {
      for (const s of m.bazis!.sizes) {
        const a = gen(m, { width: s.widthMm, height: s.heightMm, depth: s.depthMm });
        const b = generate(v1(m.templateId), { ...defaultParams(v1(m.templateId)), size: s.id });
        expect(
          a.issues.filter((i) => i.severity === 'error'),
          `${m.templateId} ${s.id}`,
        ).toEqual([]);
        expect(oneKashemir(a.panels), `${m.templateId} ${s.id}`).toEqual(oneKashemir(b.panels));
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
    for (const m of MODEST) {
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
    for (const m of MODEST) {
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
  const office = () => cur('modest-office');
  const width = () => office().parameters.find((p) => p.key === 'width')!;
  afterEach(() => applyCatalogExtension(EMPTY_EXTENSION));

  it('its decors, its sizes (within the range) and its hinges / slides replace the models own', () => {
    expect(collectionDecors(office(), allMaterials)).toEqual([
      'ldsp_kashemir_5981_16',
      'ldsp_white_16',
      'ldsp_oak_sonoma_16',
      'egger_u963_st9_16',
    ]);
    applyCatalogExtension({
      ...EMPTY_EXTENSION,
      collections: {
        MODEST: {
          // a 22 mm board is no decor of a 16 mm construction: left out
          decors: ['egger_u727_st9_16', 'ldsp_white_16', 'ldsp_oak_sonoma_light_22'],
          sizes: { 'modest-office': { width: [900, 655, 600, 1050, 655] } },
          hardware: { hinge_samet_master_18: 'hinge_samet_master_8' },
        },
      },
    });
    expect(collectionDecors(office(), allMaterials)).toEqual([
      'egger_u727_st9_16',
      'ldsp_white_16',
    ]);
    // a decor of the list generates; 1050 is beyond the office's 1000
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
    expect(width().customerValues).toEqual([500, 600, 700, 800, 900, 1000]);
    expect(collectionDecors(office(), allMaterials)).toHaveLength(4);
  });

  it('founder 2026-12-25: walnut H3710 is not offered, an application sent in it still builds', () => {
    for (const m of ['modest-office', 'cyber-office']) {
      expect(collectionDecors(cur(m), allMaterials)).not.toContain('egger_h3710_st12_16');
      const r = gen(cur(m), { decor: 'egger_h3710_st12_16' });
      expect(r.issues.filter((i) => i.severity === 'error')).toEqual([]);
      expect(r.panels.some((p) => p.material === 'egger_h3710_st12_16')).toBe(true);
    }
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
    for (const m of V2_MODELS) {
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

describe('founder 2026-12-04: desk heights, cabinet sizes and a post from 80 cm (bazis-param-v3)', () => {
  const values = (m: Template, k: string) =>
    m.parameters.find((p) => p.key === k)?.customerValues ?? [];
  const xs = (p: Panel) => [box(p).min[0]!, box(p).max[0]!];

  it('what the site sells: desks 70-85 cm high, cabinets 50-100 x 40-60 x 150-220 cm', () => {
    for (const id of ['modest-desk', 'modest-workdesk-1', 'modest-workdesk-2'])
      expect(values(cur(id), 'height'), id).toEqual([700, 750, 800, 850]);
    for (const id of [
      'modest-wardrobe',
      'modest-office',
      'modest-office-open',
      'modest-combined',
    ]) {
      const m = cur(id);
      expect(values(m, 'depth'), id).toEqual([400, 450, 500, 550, 600]);
      // founder 2026-12-05: from 150 cm
      expect(values(m, 'height'), id).toEqual([1500, 1600, 1700, 1830, 1900, 2000, 2100, 2200]);
      expect(values(m, 'width'), id).toEqual(
        id === 'modest-combined' ? [800, 900, 1000] : [500, 600, 700, 800, 900, 1000],
      );
      // the default is a size the site sells
      for (const k of ['width', 'depth', 'height'])
        expect(values(m, k), `${id} ${k}`).toContain(defaultParams(m)[k]);
    }
  });

  it('where no new rule applies, v3 builds exactly what v2 built', () => {
    // below the post's width, a single door within 60 cm, the office's open top as drawn
    const narrow: Record<string, number> = {
      'modest-wardrobe': 600,
      'modest-office': 790,
      'modest-office-open': 790,
    };
    let checked = 0;
    for (const old of V2_MODELS) {
      const m = cur(old.templateId);
      const opts = (k: string) => {
        const def = old.parameters.find((p) => p.key === k);
        return def ? [...new Set([...def.customerValues!, def.min!, def.max!])] : [undefined];
      };
      for (const width of opts('width'))
        for (const height of opts('height'))
          for (const depth of opts('depth'))
            for (const shelves of opts('shelves'))
              for (const drawers of opts('drawers')) {
                if (width !== undefined && width > (narrow[m.templateId] ?? Infinity)) continue;
                const p = { width, height, depth, shelves, drawers } as Params;
                const what = `${m.templateId} ${width}x${height}x${depth} s${shelves} d${drawers}`;
                const a = generate(old, { ...defaultParams(old), ...p });
                const b = generate(m, { ...defaultParams(old), ...p });
                // founder 2026-12-05: a garderob stretched from the 140 cm drawing (no hanger)
                // gets its hat shelf and hanger, and the hanger follows the depth - the "Ichki"
                // rules, tested on their own
                if (b.rails.length > 0 && !a.hardware?.some((h) => h.ref.startsWith('hanger')))
                  continue;
                expect(b.panels, what).toEqual(oneKashemir(a.panels));
                const fixed = (r: GenerateResult) =>
                  r.hardware?.filter((h) => !/^(hanger|rail)/.test(h.ref));
                expect(fixed(b), what).toEqual(fixed(a));
                checked++;
              }
    }
    expect(checked).toBeGreaterThan(100);
  });

  it('wardrobe 100 x 220 x 60: one post in the middle, bottom to top, inside; the shelves split', () => {
    const r = gen(cur('modest-wardrobe'), { width: 1000, height: 2200, depth: 600 });
    expect(r.issues.filter((i) => i.severity === 'error')).toEqual([]);
    const posts = r.panels.filter((p) => p.role === 'partition');
    expect(posts).toHaveLength(1);
    const post = posts[0]!;
    const side = r.panels.find((p) => p.id === 'side-left')!;
    const back = r.panels.find((p) => p.role === 'back')!;
    // like a side: the same board, thickness, edge bands; the combined cabinet's name
    expect([post.material, post.thicknessMm, post.edges, post.label]).toEqual([
      side.material,
      side.thicknessMm,
      side.edges,
      'Stoyka',
    ]);
    expect(xs(post)).toEqual([492, 508]);
    expect([box(post).min[1], box(post).max[1]]).toEqual([box(side).min[1], box(side).max[1]]);
    // founder 2026-12-05: from the back panel's face to the shelves' front - inside, behind the
    // doors (the drawn shelf setback: 17 mm); 4.0.0 (bazis-param-v3) kept it at the side's front
    const shelfFront = Math.max(
      ...r.panels.filter((p) => p.role === 'shelf').map((p) => box(p).max[2]!),
    );
    expect([box(post).min[2], box(post).max[2]]).toEqual([box(back).max[2], shelfFront]);
    expect(box(side).max[2]! - shelfFront).toBe(17);
    const old = gen(v3('modest-wardrobe'), { width: 1000, height: 2200, depth: 600 });
    expect(box(old.panels.find((p) => p.role === 'partition')!).max[2]).toBe(box(side).max[2]);
    // every shelf in two halves, the drawn gap to the side kept to the post
    const shelves = r.panels.filter((p) => p.role === 'shelf');
    expect(shelves.map((s) => s.id).sort()).toEqual([
      'shelf-1-left',
      'shelf-1-right',
      'shelf-2-left',
      'shelf-2-right',
    ]);
    for (const s of shelves) {
      const [a, b] = xs(s);
      if (s.id.endsWith('-left')) expect([a, b]).toEqual([18, 492]);
      else expect([a, b]).toEqual([508, 982]);
      expect(s.label).toBe(s.id.startsWith('shelf-2') ? 'подшляпник' : 'полка');
    }
    // two leaves, the drawn two doors' gap (4 mm) over the post
    const doors = r.panels.filter((p) => p.role === 'door');
    expect(doors.map(xs)).toEqual([
      [21, 498],
      [502, 979],
    ]);
    // a handle a leaf, hinges by the height, 4 confirmats a screwed shelf, the post joined like a
    // side (half the drawn connectors); 60 cm deep: a rail across each half (founder 2026-12-05)
    expect(qty(r, 'handle_rim_160')).toBe(2);
    expect(qty(r, 'hinge_samet_master_18')).toBe(2 * hingeCount(2142));
    expect(qty(r, 'hanger_pullout_350')).toBe(0);
    expect(qty(r, 'rail_holder')).toBe(4);
    expect(qty(r, 'screw_confirmat_6_2x50')).toBe(16);
    expect(qty(r, 'conn_samet_samfix_bolt')).toBe(12);
    sane(r);
  });

  it('the post from 90 cm on (4.0.0: 80), never in the combined cabinet (it has its own)', () => {
    for (const id of ['modest-wardrobe', 'modest-office', 'modest-office-open']) {
      const posts = (m: Template, width: number) =>
        gen(m, { width }).panels.filter((p) => p.role === 'partition').length;
      const m = cur(id);
      expect([posts(m, 800), posts(m, 890), posts(m, 900), posts(m, 1000)], id).toEqual([
        0, 0, 1, 1,
      ]);
      const old = v3(id);
      expect([posts(old, 790), posts(old, 800)], id).toEqual([0, 1]);
      // in front: inside the cabinet, behind every door
      const r = gen(m, { width: 1000 });
      const post = r.panels.find((p) => p.role === 'partition')!;
      for (const d of r.panels.filter((p) => p.role === 'door'))
        expect(box(post).max[2]!, id).toBeLessThan(box(d).min[2]!);
    }
    for (const width of [800, 1000]) {
      const r = gen(cur('modest-combined'), { width, height: 2200, depth: 600 });
      expect(r.panels.filter((p) => p.role === 'partition')).toHaveLength(1);
      expect(r.panels.filter((p) => p.role === 'door')).toHaveLength(1);
    }
  });

  it('office 90 wide: the two drawn doors stay; four shelves become eight halves on pins', () => {
    const r = gen(cur('modest-office'), { width: 900, height: 2000, depth: 450, shelves: 4 });
    expect(r.panels.filter((p) => p.role === 'door')).toHaveLength(2);
    const shelves = r.panels.filter((p) => p.role === 'shelf');
    expect(shelves).toHaveLength(8);
    // 3 removable shelves (4 pins each half), the fixed one screwed (4 confirmats each half)
    const drawn = gen(cur('modest-office'), { width: 720, height: 1800, depth: 350 });
    expect(qty(r, 'shelf_pin_kp003')).toBe(qty(drawn, 'shelf_pin_kp003') * 2);
    expect(qty(r, 'screw_confirmat_6_2x50')).toBe(qty(drawn, 'screw_confirmat_6_2x50') + 4);
    sane(r);
  });

  it('a single door over 60 cm is two leaves (the garderob from 70 cm)', () => {
    const one = gen(cur('modest-wardrobe'), { width: 600 });
    const two = gen(cur('modest-wardrobe'), { width: 700 });
    expect(one.panels.filter((p) => p.role === 'door')).toHaveLength(1);
    const doors = two.panels.filter((p) => p.role === 'door');
    expect(doors.map(xs)).toEqual([
      [21, 348],
      [352, 679],
    ]);
    expect(qty(two, 'handle_rim_160')).toBe(2);
    expect(two.panels.some((p) => p.role === 'partition')).toBe(false);
    // founder 2026-12-05: the leaves open to the left and to the right, like the office's drawn
    // two doors (4.0.0, bazis-param-v3, hinged both on the left: frozen)
    expect(doors.map((d) => [d.hingeSide, d.sectionIndex, d.label])).toEqual([
      ['left', 0, 'створка левая'],
      ['right', 1, 'створка правая'],
    ]);
    const old = gen(v3('modest-wardrobe'), { width: 700 }).panels.filter((p) => p.role === 'door');
    expect(old.map((d) => d.hingeSide)).toEqual(['left', 'left']);
  });

  it("the office's open top: one shelf per 35 cm, spread evenly; the doors keep their height", () => {
    const m = cur('modest-office-open');
    const drawnDoor = gen(m, { width: 720, height: 1400, depth: 350 }).panels.find(
      (p) => p.role === 'door',
    )!;
    for (const [height, open] of [
      [1400, 1],
      [1830, 2],
      [2200, 3],
    ] as const) {
      const r = gen(m, { width: 720, height, depth: 400 });
      const shelf2 = r.panels.find((p) => p.id === 'shelf-2')!;
      const above = r.panels
        .filter((p) => p.role === 'shelf' && box(p).min[1]! > box(shelf2).max[1]!)
        .sort((a, b) => box(a).min[1]! - box(b).min[1]!);
      expect(above, `${height}`).toHaveLength(open);
      const edges = [
        box(shelf2).max[1]!,
        ...above.flatMap((s) => [box(s).min[1]!, box(s).max[1]!]),
        height - 16,
      ];
      const gaps = [];
      for (let i = 0; i < edges.length; i += 2) gaps.push(edges[i + 1]! - edges[i]!);
      for (const g of gaps) expect(g, `${height}`).toBeCloseTo(gaps[0]!, 2);
      for (const d of r.panels.filter((p) => p.role === 'door'))
        expect(d.widthMm, `${height}`).toBe(drawnDoor.widthMm);
      sane(r);
    }
  });

  it('desks 70 / 80 / 85 cm: the legs grow, a work desk keeps its pedestal and drawer', () => {
    for (const id of ['modest-desk', 'modest-workdesk-1', 'modest-workdesk-2']) {
      const m = cur(id);
      const drawn = gen(m, { height: 750 });
      for (const height of [700, 800, 850]) {
        const r = gen(m, { height });
        const what = `${id} ${height}`;
        expect(
          r.issues.filter((i) => i.severity === 'error'),
          what,
        ).toEqual([]);
        const top = r.panels.find((p) => p.role === 'worktop')!;
        expect(box(top).max[1], what).toBe(height);
        const leg = (x: GenerateResult) => x.panels.find((p) => p.id === 'leg-left')!;
        expect(leg(r).lengthMm - leg(drawn).lengthMm, what).toBe(height - 750);
        // the drawer: the same box
        const front = (x: GenerateResult) => x.panels.find((p) => p.role === 'drawer_front');
        if (front(drawn)) expect(front(r)!.widthMm, what).toBe(front(drawn)!.widthMm);
        expect(r.hardware, what).toEqual(drawn.hardware);
        sane(r);
      }
    }
  });
});

describe('founder 2026-12-05: "Ichki" - what each cabinet compartment holds (bazis-param-v4)', () => {
  const CABINETS = ['modest-wardrobe', 'modest-office', 'modest-combined'];
  const FILLS = ['long_hang', 'short_hang', 'shelves'] as const;
  const HANGER = 'hanger_pullout_350';

  it('the fills are customer choices on "Ichki", the counts moved there too', () => {
    for (const id of CABINETS) {
      const t = cur(id);
      for (const key of ['interior1', 'interior2', 'shelves']) {
        const def = t.parameters.find((p) => p.key === key)!;
        expect(def.uiStep, `${id} ${key}`).toBe('interior');
        expect(def.customerVisible, `${id} ${key}`).toBe(true);
      }
      expect(t.parameters.find((p) => p.key === 'interior1')!.options).toEqual([...FILLS]);
    }
    expect(cur('modest-pedestal-3').parameters.find((p) => p.key === 'drawers')!.uiStep).toBe(
      'interior',
    );
  });

  it('the drawn fill keeps the drawn boards and hardware; a section per compartment', () => {
    for (const id of CABINETS) {
      for (const width of [500, 800, 1000]) {
        const t = cur(id);
        const def = t.parameters.find((p) => p.key === 'width')!;
        if (!def.customerValues!.includes(width)) continue;
        const r = gen(t, { width });
        const drawn = gen(t, {
          width,
          interior1: defaultParams(t).interior1!,
          interior2: defaultParams(t).interior2!,
        });
        expect(drawn.panels).toEqual(r.panels);
        expect(drawn.hardware).toEqual(r.hardware);
        const posted = r.panels.some((p) => p.role === 'partition');
        expect(r.sections, `${id} ${width}`).toHaveLength(posted ? 2 : 1);
        for (const s of r.sections) expect(s.presetSource).toBe('auto');
      }
    }
  });

  it('every fill in every compartment: boards inside, a rail per hanging part, one hanger each', () => {
    for (const id of CABINETS) {
      const t = cur(id);
      const widths = t.parameters.find((p) => p.key === 'width')!.customerValues!;
      for (const width of [widths[0]!, widths.at(-1)!]) {
        for (const a of FILLS) {
          for (const b of FILLS) {
            const r = gen(t, { width, height: 2000, interior1: a, interior2: b, shelves: 5 });
            const what = `${id} ${width} ${a} ${b}`;
            expect(
              r.issues.filter((i) => i.severity === 'error'),
              what,
            ).toEqual([]);
            sane(r);
            const fills = r.sections.map((s) => s.preset);
            expect(fills, what).toEqual([a, b].slice(0, r.sections.length));
            if (width >= 900) expect(fills, what).toHaveLength(2);
            const hanging = fills.filter((f) => f !== 'shelves').length;
            expect(r.rails, what).toHaveLength(hanging);
            for (const s of r.sections) {
              // the boards of a compartment do not overlap, the top shelf below the top
              const ys = s.shelves.map((x) => x.yMm);
              for (let i = 1; i < ys.length; i++)
                expect(ys[i]! - ys[i - 1]!, what).toBeGreaterThan(16);
              if (s.preset === 'shelves' && s.presetSource === 'chosen')
                expect(s.shelves, what).toHaveLength(5);
              if (s.preset !== 'shelves') {
                expect(s.rails, what).toHaveLength(1);
                expect(s.clearHangingHeightMm!, what).toBeGreaterThan(
                  s.preset === 'long_hang' ? 1200 : 600,
                );
              }
            }
            const changed = r.sections.some((s) => s.presetSource === 'chosen');
            if (changed) expect(qty(r, HANGER), what).toBe(hanging);
          }
        }
      }
    }
  });

  it('the garderob 150-170 cm (made from the 140 drawing, no hanger): the hat shelf and the hanger', () => {
    const t = cur('modest-wardrobe');
    for (const height of [1500, 1600, 1700]) {
      for (const depth of [400, 600]) {
        const r = gen(t, { width: 500, height, depth });
        const what = `${height} ${depth}`;
        expect(r.rails, what).toHaveLength(1);
        const rail = r.rails[0]!;
        // the top shelf (laid out from the 140 drawing, or the 180 one's own hat shelf)
        const hat = r.panels
          .filter((p) => p.role === 'shelf')
          .sort((p, q) => box(q).max[1]! - box(p).max[1]!)[0]!;
        // under the hat shelf in the upper part, not under the bottom shelf
        expect(rail.position[1], what).toBe(box(hat).min[1]! - (depth < 550 ? 40 : 50));
        expect(rail.position[1], what).toBeGreaterThan(height / 2);
        if (depth < 550) {
          // pulled out to the front: its front end at most 20 mm behind the shelf's front
          const front = rail.position[2] + rail.lengthMm / 2;
          expect(front, what).toBeLessThanOrEqual(box(hat).max[2]!);
          expect(front, what).toBeGreaterThanOrEqual(box(hat).max[2]! - 20);
          expect(qty(r, 'hanger_pullout_350'), what).toBe(1);
        } else expect(qty(r, 'rail_holder'), what).toBe(2);
        sane(r);
      }
    }
    // the drawn 140 itself stays the drawing
    const drawn = gen(t, { width: 550, height: 1400, depth: 400 });
    expect(drawn.rails).toEqual([]);
    expect(qty(drawn, 'hanger_pullout_350')).toBe(0);
  });

  it('the hanger follows the depth: pull-out 350 / 400 / 450 at 40 / 45 / 50 cm, a rail from 55', () => {
    const t = cur('modest-wardrobe');
    const items = (r: GenerateResult) =>
      (r.hardware ?? [])
        .filter((h) => /^(hanger|rail)/.test(h.ref))
        .map((h) => `${h.ref}:${h.qty}`);
    const want: Record<number, string[]> = {
      400: ['hanger_pullout_350:1'],
      450: ['hanger_pullout_400:1'],
      500: ['hanger_pullout_450:1'],
      550: ['rail_holder:2', 'rail_oval_25:0.464'],
      600: ['rail_holder:2', 'rail_oval_25:0.464'],
    };
    for (const depth of [400, 450, 500, 550, 600]) {
      const r = gen(t, { width: 500, depth });
      expect(items(r).sort(), `${depth}`).toEqual(want[depth]);
      const rail = r.rails[0]!;
      expect(rail.axis, `${depth}`).toBe(depth < 550 ? 'z' : 'x');
      // a rail runs side to side, a pull-out hanger stays inside the shelf
      if (depth >= 550) expect(rail.lengthMm).toBe(r.sections[0]!.innerWidthMm);
      else expect(rail.lengthMm).toBeLessThanOrEqual(depth - 40);
      sane(r);
    }
    // the drawn size keeps the drawing's hardware exactly (40 cm: the 350 pull-out)
    expect(gen(t, { width: 550, height: 1800, depth: 400 }).hardware).toEqual(
      t.bazis!.sizes.find((s) => s.heightMm === 1800)!.hardware,
    );
  });

  it('a laid-out fill counts its shelf pins and screws; the bill of materials follows', () => {
    const t = cur('modest-wardrobe');
    const r = gen(t, { width: 1000, interior1: 'short_hang', interior2: 'shelves', shelves: 4 });
    const drawn = gen(t, { width: 1000 });
    expect(r.panels.filter((p) => p.role === 'shelf').length).toBeGreaterThan(
      drawn.panels.filter((p) => p.role === 'shelf').length,
    );
    expect(qty(r, HANGER)).toBe(1);
    const params = {
      ...defaultParams(t),
      width: 1000,
      interior1: 'short_hang',
      interior2: 'shelves',
    };
    const bom = computeBom(t, params, r);
    expect(bom.some((l) => JSON.stringify(l).includes(HANGER))).toBe(true);
  });
});
