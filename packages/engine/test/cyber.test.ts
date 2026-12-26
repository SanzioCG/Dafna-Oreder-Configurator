import { describe, expect, it } from 'vitest';
import {
  BAZIS_ARCHIVE,
  FAMILY_MODELS,
  catalogForTemplate,
  computeBom,
  computePrice,
  defaultParams,
  generate,
  priceListDemo,
  type Panel,
  type Template,
} from '../src/index.js';

/**
 * CYBER (2026-12-21): Dafna's new collection - five cabinets read from its Bazis files
 * (tools/bazis/families/cyber.json), first sold as drawn (2.0.0, bazis-param-v5): a white smooth
 * body (UFA #0100), smoky green fronts (Ultradecor #C521) with their own green edge band, no
 * handles (tip-on). 3.0.0 (founder 2026-12-21): sizes, the body in MODEST's decors and the shelf
 * count of the garderobs' shelf column - the drawn size is still exactly the file.
 */
const IDS = [
  'cyber-office',
  'cyber-office-small',
  'cyber-wardrobe',
  'cyber-wardrobe-small',
  'cyber-combined',
];
const BODY = 'ldsp_white_ufa_0100_16';
const GREEN = 'ldsp_smoky_green_c521_16';
const cur = (id: string) => FAMILY_MODELS.find((m) => m.templateId === id)!;
const v1 = (id: string) => BAZIS_ARCHIVE[id]!['1.0.0']!;
const strip = (p: Panel) => JSON.parse(JSON.stringify(p)) as Panel;
const doors = (panels: Panel[]) => panels.filter((p) => p.role === 'door');

/** drawn size, parts, doors per model (from the Bazis files' main blocks) */
const DRAWN: Record<string, [string, number, number]> = {
  'cyber-office': ['800x1830x400', 15, 2],
  'cyber-office-small': ['800x1200x400', 9, 2],
  'cyber-wardrobe': ['800x1830x400', 12, 1],
  'cyber-wardrobe-small': ['800x1200x400', 9, 1],
  'cyber-combined': ['1200x1200x400', 15, 2],
};

