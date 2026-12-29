import type { CostSettings, PriceService } from '@dafna/engine';
import { useEffect, useMemo, useState } from 'react';
import { DEMO, isDemo } from './demo';
import type { B2bLine, ErpFound, ErpWhat, RequestCost } from './request';

/** ADR-048: client of /api/b2b (the staff session cookie travels by itself). */
export const B2B_URL = '/api/b2b';

export interface CostState {
  settings: CostSettings;
  /** what a save must name, so it cannot undo a colleague's */
  version: string;
  /** the office's services ("Xizmatlar" on /manager), read only here */
  services: PriceService[];
}
export type Outcome<T> = { ok: true; value: T } | { ok: false; code: string; current?: CostState };

async function call<T>(
  method: 'GET' | 'PUT' | 'POST',
  body: unknown,
  fetchImpl: typeof fetch,
  signal?: AbortSignal,
): Promise<Outcome<T>> {
  try {
    const res = await fetchImpl(isDemo() ? `${B2B_URL}?${DEMO}=1` : B2B_URL, {
      method,
      ...(body === undefined
        ? {}
        : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
      credentials: 'same-origin',
      signal: signal ?? AbortSignal.timeout(20_000),
    });
    const data = (await res.json().catch(() => null)) as
      (T & CostState & { error?: { code?: string } }) | null;
    if (res.ok && data) return { ok: true, value: data };
    return {
      ok: false,
      code: data?.error?.code ?? 'network',
      ...(res.status === 409 && data?.settings ? { current: data } : {}),
    };
  } catch {
    return { ok: false, code: 'network' };
  }
}

export const loadCostState = (fetchImpl: typeof fetch = fetch) =>
  call<CostState>('GET', undefined, fetchImpl);

export const saveCostSettings = (
  settings: CostSettings,
  version: string,
  fetchImpl: typeof fetch = fetch,
) => call<CostState>('PUT', { settings, version }, fetchImpl);

/** any item of 1C, with its price */
export const searchErp = (q: string, what: ErpWhat, fetchImpl: typeof fetch = fetch) =>
  call<{ items: ErpFound[] }>('POST', { action: 'search', q, what }, fetchImpl);

/** what the picture studio lets this page in with; null = we have none to give */
export async function studioTicket(fetchImpl: typeof fetch = fetch): Promise<string | null> {
  const r = await call<{ ticket: string }>('POST', { action: 'studio' }, fetchImpl);
  return r.ok ? r.value.ticket : null;
}

const DEBOUNCE_MS = 250;

export interface CostAnswer {
  report: RequestCost | null;
  /** the report is for the request before the last change; the new one is on its way */
  stale: boolean;
  /** why there is no answer */
  error: string | null;
  retry: () => void;
}

/** The cost of the request, asked again after every change. */
export function useCost(
  lines: B2bLine[],
  settings: CostSettings,
  fetchImpl: typeof fetch = fetch,
  /** %, for the customer's prices */
  markup: number | null = null,
): CostAnswer {
  const body = useMemo(
    () => (lines.length > 0 ? JSON.stringify({ lines, settings, markup }) : null),
    [lines, settings, markup],
  );
  const [answer, setAnswer] = useState<{
    body: string;
    report: RequestCost | null;
    error: string | null;
  }>({ body: '', report: null, error: null });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (body === null) return;
    const ctrl = new AbortController();
    const id = setTimeout(() => {
      void call<RequestCost>('POST', JSON.parse(body), fetchImpl, ctrl.signal).then((r) => {
        if (ctrl.signal.aborted) return;
        setAnswer(
          r.ok ? { body, report: r.value, error: null } : { body, report: null, error: r.code },
        );
      });
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(id);
      ctrl.abort();
    };
  }, [body, attempt, fetchImpl]);
  return {
    report: body === null ? null : answer.report,
    stale: body !== null && answer.body !== body,
    error: answer.body === body ? answer.error : null,
    retry: () => setAttempt((n) => n + 1),
  };
}
