import { EMPTY_EXTENSION, FAMILY_MODELS, applyCatalogExtension } from '@dafna/engine';
import { afterEach, describe, expect, it } from 'vitest';
import { loadCatalog } from './catalogSource';

const answer = (body: unknown) => (async () => new Response(JSON.stringify(body))) as typeof fetch;

describe('loadCatalog', () => {
  afterEach(() => applyCatalogExtension(EMPTY_EXTENSION));

  it("the sizes the manager saved for a collection reach the customer's site", async () => {
    const collections = {
      TINARIO: { sizes: { 'tinario-desk-1': { width: [1380, 1500], depth: [680, 700] } } },
    };
    const ext = await loadCatalog(answer({ ...EMPTY_EXTENSION, collections }));
    expect(ext?.collections).toEqual(collections);

    applyCatalogExtension(ext!);
    const desk = FAMILY_MODELS.find((m) => m.templateId === 'tinario-desk-1')!;
    const values = (key: string) => desk.parameters.find((p) => p.key === key)!.customerValues;
    expect([values('width'), values('depth')]).toEqual([
      [1380, 1500],
      [680, 700],
    ]);
  });

  it('a catalog without collections still loads', async () => {
    const ext = await loadCatalog(answer({ materials: [], hardware: [] }));
    expect(ext).toEqual({ materials: [], hardware: [], textures: {} });
  });
});
