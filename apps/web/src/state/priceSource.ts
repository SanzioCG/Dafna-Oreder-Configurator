import {
  catalogForTemplate,
  computeBom,
  computePrice,
  priceOrder,
  type GenerateResult,
  type Params,
  type PriceResult,
  type Template,
} from '@dafna/engine';
import { useEffect, useMemo, useRef, useState } from 'react';
import { templateFor } from './models';

/**
 * D-19: the price comes from the server (POST /api/quote): the price list (costs, profit %) never
 * reaches the kiosk. A customer gets the final number only; staff (consultant PIN) also get the
 * breakdown. Tests compute locally with the DEMO list (no server in jsdom).
 */
export const QUOTE_URL = '/api/quote';

export interface Quote {
  /** null = no sure price (ADR-045, `incomplete`): the page says the manager will tell it */
  total: number | null;
  /** ADR-045: a part of this product has no price yet, or fits no sheet */
  incomplete?: boolean;
  currency: string;
  demo: boolean;
  priceListVersion: string;
  /** staff only: what has no price / fits no sheet (ADR-045) */
  problems?: string[];
  /** staff only */
  breakdown?: PriceResult;
  /**
   * D-59: the answer for an earlier configuration of the same product, while the new one is on
   * its way (the price tag keeps counting from it; the review never shows it)
   */
  stale?: boolean;
}

export interface QuoteInput {
  template: Template;
  params: Params;
  result: GenerateResult;
}

/** local DEMO price (tests) */
export function localQuote({ template, params, result }: QuoteInput): Quote {
  const breakdown = computePrice(
    computeBom(template, params, result),
    catalogForTemplate(template),
    undefined,
    template.productType,
  );
  return {
    total: breakdown.total,
    currency: breakdown.currency,
    demo: breakdown.demo,
    priceListVersion: breakdown.priceListVersion,
    breakdown,
  };
}

export async function fetchQuote(
  { template, params }: QuoteInput,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<Quote | null> {
  try {
    // D-38: a signed-in staff member's session cookie travels by itself (breakdown)
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    const res = await fetchImpl(QUOTE_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        templateId: template.templateId,
        templateVersion: template.templateVersion,
        params,
      }),
      signal,
    });
    if (!res.ok) return null;
    const q = (await res.json()) as Partial<Quote>;
    return typeof q.total === 'number' || (q.total === null && q.incomplete === true)
      ? (q as Quote)
      : null;
  } catch {
    return null;
  }
}

const LOCAL = import.meta.env.MODE === 'test';
/** wait this long after the last change before asking the server */
export const QUOTE_DEBOUNCE_MS = 250;

/** The current price: null while the first answer is on its way or the server is unreachable. */
export function useQuote(input: QuoteInput): Quote | null {
  const { template, params, result } = input;
  const local = useMemo(
    () => (LOCAL ? localQuote({ template, params, result }) : null),
    [template, params, result],
  );
  // D-59: every answer remembers what it was for - another product's price is never shown
  // (it showed the wardrobe's price on a pedestal until the pedestal's arrived)
  const key = useMemo(
    () => `${template.templateId}@${template.templateVersion}|${JSON.stringify(params)}`,
    [template, params],
  );
  const [remote, setRemote] = useState<{ key: string; product: string; quote: Quote | null }>({
    key: '',
    product: '',
    quote: null,
  });
  useEffect(() => {
    if (LOCAL) return;
    const ctrl = new AbortController();
    const product = template.templateId;
    const id = setTimeout(() => {
      void fetchQuote({ template, params, result }, ctrl.signal).then((q) => {
        if (!ctrl.signal.aborted) setRemote({ key, product, quote: q });
      });
    }, QUOTE_DEBOUNCE_MS);
    return () => {
      clearTimeout(id);
      ctrl.abort();
    };
  }, [template, params, result, key]);
  return LOCAL ? local : pickQuote(remote, key, template.templateId);
}

