// @vitest-environment node
import {
  FAMILY_MODELS,
  EMPTY_EXTENSION,
  applyCatalogExtension,
  defaultParams,
  wardrobeTemplate as W,
  type CatalogExtension,
} from '@dafna/engine';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CachedCatalog,
  MemoryCatalogStore,
  catalogToRows,
  handleCatalog,
  mergeCatalog,
  rowsToCatalog,
} from './catalog';
import { priceListToRows, rowsToPriceList } from './priceSheet';
import {
  CachedPrices,
  MemoryPriceStore,
  handleManager,
  handleQuote,
  parsePriceList,
} from './prices';
import { RateLimiter } from './rateLimit';
import { headerAuth } from './testAuth';

afterEach(() => applyCatalogExtension(EMPTY_EXTENSION));

const board = {
  kind: 'ldsp',
  name: 'Дуб Гладстоун табак',
  code: 'EGGER H3157 ST12',
  thicknessMm: 18,
  colorHex: '#8A6A4A',
  group: 'wood',
  usage: ['corpus', 'door'],
  visible: true,
};
const hinge = { kind: 'hinge', brand: 'Blum', model: 'Clip Top', softClose: true, visible: true };

function merged(saved: CatalogExtension, incoming: unknown): CatalogExtension {
  const r = mergeCatalog(saved, incoming);
  if (!r.ok) throw new Error(`refused: ${r.field}`);
  return r.ext;
}

describe('D-20 catalog: append-only, construction fields locked', () => {
  it('new entries get ids and a brand key; colours are stored lower case', () => {
    const ext = merged(EMPTY_EXTENSION, { materials: [board], hardware: [hinge] });
    expect(ext.materials[0]).toMatchObject({ id: 'x_m1', colorHex: '#8a6a4a', thicknessMm: 18 });
    expect(ext.hardware[0]).toMatchObject({ id: 'x_h1', brandKey: 'x_blum_clip_top' });
  });

  it('a saved entry keeps kind, thickness, usage; name, colour and visibility may change', () => {
    const first = merged(EMPTY_EXTENSION, { materials: [board], hardware: [hinge] });
    const second = merged(first, {
      materials: [
        {
          ...first.materials[0],
          kind: 'mdf',
          thicknessMm: 25,
          usage: ['top'],
          name: 'Yangi nom',
          visible: false,
        },
      ],
      hardware: [{ ...first.hardware[0], kind: 'slide', brand: 'Blum', model: 'Clip Top 2' }],
    });
    expect(second.materials[0]).toMatchObject({
      id: 'x_m1',
      kind: 'ldsp',
      thicknessMm: 18,
      usage: ['corpus', 'door'],
      name: 'Yangi nom',
      visible: false,
    });
    expect(second.hardware[0]).toMatchObject({
      kind: 'hinge',
      brandKey: 'x_blum_clip_top',
      model: 'Clip Top 2',
    });
  });

  it('an entry left out is never deleted', () => {
    const first = merged(EMPTY_EXTENSION, { materials: [board], hardware: [hinge] });
    const second = merged(first, { materials: [], hardware: [] });
    expect(second).toEqual(first);
  });

  it('incomplete entries are refused with their place', () => {
    expect(mergeCatalog(EMPTY_EXTENSION, { materials: [{ ...board, name: '' }] })).toEqual({
      ok: false,
      field: 'materials.0',
    });
    expect(mergeCatalog(EMPTY_EXTENSION, { materials: [{ ...board, thicknessMm: 7 }] })).toEqual({
      ok: false,
      field: 'materials.0',
    });
    expect(mergeCatalog(EMPTY_EXTENSION, { materials: [{ ...board, usage: [] }] })).toEqual({
      ok: false,
      field: 'materials.0',
    });
    expect(mergeCatalog(EMPTY_EXTENSION, { hardware: [{ ...hinge, kind: 'screw' }] })).toEqual({
      ok: false,
      field: 'hardware.0',
    });
  });

  it('the "Katalog" tab rows round-trip', () => {
    const ext = merged(EMPTY_EXTENSION, { materials: [board], hardware: [hinge] });
    expect(rowsToCatalog(catalogToRows(ext))).toEqual(ext);
    expect(rowsToCatalog([])).toEqual(EMPTY_EXTENSION);
  });
});

