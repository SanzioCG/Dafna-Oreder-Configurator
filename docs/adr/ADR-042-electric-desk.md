# ADR-042: the electric height-adjustable desk (LIFT)

Status: accepted for review (2026-12-23). Merge waits for the founder: it adds a product and a price.

## Context

The founder sent pictures and a specification of an electric height-adjustable desk, asked for its
mechanism in 3D "as detailed as possible" and then its colours (a picture with a grey and a black
swatch). There is no Bazis file of this desk; the `.b3d` sent along is another desk ("Lester") and,
by the founder's choice, was not added.

## Decision

- **Model** `lift-desk` 1.0.0, collection `LIFT` (a working name). 1370 × 680 mm; a 16 mm board as
  the top, banded 1 mm, on a purchased steel frame, counted as one `lift_frame_2leg`.
- **Height is not a size.** `height` (720–1200) is only the position the desk is shown in: parts,
  cutting and price are the same (`BazisParamSpec.lift`; the engine test checks the BOM). The
  review and the order say the range.
- **Frame parts** have role `frame`: never cut, never nested, not in GibLab, not a 1C board.
- **Generator `bazis-param-v7`** = v6 + `frameColor`, the frame's finish. v6 stays as it was
  (freeze rule). **Catalog 1.5.0** = 1.4.0 + `metal_grey`.
- **3D** (`viewer/LiftDesk.tsx`): the engine keeps plain boxes; the viewer draws the telescopic
  legs, feet, glides, brackets, rails, motors, spindles, control box, cables and handset inside
  them. A new height is driven to, about ten times faster than a real frame. On "Mexanizmlar" the
  top and tubes are see-through and the drive is amber. The inside of the frame is illustrative:
  it follows how such frames usually work, not a drawing of this one.
- The office can change the frame's colour on `/manager` (`EDITABLE_PARAMS`). The frame's colour
  uses the existing second-colour column; no sheet column is added.

## Unconfirmed (production to answer)

- The frame's price: `lift_frame_2leg` has the demo price until the office sets it.
- The height range: 720–1200 in the specification, 725–1180 on a picture. Used: 720–1200.
- The top: 16 mm and its three decors (the catalogue's nearest to the picture).
- The exact grey, and that the two swatches are the frame's.
- One picture shows a top with a cut-out; the engine makes rectangles only, so it is not offered.
