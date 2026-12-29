import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { MemoryCostSettingsStore, handleB2b } from '../../server/b2bCost';
import { CachedPrices, MemoryPriceStore } from '../../server/prices';
import { RateLimiter } from '../../server/rateLimit';
import { B2bCostSection } from './B2bCostSection';

afterEach(cleanup);

it("what B2B's cost counts is set on /manager, and a colleague's change is not undone", async () => {
  const store = new MemoryCostSettingsStore();
  const deps = {
    store,
    prices: new CachedPrices(new MemoryPriceStore(), 0),
    auth: async () => ({ login: 'x', name: 'Xodim', role: 'manager' as const }),
    limiter: new RateLimiter(1000, 60_000),
    now: () => new Date(),
  };
  const fetchImpl = (async (url: string, init: RequestInit = {}) =>
    handleB2b(
      new Request(`http://x${url}`, { method: init.method, body: init.body as string }),
      deps,
    )) as typeof fetch;
  render(<B2bCostSection fetchImpl={fetchImpl} />);
  fireEvent.click(await screen.findByTestId('b2b-item-edge'));
  fireEvent.click(screen.getByTestId('b2b-own-add'));
  const own = within(screen.getByTestId('b2b-own'));
  // no name yet: not saved
  fireEvent.click(screen.getByTestId('b2b-items-save'));
  expect(screen.getByRole('alert').textContent).toContain('nom yozing');
  fireEvent.change(own.getByLabelText('Band nomi'), { target: { value: 'Qadoqlash' } });
  fireEvent.change(own.getByLabelText('Narxi'), { target: { value: '1 000 000' } });
  fireEvent.click(screen.getByTestId('b2b-items-save'));
  await screen.findByRole('status');
  const { value } = await store.loadVersioned();
  expect(value.off).toEqual(['edge']);
  expect(value.extra).toMatchObject([{ name: 'Qadoqlash', price: 1_000_000 }]);

  await store.save({ off: ['board'], extra: [] }, 'x');
  fireEvent.click(screen.getByTestId('b2b-item-edge'));
  fireEvent.click(screen.getByTestId('b2b-items-save'));
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Boshqa xodim'));
  expect((await store.loadVersioned()).value.off).toEqual(['board']);
  expect(screen.getByTestId<HTMLInputElement>('b2b-item-board').checked).toBe(false);
});
