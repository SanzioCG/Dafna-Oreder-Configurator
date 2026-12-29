# ADR-050: Help where the visitors stop (the size step and the review)

- Status: proposed (waits for the founder's look at it)
- Date: 2026-12-29
- Changes: ADR-010 (flow), ADR-011 (contact data), ADR-044 (review wording); uses ADR-032 (funnel)

## Context

The founder's funnel of the website: 204 visitors reached the size step and 94 (46%) went no further;
89 reached the review and 77 (87%) did not open the contact form; of the 12 who did, 11 (92%) did not
send it. The founder sketched a solution for both places.

## Decision

- **Every step** (founder, 2026-12-29: not only the sizes; in Uzbek and Russian) has a low row above
  its card that offers help. Under the sizes, as first drawn, it was below the screen's edge on every
  common screen. It opens a sheet with the phone number and the consent. The visitor stays on the step
  and can go on alone. The row is green (`--success`): the founder asked for a colour that stands out,
  green or light red; red reads as an error next to the form messages.
- **What the office gets:** the step the visitor stopped on, what they chose up to there, and which
  choices they have not opened yet. Those still hold the model's defaults, so Telegram names them as
  not chosen instead of printing them as a choice.
- **Review:** the separate contact screen is gone for the product on screen. The price, three rows
  (model, size, decor; the others under "Batafsil") and the phone form are one screen.
- **The name is optional on the website** (the manager asks it on the phone). A kiosk still requires
  it: the server tells them apart by `kioskId`.
- **Header:** once a product is on screen the contact button also offers a call back, same sheet.
- **For the office** a help request is an ordinary application with `request` set (`help`,
  `callback`): a line in Telegram, a badge on /manager, the new last sheet column "So'rov" (AG,
  sheet format 9). It is not the manager's note, which goes on to the workshop.
- **Kiosk:** unchanged (its own consultant button, contact screen and keyboard). The website's cart
  keeps the contact screen, with the optional name.

## Funnel

- "contact" is now entered when the visitor goes into the review's phone field, so the numbers before
  and after this change count slightly different things.
- A help request does not mark the visit as sent (it would count the skipped steps as reached). It
  counts in "Yordam so'ragan" when the sheet is opened.

## Consequences

- A visitor who asks for help and then sends the order leaves two applications with one number.
