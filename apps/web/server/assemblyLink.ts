import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { buildAssemblyPdf } from './assemblyPdf';
import { NOT_FOUND_HTML } from './notFoundPage';
import { orderPdfInput, type OrderPdfInput } from './orderPdf';
import { readSample } from './sample';
import { summarizeResult } from '../src/lead/summary';
import type { SharedModel } from '../src/share/sharedModel';
import { modelFittings } from '@dafna/engine';
import type { LeadRecord, LeadStore } from './types';

/**
 * D-12: the customer's link to the assembly instructions (QR on the "submitted" screen):
 * GET /api/assembly?id=DFN-…&t=<token>. The token is an HMAC of the application ID, so IDs
 * cannot be guessed into other customers' instructions. The PDF holds no personal data (only
 * the furniture). ADR-029: the key is ASSEMBLY_LINK_SECRET; without it (and for links printed
 * before it was set) the key derived from the Google service-account private key.
 */
export const ASSEMBLY_PATH = '/api/assembly';
const ID_RE = /^[A-Z]{2,5}-\d{6}-[A-Z0-9]{3,8}$/;

/** ADR-029: the legacy HMAC key, derived from the Google service-account private key. */
export function linkSecretFrom(material: string): string {
  return createHash('sha256').update(`dafna-assembly-link:${material}`).digest('base64');
}

export function assemblyToken(id: string, secret: string): string {
  return createHmac('sha256', secret).update(`assembly:${id}`).digest('base64url').slice(0, 22);
}

export function assemblyPath(id: string, secret: string): string {
  return `${ASSEMBLY_PATH}?id=${encodeURIComponent(id)}&t=${assemblyToken(id, secret)}`;
}

/** ADR-051: the page where the ordered product is turned by hand (the drawing's QR and link) */
export const MODEL_PAGE = '/3d';

/** ADR-051: the whole address of that page; the token is the assembly link's own */
export function modelUrl(id: string, secret: string, origin: string): string {
  return `${origin.replace(/\/+$/, '')}${modelPath(id, secret)}`;
}

/** ADR-051: the same page on the site it is opened from (the office's own list) */
export function modelPath(id: string, secret: string): string {
  return `${MODEL_PAGE}?id=${encodeURIComponent(id)}&t=${assemblyToken(id, secret)}`;
}

function validToken(id: string, token: string, secret: string): boolean {
  const want = Buffer.from(assemblyToken(id, secret));
  const got = Buffer.from(token);
  return want.length === got.length && timingSafeEqual(want, got);
}

/** a link is valid under the current key or any older one (every key is always checked) */
function validUnderAny(id: string, token: string, secrets: readonly string[]): boolean {
  return secrets.map((s) => validToken(id, token, s)).includes(true);
}

export interface AssemblyDeps {
  store: Pick<LeadStore, 'findById'>;
  /** the key new links are signed with */
  secret: string;
  /** ADR-029: older keys whose links (already printed as QR codes) stay valid */
  olderSecrets?: readonly string[];
  log?: (event: string, detail?: Record<string, unknown>) => void;
  now?: () => Date;
}

const text = (status: number, body: string) =>
  new Response(body, {
    status,
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
  });

/**
 * ADR-034: a bad, expired or unknown link gets the site's own 404 page (the designer's Figma,
 * public/404.html): uz/ru, the shop's phone, no order data. Still status 404 and never cached.
 */
const notFound = () =>
  new Response(NOT_FOUND_HTML, {
    status: 404,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-robots-tag': 'noindex',
    },
  });

/**
 * ADR-051: the page turns exactly what was ordered; only the furniture, nothing personal, and no
 * engine notes (the customer reads this page)
 */
function modelAnswer({ template, params, result }: OrderPdfInput, lang: 'uz' | 'ru'): Response {
  const { widthMm, heightMm, depthMm } = result.dimensions!;
  const summary = summarizeResult(params, result, lang, template);
  const model: SharedModel = {
    lang,
    name: summary.productName,
    sizeMm: summary.sizeMm,
    view: {
      result: { ...result, issues: [], hardware: undefined },
      fittings: modelFittings(template, result),
      widthMm,
      heightMm,
      depthMm,
    },
  };
  return new Response(JSON.stringify(model), {
    status: 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      // the office may still change the product
      'cache-control': 'no-store',
      'x-robots-tag': 'noindex',
    },
  });
}

export async function handleAssembly(req: Request, deps: AssemblyDeps): Promise<Response> {
  if (req.method !== 'GET') return text(405, 'method not allowed');
  const url = new URL(req.url);
  const id = url.searchParams.get('id') ?? '';
  const token = url.searchParams.get('t') ?? '';
  const sample = url.searchParams.get('s');
  if (sample !== null) {
    // ADR-052: the test mode's 3D link; the product is in the link, no application is read
    const product = readSample(
      sample,
      token,
      [deps.secret, ...(deps.olderSecrets ?? [])],
      (deps.now ?? (() => new Date()))(),
    );
    const input = product && orderPdfInput(product as LeadRecord);
    return input ? modelAnswer(input, product.lang === 'ru' ? 'ru' : 'uz') : notFound();
  }
  if (!ID_RE.test(id) || !validUnderAny(id, token, [deps.secret, ...(deps.olderSecrets ?? [])]))
    return notFound();
  let lead;
  try {
    lead = await deps.store.findById(id);
  } catch (e) {
    deps.log?.('assembly_lookup_failed', { message: (e as Error).message });
    return text(503, 'try again later');
  }
  const input = lead ? orderPdfInput(lead) : null;
  if (!lead || !input) return notFound();
  const lang = lead.lang === 'ru' ? 'ru' : 'uz';
  if (url.searchParams.get('view') === '1') return modelAnswer(input, lang);
  const pdf = await buildAssemblyPdf({
    id: lead.id,
    lang,
    template: input.template,
    params: input.params,
    result: input.result,
  });
  return new Response(pdf as BodyInit, {
    status: 200,
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `inline; filename="Dafna-${lead.id}.pdf"`,
      'cache-control': 'private, max-age=3600',
    },
  });
}
