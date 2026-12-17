import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { StatsSection, duration, hints, productNames, type StatsReport } from './StatsSection';
import { dayLabel, fillDays, niceTop } from './StatsCharts';
import { demoReport } from './statsDemo';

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
  days: [
    { day: '2026-12-01', visits: 10, submitted: 2 },
    { day: '2026-12-03', visits: 30, submitted: 5 },
  ],
  byHour: Array.from({ length: 24 }, (_, hour) => ({
    hour,
    visits: hour === 15 ? 40 : 2,
    submitted: hour === 15 ? 8 : 0,
  })),
};

describe('Statistika', () => {
  it('shows the totals, the funnel and plain-word hints', async () => {
    const asked: string[] = [];
    const fetchImpl = (async (url: string) => {
      asked.push(url);
      return new Response(JSON.stringify(REPORT), { status: 200 });
    }) as unknown as typeof fetch;
    render(<StatsSection fetchImpl={fetchImpl} />);
    await waitFor(() => expect(screen.getByTestId('stats-funnel-chart')).toBeTruthy());
    expect(asked[0]).toBe('/api/stats?days=30');
    const view = (v: string) =>
      fireEvent.change(screen.getByTestId('stats-view'), { target: { value: v } });
    view('table');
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
    view('who');
    const side = screen.getByTestId('stats-who').textContent ?? '';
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

  it('ADR-036: draws the funnel, where visits stopped, days and hours; tooltips on hover', async () => {
    const fetchImpl = (async () =>
      new Response(JSON.stringify(REPORT), { status: 200 })) as unknown as typeof fetch;
    render(<StatsSection fetchImpl={fetchImpl} />);
    await waitFor(() => expect(screen.getByTestId('stats-funnel-chart')).toBeTruthy());
    // one chart at a time, picked from the list
    const view = (v: string) =>
      fireEvent.change(screen.getByTestId('stats-view'), { target: { value: v } });
    view('exits');
    expect(screen.queryByTestId('stats-funnel-chart')).toBeNull();
    expect(screen.getByTestId('stats-worst').textContent).toContain("O'lcham");
    view('days');
    expect(screen.getByTestId('stats-trend')).toBeTruthy();
    view('hours');
    expect(screen.getByTestId('stats-hours')).toBeTruthy();
    view('backs');
    expect(screen.getByTestId('stats-backs').textContent).toContain('Rang');
    view('funnel');
    fireEvent.mouseEnter(screen.getByTestId('stats-step-size'));
    const tip = screen.getByRole('tooltip').textContent ?? '';
    expect(tip).toContain("Shu yerda to'xtagan: 40");
    fireEvent.click(screen.getByTestId('stats-step-size'));
    expect(screen.getByTestId('stats-step-size').getAttribute('aria-pressed')).toBe('true');
  });

  it('ADR-036: filters go to the server, the refresh button reloads', async () => {
    const asked: string[] = [];
    const fetchImpl = (async (url: string) => {
      asked.push(url);
      return new Response(JSON.stringify(REPORT), { status: 200 });
    }) as unknown as typeof fetch;
    render(<StatsSection fetchImpl={fetchImpl} />);
    await waitFor(() => expect(screen.getByTestId('stats-funnel-chart')).toBeTruthy());
    fireEvent.click(screen.getByTestId('stats-device-mobile'));
    await waitFor(() => expect(asked.at(-1)).toBe('/api/stats?days=30&device=mobile'));
    fireEvent.change(screen.getByTestId('stats-product'), { target: { value: 'modest-desk' } });
    await waitFor(() =>
      expect(asked.at(-1)).toBe('/api/stats?days=30&device=mobile&product=modest-desk'),
    );
    fireEvent.click(screen.getByTestId('stats-days-7'));
    await waitFor(() => expect(asked.at(-1)).toContain('days=7'));
    const n = asked.length;
    await waitFor(() =>
      expect((screen.getByTestId('stats-refresh') as HTMLButtonElement).disabled).toBe(false),
    );
    fireEvent.click(screen.getByTestId('stats-refresh'));
    await waitFor(() => expect(asked.length).toBe(n + 1));
  });

  it('ADR-036: chart helpers', () => {
    const days = fillDays(REPORT.days, '2026-11-30T19:00:00Z', '2026-12-04T10:00:00Z');
    expect(days.map((d) => d.day)).toEqual([
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
    ]);
    expect(days[1]).toEqual({ day: '2026-12-02', visits: 0, submitted: 0 });
    expect(dayLabel('2026-12-05')).toBe('5 dek');
    expect(niceTop(0)).toBe(2);
    expect(niceTop(7)).toBe(8);
    expect(niceTop(13)).toBe(15);
    expect(niceTop(140)).toBe(150);
  });

  it('ADR-036: the demo switch shows made-up numbers without reading or writing anything', async () => {
    const asked: string[] = [];
    const fetchImpl = (async (url: string) => {
      asked.push(url);
      return new Response(JSON.stringify({ ...REPORT, visits: 0 }), { status: 200 });
    }) as unknown as typeof fetch;
    render(<StatsSection fetchImpl={fetchImpl} />);
    await waitFor(() => expect(screen.getByTestId('stats-empty')).toBeTruthy());
    const before = asked.length;
    fireEvent.click(screen.getByTestId('stats-demo'));
    await waitFor(() => expect(screen.getByTestId('stats-funnel-chart')).toBeTruthy());
    expect(screen.getByTestId('stats-demo-banner').textContent).toContain('DEMO');
    fireEvent.click(screen.getByTestId('stats-device-mobile'));
    fireEvent.click(screen.getByTestId('stats-refresh'));
    expect(asked.length).toBe(before);
    fireEvent.click(screen.getByTestId('stats-demo'));
    await waitFor(() => expect(asked.length).toBe(before + 1));
    expect(screen.queryByTestId('stats-demo-banner')).toBeNull();
  });

  it('ADR-036: demo numbers make a sane funnel', () => {
    const r = demoReport(30, {}, 0, new Date('2026-12-15T10:00:00Z'));
    expect(r.days).toHaveLength(30);
    expect(r.visits).toBe(r.days.reduce((n, d) => n + d.visits, 0));
    const reached = r.screens.map((s) => s.reached);
    expect([...reached].sort((a, b) => b - a)).toEqual(reached);
    expect(r.submitted).toBe(reached.at(-1));
    expect(
      demoReport(30, { channel: 'kiosk' }, 0, new Date('2026-12-15T10:00:00Z')).visits,
    ).toBeLessThan(r.visits);
  });
});
