// @vitest-environment node
import type { SharedModel } from '../src/share/sharedModel';
import { NOT_FOUND_HTML } from './notFoundPage';
import {
  FAMILY_MODELS,
  PRODUCT_TEMPLATES,
  computeBom,
  defaultParams,
  generate,
  hardwareV1,
  type Params,
} from '@dafna/engine';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs build script without type declarations
import { pictogramModule } from '../scripts/build-pictograms.mjs';
import { assemblyPath, assemblyToken, handleAssembly, modelUrl } from './assemblyLink';
import {
  assemblyParts,
  assemblySteps,
  buildAssemblyPdf,
  doorHinges,
  hardwareLabel,
  pictogramOf,
} from './assemblyPdf';
import { PICTOGRAMS } from './pdfPictograms';
import { MemoryLeadStore } from './memory';
import type { LeadRecord } from './types';

const lead = (templateId: string, over: Partial<LeadRecord> = {}): LeadRecord => ({
  id: 'DFN-261113-AB12',
  createdAt: '2026-11-13 17:00:00',
  status: 'Yangi',
  firstName: 'Aziz',
  lastName: '',
  phone: '+998901234567',
  sizeMm: '',
  corpus: '',
  door: '',
  sections: '',
  doors: '',
  kiosk: '',
  lang: 'uz',
  telegram: 'sent',
  managerNote: '',
  paramsJson: JSON.stringify(defaultParams(PRODUCT_TEMPLATES[templateId]!)),
  schemaVersion: '',
  templateVersion: '',
  engineVersion: '',
  idempotencyKey: 'k'.repeat(20),
  telegramAttempts: 1,
  product: '',
  templateId,
  orderId: '',
  orderItem: '',
  quantity: 1,
  manager: '',
  assignee: '',
  price: null,
  priceList: '',
  edited: '',
  original: '',
  request: '',
  goods: '',
  ...over,
});

describe('D-12 assembly instructions', () => {
  it.each(['wardrobe', 'pedestal', 'desk'])('%s: every board goes in exactly one step', (id) => {
    const tpl = PRODUCT_TEMPLATES[id]!;
    const params = defaultParams(tpl);
    const r = generate(tpl, params);
    const steps = assemblySteps(tpl, params, r);
    const placed = steps.flatMap((s) => s.panels.map((p) => p.id));
    expect(placed.sort()).toEqual(r.panels.map((p) => p.id).sort());
    expect(steps[0]!.base).toBe(true);
    expect(steps.slice(1).every((s) => !s.base)).toBe(true);
  });

  it('wardrobe order: carcass before shelves, doors last; hinges counted on the door step', () => {
    const tpl = PRODUCT_TEMPLATES.wardrobe!;
    const params = defaultParams(tpl);
    const steps = assemblySteps(tpl, params, generate(tpl, params));
    const keys = steps.map((s) => s.key);
    expect(keys.indexOf('sides')).toBeLessThan(keys.indexOf('shelves'));
    expect(keys.at(-1)).toBe('doors');
    // D-28: Samet Master for inset leaves, with its mounting plate
    expect(steps.at(-1)!.hardware).toEqual(
      expect.arrayContaining(['hinge_samet_master_18', 'plate_samet_5']),
    );
  });

  it.each(['uz', 'ru'] as const)('a valid PDF in %s', async (lang) => {
    const tpl = PRODUCT_TEMPLATES.pedestal!;
    const params = defaultParams(tpl);
    const pdf = await buildAssemblyPdf({
      id: 'DFN-261113-AB12',
      lang,
      template: tpl,
      params,
      result: generate(tpl, params),
    });
    expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe('%PDF-');
  });
});

/** D-57: a two-carcass wardrobe, as stored (template 0.16.0 fixture) */
const W2000: Params = {
  ...defaultParams(PRODUCT_TEMPLATES.wardrobe!),
  width: 2000,
  carcasses: '2',
  hingeBrand: 'samet',
};
const PRODUCTS: [string, string, Params][] = [
  ['wardrobe', 'wardrobe', defaultParams(PRODUCT_TEMPLATES.wardrobe!)],
  ['wardrobe 2000 (two carcasses)', 'wardrobe', W2000],
  ['pedestal', 'pedestal', defaultParams(PRODUCT_TEMPLATES.pedestal!)],
  ['desk', 'desk', defaultParams(PRODUCT_TEMPLATES.desk!)],
];

