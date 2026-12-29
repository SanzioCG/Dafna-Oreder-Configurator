# ADR-059: On /b2b the inside of a cabinet is chosen by a drawing

- Status: accepted (founder 2026-12-30: "Ha, saytga chiqar")
- Date: 2026-12-30

## Context

Founder, 2026-12-29: "B2B people are no constructors, so do this with the configurator's helpers
too, that is how the inside of a cabinet is divided." On `/b2b` a site wardrobe's inside was two
plain lists ("left side", "right side"), and a cabinet put together freely had shelf and drawer
counts for every compartment: a constructor's words.

## Decision

- One field for both (`b2b/InsideField.tsx`): the cabinet from the front with its doors off, its
  compartments to click, and under it what may go into the chosen one, as cards: a drawing, what it
  is, what is kept in it. The words are the configurator's own.
- The drawings are made from the boards the engine gives for this very size (`frontOf`), not from
  fixed icons, so a card shows what will be made.
- The 3D follows: its doors open while the inside is chosen, the compartment is marked and can be
  tapped there; the doors close when the size, the doors or the colour is changed.
- A free cabinet's cards set its counts (`sectionFor`): the fullest that the height takes. A kind
  that does not fit (clothes lower than 900 mm) cannot be chosen and says so. The counts stay under
  the cards for the chosen compartment.
- A pedestal's drawers and CYBER's shelves keep their number buttons, with the drawing above them.

## Consequences

- Nothing changes in what is saved, in the cost, in the engine or in the configurator.
- The clothes rail of a free cabinet has no checkbox any more: the cards with clothes set it.
