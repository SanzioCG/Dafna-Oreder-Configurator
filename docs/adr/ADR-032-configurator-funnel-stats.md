# ADR-032: Anonymous configurator funnel ("Statistika")

- Status: accepted (2026-12-11, founder chose "our own Google Sheet" over Vercel Web Analytics)
- Builds on: ADR-031 (staff roles; every office role but the operator sees the report), ADR-010 (customer flow), ADR-027 (the website is the channel), D-54 (roles)

## Context

The founder wants to know how far visitors of konfigurator.dafna.uz get, who sends an
application and where people get stuck (long time on a step, going back and forth, leaving).
Nothing was measured: Vercel Web Analytics is off for the project, and its custom events need
the Pro plan and are counted one by one (no per-visit path, no time per step).

## Decision

- **One summary per visit, in the browser** (`src/stats/visit.ts`): the screens in order
  (products, models, size, color, interior, hardware, review, contact, submitted) with whole
  seconds on each (a hidden tab stops the clock, one stay is capped at 30 min), "Konsultant"
  presses, products put into the cart, screens where the configuration turned invalid (red),
  sent or not; channel (site / kiosk), device class, language, the chosen product and model.
- **Nothing personal.** No phone, name, IP, user agent or cookie; the visit id is random per
  page load (a kiosk session gets a new one) and is never stored in the browser. Staff mode is
  never tracked.
- **Sent with `navigator.sendBeacon`** to `POST /api/stats` when the page is hidden or closed,
  when a kiosk session ends and when the application is sent; only when something changed
  (`seq` 1, 2, …). No `fetch` fallback: a statistics call must never get in the customer's way.
- **Stored in the existing Google Sheet**, tab "Statistika", one appended row per beacon
  (`SheetTab.append`, never a rewrite); the header goes in when the tab is empty. The body is
  validated strictly (`parseVisit`); a bad, oversized or rate-limited beacon is dropped with 204. The IP is used only for the in-memory rate limit (60 per 10 min), never stored.
- **The report** (`GET /api/stats?days=7|30|90`, admin, manager and "Menejer (narxsiz)"; operators 403) keeps the
  last beacon of each visit and gives: visits, applications, conversion, visits that went back,
  median time; per screen: reached (this or a later screen), left (last screen of a visit that
  did not send), median time, returns to it, invalid; the most common "from → to" returns;
  splits by channel, device, product and day. The manager page shows it as "Statistika" with
  plain-word hints ("«Rang» qadamida odatda 4 daq …").

## Consequences

- No new service, no cost, no new secret. The sheet grows by about 1–3 rows per visit
  (17 columns); at Google's 10 M cell limit that is well over 100 000 visits. If it gets large,
  old rows can be moved to another file by hand; the report reads only `A1:Q`.
- A visit whose tab is killed without a hide / close event (a crashed phone browser) is lost;
  one reload is a new visit.
- On a kiosk the model list is internal to the step panel, so kiosk visits show "products" for
  both the product and the model screens.

## Update 2026-12-11: the model's own step order, product names

The live self-test found that the funnel ranked the steps size → color → interior, while the
site's collection cabinets go Joy → Ichki → Rang (`src/steps.ts` `stepsFor`). A normal move
Ichki → Rang was counted as "went back" and the hints were wrong.

- `SCREENS` (the report's order and the default rank) is now products, models, size,
  **interior, color**, hardware, review, contact, submitted — the site's order.
- The beacon carries `steps`: the chosen model's configurator steps in its own order (the keys
  of `stepsFor`). Back / furthest / reached are computed with that visit's order (`rankOf`), so
  a model with another order is never miscounted. The steps are stored in a new **last** column
  R "Qadamlar" (appended, never inserted; the report reads `A1:R`); rows without it use the
  default order. The header cell R1 of the existing tab is empty until typed by hand — the
  report does not need it. Old rows are recounted with the new order (the path is stored raw).
- The "Mahsulot" split shows a model's name on the site ("Stol MODEST"), not its id.
