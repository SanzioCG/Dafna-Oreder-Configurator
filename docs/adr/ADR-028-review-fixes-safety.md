# ADR-028: Safe sheet writes, no demo price in production, security headers, CI

- Status: proposed (2026-12-08, waits for the founder: it touches the price)
- Builds on: ADR-011 (submission pipeline), ADR-016 (prices on the server), ADR-024 (staff
  sign-in), ADR-026 (price and workshop hand-off)

## Context

A full review of the project (2026-12-07) found risks that can hurt the live site without any
code change by us:

- The tabs "Xodimlar", "Narxlar" and "Katalog" were saved in two requests: clear the tab, then
  write it. A failed or timed-out second request left the tab empty: no staff could sign in, or
  the price list was gone.
- With no saved price list (an empty or broken "Narxlar"), the server priced customers from the
  built-in DEMO list, and applications were saved with that number.
- No automatic check ran before a push to `main` (= the production deploy).
- No security headers; the cron secret compared with `!==`; a login's answer time told whether
  the login exists; `pnpm audit` reported cross-spawn (1 critical, 2 high, via drei).

## Decision

- **One request per save.** `SheetTab.write` reads the tab, then writes the new rows in ONE
  `PUT`, padded with empty cells over every old row and column. A failed write leaves the old
  content. No `:clear` any more.
- **No demo price in production.** `customerPricesFromEnv` (quote, submit, the office's change
  of a product) refuses a missing saved list when `VERCEL_ENV=production`: the quote answers
  503 `quote_failed` (the customer sees no price) and the application is saved without a price,
  as for any other price failure. The manager page keeps the demo list as a start. Preview and
  dev deployments keep the demo fallback.
- **Headers** (`vercel.json`): everywhere `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: strict-origin-when-cross-origin` and a `Permissions-Policy` without camera,
  microphone, geolocation, payment. `/manager` and `/api/*` can never be framed
  (`X-Frame-Options: DENY`, `frame-ancestors 'none'`); `/manager` sends no referrer (the reset
  link carries a token). The public site may still be framed (dafna.uz may embed it).
- **Small hardening.** The cron bearer is compared in constant time (`server/bearer.ts`). An
  unknown login runs scrypt against a dummy hash. `cross-spawn` forced to `^7.1.1`
  (`pnpm-workspace.yaml` overrides).
- **CI.** `.github/workflows/gate.yml` runs lint, typecheck, test (with the bundle check), build
  and `pnpm audit --audit-level high` on every push and pull request. The founder should make
  it a required check for `main` (GitHub: Settings > Branches).

## Consequences

- If production has never saved a price list on `/manager`, customers stop seeing a price until
  one is saved. Check "Narxlar" before merging.
- A save reads the tab once more (one extra Sheets request per manager save).
- Still open from the review: a separate secret for sessions and QR links (now derived from the
  Google key), fixtures for every Bazis template version, the 2 MB client bundle, lookups that
  read the whole "Arizalar" sheet, an optimistic check between the 1C cron and a manager's save.

## Update (2026-12-09)

ADR-029 closes four of the open items: own keys for QR links and sessions, a fixture for every
Bazis version, lookups by one column and one row, and the lighter browser bundle. Still open:
the optimistic check between the 1C cron and a manager's save.

## Update (2026-12-10)

ADR-030 closes the last open item: the 1C cron, the manager page and the staff list save
against the version they read, so no save silently undoes another one.
