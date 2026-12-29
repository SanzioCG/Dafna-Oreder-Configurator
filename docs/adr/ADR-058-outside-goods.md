# ADR-058: Goods bought outside 1C, added to the collections by the staff

- Status: proposed
- Date: 2026-12-30
- Changes: builds on ADR-016 (server price), ADR-030 (shared saves), ADR-045 (price safeguards),
  the collections' assortment (founder 2026-12-01) and the hand price of a board (ADR-054)

## Context

The founder: not everything Dafna uses is in 1C. Some is imported, some comes from local shops. The
staff should add it to a collection themselves, as they buy, and it must show in the configurator.
Feet, castors and handles are attached to the collections by the purchaser, not chosen by the
customer. A new fitting is asked what it is from a fixed list, so that it lands in the right place,
and its photo is what the configurator shows. A 3D model of it may follow later.

## Decision

- **One page, one save:** `/manager` › "Tashqi tovarlar" (`manager/OutsideSection.tsx`) adds a
  fitting, a board or a finished good, with its price, photo and collections. Until "Saqlash" gives
  it an id a collection names it `new:<key>`; the server puts the id in (`server/catalog.ts`).
- **Fittings:** `FITTING_KINDS` = hinge, slide, handle, foot, castor, clothes rail, pull-out
  hanger, lock, desk frame, other. The type decides
  which drawn items it may stand in for (`canReplace`): the same kind only; anything but a hinge
  or slide only by an added item; never a push latch, whose models are drawn without handles.
  The bill of materials, the price and "Mexanizmlar" use the added item, with its photo and text.
- **The construction does not change.** Holes, heights and the 3D stay as drawn: the form reminds
  that a handle needs the same hole spacing and a foot the same height. When the model of a fitting
  comes, its shape is added to `FITTING_SHAPES` under the item's id.
- **Boards:** 16 mm LDSP, as the collections are drawn; added to the collection's colours.
- **Finished goods** (`CustomGoods`, "Katalog" rows of type `tovar`): a photo card with a final
  price in the review and the cart, no 3D. The cost stands in the price list, the customer gets
  cost + profit %, rounded. An application keeps them as text with their sums in the last column
  "Qo'shimcha tovarlar" of its first product; the price column stays the furniture's. They go to the
  sales message, not to the workshop.
- Nothing is deleted, only hidden, as every catalogue entry. An assistant adds goods without prices.

## Consequences

- No collection has a castor or a lock in its drawing, and "other" has no place by its nature: these
  are kept in the list and the form says that they show nowhere yet.
- A change of a collection's fitting also shows on older applications opened again, as hinges and
  slides did before: their stored price stays.

## Update 2026-12-30: B2B offers them too, and types nothing

Founder, on the "add to the request" window of `/b2b`: "these names and prices we do in the configurator's admin
panel".

- The window has a group "Tashqi tovarlar": every visible finished good, whatever its collection, with its photo.
  A line keeps only the good's id (`GoodsLine.outside`); the server takes its name and cost from the office's list
  of today and adds B2B's markup, as for furniture.
- "Nomi va narxini qo'lda yozish" is gone, and so is typing a purchase price over a product of dafna.uz: it is sold
  at the shop's price anyway. The window leads to `/manager#tovarlar` instead. The 1C search stays.
- Requests kept from before with a thing typed by hand still open and count at the price they had.
