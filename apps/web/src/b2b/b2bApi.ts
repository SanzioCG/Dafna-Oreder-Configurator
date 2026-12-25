import type { CostSettings, Params, PriceService, Template } from '@dafna/engine';
import { useEffect, useMemo, useState } from 'react';
import type { CostReport } from '../../server/b2bCost';

/** ADR-047: client of /api/b2b (the staff session cookie travels by itself). */
export const B2B_URL = '/api/b2b';

export type { CostReport };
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
    const res = await fetchImpl(B2B_URL, {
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

export interface CostQuestion {
  template: Template;
  params: Params;
  quantity: number;
  settings: CostSettings;
}

const DEBOUNCE_MS = 250;

export interface CostAnswer {
  report: CostReport | null;
  /** the report is for the furniture before the last change; the new one is on its way */
  stale: boolean;
  /** why there is no answer */
  error: string | null;
  retry: () => void;
}

/** The cost of what is on screen, asked again after every change (null: nothing to ask). */
export function useCost(
  question: CostQuestion | null,
  fetchImpl: typeof fetch = fetch,
): CostAnswer {
  const body = useMemo(
    () =>
      question
        ? JSON.stringify({
            templateId: question.template.templateId,
            templateVersion: question.template.templateVersion,
            params: question.params,
            quantity: question.quantity,
            settings: question.settings,
          })
        : null,
    [question],
  );
  const product = question?.template.templateId ?? '';
  const [answer, setAnswer] = useState<{
    body: string;
    product: string;
    report: CostReport | null;
    error: string | null;
  }>({ body: '', product: '', report: null, error: null });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (body === null) return;
    const ctrl = new AbortController();
    const id = setTimeout(() => {
      void call<CostReport>('POST', JSON.parse(body), fetchImpl, ctrl.signal).then((r) => {
        if (ctrl.signal.aborted) return;
        setAnswer(
          r.ok
            ? { body, product, report: r.value, error: null }
            : { body, product, report: null, error: r.code },
        );
      });
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(id);
      ctrl.abort();
    };
  }, [body, product, attempt, fetchImpl]);
  // another product's cost is never shown, not even for a moment
  const same = answer.product === product;
  return {
    report: same ? answer.report : null,
    stale: answer.body !== body,
    error: answer.body === body ? answer.error : null,
    retry: () => setAttempt((n) => n + 1),
  };
}