describe('D-20 the kiosk path: manager saves, catalog and quote use it', () => {
  it('a board added on the manager page is priced by the server with its sheet price', async () => {
    const catalogStore = new MemoryCatalogStore();
    const catalog = new CachedCatalog(catalogStore, 0);
    const store = new MemoryPriceStore();
    const prices = new CachedPrices(store, 0);
    const deps = {
      store,
      prices,
      catalogStore,
      catalog,
      auth: headerAuth('9137'),
      limiter: new RateLimiter(100, 60_000),
      now: () => new Date('2026-11-23T09:05:00Z'),
    };
    const put = (body: unknown) =>
      handleManager(
        new Request('http://x/api/manager', {
          method: 'PUT',
          headers: { 'x-test-staff': '9137' },
          body: JSON.stringify(body),
        }),
        deps,
      );
    expect((await put({ catalog: { materials: [board], hardware: [] } })).status).toBe(200);
    // public catalog for the kiosk: the board, no prices
    const pub = (await (
      await handleCatalog(new Request('http://x/api/catalog'), catalog)
    ).json()) as {
      materials: { id: string }[];
    };
    expect(pub.materials.map((m) => m.id)).toEqual(['x_m1']);
    const list = {
      markupPct: 25,
      laborPerM2: 35000,
      edgePerM: 3500,
      boardSheets: { x_m1: { price: 1159200, lengthMm: 2800, widthMm: 2070 } },
      services: [{ name: 'Yetkazish', basis: 'product', products: ['wardrobe'], price: 150000 }],
      erpCodes: { x_m1: 'LD-0457' },
    };
    expect((await put({ list })).status).toBe(200);
    // a fresh instance: the extension comes from the store, not from memory
    applyCatalogExtension(EMPTY_EXTENSION);
    const quote = await handleQuote(
      new Request('http://x/api/quote', {
        method: 'POST',
        headers: { 'x-test-staff': '9137' },
        body: JSON.stringify({
          templateId: 'wardrobe',
          templateVersion: W.templateVersion,
          params: { ...defaultParams(W), corpusMaterial: 'x_m1' },
        }),
      }),
      { prices, catalog, auth: headerAuth('9137') },
    );
    expect(quote.status).toBe(200);
    const q = (await quote.json()) as {
      breakdown: {
        lines: { ref: string; unitPrice: number }[];
        services: { cost: number }[];
        missing: string[];
      };
    };
    // D-56: charged by the whole sheet - the unit is one sheet (its 1C sheet price)
    const boardLine = q.breakdown.lines.find((l) => l.ref === 'x_m1') as
      { unitPrice: number; sheets?: number; cost: number } | undefined;
    expect(boardLine?.unitPrice).toBe(1159200);
    expect(boardLine?.sheets).toBeGreaterThan(0);
    expect(boardLine?.cost).toBe(1159200 * boardLine!.sheets!);
    expect(q.breakdown.services.map((s) => s.cost)).toEqual([150000]);
    expect(q.breakdown.missing).toEqual([]);
    expect(store.saved?.list.erpCodes).toEqual({ x_m1: 'LD-0457' });
  });

  it('services and 1C codes round-trip through the "Narxlar" tab', () => {
    const parsed = parsePriceList(
      {
        markupPct: 25,
        laborPerM2: 1,
        edgePerM: 1,
        services: [
          { name: 'Kesish', basis: 'm2', products: [], price: 9000 },
          { name: 'Kafolat', basis: 'pct', products: ['desk', 'wardrobe'], price: 7.5 },
        ],
        erpCodes: { ldsp_white_16: ' LD-1 ', hinge_strax: '' },
        // D-32: the manager's group of a 1C kind
        erpKindGroups: { 'b7e7d14a-0000-0000-0000-000000000000': 'other' },
      },
      'live-x',
    );
    if (!parsed.ok) throw new Error(parsed.field);
    expect(parsed.list.erpCodes).toEqual({ ldsp_white_16: 'LD-1' });
    const back = rowsToPriceList(priceListToRows(parsed.list, 'x'));
    expect(back?.list.services).toEqual(parsed.list.services);
    // a % keeps its decimal, so'm are whole
    expect(back?.list.services?.map((s) => s.price)).toEqual([9000, 7.5]);
    expect(back?.list.erpCodes).toEqual(parsed.list.erpCodes);
    expect(back?.list.erpKindGroups).toEqual({ 'b7e7d14a-0000-0000-0000-000000000000': 'other' });
  });

  it('a service of more than 100 % or without a name is refused', () => {
    const base = { markupPct: 25, laborPerM2: 1, edgePerM: 1 };
    expect(
      parsePriceList(
        { ...base, services: [{ name: 'x', basis: 'pct', products: [], price: 150 }] },
        'v',
      ),
    ).toEqual({ ok: false, field: 'services.0' });
    expect(
      parsePriceList(
        { ...base, services: [{ name: ' ', basis: 'm2', products: [], price: 1 }] },
        'v',
      ),
    ).toEqual({ ok: false, field: 'services.0' });
  });
});

