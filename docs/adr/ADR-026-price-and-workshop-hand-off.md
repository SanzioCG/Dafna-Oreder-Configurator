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

## Update (2026-12-04): the office changes the product agreed on the phone

The next step named above. Sales call the customer; when they agree on another size, decor or
count, the office changes the application itself, so the price and the workshop's files follow,
instead of writing it into the note only.

- **Where.** "Buyurtmalar" → the application's drawer → "Mahsulotni o'zgartirish": the
  collection model's choices as the site offers them (Kenglik, Chuqurlik, Balandlik in mm,
  Polkalar / Tortmalar soni, Rang) and Soni. `POST /api/orders {ref, id, edit: {values,
quantity}}`; who may change it is who may change the status (D-54: an operator only their own).
- **What may change.** Only an application of a collection model (ADR-025) whose template is
  still current, and only `width`, `depth`, `height`, `shelves`, `drawers`, `decor` that the
  model has, merged onto the stored params. The engine checks it as on submit: no
  customer-blocking issue and only the sizes the site sells (`NON_STANDARD_SIZE` otherwise; the
  technologist has not confirmed the rest of the ranges). A Lester application cannot be changed
  here (`not_editable`).
- **Never after the hand-off.** Once "Ishlab chiqarishga berildi", the workshop has the files:
  a change is refused (`in_production`) and is agreed with the workshop directly.
- **Nor once cancelled** (2026-12-04, after the live check): a "Bekor qilindi" application is
  neither changed nor put back (`cancelled`), and the drawer shows neither button. If the order
  comes back, the office first sets another status.
- **Written to the sheet.** The readable columns (O'lcham, Korpus, Eshik, Qismlar, Eshiklar,
  Mahsulot), `params JSON`, `templateVersion` (the current one), `engineVersion`, Soni, Menejer,
  and the price again: the whole order nested together as on submit (cancelled products aside),
  this product's share. The other products of the order keep the price the customer saw. No price
  list: saved without a price.
- **What the customer sent stays.** Two columns appended (`SHEET_FORMAT_VERSION` 8, 32 columns
  up to `AF`): "O'zgartirildi" (`2026-12-04 12:30:00 · Malika`, the last change) and "Asl ariza"
  (hidden: JSON of the params, template version, count, size, decor and price as sent, written
  on the first change only). The drawer shows both: "Mahsulot o'zgartirildi" and "Mijoz
  yuborgan".
- **The workshop.** Its PDF and GibLab file are built from the application as it is when given
  to production, so they follow the change; its message says "Telefonda o'zgartirilgan (…):
  fayllar yangi holatda".
- **The new price before saving.** While the office chooses, the drawer shows "Hozirgi narx"
  and "Yangi narx" (and the new size): the same request with `edit.preview: true`, computed on
  the server exactly as the save would be, nothing written. The office tells the customer the
  number on the phone, then saves. A choice the engine refuses says why and cannot be saved.
- **Back to what the customer sent.** "Mijoz yuborgan holatga qaytarish" (after one more
  question) writes "Asl ariza" back: params, template and engine version, the readable columns,
  count and the price the customer saw; "O'zgartirildi" says "… · asl holatga qaytarildi"; "Asl
  ariza" stays. `POST {ref, id, revert: true}`; not after the hand-off (`in_production`),
  nothing to go back to (`not_edited`). "Asl ariza" therefore keeps every readable column.
- **The workshop's PDF before the hand-off.** "Sex uchun chizma (PDF)" in the drawer opens
  `GET /api/orders?pdf=<ID>`: the same order PDF the workshop would get if given to production
  now (an operator only their own), so the office checks it first.
- **Not here.** No discount and no price typed by hand (founder, 2026-12-04: "hech qanday
  chegirma kerak emas"): the price is always the server's. The sales chat gets no message about
  a change; the customer's assembly PDF (QR link) shows the changed product.
