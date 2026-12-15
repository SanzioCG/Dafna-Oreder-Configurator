import { describe, expect, it } from 'vitest';
import { RateLimiter } from './rateLimit';
import {
  MemoryStatsStore,
  STATS_HEADER,
  backs,
  furthest,
  handleStats,
  parseFilter,
  parseVisit,
  rankOf,
  rowToVisit,
  summarize,
  visitToRow,
  type StatsDeps,
  type VisitReport,
} from './stats';
import type { StaffUser } from './staffAuth';

const visit = (over: Partial<VisitReport> = {}): VisitReport => ({
  v: 1,
  sid: 'abcdef123456',
  seq: 1,
  channel: 'site',
  device: 'mobile',
  lang: 'uz',
  product: 'wardrobe',
  model: 'modest-wardrobe',
  path: [
    ['products', 5],
    ['models', 10],
    ['size', 30],
  ],
  helps: 0,
  cart: 0,
  invalid: [],
  done: false,
  ...over,
});

const NOW = new Date('2026-12-11T10:00:00Z');
const deps = (
  user: StaffUser | null = null,
  store = new MemoryStatsStore(),
): StatsDeps & {
  store: MemoryStatsStore;
} => ({
  store,
  auth: async () => user,
  limiter: new RateLimiter(100, 60_000),
  now: () => NOW,
});
const post = (body: unknown) =>
  new Request('http://x/api/stats', { method: 'POST', body: JSON.stringify(body) });

describe('parseVisit', () => {
  it('accepts a well-formed beacon', () => {
    expect(parseVisit(visit())).toEqual(visit());
  });
  it('refuses anything that is not the contract', () => {
    expect(parseVisit(null)).toBeNull();
    expect(parseVisit(visit({ sid: 'X' }))).toBeNull();
    expect(parseVisit({ ...visit(), path: [['hack', 1]] })).toBeNull();
    expect(parseVisit(visit({ path: [] }))).toBeNull();
    expect(parseVisit({ ...visit(), product: '<script>' })).toBeNull();
    expect(parseVisit({ ...visit(), channel: 'other' })).toBeNull();
    expect(parseVisit({ ...visit(), seq: 0 })).toBeNull();
  });
  it('caps a stay and drops duplicate invalid screens', () => {
    const v = parseVisit({ ...visit(), path: [['size', 99999]], invalid: ['size', 'size'] });
    expect(v?.path).toEqual([['size', 1800]]);
    expect(v?.invalid).toEqual(['size']);
  });
});

describe('path helpers', () => {
  const path = visit({
    path: [
      ['size', 1],
      ['color', 1],
      ['size', 1],
      ['color', 1],
      ['review', 1],
      ['color', 1],
    ],
  }).path;
  it('furthest screen and the returns', () => {
    expect(furthest(path)).toBe('review');
    expect(backs(path)).toEqual([
      ['color', 'size'],
      ['review', 'color'],
    ]);
  });
});

describe("the funnel follows the model's own step order", () => {
  // a collection cabinet on the site: Joy -> Ichki -> Rang (src/steps.ts stepsFor)
  const cabinet = visit({
    path: [
      ['models', 3],
      ['size', 10],
      ['interior', 20],
      ['color', 15],
      ['hardware', 5],
      ['review', 9],
    ],
  }).path;
  it('a cabinet going forward never "goes back"', () => {
    expect(backs(cabinet)).toEqual([]);
    expect(furthest(cabinet)).toBe('review');
    const steps = ['size', 'interior', 'color', 'hardware', 'review'] as const;
    expect(backs(cabinet, rankOf([...steps]))).toEqual([]);
    // Rang -> Ichki is a real return
    const back = [...cabinet, ['interior', 4] as ['interior', number]];
    expect(backs(back)).toEqual([['review', 'interior']]);
    expect(backs([cabinet[2]!, cabinet[3]!, ['interior', 1]])).toEqual([['color', 'interior']]);
  });
  it('a model with another order (size, color, interior) is ranked by the steps it sent', () => {
    const steps = ['size', 'color', 'interior', 'review'] as const;
    const path = visit({
      path: [
        ['size', 1],
        ['color', 1],
        ['interior', 1],
      ],
    }).path;
    expect(backs(path, rankOf([...steps]))).toEqual([]);
    expect(furthest(path, rankOf([...steps]))).toBe('interior');
    // without its steps the site's order applies: Rang -> Ichki would be a return
    expect(backs(path)).toEqual([['color', 'interior']]);
  });
  it('the steps are validated, stored in the last column and read back', () => {
    const steps = ['size', 'color', 'interior', 'review'] as const;
    const v = parseVisit({ ...visit(), steps: [...steps] })!;
    expect(v.steps).toEqual(steps);
    expect(parseVisit({ ...visit(), steps: ['contact'] })).toBeNull();
    expect(parseVisit({ ...visit(), steps: ['size', 'size'] })).toBeNull();
    const row = visitToRow(
      {
        ...v,
        path: [
          ['size', 1],
          ['color', 1],
          ['interior', 1],
        ],
      },
      '2026-12-10T08:00:00.000Z',
    );
    expect(STATS_HEADER.at(-1)).toBe('Qadamlar');
    expect(row).toHaveLength(STATS_HEADER.length);
    expect(row.at(-1)).toBe('size color interior review');
    expect(row[12]).toBe(0);
    const back = rowToVisit(row)!;
    expect(backs(back.path, back.rank)).toEqual([]);
    // a row from before the column: the site's order
    expect(rowToVisit(row.slice(0, 17))!.rank).toBe(rankOf(undefined));
  });
});

