import { useCallback, useEffect, useState } from 'react';
import { currentTemplate } from '@dafna/engine';
import { modelName } from '../state/models';
import {
  Chips,
  ColumnChart,
  FunnelChart,
  TrendChart,
  fillDays,
  useCountUp,
  type ColumnDatum,
  type FunnelStep,
} from './StatsCharts';
import { demoReport } from './statsDemo';

/**
 * ADR-032 "Statistika" (admin, manager): how far the site's visitors get, where they leave,
 * where they spend long, go back or see a red (invalid) configuration. Anonymous: one row per
 * visit in the Google Sheet tab "Statistika" (no phone, name or IP). Staff mode is not counted.
 */
type Screen =
  | 'products'
  | 'models'
  | 'size'
  | 'interior'
  | 'color'
  | 'hardware'
  | 'review'
  | 'contact'
  | 'submitted';

interface ScreenStats {
  screen: Screen;
  reached: number;
  visited: number;
  left: number;
  medianS: number;
  returnedTo: number;
  invalid: number;
}
type Tally = Record<string, { visits: number; submitted: number }>;
export interface StatsReport {
  since: string;
  until: string;
  visits: number;
  submitted: number;
  wentBack: number;
  askedHelp: number;
  medianTotalS: number;
  screens: ScreenStats[];
  topBacks: { from: Screen; to: Screen; count: number }[];
  byChannel: Tally;
  byDevice: Tally;
  byProduct: { product: string; visits: number; submitted: number }[];
  days: { day: string; visits: number; submitted: number }[];
  /** ADR-036: visits by the hour they started (Tashkent); older servers leave it out */
  byHour?: { hour: number; visits: number; submitted: number }[];
}

export const SCREEN_LABEL: Record<Screen, string> = {
  products: 'Mahsulot tanlash',
  models: 'Model tanlash',
  size: "O'lcham",
  color: 'Rang',
  interior: 'Ichki',
  hardware: 'Mexanizmlar',
  review: "Ko'rib chiqish",
  contact: 'Aloqa formasi',
  submitted: 'Ariza yuborildi',
};
const CHANNEL: Record<string, string> = { site: 'Sayt', kiosk: 'Kiosk' };
const DEVICE: Record<string, string> = {
  mobile: 'Telefon',
  tablet: 'Planshet',
  desktop: 'Kompyuter',
};
const PERIODS = [
  { value: 1, label: 'Bugun' },
  { value: 7, label: '7 kun' },
  { value: 30, label: '30 kun' },
  { value: 90, label: '90 kun' },
];
/** ADR-036: one chart, its view picked from a list (founder 2026-12-15: not many charts) */
const VIEWS = [
  { id: 'funnel', label: 'Qayergacha borishdi', title: 'Qayergacha borishdi' },
  { id: 'exits', label: "Qayerda to'xtab qolishdi", title: "Qayerda to'xtab qolishdi" },
  { id: 'days', label: "Kunlar bo'yicha", title: "Kunlar bo'yicha" },
  { id: 'hours', label: "Soatlar bo'yicha", title: 'Qaysi soatlarda kirishadi' },
  { id: 'backs', label: 'Orqaga qaytishlar', title: 'Qayerdan qayerga qaytishadi' },
  { id: 'who', label: 'Kanal, qurilma, mahsulot', title: 'Kim kirgan' },
  { id: 'table', label: 'Jadval', title: "Qadamlar bo'yicha jadval" },
] as const;
type View = (typeof VIEWS)[number]['id'];
/** ADR-036: the report reloads itself this often while the tab is open */
export const REFRESH_MS = 60_000;

/** 75 -> "1 daq 15 s" */
export function duration(s: number): string {
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  const rest = s % 60;
  return rest ? `${m} daq ${rest} s` : `${m} daq`;
}
const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : '—');

/** ADR-036: the report of one channel, device or product; an empty field means all */
export interface StatsFilter {
  channel?: string;
  device?: string;
  product?: string;
}

