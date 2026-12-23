# ADR-044: Dimension lines beside the product; the steps in a first-time customer's words

- Status: proposed (waits for the founder's look at it locally)
- Date: 2026-12-23
- Changes: ADR-007 (annotation style), ADR-010 (wording)

## Context

Founder, 2026-12-23: the dimensions in 3D look crude, cross the furniture and "cut the eye"; and an
ordinary person must understand the controls and the order of the steps. The whole path was walked on
a computer, a phone and a kiosk, in the light and the dark theme.

## Decision: dimensions

- The product is a box, so its picture is convex. An edge between a visible and a hidden face is on
  its outline; a line moved outwards from it cannot cross the product at any angle.
  `viewer/dimensionLayout.ts` picks such an edge per dimension every frame (top before bottom, right
  before left, never under the view's buttons) and keeps it while it can. Open doors and pulled-out
  drawers (`viewer/obstacles.ts`) push the lines further out.
- Hairlines in a quiet grey (`--dim-line`), the number in a gap of its line: no brand blue, no pill,
  no outline. The compartments' widths are a row under the overall width.
- The camera leaves room for them in rem (`dimensionPad`), as they keep their size on the screen.

## Decision: words and controls

- The order of the steps is unchanged.
- "Joy" is "O'lcham"; "Mexanizmlar" on the pill is "Mexanizm"; no pill is cut off any more.
- "Konfiguratsiyani tasdiqlash" is "Buyurtma berish", "Konfiguratsiyani tahrirlash" is
  "O'zgartirish", "Konfiguratsiyaga qaytish" is "Orqaga".
- The last step's button says "Ko'rib chiqish"; the second button to the same place is gone there.
- One size only (TINARIO) is told, not offered as a choice of one. More sizes on /manager bring the
  choices back.
- The mechanisms' step says that nothing has to be chosen and that they are in the price.
- "Arizani yuborish" is always active: pressed too early it says what is missing.
- A closed collection row shows small pictures of its models.
- "How to turn it" also on a phone; the hint goes after the first turn.
- A kiosk shows no step pills before a model is picked.
- Dark theme: the kiosk's model names, the option icons and the mechanism counts were unreadable
  (`--tile`), a selected step or button on the page had no visible fill (`--selected-on-bg`).
