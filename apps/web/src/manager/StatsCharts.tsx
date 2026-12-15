import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * ADR-036: the charts of "Statistika", drawn by hand (HTML bars + one SVG line chart, no chart
 * library). Every bar grows from its baseline when it first appears and glides to the new value
 * when the report is reloaded or filtered; every mark has a hover / focus tooltip. Motion is off
 * under prefers-reduced-motion (admin.css). Colors are the panel's tokens: --adm-accent for
 * visits, --adm-violet for applications, text stays in the text inks.
 */

/** a number that counts up to its new value (400 ms) instead of jumping */
export function useCountUp(target: number, ms = 400): number {
  const [shown, setShown] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const start = from.current;
    if (start === target || typeof requestAnimationFrame !== 'function' || reducedMotion()) {
      from.current = target;
      setShown(target);
      return;
    }
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      const eased = 1 - (1 - k) ** 3;
      const v = Math.round(start + (target - start) * eased);
      from.current = v;
      setShown(v);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return shown;
}

function reducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** true one frame after mount: bars start at 0 and grow to their value (CSS transition) */
export function useGrown(): boolean {
  const [grown, setGrown] = useState(false);
  useEffect(() => {
    if (typeof requestAnimationFrame !== 'function') {
      setGrown(true);
      return;
    }
    const raf = requestAnimationFrame(() => setGrown(true));
    return () => cancelAnimationFrame(raf);
  }, []);
  return grown;
}

const share = (n: number, of: number) => (of > 0 ? n / of : 0);
const pct = (n: number, of: number) => (of > 0 ? `${Math.round((n / of) * 100)}%` : '—');

export interface FunnelStep {
  id: string;
  label: string;
  /** visits that got here or further */
  reached: number;
  /** extra lines of the tooltip */
  detail: string[];
}

/**
 * The funnel: one bar per step, as long as the share of visits that reached it, and between
 * two bars how many were lost on the way. Hover, focus or click a step to see its details.
 */
