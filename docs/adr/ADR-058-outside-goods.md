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

## Update 2026-12-30 (2): each thing is added on the page where its price stands

Founder, on prices standing in two places: "we add it on the materials with its price, and attach those to the
collections" (ADR-054, its second update of the day). So the first point of the decision changes:

- "Tashqi tovarlar" keeps the finished goods only.
- A fitting 1C does not have is added on "Furnitura" and a board on "Materiallar", both with "Qo'lda qo'shish"
  (`manager/OutsideForms.tsx`). The form asks the price of a new thing only; a saved one's is changed in its row or card.
- The fitting's form also opens for any added fitting ("O'zgartirish"), one taken from 1C too: name, photo, text and
  the collections it stands in. The row says where it stands.
- A board may be MDF or of another thickness, as before; only 16 mm LDSP is offered as a collection's colour. The
  collection can be left for later, on "Kolleksiyalar".

## Update 2026-12-30 (3): gathered in a list first, put into a collection later; a good's own %

Founder, on the form of a new finished good: "not to a collection at once: they are gathered here first, then one opens
the collection and adds them from there", and "a percent could be added too, after the cost".

- No form asks for a collection any more: a good, a fitting and a board are only added to their list. They are put into a
  collection on "Kolleksiyalar", which has a folder "Tayyor tovarlar" beside the colours and the fittings. What stood in a
  collection stays there.
- A good in no collection does not show in the configurator. B2B offers every good on sale, as before.
- A finished good may have its own % (`PriceList.goodsMarkupPct`, rows `tovar_foiz` of "Narxlar", 0-500). It replaces both
  general ones for that good: the site's profit and B2B's markup. Empty = the general ones. The form shows both prices.
- The % is money: it stays out of the public catalogue, and an assistant neither sees nor changes it.
- The reminder that a new handle needs the same holes, a foot the same height and so on moved to the collection's
  "Furnitura" folder, where the fitting is chosen.

## Update 2027-01-01 (4): added fittings are attached to a collection as boards are

Founder: "boards are added to the materials, fittings to the fittings, and we must be able to attach them to the
collections"; "each collection has its own fittings and material, but we give some room in the configurator".

- The collection's folder "Furnitura" has a list of attached fittings (`CollectionSettings.fittings`, "Katalog" row
  `kolleksiya | <family> | furniturasi | <ids>`), filled from the fittings added on "Furnitura", any number of a type.
  One in use (`hardware`) counts as attached, so collections saved before need no change.
- The drawn fittings stay the base. The office marks which attached one stands in a drawn one's place; the customer
  does not choose. `canReplace` and the built-in hinges and slides work as before.
- A fitting of a type that no model of the collection has a place for (lock, castor) may be attached too; its row says that it
  shows nowhere and is in no price until the model is changed.
- An attached fitting cannot be taken off the "Furnitura" list; taken out of the collection, its drawn one is back.

## Update 2027-01-01 (5): "Tashqi tovarlar" holds whatever 1C does not have

Founder: "an outside good means 1C does not have it; it can be anything"; "a fitting or other various things, but we
filter them". This changes the first point of update 2.

- The page lists every added board and fitting without a 1C item (`isOutside`) and the finished goods. "+ Qo'shish" asks what it
  is, then opens that form. The list is filtered by kind, a fitting also by its type, and searched by name.
- It is one entry, not a copy: a board or a fitting still stands on "Materiallar" / "Furnitura", where its price is only
  shown. It is typed on "Tashqi tovarlar". Once a 1C item is linked to it, it leaves this page and its price is 1C's.
- "Qo'lda qo'shish" of those two pages became "1C'da yo'g'ini qo'shish" and leads here. A board's card (colour, photo, sheet)
  stays on "Materiallar"; "O'zgartirish" opens it.
- "Bosh sahifa" counts their missing prices under "Tashqi tovarlar". Attaching to a collection is as in updates 3 and 4.
