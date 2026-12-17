import type { StatsFilter, StatsReport } from './StatsSection';

/**
 * ADR-036 update: made-up numbers for the "Demo" switch of "Statistika", so the charts can be
 * looked at before real visits come in. Built in the browser only: nothing is sent or stored.
 * `round` changes the numbers a little on each "Yangilash", so the motion can be seen too.
 */
const SCREENS = [
  'products',
  'models',
  'size',
  'interior',
  'color',
  'hardware',
  'review',
  'contact',
  'submitted',
] as const;
/** the share of visits that get this far */
const KEEP = [1, 0.86, 0.71, 0.6, 0.52, 0.41, 0.33, 0.24, 0.13];
const TIME = [14, 22, 75, 48, 96, 40, 35, 58, 0];
const PRODUCTS: [string, number][] = [
  ['modest-desk', 0.38],
  ['modest-combined', 0.24],
  ['wardrobe', 0.22],
  ['—', 0.16],
];

/** a small repeatable random: the same day gives the same number */
function noise(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export function demoReport(
  days: number,
  filter: StatsFilter = {},
  round = 0,
  now = new Date(),
): StatsReport {
  const factor =
    (filter.channel === 'kiosk' ? 0.3 : filter.channel === 'site' ? 0.7 : 1) *
    (filter.device === 'mobile'
      ? 0.6
      : filter.device === 'desktop'
        ? 0.3
        : filter.device === 'tablet'
          ? 0.1
          : 1) *
    (filter.product ? (PRODUCTS.find(([p]) => p === filter.product)?.[1] ?? 0.2) : 1);
  const day0 = Math.floor(now.getTime() / 86_400_000);
  const perDay = Array.from({ length: days }, (_, i) => {
    const d = day0 - days + 1 + i;
    const weekday = new Date(d * 86_400_000).getUTCDay();
    const base = 30 + 18 * noise(d) + (weekday === 0 || weekday === 6 ? 14 : 0) + i * 0.3;
    const last = i === days - 1 ? round * 2 : 0;
    return Math.max(1, Math.round((base + last) * factor));
  });
  const visits = perDay.reduce((a, b) => a + b, 0);
  const wobble = (k: number) => 1 + (noise(round * 31 + k) - 0.5) * 0.08;
  const reached = KEEP.map((k, i) =>
    Math.min(visits, Math.round(visits * Math.min(1, k * (i ? wobble(i) : 1)))),
  );
  for (let i = 1; i < reached.length; i++) reached[i] = Math.min(reached[i]!, reached[i - 1]!);
  const submitted = reached.at(-1)!;
  const screens = SCREENS.map((screen, i) => {
    const next = reached[i + 1] ?? reached[i]!;
    return {
      screen,
      reached: reached[i]!,
      visited: reached[i]!,
      left: screen === 'submitted' ? 0 : reached[i]! - next,
      medianS: TIME[i]!,
      returnedTo:
        screen === 'size'
          ? Math.round(visits * 0.12)
          : screen === 'color'
            ? Math.round(visits * 0.06)
            : 0,
      invalid: screen === 'size' ? Math.round(visits * 0.05) : 0,
    };
  });
  const dayList = perDay.map((v, i) => {
    const d = new Date((day0 - days + 1 + i) * 86_400_000).toISOString().slice(0, 10);
    return { day: d, visits: v, submitted: Math.round(v * (0.1 + 0.06 * noise(i + 7))) };
  });
  // the day's shape: little at night, a peak after work (Tashkent hours)
  const shape = Array.from({ length: 24 }, (_, h) =>
    h < 7 ? 0.1 : h < 10 ? 0.6 : h < 13 ? 1 : h < 17 ? 0.9 : h < 22 ? 1.4 : 0.4,
  );
  const sum = shape.reduce((a, b) => a + b, 0);
  const byHour = shape.map((s, hour) => {
    const v = Math.round((visits * s) / sum);
    return { hour, visits: v, submitted: Math.round(v * 0.13) };
  });
  const split = (parts: [string, number][]) =>
    Object.fromEntries(
      parts.map(([k, s]) => [
        k,
        { visits: Math.round(visits * s), submitted: Math.round(submitted * s) },
      ]),
    );
  return {
    since: new Date((day0 - days + 1) * 86_400_000).toISOString(),
    until: now.toISOString(),
    visits,
    submitted,
    wentBack: Math.round(visits * 0.18),
    askedHelp: Math.round(visits * 0.04),
    medianTotalS: 290,
    screens,
    topBacks: [
      { from: 'color', to: 'size', count: Math.round(visits * 0.09) },
      { from: 'review', to: 'color', count: Math.round(visits * 0.05) },
      { from: 'interior', to: 'size', count: Math.round(visits * 0.03) },
    ],
    byChannel: filter.channel
      ? split([[filter.channel, 1]])
      : split([
          ['site', 0.7],
          ['kiosk', 0.3],
        ]),
    byDevice: filter.device
      ? split([[filter.device, 1]])
      : split([
          ['mobile', 0.6],
          ['desktop', 0.3],
          ['tablet', 0.1],
        ]),
    byProduct: (filter.product ? [[filter.product, 1] as [string, number]] : PRODUCTS).map(
      ([product, s]) => ({
        product,
        visits: Math.round(visits * s),
        submitted: Math.round(submitted * s),
      }),
    ),
    days: dayList,
    byHour,
  };
}
