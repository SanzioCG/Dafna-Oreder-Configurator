# ADR-061: No application is lost, no status lands on another order

- Status: proposed (production audit of 2026-12-30)
- Date: 2026-12-30

## Context

The audit reproduced three faults on made-up storage:

1. Google Sheets silent or refusing: `/api/submit` answered 503 and told Telegram nothing. Unless
   the customer pressed "Qayta urinish", the application was gone.
2. A row was written by its number, read seconds before (the workshop's files are sent in between).
   When the admin deleted a row above meanwhile, "Ishlab chiqarishga berildi" went to the next order.
3. The same request arriving twice at once (a resend while the first is still running) made two
   applications, with two IDs and two messages.

## Decision

- **The sheet stays the store; Telegram is the way out.** A refused write is tried once more (after
  a look whether it was written after all). What still is not stored goes to the sales chat, marked
  "Jadvalga yozilmadi". The customer gets the ID, without the document links, which read the sheet.
  503 is left for the case that Telegram is silent too.
- **Google is waited for only so long** (`WAIT` in `submit.ts`; the catalogue 4 s in the entry): the
  page gives up after 15 s, the function ends at 20 s.
- **Every write finds its row by the application's ID right before it writes** (`RowRef`); an
  application that is gone answers 409 `row_moved` and no other row is touched.
- **One request, one application.** An ID already in the sheet under the same key is that product.
  When both were appended, the first row stays; the later one removes only its own exact row and
  sends no message.
- A retried Telegram message that was delivered is not marked failed when only the note of it failed.

## Consequences

- An application marked "Jadvalga yozilmadi" is not on `/manager`: the office works from the message.
  It is not added to the sheet by itself.
- One more small read per write (one column). Between that read and the write a fraction of a second
  remains; closing it fully needs a database.
- An answer lost on the way may leave both a row and a marked message, with the same ID.
- No sheet column, template, price or workshop file changes.
