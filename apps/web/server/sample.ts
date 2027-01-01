import { createHmac, timingSafeEqual } from 'node:crypto';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import type { PriceList } from '@dafna/engine';
import type { SampleAnswer, SampleMessage } from '../src/lead/sample';
import { ASSEMBLY_PATH, MODEL_PAGE } from './assemblyLink';
import { MemoryLeadStore } from './memory';
import { orderPdfInput } from './orderPdf';
import { buildOrderPdf } from './orderSheet';
import { RateLimiter } from './rateLimit';
import { handleSubmit } from './submit';
import { TelegramNotifier } from './telegram';
import type { LeadRecord } from './types';

/**
 * ADR-052: "Sinab ko'rish" - a signed-in staff member goes through the whole site and sees what the
 * sales chat would get, while nothing is stored and nothing is sent. The request runs through the
 * real submit handler and the real Telegram notifier; only their ends are different: the store
 * lives in this one request's memory, and the notifier's `fetch` keeps the message instead of
 * sending it. This file never gets the real store or the bot's token.
 */
export interface SampleDeps {
  linkSecret?: string;
  /** the address a real drawing's QR code would carry (absent = a real one has no QR either) */
  siteOrigin?: string;
  /** absent = the staff member sees no money */
  prices?: { get(): Promise<{ list: PriceList }> };
  engineVersion?: string;
  now?: () => Date;
  log?: (event: string, detail?: Record<string, unknown>) => void;
}

/** SINOV-261229-K7QM: on the drawing and in the message, so that a sample is never taken for real */
const sampleId = (id: string) => id.replace(/^[A-Z]+-/, 'SINOV-');

export async function handleSample(req: Request, deps: SampleDeps): Promise<Response> {
  const messages: SampleMessage[] = [];
  const now = deps.now ?? (() => new Date());
  const linkOf = (lead: LeadRecord) =>
    deps.linkSecret && deps.siteOrigin
      ? sampleModelUrl(lead, deps.linkSecret, deps.siteOrigin, now())
      : undefined;
  const answer = await handleSubmit(req, {
    store: new MemoryLeadStore(),
    notifier: {
      notify(lead, render) {
        return this.notifyOrder([{ lead, render }]);
      },
      // ADR-063: an order of several products is one message
      async notifyOrder(order) {
        const marked = order.map(({ lead, render }) => ({
          render,
          lead: {
            ...lead,
            id: sampleId(lead.id),
            orderId: lead.orderId && sampleId(lead.orderId),
          },
        }));
        const message: SampleMessage = {
          id: marked[0]!.lead.id,
          text: '',
          pictures: [],
          products: marked.map(({ lead }) => {
            const modelUrl = linkOf(lead);
            return { id: lead.id, name: lead.product, ...(modelUrl ? { modelUrl } : {}) };
          }),
        };
        const urlOf = (l: LeadRecord) => message.products.find((p) => p.id === l.id)?.modelUrl;
        await new TelegramNotifier({
          token: 'sample',
          chatId: 'sample',
          fetch: keepIn(message),
          modelUrl: urlOf,
          orderPdf: async (l) => {
            const input = orderPdfInput(l);
            return input ? buildOrderPdf({ ...input, modelUrl: urlOf(l) }) : null;
          },
        }).notifyOrder(marked);
        messages.push(message);
      },
    },
    now,
    ipLimiter: new RateLimiter(1, 1000),
    kioskLimiter: new RateLimiter(1, 1000),
    engineVersion: deps.engineVersion ?? 'dev',
    prices: deps.prices,
    log: deps.log,
  });
  if (!answer.ok) return answer;
  const { id, ids } = (await answer.json()) as { id: string; ids?: string[] };
  // ADR-053: the customer's links work in a test too, the product is in them
  const products = messages.flatMap((m) => m.products);
  const paths = products.flatMap((p) =>
    p.modelUrl ? [ASSEMBLY_PATH + new URL(p.modelUrl).search] : [],
  );
  const body: SampleAnswer = {
    id: sampleId(id),
    status: 'submitted',
    ...(ids ? { ids: ids.map(sampleId) } : {}),
    ...(paths.length === products.length ? { assemblyPath: paths[0], assemblyPaths: paths } : {}),
    sample: messages,
  };
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

/** stands where Telegram's address would be called: the message stays in `message` */
function keepIn(message: SampleMessage): typeof fetch {
  return async (_url, init) => {
    const body = init?.body;
    if (body instanceof FormData) {
      const media = JSON.parse(String(body.get('media') ?? '[]')) as { caption?: string }[];
      for (const [, file] of body) {
        if (!(file instanceof Blob)) continue;
        const data = Buffer.from(await file.arrayBuffer()).toString('base64');
        if (file.type === 'application/pdf') {
          const product = message.products.find((p) => `Dafna-${p.id}.pdf` === (file as File).name);
          if (product) product.pdf = data;
        } else {
          message.pictures.push(`data:${file.type};base64,${data}`);
          message.text ||= String(body.get('caption') ?? media[0]?.caption ?? '');
        }
      }
    } else message.text = (JSON.parse(String(body)) as { text: string }).text;
    return new Response('{"ok":true}', { status: 200 });
  };
}

// ---------- the sample's 3D link ----------

/** a sample is stored nowhere, so its link carries the product itself, signed, for one day */
const SAMPLE_DAYS = 1;
const MAX_LINK_CHARS = 3000;

const sign = (payload: string, secret: string) =>
  createHmac('sha256', secret).update(`sample:${payload}`).digest('base64url').slice(0, 22);

export function sampleModelUrl(
  lead: Pick<LeadRecord, 'templateId' | 'paramsJson' | 'lang'>,
  secret: string,
  origin: string,
  now: Date,
): string {
  const until = now.getTime() + SAMPLE_DAYS * 86_400_000;
  const payload = deflateRawSync(
    JSON.stringify([lead.templateId, lead.paramsJson, lead.lang, until]),
  ).toString('base64url');
  return `${origin.replace(/\/+$/, '')}${MODEL_PAGE}?s=${payload}&t=${sign(payload, secret)}`;
}

/** the product in a sample's link; null = not signed by this site, or older than a day */
export function readSample(
  payload: string,
  token: string,
  secrets: readonly string[],
  now: Date,
): Pick<LeadRecord, 'templateId' | 'paramsJson' | 'lang'> | null {
  if (payload.length > MAX_LINK_CHARS) return null;
  const got = Buffer.from(token);
  const signed = secrets.some((secret) => {
    const want = Buffer.from(sign(payload, secret));
    return want.length === got.length && timingSafeEqual(want, got);
  });
  if (!signed) return null;
  const [templateId, paramsJson, lang, until] = JSON.parse(
    inflateRawSync(Buffer.from(payload, 'base64url')).toString('utf8'),
  ) as [string, string, string, number];
  return until > now.getTime() ? { templateId, paramsJson, lang } : null;
}
