# ADR-042: the electric height-adjustable desk TINARIO

Status: accepted for review (2026-12-23). Merge waits for the founder: it adds a product and a price.

## Context

The founder sent pictures and a specification of an electric height-adjustable desk, asked for its
mechanism in 3D "as detailed as possible" and then its colours (a picture with a grey and a black
swatch). There is no Bazis file of this desk; the `.b3d` sent along is another desk ("Lester") and,
by the founder's choice, was not added.

## Decision

- **Three models** `tinario-desk-1`, `-2` and `-3`, 1.0.0, collection `TINARIO` (the founder's name,
  2026-12-23: "bring out these three desks"). All stand on the same purchased steel frame, counted as
  one `lift_frame_2leg`; only the top differs. The first is a plain rectangle, 16 mm (founder), banded
  1 mm, 1380 × 680 (founder, 2026-12-23; the shop page says 1370); the other two are milled.
- **The milled tops are the workshop's CNC programs**, 1380 × 680 × 19 mm, no edge band in either file:
  `1V_stol_1380_680_10_L.MPR` (R50 corners, front opening 700/600 × 70 with R30, back notch
  94/74 × 20 with R5) and `1V_stol_1380_680_5_L.MPR` (straight lines only, corners cut 40 × 45°, the
  same two openings). `Panel.contour` holds the shape and `contour.ts` turns it into the outline; a
  test compares it with the programs' points. Length × width stays the rectangular blank: cutting
  list, nesting, GibLab and price use the blank, and the order PDF says what is milled from it.
  The workshop mills other sizes on its own CNC (founder, 2026-12-23).
- **At another size the openings and corners keep their drawn size**, the openings in the middle.
- **The decor must be as thick as the drawn board** (`decorThickness`): 19 mm for the milled tops, 16 mm
  for everything else. On `/manager` a decor list belongs to the whole collection, so TINARIO's takes
  boards of both thicknesses and each desk offers those of its own. The rounded desk opens in walnut
  and the cut one in grey stone, as in the founder's photos.
- **The customer sizes the top only**: its length and width (founder, 2026-12-23). 1380 × 680 is the
  drawn one; the other lengths (1200, 1500, 1600, 1800) and widths (700, 800) are placeholders the
  office can change on `/manager` within 1100–1800 × 680–800. The rails reach to the top's length;
  the legs, feet and drive never change.
- **Height is not a size.** `height` (700–1200, the founder's range) is only the position the desk is
  shown in: parts, cutting and price are the same (`BazisParamSpec.lift`). It has no
  `customerValues` and is left out of every size line; the review, the
  order and the PDF say the range instead. The office cannot edit it on an order.
- **Frame parts** have role `frame`: never cut, never nested, not in GibLab, not a 1C board.
- **Generator `bazis-param-v7`** = v6 + `frameColor`, the frame's finish. v6 stays as it was
  (freeze rule). **Catalog 1.5.0** = 1.4.0 + `metal_grey` + four 19 mm tops.
- **3D** (`viewer/LiftDesk.tsx`): the engine keeps plain boxes; the viewer draws the telescopic
  legs, feet, glides, brackets, rails, motors, spindles, control box, cables and handset inside
  them. A new height is driven to, about ten times faster than a real frame. On "Mexanizmlar" the
  top and tubes are see-through and the drive is amber. The inside of the frame is illustrative:
  it follows how such frames usually work, not a drawing of this one.
- The office can change the frame's colour on `/manager` (`EDITABLE_PARAMS`). The frame's colour
  uses the existing second-colour column; no sheet column is added.

## Update (2026-12-23): only the 16 mm desk is offered

After seeing the three desks the founder asked for the 16 mm one alone for now, in four decors from 1C.

- `tinario-desk-2` and `-3` stay built and registered but are not on the site (`NOT_OFFERED` in
  `state/models.ts`). Taking an id out of that list offers the desk.
- **Size:** the standard 1380 × 680 only (founder, 2026-12-23: 138, not 137). The office adds sizes on `/manager` (Kolleksiyalar) within
  1100–1800 × 680–800, with no code change.
- **Decors:** Дуб белый, Дуб серый, Дуб табачный, Морское дерево винтаж = 1C articles `K001 PW`,
  `K002 PW`, `K004 PW`, `K015 PW` (Kronospan), found on eman.uz, which shows the 1C articles.
- **Textures** ship with the site (`public/textures`): the manufacturer's own decor images, cut to one
  repeat so they tile without a seam. `Material.textureSizeMm` holds the real size; a photo uploaded
  on `/manager` still wins. Kronospan's page states no real size: the repeat is taken as 1400 mm.
- Prices come from 1C once the office links the articles on `/manager`. One article covers sheets of two
  sizes (5.796 and 4.575 m²) and an MDF board, so the right item has to be picked there.

## Unconfirmed (production to answer)

- Which lengths and widths of the top are made, and the lengths the frame's rails reach.
- Dafna's shop page also shows a white frame.
- The frame's price: the founder gave 1 300 000 so'm (2026-12-23). It is the cost (founder: "tan narx"), so the
  markup is added to it like to any hardware. It is the built-in price of `lift_frame_2leg`; a price
  list saved on `/manager` holds its own value for every item and wins, so the office sets it there.
- The top's material (the file only says "stolesh FRENTE"), its price per m² (the plain board price is
  used) and its decors: the catalogue's nearest to the photos, the grey stone averaged from one.
- The edge: the files hold no band; the 3D rounds the second desk's edge and leaves the third's
  straight, as in the photos.
- The back notch: 94 mm wide in both programs, much wider in a photo of the second desk; the programs win.
- The exact grey, and that the two swatches are the frame's.
- The calculated price is above the shop page's 1 600 000 so'm; the founder keeps the calculation (2026-12-23).

## Update (2026-12-23): the desk moves in the presentation; the edge band is visible

- **Presentation** ("Ko'rib chiqish"): after a quick opening turn the desk drives up to 1200, down to 700 and
  back to its own height, once (founder: "once is enough, much faster"); 5 s in all, against 8 s for the
  other products (`LIFT_TIMELINES`). No camera tour: it stands still, framed for the highest position, and
  the desk is always solid, never the see-through view of "Mexanizmlar". With prefers-reduced-motion it does not move. The picture
  sent with the order is always taken at the desk's own height.
- **Edge band:** the banded top is drawn with its band as a strip of its real thickness (1 mm), slightly
  darker, with a thin joint against the board. The milled tops have no band and are drawn as before.
  Only the lift desk is drawn this way; the other furniture is unchanged.

## Update (2026-12-23): no height is entered

The founder: no height is entered in the mechanism. "Mexanizmlar" shows the frame and its range (70–120 cm)
only; the "75 / 110 cm" buttons are gone. The desk is always shown at its standard 750 and moves only in the
presentation. `height` stays in the released template (freeze rule) with its default.

## Update (2026-12-23): sizes added on `/manager` did not reach the site

`GET /api/catalog` answered with the saved collections, but the site's `loadCatalog` kept only materials,
hardware and textures, so a collection's decors, hardware and sizes ("Kolleksiyalar") were never applied for
any collection. It keeps them now. A model whose standard size was taken off the list opens in the nearest
size on sale (`startParams`).