describe('D-57 assembly instructions are never wrong', () => {
  it('every catalogue item has a name a customer reads (never its id), in both languages', () => {
    for (const lang of ['uz', 'ru'] as const)
      for (const item of hardwareV1.items) {
        const label = hardwareLabel(item.id, lang);
        expect(label).not.toBe(item.id);
        expect(label).not.toMatch(/_/);
      }
    expect(hardwareLabel('hinge_samet_master_18', 'uz')).toBe('Petlya Samet Master 18 mm');
    expect(hardwareLabel('plate_samet_5', 'ru')).toBe('Монтажная планка Samet 5 mm');
    expect(hardwareLabel('slide_samet_so_ball', 'uz')).toBe("Yo'naltiruvchi Camet SO Class");
  });

  it.each(PRODUCTS)('%s: the steps bring exactly the BOM hardware, each item once', (_, id, p) => {
    const tpl = PRODUCT_TEMPLATES[id]!;
    const r = generate(tpl, p);
    const steps = assemblySteps(tpl, p, r);
    const bom = computeBom(tpl, p, r)
      .filter((b) => b.kind === 'hardware')
      .map((b) => b.ref)
      .sort();
    const inSteps = steps.flatMap((s) => s.hardware).filter((h) => h !== 'foot');
    expect([...inSteps].sort()).toEqual(bom);
    // every board in exactly one step
    expect(
      steps
        .flatMap((s) => s.panels.map((x) => x.id))
        .sort()
        .join(),
    ).toBe(
      r.panels
        .map((x) => x.id)
        .sort()
        .join(),
    );
  });

  it.each(PRODUCTS)('%s: the parts cover every cut board once', (_, id, p) => {
    const r = generate(PRODUCT_TEMPLATES[id]!, p);
    const ids = assemblyParts(r).flatMap((x) => x.panelIds);
    expect(ids.sort()).toEqual(
      r.panels
        .filter((x) => x.role !== 'frame')
        .map((x) => x.id)
        .sort(),
    );
  });

  it.each(PRODUCTS.filter(([, id]) => id === 'wardrobe'))(
    '%s: each door says its hinge; together they are the BOM hinges and plates',
    (_, id, p) => {
      const tpl = PRODUCT_TEMPLATES[id]!;
      const r = generate(tpl, p);
      const doors = doorHinges(p, r);
      expect(doors.length).toBe(r.panels.filter((x) => x.role === 'door').length);
      const bom = new Map(
        computeBom(tpl, p, r)
          .filter((b) => b.kind === 'hardware')
          .map((b) => [b.ref, b.qty]),
      );
      const sum = new Map<string, number>();
      for (const d of doors) {
        sum.set(d.hinge, (sum.get(d.hinge) ?? 0) + d.count);
        if (d.plate) sum.set(d.plate, (sum.get(d.plate) ?? 0) + d.count);
      }
      for (const [ref, n] of sum) expect([ref, n]).toEqual([ref, bom.get(ref)]);
      // left to right, each with its side
      const xs = doors.map((d) => d.panel.position[0]);
      expect(xs).toEqual([...xs].sort((a, b) => a - b));
      expect(doors.every((d) => d.side === 'left' || d.side === 'right')).toBe(true);
    },
  );

  it("the desk's glued layers are one part each; the wardrobe is lettered in the order it is built", () => {
    const desk = generate(PRODUCT_TEMPLATES.desk!, defaultParams(PRODUCT_TEMPLATES.desk!));
    const parts = assemblyParts(desk);
    expect(
      parts
        .map((x) => [x.role, x.layers, x.count])
        .sort((a, b) => String(a).localeCompare(String(b))),
    ).toEqual([
      ['leg', 2, 2],
      ['modesty', 3, 1],
      ['worktop', 2, 1],
    ]);
    const tpl = PRODUCT_TEMPLATES.wardrobe!;
    const p = defaultParams(tpl);
    const r = generate(tpl, p);
    const steps = assemblySteps(tpl, p, r);
    const rank = new Map<string, number>();
    steps.forEach((s, i) => s.panels.forEach((x) => rank.set(x.id, i)));
    const lettered = assemblyParts(r, (pid) => rank.get(pid) ?? 99);
    expect(lettered[0]).toMatchObject({ letter: 'A', role: 'bottom' });
    expect(lettered.at(-1)!.role).toBe('door');
  });

  it('a drawer is built (box, then the bottom into its grooves from the back), then put in on its slides', () => {
    const tpl = PRODUCT_TEMPLATES.pedestal!;
    const p = defaultParams(tpl);
    const steps = assemblySteps(tpl, p, generate(tpl, p));
    const keys = steps.map((s) => s.key);
    expect(keys.slice(keys.indexOf('drawerBox'), keys.indexOf('drawerBox') + 3)).toEqual([
      'drawerBox',
      'drawerBottom',
      'drawersIn',
    ]);
    expect(steps.find((s) => s.key === 'drawerBottom')!.tipKey).toBe('drawerBottomTip');
    const slides = steps.find((s) => s.key === 'drawersIn')!.hardware;
    expect(slides.length).toBeGreaterThan(0);
    expect(
      slides.every((h) => hardwareV1.items.find((i) => i.id === h)?.kind.startsWith('slide')),
    ).toBe(true);
  });

  it('two carcasses are joined once both are closed; the feet are listed', () => {
    const tpl = PRODUCT_TEMPLATES.wardrobe!;
    const steps = assemblySteps(tpl, W2000, generate(tpl, W2000));
    const keys = steps.map((s) => s.key);
    expect(keys.indexOf('join')).toBe(keys.indexOf('back') + 1);
    expect(steps[0]!.hardware).toContain('foot');
  });

  it.each(PRODUCTS)('%s: a PDF in both languages', async (_, id, p) => {
    const tpl = PRODUCT_TEMPLATES[id]!;
    for (const lang of ['uz', 'ru'] as const) {
      const pdf = await buildAssemblyPdf({
        id: 'DFN-261130-AB12',
        lang,
        template: tpl,
        params: p,
        result: generate(tpl, p),
      });
      expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe('%PDF-');
    }
  });
});

