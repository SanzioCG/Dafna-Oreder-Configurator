# ADR-027: The website is the channel (phones first)

- Status: accepted (founder, 2026-12-05)
- Builds on: ADR-007 (design system), D-43 (website vs kiosk), D-49 (the phone layout),
  ADR-016 (prices on the server), ADR-024 (staff sign-in)

## Context

On 2026-12-05 the founder said the shop kiosk is not active any more. The configurator is linked
from dafna.uz, so the website is the channel. Most visitors come on a phone, over mobile data, and
nobody stands next to them.

A walk through the live site and a code audit turned up kiosk-era assumptions that hurt those
visitors:

- **Too small on a phone.** The root size scales with the screen
  (`clamp(12px, min(0.8333vw, 1.4815vh), 40px)`, made for 1920x1080 kiosks). On a 375 px phone
  that is 12 px, so chips came out at 36 px instead of 48, and text at 12 px instead of 16.
- **The price three times.** A phone showed it in the card, in the size line and in the summary.
  The Figma phone design (B6) puts it only in the fixed bottom panel.
- **Back left the site.** The phone's back button left the configurator, because no screen was a
  history entry.
- **A 3D error blanked the page.** With no WebGL, or a phone out of GPU memory, the visitor got a
  white page with no phone number and no way to apply.
- **The quote API was open.** `/api/quote` had no rate limit. A failure (Google Sheets, the engine)
  returned a bare 500.
- **A blank wait.** On a slow phone the page stayed white while the 2 MB app loaded, and that
  included the office panel.
- **Touch hints on a computer.** A computer was told to rotate the model "with one finger".

## Decision

- Phones (≤ 768 px) use `1rem = 14 px`, with every touch target at least 44 px. Figma's 16 px
  looked coarse to the founder (2026-12-05). Computers keep the kiosk scaling.
- The phone layout follows Figma B6:
  - the 3D view is 260 px (a fixed size, not in rem);
  - the bottom panel is `←` (icon only) · size and price · "Keyingi";
  - the card's price tag, the summary and the "Joy" size-price line are hidden on phones.
- On the website (never on a kiosk), each screen is one browser history entry: the products, a
  product's models, each step, the review and the contact form. Back goes to the previous screen.
  Once the application is sent, back stays on the "sent" screen. The start screen's product is now
  held by the app, so "Orqaga" on step 1 returns to the models list.
- **Error boundaries.**
  - If the 3D fails, a note appears where it was ("3D could not open on this device; carry on, the
    application is sent as usual"). The steps and the form keep working.
  - If the whole page fails, it shows text in both languages, Dafna's phone and a reload button.
- **`/api/quote` limits and errors.**
  - The limit is 600 requests per 5 minutes per client IP. It is high because the configurator asks
    on every change and a mobile operator's NAT puts many phones behind one address. It stops a
    looping script, not a distributed attack (in memory per warm instance, like `/api/submit`).
  - A failure is logged and answered with 503 `quote_failed`. The customer sees no price, never a
    wrong one.
- **Loading.** `index.html` shows a loading ring ("Yuklanmoqda… · Загрузка…") until React renders.
  `/manager` is a lazy chunk (130 kB) that phone visitors never download.
- **Hints.**
  - A computer (hover + fine pointer) gets the mouse hint: "Sichqoncha — aylantirish · G'ildirak —
    yaqinlashtirish".
  - The Ichki hint is now a full sentence.
  - The submit limit message no longer says "a minute" (the window is 10).

## Open (the founder's or the lawyer's call)

- The consent text still ends with "(the lawyer will approve this text)" and has no privacy-policy
  link. Personal data goes to Google Sheets and Telegram, and the legal review of that is still
  open (docs/PROJECT.md).
- A price-list item that is missing costs 0, and only staff see that it is missing. The live list
  has to include `hanger_pullout_400` / `hanger_pullout_450`.
- Spam on `/api/submit`: the limit is per warm instance and per a client-sent kiosk id, the
  honeypot is the only bot check, and any 9 digits pass as a phone number.
- Not done yet from the Figma brief:
  - B1: the clickable Ichki schema, and 3D at 150 px on Ichki;
  - B2: the 10 icons;
  - B3: the disabled chip's reason in a red line, a single-value row as text;
  - B4: hanger / rail cards on Mexanizmlar (the price includes the hanger, but the customer does
    not see it);
  - B5: one row per part on the review.
- The visible "Staff" link (D-55) on the public start screen is English in both languages.
- The page is one 2 MB chunk; splitting three.js out needs Vite 8's rolldown chunk options.
