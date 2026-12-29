# ADR-055: One colour picker everywhere

- Status: accepted (live 2026-12-29)
- Date: 2026-12-29
- Changes: builds on ADR-048 (B2B), ADR-047 (picture studio)

## Context

The founder: choosing a colour must be larger everywhere and have a search, as one thing that works;
and the pages are to be audited as a whole (screens and architecture), the mistakes found corrected.
There were five pickers: the configurator's small tiles, B2B's list of names, a paint window of its
own, plain selects on `/manager` and in the picture studio. Two had a search.

## Decision

- `ui/ColourGrid.tsx` is the only picker of the site: large square pictures, a search by name or
  maker's code in Cyrillic or Latin letters (`ui/find.ts`), Enter takes the only one found. Up to
  three colours show no search. Names stay as they are written, never translated.
- **The configurator** shows it in the colour step, three in a row on a phone.
- **`/b2b` and the order editor on `/manager`** (`manager/ColourField.tsx`): a button says which
  colour is on and opens all of them at the edge of the screen. A tap puts the colour on at once, so
  the 3D and the cost follow while the window stays open; "Qolgan N ta mebelga ham" puts it on the
  other furniture of the request and can be taken back.
- **The studio's page** has no React, so it draws the same picker itself and takes the search from
  the site's code (`cloud/spin.js`). Catalogue boards show their photo there (`/api/decors/<id>.jpg`).
- `/b2b` and the studio are made for a computer only (founder); the configurator for phones too.

## The audit: what was corrected

- Text of 9 to 10 px in the header and the steps on laptops: never under 12 px. Buttons without a
  name for a screen reader, one contrast under WCAG AA in the dark theme.
- On a phone the upper dimension label was cut off by the edge of the 3D.
- `/b2b`: the amount in the add window did not say it is the cost; an offer without pictures had an
  empty column; requests the browser cannot keep were lost without a word; an offer whose PDF was
  still being made went to the customer opened meanwhile; two tabs wrote over each other; a picture
  being drawn when the network went was drawn twice.
- `Requests.tsx` beside `requests.ts` did not build on Windows; a test now forbids such pairs.

## Open

- Requests live in one browser only: a server database is the founder's decision.
- The studio learns the boards when it is deployed: a colour added on `/manager` later is refused
  there until the next deploy.
- The studio and the site are deployed by hand, the studio first.
