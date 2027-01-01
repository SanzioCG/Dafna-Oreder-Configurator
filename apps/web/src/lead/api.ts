import type { Params } from '@dafna/engine';
import type { Lang } from '../i18n/translate';
import type { ContactInput } from './contact';
import { SAMPLE_URL, isTestMode, showSample, type SampleAnswer } from './sample';

/** D-25: one product of a multi-product order */
export interface SubmitItem {
  /** 'wardrobe' | 'pedestal' | 'desk' */
  product: string;
  params: Params;
  /** 1..MAX_QUANTITY */
  quantity?: number;
  /** the office's picture of this product (JPEG or PNG data URL; the name is older than the format) */
  renderPng?: string;
}

/** D-25: at most this many products in one order, each at most MAX_QUANTITY pieces */
export const MAX_ORDER_ITEMS = 5;
export const MAX_QUANTITY = 10;

/** ADR-058: a finished good (a chair…) ordered with the furniture, by its catalogue id */
export interface SubmitGoods {
  id: string;
  /** 1..MAX_GOODS_QUANTITY */
  quantity: number;
}
export const MAX_GOODS_LINES = 20;
export const MAX_GOODS_QUANTITY = 50;

/** ADR-050: what a visitor of the website asks for besides an order: help, or a call back */
export const REQUEST_LABELS = {
  help: "Yordam so'radi",
  callback: "Qayta qo'ng'iroq so'radi",
} as const;
export type RequestKind = keyof typeof REQUEST_LABELS;

/** the step the visitor stopped on, in the office's words */
export const STEP_LABELS = {
  size: "O'lcham",
  interior: 'Ichki',
  color: 'Rang',
  hardware: 'Mexanizm',
} as const;
export type HelpStep = keyof typeof STEP_LABELS;

export interface HelpRequest {
  kind: RequestKind;
  /** where the visitor stopped */
  step: HelpStep;
  /** steps with a choice the visitor has not opened yet: their values are only the model's own */
  notChosen: HelpStep[];
}

const isStep = (v: unknown): v is HelpStep =>
  typeof v === 'string' && Object.hasOwn(STEP_LABELS, v);

export function isHelpRequest(v: unknown): v is HelpRequest {
  if (v === null || typeof v !== 'object') return false;
  const r = v as Partial<HelpRequest>;
  return (
    typeof r.kind === 'string' &&
    Object.hasOwn(REQUEST_LABELS, r.kind) &&
    isStep(r.step) &&
    Array.isArray(r.notChosen) &&
    r.notChosen.length <= 4 &&
    r.notChosen.every(isStep)
  );
}

const STEP_PREFIX = "To'xtagan qadami: ";
const NOT_CHOSEN_PREFIX = 'Hali tanlamagan: ';

/** the sheet's "So'rov" cell: "Yordam so'radi · To'xtagan qadami: O'lcham · Hali tanlamagan: Rang" */
export const requestText = (r: HelpRequest) =>
  [
    REQUEST_LABELS[r.kind],
    STEP_PREFIX + STEP_LABELS[r.step],
    ...(r.notChosen.length > 0
      ? [NOT_CHOSEN_PREFIX + [...new Set(r.notChosen)].map((s) => STEP_LABELS[s]).join(', ')]
      : []),
  ].join(' · ');

/** the cell read back (a Telegram retry has only the row) */
export function readRequest(cell: string) {
  const parts = cell.split(' · ');
  const notChosen = parts.find((p) => p.startsWith(NOT_CHOSEN_PREFIX));
  return {
    parts,
    notChosen: notChosen ? notChosen.slice(NOT_CHOSEN_PREFIX.length).split(', ') : [],
  };
}