describe('CYBER (2026-12-21): five cabinets from Dafna’s Bazis files', () => {
  it('the site shows them after MODEST, each its newest (bazis-param-v6) over its 1.0.0 import', () => {
    expect(
      FAMILY_MODELS.filter((m) => m.bazis!.family === 'CYBER').map((m) => m.templateId),
    ).toEqual(IDS);
    for (const id of IDS) {
      // 5.0.0 (founder 2026-12-26): even rows at every height; the garderobs already had them
      expect(cur(id).templateVersion).toBe(id.startsWith('cyber-wardrobe') ? '4.0.0' : '5.0.0');
      expect(BAZIS_ARCHIVE[id]!['4.0.0']).toBeDefined();
      expect(BAZIS_ARCHIVE[id]!['2.0.0']).toBeDefined();
      expect(BAZIS_ARCHIVE[id]!['3.0.0']).toBeDefined();
      expect(cur(id).generator).toBe('bazis-param-v6');
      expect(v1(id).generator).toBe('bazis-model-v1');
      expect(catalogForTemplate(cur(id)).catalogVersion).toBe('1.4.0');
    }
  });

  it.each(IDS)('%s: the drawn size is the default, exactly as its file', (id) => {
    const [size, parts, leaves] = DRAWN[id]!;
    const t = cur(id);
    const [w, h, d] = size.split('x').map(Number);
    for (const [key, v] of [
      ['width', w],
      ['height', h],
      ['depth', d],
    ] as const) {
      const p = t.parameters.find((x) => x.key === key)!;
      expect(p.customerValues).toContain(v);
      expect(p.customerValues!.length).toBeGreaterThan(1);
      // sizes Dafna did not draw are computed: production to confirm
      expect([p.default, p.unconfirmed]).toEqual([v, true]);
    }
    const r = generate(t, defaultParams(t));
    expect(r.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(r.panels).toHaveLength(parts);
    expect(doors(r.panels)).toHaveLength(leaves);
    const drawn = v1(id).bazis!.sizes.find((s) => s.id === size)!;
    expect(r.panels.map(strip)).toEqual(drawn.panels.map(strip));
  });

  it('two colours: a white body, green inset doors banded green; HDF backs on the tall ones', () => {
    for (const id of IDS) {
      const r = generate(cur(id), defaultParams(cur(id)));
      for (const p of r.panels) {
        if (p.role === 'door') {
          expect(p.material, `${id} ${p.id}`).toBe(GREEN);
          expect(p.hingeMount).toBe('inset');
          for (const e of Object.values(p.edges))
            expect(e.bandId).toBe('pvc_smoky_green_c521_1_19');
        } else if (
          p.role === 'back' &&
          id.endsWith('-small') === false &&
          id !== 'cyber-combined'
        ) {
          expect(p.material, `${id} ${p.id}`).toBe('hdf_white_3');
        } else expect(p.material, `${id} ${p.id}`).toBe(BODY);
      }
    }
  });

  it('no handles: one tip-on per door, the file’s hinges, priced with nothing missing', () => {
    for (const id of IDS) {
      const t = cur(id);
      const r = generate(t, defaultParams(t));
      const hw = Object.fromEntries((r.hardware ?? []).map((h) => [h.ref, h.qty]));
      const tipOn = (hw.push_tipon_fz003 ?? 0) + (hw.push_tipon_hettich ?? 0);
      expect(tipOn, id).toBe(doors(r.panels).length);
      expect(hw.handle_rim_160).toBeUndefined();
      expect(hw.hinge_samet_master_18, id).toBeGreaterThanOrEqual(2 * doors(r.panels).length - 1);
      const price = computePrice(
        computeBom(t, defaultParams(t), r),
        catalogForTemplate(t),
        priceListDemo,
        t.productType,
      );
      expect(price.missing, id).toEqual([]);
      expect(price.total).toBeGreaterThan(0);
    }
  });

  it('bazis-param-v5: another decor replaces the body only, the fronts stay green', () => {
    const t = cur('cyber-office');
    const decor = t.parameters.find((p) => p.key === 'decor')!;
    // 3.0.0: the white body first, then MODEST's decors
    expect(decor.options).toEqual([
      BODY,
      'ldsp_kashemir_5981_16',
      'ldsp_oak_sonoma_16',
      'egger_u963_st9_16',
      'egger_h3710_st12_16',
    ]);
    const r = generate(t, { ...defaultParams(t), decor: 'ldsp_oak_sonoma_16' });
    expect(r.issues.filter((i) => i.severity === 'error')).toEqual([]);
    for (const p of r.panels)
      expect(p.material, p.id).toBe(
        p.role === 'door' ? GREEN : p.role === 'back' ? 'hdf_white_3' : 'ldsp_oak_sonoma_16',
      );
    const side = r.panels.find((p) => p.id === 'side-left')!;
    expect(side.edges.front.bandId).toBe('pvc_ldsp_oak_sonoma_16_1_19');
  });
});

describe('CYBER 3.0.0 (founder 2026-12-21): sizes, body decor, shelves', () => {
  const values = (t: Template, key: string) =>
    t.parameters.find((p) => p.key === key)?.customerValues ?? [undefined];

  it.each(IDS)('%s: every size, shelf count and decor the site offers builds', (id) => {
    const t = cur(id);
    const drawnDoors = doors(generate(t, defaultParams(t)).panels);
    for (const width of values(t, 'width'))
      for (const height of values(t, 'height'))
        for (const depth of [values(t, 'depth')[0], values(t, 'depth').at(-1)])
          for (const shelves of values(t, 'shelves')) {
            const params = { ...defaultParams(t), width, height, depth, shelves };
            if (shelves === undefined) delete (params as Record<string, unknown>).shelves;
            const r = generate(t, params);
            const at = `${id} ${width}x${height}x${depth} ${shelves ?? ''}`;
            expect(
              r.issues.filter((i) => i.severity === 'error'),
              at,
            ).toEqual([]);
            expect(r.dimensions, at).toMatchObject({ widthMm: width, heightMm: height });
            const leaves = doors(r.panels);
            expect(leaves, at).toHaveLength(drawnDoors.length);
            // one leaf stays one leaf: up to 60 cm wide
            for (const d of leaves) expect(d.lengthMm, at).toBeLessThanOrEqual(600);
            // the office's half-height doors keep their drawn height (the open part grows); the
            // low ones' doors follow their rows (5.0.0, below)
            if (id === 'cyber-office')
              expect(
                leaves.map((d) => d.widthMm),
                at,
              ).toEqual(drawnDoors.map((d) => d.widthMm));
            for (const p of r.panels) expect(p.lengthMm > 100 && p.widthMm > 100, at).toBe(true);
          }
  });

  it('the garderobs: the shelf column takes the chosen count, a shelf on 4 pins each', () => {
    for (const [id, count] of [
      ['cyber-wardrobe', 5],
      ['cyber-wardrobe-small', 3],
    ] as const) {
      const t = cur(id);
      const drawn = generate(t, defaultParams(t));
      const r = generate(t, { ...defaultParams(t), shelves: count });
      const shelves = (list: Panel[]) => list.filter((p) => p.role === 'shelf').length;
      const pins = (x: typeof r) => x.hardware!.find((h) => h.ref === 'shelf_pin_kp003')!.qty;
      const added = count - Number(t.parameters.find((p) => p.key === 'shelves')!.default);
      expect(shelves(r.panels) - shelves(drawn.panels), id).toBe(added);
      expect(pins(r) - pins(drawn), id).toBe(4 * added);
    }
  });
});

describe('CYBER 4.0.0 (founder 2026-12-21, bazis-param-v6): the interior', () => {
  const options = (t: Template, key: string) => {
    const p = t.parameters.find((x) => x.key === key)!;
    return (p.customerValues ?? p.options) as unknown[];
  };
  const inner = (t: Template) => t.parameters.filter((p) => p.uiStep === 'interior');
  /** every combination of the "Ichki" choices */
  const combos = (t: Template): Record<string, unknown>[] =>
    inner(t).reduce<Record<string, unknown>[]>(
      (acc, p) => acc.flatMap((c) => options(t, p.key).map((v) => ({ ...c, [p.key]: v }))),
      [{}],
    );

  it('the garderobs choose each compartment’s fill, the others the shelves of a zone', () => {
    const keys = (id: string) => inner(cur(id)).map((p) => p.key);
    expect(keys('cyber-wardrobe')).toEqual(['shelves', 'interior1', 'interior2']);
    expect(keys('cyber-wardrobe-small')).toEqual(['shelves', 'interior1', 'interior2']);
    expect(options(cur('cyber-wardrobe-small'), 'interior1')).toEqual(['long_hang', 'shelves']);
    expect(keys('cyber-office')).toEqual(['shelvesClosed', 'shelvesOpen']);
    expect(keys('cyber-office-small')).toEqual(['shelvesClosed']);
    expect(keys('cyber-combined')).toEqual(['shelvesClosed']);
    for (const id of IDS) for (const p of inner(cur(id))) expect(p.unconfirmed, p.key).toBe(true);
  });

  it.each(IDS)('%s: every interior at the smallest and the largest size builds', (id) => {
    const t = cur(id);
    const values = (key: string) => options(t, key) as number[];
    for (const size of [
      { width: values('width')[0], height: values('height')[0], depth: values('depth')[0] },
      {
        width: values('width').at(-1),
        height: values('height').at(-1),
        depth: values('depth').at(-1),
      },
    ])
      for (const c of combos(t)) {
        const r = generate(t, { ...defaultParams(t), ...size, ...c });
        const at = `${id} ${JSON.stringify({ ...size, ...c })}`;
        expect(
          r.issues.filter((i) => i.severity === 'error'),
          at,
        ).toEqual([]);
        const y = (p: Panel) => p.position[1]!;
        const h = r.dimensions!.heightMm;
        for (const p of r.panels.filter((q) => q.role === 'shelf')) {
          expect(y(p) > 30 && y(p) < h, `${at} ${p.id}`).toBe(true);
          expect(p.lengthMm > 100 && p.widthMm > 100, `${at} ${p.id}`).toBe(true);
        }
      }
  });

  it('the office: the count behind the doors and in the open part, per column', () => {
    const t = cur('cyber-office');
    const shelves = (c: Record<string, unknown>) =>
      generate(t, { ...defaultParams(t), ...c }).panels.filter((p) => p.role === 'shelf');
    const drawn = shelves({});
    // behind the doors one full-width shelf drawn; 2 -> one more; open part: 2 + 2 drawn -> 3 + 3
    expect(shelves({ shelvesClosed: 2 }).length - drawn.length).toBe(1);
    expect(shelves({ shelvesClosed: 0 }).length - drawn.length).toBe(-1);
    expect(shelves({ shelvesOpen: 3 }).length - drawn.length).toBe(2);
    // the drawn counts keep the drawing
    expect(shelves({ shelvesClosed: 1, shelvesOpen: 2 })).toEqual(drawn);
  });

  it('a garderob compartment turned to hanging gets a hat shelf and a hanger', () => {
    const t = cur('cyber-wardrobe-small');
    const r = generate(t, { ...defaultParams(t), interior2: 'long_hang' });
    const hw = Object.fromEntries((r.hardware ?? []).map((h) => [h.ref, h.qty]));
    expect(hw.hanger_pullout_350).toBe(2);
    expect(r.panels.some((p) => p.id === 'c2-shelf-hat')).toBe(true);
  });
});

describe('CYBER 5.0.0 (founder 2026-12-26): the shelves share the height evenly at every size', () => {
  const heights = (t: Template) => t.parameters.find((p) => p.key === 'height')!.customerValues!;
  /** the clear heights between the boards of one column, bottom to top */
  const rows = (panels: Panel[], x: number) => {
    const boards = panels
      .filter(
        (p) =>
          ['bottom', 'shelf', 'top'].includes(p.role) &&
          Math.abs(p.position[0]! - x) < p.lengthMm / 2,
      )
      .sort((a, b) => a.position[1]! - b.position[1]!);
    return boards.slice(1).map((p, i) => p.position[1]! - boards[i]!.position[1]! - p.thicknessMm);
  };
  const spread = (list: number[]) => Math.max(...list) - Math.min(...list);

  it('the office: the open part’s rows stay equal for every count', () => {
    const t = cur('cyber-office');
    for (const height of heights(t))
      for (const shelvesOpen of [1, 2, 3]) {
        const { panels } = generate(t, { ...defaultParams(t), height, shelvesOpen });
        // the left column: two rows behind the doors, the open rows, the top niche
        const open = rows(panels, 100).slice(2, -1);
        expect(open).toHaveLength(shelvesOpen + 1);
        expect(spread(open), `${height} ${shelvesOpen}`).toBeLessThanOrEqual(1.01);
      }
  });

  it.each(['cyber-office-small', 'cyber-combined'])(
    '%s: three equal rows as drawn, the doors end at the same shelf',
    (id) => {
      const t = cur(id);
      const drawnGap = 5; // the door's top over the middle of the shelf it closes on
      for (const height of heights(t)) {
        const { panels } = generate(t, { ...defaultParams(t), height });
        for (const x of id === 'cyber-combined' ? [100, 600, 1100] : [100]) {
          const three = rows(panels, x);
          expect(three).toHaveLength(3);
          expect(spread(three), `${height} at ${x}`).toBeLessThanOrEqual(3);
        }
        const shelf = panels.find((p) => p.id === 'shelf-2')!;
        for (const d of doors(panels)) {
          expect(d.position[1]! + d.widthMm / 2 - shelf.position[1]!).toBeCloseTo(drawnGap, 3);
          // whole millimetres on the saw
          expect(d.widthMm).toBe(Math.round(d.widthMm));
        }
      }
    },
  );
});
