# ADR-046: Products side by side in 3D; one step between the panel and the configurator

- Status: proposed (design approved by the founder 2026-12-24; waits for the look at the real page)
- Date: 2026-12-24
- Changes: ADR-010 / D-25 (cart), D-60 (the office's sheets in the cart), ADR-032 (who is counted)

## Context

Founder, 2026-12-24: a customer finishes one piece of furniture, configures another one and wants
to check two or three of them side by side, in 3D. And the staff should go from /manager straight to
the configurator without signing in again, with a button there that only signed-in staff see.

## Decision: comparison

- The cart is the list of what is compared (up to 5 products). From two products on it has
  "Yonma-yon solishtirish"; the review has the same button once the cart holds something: it puts
  the finished product into the cart and opens the comparison.
- Every card is live 3D (`cart/CompareModel.tsx`, the viewer's own `Scene`). All cards frame one
  common box, so sizes compare truthfully. A card out of sight draws nothing; the page's own 3D is
  paused behind the comparison. A browser without 3D shows the picture taken for the cart.
- The rows are the review's (`ui/specRows.ts`), the same fact on the same line in every card.
- A card's price is the product's price bought alone; the foot has the price of all together and
  what cutting together saves.
- "Faqat shuni olish" sends an application with that product only. The others stay in the cart until
  it is sent, so "Orqaga" loses nothing.

## Decision: staff

- /manager has "Konfiguratorni ochish". With unsaved changes it opens in a new tab.
- The website's header has "Admin" for signed-in staff. The session cookie is HttpOnly, so
  signing in leaves a hint in localStorage (`dafna.staff`); only then does the site ask
  /api/auth who is signed in. The hint gives no rights. A customer's visit makes no request.
- Never on a shop kiosk: it is a shared device.
- Such a browser is not counted in the visitor statistics.
- The sheets per board in the cart are shown in staff mode only. Before, a signed-in staff member
  showing the site to a customer showed them too.
