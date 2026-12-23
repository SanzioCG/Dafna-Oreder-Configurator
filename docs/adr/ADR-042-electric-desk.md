# ADR-042: the electric height-adjustable desk TINARIO

Status: accepted for review (2026-12-23). Merge waits for the founder: it adds a product and a price.

## Context

The founder sent pictures and a specification of an electric height-adjustable desk, asked for its
mechanism in 3D "as detailed as possible" and then its colours (a picture with a grey and a black
swatch). There is no Bazis file of this desk; the `.b3d` sent along is another desk ("Lester") and,
by the founder's choice, was not added.

## Decision

- **Model** `tinario-desk` 1.0.0, collection `TINARIO` (the founder's name for it, 2026-12-23). A 16 mm
  board as the top, banded 1 mm, on a purchased steel frame, counted as one `lift_frame_2leg`.
- **The customer sizes the top only**: its length and width (founder, 2026-12-23). 1370 × 680 is the
  product's; the other lengths (1200, 1500, 1600, 1800) and widths (700, 800) are placeholders the
  office can change on `/manager` within 1100–1800 × 680–800. The rails reach to the top's length;
  the legs, feet and drive never change.
- **Height is not a size.** `height` (700–1200, the founder's range) is only the position the desk is
  shown in: parts, cutting and price are the same (`BazisParamSpec.lift`). It has no
  `customerValues`, is set on "Mexanizmlar" and is left out of every size line; the review, the
  order and the PDF say the range instead. The office cannot edit it on an order.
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

- Which lengths and widths of the top are made, and the lengths the frame's rails reach.
- Dafna's shop page also shows a white frame and sells the ready-made desk for 1 600 000 so'm.
- The frame's price: the founder gave 1 300 000 so'm (2026-12-23). It is the cost (founder: "tan narx"), so the
  markup is added to it like to any hardware. It is the built-in price of `lift_frame_2leg`; a price
  list saved on `/manager` holds its own value for every item and wins, so the office sets it there.
- The top: 16 mm and its three decors (the catalogue's nearest to the picture).
- The exact grey, and that the two swatches are the frame's.
- One picture shows a top with a cut-out; the engine makes rectangles only, so it is not offered.