export function FunnelChart({
  steps,
  total,
  selected,
  onSelect,
}: {
  steps: FunnelStep[];
  total: number;
  selected: string | null;
  onSelect: (id: string | null) => void;
}) {
  const grown = useGrown();
  const [hover, setHover] = useState<string | null>(null);
  const focus = hover ?? selected;
  return (
    <ol className="st-funnel" data-testid="stats-funnel-chart">
      {steps.map((s, i) => {
        const next = steps[i + 1];
        const lost = next ? s.reached - next.reached : 0;
        const active = focus === s.id;
        return (
          <li key={s.id} className="st-funnel-item">
            <button
              type="button"
              className="st-funnel-row"
              data-active={active || undefined}
              aria-pressed={selected === s.id}
              aria-label={`${s.label}: ${s.reached} (${pct(s.reached, total)})`}
              onMouseEnter={() => setHover(s.id)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(s.id)}
              onBlur={() => setHover(null)}
              onClick={() => onSelect(selected === s.id ? null : s.id)}
              data-testid={`stats-step-${s.id}`}
            >
              <span className="st-funnel-label">{s.label}</span>
              <span className="st-funnel-track">
                <span
                  className="st-funnel-bar"
                  style={{ transform: `scaleX(${grown ? share(s.reached, total) : 0})` }}
                />
              </span>
              <span className="st-funnel-value">
                <strong>{s.reached}</strong>
                <small>{pct(s.reached, total)}</small>
              </span>
              {active && (
                <span className="st-tip" role="tooltip">
                  <b>{s.label}</b>
                  {s.detail.map((d) => (
                    <span key={d}>{d}</span>
                  ))}
                </span>
              )}
            </button>
            {next && lost > 0 && (
              <span className="st-funnel-loss" aria-hidden="true">
                −{lost} ({pct(lost, s.reached)}) keyingi qadamga o&apos;tmagan
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

export interface ColumnDatum {
  id: string;
  label: string;
  /** a short label under the column */
  short: string;
  value: number;
  tip: string[];
}

/** columns from a baseline (where visits ended, visits by hour); hover for the numbers */
export function ColumnChart({
  data,
  testId,
  tone = 'accent',
  emptyText,
}: {
  data: ColumnDatum[];
  testId: string;
  tone?: 'accent' | 'violet' | 'warn';
  emptyText: string;
}) {
  const grown = useGrown();
  const [hover, setHover] = useState<string | null>(null);
  const max = Math.max(0, ...data.map((d) => d.value));
  if (max === 0) return <p className="mgr-empty">{emptyText}</p>;
  return (
    <div className="st-columns" data-tone={tone} data-testid={testId}>
      <div className="st-columns-plot">
        {data.map((d) => (
          <button
            key={d.id}
            type="button"
            className="st-column"
            data-active={hover === d.id || undefined}
            aria-label={`${d.label}: ${d.value}`}
            onMouseEnter={() => setHover(d.id)}
            onMouseLeave={() => setHover(null)}
            onFocus={() => setHover(d.id)}
            onBlur={() => setHover(null)}
          >
            <span
              className="st-column-bar"
              style={{ transform: `scaleY(${grown ? share(d.value, max) : 0})` }}
            />
            {hover === d.id && (
              <span className="st-tip" role="tooltip">
                <b>{d.label}</b>
                {d.tip.map((t) => (
                  <span key={t}>{t}</span>
                ))}
              </span>
            )}
          </button>
        ))}
      </div>
      <div className="st-columns-axis" aria-hidden="true">
        {data.map((d) => (
          <span key={d.id}>{d.short}</span>
        ))}
      </div>
    </div>
  );
}

export interface DayDatum {
  day: string;
  visits: number;
  submitted: number;
}

/** every day from `since` to `until` (Tashkent dates), days without visits as 0 */
export function fillDays(days: DayDatum[], since: string, until: string): DayDatum[] {
  const tz = 5 * 3600_000;
  const byDay = new Map(days.map((d) => [d.day, d]));
  const out: DayDatum[] = [];
  const end = new Date(new Date(until).getTime() + tz).toISOString().slice(0, 10);
  let t = new Date(new Date(since).getTime() + tz);
  for (let guard = 0; guard < 400; guard++) {
    const day = t.toISOString().slice(0, 10);
    out.push(byDay.get(day) ?? { day, visits: 0, submitted: 0 });
    if (day >= end) break;
    t = new Date(t.getTime() + 24 * 3600_000);
  }
  return out;
}

const MONTHS = [
  'yan',
  'fev',
  'mar',
  'apr',
  'may',
  'iyun',
  'iyul',
  'avg',
  'sen',
  'okt',
  'noy',
  'dek',
];
/** "2026-12-05" -> "5 dek" */
export const dayLabel = (day: string) =>
  `${Number(day.slice(8, 10))} ${MONTHS[Number(day.slice(5, 7)) - 1] ?? ''}`;

/**
 * Visits and applications per day: two lines on one axis (same unit), a crosshair and a
 * tooltip for the day under the pointer. The lines draw themselves in on first show.
 */
export function TrendChart({ days }: { days: DayDatum[] }) {
  // drawn at the plot's real width, so text and lines keep their size on any screen
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(720);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver !== 'function') return;
    const ro = new ResizeObserver(([e]) => {
      const w = Math.round(e?.contentRect.width ?? 0);
      if (w > 0) setW(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = 200;
  const pad = { l: 28, r: 8, t: 10, b: 22 };
  const [hover, setHover] = useState<number | null>(null);
  const grown = useGrown();
  const max = Math.max(1, ...days.map((d) => d.visits));
  const top = niceTop(max);
  const x = (i: number) =>
    pad.l +
    (days.length <= 1 ? (W - pad.l - pad.r) / 2 : (i * (W - pad.l - pad.r)) / (days.length - 1));
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / top);
  const line = (key: 'visits' | 'submitted') =>
    days.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d[key]).toFixed(1)}`).join(' ');
  const area = `${line('visits')} L${x(days.length - 1).toFixed(1)},${y(0)} L${x(0).toFixed(1)},${y(0)} Z`;
  const ticks = [0, top / 2, top];
  const every = Math.max(1, Math.ceil(days.length / Math.max(2, Math.floor(W / 90))));
  const pick = (clientX: number, el: SVGSVGElement) => {
    const box = el.getBoundingClientRect();
    if (box.width === 0) return;
    const px = ((clientX - box.left) / box.width) * W;
    const step = days.length <= 1 ? 1 : (W - pad.l - pad.r) / (days.length - 1);
    setHover(Math.max(0, Math.min(days.length - 1, Math.round((px - pad.l) / step))));
  };
  const h = hover !== null ? days[hover] : undefined;
  return (
    <div className="st-trend" data-testid="stats-trend">
      <div className="st-legend">
        <span>
          <i data-tone="accent" /> Tashriflar
        </span>
        <span>
          <i data-tone="violet" /> Arizalar
        </span>
      </div>
      <div className="st-trend-plot" ref={box}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          width={W}
          height={H}
          role="img"
          aria-label="Kunlar bo'yicha tashriflar va arizalar"
          onMouseMove={(e) => pick(e.clientX, e.currentTarget)}
          onMouseLeave={() => setHover(null)}
          onTouchStart={(e) => e.touches[0] && pick(e.touches[0].clientX, e.currentTarget)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line className="st-gridline" x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} />
              <text className="st-axis" x={pad.l - 6} y={y(t) + 4} textAnchor="end">
                {Math.round(t)}
              </text>
            </g>
          ))}
          {days.map((d, i) =>
            i % every === 0 || i === days.length - 1 ? (
              <text key={d.day} className="st-axis" x={x(i)} y={H - 6} textAnchor="middle">
                {dayLabel(d.day)}
              </text>
            ) : null,
          )}
          <path className="st-area" d={area} />
          <path
            className="st-line"
            data-tone="accent"
            d={line('visits')}
            pathLength={1}
            data-grown={grown || undefined}
          />
          <path
            className="st-line"
            data-tone="violet"
            d={line('submitted')}
            pathLength={1}
            data-grown={grown || undefined}
          />
          {h && hover !== null && (
            <g>
              <line className="st-cross" x1={x(hover)} x2={x(hover)} y1={pad.t} y2={y(0)} />
              <circle className="st-dot" data-tone="accent" cx={x(hover)} cy={y(h.visits)} r={3} />
              <circle
                className="st-dot"
                data-tone="violet"
                cx={x(hover)}
                cy={y(h.submitted)}
                r={3}
              />
            </g>
          )}
        </svg>
        {h && hover !== null && (
          <span
            className="st-tip st-tip-float"
            role="tooltip"
            style={{ left: `${(x(hover) / W) * 100}%` }}
          >
            <b>{dayLabel(h.day)}</b>
            <span>Tashriflar: {h.visits}</span>
            <span>Arizalar: {h.submitted}</span>
          </span>
        )}
      </div>
    </div>
  );
}

/** 0 → 1, 7 → 8, 13 → 15, 140 → 150: a round top for the y axis, split in two */
export function niceTop(max: number): number {
  if (max <= 2) return 2;
  const pow = 10 ** Math.floor(Math.log10(max));
  for (const m of [1, 1.5, 2, 3, 4, 5, 6, 8, 10]) if (m * pow >= max) return m * pow;
  return 10 * pow;
}

/** a "chip" filter row: one choice from a few */
export function Chips<T extends string | number>({
  label,
  value,
  options,
  onChange,
  testId,
}: {
  label: string;
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
  testId: string;
}) {
  return (
    <div className="st-chips" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          className={o.value === value ? 'active' : undefined}
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          data-testid={`${testId}-${String(o.value) || 'all'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
