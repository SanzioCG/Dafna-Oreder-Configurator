# ADR-016: Live prices, server-side quote and the manager page

- Status: accepted (D-19, 2026-11-23)
- Replaces: the client-side DEMO price of ADR-015 (D-9) and D-18

## Context

Dafna wants real prices in the kiosk. Board (sheet) prices live in Dafna's ERP. Hardware,
labour, edge band, assembly and the profit % are set by a manager and change over time.
Customers must see only the final price, never the costs or the profit %.

## Decision

1. **Price list = data the manager keeps.** `PriceList` gains `boardSheets` (price of one
   sheet + sheet size, by material id; converted to a per-m² price, and it wins over the per-m²
   lists) and `assembly` (per product type). The profit is `markupPct` of all costs together
   (boards with waste, edge band, hardware, labour, assembly).
2. **Stored in the Google Sheet**, tab `Narxlar`, as a readable table (Turi, Kod, Nomi, Narx,
   sheet size). The manager page rewrites the tab on save. Until the first save the DEMO list is
   used and the kiosk marks the price "sinov narxi".
3. **The price is computed on the server** (`POST /api/quote` with the product, template
   version and params). The kiosk never downloads the price list. A customer gets
   `{total, currency, demo, priceListVersion}`. Staff (consultant PIN, kept in memory only) and
   the manager also get the breakdown. Each warm instance caches the list for 60 s.
4. **Manager page** `/manager`, with its own PIN (`MANAGER_PIN`, Vercel env), separate from
   the consultant PIN. It edits the profit %, labour per m², edge band per metre, assembly per
   product, sheet prices and hardware prices. It shows the resulting price of each product's
   default model before saving. Requests are rate limited per IP and the PIN is sent in a
   header.
5. **ERP.** Sheet prices will be read from Dafna's ERP. Until it is connected they are typed on
   the manager page, and the page says so. The ERP adapter will fill `boardSheets` and nothing
   else.

## Consequences

- The price needs the network: while `/api/quote` is unreachable no price is shown (never a
  stale or invented one).
- Tests compute the price locally with the DEMO list (no server in jsdom).
- New env var: `MANAGER_PIN`. No new service: the existing Google service account and sheet
  are used.

## Update D-56 (2026-11-25): boards are always charged by the whole sheets of the raskroy

Founder: "the price must come from the sheets used after the raskroy, not from m²".

- Every product is nested on its boards' sheets (`packages/engine/src/nesting.ts`: guillotine,
  saw kerf 4 mm, 10 mm sheet trim, wood decors keep their grain; the sheet is the size typed for
  the board, else 2800 × 2070) and each board costs **whole sheets used × the sheet price** (a
  board without a sheet price: its m² price × the sheet's area).
- The server applies it to every price list it uses (`bySheets` in `server/prices.ts`), so a list
  stored with the D-48 "area" setting is billed by the sheet too; a saved list always records
  `plita_hisobi = sheets`. The m² / sheets switch and the waste % field are gone from
  "Foyda va narx" (the waste % stays in the sheet, unused).
- Each product is nested on its own; several pieces of one product cost that many times its
  sheets (a joint raskroy of a whole order would be cheaper and is not done).

## Update D-60 (2026-11-30): the whole order is one raskroy

Founder chose the third way out of the whole-sheet prices (a pedestal alone came out +60 % over
dafna.uz): the workshop cuts one order from the same sheets, so the order is priced that way.

- `nestOrder` (`packages/engine/src/nesting.ts`) nests every piece of every product in the order
  together per board; `priceOrder` (`packages/engine/src/orderPrice.ts`) prices it. If the greedy
  raskroy of the whole order comes out worse than the pieces apart, the pieces apart are kept.
- Each piece pays its share of the order's sheets: the area it uses plus the part of its own
  waste that cutting together does not save
  (`share = alone − waste_alone × saving / the order's waste_alone`). A piece never pays more
  than alone, the shares add up to the order's whole sheets, a perfect fit pays its area only.
- `POST /api/quote {items: [{templateId, templateVersion, params, quantity}]}` returns the order
  (`total`, `alone`, per item `total` / `alone`); the office also gets the sheets per board
  (together / apart). The single-product form is unchanged: a product alone is still whole sheets.
- The cart shows each product with its share, the total and what cutting together saves
  ("Birga kesilgani uchun arzonroq"); the review with a cart shows the whole order's total.
- Not done: the order's workshop papers (order sheet PDF, GibLab) are still per product.
