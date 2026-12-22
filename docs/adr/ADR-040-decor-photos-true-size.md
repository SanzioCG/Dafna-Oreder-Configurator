# ADR-040: Decor photos at 1:1 scale on every face

- Status: accepted (2026-12-22)
- Builds on: D-21 (decor photos, ADR-017), ADR-039 (true decor colours)

## Context

The founder (2026-12-22): textures must be tileable, of good quality, and the UVs must be at
real size ("uv ni 1x1 scale qilishimiz shart"). Until now each board got a texture repeat
(length / photo width, width / photo height) on three's default box UVs: right on the two big
faces, but the 16 mm edges were squeezed, every board began the photo at the same corner (the
same knots repeated on neighbouring boards), and textures were blurry at a glancing angle.
The engine's grainDirection is a placeholder ('length' on every board, not read from Bazis); a
MODEST door is stored 491 × 1742 (length = its width), so its grain would run across.

## Decision

- Each board gets its own UVs in millimetres divided by the real area its photo shows
  (`widthMm × heightMm` from the manager page): 1:1 scale on all six faces, edges included.
- The photo's vertical axis is the grain. The 3D view lays it along the board's longer side
  (doors and sides vertical, shelves and tops along the width) until Bazis gives the direction;
  `grainDirection: 'width'` turns it. Visual only: the engine and the nesting are not changed.
- Every board starts the photo at its own offset (hash of the board id, stable between renders).
- Anisotropic filtering x8 (three clamps it to what the device supports); mipmaps as before.
- One material per decor (was one per board size).
- Photo rules for the manager (and for generated photos): seamless tile, flat even light, the
  catalogue colour, grain vertical in the image, and the real area entered in mm.

## Consequences

- Visual only: price, BOM, workshop files and stored applications do not change.
- Open: the real grain direction per board should come from Bazis (production question).

## Update (2026-12-22)

The 3D grain rule "along the longer side" was replaced by the shop's rule shared with the cutting
and the price (ADR-041): along the length, doors up their height.
