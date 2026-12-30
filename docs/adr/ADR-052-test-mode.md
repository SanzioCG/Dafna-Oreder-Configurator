# ADR-052: A test mode that stores and sends nothing

- Status: accepted (live 2026-12-29, PR #41)
- Date: 2026-12-29

## Context

The founder cannot try a change of the order path by hand on the live site: a test application must
not land in the real sheet or the sales chat ("baza tushmasligi kerak").

## Decision

- `/manager` has a link "Sinab ko'rish" that opens the site in a new tab with `/?sinov=1`. The mode
  lasts as long as that tab; a dark strip on top says that nothing is saved and has "Chiqish".
- `submitApplication` is the one way every form sends (application, contact screen, help request).
  In the test mode it posts to `POST /api/orders?sample=1` instead of `/api/submit`, so a test never
  reaches the real address, not even when it fails. The answer is shown in a window: the message,
  the drawing (PDF) and the 3D link with its QR code.
- The sample address needs the staff sign-in. It runs the real submit handler and the real Telegram
  notifier (`server/sample.ts`) on a store in the request's own memory and a `fetch` that keeps the
  message. It is given neither the sheet's store nor the bot's token. Staff who see no money get no
  price in the message.
- The number starts with `SINOV-`, on the drawing too, so a sample is not taken for an order.
- The 3D link of a sample carries the product itself, signed (own prefix in the HMAC) and valid for
  one day, because there is no application to look up. It has no contact data.
- Visits in the test mode are not counted in the statistics.

## Consequences

- `/api/submit` does not change.
- The Google sheet, Telegram delivery and the retry job are not covered by a test in this mode.

## Update 2026-12-30

The founder took the link "Sinab ko'rish" out of the menu of `/manager`. The mode itself stays: a
signed-in staff member opens it by its address, `/?sinov=1`.
