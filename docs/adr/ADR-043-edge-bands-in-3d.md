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
