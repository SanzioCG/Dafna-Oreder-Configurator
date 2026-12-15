import { SheetTab, type PriceSheetConfig } from './priceSheet';
import type { RateLimiter } from './rateLimit';
import { clientIp } from './rateLimit';
import { isOperator, type StaffUser } from './staffAuth';

/**
 * ADR-032: how far visitors get through the configurator, anonymously.
 *
 * The page keeps one small summary of the visit (screens in order, seconds on each, help
 * presses, invalid configurations) and sends it with navigator.sendBeacon when the tab is
 * hidden, closed or the application is sent:
 *
 *   POST /api/stats  VisitReport            -> 204 (public; rate-limited; no cookie)
 *   GET  /api/stats?days=30                 -> StatsReport (admin / manager signed in)
 *
 * No personal data: no IP, no phone, no name, no user agent. The visit id is random per page
 * load and is never stored in the browser. Each beacon is one row of the Google Sheet tab
 * "Statistika"; a visit sends a few (seq 1, 2, …) and the report keeps the last one.
 */

/**
 * the screens, in the order of the funnel: the site's collection models go Joy → Ichki → Rang
 * (src/steps.ts stepsFor). A visit that sends its model's own steps (`steps`) is ranked by them.
 */
export const SCREENS = [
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
export type Screen = (typeof SCREENS)[number];
const RANK = new Map<string, number>(SCREENS.map((s, i) => [s, i]));
export const isScreen = (s: unknown): s is Screen => typeof s === 'string' && RANK.has(s);
/** the configurator's steps (src/steps.ts keys); a model has some of them, in its own order */
const STEP_SCREENS = new Set<string>(['size', 'color', 'interior', 'hardware', 'review']);
const isStepScreen = (s: unknown): s is Screen => typeof s === 'string' && STEP_SCREENS.has(s);
type Rank = ReadonlyMap<string, number>;

/**
 * The funnel order of one visit: SCREENS, with the model's own steps in the order the model
 * shows them (they take the places those steps have in SCREENS). No steps: SCREENS.
 */
export function rankOf(steps: readonly Screen[] | undefined): Rank {
  if (!steps || steps.length === 0) return RANK;
  const slots = SCREENS.map((s, i) => (steps.includes(s) ? i : -1)).filter((i) => i >= 0);
  const order: string[] = [...SCREENS];
  slots.forEach((slot, k) => (order[slot] = steps[k]!));
  return new Map(order.map((s, i) => [s, i]));
}

export const STATS_TAB = 'Statistika';
export const STATS_HEADER = [
  'Vaqt',
  'Tashrif',
  'Seq',
  'Kanal',
  'Qurilma',
  'Til',
  'Mahsulot',
  'Model',
  'Eng uzoq qadam',
  'Oxirgi qadam',
  'Ariza',
  'Jami soniya',
  'Orqaga',
  'Yordam',
  'Savatga',
  'Xato qadamlar',
  "Yo'l",
  // appended (never inserted): the model's steps in its order; rows before it have none
  'Qadamlar',
];

export const MAX_PATH = 80;
/** one stay on a screen is capped (a tab left open all night is not "time spent") */
export const MAX_STAY_S = 30 * 60;
export const STATS_LIMIT = { limit: 60, windowMs: 10 * 60 * 1000 };

export interface VisitReport {
  v: 1;
  /** random per page load, 8..32 [a-z0-9] */
  sid: string;
  /** 1, 2, … - each beacon of the visit */
  seq: number;
  channel: 'site' | 'kiosk';
  device: 'mobile' | 'tablet' | 'desktop';
  lang: 'uz' | 'ru';
  product?: string;
  model?: string;
  /** the screens in order, with whole seconds on each */
  path: [Screen, number][];
  /** "Konsultant" presses */
  helps: number;
  /** products put into the cart */
  cart: number;
  /** screens where the configuration became invalid (red) */
  invalid: Screen[];
  done: boolean;
  /** the chosen model's configurator steps, in its order (size, interior, color, …) */
  steps?: Screen[];
}

const SAFE = /^[a-z0-9._-]{1,64}$/i;
const int = (v: unknown, max: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.round(v))) : null;

