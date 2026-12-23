import { describe, expect, it } from 'vitest';
import {
  BAZIS_ARCHIVE,
  CATALOG_ARCHIVE,
  FAMILY_BOARDS,
  FAMILY_MODELS,
  PRODUCT_ARCHIVE,
  allMaterials,
  computeBom,
  computePrice,
  defaultParams,
  generate,
  getMaterial,
  hardwareV1,
  materialsV1_1,
  materialsV1_2,
  priceListDemo,
  regenerateApplication,
  type Panel,
  type Template,
} from '../src/index.js';
// ADR-025: applications stored by the bazis-model-v1 generator. NEVER regenerate these files to
// make a test pass: a diff means stored applications would no longer reproduce (ADR-011).
import modestWardrobe from './fixtures/applications/modest-wardrobe.1.0.0.550x1800x400.json' with { type: 'json' };
import modestPedestal3 from './fixtures/applications/modest-pedestal-3.1.0.0.default.json' with { type: 'json' };
import modestDesk from './fixtures/applications/modest-desk.1.0.0.800x750x465.json' with { type: 'json' };
// the parametric generators: bazis-param-v2 (3.0.0, frozen since 2026-12-04) and v3 (4.0.0)
import modestOffice3 from './fixtures/applications/modest-office.3.0.0.800x2000x450-5shelves.json' with { type: 'json' };
import modestWardrobe4 from './fixtures/applications/modest-wardrobe.4.0.0.1000x2200x600-post.json' with { type: 'json' };
import modestOfficeOpen4 from './fixtures/applications/modest-office-open.4.0.0.800x2200x400-post.json' with { type: 'json' };
import modestWorkdesk24 from './fixtures/applications/modest-workdesk-2.4.0.0.1400x850x700.json' with { type: 'json' };
// bazis-param-v4 (5.0.0): the post from 90 cm, inside behind the doors
import modestWardrobe5 from './fixtures/applications/modest-wardrobe.5.0.0.1000x2200x600-post-inside.json' with { type: 'json' };
// "Ichki" (founder 2026-12-05): the left compartment short clothes + shelves, the right one shelves
import modestWardrobe5Fills from './fixtures/applications/modest-wardrobe.5.0.0.1000x2200x600-short-hang-shelves.json' with { type: 'json' };

// founder 2026-12-01: the site's models are 2.0.0 (bazis-param-v1, test/bazisParam.test.ts); these
// tests keep checking the Bazis import itself, the archived 1.0.0 (bazis-model-v1)
// (MODEST's import; CYBER's is test/cyber.test.ts)
const V1_MODELS = FAMILY_MODELS.filter((m) => m.bazis!.family === 'MODEST').map(
  (m) => BAZIS_ARCHIVE[m.templateId]!['1.0.0']!,
);
const model = (id: string) => V1_MODELS.find((m) => m.templateId === id)!;
const gen = (t: Template, size: string) => generate(t, { ...defaultParams(t), size });

/** the box a panel fills, in product mm */
function box(p: Panel) {
  const [l, w, t] = [p.lengthMm, p.widthMm, p.thicknessMm];
  const ext = p.rotation[2] === 90 ? [t, l, w] : p.rotation[0] === 90 ? [l, w, t] : [l, t, w];
  return {
    min: p.position.map((c, i) => c - ext[i]! / 2),
    max: p.position.map((c, i) => c + ext[i]! / 2),
  };
}

const area = (panels: Panel[], material: string) =>
  Math.round(
    panels
      .filter((p) => p.material === material)
      .reduce((s, p) => s + (p.lengthMm * p.widthMm) / 1e6, 0) * 1e4,
  ) / 1e4;

/**
 * Board area per size, summed independently from the Bazis dumps before the import existed
 * (docs/production/bazis/MODEST/ANALIZ.md, section 4): the import keeps every part. The small
 * wardrobe's 2.3853 is its seven parts summed by hand (the analysis first missed a side).
 */
const BAZIS_AREAS: Record<string, Record<string, [number, number]>> = {
  'modest-desk': {
    '800x750x600': [1.5332, 0],
    '1000x750x600': [1.7232, 0],
    '1200x750x600': [1.9691, 0],
    '1400x750x600': [2.1691, 0],
    '800x750x465': [1.2284, 0],
    '1000x750x465': [1.3914, 0],
  },
  'modest-workdesk-1': { '1200x750x600': [2.354, 0.1007] },
  'modest-workdesk-2': { '1200x750x600': [3.1205, 0.1338] },
  'modest-pedestal-2': { '400x520x450': [1.3516, 0.1142] },
  'modest-pedestal-3': { '400x520x450': [1.3788, 0.3425] },
  'modest-wardrobe': { '550x1800x400': [3.0864, 0.9303], '550x1400x400': [2.3853, 0.7191] },
  'modest-office': { '720x1800x350': [3.754, 1.2397] },
  'modest-office-open': { '720x1400x350': [2.5555, 0.9589] },
  'modest-combined': { '800x1800x400': [4.2957, 1.381] },
};

