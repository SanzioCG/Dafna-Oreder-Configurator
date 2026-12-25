// @vitest-environment node
import { currentTemplate, defaultParams, type CostSettings } from '@dafna/engine';
import { describe, expect, it } from 'vitest';
import {
  MemoryCostSettingsStore,
  handleB2b,
  parseSettings,
  rowsToSettings,
  settingsToRows,
  type B2bDeps,
  type CostReport,
} from './b2bCost';
import { CachedPrices, MemoryPriceStore } from './prices';
import { RateLimiter } from './rateLimit';
import { usersAuth } from './testAuth';

const user = (role: 'admin' | 'manager' | 'assistant' | 'operator') => ({
  login: role,
  name: role,
  role,
});
const desk = currentTemplate('modest-workdesk-1')!;
const ask = {
  templateId: desk.templateId,
  templateVersion: desk.templateVersion,
  params: defaultParams(desk),
};
const settings: CostSettings = {
  off: ['hw_foot'],
  extra: [{ id: 'b_1', name: 'Qadoq', basis: 'product', products: ['desk'], price: 20_000 }],
};

function setup() {
  const store = new MemoryPriceStore();
  const deps: B2bDeps = {
    store: new MemoryCostSettingsStore(),
    prices: new CachedPrices(store, 0),
    auth: usersAuth({
      admin: user('admin'),
      manager: user('manager'),
      assistant: user('assistant'),
      operator: user('operator'),
    }),
    limiter: new RateLimiter(1000, 60_000),
    now: () => new Date('2026-12-25T10:00:00Z'),
  };
  const call = (method: string, who: string, body?: unknown) =>
    handleB2b(
      new Request('http://x/api/b2b', {
        method,
        headers: { 'x-test-staff': who },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      deps,
    );
  return { call };
}

describe('ADR-047 /api/b2b', () => {
  it('only staff who see money get the cost', async () => {
    const { call } = setup();
    expect((await call('POST', '', ask)).status).toBe(401);
    for (const who of ['assistant', 'operator'])
      for (const [m, b] of [['GET'], ['POST', ask], ['PUT', { settings, version: 'x' }]] as const)
        expect((await call(m, who, b)).status).toBe(403);
    expect((await call('POST', 'manager', ask)).status).toBe(200);
  });

  it('many pieces share the sheets: one piece costs less than alone', async () => {
    const { call } = setup();
    const r = (await (await call('POST', 'admin', { ...ask, quantity: 10 })).json()) as CostReport;
    expect(r.orderTotal).toBe(r.total * 10);
    expect(r.total).toBeLessThan(r.alone);
    expect(r.boards.every((b) => Number.isInteger(b.sheets))).toBe(true);
    expect(r.uncounted.length).toBeGreaterThan(0);
    expect(r.demo).toBe(r.total);
  });

  it('the settings sent with the question count at once', async () => {
    const { call } = setup();
    const of = async (s?: CostSettings) =>
      (await (await call('POST', 'admin', { ...ask, settings: s })).json()) as CostReport;
    const [plain, own] = [await of(), await of(settings)];
    const feet = plain.lines.find((l) => l.item === 'hw_foot')!.cost;
    expect(own.total).toBe(plain.total - feet + 20_000);
  });

  it('refuses what is not a product or a quantity', async () => {
    const { call } = setup();
    for (const bad of [
      { ...ask, templateId: '__proto__' },
      { ...ask, params: null },
      { ...ask, quantity: 0 },
      { ...ask, quantity: 201 },
      { ...ask, quantity: 1.5 },
      { ...ask, settings: { off: 'all' } },
    ])
      expect((await call('POST', 'admin', bad)).status).toBe(400);
    const huge = { ...ask, params: { ...ask.params, width: 99_999 } };
    const r = (await (await call('POST', 'admin', huge)).json()) as CostReport;
    expect(r.problems).toContain('configuration');
  });

  it('saved settings come back; an older page does not undo them', async () => {
    const { call } = setup();
    const first = (await (await call('GET', 'admin')).json()) as { version: string };
    const save = { settings, version: first.version };
    expect(await (await call('PUT', 'manager', save)).json()).toMatchObject({ settings });
    const late = await call('PUT', 'admin', save);
    expect(late.status).toBe(409);
    expect(await late.json()).toMatchObject({ error: { code: 'conflict' }, settings });
    expect((await call('PUT', 'admin', { settings })).status).toBe(400);
  });

  it('the settings survive the sheet; a broken row is left out', () => {
    const rows = settingsToRows(settings, '2026-12-25 15:00');
    expect(rowsToSettings(rows)).toEqual(settings);
    expect(rowsToSettings([...rows, ['band', 'b_2', '', 'x', 'm2', '']])).toEqual(settings);
    expect(rowsToSettings([])).toEqual({ off: [], extra: [] });
  });

  it('checks an item: its id, unit, amount and products', () => {
    const with1 = (patch: object) =>
      parseSettings({ off: [], extra: [{ ...settings.extra[0], ...patch }] });
    expect(with1({})).not.toBeNull();
    for (const bad of [
      { id: 's_labor' },
      { name: ' ' },
      { basis: 'manual_m' },
      { price: -1 },
      { basis: 'pct', price: 101 },
      { products: ['sofa'] },
    ])
      expect(with1(bad), JSON.stringify(bad)).toBeNull();
    expect(parseSettings({ off: [], extra: [settings.extra[0], settings.extra[0]] })).toBeNull();
  });
});