/** POST /api/submit request body (contract shared by the kiosk and the API). */
export interface SubmitRequest {
  /**
   * D-25: several products in one order (one contact). When present, product / params /
   * renderPng are ignored; each item becomes its own application, linked by the order ID.
   */
  items?: SubmitItem[];
  /** generated once per application attempt; a retry reuses it (same key -> same ID) */
  idempotencyKey: string;
  /** D-8: 'wardrobe' (default, older kiosks send nothing) | 'pedestal' | 'desk' */
  product?: string;
  params?: Params;
  /** ADR-058: goes with the furniture above, never alone */
  goods?: SubmitGoods[];
  contact: ContactInput;
  lang: Lang;
  kioskId?: string;
  /** the office's picture (ADR-063), JPEG or PNG data URL */
  renderPng?: string;
  /** ADR-050: absent = an ordinary application */
  request?: HelpRequest;
  /** honeypot: always empty for humans (hidden field); bots fill it */
  website?: string;
}

export interface SubmitSuccess {
  id: string;
  status: 'submitted';
  /** D-12: "/api/assembly?id=…&t=…", the customer's assembly instructions (QR) */
  assemblyPath?: string;
  /** D-25: every product's application ID, in order (the first one is `id`, the order ID) */
  ids?: string[];
  /** D-25: every product's assembly instructions link, in order */
  assemblyPaths?: string[];
}

export type SubmitErrorCode =
  | 'method_not_allowed'
  | 'payload_too_large'
  | 'invalid_json'
  | 'invalid_request'
  | 'invalid_contact'
  | 'invalid_configuration'
  | 'rejected'
  | 'rate_limited'
  | 'storage_failed'
  | 'server_misconfigured'
  | 'network'
  | 'timeout';

export interface SubmitError {
  error: { code: SubmitErrorCode; fields?: string[]; issues?: string[] };
}

export type SubmitOutcome =
  | { ok: true; id: string; assemblyPath?: string; ids?: string[]; assemblyPaths?: string[] }
  | { ok: false; code: SubmitErrorCode };

export const SUBMIT_TIMEOUT_MS = 15_000;
export const SUBMIT_URL = '/api/submit';

/** Random idempotency key (UUID v4 where available). */
export function newIdempotencyKey(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  const bytes = new Uint8Array(16);
  c.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

const isAssemblyPath = (v: unknown): v is string =>
  typeof v === 'string' && v.startsWith('/api/assembly?');

/** ADR-053: the customer's own document, under the assembly guide's link and token */
export const customerPdfPath = (assemblyPath: string) => `${assemblyPath}&doc=customer`;

/**
 * Client side of /api/submit: 15 s timeout, typed outcome, never throws.
 * `fetchImpl` is injectable for tests.
 */
export async function submitApplication(
  body: SubmitRequest,
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = SUBMIT_TIMEOUT_MS,
): Promise<SubmitOutcome> {
  // ADR-052: decided here, the one way every form sends, so a test can never reach the real address
  const test = isTestMode();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(test ? SAMPLE_URL : SUBMIT_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => null)) as SubmitSuccess | SubmitError | null;
    if (res.ok && data && 'id' in data && data.status === 'submitted') {
      if (test) showSample((data as SampleAnswer).sample);
      return {
        ok: true,
        id: data.id,
        ...(isAssemblyPath(data.assemblyPath) ? { assemblyPath: data.assemblyPath } : {}),
        // D-25: a multi-product order
        ...(Array.isArray(data.ids) && data.ids.every((x) => typeof x === 'string')
          ? { ids: data.ids }
          : {}),
        ...(Array.isArray(data.assemblyPaths) && data.assemblyPaths.every(isAssemblyPath)
          ? { assemblyPaths: data.assemblyPaths }
          : {}),
      };
    }
    if (test && res.status === 401) showSample(null);
    const code = data && 'error' in data ? data.error.code : 'storage_failed';
    return { ok: false, code };
  } catch {
    return { ok: false, code: controller.signal.aborted ? 'timeout' : 'network' };
  } finally {
    clearTimeout(timer);
  }
}