describe('D-31 an entry taken from 1C', () => {
  it('its 1C article and price come back as a link to the new id (not kept in the catalog)', () => {
    const r = mergeCatalog(EMPTY_EXTENSION, {
      materials: [
        {
          ...board,
          erpArticle: 'H1362 ST12',
          erpPrice: 756400,
          erpSheet: { lengthMm: 2800, widthMm: 2070 },
        },
      ],
      hardware: [{ ...hinge, erpArticle: '10100432Y', erpPrice: 11599 }],
    });
    if (!r.ok) throw new Error(r.field);
    const m = r.ext.materials[0]!;
    expect(r.links).toEqual([
      {
        id: m.id,
        kind: 'material',
        article: 'H1362 ST12',
        price: 756400,
        sheet: { lengthMm: 2800, widthMm: 2070 },
      },
      { id: r.ext.hardware[0]!.id, kind: 'hardware', article: '10100432Y', price: 11599 },
    ]);
    expect(JSON.stringify(r.ext)).not.toContain('erpArticle');
  });
});

describe('D-33 the customer text and photo of an added mechanism', () => {
  it('kept in the Katalog tab, changeable at any time; a photo must be an allowed URL', () => {
    const first = mergeCatalog(EMPTY_EXTENSION, {
      hardware: [
        {
          ...hinge,
          info: 'Germaniya, 110°',
          photoUrl: 'https://x.public.blob.vercel-storage.com/textures/hw_x_h1.jpg',
        },
      ],
    });
    if (!first.ok) throw new Error(first.field);
    const h = first.ext.hardware[0]!;
    expect([h.info, h.photoUrl?.endsWith('hw_x_h1.jpg')]).toEqual(['Germaniya, 110°', true]);
    const again = mergeCatalog(first.ext, {
      hardware: [{ ...h, info: 'yangi matn', photoUrl: '' }],
    });
    if (!again.ok) throw new Error(again.field);
    expect([again.ext.hardware[0]!.info, again.ext.hardware[0]!.photoUrl]).toEqual([
      'yangi matn',
      undefined,
    ]);
    expect(rowsToCatalog(catalogToRows(first.ext)).hardware[0]).toMatchObject({
      info: 'Germaniya, 110°',
    });
    expect(
      mergeCatalog(EMPTY_EXTENSION, { hardware: [{ ...hinge, photoUrl: 'javascript:alert(1)' }] })
        .ok,
    ).toBe(false);
  });
});

describe("founder 2026-12-01: a collection's lists in the catalogue", () => {
  const good = {
    MODEST: {
      decors: ['ldsp_kashemir_5981_16', 'egger_u727_st9_16'],
      sizes: { 'modest-office': { width: [600, 900] }, 'modest-pedestal-3': { drawers: [2, 3] } },
      hardware: { hinge_samet_master_18: 'hinge_samet_master_8' },
    },
  };

  it('kept as checked, written to the "Katalog" tab and read back the same', () => {
    const r = mergeCatalog(EMPTY_EXTENSION, { collections: good });
    expect(r.ok && r.ext.collections).toEqual(good);
    const ext = r.ok ? r.ext : EMPTY_EXTENSION;
    expect(rowsToCatalog(catalogToRows(ext)).collections).toEqual(good);
    // a save without collections keeps the stored ones
    const again = mergeCatalog(ext, { materials: [] });
    expect(again.ok && again.ext.collections).toEqual(good);
  });

  it('every size / count of every model can be set; more than 12 values are refused', () => {
    const sizes = (family: string) =>
      Object.fromEntries(
        FAMILY_MODELS.filter((m) => m.bazis!.family === family).map((m) => [
          m.templateId,
          Object.fromEntries(
            m.parameters.filter((p) => p.customerValues).map((p) => [p.key, [p.max!]]),
          ),
        ]),
      );
    const families = [...new Set(FAMILY_MODELS.map((m) => m.bazis!.family))];
    const all = Object.fromEntries(families.map((f) => [f, { sizes: sizes(f) }]));
    expect(all.CYBER!.sizes['cyber-office']).toHaveProperty('shelvesOpen');
    const r = mergeCatalog(EMPTY_EXTENSION, { collections: all });
    expect(r.ok && rowsToCatalog(catalogToRows(r.ext)).collections).toEqual(all);
    const width = Array.from({ length: 13 }, (_, i) => 600 + 10 * i);
    expect(
      mergeCatalog(EMPTY_EXTENSION, {
        collections: { MODEST: { sizes: { 'modest-office': { width } } } },
      }).ok,
    ).toBe(false);
  });

  it('refused: an unknown collection, a 22 mm decor, a size beyond the range, a hinge as a slide', () => {
    const bad = (collections: unknown) => mergeCatalog(EMPTY_EXTENSION, { collections });
    expect(bad({ LESTER: { decors: ['ldsp_white_16'] } })).toEqual({
      ok: false,
      field: 'collections.LESTER',
    });
    expect(bad({ MODEST: { decors: ['ldsp_oak_sonoma_light_22'] } })).toEqual({
      ok: false,
      field: 'collections.MODEST.decors',
    });
    expect(bad({ MODEST: { sizes: { 'modest-office': { width: [600, 1050] } } } })).toEqual({
      ok: false,
      field: 'collections.MODEST.sizes.modest-office.width',
    });
    expect(bad({ MODEST: { sizes: { 'modest-office': { drawers: [2] } } } })).toEqual({
      ok: false,
      field: 'collections.MODEST.sizes.modest-office.drawers',
    });
    expect(bad({ MODEST: { hardware: { hinge_samet_master_18: 'slide_samet_so_soft' } } })).toEqual(
      { ok: false, field: 'collections.MODEST.hardware.hinge_samet_master_18' },
    );
    // feet are not swapped (only what the "Mexanizmlar" step shows)
    expect(bad({ MODEST: { hardware: { foot_bingo_20: 'glide_white_5' } } })).toEqual({
      ok: false,
      field: 'collections.MODEST.hardware.foot_bingo_20',
    });
  });
});