describe("ADR-025: family models from Dafna's Bazis files", () => {
  it('MODEST: 9 models, 15 sizes, in the order the site shows them', () => {
    expect(V1_MODELS.map((m) => m.templateId)).toEqual([
      'modest-desk',
      'modest-workdesk-1',
      'modest-workdesk-2',
      'modest-pedestal-3',
      'modest-pedestal-2',
      'modest-wardrobe',
      'modest-office',
      'modest-office-open',
      'modest-combined',
    ]);
    expect(V1_MODELS.flatMap((m) => m.bazis!.sizes).length).toBe(15);
    for (const m of V1_MODELS) {
      expect(m.bazis!.family).toBe('MODEST');
      expect(m.generator).toBe('bazis-model-v1');
      expect(PRODUCT_ARCHIVE[m.templateId]?.[m.templateVersion]).toBe(m);
      // the size parameter offers exactly the drawn sizes (no sizes in between)
      const size = m.parameters.find((p) => p.key === 'size')!;
      expect(size.options).toEqual(m.bazis!.sizes.map((s) => s.id));
    }
    // + CYBER's five (2026-12-21) + the three electric desks (ADR-042)
    expect(Object.keys(BAZIS_ARCHIVE)).toHaveLength(17);
  });

  it('every size keeps every part of its file (areas as summed from the Bazis dumps)', () => {
    for (const [id, sizes] of Object.entries(BAZIS_AREAS)) {
      for (const [size, [boards, hdf]] of Object.entries(sizes)) {
        const r = gen(model(id), size);
        expect(
          r.issues.filter((i) => i.severity === 'error'),
          `${id} ${size}`,
        ).toEqual([]);
        const ldsp = [...new Set(r.panels.map((p) => p.material))].filter(
          (m) => m !== 'hdf_white_3',
        );
        expect(ldsp, `${id} ${size}: one board`).toHaveLength(1);
        expect(area(r.panels, ldsp[0]!), `${id} ${size}`).toBeCloseTo(boards, 3);
        expect(area(r.panels, 'hdf_white_3'), `${id} ${size}`).toBeCloseTo(hdf, 3);
      }
    }
  });

  it('boards as in the files: Kronospan #5981 for 12 sizes, UFA #01901 for the desk 80 / mini 80 and pedestal 2', () => {
    const ufa: string[] = [];
    for (const m of V1_MODELS)
      for (const s of m.bazis!.sizes)
        if (s.panels.some((p) => p.material === 'ldsp_kashemir_01901_16'))
          ufa.push(`${m.templateId} ${s.id}`);
    expect(ufa).toEqual([
      'modest-desk 800x750x600',
      'modest-desk 800x750x465',
      'modest-pedestal-2 400x520x450',
    ]);
    // founder 2026-12-01: and the decors the 2.0.0 models are offered in
    expect([...FAMILY_BOARDS].sort()).toEqual([
      'egger_h3710_st12_16',
      'egger_u963_st9_16',
      'hdf_white_3',
      // ADR-042: the electric desks' tops, 16 and (last) 19 mm
      'kronospan_k001_16',
      'kronospan_k002_16',
      'kronospan_k004_16',
      'kronospan_k015_16',
      'ldsp_kashemir_01901_16',
      'ldsp_kashemir_5981_16',
      'ldsp_oak_sonoma_16',
      // CYBER (2026-12-21): its smoky green fronts and white body
      'ldsp_smoky_green_c521_16',
      'ldsp_white_16',
      'ldsp_white_ufa_0100_16',
      'top_maple_champagne_19',
      'top_oak_wotan_19',
      'top_stone_grey_19',
      'top_walnut_carini_19',
    ]);
  });

  it('every part lies inside its size and has a known board and edge bands', () => {
    const bands = new Set([
      'pvc_kashemir_1_19',
      'pvc_kashemir_huali_1_19',
      'pvc_kashemir_huali_0_4_19',
    ]);
    for (const m of V1_MODELS)
      for (const s of m.bazis!.sizes) {
        const r = gen(m, s.id);
        expect(r.dimensions).toMatchObject({
          widthMm: s.widthMm,
          heightMm: s.heightMm,
          depthMm: s.depthMm,
        });
        const ids = r.panels.map((p) => p.id);
        expect(new Set(ids).size).toBe(ids.length);
        for (const p of r.panels) {
          const b = box(p);
          const dims = [s.widthMm, s.heightMm, s.depthMm];
          for (let i = 0; i < 3; i++) {
            expect(b.min[i]!, `${m.templateId} ${p.id}`).toBeGreaterThanOrEqual(-0.01);
            expect(b.max[i]!, `${m.templateId} ${p.id}`).toBeLessThanOrEqual(dims[i]! + 0.01);
          }
          expect(getMaterial(allMaterials, p.material), p.material).toBeDefined();
          expect(p.label, p.id).toBeTruthy();
          for (const e of Object.values(p.edges))
            if (e.bandId) expect(bands.has(e.bandId), e.bandId).toBe(true);
        }
      }
  });

  it('desk 80 x 60: legs banded front and back 1 mm, the floor edge 0.4 mm; the modesty panel only at its lower edge', () => {
    const r = gen(model('modest-desk'), '800x750x600');
    const leg = r.panels.find((p) => p.id === 'leg-left')!;
    expect([leg.lengthMm, leg.widthMm]).toEqual([729, 550]);
    expect(leg.edges.front.thicknessMm).toBe(1);
    expect(leg.edges.back.thicknessMm).toBe(1);
    // a side-plane board's left end is its lower end
    expect(leg.edges.left).toEqual({ bandId: 'pvc_kashemir_huali_0_4_19', thicknessMm: 0.4 });
    expect(leg.edges.right.bandId).toBeNull();
    const modesty = r.panels.find((p) => p.role === 'modesty')!;
    // a front-plane board's front edge is its lower edge
    expect(modesty.edges.front.thicknessMm).toBe(0.4);
    expect([
      modesty.edges.back.bandId,
      modesty.edges.left.bandId,
      modesty.edges.right.bandId,
    ]).toEqual([null, null, null]);
    // 224 mm from the back edge, under the top (Bazis: Z 224..240, Y 384..734)
    expect(box(modesty).min[2]).toBe(224);
    expect(box(modesty).max[1]).toBe(734);
  });

  it('doors: inset with Samet Master 18 mm, hinged where Bazis puts the hinges; pedestal doors overlay (0 mm)', () => {
    const ward = gen(model('modest-wardrobe'), '550x1800x400');
    expect(
      ward.panels.filter((p) => p.role === 'door').map((p) => [p.hingeSide, p.hingeMount]),
    ).toEqual([['left', 'inset']]);
    const office = gen(model('modest-office'), '720x1800x350');
    expect(office.panels.filter((p) => p.role === 'door').map((p) => p.hingeSide)).toEqual([
      'left',
      'right',
    ]);
    const ped = gen(model('modest-pedestal-2'), '400x520x450');
    expect(
      ped.panels.filter((p) => p.role === 'door').map((p) => [p.hingeSide, p.hingeMount]),
    ).toEqual([['right', 'full_overlay']]);
  });

  it('drawers: every front has its two sides, back and bottom', () => {
    for (const m of V1_MODELS)
      for (const s of m.bazis!.sizes) {
        const r = gen(m, s.id);
        for (const f of r.panels.filter((p) => p.role === 'drawer_front')) {
          const base = f.id.replace(/-front$/, '');
          for (const part of ['side-left', 'side-right', 'back', 'bottom'])
            expect(
              r.panels.some((p) => p.id === `${base}-${part}`),
              `${m.templateId} ${base}-${part}`,
            ).toBe(true);
        }
      }
  });

  it('the BOM takes the hardware from the file (Samet hinges and plates, Camet slides per drawer, feet, handles)', () => {
    const t = model('modest-wardrobe');
    const r = gen(t, '550x1800x400');
    const hw = Object.fromEntries(
      computeBom(t, defaultParams(t), r)
        .filter((l) => l.kind === 'hardware')
        .map((l) => [l.ref, l.qty]),
    );
    expect(hw).toEqual({
      foot_bingo_20: 4,
      handle_rim_160: 1,
      // founder 2026-12-01: the wardrobe gets the 350 mm hanger under its hat shelf
      hanger_pullout_350: 1,
      hinge_samet_master_18: 4,
      plate_samet_5: 4,
    });
    // D-28: the connectors stay the office's list - in the model's hardware, not in the price
    expect(r.hardware).toEqual(
      expect.arrayContaining([
        { ref: 'conn_samet_samfix_bolt', qty: 8 },
        { ref: 'conn_samet_samfix_cam', qty: 8 },
        { ref: 'screw_confirmat_6_2x50', qty: 8 },
      ]),
    );
    const ped = model('modest-pedestal-3');
    const pr = gen(ped, '400x520x450');
    const pedHw = computeBom(ped, defaultParams(ped), pr).filter((l) => l.kind === 'hardware');
    expect(pedHw.find((l) => l.ref === 'slide_samet_so_ball')).toMatchObject({
      qty: 3,
      unit: 'pair',
    });
    // founder 2026-12-01: the pedestal stands on its 20 mm feet, no castors
    expect(pedHw.find((l) => l.ref === 'foot_bingo_20')?.qty).toBe(4);
    expect(pedHw.some((l) => l.ref.startsWith('castor'))).toBe(false);
    // a production item (connector, screw, dowel, shelf pin) never reaches the price
    for (const l of pedHw)
      expect(hardwareV1.items.find((i) => i.id === l.ref)?.use, l.ref).not.toBe('production');
    for (const l of pedHw)
      expect(
        hardwareV1.items.some((i) => i.id === l.ref),
        l.ref,
      ).toBe(true);
  });

  it('every size prices with nothing missing in the demo list', () => {
    for (const m of V1_MODELS)
      for (const s of m.bazis!.sizes) {
        const r = gen(m, s.id);
        const price = computePrice(
          computeBom(m, defaultParams(m), r),
          materialsV1_2,
          priceListDemo,
          m.productType,
        );
        expect(price.missing, `${m.templateId} ${s.id}`).toEqual([]);
        expect(price.total).toBeGreaterThan(0);
      }
  });

  it('a size that is not one of the drawn ones is an error', () => {
    const r = generate(model('modest-desk'), { size: '1100x750x600', decor: 'kashemir' });
    expect(r.panels).toEqual([]);
    expect(r.issues.some((i) => i.severity === 'error')).toBe(true);
  });

  it('catalog 1.2.0 = 1.1.0 unchanged + the two Kashemir boards', () => {
    expect(materialsV1_2.materials.slice(0, materialsV1_1.materials.length)).toEqual(
      materialsV1_1.materials,
    );
    expect(materialsV1_2.materials.slice(materialsV1_1.materials.length).map((m) => m.id)).toEqual([
      'ldsp_kashemir_5981_16',
      'ldsp_kashemir_01901_16',
    ]);
    expect(CATALOG_ARCHIVE['1.2.0']).toBe(materialsV1_2);
  });

  it('ADR-029: every current model is the newest version in the archive (the very same object)', () => {
    const semver = (v: string) => v.split('.').map(Number);
    const newer = (a: string, b: string) => {
      const [x, y] = [semver(a), semver(b)];
      const i = x.findIndex((n, k) => n !== y[k]);
      return i >= 0 && x[i]! > y[i]!;
    };
    expect(FAMILY_MODELS).toHaveLength(Object.keys(BAZIS_ARCHIVE).length);
    for (const m of FAMILY_MODELS) {
      const versions = Object.keys(BAZIS_ARCHIVE[m.templateId]!);
      const newest = versions.reduce((a, b) => (newer(b, a) ? b : a));
      expect(m).toBe(BAZIS_ARCHIVE[m.templateId]![newest]);
    }
  });

  it.each([
    ['modest-wardrobe 550x1800x400', modestWardrobe],
    ['modest-pedestal-3 default', modestPedestal3],
    ['modest-desk mini 80', modestDesk],
    ['modest-office 3.0.0 80 x 200 x 45, five shelves', modestOffice3],
    ['modest-wardrobe 4.0.0 100 x 220 x 60 with the post, white', modestWardrobe4],
    ['modest-office-open 4.0.0 80 x 220 x 40 with the post', modestOfficeOpen4],
    ['modest-workdesk-2 4.0.0 140 x 85 x 70', modestWorkdesk24],
    ['modest-wardrobe 5.0.0 100 x 220 x 60, the post inside', modestWardrobe5],
    [
      'modest-wardrobe 5.0.0 100 x 220 x 60, short clothes + shelves | shelves',
      modestWardrobe5Fills,
    ],
  ])('a stored application regenerates exactly: %s', (_, fixture) => {
    const f = fixture as unknown as {
      templateId: string;
      templateVersion: string;
      params: Record<string, unknown>;
      expected: unknown;
    };
    const res = regenerateApplication(f.params, f.templateVersion, { templateId: f.templateId });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.draft).toEqual(f.expected);
  });

  it('the order draft names the board, the fronts and the back', () => {
    const res = regenerateApplication({ size: '550x1800x400', decor: 'kashemir' }, '1.0.0', {
      templateId: 'modest-wardrobe',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.draft.catalogVersion).toBe('1.2.0');
    expect(res.draft.materials.corpus?.id).toBe('ldsp_kashemir_5981_16');
    expect(res.draft.materials.doors?.id).toBe('ldsp_kashemir_5981_16');
    expect(res.draft.materials.back?.id).toBe('hdf_white_3');
  });
});
