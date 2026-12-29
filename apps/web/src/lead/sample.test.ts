import { afterEach, describe, expect, it, vi } from 'vitest';
import { submitApplication, type SubmitRequest } from './api';
import { isTestMode, onSample, resetTestMode } from './sample';

const at = (search: string) => {
  window.history.replaceState(null, '', `/${search}`);
  resetTestMode();
};
const answer = (status: number, body: unknown) =>
  vi.fn<(url: string) => Promise<Response>>(
    async () => new Response(JSON.stringify(body), { status }),
  );

afterEach(() => {
  window.sessionStorage.clear();
  at('');
});

describe('ADR-052: the test mode of a tab', () => {
  it('off by default: the real address', async () => {
    const f = answer(200, { id: 'DFN-1', status: 'submitted' });
    await submitApplication({} as SubmitRequest, f as unknown as typeof fetch);
    expect(f.mock.calls[0]![0]).toBe('/api/submit');
  });

  it('?sinov=1: only the sample address, also after the address changes or the page reloads', async () => {
    at('?sinov=1');
    expect(isTestMode()).toBe(true);
    at('');
    expect(isTestMode()).toBe(true);
    const seen = vi.fn();
    const off = onSample(seen);
    const f = answer(200, { id: 'SINOV-1', status: 'submitted', sample: [{ id: 'a', text: 't' }] });
    await submitApplication({} as SubmitRequest, f as unknown as typeof fetch);
    expect(f.mock.calls.map((c) => c[0])).toEqual(['/api/orders?sample=1']);
    expect(seen).toHaveBeenCalledWith([{ id: 'a', text: 't' }]);
    // signed out: said on the page, never sent as a real one
    const no = answer(401, { error: { code: 'unauthorized' } });
    expect((await submitApplication({} as SubmitRequest, no as unknown as typeof fetch)).ok).toBe(
      false,
    );
    expect(no).toHaveBeenCalledTimes(1);
    expect(seen).toHaveBeenLastCalledWith(null);
    off();
  });
});
