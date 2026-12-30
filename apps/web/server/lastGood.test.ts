import { afterEach, describe, expect, it, vi } from 'vitest';
import { LastGood, STALE_MS } from './lastGood';
import { SheetTab } from './priceSheet';
import { generateKeyPairSync } from 'node:crypto';

afterEach(() => vi.restoreAllMocks());

describe('ADR-045 update 4: Google Sheets does not answer', () => {
  const setup = () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const s = { t: 0, reads: 0, down: false };
    const cache = new LastGood(
      async () => {
        s.reads++;
        await Promise.resolve();
        if (s.down) throw new Error('sheets GET: 503');
        return `v${s.reads}`;
      },
      60_000,
      () => s.t,
    );
    return { s, cache };
  };

  it('the last good value is given for an hour, then the failure', async () => {
    const { s, cache } = setup();
    expect(await cache.get()).toBe('v1');
    s.down = true;
    s.t = 61_000;
    expect(await cache.get()).toBe('v1');
    // not asked again at once
    s.t = 65_000;
    expect(await cache.get()).toBe('v1');
    expect(s.reads).toBe(2);
    s.t = STALE_MS;
    await expect(cache.get()).rejects.toThrow('503');
    s.down = false;
    expect(await cache.get()).toBe('v4');
  });

  it('nothing read yet: the failure goes on', async () => {
    const { s, cache } = setup();
    s.down = true;
    await expect(cache.get()).rejects.toThrow('503');
  });

  it('requests arriving together share one read; a save meanwhile wins', async () => {
    const { s, cache } = setup();
    expect(await Promise.all([cache.get(), cache.get(), cache.get()])).toEqual(['v1', 'v1', 'v1']);
    expect(s.reads).toBe(1);
    s.t = 61_000;
    const reading = cache.get();
    cache.set('saved');
    expect(await reading).toBe('saved');
    expect(await cache.get()).toBe('saved');
  });

  it('a read answered with 503 is tried once more, a write never', async () => {
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const account = {
      client_email: 'a@b.c',
      private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    };
    const asked: string[] = [];
    let refuse = '';
    const impl = (async (url: string, init?: RequestInit) => {
      if (String(url).includes('oauth2')) return Response.json({ access_token: 't' });
      const what = `${init?.method} ${String(url).includes('/values/') ? 'values' : 'meta'}`;
      asked.push(what);
      if (what === refuse) {
        if (what.startsWith('GET')) refuse = '';
        return new Response('', { status: 503 });
      }
      return Response.json({ sheets: [{ properties: { title: 'Narxlar' } }], values: [['a']] });
    }) as typeof fetch;
    const tab = new SheetTab({ sheetId: 'S', account, fetch: impl }, 'Narxlar');
    refuse = 'GET values';
    expect(await tab.read()).toEqual([['a']]);
    expect(asked).toEqual(['GET meta', 'GET values', 'GET values']);
    refuse = 'PUT values';
    await expect(tab.write([['b']])).rejects.toThrow('503');
    expect(asked.filter((a) => a.startsWith('PUT'))).toHaveLength(1);
  });
});