/** Validates a beacon body; null when anything is off (nothing is stored then). */
export function parseVisit(body: unknown): VisitReport | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  if (b.v !== 1) return null;
  if (typeof b.sid !== 'string' || !/^[a-z0-9]{8,32}$/.test(b.sid)) return null;
  const seq = int(b.seq, 1000);
  if (!seq) return null;
  if (b.channel !== 'site' && b.channel !== 'kiosk') return null;
  if (b.device !== 'mobile' && b.device !== 'tablet' && b.device !== 'desktop') return null;
  if (b.lang !== 'uz' && b.lang !== 'ru') return null;
  if (b.product !== undefined && (typeof b.product !== 'string' || !SAFE.test(b.product)))
    return null;
  if (b.model !== undefined && (typeof b.model !== 'string' || !SAFE.test(b.model))) return null;
  if (!Array.isArray(b.path) || b.path.length === 0 || b.path.length > MAX_PATH) return null;
  const path: [Screen, number][] = [];
  for (const p of b.path) {
    if (!Array.isArray(p) || p.length !== 2 || !isScreen(p[0])) return null;
    const s = int(p[1], MAX_STAY_S);
    if (s === null) return null;
    path.push([p[0], s]);
  }
  const helps = int(b.helps, 100);
  const cart = int(b.cart, 100);
  if (helps === null || cart === null) return null;
  if (!Array.isArray(b.invalid) || b.invalid.length > SCREENS.length || !b.invalid.every(isScreen))
    return null;
  if (typeof b.done !== 'boolean') return null;
  if (
    b.steps !== undefined &&
    (!Array.isArray(b.steps) ||
      b.steps.length > STEP_SCREENS.size ||
      !b.steps.every(isStepScreen) ||
      new Set(b.steps).size !== b.steps.length)
  )
    return null;
  return {
    v: 1,
    sid: b.sid,
    seq,
    channel: b.channel,
    device: b.device,
    lang: b.lang,
    ...(b.product ? { product: b.product } : {}),
    ...(b.model ? { model: b.model } : {}),
    path,
    helps,
    cart,
    invalid: [...new Set(b.invalid as Screen[])],
    done: b.done,
    ...(Array.isArray(b.steps) && b.steps.length > 0 ? { steps: b.steps as Screen[] } : {}),
  };
}

/** the furthest screen of the funnel the visit reached */
export const furthest = (path: [Screen, number][], rank: Rank = RANK): Screen =>
  path.reduce<Screen>(
    (best, [s]) => ((rank.get(s) ?? 0) > (rank.get(best) ?? 0) ? s : best),
    path[0]![0],
  );

/** moves to an earlier screen of the funnel ("went back") */
export const backs = (path: [Screen, number][], rank: Rank = RANK): [from: Screen, to: Screen][] =>
  path.flatMap(([s], i) =>
    i > 0 && (rank.get(s) ?? 0) < (rank.get(path[i - 1]![0]) ?? 0)
      ? [[path[i - 1]![0], s] as [Screen, Screen]]
      : [],
  );

const pathText = (path: [Screen, number][]) => path.map(([s, n]) => `${s}:${n}`).join(' ');
function parsePathText(text: string): [Screen, number][] {
  return text
    .split(/\s+/)
    .filter(Boolean)
    .flatMap((part) => {
      const [s, n] = part.split(':');
      return isScreen(s) && Number.isFinite(Number(n)) ? [[s, Number(n)] as [Screen, number]] : [];
    });
}

export function visitToRow(v: VisitReport, at: string): (string | number)[] {
  const last = v.path.at(-1)![0];
  const rank = rankOf(v.steps);
  return [
    at,
    v.sid,
    v.seq,
    v.channel,
    v.device,
    v.lang,
    v.product ?? '',
    v.model ?? '',
    furthest(v.path, rank),
    last,
    v.done ? 'ha' : '',
    v.path.reduce((n, [, s]) => n + s, 0),
    backs(v.path, rank).length,
    v.helps,
    v.cart,
    v.invalid.join(' '),
    pathText(v.path),
    (v.steps ?? []).join(' '),
  ];
}

/** a stored visit, as the report reads it back */
export interface StoredVisit {
  at: Date;
  sid: string;
  seq: number;
  channel: string;
  device: string;
  product: string;
  model: string;
  path: [Screen, number][];
  helps: number;
  invalid: Screen[];
  done: boolean;
  /** the visit's funnel order (its model's steps; SCREENS for rows without them) */
  rank: Rank;
}

export function rowToVisit(row: unknown[]): StoredVisit | null {
  const cell = (i: number) => String(row[i] ?? '');
  const at = new Date(cell(0));
  const path = parsePathText(cell(16));
  if (Number.isNaN(at.getTime()) || !cell(1) || path.length === 0) return null;
  return {
    at,
    sid: cell(1),
    seq: Number(cell(2)) || 0,
    channel: cell(3),
    device: cell(4),
    product: cell(6),
    model: cell(7),
    path,
    helps: Number(cell(13)) || 0,
    invalid: cell(15).split(/\s+/).filter(isScreen),
    done: cell(10) === 'ha',
    rank: rankOf(cell(17).split(/\s+/).filter(isStepScreen)),
  };
}

