// @vitest-environment node
import {
  B2B_MODELS,
  allMaterials,
  collectionDecors,
  newB2bPiece,
  priceListDemo,
  type B2bPiece,
  type Params,
  type PriceList,
} from '@dafna/engine';
import { describe, expect, it } from 'vitest';
import { b2bBoards } from '../b2b/boards';
import type { B2bLine, RequestCost } from '../b2b/request';
import { readiness } from './needs';
import { confirmPrice, pricedParts } from './realPrices';
import { offeredModels } from './sameBoard';
import { sizeOptions, startParams } from '../state/models';
import { MemoryCostSettingsStore, handleB2b } from '../../server/b2bCost';
import { priceListToRows, rowsToPriceList } from '../../server/priceSheet';
import { CachedPrices, MemoryPriceStore, handleQuote, parsePriceList } from '../../server/prices';
import { RateLimiter } from '../../server/rateLimit';
import { usersAuth } from '../../server/testAuth';

/**
 * ADR-060, the founder's finish line (2026-12-30): once everything /manager asks for is typed, the
 * site and B2B count right with no change of the code. Every figure here is made up, and as awkward
 * as it may be: each fitting costs exactly what the trial list says, confirmed by the office.
 */
function typed(): PriceList {
  const services = (['s_labor', 's_edge', 's_assembly', 's_rover'] as const).map((id) => ({
    id,
    name: id,
    basis: id === 's_edge' ? ('edge_m' as const) : ('m2' as const),
    products: [],
    price: priceListDemo.laborPerM2,
  }));
  let list: PriceList = {
    ...priceListDemo,
    demo: false,
    // the page keeps them as services (withServices, model.ts)
    laborPerM2: 0,
    assembly: {},
    usdRate: 12_345,
    b2bMarkupPct: 30,
    offerInfo: { phone: '+998 00 000 00 00', payment: '50% oldindan; qolgani yetkazilganda' },
    hardware: { ...priceListDemo.hardware },
    boardSheets: {},
    services,
  };
  for (const p of pricedParts()) {
    if (p.kind === 'board') {
      list.boardSheets![p.id] = { price: 329_400, lengthMm: 2800, widthMm: 2070 };
      continue;
    }
    if (p.kind === 'hardware') list.hardware[p.id] ||= 7_000;
    list = confirmPrice(list, p.id, p.kind === 'edge' ? list.edgePerM : list.hardware[p.id]!);
  }
  for (const s of services) list = confirmPrice(list, s.id, s.price);
  return list;
}

/** as "Saqlash" sends it and the sheet gives it back */
function saved(): PriceList {
  const parsed = parsePriceList(JSON.parse(JSON.stringify(typed())), 'v1');
  if (!parsed.ok) throw new Error(parsed.field);
  return rowsToPriceList(JSON.parse(JSON.stringify(priceListToRows(parsed.list, 'x'))))!.list;
}

async function setup() {
  const store = new MemoryPriceStore();
  await store.save(saved(), 'x');
  const prices = new CachedPrices(store, 60_000);
  const auth = usersAuth({ manager: { login: 'manager', name: 'manager', role: 'manager' } });
  const post = (path: string, body: unknown) =>
    new Request(`http://x/api/${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-test-staff': 'manager' },
      body: JSON.stringify(body),
    });
  const cost = async (lines: B2bLine[]) => {
    const r = await handleB2b(post('b2b', { lines }), {
      store: new MemoryCostSettingsStore(),
      prices,
      erp: null,
      auth,
      limiter: new RateLimiter(10_000, 60_000),
      now: () => new Date('2026-12-30T10:00:00Z'),
    });
    expect(r.status).toBe(200);
    return (await r.json()) as RequestCost;
  };
  return { cost, quote: (body: unknown) => handleQuote(post('quote', body), { prices, auth }) };
}
const none = { swap: {}, counts: {}, added: [] };

/** every model of the site in every colour, and in its smallest and largest size */
const VARIANTS = offeredModels().flatMap((t) => {
  const start = startParams(t);
  const s = sizeOptions(t);
  const at = (i: 0 | -1): Params => ({
    ...start,
    ...Object.fromEntries(
      Object.entries(s).flatMap(([k, v]) => (v.length > 0 ? [[k, v.at(i)!]] : [])),
    ),
  });
  const decors = collectionDecors(t, allMaterials);
  return [at(0), at(-1), ...decors.map((decor) => ({ ...start, decor }))].map((params) => ({
    t,
    params,
  }));
});

/** each piece of B2B's own, plain and with all it can have, then in every board it may be of */
const OWN = B2B_MODELS.flatMap((m) => {
  const p = newB2bPiece(m.id);
  const inside = { shelves: 1, drawers: 1, rail: true };
  const full = {
    ...p,
    castors: !p.castors,
    ...(p.sections.length > 0 ? { doors: 'full' as const, sections: [inside, inside] } : {}),
  };
  return [p, full];
});

const check = (r: RequestCost) => {
  expect(r.lines.flatMap((l) => l.cost.lines.filter((x) => x.source === 'demo'))).toEqual([]);
  expect(r.demo).toBe(0);
  expect(r.sell).toBeGreaterThan(0);
  for (const l of r.lines) {
    expect(l.problems).toEqual([]);
    expect(l.cost.unpriced).toBe(0);
  }
};

describe('ADR-060: with everything typed on /manager nothing is a trial any more', () => {
  it('the sheet keeps all of it, and nothing is left to enter', () => {
    const list = saved();
    expect(readiness(list, { offList: [], materials: [] }, true)).toEqual([]);
    expect(list.usdRate).toBe(12_345);
    expect(list.offerInfo).toEqual(typed().offerInfo);
    expect(list.confirmed).toEqual(typed().confirmed);
  });

  it('the site: every model, colour and the ends of its sizes has a whole price', async () => {
    const { cost, quote } = await setup();
    expect(VARIANTS.length).toBeGreaterThan(80);
    for (let i = 0; i < VARIANTS.length; i += 10)
      check(
        await cost(
          VARIANTS.slice(i, i + 10).map(({ t, params }, j) => ({
            id: `a${i + j}`,
            kind: 'site',
            quantity: 1,
            templateId: t.templateId,
            templateVersion: t.templateVersion,
            params,
            ...none,
          })),
        ),
      );
    for (const { t, params } of VARIANTS) {
      const r = await quote({
        templateId: t.templateId,
        templateVersion: t.templateVersion,
        params,
      });
      expect(r.status).toBe(200);
      const b = (await r.json()) as { total: number; demo?: boolean; demoBoards?: string[] };
      expect(b.total).toBeGreaterThan(0);
      expect(b.demoBoards ?? []).toEqual([]);
    }
  });

  it("B2B's own furniture has a customer's price, whatever is in it, in every board", async () => {
    const { cost } = await setup();
    const line = (piece: B2bPiece, i: number): B2bLine => ({
      id: `o${i}`,
      kind: 'own',
      quantity: 1,
      piece,
      ...none,
    });
    const r = await cost(OWN.map(line));
    check(r);
    expect(r.offerInfo.phone).toBe('+998 00 000 00 00');
    const boards = b2bBoards();
    const cabinet = OWN.find((p) => p.sections.length > 0)!;
    for (let i = 0; i < boards.length; i += 20)
      check(
        await cost(
          boards
            .slice(i, i + 20)
            .map((b, j) => line({ ...cabinet, body: b.id, front: b.id }, i + j)),
        ),
      );
  });
});
