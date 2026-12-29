# ADR-048: the B2B cost calculator

- Status: accepted (2026-12-25): the founder approved publishing it, open to admin and manager
- Builds on: ADR-016 / ADR-045 (the price), ADR-030 (saves do not undo each other), ADR-031 (who sees money)

## Context

Founder, 2026-12-25: B2B staff need the cost (tannarx) before the rest of the offer (KP) tool. The first
version offered only the site's collections, and he answered: no difference from the configurator is left;
they must be able to choose any model and put in any hardware, "we are connected to 1C"; B2B's
possibilities must be wider. What the cost counts "will be settled later". Many prices are still trial figures.

## Decision

- A page of its own, `/b2b` (`src/b2b`), apart from the configurator's screens; the same staff accounts.
- **The unit is a customer's request**, not one product: up to 40 lines, each with a quantity (to 200). All
  pieces are cut together (D-60). Lines are of three kinds:
  - B2B's own furniture (`packages/engine/src/b2bFurniture.ts`): a desk and a coffee table on a metal frame,
    a drawer pedestal, a wardrobe, an office cabinet, open shelving, the REZE manager's desk. Free sizes;
    a cabinet is put together from compartments, each with its shelves, drawers and clothes rail. The
    picture studio draws these same parts (ADR-047, eighth update).
  - every model the site sells, any size within its template's range;
  - a bought-in thing: an item of 1C, or a name and a price typed by hand.
- **Any item of 1C.** Every board, edge band and hardware line may be replaced by any 1C item, its count
  changed, and any 1C item added. The page sends the item's key only; the server asks 1C for the name and
  the price (kept 10 minutes) and never trusts the page's. A 1C unit that is not the line's (a 6 m bar
  for metres) needs the number of metres in it. If 1C is silent the item stands at 0 and the page says so.
- **One calculation.** `costPieces` uses the site's own BOM, raskroy and prices, before the profit %. A test
  holds it equal to the configurator's subtotal for every model. Prices of "Narxlar" are read, never written.
- Above about 1200 parts the raskroy is done on a smaller batch in the same proportions (a test holds it
  within 3 %), so a request of hundreds of pieces answers in under a second.
- **What the cost counts is data**: a switch per item, and B2B's own items (per m², metre of band, product, %),
  in the tab "B2B tannarx" with the ADR-030 version check.
- **Trial prices are marked** per line, with their share of the total. A board not linked to 1C is a trial
  price even when a figure is typed (founder 2026-12-23). Hardware, the edge band and labour are trial while
  they stand at the demo list's figure. The metal tube, the lock and the cable grommet have no price until
  a 1C item is picked, and are said to have none.
- Only admin and manager get an answer from `/api/b2b` (the ADR-031 rule). The founder chose this on 2026-12-25.

## Limits

- The construction of B2B's own furniture is drawn from pictures and **not confirmed by production**: it gives
  a cost, never a cutting list. They are no templates; the freeze rule (ADR-011) does not cover them.
- Not counted: screws and connectors; the inside of the REZE desk's low cabinet; welding and painting of the
  frame (an own item can be added). A 1C board keeps the 3D's old colour, and the old thickness.
- The request is kept in the browser of the person who made it, not on the server.

## Not done

- The selling price and B2B's profit %, the offer itself, saved requests, drawing any shape at all.

## Update 2026-12-26: the shop's goods, and materials by name

Founder: the "Tayyor mahsulot" tab must show what is on the website; the materials must be larger and found by name.

- **Goods of dafna.uz** (`server/siteGoods.ts`): read from the shop's public category pages (their
  `__NEXT_DATA__`), about 1 490 products with picture, code and price. `GET /api/b2b?list=site` needs no sign-in,
  since the shop shows the same to everyone; Vercel's CDN keeps it half an hour and shows the old list while a new
  one is read (the shop takes about 15 s for all). A list with a page missing is never answered.
- Only name, code, price, address and picture are kept. The shop's JSON also carries `dealer_price`; it is dropped
  and was reported to the founder.
- **The shop's price is a selling price, not a cost.** Such a line has the source `site`, is marked "sayt" and warned
  about; the staff may type what Dafna pays instead. A kept request follows the shop's price until then.
- A material is chosen in a dialog of large pictures, searched by name or code in Cyrillic or Latin letters.
- Not certain: the shop has no published API; when it changes its pages the tab says so, and 1C and typing stay.

## Update 2026-12-29: several customers, several things at once

Founder: adding several different things for one customer must be quick. A clickable sample was shown first; the
answer was "ok, go on, feedback later".

- **A request belongs to a customer.** The page opens on the list of requests; each has the customer's name, its lines
  and its last cost. They stay in the browser (`dafna-b2b-requests`, at most 100) until the server keeps them; the only
  request of before becomes the first one. The name is never sent to the server, which gets the lines alone.
- **One window adds everything**: collections, B2B's furniture, the shop's goods, 1C, with one search and a quantity on
  every card. It stays open until "Tayyor". One more of the same thing is a larger quantity, not another line; a thing
  changed since (size, colour, a 1C part) is a line of its own.
- The request is a list first (picture as it is now, size, colours, quantity, cost); a line opens its construction, 3D
  and cost as before.
- **One colour for the marked lines.** A board is replaced only by one just as thick, so the construction stays: a
  22 mm work top not made in the colour keeps its own, and the page says so. A collection takes its own decors only.
  Colour and deletion can be taken back for 8 seconds.
- A line whose model or board has changed since is still dropped, but the page now says how many were.
- Not done: rooms (groups that can be copied), pictures of a whole request, the offer, requests on the server.