export interface ScreenStats {
  screen: Screen;
  /** visits that reached this screen or a later one */
  reached: number;
  /** visits that were on this screen */
  visited: number;
  /** visits (not sent) whose last screen this was */
  left: number;
  /** median seconds a visit spent on it (all its stays together) */
  medianS: number;
  /** visits that came back to it from a later screen */
  returnedTo: number;
  /** visits whose configuration turned invalid here */
  invalid: number;
}

export interface StatsReport {
  since: string;
  until: string;
  visits: number;
  submitted: number;
  /** visits that went back at least once */
  wentBack: number;
  /** visits that pressed "Konsultant" */
  askedHelp: number;
  medianTotalS: number;
  screens: ScreenStats[];
  /** the most common "from -> to" returns */
  topBacks: { from: Screen; to: Screen; count: number }[];
  byChannel: Record<string, { visits: number; submitted: number }>;
  byDevice: Record<string, { visits: number; submitted: number }>;
  byProduct: { product: string; visits: number; submitted: number }[];
  /** visits per day (Tashkent date) */
  days: { day: string; visits: number; submitted: number }[];
  /** visits by the hour they started, Tashkent time (24 entries, 0..23) */
  byHour: { hour: number; visits: number; submitted: number }[];
  /** the filters this report was made with (ADR-036) */
  filter: StatsFilter;
}

/** ADR-036: the report of one channel, device or product only; an empty field means all */
export interface StatsFilter {
  channel?: string;
  device?: string;
  product?: string;
}

/** the filters of GET /api/stats (?channel=&device=&product=); unknown values are dropped */
export function parseFilter(params: URLSearchParams): StatsFilter {
  const out: StatsFilter = {};
  const channel = params.get('channel');
  if (channel === 'site' || channel === 'kiosk') out.channel = channel;
  const device = params.get('device');
  if (device === 'mobile' || device === 'tablet' || device === 'desktop') out.device = device;
  const product = params.get('product');
  if (product && (product === '—' || SAFE.test(product))) out.product = product;
  return out;
}

function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : Math.round((s[m - 1]! + s[m]!) / 2);
}

const tashkentDay = (d: Date) => new Date(d.getTime() + 5 * 3600_000).toISOString().slice(0, 10);
const tashkentHour = (d: Date) => new Date(d.getTime() + 5 * 3600_000).getUTCHours();

/** The report of the visits between `since` and `until` (the last beacon of each visit). */
export function summarize(
  rows: unknown[][],
  since: Date,
  until: Date,
  filter: StatsFilter = {},
): StatsReport {
  const latest = new Map<string, StoredVisit>();
  const first = new Map<string, Date>();
  for (const row of rows) {
    const v = rowToVisit(row);
    if (!v || v.at < since || v.at > until) continue;
    const had = latest.get(v.sid);
    if (!had || v.seq > had.seq) latest.set(v.sid, v);
    const start = first.get(v.sid);
    if (!start || v.at < start) first.set(v.sid, v.at);
  }
  const visits = [...latest.values()].filter(
    (v) =>
      (!filter.channel || v.channel === filter.channel) &&
      (!filter.device || v.device === filter.device) &&
      (!filter.product || (v.product || '—') === filter.product),
  );
  const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, visits: 0, submitted: 0 }));
  for (const v of visits) {
    const h = hours[tashkentHour(first.get(v.sid) ?? v.at)]!;
    h.visits += 1;
    if (v.done) h.submitted += 1;
  }
  const tally = (key: (v: StoredVisit) => string) => {
    const out: Record<string, { visits: number; submitted: number }> = {};
    for (const v of visits) {
      const k = key(v) || '—';
      const t = (out[k] ??= { visits: 0, submitted: 0 });
      t.visits += 1;
      if (v.done) t.submitted += 1;
    }
    return out;
  };
  const screens: ScreenStats[] = SCREENS.map((screen) => {
    const on = visits.filter((v) => v.path.some(([s]) => s === screen));
    return {
      screen,
      reached: visits.filter(
        (v) => (v.rank.get(furthest(v.path, v.rank)) ?? 0) >= (v.rank.get(screen) ?? 0),
      ).length,
      visited: on.length,
      left: visits.filter((v) => !v.done && v.path.at(-1)![0] === screen).length,
      medianS: median(
        on.map((v) => v.path.reduce((n, [s, sec]) => (s === screen ? n + sec : n), 0)),
      ),
      returnedTo: visits.filter((v) => backs(v.path, v.rank).some(([, to]) => to === screen))
        .length,
      invalid: visits.filter((v) => v.invalid.includes(screen)).length,
    };
  });
  const backCounts = new Map<string, number>();
  for (const v of visits) {
    for (const key of new Set(backs(v.path, v.rank).map(([f, t]) => `${f}>${t}`)))
      backCounts.set(key, (backCounts.get(key) ?? 0) + 1);
  }
  const topBacks = [...backCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([k, count]) => {
      const [from, to] = k.split('>') as [Screen, Screen];
      return { from, to, count };
    });
  const products = tally((v) => v.product);
  const days = tally((v) => tashkentDay(v.at));
  return {
    since: since.toISOString(),
    until: until.toISOString(),
    visits: visits.length,
    submitted: visits.filter((v) => v.done).length,
    wentBack: visits.filter((v) => backs(v.path, v.rank).length > 0).length,
    askedHelp: visits.filter((v) => v.helps > 0).length,
    medianTotalS: median(visits.map((v) => v.path.reduce((n, [, s]) => n + s, 0))),
    screens,
    topBacks,
    byChannel: tally((v) => v.channel),
    byDevice: tally((v) => v.device),
    byProduct: Object.entries(products)
      .map(([product, t]) => ({ product, ...t }))
      .sort((a, b) => b.visits - a.visits),
    days: Object.entries(days)
      .map(([day, t]) => ({ day, ...t }))
      .sort((a, b) => a.day.localeCompare(b.day)),
    byHour: hours,
    filter,
  };
}

