# ADR-046: Products side by side in 3D; one step between the panel and the configurator

- Status: accepted (founder 2026-12-24: design, then going live once products can change places)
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
- All products stand together in ONE live 3D scene (`cart/CompareStage.tsx`), on one floor, fronts on
  one line, at true size, each with its number and size above it. The first version had a 3D window
  per card; the founder (2026-12-24, 07:29Z) meant the models themselves next to each other, to see
  their proportions. A long lens (12°) keeps two products of one height equally tall on the screen;
  the row turns up to 40° to each side, so the products do not hide each other. The page's own 3D is
  paused behind the comparison. A browser without 3D shows the pictures taken for the cart.
- The customer changes the products' places (founder, 07:38Z): dragging a product along the row, or
  the arrows on its card (keyboard, no 3D). Neighbours make room; the numbers and the cards follow the
  scene. A drag beside the products turns the scene. The cart's own order does not change.
- Under the scene: one card per product with the same number.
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

## Update 2026-12-30

"Konfiguratorni ochish" is a plain line at the bottom of the menu, above the account, not a blue
button on top (founder). It opens as before.