describe('D-64 the hardware pictograms (Figma "Piktogrammalar")', () => {
  it('server/pdfPictograms.ts is the SVGs as exported (run: node scripts/build-pictograms.mjs)', async () => {
    const committed = readFileSync(join(__dirname, 'pdfPictograms.ts'), 'utf8').replace(
      /\r\n/g,
      '\n',
    );
    expect(committed === ((await pictogramModule()) as string)).toBe(true);
    expect(Object.keys(PICTOGRAMS)).toHaveLength(14);
  });

  it('every catalogue item has its icon, except the lift frame and the sliding-door profiles', () => {
    const none = hardwareV1.items
      .filter((i) => pictogramOf(i.id) === null)
      .map((i) => i.kind)
      .sort();
    expect([...new Set(none)]).toEqual(['lift_frame', 'sliding']);
    expect(pictogramOf('foot')).toBe('foot');
    expect(pictogramOf('screw_confirmat_6_2x50')).toBe('confirmat');
    expect(pictogramOf('screw_4x16')).toBe('screw');
    expect(pictogramOf('conn_mesan_dowel_m6')).toBe('wall_plug');
    expect(pictogramOf('hinge_samet_master_18')).toBe('hinge');
    expect(pictogramOf('slide_samet_smart')).toBe('slide');
    // ADR-025: the MODEST items take the designer's other icons
    expect(pictogramOf('foot_bingo_20')).toBe('foot');
    expect(pictogramOf('glide_white_5')).toBe('foot');
    expect(pictogramOf('handle_rim_160')).toBe('handle');
    expect(pictogramOf('shelf_pin_kp003')).toBe('shelf_pin');
    expect(pictogramOf('dowel_wood_8x40')).toBe('dowel');
    expect(pictogramOf('hanger_pullout_350')).toBe('rail');
  });

  it("each product's hardware list gets an icon for every item", () => {
    for (const t of Object.values(PRODUCT_TEMPLATES)) {
      const p = defaultParams(t);
      const result = generate(t, p);
      for (const st of assemblySteps(t, p, result))
        for (const ref of st.hardware)
          if (ref !== 'desk_frame' && !ref.startsWith('lift_frame'))
            expect(pictogramOf(ref), `${t.templateId} ${ref}`).not.toBeNull();
    }
  });
});