export interface StatsStore {
  append(rows: (string | number)[][]): Promise<void>;
  read(): Promise<unknown[][]>;
}

export class MemoryStatsStore implements StatsStore {
  rows: unknown[][] = [];
  async append(rows: (string | number)[][]) {
    this.rows.push(...rows);
  }
  async read() {
    return this.rows;
  }
}

/** The "Statistika" tab: rows appended, never rewritten; the header goes in first. */
export class GoogleSheetsStatsStore implements StatsStore {
  private readonly tab: SheetTab;
  private headed = false;
  constructor(config: PriceSheetConfig) {
    this.tab = new SheetTab(config, STATS_TAB);
  }
  async append(rows: (string | number)[][]) {
    if (!this.headed) {
      const first = await this.tab.read('A1:A1');
      if (first.length === 0) rows = [STATS_HEADER, ...rows];
      this.headed = true;
    }
    await this.tab.append(rows);
  }
  read() {
    return this.tab.read('A1:R');
  }
}

export interface StatsDeps {
  store: StatsStore;
  auth: (req: Request) => Promise<StaffUser | null>;
  limiter: RateLimiter;
  now: () => Date;
  log?: (event: string, detail?: Record<string, unknown>) => void;
}

export const MAX_DAYS = 365;
const MAX_BODY = 8 * 1024;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

export async function handleStats(req: Request, deps: StatsDeps): Promise<Response> {
  if (req.method === 'POST') {
    // the beacon: anyone; a bad or limited one is dropped silently (204 either way)
    if (!deps.limiter.take(clientIp(req))) return new Response(null, { status: 204 });
    const text = await req.text().catch(() => '');
    if (text.length > MAX_BODY) return new Response(null, { status: 204 });
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return new Response(null, { status: 204 });
    }
    const visit = parseVisit(body);
    if (!visit) return new Response(null, { status: 204 });
    try {
      await deps.store.append([visitToRow(visit, deps.now().toISOString())]);
    } catch (e) {
      deps.log?.('stats_append_failed', { message: (e as Error).message });
    }
    return new Response(null, { status: 204 });
  }
  if (req.method === 'GET') {
    const user = await deps.auth(req);
    if (!user) return json(401, { error: { code: 'unauthorized' } });
    if (isOperator(user)) return json(403, { error: { code: 'forbidden' } });
    const params = new URL(req.url).searchParams;
    const days = Math.max(1, Math.min(MAX_DAYS, Number(params.get('days')) || 30));
    const until = deps.now();
    const since = new Date(until.getTime() - days * 24 * 3600_000);
    try {
      const rows = await deps.store.read();
      return json(200, summarize(rows, since, until, parseFilter(params)));
    } catch (e) {
      deps.log?.('stats_read_failed', { message: (e as Error).message });
      return json(502, { error: { code: 'storage_failed' } });
    }
  }
  return json(405, { error: { code: 'method_not_allowed' } });
}
