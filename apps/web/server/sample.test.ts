// @vitest-environment node
import { currentTemplate, defaultParams, priceListDemo } from '@dafna/engine';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SampleAnswer } from '../src/lead/sample';
import { handleAssembly } from './assemblyLink';
import { FakeNotifier, MemoryLeadStore } from './memory';
import { handleOrders } from './orders';
import { sampleModelUrl } from './sample';
import { headerAuth } from './testAuth';

const NOW = new Date('2026-12-29T10:00:00Z');
const item = (product: string) => ({ product, params: defaultParams(currentTemplate(product)!) });
const body = (over: object = {}) => ({
  idempotencyKey: '7f0c2a4e-1b2d-4c3e-9f8a-0123456789ab',
  ...item('modest-combined'),
  contact: { firstName: 'Aziz', phone: '901234567', consent: true },
  lang: 'uz',
  ...over,
});

function setup() {
  const store = new MemoryLeadStore();
  const workshop = new FakeNotifier();
  const deps = {
    store,
    workshop,
    auth: headerAuth('ok'),
    sheetUrl: null,
    linkSecret: 's',
    siteOrigin: 'https://site.test',
    prices: { get: async () => ({ list: priceListDemo }) },
    now: () => NOW,
  };
  return { store, workshop, deps };
}
const send = (b: unknown, key = 'ok') =>
  new Request('http://x/api/orders?sample=1', {
    method: 'POST',
    headers: { 'x-test-staff': key },
    body: JSON.stringify(b),
  });

afterEach(() => vi.unstubAllGlobals());

describe('ADR-052: the test mode', () => {
  it('answers with the message, the drawing and the 3D link; stores and sends nothing', async () => {
    const network = vi.fn();
    vi.stubGlobal('fetch', network);
    const { store, workshop, deps } = setup();
    const res = await handleOrders(send(body()), deps);
    expect(res.status).toBe(200);
    const answer = (await res.json()) as SampleAnswer;
    expect(answer.id).toMatch(/^SINOV-261229-/);
    expect(answer.sample).toHaveLength(1);
    const [m] = answer.sample;
    expect(m!.text).toContain(answer.id);
    expect(m!.text).toContain('+998901234567');
    expect(Buffer.from(m!.products[0]!.pdf!, 'base64').subarray(0, 5).toString()).toBe('%PDF-');
    expect(store.rows).toEqual([]);
    expect(workshop.calls).toBe(0);
    expect(network).not.toHaveBeenCalled();

    // the link opens the same product without any stored application
    const link = new URL(m!.products[0]!.modelUrl!);
    expect(link.origin + link.pathname).toBe('https://site.test/3d');
    const view = await handleAssembly(new Request(`http://x/api/assembly${link.search}&view=1`), {
      store,
      secret: 'new',
      olderSecrets: ['s'],
      now: () => NOW,
    });
    expect(view.status).toBe(200);
    const text = await view.text();
    expect(text).toContain('800 × 400 × 1830');
    expect(text).not.toMatch(/Aziz|901234567/);

    // ADR-053: so does the customer's document
    const pdf = await handleAssembly(new Request(`http://x${answer.assemblyPath}&doc=customer`), {
      store,
      secret: 's',
      now: () => NOW,
    });
    expect(pdf.headers.get('content-type')).toBe('application/pdf');
  });

  it('several products: one message with a drawing each; a help request is shown as one', async () => {
    const { store, deps } = setup();
    const many = (await (
      await handleOrders(
        send(body({ items: [item('modest-combined'), item('cyber-combined')] })),
        deps,
      )
    ).json()) as SampleAnswer;
    expect(many.sample).toHaveLength(1);
    const { products, text } = many.sample[0]!;
    expect(products.map((p) => p.id)).toEqual(many.ids);
    for (const p of products) {
      expect(text).toContain(p.id);
      expect(Buffer.from(p.pdf!, 'base64').subarray(0, 5).toString()).toBe('%PDF-');
    }
    expect(new Set(products.map((p) => p.modelUrl)).size).toBe(2);
    expect(many.assemblyPaths).toHaveLength(2);
    const help = (await (
      await handleOrders(
        send(body({ request: { kind: 'help', step: 'size', notChosen: ['color'] } })),
        deps,
      )
    ).json()) as SampleAnswer;
    expect(help.sample[0]!.text).toContain('Yordam');
    expect(store.rows).toEqual([]);
  });

  it('staff only, and the checks of a real application stay', async () => {
    const { deps } = setup();
    expect((await handleOrders(send(body(), 'no'), deps)).status).toBe(401);
    const bad = await handleOrders(
      send(body({ contact: { firstName: 'A', phone: '1', consent: true } })),
      deps,
    );
    expect(bad.status).toBe(422);
  });

  it('a link that was changed, signed elsewhere or is over a day old does not open', async () => {
    const { store } = setup();
    const { product, params } = item('modest-combined');
    const lead = { templateId: product, paramsJson: JSON.stringify(params), lang: 'uz' };
    const open = async (url: string, days = 0) =>
      (
        await handleAssembly(new Request(url.replace('/3d', '/api/assembly') + '&view=1'), {
          store,
          secret: 's',
          now: () => new Date(NOW.getTime() + days * 86_400_000),
        })
      ).status;
    const url = sampleModelUrl(lead, 's', 'http://x', NOW);
    expect(await open(url)).toBe(200);
    expect(await open(url, 2)).toBe(404);
    expect(await open(url.replace('s=', 's=A'))).toBe(404);
    expect(await open(sampleModelUrl(lead, 'other', 'http://x', NOW))).toBe(404);
  });
});
