# ADR-043: Edge bands and edges that look like the real board

- Status: accepted (2026-12-23), shown on the preview first (founder)
- Builds on: ADR-042 (TINARIO top: visible band), ADR-040 (1:1 decor photos), D-14 (dark outline)

## Context

The founder (2026-12-23): on the cabinets and the other models the edge bands (kromka) and the
materials must look more real; the view looked rough ("biroz qo'pol"). Every board edge had a
hard black outline (D-14) and its edges were the same material as its faces. The TINARIO top
(ADR-042) already draws its band, which the founder liked.

## Decision

- Every board (cabinets, desks, pedestals) gets a material per face. An edge with a band in
  `panel.edges` is the band of the same decor: shade 0.86, roughness 0.42 (smoother, it catches
  the light). An edge without a band is raw chipboard: shade 0.72, fully matt. The faces keep
  the decor (and its photo at 1:1).
- The dark outline of D-14 stays only as a faint line (opacity 0.22): the band and the light
  now draw the edges.
- Visual only; the band data itself (`panel.edges`) is unchanged.

## Update 2026-12-23: the band on every collection's boards, as on the TINARIO top

The founder saw the band clearly on the TINARIO top only ("kromkalar faqat stol uchun emas,
hamma kolleksiya modellari uchun"). Every box board (MODEST, CYBER cabinets, pedestals, desks)
with a banded edge is now drawn the way the TINARIO top draws its band
(`bandedBoardGeometry`): the banded edge is its own strip, the decor's grain running along the
edge, in the top's band look (shade 0.8, roughness 0.45, `BAND`); both faces get a 0.5 mm dark
joint (`JOINT`, shade 0.3) where the band meets the board. Unbanded edges stay raw board.
Appearance only: templates, catalogue, prices and cutting are unchanged. The TINARIO top's
rounded band edge is not copied to the 0.4-1 mm cabinet bands (it is under a pixel there).

## Update 2026-12-23 (2): the band's thickness is to be seen on the cabinets

Founder, after the update above: on the cabinets the band's thickness still does not show as it
does on the desk. A banded edge of a box board is now also rounded by its band's true thickness
(as on the TINARIO top), and the band shows on both faces of the board before the dark joint:
as wide as it is thick, but at least 2 mm (`MIN_BAND_FACE_MM`), because a true 0.4-1 mm is under
a pixel at a cabinet's distance. That width is the drawing's only: the rounding stays the true
thickness, so the gaps round the doors do not grow. Banded boards lose the faint outline of D-14
(the TINARIO top has none); raw boards keep it. Templates, catalogue, prices and cutting are
unchanged.

## Update 2026-12-23 (3): the gap round a closed inset door is dark

Through the real 3 mm gap above an inset door the white back panel showed as a thin white line.
A closed leaf now has a shade right behind it (`gapShade`), in the decor's joint colour, reaching
1 mm into the boards beside it; it is hidden as soon as the leaf opens and never drawn round an
overlay door. Appearance only.
