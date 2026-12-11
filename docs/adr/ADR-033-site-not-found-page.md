# ADR-033: The site's own "page not found" (404)

- Status: superseded by ADR-034 (2026-12-11) before it shipped: the designer's Figma 404 page
  (PR 9) is the one `public/404.html`; this simpler version was dropped from PR 8
- Builds on: ADR-027 (the website is the channel), D-43 (site contacts, `src/site.ts`)

## Context

The live self-test (2026-12-11) found that an unknown address on konfigurator.dafna.uz shows
Vercel's default 404 page: English, no logo, no way back to the configurator or to Dafna.

## Decision

- `apps/web/public/404.html`: a static, self-contained page (no app JS, no 3D) that Vercel
  serves for every unknown path. Logo, "404", a short text in Uzbek (default) and Russian (a
  UZ / RU switch; a Russian browser opens in Russian), "Bosh sahifa" and the phone
  +998 78 555 33 55 as a `tel:` link. Colours and shapes from `src/theme/tokens.css` (ink
  outline, mint card, cyan primary button). `noindex`.
- A test checks the texts, the logo and that the phone is `DAFNA_CONTACT` of `src/site.ts`.
- The page for a bad or expired assembly QR link (`/api/assembly`) is **not** this page: it
  waits for the designer's Figma and is done separately.

## Consequences

- A change of the phone in `site.ts` fails the test until 404.html is changed too.
