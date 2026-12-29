import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Offer } from './offer';
import { useRequests } from './requests';

const STORE = 'dafna-b2b-requests';
afterEach(() => {
  cleanup();
  localStorage.clear();
});
const stored = () => JSON.parse(localStorage.getItem(STORE)!) as { requests: { name: string }[] };
const offer: Offer = { no: 1, at: '2026-12-30T05:00:00Z', state: 'sent', rows: [], total: 5 };

describe('ADR-048 the requests kept in the browser', () => {
  it('an offer goes to its own customer, whoever is on screen by then', () => {
    const { result } = renderHook(() => useRequests());
    act(() => result.current.create());
    act(() => result.current.note({ name: 'Birinchi' }));
    const first = result.current.current!.id;
    const { give } = result.current;
    act(() => result.current.create());
    act(() => result.current.note({ name: 'Ikkinchi' }));
    // the PDF of the first one is ready only now
    act(() => give(first, offer));
    const offers = Object.fromEntries(
      result.current.requests.map((r) => [r.name, r.offers.length]),
    );
    expect(offers).toEqual({ Birinchi: 1, Ikkinchi: 0 });
  });

  it('two tabs with two customers open do not write over each other for ever', () => {
    const { result } = renderHook(() => useRequests());
    act(() => result.current.create());
    act(() => result.current.note({ name: 'Birinchi' }));
    act(() => result.current.create());
    act(() => result.current.note({ name: 'Ikkinchi' }));
    const here = result.current.current!.id;
    // the other tab has the first one open and has changed its name
    const theirs = JSON.parse(localStorage.getItem(STORE)!) as {
      requests: { id: string; name: string }[];
      open?: string;
    };
    const other = theirs.requests.find((r) => r.name === 'Birinchi')!;
    other.name = 'Birinchi MChJ';
    if ('open' in theirs) theirs.open = other.id;
    const written = JSON.stringify(theirs);
    localStorage.setItem(STORE, written);
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: STORE })));
    expect(result.current.current!.id).toBe(here);
    expect(
      stored()
        .requests.map((r) => r.name)
        .sort(),
    ).toEqual(['Birinchi MChJ', 'Ikkinchi']);
    // written anew, it would wake the other tab, which would write it anew, and so on
    expect(localStorage.getItem(STORE)).toBe(written);
  });

  it('the customer on screen is on screen again after a reload, one saved the old way too', () => {
    const first = renderHook(() => useRequests());
    act(() => first.result.current.create());
    act(() => first.result.current.note({ name: 'Birinchi' }));
    const { id } = first.result.current.current!;
    first.unmount();
    const again = renderHook(() => useRequests());
    expect(again.result.current.current?.id).toBe(id);
    act(() => again.result.current.open(null));
    again.unmount();
    expect(renderHook(() => useRequests()).result.current.current).toBeNull();
    const { requests } = stored();
    localStorage.clear();
    localStorage.setItem(STORE, JSON.stringify({ requests, open: id }));
    expect(renderHook(() => useRequests()).result.current.current?.id).toBe(id);
  });

  it('says so when the browser cannot keep them; what it cannot read is not lost', () => {
    localStorage.setItem(STORE, '{broken');
    const { result } = renderHook(() => useRequests());
    expect(result.current.requests).toEqual([]);
    expect(localStorage.getItem(`${STORE}-unread`)).toBe('{broken');
    expect(result.current.unkept).toBe(false);
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    act(() => result.current.create());
    expect(result.current.unkept).toBe(true);
    full.mockRestore();
    act(() => result.current.note({ name: 'Birinchi' }));
    expect(result.current.unkept).toBe(false);
  });
});