describe('ADR-045: a board taken from 1C straight into a collection', () => {
  const key = '115514ae-80f4-4095-9117-42bae0a43d76';
  const taken = { ...board, thicknessMm: 16, erpArticle: '5981 BS', erpKey: key, erpPrice: 329400 };

  it('the collection gets the id the board is given; the link keeps the exact 1C item', () => {
    const r = mergeCatalog(EMPTY_EXTENSION, {
      materials: [taken],
      collections: { MODEST: { decors: ['ldsp_white_16', `erp:${key}`] } },
    });
    if (!r.ok) throw new Error(r.field);
    const id = r.ext.materials[0]!.id;
    expect(r.ext.collections!.MODEST!.decors).toEqual(['ldsp_white_16', id]);
    expect(r.links[0]).toMatchObject({ id, article: '5981 BS', key, price: 329400 });
  });

  it('a 1C key without its board is refused', () => {
    expect(
      mergeCatalog(EMPTY_EXTENSION, { collections: { MODEST: { decors: [`erp:${key}`] } } }),
    ).toEqual({ ok: false, field: 'collections.MODEST.decors' });
  });
});

describe('founder 2026-12-30: taken off the list, a photo for a built-in fitting', () => {
  const url = 'https://x.public.blob.vercel-storage.com/textures/hw_x_h1.jpg';
  const saved = () => merged(EMPTY_EXTENSION, { materials: [board], hardware: [hinge] });

  it('both are kept in the "Katalog" tab; the entry itself stays', () => {
    const ext = merged(saved(), { offList: ['x_m1'], hardwarePhotos: { handle_rim_160: url } });
    expect(ext.offList).toEqual(['x_m1']);
    expect(ext.materials).toHaveLength(1);
    expect(ext.hardwarePhotos).toEqual({ handle_rim_160: url });
    expect(rowsToCatalog(catalogToRows(ext))).toEqual(ext);
    // a save that says nothing of them keeps them; back on the list
    expect(merged(ext, {}).offList).toEqual(['x_m1']);
    expect(merged(ext, { offList: [] }).offList).toBeUndefined();
  });

  it('what a collection offers is never off the list; an unknown id is dropped', () => {
    const ext = merged(saved(), {
      offList: ['ldsp_kashemir_5981_16', 'x_m9'],
      collections: { MODEST: { decors: ['ldsp_kashemir_5981_16'] } },
    });
    expect(ext.offList).toBeUndefined();
  });

  it('a photo only for a known fitting and from an allowed address', () => {
    for (const hardwarePhotos of [{ nothing: url }, { handle_rim_160: 'javascript:alert(1)' }])
      expect(mergeCatalog(EMPTY_EXTENSION, { hardwarePhotos }).ok).toBe(false);
  });
});
