# ADR-026: The application keeps its price; the workshop gets files only on hand-off

- Status: accepted (founder, 2026-12-03)
- Builds on: ADR-011 (submission pipeline), ADR-016 (live prices and the manager page),
  ADR-019 (cart / multi-product order)

## Context

Moving from a demo to real orders, two gaps in the order flow came up.

1. **The price was not kept.** The customer saw a price on the review step (`/api/quote` of the
   whole order), but the application did not store it. It was not in the sheet, in Telegram or on
   the manager page. When sales called the customer, they did not know what the customer had
   seen. After a price change the old number was gone.
2. **The workshop got the cutting file too early.** The GibLab file went to Telegram with every
   new application, before anyone had called the customer. The workshop could cut an order that
   was still going to change on the phone, or be cancelled.

## Decision

**Price**

- `POST /api/submit` computes the order's price on the server with the same price list and the
  same function as the quote (`priceOrder`: every piece of every product nested together).
- Each application (one product of the order) stores `price`, the price of its pieces together
  in so'm, and `priceList`, the list version (`live-…`, or `demo-…` = test prices). The two
  sheet columns `Narx, so'm` (a number, shown as `1 438 000`) and `Narxlar` (hidden) are
  appended at the end.
- A missing or unreadable price list never stops an application. It is saved without a price
  (`null`, an empty cell). Applications from before this day also have no price.
- The price is shown in the sales Telegram message (`💰 Narx`, with the piece price when there
  are several, and "sinov narxi" for the demo list). It is also shown on the manager page, in
  the list and in the application's drawer. The operator sees it too: it is the number the
  customer saw, not a cost.

**Workshop hand-off**

- A new application sends the sales chat the summary and the order PDF only. The GibLab file
  is no longer sent there.
- On the manager page, the status "Ishlab chiqarishga berildi" sends the workshop's Telegram
  chat a message, the order PDF and the GibLab file **before** the status is saved.
  - The message holds what to make and the manager's note (with the note just typed). It holds
    neither the customer's name and phone nor the price.
  - If the send fails, the status stays as it was. The manager sees "Sexga yuborib
    bo'lmadi" and saves again later.
  - Saving the same status again, or any other status, sends nothing.
  - A file that cannot be built is named in the message, so the technologist can prepare it by
    hand.
- The workshop's chat is the optional `TELEGRAM_WORKSHOP_CHAT_ID`. Without it, the hand-off goes
  to the sales chat (`TELEGRAM_CHAT_ID`). The bot must be a member of the workshop's group.
- A status chosen by hand in the Google Sheet sends nothing. The manager page is the way to
  production.

## Consequences

- The sheet has 30 columns (up to `AD`). The API widens an older sheet and rewrites its header
  by itself. `SHEET_FORMAT_VERSION` is 7.
- Corrections agreed on the phone still go into the manager's note: the workshop reads them in
  its message. Editing the application itself, so that the files follow the change, is the next
  step.
- `vite dev` has no Telegram: there the status changes and the page says that nothing was sent.
