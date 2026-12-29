# ADR-051: One order document for the customer and the workshop, with a turnable 3D model

- Status: accepted (live 2026-12-29, PR #40)
- Date: 2026-12-29
- Changes: D-11 (the order PDF), uses D-12 / ADR-029 (the link's token)

## Context

The founder asked for a new drawing instead of the old order PDF, designed in Figma first: one
document that both the customer and the workshop read, two or three pages, the standard drawing
first, then the inner sizes, a QR code and a link to the 3D model at the very end; very simple, in
neutral colours, without the parts table. The feet must be on it: they are part of the height.

## Decision

- `server/orderSheet.ts` draws the order PDF: two A4 portrait pages (founder,
  2026-12-29, after a landscape sample). The product
  has its own decor's colour (founder, the same day, after a grey sample); the page, lines, sizes and
  text are black, white and grey.
  1. Front (doors closed, opening symbol), side and top view, the overall size, a foot close up and
     a few rows: size, height with the feet, doors, handle, hinges, slides, feet; for a milled top
     (ADR-042) its CNC corners and openings.
  2. The product without its fronts: every clear opening, the compartments' widths, a section
     through up to two different compartments, the feet's places; last the QR code and the link,
     drawn as a button. A section shows the wall behind it pale, the boards it cuts in full colour
     with a heavy outline (doors and drawer fronts too) and the hanging rail; a numbered line on
     the front view shows where it is taken. A
     product without compartments (the electric desk) shows its top instead.
- No price, no name and no phone on it. The parts list, the numbered parts and all fittings stay on
  the masters' sheet (`workshopAssemblyPdf.ts`), which does not change. The board area (m², sheets)
  that the old PDF listed is on no PDF any more; GibLab makes the real cutting plan.
- `/3d?id=…&t=…` is a page with the name, the size, the model to turn and two buttons (doors,
  dimensions). Whoever has the QR code or the link opens it: no sign-in, no end date (founder,
  2026-12-29). It reads `GET /api/assembly?…&view=1`: the generated product only, without engine
  notes or personal data, behind the same HMAC token as the assembly PDF. A changed order is shown
  as it is now (never cached). The model keeps the customer's decor.
- The same link is in the Telegram messages to the sales chat and to the workshop.
- The address is `SITE_URL`, else Vercel's `VERCEL_PROJECT_PRODUCTION_URL`; for a PDF opened from
  `/manager` else the address of that page. Without any there is no QR code and no link.

## Consequences

- Whoever has the document can open the model; it shows nothing that is not on the document.
- `cutList` and `orderPdfInput` stay in `orderPdf.ts` for GibLab and the masters' sheet.

## Update 2026-12-29: one drawing in the office's order window

The window on `/manager` had three PDF buttons side by side and no way to the 3D model. Now two are in
sight, "3D model" (`modelPath`, the same signed link as the QR code) and "Chizma (PDF)" (this
document). The masters' sheet and the assembly instructions are folded under "Boshqa hujjatlar",
each with a line that says what it is for. Nothing the workshop or Telegram receives changes.