describe('summarize', () => {
  const at = '2026-12-10T08:00:00.000Z';
  const rows = [
    STATS_HEADER,
    visitToRow(visit({ sid: 'aaaaaaaa1' }), at),
    // a later beacon of the same visit wins
    visitToRow(
      visit({
        sid: 'aaaaaaaa1',
        seq: 2,
        path: [
          ['products', 5],
          ['models', 10],
          ['size', 30],
          ['color', 60],
          ['size', 10],
          ['color', 20],
          ['review', 15],
          ['contact', 40],
          ['submitted', 3],
        ],
        done: true,
      }),
      at,
    ),
    visitToRow(visit({ sid: 'bbbbbbbb2', invalid: ['size'], device: 'desktop' }), at),
    visitToRow(visit({ sid: 'cccccccc3', path: [['products', 4]], product: undefined }), at),
    // outside the period
    visitToRow(visit({ sid: 'dddddddd4' }), '2026-10-01T00:00:00.000Z'),
  ];
  const r = summarize(rows, new Date('2026-12-01T00:00:00Z'), NOW);
  const screen = (s: string) => r.screens.find((x) => x.screen === s)!;

  it('counts each visit once, by its last beacon', () => {
    expect(r.visits).toBe(3);
    expect(r.submitted).toBe(1);
    expect(r.wentBack).toBe(1);
  });
  it('builds the funnel: reached, left, time, returns, invalid', () => {
    expect(screen('products').reached).toBe(3);
    expect(screen('size').reached).toBe(2);
    expect(screen('submitted').reached).toBe(1);
    expect(screen('size').left).toBe(1);
    expect(screen('products').left).toBe(1);
    expect(screen('color').medianS).toBe(80);
    expect(screen('size').returnedTo).toBe(1);
    expect(screen('size').invalid).toBe(1);
    expect(r.topBacks).toEqual([{ from: 'color', to: 'size', count: 1 }]);
  });
  it('splits by channel, device, product and day', () => {
    expect(r.byDevice).toEqual({
      mobile: { visits: 2, submitted: 1 },
      desktop: { visits: 1, submitted: 0 },
    });
    expect(r.byProduct[0]).toEqual({ product: 'wardrobe', visits: 2, submitted: 1 });
    expect(r.days).toEqual([{ day: '2026-12-10', visits: 3, submitted: 1 }]);
  });
  it('ADR-036: counts visits by the hour they started (Tashkent) and filters', () => {
    expect(r.byHour).toHaveLength(24);
    const busy = r.byHour.filter((h) => h.visits > 0);
    expect(busy.reduce((n, h) => n + h.visits, 0)).toBe(3);
    const mobile = summarize(rows, new Date('2026-12-01T00:00:00Z'), NOW, { device: 'mobile' });
    expect(mobile.visits).toBe(2);
    expect(mobile.filter).toEqual({ device: 'mobile' });
    const none = summarize(rows, new Date('2026-12-01T00:00:00Z'), NOW, { product: '—' });
    expect(none.visits).toBe(1);
    expect(none.screens.find((x) => x.screen === 'products')!.left).toBe(1);
  });
  it('ADR-036: reads only known filters from the query', () => {
    const q = (s: string) => parseFilter(new URLSearchParams(s));
    expect(q('channel=kiosk&device=tablet&product=wardrobe')).toEqual({
      channel: 'kiosk',
      device: 'tablet',
      product: 'wardrobe',
    });
    expect(q('channel=tv&device=watch&product=a%20b')).toEqual({});
  });
});

describe('handleStats', () => {
  it('stores a beacon as one anonymous row', async () => {
    const d = deps();
    const res = await handleStats(post(visit()), d);
    expect(res.status).toBe(204);
    expect(d.store.rows).toHaveLength(1);
    expect(d.store.rows[0]).toHaveLength(STATS_HEADER.length);
    expect(d.store.rows[0]![16]).toBe('products:5 models:10 size:30');
  });
  it('drops a bad, huge or rate-limited beacon without an error', async () => {
    const d = deps();
    expect((await handleStats(post({ nope: 1 }), d)).status).toBe(204);
    const big = new Request('http://x/api/stats', { method: 'POST', body: 'x'.repeat(20000) });
    expect((await handleStats(big, d)).status).toBe(204);
    const limited = { ...d, limiter: new RateLimiter(0, 60_000) };
    expect((await handleStats(post(visit()), limited)).status).toBe(204);
    expect(d.store.rows).toHaveLength(0);
  });
  it('the report is for the office: admin / manager, not operators or visitors', async () => {
    const get = new Request('http://x/api/stats?days=7');
    expect((await handleStats(get, deps(null))).status).toBe(401);
    const op = { login: 'o', name: 'O', role: 'operator' } as const;
    expect((await handleStats(get, deps(op))).status).toBe(403);
    const store = new MemoryStatsStore();
    await store.append([visitToRow(visit(), '2026-12-10T08:00:00.000Z')]);
    const res = await handleStats(get, deps({ login: 'm', name: 'M', role: 'manager' }, store));
    expect(res.status).toBe(200);
    expect(((await res.json()) as { visits: number }).visits).toBe(1);
    // ADR-031: the manager without money sees the report too (it holds no prices)
    const assistant = { login: 'a', name: 'A', role: 'assistant' } as const;
    expect((await handleStats(get, deps(assistant, store))).status).toBe(200);
  });
});