/**
 * D-59: the server's last answer for what is on screen: itself; for an earlier configuration of
 * the same product, marked stale; for another product, nothing.
 */
export function pickQuote(
  remote: { key: string; product: string; quote: Quote | null },
  key: string,
  product: string,
): Quote | null {
  if (!remote.quote || remote.product !== product) return null;
  return remote.key === key ? remote.quote : { ...remote.quote, stale: true };
}

/** D-60: one product of the order (the cart, plus the product on screen) */
export interface OrderLine {
  product: string;
  params: Params;
  quantity: number;
}

/** D-60: the whole order's price: its pieces nested together (POST /api/quote {items}) */
export interface OrderQuote {
  /** the order: pieces x each item's total (null: an item has no sure price, ADR-045) */
  total: number | null;
  /** the same pieces each cut alone */
  alone: number | null;
  incomplete?: boolean;
  currency: string;
  demo: boolean;
  priceListVersion: string;
  /** per line, one piece: with its share of the order's sheets / cut alone */
  items: { total: number | null; alone: number | null }[];
  /** the office only: whole sheets per board, together / apart */
  boards?: { material: string; sheets: number; apart: number; utilization: number }[];
}

const orderBody = (lines: OrderLine[]) =>
  lines.map((l) => {
    const t = templateFor(l.product);
    return {
      templateId: t.templateId,
      templateVersion: t.templateVersion,
      params: l.params,
      quantity: l.quantity,
    };
  });

/** local DEMO price of an order (tests) */
export function localOrderQuote(lines: OrderLine[]): OrderQuote {
  const o = priceOrder(
    lines.map((l) => ({
      template: templateFor(l.product),
      params: l.params,
      quantity: l.quantity,
    })),
  );
  return {
    total: o.total,
    alone: o.alone,
    currency: o.currency,
    demo: o.demo,
    priceListVersion: o.priceListVersion,
    items: o.items.map((i) => ({ total: i.total, alone: i.alone })),
  };
}

export async function fetchOrderQuote(
  lines: OrderLine[],
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<OrderQuote | null> {
  try {
    const res = await fetchImpl(QUOTE_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ items: orderBody(lines) }),
      signal,
    });
    if (!res.ok) return null;
    const q = (await res.json()) as Partial<OrderQuote>;
    return (typeof q.total === 'number' || (q.total === null && q.incomplete === true)) &&
      Array.isArray(q.items) &&
      q.items.length === lines.length
      ? (q as OrderQuote)
      : null;
  } catch {
    return null;
  }
}

/**
 * D-60: the price of the whole order (no lines: null). Only the answer for these very lines is
 * returned (null while it is on its way or the server is unreachable): the cart then shows each
 * product's own price and no total.
 */
export function useOrderQuote(lines: OrderLine[]): OrderQuote | null {
  const key = useMemo(
    () =>
      JSON.stringify(
        lines.map((l) => [l.product, templateFor(l.product).templateVersion, l.params, l.quantity]),
      ),
    [lines],
  );
  const local = useMemo(
    () => (LOCAL && lines.length > 0 ? localOrderQuote(lines) : null),
    // the key stands for the lines
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );
  const [remote, setRemote] = useState<{ key: string; quote: OrderQuote | null }>({
    key: '',
    quote: null,
  });
  const linesRef = useRef(lines);
  linesRef.current = lines;
  useEffect(() => {
    if (LOCAL || linesRef.current.length === 0) return;
    const ctrl = new AbortController();
    const id = setTimeout(() => {
      void fetchOrderQuote(linesRef.current, ctrl.signal).then((q) => {
        if (!ctrl.signal.aborted) setRemote({ key, quote: q });
      });
    }, QUOTE_DEBOUNCE_MS);
    return () => {
      clearTimeout(id);
      ctrl.abort();
    };
  }, [key]);
  if (lines.length === 0) return null;
  return LOCAL ? local : remote.key === key ? remote.quote : null;
}
