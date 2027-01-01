// @vitest-environment node
import {
  EMPTY_EXTENSION,
  FAMILY_MODELS,
  applyCatalogExtension,
  collectionDecors,
  collectionHardware,
  allMaterials,
  currentTemplate,
  defaultParams,
  generate,
  priceListDemo,
  wardrobeTemplate,
  type CatalogExtension,
} from '@dafna/engine';
import { afterEach, describe, expect, it } from 'vitest';
import type { SubmitRequest } from '../src/lead/api';
import { goodsText, goodsWithoutMoney, readGoods } from '../src/lead/goods';
import { hardwareLabel } from './assemblyPdf';
import {
  CachedCatalog,
  MemoryCatalogStore,
  catalogToRows,
  handleCatalog,
  mergeCatalog,
  rowsToCatalog,
} from './catalog';
import { FakeNotifier, MemoryLeadStore } from './memory';
import { RateLimiter } from './rateLimit';
import { handleSubmit } from './submit';
import { modelHangers } from '../src/viewer/mechanisms';
import { telegramText } from './telegram';

/** ADR-058: what the staff add on "Tashqi tovarlar" */
afterEach(() => applyCatalogExtension(EMPTY_EXTENSION));

const PHOTO = 'https://abc.public.blob.vercel-storage.com/decors/x.jpg';
const foot = {
  kind: 'foot',
  brand: 'Mahalliy',
  model: 'Nojka 20 mm',
  softClose: false,
  photoUrl: PHOTO,
  newKey: 'foot1',
  erpPrice: 4_000,
};
const chair = { name: 'Ofis stuli CH-12', collections: ['MODEST'], photoUrl: PHOTO };
const board = {
  kind: 'ldsp',
  name: 'Xitoy yong‘oq',
  thicknessMm: 16,
  colorHex: '#aa8866',
  group: 'wood',
  usage: ['corpus'],
  newKey: 'board1',
  erpPrice: 300_000,
  erpSheet: { lengthMm: 2750, widthMm: 1830 },
};

const merged = (incoming: unknown, saved: CatalogExtension = EMPTY_EXTENSION) => {
  const r = mergeCatalog(saved, incoming);
  if (!r.ok) throw new Error(r.field);
  return r;
};
const modest = () => FAMILY_MODELS.find((m) => m.templateId === 'modest-office')!;

describe('ADR-058 fittings', () => {
  it('a foot typed by hand stands in the collection after one save, with its price and photo', () => {
    const r = merged({
      hardware: [foot],
      collections: { MODEST: { hardware: { foot_bingo_20: 'new:foot1' } } },
    });
    expect(r.links).toEqual([{ id: 'x_h1', kind: 'hardware', price: 4_000 }]);
    expect(r.ext.collections!.MODEST!.hardware).toEqual({ foot_bingo_20: 'x_h1' });
    // the sheet keeps all of it
    const back = rowsToCatalog(catalogToRows(r.ext));
    expect(back.hardware[0]).toMatchObject({ kind: 'foot', photoUrl: PHOTO });
    expect(back.collections).toEqual(r.ext.collections);
    applyCatalogExtension(back);
    const t = modest();
    const own = generate(t, defaultParams(t)).hardware!;
    const used = collectionHardware(t, own);
    expect(used.some((h) => h.ref === 'x_h1')).toBe(true);
    expect(used.some((h) => h.ref === 'foot_bingo_20')).toBe(false);
    expect(hardwareLabel('x_h1', 'uz')).toBe('Mahalliy Nojka 20 mm');
  });

  it('only a fitting of the same type, and only an added one, takes a drawn place', () => {
    const swap = (hardware: Record<string, string>) =>
      mergeCatalog(EMPTY_EXTENSION, { hardware: [foot], collections: { MODEST: { hardware } } });
    expect(swap({ handle_rim_160: 'new:foot1' })).toMatchObject({ ok: false });
    // the 5 mm glide is drawn for the desks
    expect(swap({ foot_bingo_20: 'glide_white_5' })).toMatchObject({ ok: false });
    expect(swap({ foot_bingo_20: 'new:foot1' })).toMatchObject({ ok: true });
  });

  it('attached fittings of any type are kept in the sheet; only an added one is attached', () => {
    const lock = { ...foot, kind: 'lock', newKey: 'q1' };
    const r = merged({
      hardware: [foot, lock],
      collections: { MODEST: { fittings: ['new:q1', 'new:foot1'] } },
      offList: ['x_h1'],
    });
    expect(r.ext.collections!.MODEST).toEqual({ fittings: ['x_h2', 'x_h1'] });
    // an attached one cannot leave the list
    expect(r.ext.offList).toBeUndefined();
    expect(rowsToCatalog(catalogToRows(r.ext)).collections).toEqual(r.ext.collections);
    expect(
      mergeCatalog(r.ext, { collections: { MODEST: { fittings: ['hinge_samet_master_0'] } } }),
    ).toMatchObject({ ok: false });
  });

  it('a hanger of a deeper wardrobe can be replaced; the masters see one hanger, not two', () => {
    const hanger = { ...foot, kind: 'hanger', model: 'Ilgich 400', newKey: 'v1' };
    const r = merged({
      hardware: [hanger, { ...foot, kind: 'lock', newKey: 'q1' }],
      collections: { MODEST: { hardware: { hanger_pullout_400: 'new:v1' } } },
    });
    applyCatalogExtension(r.ext);
    const t = FAMILY_MODELS.find((m) => m.templateId === 'modest-combined')!;
    const result = generate(t, { ...defaultParams(t), depth: 450 });
    const refs = collectionHardware(t, result.hardware!).map((h) => h.ref);
    expect(refs).toContain('x_h1');
    expect(refs).not.toContain('hanger_pullout_400');
    expect(modelHangers(result, t)[0]).toMatchObject({
      lengthMm: 400,
      added: { name: 'Mahalliy Ilgich 400', photoUrl: PHOTO },
    });
  });

  it('a handle never takes the place of a push latch', () => {
    const handle = { ...foot, kind: 'handle', newKey: 'h1' };
    const cyber = FAMILY_MODELS.filter((m) => m.bazis!.family === 'CYBER');
    const push = cyber
      .flatMap((m) => m.bazis!.sizes.flatMap((s) => s.hardware.map((h) => h.ref)))
      .find((ref) => ref.startsWith('push_'))!;
    expect(
      mergeCatalog(EMPTY_EXTENSION, {
        hardware: [handle],
        collections: { CYBER: { hardware: { [push]: 'new:h1' } } },
      }),
    ).toMatchObject({ ok: false });
  });
});

