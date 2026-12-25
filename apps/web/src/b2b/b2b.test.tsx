import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { EMPTY_EXTENSION, applyCatalogExtension } from '@dafna/engine';
import { afterEach, describe, expect, it } from 'vitest';
import { MemoryCostSettingsStore, handleB2b, type B2bDeps } from '../../server/b2bCost';
import { CachedPrices, MemoryPriceStore } from '../../server/prices';
import { RateLimiter } from '../../server/rateLimit';
import type { StaffUser } from '../../server/staffAuth';
import { ThemeProvider } from '../theme/ThemeProvider';
import { B2bPage } from './B2bPage';

afterEach(() => {
  cleanup();
  applyCatalogExtension(EMPTY_EXTENSION);
});

/** the page against the real handler; `role` is signed in already */
function open(role: StaffUser['role']) {
  const user = { login: 'x', name: 'Xodim', role };
  const deps: B2bDeps = {
    store: new MemoryCostSettingsStore(),
    prices: new CachedPrices(new MemoryPriceStore(), 0),
    auth: async () => user,
    limiter: new RateLimiter(1000, 60_000),
    now: () => new Date(),
  };
  const asked: string[] = [];
  const fetchImpl = (async (url: string, init: RequestInit = {}) => {
    asked.push(`${init.method ?? 'GET'} ${url}`);
    if (url === '/api/auth') return Response.json({ user });
    return handleB2b(
      new Request(`http://x${url}`, { method: init.method, body: init.body as string }),
      deps,
    );
  }) as typeof fetch;
  render(
    <ThemeProvider fallback="light">
      <B2bPage fetchImpl={fetchImpl} />
    </ThemeProvider>,
  );
  return { deps, asked };
}
const total = () => Number(screen.getByTestId('b2b-total').textContent!.replace(/\D/g, ''));
const shown = () => waitFor(() => expect(total()).toBeGreaterThan(0), { timeout: 5000 });
const desk = async () => {
  fireEvent.click(await screen.findByTestId('b2b-model-modest-workdesk-1'));
  await shown();
};

describe('ADR-047 the B2B cost page', () => {
  it('a role without money sees no cost and asks for none', async () => {
    const { asked } = open('assistant');
    await screen.findByTestId('b2b-closed');
    expect(asked.some((a) => a.includes('/api/b2b'))).toBe(false);
  });

  it('a size and a quantity change the cost; a size outside the range is not taken', async () => {
    open('manager');
    await desk();
    const before = total();
    expect(screen.getByTestId('b2b-trust').textContent).toContain('sinov narxida');
    fireEvent.change(screen.getByTestId('b2b-width'), { target: { value: '1850' } });
    await waitFor(() => expect(total()).not.toBe(before), { timeout: 5000 });
    expect(screen.getByText(/Standart emas/)).toBeTruthy();
    fireEvent.change(screen.getByTestId('b2b-width'), { target: { value: '5000' } });
    expect(screen.getByRole('alert').textContent).toContain('1000 dan 2000 gacha');
    expect(screen.getByText('1850 × 600 × 750 mm')).toBeTruthy();
    fireEvent.change(screen.getByTestId('b2b-quantity'), { target: { value: '10' } });
    await waitFor(() => expect(screen.getByTestId('b2b-order').textContent).toMatch(/\d/), {
      timeout: 5000,
    });
  });

  it('an item is switched off, one is added, and both are saved for everyone', async () => {
    const { deps } = open('admin');
    await desk();
    const before = total();
    fireEvent.click(screen.getByTestId('b2b-items-open'));
    fireEvent.click(screen.getByTestId('b2b-item-edge'));
    fireEvent.click(screen.getByTestId('b2b-own-add'));
    const own = within(screen.getByTestId('b2b-own'));
    // no name yet: not saved
    fireEvent.click(screen.getByTestId('b2b-items-save'));
    expect(screen.getByRole('alert').textContent).toContain('nom yozing');
    fireEvent.change(own.getByLabelText('Band nomi'), { target: { value: 'Qadoqlash' } });
    fireEvent.change(own.getByLabelText('Narxi'), { target: { value: '1 000 000' } });
    fireEvent.click(screen.getByTestId('b2b-items-save'));
    await screen.findByTestId('b2b-total');
    await waitFor(() => expect(total()).toBeGreaterThan(before + 900_000), { timeout: 5000 });
    expect(
      within(screen.getByTestId('b2b-group-edge')).getAllByText('hisobga olinmaydi'),
    ).toBeTruthy();
    const { value } = await deps.store.loadVersioned();
    expect(value.off).toEqual(['edge']);
    expect(value.extra).toMatchObject([{ name: 'Qadoqlash', price: 1_000_000 }]);
  });
});
