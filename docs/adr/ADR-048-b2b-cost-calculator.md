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

## Update 2026-12-29: from the customer to the agreement

Founder: the office already has a CRM; our part goes up to the agreement with the customer, the staff then place the
order in that CRM themselves. Keep it simple.

- **Four stages** in any order: Mijoz, Mebel, Rasmlar, Taklif. Each has one main button and says what is missing;
  nothing missing blocks the way except a price that is not whole. No link to the CRM and no order form of our own.
- **Customer**: name, contact person, phone, need in their words. In this browser only, never sent to the server.
- **Goods that go with furniture**: a line of goods may belong to a furniture line, so many with each piece (`to`).
  Its quantity follows the furniture's; it is copied and deleted with it.
- **Fittings** have a section of their own beside the construction; one 1C choice can be put into all other furniture
  with the same part. The 3D and the pictures still show the old part.
- **Pictures**: the studio (ADR-047) is a separate page with its own password, so the staff bring the finished file
  back by hand. Kept in IndexedDB; a picture is marked old once its furniture has changed.
- **The customer's price** is computed on the server (`markup` in, `sell` out): cost plus a percent the staff type,
  rounded up to 1 000 so'm. The shop's goods stay at the shop's price. The office has not said what its usual markup
  is, so there is no default. A line with an unpriced item has no customer's price and the offer cannot be made.
- **The offer** is printed to PDF by the browser. Every paper given out is kept as it was, with the answer (waiting,
  change asked, agreed). The cost and the markup are never on it. A picture replaced later does change on an old one.
- Not done: requests on the server (another computer does not see them), rooms, pictures coming from the studio
  by themselves.

## Update 2026-12-29 (2): one person makes the whole offer

Founder: "one person works on an offer, that is why I said UX"; the customer's feedback on a finished offer must be
taken in and the offer renewed, changing the furniture as in the configurator.

- **Pictures are drawn from this page.** `Rasmini chiqarish` orders them from the studio and each comes back to its
  furniture by itself, also after the page was closed. No second page, password or file carried by hand; bringing a
  file and the studio's own page (other scenes, other angles) stay.
  - The browser talks to the studio directly (a drawing takes longer than a Vercel function may). `/api/b2b`
    `{action: 'studio'}` gives admin and manager a **ticket**: an end time (1 hour) signed with the session secret.
    The studio asks `GET /api/b2b?studio=<ticket>` whether it is ours, so no secret is shared or added. A ticket may
    order a picture and fetch it by its number, nothing else; only this site's origin gets CORS headers.
  - The studio has to be deployed before or together with the site, else a picture ends in "javob bermadi".
- **The PDF is a file, in one click** (`offerPdf.ts`, `pdf-lib` in the browser, loaded when asked for). The customer's
  name still never leaves the browser. The browser's print window is no longer used. The shop's pictures carry no
  CORS header, so they come through `GET /api/b2b?picture=<file>`, which reads the shop's own picture address only.
- **Feedback and the next variant.** "O'zgartirish so'radi" asks what the customer said. That and their need stay in
  sight over the furniture, the pictures, the add window and an open piece. Every line of the paper leads to its own
  size, colour and fittings with the 3D, the cost and the customer's price beside them.
- **A variant given out keeps its pictures too** (corrects the last line of the update above): they are copied when it is given.
  A picture of furniture changed since is said to be old before the next PDF.
- Later, not now (founder): an agreed offer put into the CRM by itself. Customer, contact, phone, need, rows and prices are kept in
  fields of their own for that. The INN is not asked for here.
- Not done: requests on the server, rooms.

## Update 2026-12-30: the lead manager sets every price, B2B's markup too

Founder: "the lead manager in the admin panel enters the price of everything"; "for B2B it comes from there:
the fee per m² and the percent".

- **B2B's markup** is a field of `/manager` → "Foyda va narx" (`PriceList.b2bMarkupPct`, row `b2b_foiz` of the
  tab "Narxlar"), apart from the site's profit %. Empty until typed: no usual figure is assumed. `/b2b` prices an
  offer with it by itself. The staff may write another for one customer; emptying the field brings the office's
  back. This replaces "staff type it, there is no default" above. Papers given out keep their prices.
- The fee per m², edging, assembly and Rover already came from "Xizmatlar" / "Real narxlar".
- **A board that 1C does not have** can be priced by hand on "Real narxlar" too, by the sheet, and counts as
  typed ("qo'lda"), no longer as a trial price. This changes the rule of 2026-12-23 and ADR-054's "boards: 1C only":
  not everything Dafna uses is in 1C (founder, 2026-12-29). A board linked to 1C still takes its price from there, and
  one 1C does not confirm is still a trial price.
- The assistant (ADR-031) sees no markup and cannot change it.

## Update 2026-12-30 (2): B2B enters no name, price or percent

Founder: "B2B enters nothing now; the configurator's manager enters it". Whoever makes an offer on `/b2b` chooses
furniture, sizes, colours and quantities, and writes who the customer is and what they need. Everything that is
money is entered on `/manager` and only shown on `/b2b`:

- **The markup** is the office's (`b2bMarkupPct`). The field for one customer's own percent is gone, and the server
  takes none from the page. A percent kept in an older request is dropped; papers given out keep their prices.
- **What the cost counts** (the switches and B2B's own items, tab "B2B tannarx") moved from `/b2b` to `/manager`,
  "Foyda va narx" (`manager/B2bCostSection.tsx`). Same data, same API. A page of `/b2b` already open takes a change
  when it is reloaded.
- Goods that are not in 1C: ADR-058, its update of the same day.
- The demo (ADR-056) makes up a markup of 25% where the office has none, as it does with missing prices.

## Update 2026-12-30: every picture of an offer is the same size

- Founder, on an offer with a large wardrobe and small chairs: "the pictures should be about the same size". Furniture and
  goods stand in the same square, on the page and in the PDF; the picture is fitted into it whole.
- Founder, on the first try: "no lines at the edges of the pictures", then "the shadow can go when it is rendered". The square
  has no line of its own, and the studio's PNG without a background has no shadow any more (ADR-047). In a PNG that still has
  one (drawn before), the shadow fades to white before the edge (`fadeOut`) instead of being cut off there. A picture already
  on a request stays as it is until it is drawn again.
