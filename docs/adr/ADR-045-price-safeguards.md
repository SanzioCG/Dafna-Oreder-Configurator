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

## Update 2026-12-23: a link names the exact 1C item; boards picked from 1C on "Kolleksiyalar"

- **The problem.** 1C repeats an article: 5981 BS is seven boards (ЛДСП 5,796 / 4,575 / 5,0325, ЛМДФ …)
  with different sheets and prices. A link kept the article only and took the first item 1C returned: the
  live "Ультрадекор Кашемир" (ЛДСП 4,575) carried the price and sheet of the ЛМДФ 5,175.
- **The link** keeps the item's 1C key beside its article (`erpKeys`, last column "1C kaliti" of the
  "Narxlar" tab). The daily refresh and "1C narxlarini olish" ask 1C by the key. A link made before (or an
  article typed by hand) still works while only one item has the article; a shared one gives no price, keeps
  ours and is reported (`erpSync.ambiguous`) until the manager picks the item again.
- **"1C" on a board** opens with a search already run: the board's article, then its original name.
- **Kolleksiyalar → Materiallar** has "1C dan izlab qo'shish": the item found becomes a board of the
  collection with its 1C name, price and sheet, linked by its key, so the refresh covers it. Only ЛДСП
  of the collection's thickness is taken. Its photo comes from eman.uz; without one the manager must choose
  the colour. The board gets its id on "Saqlash" (until then the collection holds `erp:<key>`).
- A model whose drawn decor was taken off its collection opens with the collection's first decor.
- **Material names are never translated** (user 2026-12-23): the Uzbek texts carry the original names.
- The back panel (HDF) and CYBER's green fronts are part of the construction, not a decor: they are linked
  under "Materiallar".
- **Films are not boards** (user 2026-12-23: "frent plyonkalari qo'shilmasin"). 1C sells one decor as a board,
  a film, an edge band and a work top. A board's 1C search shows boards of its own type only (ЛДСП / МДФ /
  ХДФ, `src/manager/boardType.ts`), "1C katalogi" refuses the others, and a board linked to one by its article
  takes no price from it.

## Update 2026-12-23 (2): one Kashemir; a name once

- **One Kashemir board** (user: "bitta bittasini olamiz"): #5981 BS. `modest-desk` and `modest-pedestal-2`
  6.0.0 are 5.0.0 with the drawn UFA #01901 replaced by it; sizes, bands, hardware and the generator are the
  same. #01901 stays in the catalogue for the applications already sent.
- **A name appears once** (user: "bir nomdagilar faqat bitta bo'ladi"; `src/manager/sameBoard.ts` compares the
  decor's own words and the thickness). "Materiallar" lists only the boards the sold models use, and names an
  added board that repeats one and is sold nowhere under the table instead of listing it. On "Kolleksiyalar" a
  1C item whose decor the site already has does not make a second board: that board is linked to the item and
  takes its price and sheet. "1C katalogi" refuses such a repeat.
- One decor in two thicknesses is still two boards, when sold models are drawn in both. Today none are: the
  19 mm tops belong to the two TINARIO desks that are not offered, and are no longer listed.

## Update 2026-12-23 (3): demo totals until the boards are linked

User: the boards on the site "stay demo for now", the constructors replace them from 1C on "Kolleksiyalar".
`DEMO_BOARD_TOTALS` (`packages/engine/src/orderPrice.ts`) = true: a board without a price of its own no longer
hides the total; it is counted at the demo price of its kind, as before this ADR. Staff still see which boards
those are, and `/manager` still lists them. Hardware without any price, a part larger than its sheet and
params that build nothing still show no total. Set it to false once the sold boards are linked.

## Update 2026-12-25: walnut H3710 is no longer offered

The founder named the 1C items for the unclear boards and dropped Орех Карини EGGER H3710 ("bu esa kerak emas"):
only an 18 mm board of it was found to buy, and no Bazis file read so far uses it. `RETIRED_DECORS`
(`packages/engine/src/extension.ts`) takes it out of the MODEST and CYBER models' own decors: customers no longer see it
and `/manager` no longer asks for its 1C link. The templates are untouched and the decor stays a valid value, so
applications sent in it open and regenerate as before. A manager's saved decor list for a collection still wins.

## Update 2026-12-25 (2): the 1C search and the picked item

The founder could not link Дуб Сонома: the search did not show ЛДСП Ультрадекор 4,575 Дуб Cонома, and after picking an item the
price and the sheet stayed as they were.

- **The search** (`src/manager/erpText.ts`): that name has a Latin "C", and 1C seems to compare letters exactly, capitals too
  (seen from the results; 1C itself was not reachable for a test). 1C is now asked for each word without its first letter, or
  for its digits only, and an article in both alphabets; the server then keeps the names that match with capitals, ё / е and
  look-alike letters taken as one. A look-alike letter inside a word is still not found by name, only by article.
- **A picked item** gives its price, and a board its sheet size, at once (`useErpLink`, `takePicked`), without "1C narxlarini
  olish". The 30% rule does not apply: the old price was another item's, and the person sees the new one before "Saqlash". A
  price per pack is still not taken. The card says which item was taken, or why no price was.
- **The items the founder named** for boards called otherwise on the site are searched first (`NAMED_IN_1C`).

## Update 2026-12-29: what the manager types, seen on what is sold

User: the lead manager enters the work and service prices and each collection's materials and fittings; check that all
of it works. Checked on the production bundles with made-up storage: 15 models, 1 098 variants (smallest and largest sizes,
every decor, hinges and slides replaced), the customer's price, `/b2b` and a separate recount agree. Two things fixed:

- A service in % keeps one decimal (7.5 was saved as 8). So'm stay whole.
- "Foyda va narx" shows every model on the site as it opens there. It showed the three parametric products from before
  the collections, no longer sold (two of them at almost 0 so'm when no board is added on "Materiallar").

Left as it is: a work priced 0 keeps a `/b2b` line without a customer's price (ADR-048), on the site it counts as 0.

## Update 2026-12-30 (4): the audit before the boards are linked to 1C

User: before real materials are linked, check the project for dead code, crashes and errors. All 1 048 variants (end sizes, every
decor) at the live prices, and 15 kinds of 1C answers (gone, no price, 0, another currency, a shared article, a film, a pack,
a jump, no sheet size): nothing crashes and a doubtful 1C price does not reach the list. Fixed:

- **Google Sheets silent.** On 2026-12-29 23:03 Tashkent every quote of a visitor failed for some seconds. A running server now
  keeps the last good price list and catalogue for up to an hour (`server/lastGood.ts`), requests arriving together share one
  read, and a read answered with 5xx is tried once more. A server that has just started has nothing kept: still no price.
- **A fitting or the edge band at 0** (an emptied field) was counted as free, so the total was too low. It is now a missing
  price: the customer reads "Narxni menejer aytadi", staff see which part it is. A work priced 0 still counts as 0.
- **A board's first price given per pack** waits for the manager, as a fitting's already did.
- **Half a save** (ADR-030): when the prices cannot be written after the catalogue was, the catalogue is put back.

Known, unchanged: a 1C price in USD is turned into so'm at the assumed 12 900 (`usdRate`, no field on `/manager`). Every price
linked so far is in so'm.

## Update 2026-12-30 (5): demo totals end by themselves

`DEMO_BOARD_TOTALS` is gone, see ADR-060: a board is counted at the demo price only while nobody has ever
priced it.
