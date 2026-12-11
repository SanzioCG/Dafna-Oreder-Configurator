import { useEffect, useState } from 'react';
import { currentTemplate } from '@dafna/engine';
import { modelName } from '../state/models';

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
const PERIODS = [7, 30, 90];

/** 75 -> "1 daq 15 s" */
export function duration(s: number): string {
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  const rest = s % 60;
  return rest ? `${m} daq ${rest} s` : `${m} daq`;
}
const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : '—');

export async function loadStats(
  days: number,
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: true; value: StatsReport } | { ok: false; status: number }> {
  try {
    const res = await fetchImpl(`/api/stats?days=${days}`, { credentials: 'same-origin' });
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

export function StatsSection({ fetchImpl }: { fetchImpl?: typeof fetch }) {
  const [days, setDays] = useState(30);
  const [report, setReport] = useState<StatsReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setReport(null);
    setError(null);
    void loadStats(days, fetchImpl).then((r) => {
      if (!live) return;
      if (r.ok) setReport(r.value);
      else setError(ERROR[r.status] ?? "Statistikani o'qib bo'lmadi. Keyinroq urinib ko'ring.");
    });
    return () => {
      live = false;
    };
  }, [days, fetchImpl]);

  const r = report;
  const cards = r
    ? [
        {
          id: 'visits',
          label: 'Tashriflar',
          value: String(r.visits),
          sub: 'konfiguratorni ochgan',
          tone: 'info',
        },
        {
          id: 'submitted',
          label: 'Ariza yuborgan',
          value: String(r.submitted),
          sub: `konversiya ${pct(r.submitted, r.visits)}`,
          tone: 'ok',
        },
        {
          id: 'back',
          label: 'Orqaga qaytgan',
          value: String(r.wentBack),
          sub: `${pct(r.wentBack, r.visits)} tashrif`,
          tone: 'warn',
        },
        {
          id: 'time',
          label: "O'rtacha vaqt",
          value: duration(r.medianTotalS),
          sub: 'bitta tashrif (mediana)',
          tone: 'accent',
        },
      ]
    : [];
  const tips = r ? hints(r) : [];

  return (
    <section className="mgr-section" data-testid="mgr-stats">
      <header className="mgr-section-head">
        <div>
          <h2>Statistika</h2>
          <p className="mgr-note">
            Saytga kirganlar qaysi qadamgacha yetgani, qayerda chiqib ketgani va qayerda qiynalgani.
            Anonim: telefon, ism yoki IP yozilmaydi; xodim rejimi hisobga olinmaydi.
          </p>
        </div>
        <div className="mgr-status-tabs" role="group" aria-label="Davr">
          {PERIODS.map((d) => (
            <button
              key={d}
              type="button"
              className={d === days ? 'active' : undefined}
              aria-pressed={d === days}
              onClick={() => setDays(d)}
              data-testid={`stats-days-${d}`}
            >
              {d} kun
            </button>
          ))}
        </div>
      </header>
      {error && (
        <p className="mgr-error" role="alert">
          {error}
        </p>
      )}
      {!r && !error && <p className="mgr-note">Yuklanmoqda…</p>}
      {r && r.visits === 0 && (
        <p className="mgr-note" data-testid="stats-empty">
          Bu davrda hali tashrif yozilmagan.
        </p>
      )}
      {r && r.visits > 0 && (
        <>
          <div className="mgr-stats">
            {cards.map((c) => (
              <div key={c.id} className="mgr-card mgr-stat" data-testid={`stats-${c.id}`}>
                <span className="mgr-stat-label">
                  <i data-tone={c.tone} aria-hidden="true" />
                  {c.label}
                </span>
                <strong>{c.value}</strong>
                <small>{c.sub}</small>
              </div>
            ))}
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
          <div className="mgr-card mgr-table-wrap">
            <header className="mgr-card-head">
              <h3>Qadamlar bo&apos;yicha</h3>
            </header>
            <table className="mgr-table" data-testid="stats-funnel">
              <thead>
                <tr>
                  <th>Qadam</th>
                  <th>Yetib kelgan</th>
                  <th className="mgr-num">Chiqib ketgan</th>
                  <th className="mgr-num">Vaqt (mediana)</th>
                  <th className="mgr-num">Qaytib kelgan</th>
                  <th className="mgr-num">Xato (qizil)</th>
                </tr>
              </thead>
              <tbody>
                {r.screens.map((s) => (
                  <tr key={s.screen} data-testid={`stats-row-${s.screen}`}>
                    <td>{SCREEN_LABEL[s.screen]}</td>
                    <td>
                      <div className="mgr-bar">
                        <span>{pct(s.reached, r.visits)}</span>
                        <span className="mgr-bar-track" aria-hidden="true">
                          <span
                            style={{
                              width: `${r.visits ? Math.round((s.reached / r.visits) * 100) : 0}%`,
                            }}
                          />
                        </span>
                        <strong>{s.reached}</strong>
                      </div>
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
              Mexanizmlar faqat ba&apos;zi modellarda bor). «Chiqib ketgan» — ariza yubormay, oxirgi
              marta shu qadamda bo&apos;lganlar.
            </p>
          </div>
          <div className="mgr-home-grid">
            <div className="mgr-card mgr-table-wrap">
              <header className="mgr-card-head">
                <h3>Qayerdan qayerga qaytishadi</h3>
              </header>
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
            </div>
            <div className="mgr-card mgr-home-side">
              <Split title="Kanal" tally={r.byChannel} names={CHANNEL} />
              <Split title="Qurilma" tally={r.byDevice} names={DEVICE} />
              <Split
                title="Mahsulot"
                tally={Object.fromEntries(r.byProduct.map((p) => [p.product, p]))}
                names={productNames(r.byProduct.map((p) => p.product))}
              />
              {r.askedHelp > 0 && <p className="mgr-note">Konsultant chaqirgan: {r.askedHelp}</p>}
            </div>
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