describe('ADR-058 a board and finished goods', () => {
  it('a board becomes a colour of the collection in the same save', () => {
    const own = collectionDecors(modest(), allMaterials);
    const r = merged({
      materials: [board],
      collections: { MODEST: { decors: [...own, 'new:board1'] } },
    });
    expect(r.links[0]).toMatchObject({ id: 'x_m1', kind: 'material', price: 300_000 });
    applyCatalogExtension(r.ext);
    expect(collectionDecors(modest(), allMaterials)).toEqual([...own, 'x_m1']);
  });

  it('goods are kept in the sheet, hidden and never deleted; a collection may come later', () => {
    const r = merged({ goods: [{ ...chair, erpPrice: 600_000 }] });
    expect(r.links).toEqual([{ id: 'x_g1', kind: 'goods', price: 600_000 }]);
    expect(rowsToCatalog(catalogToRows(r.ext)).goods).toEqual(r.ext.goods);
    expect(merged({ goods: [] }, r.ext).ext.goods).toHaveLength(1);
    const loose = merged({ goods: [{ ...chair, collections: [], markupPct: 40 }] });
    expect(loose.links).toEqual([{ id: 'x_g1', kind: 'goods', markupPct: 40 }]);
    expect(rowsToCatalog(catalogToRows(loose.ext)).goods![0]!.collections).toEqual([]);
  });

  const priceList = {
    ...priceListDemo,
    markupPct: 25,
    roundTo: 1000,
    hardware: { ...priceListDemo.hardware, x_g1: 600_000 },
  };
  const prices = { get: async () => ({ list: priceList }) };

  it('the site gets the final price only', async () => {
    const store = new MemoryCatalogStore();
    store.saved = merged({ goods: [chair, { ...chair, visible: false }] }).ext;
    const res = await handleCatalog(
      new Request('https://x.test/api/catalog'),
      new CachedCatalog(store),
      prices,
    );
    const text = await res.text();
    expect(JSON.parse(text).goodsPrices).toEqual({ x_g1: 750_000 });
    expect(text).not.toContain('600000');
    // its own % counts, and is not told
    const own = await handleCatalog(
      new Request('https://x.test/api/catalog'),
      new CachedCatalog(store),
      { get: async () => ({ list: { ...priceList, goodsMarkupPct: { x_g1: 37 } } }) },
    );
    const told = await own.text();
    expect(JSON.parse(told).goodsPrices).toEqual({ x_g1: 822_000 });
    expect(told).not.toContain('arkupPct');
  });

  it('an application keeps the goods with their sum, apart from the furniture price', async () => {
    applyCatalogExtension(merged({ goods: [chair] }).ext);
    const send = async (goods?: SubmitRequest['goods'] | unknown) => {
      const store = new MemoryLeadStore();
      const res = await handleSubmit(
        new Request('https://x.test/api/submit', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            idempotencyKey: '7f0c2a4e-1b2d-4c3e-9f8a-0123456789ab',
            params: defaultParams(currentTemplate('wardrobe') ?? wardrobeTemplate),
            contact: { firstName: 'Test', lastName: 'Sinov', phone: '901234567', consent: true },
            lang: 'uz',
            kioskId: 'test-1',
            goods,
          }),
        }),
        {
          store,
          notifier: new FakeNotifier(),
          now: () => new Date('2026-12-29T10:00:00Z'),
          ipLimiter: new RateLimiter(100, 60_000),
          kioskLimiter: new RateLimiter(100, 60_000),
          engineVersion: 'test',
          prices: prices as never,
        },
      );
      return { status: res.status, body: await res.json(), lead: store.rows[0] };
    };
    const without = await send();
    const r = await send([{ id: 'x_g1', quantity: 4 }]);
    expect(r.status).toBe(200);
    expect(r.lead!.goods).toBe("Ofis stuli CH-12 × 4 = 3 000 000 so'm");
    expect(r.lead!.price).toBe(without.lead!.price);
    expect(telegramText(r.lead!)).toContain('Ofis stuli CH-12');
    expect((await send([{ id: 'x_g9', quantity: 1 }])).status).toBe(400);
    expect((await send([{ id: 'x_g1', quantity: 0 }])).status).toBe(400);
  });

  it('the cell reads back; staff without money see no sum', () => {
    const lines = [
      { name: 'Stul × 2 komplekt', quantity: 3, sum: 1_500_000 },
      { name: 'Lampa', quantity: 1, sum: null },
    ];
    expect(readGoods(goodsText(lines))).toEqual(lines);
    expect(goodsWithoutMoney(goodsText(lines))).toBe('Stul × 2 komplekt × 3\nLampa × 1');
  });
});
