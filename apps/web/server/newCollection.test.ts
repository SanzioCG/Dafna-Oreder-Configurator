// @vitest-environment node
import { EMPTY_EXTENSION, applyCatalogExtension } from '@dafna/engine';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CachedCatalog,
  MemoryCatalogStore,
  catalogToRows,
  handleCatalog,
  mergeCatalog,
  rowsToCatalog,
} from './catalog';
import { seal, sealedFiles, unseal } from './files';
import { CachedPrices, MemoryPriceStore, handleManager, type ManagerDeps } from './prices';
import { RateLimiter } from './rateLimit';

/** ADR-057: a collection being prepared */
afterEach(() => applyCatalogExtension(EMPTY_EXTENSION));

const URL1 = 'https://abc.public.blob.vercel-storage.com/collections/file-1.bin';
const PHOTO = 'https://abc.public.blob.vercel-storage.com/textures/p.jpg';
const project = {
  name: 'NOVA',
  photos: [PHOTO],
  files: [{ name: 'shkaf, 1.b3d', url: URL1, sizeKb: 900 }],
  decors: ['ldsp_white_16'],
  hardware: ['foot_bingo_20'],
  closed: false,
};
const merged = (projects: unknown[], saved = EMPTY_EXTENSION) => {
  const r = mergeCatalog(saved, { projects });
  if (!r.ok) throw new Error(r.field);
  return r.ext;
};

describe('ADR-057 the project', () => {
  it('is kept in the sheet, never deleted, and never sent to the site', async () => {
    const ext = merged([project]);
    expect(ext.projects![0]).toMatchObject({ id: 'x_c1', ...project });
    expect(rowsToCatalog(catalogToRows(ext)).projects).toEqual(ext.projects);
    expect(merged([], ext).projects).toHaveLength(1);
    const store = new MemoryCatalogStore();
    store.saved = ext;
    const res = await handleCatalog(
      new Request('https://x.test/api/catalog'),
      new CachedCatalog(store),
    );
    expect(await res.text()).not.toContain('NOVA');
  });

  it('refuses a foreign address, an unknown board and no name', () => {
    for (const bad of [
      { files: [{ name: 'a.b3d', url: 'https://evil.example/a', sizeKb: 1 }] },
      { decors: ['nope'] },
      { name: ' ' },
    ])
      expect(mergeCatalog(EMPTY_EXTENSION, { projects: [{ ...project, ...bad }] })).toEqual({
        ok: false,
        field: 'projects.0',
      });
  });
});

describe('ADR-057 the files', () => {
  it('are unreadable in the store and open with the current or an older key only', () => {
    const body = new TextEncoder().encode('Bazis construction');
    const sealed = seal(body, 'old');
    expect(Buffer.from(sealed).toString('latin1')).not.toContain('Bazis');
    expect(Buffer.from(unseal(sealed, ['new', 'old'])!).toString()).toBe('Bazis construction');
    expect(unseal(sealed, ['new'])).toBeNull();
    sealed[sealed.length - 1]! ^= 1;
    expect(unseal(sealed, ['old'])).toBeNull();
  });

  it('go up and come back for the office only', async () => {
    const kept = new Map<string, ArrayBuffer>();
    const files = sealedFiles(
      async (_name, body) => {
        kept.set(URL1, body);
        return URL1;
      },
      ['key'],
      (async (url: string) => new Response(kept.get(url))) as unknown as typeof fetch,
    );
    const store = new MemoryPriceStore();
    const catalogStore = new MemoryCatalogStore();
    catalogStore.saved = merged([project]);
    const deps = (role: string | null): ManagerDeps => ({
      store,
      prices: new CachedPrices(store, 0),
      catalogStore,
      catalog: new CachedCatalog(catalogStore, 0),
      files,
      auth: async () => (role ? ({ login: 'a', name: 'A', role } as never) : null),
      limiter: new RateLimiter(100, 60_000),
      now: () => new Date('2026-12-30T00:00:00Z'),
    });
    const up = (name: string, role: string | null = 'assistant') =>
      handleManager(
        new Request('https://x.test/api/manager', {
          method: 'POST',
          headers: { 'x-file-name': encodeURIComponent(name) },
          body: 'Bazis construction',
        }),
        deps(role),
      );
    const down = (ref: string, role: string | null = 'assistant') =>
      handleManager(new Request(`https://x.test/api/manager?file=${ref}`), deps(role));
    expect(await (await up('Шкаф 1.b3d')).json()).toEqual({ ok: true, url: URL1 });
    expect(Buffer.from(kept.get(URL1)!).toString('latin1')).not.toContain('Bazis');
    expect(await (await down('x_c1.0')).text()).toBe('Bazis construction');
    expect((await up('virus.exe')).status).toBe(400);
    expect((await down('x_c1.7')).status).toBe(404);
    expect((await down('x_c1.0', null)).status).toBe(401);
    expect((await down('x_c1.0', 'operator')).status).toBe(403);
    expect((await up('a.b3d', 'operator')).status).toBe(403);
  });
});
