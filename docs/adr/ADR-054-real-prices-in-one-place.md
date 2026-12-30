# ADR-054: Real prices in one place

- Status: accepted (live 2026-12-29)
- Date: 2026-12-29
- Changes: builds on ADR-045 (1C keys), ADR-048 (B2B cost)

## Context

The founder: the B2B step is enough up to the customer's agreement, but with real prices. On that
day one board was linked to 1C; the other boards, the edge band and nearly all fittings stood at
trial prices, and the metal profile, the pedestal lock and the cable grommet had none. "Furnitura"
on `/manager` lists only a few parts, so handles, hinges, slides and feet had no place for a price.

## Decision

- `/manager` → "Real narxlar" (`/manager#narxlar`, for the office): every part the site's models and
  B2B's furniture are priced with, that is still at a trial price or at none. Each row has the source
  of its price, its 1C code and, except for boards (1C only), a price to type. The workshop's rates
  stand under it. `/b2b` leads there from its note about trial prices.
- "1C dan aniq mosini topish" asks 1C for the parts whose item is surely known: the board pairs the
  founder agreed on 2026-12-25, the article in the part's own name, or the full name in the stock
  report. An item is offered only when it is the ONLY one that fits (`erpMatch`, action `match`);
  films and edge bands never stand for a board. Several or none: a person chooses.
- Nothing is linked by itself: the page shows the item found with its 1C price, a person taps
  "Ulash" and then "Saqlash". A part 1C has no price for is not linked.
- A part counted by the metre (edge band, rail, metal profile) takes a 1C price only when 1C counts
  the item in metres; the price of a whole bar or roll is never taken for a metre's.
- B2B's own parts (profile, lock, grommet) are refreshed from 1C like the others.
- The assistant (ADR-031) links items but types no amount and does not see the rates.

## Consequences

- These prices are the same ones the site counts with, so linking a part changes the site's price
  too; the page says so.
- Not known, and not guessed: the 1C item of the 22 mm Дуб сонома светлый, the edge band, the
  profile, the lock and the grommet, and the workshop's rates for cutting, edging and assembly.
- The freeze rule is not touched: saved applications keep their own price.

## Update 2026-12-29: the hangers of deeper wardrobes

The list read only the hardware of the drawings, so the 400 and 450 mm pull-out hangers, which the
fills put in place of the drawn 350 mm one in deeper wardrobes, were not in it and kept their trial
prices unseen. The fills' hangers, rail and holders are now listed too, and a test goes through the
sizes, depths and fills of every model sold: whatever a cost counts has to be in the list.

## Update 2026-12-30

A board that is not linked to 1C may be priced by hand here (by the sheet): see ADR-048, update 2026-12-30.

Founder, 2026-12-30: no trial prices any more. `/b2b` offered every board of the catalogue, also those
with no item to buy in our thickness: they could only ever have a trial price, and were not listed here.

- B2B's own furniture is offered only in boards that can be bought (`src/b2b/boards.ts`); every one of
  them is on "Real narxlar". Walnut H3710 (dropped 2026-12-25) is no longer offered here either. A
  request saved in such a board still opens in it; any other 1C board is put in on the cost panel.
- The match button also asks for B2B's further boards: the maker's code and structure in our
  thickness, and the white 22 mm (0101 PE). A person still looks at each item before linking.
- Known limit: hardware, edge band or cutting typed at exactly the trial list's figure still counts
  as trial.

## Update 2026-12-30 (2): a price is entered with the item itself, "Real narxlar" is gone

Founder: "the price ended up in two places", then: "we add it on the materials with its price, and
attach those to the collections; what is hard about that". And: "where nothing sure was found I fill
it in myself by the 1C article".

- One place each: a board and the edge band on "Materiallar", a fitting on "Furnitura", work on
  "Xizmatlar". The page "Real narxlar" is removed; `/manager#narxlar` (from `/b2b`) opens
  "Materiallar". A board is attached to a collection on "Kolleksiyalar", as before.
- "Materiallar" and "Furnitura" now list every board and fitting that is in a price
  (`pricedParts`), B2B's own furniture included (marked B2B). Each says where its price comes from:
  1C, typed, trial, none. "1C dan aniq mosini topish" and "only the trial ones" stand on both pages
  (`PriceMatch.tsx`).
- An article typed into "1C kodi" is searched with Enter. One article names several items (5981 BS:
  seven boards), so the search shows each item's name and price, and a person picks; the price and
  the sheet size come with it.
- "Xizmatlar" says at each work of 0 that it is not in the price.
- The dollar cost of the November stock report left "Furnitura": it was a second, older price.
- B2B no longer offers a board added on `/manager` that is hidden there or repeats another's name.
- 1C requests per person: 200 in 10 minutes (was 60), since linking one item takes three.