export async function loadStats(
  days: number,
  fetchImpl: typeof fetch = fetch,
  filter: StatsFilter = {},
): Promise<{ ok: true; value: StatsReport } | { ok: false; status: number }> {
  const q = new URLSearchParams({ days: String(days) });
  for (const k of ['channel', 'device', 'product'] as const) if (filter[k]) q.set(k, filter[k]);
  try {
    const res = await fetchImpl(`/api/stats?${q.toString()}`, { credentials: 'same-origin' });
    if (!res.ok) return { ok: false, status: res.status };
    return { ok: true, value: (await res.json()) as StatsReport };
  } catch {
    return { ok: false, status: 0 };
  }
}

const ERROR: Record<number, string> = {
  401: 'Qayta kiring.',
  403: "Statistika faqat admin va menejerga ko'rinadi.",
};

/**
 * The screens where most visits get stuck: long time (well above the others), many returns to
 * it, or a red configuration. Plain words for the office, not numbers only.
 */
export function hints(r: StatsReport): string[] {
  const out: string[] = [];
  const steps = r.screens.filter((s) => s.visited >= 5 && s.screen !== 'submitted');
  const leaving = steps
    .map((s) => ({ s, share: s.left / s.visited }))
    .filter((x) => x.share >= 0.3)
    .sort((a, b) => b.share - a.share)[0];
  if (leaving)
    out.push(
      `«${SCREEN_LABEL[leaving.s.screen]}» qadamida tashriflarning ${pct(leaving.s.left, leaving.s.visited)} chiqib ketgan.`,
    );
  const times = steps.map((s) => s.medianS).sort((a, b) => a - b);
  const typical = times[Math.floor(times.length / 2)] ?? 0;
  const slow = steps
    .filter((s) => typical > 0 && s.medianS >= typical * 2 && s.medianS >= 30)
    .sort((a, b) => b.medianS - a.medianS)[0];
  if (slow)
    out.push(
      `«${SCREEN_LABEL[slow.screen]}» qadamida odatda ${duration(slow.medianS)} o'tkazishadi — boshqalaridan ancha uzoq.`,
    );
  const back = r.topBacks[0];
  if (back && r.visits > 0 && back.count / r.visits >= 0.1)
    out.push(
      `${pct(back.count, r.visits)} tashrif «${SCREEN_LABEL[back.from]}» dan «${SCREEN_LABEL[back.to]}» ga qaytgan.`,
    );
  const red = steps
    .filter((s) => s.invalid / s.visited >= 0.15)
    .sort((a, b) => b.invalid - a.invalid)[0];
  if (red)
    out.push(
      `«${SCREEN_LABEL[red.screen]}» qadamida ${pct(red.invalid, red.visited)} tashrifda konfiguratsiya xato (qizil) bo'lgan.`,
    );
  return out;
}

/** "14:05" in Tashkent time */
const clock = (d: Date) => new Date(d.getTime() + 5 * 3600_000).toISOString().slice(11, 16);

function Kpi({
  id,
  label,
  value,
  format = String,
  sub,
  tone,
}: {
  id: string;
  label: string;
  value: number;
  format?: (n: number) => string;
  sub: string;
  tone: string;
}) {
  const shown = useCountUp(value);
  return (
    <div className="mgr-card mgr-stat" data-testid={`stats-${id}`}>
      <span className="mgr-stat-label">
        <i data-tone={tone} aria-hidden="true" />
        {label}
      </span>
      <strong>{format(shown)}</strong>
      <small>{sub}</small>
    </div>
  );
}

