# ADR-045: a price is right, or it is not shown

- Status: accepted for review (2026-12-23). Merge waits for the founder: it changes prices.
- Founder, 2026-12-23: audit the configurator so that errors do not appear later; then the
  decision card "Hammasini tuzat" (fix everything the audit found).
- Builds on: ADR-016 (server price, D-48 / D-56 / D-60 raskroy), ADR-023 (1C prices), ADR-030

## Context

The audit built every size and interior the site sells. The construction was right. The price had
four weak places: the greedy raskroy sometimes took one sheet too many (a wider cabinet could
cost less than a narrower one); a board nobody priced was charged at the demo price of its kind
without a word to the customer; the daily 1C refresh took any number; and wrong labour, edge band
or grain formulas passed every test.

## Decision

1. **Raskroy (`nesting.ts`).** The first greedy run is kept whenever the parts' area needs as many
   sheets as it took. Otherwise the same guillotine raskroy (kerf, trim and grain unchanged) is
   tried in 48 fixed ways and, up to 80 parts, 160 mixed orders from a fixed number series; the
   first with the fewest sheets wins. Never more sheets than before, always the same answer. On
   the site's cabinets, sheets fall for about 8 % of the distinct cutting lists. This is still an
   estimate: a few cases stay one sheet above what is possible; GibLab makes the real map.
2. **No sure price = no number.** `OrderItemPrice.problems` lists a board without its own price,
   hardware missing from the list, a part larger than its sheet, params that build nothing.
   `/api/quote` then answers `total: null, incomplete: true`; the site says "Narxni menejer
   aytadi" / «Цену сообщит менеджер»; the application is saved without that product's price.
   Staff who see money get the number and the reasons. The demo list (nothing saved) is unchanged.
   An already open older page simply shows no price.
3. **1C prices that jump wait.** A price more than 30 % away from ours (boards compared per m²),
   or a first hardware / edge price given per pack, roll or weight, is not taken by the daily
   refresh nor by "1C narxlarini olish". It is kept in the refresh report (rows `1c_kutmoqda` of the
   tab "Narxlar"); the manager takes it with "Qabul qilish" + "Saqlash". 30 % is our choice, not
   the founder's: `HELD_CHANGE` in `src/manager/erpApply.ts`.
4. **`/manager` says what is missing**, on top of the catalogue pages: jumped 1C prices, offered
   boards without a price, hardware still at the demo price and not linked to 1C.
5. **Prices written down by hand** (`test/price-golden.test.ts`): labour, edge band, hinge limits,
   grain and five models' totals. They change only with a decision about the price.

## Consequences

- Before the release every offered board needs its sheet price on `/manager`, else its customers
  see "Narxni menejer aytadi" instead of a number.
- Stored applications keep the price they were saved with. An application the office edits is
  priced again with this raskroy.
- MODEST cabinets 220 cm high in a wood decor: the raskroy lays a door's grain across, so the door
  fits no sheet and was left out of the price. Until the grain rule of ADR-041 (PR 16) is merged
  they show no number instead of too low a one.

## Not done

- CYBER office cabinets at 100 cm have 968 mm shelves with no post: the technologist decides.
- The sheet count was not compared with GibLab's real cutting map.