describe('D-12 assembly link', () => {
  const secret = 'test-secret';

  it('the link carries a token that only the server can make', () => {
    const path = assemblyPath('DFN-261113-AB12', secret);
    expect(path).toBe(
      `/api/assembly?id=DFN-261113-AB12&t=${assemblyToken('DFN-261113-AB12', secret)}`,
    );
    expect(assemblyToken('DFN-261113-AB12', 'other')).not.toBe(
      assemblyToken('DFN-261113-AB12', secret),
    );
  });

  it('a valid link gets the PDF; a wrong token or an unknown ID gets 404', async () => {
    const store = new MemoryLeadStore();
    await store.append(lead('wardrobe', { lang: 'ru' }));
    const get = (path: string) => handleAssembly(new Request(`http://x${path}`), { store, secret });

    const ok = await get(assemblyPath('DFN-261113-AB12', secret));
    expect(ok.status).toBe(200);
    expect(ok.headers.get('content-type')).toBe('application/pdf');
    expect(new TextDecoder().decode(new Uint8Array(await ok.arrayBuffer()).slice(0, 5))).toBe(
      '%PDF-',
    );

    expect((await get('/api/assembly?id=DFN-261113-AB12&t=nope')).status).toBe(404);
    expect((await get(assemblyPath('DFN-261113-ZZ99', secret))).status).toBe(404);
    expect((await get('/api/assembly?id=../../etc&t=x')).status).toBe(404);
  });

  const collectionLead = (over: Partial<LeadRecord> = {}) =>
    lead('wardrobe', {
      templateId: 'modest-combined',
      paramsJson: JSON.stringify(
        defaultParams(FAMILY_MODELS.find((m) => m.templateId === 'modest-combined')!),
      ),
      ...over,
    });

  it('ADR-051: the 3D page gets the ordered product, nothing personal, by the same token', async () => {
    const store = new MemoryLeadStore();
    await store.append(collectionLead({ lang: 'ru' }));
    const link = new URL(modelUrl('DFN-261113-AB12', secret, 'https://example.test/'));
    expect(link.href.startsWith('https://example.test/3d?')).toBe(true);
    const get = (query: string) =>
      handleAssembly(new Request(`http://x/api/assembly?${query}&view=1`), { store, secret });
    const res = await get(link.searchParams.toString());
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const model = (await res.json()) as SharedModel;
    expect(Object.keys(model).sort()).toEqual(['lang', 'name', 'sizeMm', 'view']);
    expect(model.lang).toBe('ru');
    expect(model.view.result.panels.length).toBeGreaterThan(5);
    expect(model.view.fittings!.some((f) => f.kind === 'foot')).toBe(true);
    expect(model.view.result.issues).toEqual([]);
    const row = collectionLead();
    for (const personal of [row.firstName, row.phone])
      expect(JSON.stringify(model)).not.toContain(personal);
    expect((await get('id=DFN-261113-AB12&t=nope')).status).toBe(404);
  });

  it('ADR-034: a bad or unknown link gets the 404 page (html, uncached, no order data)', async () => {
    const store = new MemoryLeadStore();
    await store.append(lead('wardrobe', { lang: 'ru' }));
    const get = (path: string) => handleAssembly(new Request(`http://x${path}`), { store, secret });
    for (const path of [
      '/api/assembly?id=DFN-261113-AB12&t=nope',
      assemblyPath('DFN-261113-ZZ99', secret),
    ]) {
      const res = await get(path);
      expect(res.status).toBe(404);
      expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8');
      expect(res.headers.get('cache-control')).toBe('no-store');
      const body = await res.text();
      expect(body).toBe(NOT_FOUND_HTML);
      expect(body).not.toContain('DFN-');
    }
  });
});

describe('ADR-025 M-2: the assembly instructions of a collection model', () => {
  const modest = (id: string, size: string) => {
    const tpl = FAMILY_MODELS.find((m) => m.templateId === id)!;
    const p = { ...defaultParams(tpl), size };
    return { tpl, p, r: generate(tpl, p) };
  };

  it('every part of every MODEST size lands in a step (no "Qolgan detallar")', () => {
    for (const tpl of FAMILY_MODELS)
      for (const s of tpl.bazis!.sizes) {
        const { p, r } = modest(tpl.templateId, s.id);
        const steps = assemblySteps(tpl, p, r);
        expect(
          steps.map((x) => x.key),
          `${tpl.templateId} ${s.id}`,
        ).not.toContain('rest');
        expect(steps.flatMap((x) => x.panels).length).toBe(r.panels.length);
      }
  });

  it("the hinges are the file's: Samet Master 18 mm on the inset doors, 0 mm on the pedestal's", () => {
    const office = modest('modest-office', '720x1800x350');
    expect(doorHinges(office.p, office.r).map((d) => [d.hinge, d.count, d.side])).toEqual([
      ['hinge_samet_master_18', 4, 'left'],
      ['hinge_samet_master_18', 4, 'right'],
    ]);
    const ped = modest('modest-pedestal-2', '400x520x450');
    expect(doorHinges(ped.p, ped.r).map((d) => [d.hinge, d.plate, d.count, d.side])).toEqual([
      ['hinge_samet_master_0', 'plate_samet_5', 2, 'right'],
    ]);
  });

  it('the feet go with the base, the hanger with the shelves, the handles with the fronts', () => {
    const w = modest('modest-wardrobe', '550x1800x400');
    const byStep = Object.fromEntries(
      assemblySteps(w.tpl, w.p, w.r).map((s) => [s.key, s.hardware]),
    );
    expect(byStep.base).toEqual(['foot_bingo_20']);
    expect(byStep.shelves).toEqual(['hanger_pullout_350']);
    expect(byStep.doors).toEqual(['hinge_samet_master_18', 'plate_samet_5', 'handle_rim_160']);
    const desk = modest('modest-workdesk-2', '1200x750x600');
    const deskSteps = assemblySteps(desk.tpl, desk.p, desk.r);
    expect(deskSteps[0]).toMatchObject({ key: 'legs', hardware: ['glide_white_5'] });
    expect(deskSteps.at(-1)?.key).toBe('worktop');
    expect(hardwareLabel('handle_rim_160', 'ru')).toBe('Ручка «Рим» 160 мм');
  });
});