export function StatsSection({ fetchImpl }: { fetchImpl?: typeof fetch }) {
  const [days, setDays] = useState(30);
  const [channel, setChannel] = useState('');
  const [device, setDevice] = useState('');
  const [product, setProduct] = useState('');
  const [report, setReport] = useState<StatsReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [updated, setUpdated] = useState<Date | null>(null);
  const [tick, setTick] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<View>('funnel');
  /** ADR-036 update: made-up numbers to look at the charts; nothing is read or written */
  const [demo, setDemo] = useState(false);
  /** product ids seen in any report of this page, so the list does not shrink when filtered */
  const [knownProducts, setKnownProducts] = useState<string[]>([]);

  const refresh = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    if (demo) {
      const value = demoReport(days, { channel, device, product }, tick);
      setReport(value);
      setError(null);
      setUpdated(new Date());
      setKnownProducts((had) => {
        const ids = value.byProduct.map((p) => p.product).filter((p) => !had.includes(p));
        return ids.length ? [...had, ...ids] : had;
      });
      return;
    }
    let live = true;
    setLoading(true);
    void loadStats(days, fetchImpl, { channel, device, product }).then((r) => {
      if (!live) return;
      setLoading(false);
      if (r.ok) {
        // the old report stays on screen while the new one loads: the charts glide to it
        setReport(r.value);
        setError(null);
        setUpdated(new Date());
        setKnownProducts((had) => {
          const ids = r.value.byProduct.map((p) => p.product).filter((p) => !had.includes(p));
          return ids.length ? [...had, ...ids] : had;
        });
      } else {
        setReport(null);
        setError(ERROR[r.status] ?? "Statistikani o'qib bo'lmadi. Keyinroq urinib ko'ring.");
      }
    });
    return () => {
      live = false;
    };
  }, [days, channel, device, product, fetchImpl, tick, demo]);

  // live: reload every minute while this tab is visible
  useEffect(() => {
    const id = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') refresh();
    }, REFRESH_MS);
    return () => clearInterval(id);
  }, [refresh]);

  const r = report;
  const tips = r ? hints(r) : [];
  const filtered = Boolean(channel || device || product);
  const names = productNames(knownProducts);
  const steps: FunnelStep[] = r
    ? r.screens.map((s) => ({
        id: s.screen,
        label: SCREEN_LABEL[s.screen],
        reached: s.reached,
        detail: [
          `Yetib kelgan: ${s.reached} (${pct(s.reached, r.visits)})`,
          ...(s.screen === 'submitted' ? [] : [`Shu yerda to'xtagan: ${s.left}`]),
          `Vaqt (mediana): ${s.visited ? duration(s.medianS) : '—'}`,
          `Qaytib kelgan: ${s.returnedTo}`,
          `Xato (qizil): ${s.invalid}`,
        ],
      }))
    : [];
  const exits: ColumnDatum[] = r
    ? r.screens
        .filter((s) => s.screen !== 'submitted')
        .map((s) => ({
          id: s.screen,
          label: SCREEN_LABEL[s.screen],
          short: SCREEN_LABEL[s.screen].split(' ')[0]!,
          value: s.left,
          tip: [
            `To'xtab qolgan: ${s.left}`,
            `shu qadamda bo'lganlarning ${pct(s.left, s.visited)}`,
          ],
        }))
    : [];
  const hours: ColumnDatum[] = (r?.byHour ?? []).map((h) => ({
    id: String(h.hour),
    label: `${String(h.hour).padStart(2, '0')}:00–${String(h.hour).padStart(2, '0')}:59`,
    short: h.hour % 3 === 0 ? String(h.hour) : '',
    value: h.visits,
    tip: [`Tashriflar: ${h.visits}`, `Arizalar: ${h.submitted}`],
  }));
  const worst = r
    ? [...r.screens].filter((s) => s.screen !== 'submitted').sort((a, b) => b.left - a.left)[0]
    : undefined;

  return (
    <section className="mgr-section" data-testid="mgr-stats">
      <header className="mgr-section-head">
        <div>
          <h2>Statistika</h2>
          <p className="mgr-note">
            Saytga kirganlar qaysi qadamgacha yetgani, qayerda to&apos;xtab qolgani va qayerda
            qiynalgani. Anonim: telefon, ism yoki IP yozilmaydi; xodim rejimi hisobga olinmaydi.
          </p>
        </div>
        <div className="st-live">
          <span className="st-live-dot" data-loading={loading || undefined} aria-hidden="true" />
          <span className="mgr-note" data-testid="stats-updated">
            {updated ? `Yangilandi ${clock(updated)}` : 'Yuklanmoqda…'}
          </span>
          <button
            type="button"
            className={demo ? 'btn btn-primary' : 'btn btn-secondary'}
            aria-pressed={demo}
            onClick={() => setDemo((d) => !d)}
            data-testid="stats-demo"
          >
            {demo ? 'Demoni yopish' : 'Demo'}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={refresh}
            disabled={loading}
            data-testid="stats-refresh"
          >
            Yangilash
          </button>
        </div>
      </header>
      <div className="st-filters">
        <Chips label="Davr" value={days} options={PERIODS} onChange={setDays} testId="stats-days" />
        <Chips
          label="Kanal"
          value={channel}
          options={[
            { value: '', label: 'Hammasi' },
            { value: 'site', label: CHANNEL.site },
            { value: 'kiosk', label: CHANNEL.kiosk },
          ]}
          onChange={setChannel}
          testId="stats-channel"
        />
        <Chips
          label="Qurilma"
          value={device}
          options={[
            { value: '', label: 'Hammasi' },
            ...Object.entries(DEVICE).map(([value, label]) => ({ value, label })),
          ]}
          onChange={setDevice}
          testId="stats-device"
        />
        <label className="st-select">
          <span className="mgr-note">Mahsulot</span>
          <select
            className="mgr-input"
            value={product}
            onChange={(e) => setProduct(e.target.value)}
            data-testid="stats-product"
          >
            <option value="">Hammasi</option>
            {knownProducts.map((p) => (
              <option key={p} value={p}>
                {names[p] ?? p}
              </option>
            ))}
          </select>
        </label>
        {filtered && (
          <button
            type="button"
            className="mgr-link"
            onClick={() => {
              setChannel('');
              setDevice('');
              setProduct('');
            }}
          >
            Filtrni tozalash
          </button>
        )}
      </div>
      {demo && (
        <p className="st-demo" role="status" data-testid="stats-demo-banner">
          DEMO: bu raqamlar o&apos;ylab topilgan, faqat ko&apos;rinishni tekshirish uchun. Haqiqiy
          statistika «Demoni yopish» bosilganda chiqadi.
        </p>
      )}
      {error && (
        <p className="mgr-error" role="alert">
          {error}
        </p>
      )}
      {!r && !error && <p className="mgr-note">Yuklanmoqda…</p>}
      {r && r.visits === 0 && (
        <p className="mgr-note" data-testid="stats-empty">
          Bu davrda{filtered ? ' (shu filtr bilan)' : ''} hali tashrif yozilmagan.
        </p>
      )}
      {r && r.visits > 0 && (
        <>
          <div className="mgr-stats">
            <Kpi
              id="visits"
              label="Tashriflar"
              value={r.visits}
              sub="konfiguratorni ochgan"
              tone="info"
            />
            <Kpi
              id="submitted"
              label="Ariza yuborgan"
              value={r.submitted}
              sub={`konversiya ${pct(r.submitted, r.visits)}`}
              tone="ok"
            />
            <Kpi
              id="back"
              label="Orqaga qaytgan"
              value={r.wentBack}
              sub={`${pct(r.wentBack, r.visits)} tashrif`}
              tone="warn"
            />
            <Kpi
              id="time"
              label="O'rtacha vaqt"
              value={r.medianTotalS}
              format={duration}
              sub="bitta tashrif (mediana)"
              tone="accent"
            />
          </div>
          {tips.length > 0 && (
            <div className="mgr-card" data-testid="stats-hints">
              <h3>Diqqat qiling</h3>
              <ul className="mgr-note">
                {tips.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="mgr-card st-card" data-testid="stats-chart" data-view={view}>
            <header className="mgr-card-head">
              <h3>{VIEWS.find((v) => v.id === view)!.title}</h3>
              <label className="st-select">
                <span className="mgr-note">Ko&apos;rinish</span>
                <select
                  className="mgr-input"
                  value={view}
                  onChange={(e) => setView(e.target.value as View)}
                  data-testid="stats-view"
                >
                  {VIEWS.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </label>
            </header>
            {view === 'funnel' && (
              <>
                <p className="mgr-note">Qadamni bosing yoki ustiga olib boring</p>
                <FunnelChart
                  steps={steps}
                  total={r.visits}
                  selected={selected}
                  onSelect={setSelected}
                />
              </>
            )}
            {view === 'exits' && (
              <>
                {worst && worst.left > 0 && (
                  <p className="mgr-note" data-testid="stats-worst">
                    Eng ko&apos;p: «{SCREEN_LABEL[worst.screen]}» — {worst.left} tashrif (
                    {pct(worst.left, r.visits)})
                  </p>
                )}
                <ColumnChart
                  data={exits}
                  testId="stats-exits"
                  tone="warn"
                  emptyText="Hamma ariza yuborgan."
                />
              </>
            )}
            {view === 'days' && <TrendChart days={fillDays(r.days, r.since, r.until)} />}
            {view === 'hours' && (
              <>
                <p className="mgr-note">Toshkent vaqti, tashrif boshlangan soat</p>
                <ColumnChart data={hours} testId="stats-hours" emptyText="Ma'lumot yo'q." />
              </>
            )}
            {view === 'backs' && (
              <table className="mgr-table" data-testid="stats-backs">
                <tbody>
                  {r.topBacks.length === 0 ? (
                    <tr>
                      <td className="mgr-empty">Hech kim orqaga qaytmagan.</td>
                    </tr>
                  ) : (
                    r.topBacks.map((b) => (
                      <tr key={`${b.from}>${b.to}`}>
                        <td>
                          {SCREEN_LABEL[b.from]} → {SCREEN_LABEL[b.to]}
                        </td>
                        <td className="mgr-num">{b.count}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
            {view === 'who' && (
              <div className="st-who" data-testid="stats-who">
                <Split title="Kanal" tally={r.byChannel} names={CHANNEL} />
                <Split title="Qurilma" tally={r.byDevice} names={DEVICE} />
                <Split
                  title="Mahsulot"
                  tally={Object.fromEntries(r.byProduct.map((p) => [p.product, p]))}
                  names={productNames(r.byProduct.map((p) => p.product))}
                />
                {r.askedHelp > 0 && <p className="mgr-note">Konsultant chaqirgan: {r.askedHelp}</p>}
              </div>
            )}
            {view === 'table' && (
              <div className="mgr-table-wrap">
                <table className="mgr-table" data-testid="stats-funnel">
                  <thead>
                    <tr>
                      <th>Qadam</th>
                      <th className="mgr-num">Yetib kelgan</th>
                      <th className="mgr-num">To&apos;xtab qolgan</th>
                      <th className="mgr-num">Vaqt (mediana)</th>
                      <th className="mgr-num">Qaytib kelgan</th>
                      <th className="mgr-num">Xato (qizil)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.screens.map((s) => (
                      <tr key={s.screen} data-testid={`stats-row-${s.screen}`}>
                        <td>{SCREEN_LABEL[s.screen]}</td>
                        <td className="mgr-num">
                          {s.reached} ({pct(s.reached, r.visits)})
                        </td>
                        <td className="mgr-num">{s.screen === 'submitted' ? '—' : s.left}</td>
                        <td className="mgr-num">{s.visited ? duration(s.medianS) : '—'}</td>
                        <td className="mgr-num">{s.returnedTo}</td>
                        <td className="mgr-num">{s.invalid}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mgr-note">
                  «Yetib kelgan» — shu qadamga yoki undan keyingisiga yetgan tashriflar (Ichki va
                  Mexanizmlar faqat ba&apos;zi modellarda bor). «To&apos;xtab qolgan» — ariza
                  yubormay, oxirgi marta shu qadamda bo&apos;lganlar.
                </p>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}

/** a stored product id ('modest-desk', 'wardrobe', …) -> its name on the site ("Stol MODEST") */
export function productNames(ids: string[]): Record<string, string> {
  const out: Record<string, string> = { '—': 'tanlanmagan' };
  for (const id of ids) {
    const t = currentTemplate(id);
    if (t) out[id] = modelName(t, 'uz');
  }
  return out;
}

function Split({
  title,
  tally,
  names,
}: {
  title: string;
  tally: Tally;
  names: Record<string, string>;
}) {
  const rows = Object.entries(tally).sort((a, b) => b[1].visits - a[1].visits);
  const total = rows.reduce((n, [, t]) => n + t.visits, 0);
  return (
    <div className="mgr-bars">
      <p className="mgr-nav-title">{title}</p>
      {rows.map(([k, t]) => (
        <div key={k} className="mgr-bar" title={`ariza: ${t.submitted}`}>
          <span>{names[k] ?? k}</span>
          <span className="mgr-bar-track" aria-hidden="true">
            <span style={{ width: `${total ? Math.round((t.visits / total) * 100) : 0}%` }} />
          </span>
          <strong>{t.visits}</strong>
        </div>
      ))}
    </div>
  );
}
