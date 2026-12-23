/// <reference types="node" />
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import { EMPTY_EXTENSION, applyCatalogExtension, priceListDemo } from '@dafna/engine';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CachedCatalog, MemoryCatalogStore } from '../../server/catalog';
import { CachedPrices, MemoryPriceStore, handleManager } from '../../server/prices';
import { RateLimiter } from '../../server/rateLimit';
import { ThemeProvider } from '../theme/ThemeProvider';
import { ManagerPage } from './ManagerPage';
import { FRESH_MS } from './useFresh';

/** founder 2026-12-23: "bir kishi saqlagan narsa hammaga ketadi" - two open pages, one server */

const USER = { login: 'aziz', name: 'Aziz', role: 'admin' as const };

async function office() {
  const store = new MemoryPriceStore();
  await store.save({ ...priceListDemo, demo: false, markupPct: 30 }, '2026-12-23 09:00');
  const catalogStore = new MemoryCatalogStore();
  const deps = {
    store,
    prices: new CachedPrices(store, 60_000),
    catalogStore,
    catalog: new CachedCatalog(catalogStore, 60_000),
    auth: () => Promise.resolve(USER as never),
    limiter: new RateLimiter(1000, 60_000),
    now: () => new Date('2026-12-23T09:05:00Z'),
  };
  const impl = (async (url: string, init: RequestInit = {}) => {
    if (url === '/api/auth') return Response.json({ user: USER });
    if (url === '/api/manager')
      return handleManager(
        new Request('http://x/api/manager', {
          method: init.method,
          headers: init.headers,
          body: init.body,
        }),
        deps,
      );
    return Response.json({ orders: [], sheetUrl: null, people: [] });
  }) as unknown as typeof fetch;
  return { store, impl };
}

async function openPage(impl: typeof fetch) {
  const view = within(
    render(
      <ThemeProvider>
        <ManagerPage fetchImpl={impl} />
      </ThemeProvider>,
    ).container,
  );
  fireEvent.click(await view.findByTestId('mgr-tab-profit'));
  const input = () => view.getByTestId('mgr-markup') as HTMLInputElement;
  return {
    view,
    input,
    type: (v: string) => fireEvent.change(input(), { target: { value: v } }),
    save: () => fireEvent.click(view.getByTestId('mgr-save')),
  };
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  applyCatalogExtension(EMPTY_EXTENSION);
});

describe('two people have /manager open', () => {
  it('what one saves shows on the other page by itself', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { impl } = await office();
    const a = await openPage(impl);
    const b = await openPage(impl);
    a.type('45');
    a.save();
    await waitFor(() => expect(a.view.getByTestId('mgr-save').textContent).toBe('Saqlandi'));
    expect(b.input().value).toBe('30');
    await act(() => vi.advanceTimersByTimeAsync(FRESH_MS + 1000));
    await waitFor(() => expect(b.input().value).toBe('45'));
    expect(b.view.getByTestId('mgr-shared-note').textContent).toContain("ko'rsatildi");
  });

  it('different changes are both kept, the same one is asked about', async () => {
    const { store, impl } = await office();
    const a = await openPage(impl);
    const b = await openPage(impl);
    a.type('45');
    a.save();
    await waitFor(() => expect(store.saved!.list.markupPct).toBe(45));

    // b changes something else and saves over the older state: a's 45 % stays
    fireEvent.click(b.view.getByTestId('mgr-tab-materials'));
    fireEvent.change(b.view.getByTestId('mgr-edge-price'), { target: { value: '4321' } });
    b.save();
    await waitFor(() => expect(store.saved!.list.edgePerM).toBe(4321));
    expect(store.saved!.list.markupPct).toBe(45);
    expect(b.view.queryByRole('alert')).toBeNull();

    // both change the profit: b is told, nothing is written until b saves again
    a.type('50');
    a.save();
    await waitFor(() => expect(store.saved!.list.markupPct).toBe(50));
    expect(store.saved!.list.edgePerM).toBe(4321);
    fireEvent.click(b.view.getByTestId('mgr-tab-profit'));
    b.type('60');
    b.save();
    expect((await b.view.findByRole('alert')).textContent).toContain('foyda foizi');
    expect(store.saved!.list.markupPct).toBe(50);
    expect(b.input().value).toBe('60');
    b.save();
    await waitFor(() => expect(store.saved!.list.markupPct).toBe(60));
  });
});
