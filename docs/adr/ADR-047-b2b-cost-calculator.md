# ADR-047: the B2B cost calculator

- Status: proposed (2026-12-25), waits for the founder's review
- Builds on: ADR-016 / ADR-045 (the price), ADR-031 (who sees money)

## Context

Founder, 2026-12-25: B2B staff need the cost (tannarx) of a piece of furniture before the rest of the
offer (KP) tool. They build it themselves, seeing the size change; the calculation and the prices are
those of the configurator's admin. What the cost counts "will be settled later". Many prices are still
trial figures.

## Decision

- A page of its own, `/b2b` (`src/b2b`), apart from the configurator's screens; the same staff accounts.
  It starts with the models the site sells: MODEST, CYBER, TINARIO.
- **One calculation.** `costOf` (`packages/engine/src/cost.ts`) takes `priceOrder`'s breakdown, before the
  profit %. A test holds it equal to the configurator's subtotal for every model. Prices are read from the
  tab "Narxlar" and never written.
- **Sizes** may be typed in mm anywhere within the template's own range, not only the sold sizes. One
  that is not sold is marked "Standart emas: ishlab chiqarish bilan kelishing".
- **Quantity** up to 200: the pieces are cut together (D-60), so ten desks cost less each than one.
- **What the cost counts is data.** Each item (boards, edge band, each kind of hardware, each service) has
  a switch, and B2B has items of its own (per m², per metre of band, per product, %). They are kept in a
  new tab "B2B tannarx", with the ADR-030 version check. The site's price does not know them.
- **Trial prices are marked** per line, and their share of the total is said above the lines. A board not
  linked to 1C is a trial price even when a figure is typed (founder 2026-12-23: board prices come from 1C).
  Hardware, the edge band and labour are trial while they stand at the demo list's figure. The lifting
  frame's figure is the founder's own.
- Connectors, screws and shelf pins are in no price (D-28); the page names them with their count.
- Only admin and manager get an answer from `/api/b2b` (the ADR-031 rule). Who else may see the cost is open.

## Not done

- The selling price and B2B's profit %, the offer itself, bought-in goods, custom and loft furniture.
