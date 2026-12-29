# ADR-049: handles, slides and feet as they are in the Bazis files

- Status: proposed (2026-12-29): waits for the founder's yes, it changes the order PDF
- Builds on: ADR-025 (families from Bazis), ADR-035 (assembly card), ADR-038 (CYBER)

## Context

Founder, 2026-12-29: handles, slide mechanisms and feet must look as they really look in Bazis, in the
configurator and in the drawings it makes. Until now the 3D had no real shape for them.

## Decision

- The shapes are **read from the `.b3d` files**, not drawn by hand. `tools/bazis/fittings.py` writes
  `packages/engine/catalog/fittings.v1.json`: triangle meshes of the handle FR014 (197 × 8 mm, 21.2 mm deep),
  the Bingo foot FN004 (20 mm high) and the white glide (5 mm); the two sections of the ball slide.
- `modelFittings(template, result)` (`packages/engine/src/fittings.ts`) gives the places. It is a **view of
  a finished result**: templates, generators, BOM, price and GibLab files do not change (ADR-002, ADR-011).
  A test holds the number drawn equal to the hardware list.
- Places follow the files: a drawer's handle in the middle of its front; a pedestal or desk door's handle
  lying 40 mm under the top; a cabinet door's standing 40 mm from the free edge, middle at 910 mm, on a low
  door 120 mm under its top; a slide's middle 41.9 mm above the bottom of the drawer side.
- One source for all pictures: 3D, comparison, order PDF, assembly card, masters' sheet.
- Height in the order PDF and on the masters' sheet is now measured **from the floor**, feet included.

## Limits

- MODEST 2's pedestal file has its handles 10 mm off the middle of the front, the 1400 wardrobe has its
  handle at 920 mm instead of 910. We draw them by the common rule; production has not been asked yet.
- Another handle chosen on `/manager` is still drawn as FR014: the files hold no other shape.
- CYBER has no handles (tip-on). Hinges have no shape in the files read and keep our own drawing. Hidden
  slides, TINARIO, archived products and B2B's own pieces are unchanged.
