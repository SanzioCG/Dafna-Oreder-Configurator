# ADR-036: "Statistika" as live, interactive charts

- Status: proposed (2026-12-15, founder asked for dynamic, chart-style statistics: where visitors stop and how far they get)
- Builds on: ADR-032 (anonymous funnel, tab "Statistika"), ADR-031 (who sees the report)

## Context

ADR-032 showed the funnel as a table with thin bars. The founder wants to see at a glance where
customers stop and how far they get, with charts that move and can be explored, and to look at
one channel, device or product at a time.

## Decision

- **Charts drawn by hand** (`src/manager/StatsCharts.tsx`, HTML bars and one SVG line, no chart
  library, no new dependency):
  - "Qayergacha borishdi": the funnel, one bar per step (share of visits that reached it), and
    between two bars how many were lost there. Hover, focus or click a step for its details
    (stopped here, median time, returns, red configurations).
  - "Qayerda to'xtab qolishdi": columns of visits whose last step it was (not sent), with the
    worst step named in words.
  - "Kunlar bo'yicha": visits and applications per day (Tashkent dates, empty days as 0), one
    axis, crosshair and tooltip.
  - "Qaysi soatlarda kirishadi": visits by the hour they started (Tashkent).
  - "Orqaga qaytishlar", "Kanal, qurilma, mahsulot" and "Jadval" (the old table, exact numbers).
- **One chart at a time** (founder, 2026-12-15: "not so many, one chart and a dropdown"): a
  single card with a "Ko'rinish" list: Qayergacha borishdi (default), Qayerda to'xtab qolishdi,
  Kunlar bo'yicha, Soatlar bo'yicha, Orqaga qaytishlar, Kanal/qurilma/mahsulot, Jadval.
- **Dynamic.** Bars grow from their baseline on first show and glide to new values; the totals
  count up. The report reloads itself every 60 s while the tab is visible and on "Yangilash";
  the old report stays on screen while the new one loads. All motion is off under
  `prefers-reduced-motion`.
- **Filters on the server.** `GET /api/stats` takes `channel` (site|kiosk), `device`
  (mobile|tablet|desktop) and `product` (an id, or `—` for "not chosen") besides `days`
  (now also 1 = "Bugun"); unknown values are ignored. The report gains `byHour` (24 entries)
  and echoes `filter`. Who may read it is unchanged (ADR-031/032).
- Colors are the panel tokens: visits `--adm-accent`, applications `--adm-violet`, "stopped"
  columns `--adm-warning`; texts and tooltips keep the text inks; light and dark themes both.

## Consequences

- No new service, env var, sheet column or secret; the sheet format is unchanged.
- Clearing old rows of the "Statistika" tab is an operation on the sheet, not a code change: it
  is done only with the founder's explicit approval, after copying the rows to an archive tab.

## Update (2026-12-15): "Demo" switch

The founder cleared the old rows and wanted to look at the charts before real visits come in.
"Statistika" has a "Demo" button: the report is then made up in the browser
(`src/manager/statsDemo.ts`, numbers that look like a real month, filters change them,
"Yangilash" moves them a little). Nothing is read from or written to the sheet; a dashed
"DEMO" banner stays on while it is on, and "Demoni yopish" brings the real report back. It is
off on every page load.
