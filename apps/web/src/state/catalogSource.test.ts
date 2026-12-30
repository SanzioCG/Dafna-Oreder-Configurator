import {
  EMPTY_EXTENSION,
  FAMILY_MODELS,
  applyCatalogExtension,
  type CatalogExtension,
} from '@dafna/engine';
import { afterEach, describe, expect, it } from 'vitest';
import { loadCatalog, refreshCatalog } from './catalogSource';
import { optionsOf, startParams } from './models';

const desk = FAMILY_MODELS.find((m) => m.templateId === 'tinario-desk-1')!;
/**
 * the manager's catalogue as GET /api/catalog answers it; Required: a new part of it must be named
 * here, and the site must take it (the preparation of a new collection is the office's own)
 */
const saved: Required<Omit<CatalogExtension, 'projects'>> = {
  materials: [],
  hardware: [],
  textures: { kronospan_k001_16: { url: '/x.jpg', widthMm: 1000, heightMm: 1000 } },
  collections: {
    TINARIO: { sizes: { 'tinario-desk-1': { width: [1380, 1500], depth: [680, 700] } } },
  },
  goods: [],
  offList: ['egger_u963_st9_16'],
  hardwarePhotos: { handle_rim_160: '/h.jpg' },
};
const answer = (body: unknown) => () => Promise.resolve(Response.json(body));

afterEach(() => applyCatalogExtension(EMPTY_EXTENSION));

describe('the catalogue saved on /manager reaches the site', () => {
  it('every part of it, the collections too (founder 2026-12-23: added sizes did not show)', async () => {
    const ext = await loadCatalog(answer(saved));
    expect(ext).toEqual({ ...saved, goodsPrices: {} });
    applyCatalogExtension(ext!);
    expect(optionsOf(desk, 'width')).toEqual([1380, 1500]);
    expect(optionsOf(desk, 'depth')).toEqual([680, 700]);
  });

  it('a broken answer leaves the built-in catalogue', async () => {
    expect(await loadCatalog(answer({ materials: 'x' }))).toBeNull();
    expect((await loadCatalog(answer({ ...saved, collections: null })))!.collections).toEqual({});
  });

  it('the standard size taken off the list: the model opens in the nearest one on sale', () => {
    expect(startParams(desk).width).toBe(1380);
    applyCatalogExtension({
      ...saved,
      collections: { TINARIO: { sizes: { 'tinario-desk-1': { width: [1200, 1500, 1600] } } } },
    });
    expect(startParams(desk)).toMatchObject({ width: 1500, depth: 680 });
  });
});

describe('an open page takes what the office saves later (founder 2026-12-23)', () => {
  it('applies a changed catalogue only, and none once the customer is choosing', async () => {
    expect(await refreshCatalog(answer(saved))).toBe(true);
    expect(optionsOf(desk, 'width')).toEqual([1380, 1500]);
    expect(await refreshCatalog(answer(saved))).toBe(false);

    const next = {
      ...saved,
      collections: { TINARIO: { sizes: { 'tinario-desk-1': { width: [1200] } } } },
    };
    expect(await refreshCatalog(answer(next), () => true)).toBe(false);
    expect(optionsOf(desk, 'width')).toEqual([1380, 1500]);
    expect(await refreshCatalog(answer(next))).toBe(true);
    expect(optionsOf(desk, 'width')).toEqual([1200]);
  });
});
