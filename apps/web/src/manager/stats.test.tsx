import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { StatsSection, duration, hints, productNames, type StatsReport } from './StatsSection';

afterEach(cleanup);

const screens = (
  [
    'products',
    'models',
    'size',
    'interior',
    'color',
    'hardware',
    'review',
    'contact',
    'submitted',
  ] as const
).map((s, i) => ({
  screen: s,
  reached: 100 - i * 10,
  visited: 100 - i * 10,
  left: s === 'size' ? 40 : 2,
  medianS: s === 'color' ? 240 : 20,
  returnedTo: s === 'size' ? 15 : 0,
  invalid: s === 'size' ? 20 : 0,
}));
const REPORT: StatsReport = {
  since: '2026-11-11T00:00:00Z',
  until: '2026-12-11T00:00:00Z',
  visits: 100,
  submitted: 20,
  wentBack: 30,
  askedHelp: 0,
  medianTotalS: 185,
  screens,
  topBacks: [{ from: 'color', to: 'size', count: 15 }],
  byChannel: { site: { visits: 100, submitted: 20 } },
  byDevice: { mobile: { visits: 70, submitted: 10 }, desktop: { visits: 30, submitted: 10 } },
  byProduct: [
    { product: 'modest-desk', visits: 60, submitted: 12 },
    { product: 'modest-combined', visits: 40, submitted: 8 },
  ],
  days: [],
};

describe('Statistika', () => {
  it('shows the totals, the funnel and plain-word hints', async () => {
    const asked: string[] = [];
    const fetchImpl = (async (url: string) => {
      asked.push(url);
      return new Response(JSON.stringify(REPORT), { status: 200 });
    }) as unknown as typeof fetch;
    render(<StatsSection fetchImpl={fetchImpl} />);
    await waitFor(() => expect(screen.getByTestId('stats-funnel')).toBeTruthy());
    expect(asked[0]).toBe('/api/stats?days=30');
    expect(screen.getByTestId('stats-submitted').textContent).toContain('20%');
    expect(screen.getByTestId('stats-row-size').textContent).toContain('40');
    const tips = screen.getByTestId('stats-hints').textContent ?? '';
    expect(tips).toContain("«O'lcham» qadamida");
    expect(tips).toContain('«Rang» qadamida odatda 4 daq');
    // the site's step order: Joy, Ichki, Rang
    const rows = [...screen.getByTestId('stats-funnel').querySelectorAll('tbody tr')];
    expect(rows.slice(2, 5).map((r) => r.getAttribute('data-testid'))).toEqual([
      'stats-row-size',
      'stats-row-interior',
      'stats-row-color',
    ]);
    // products by their names on the site, not their ids
    const side = document.querySelector('.mgr-home-side')!.textContent ?? '';
    expect(side).not.toContain('modest-desk');
    expect(side).toContain(productNames(['modest-desk'])['modest-desk']);
  });

  it('an operator is told the report is not theirs', async () => {
    const fetchImpl = (async () => new Response('{}', { status: 403 })) as unknown as typeof fetch;
    render(<StatsSection fetchImpl={fetchImpl} />);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('admin'));
  });

  it('helpers', () => {
    expect(duration(45)).toBe('45 s');
    expect(duration(75)).toBe('1 daq 15 s');
    expect(hints({ ...REPORT, screens: [], topBacks: [] })).toEqual([]);
    const names = productNames(['modest-desk', 'modest-combined', 'wardrobe', 'gone']);
    expect(names['modest-desk']).toMatch(/MODEST/);
    expect(names['modest-combined']).toMatch(/MODEST/);
    expect(names.wardrobe).toBe('Shkaf');
    expect(names.gone).toBeUndefined();
  });
});
