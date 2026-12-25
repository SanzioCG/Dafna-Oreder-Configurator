# ADR-047: Photoreal pictures for price offers, rendered from the configurator's model

- Status: proposed (picture quality accepted by the founder 2026-12-25; merge waits for approval)
- Date: 2026-12-25

## Context

Founder, 2026-12-25: price offers (KP) to companies need furniture pictures of high quality. The
site's 3D is made to be quick. The founder makes the board textures; what is needed is an engine
that turns any model, size and texture into a picture.

## Decision

- `tools/render`: a command-line tool, not part of the site. One JSON job gives one picture.
- The furniture is never drawn by AI: the customer will ask for what the picture shows. Its geometry
  is the engine's `generate()` mounted through the viewer's own `Wardrobe3D`, so a change of a model
  reaches the pictures without work here.
- Blender as a Python module (`bpy`, Cycles). It runs without a graphics card, and uses one when there
  is one. View transform "Khronos PBR Neutral", which keeps the decors' colours.
- Four scenes: white, office, manager's office, reception. They are set out by the pieces' real sizes;
  what does not fit is refused with a message, never squeezed.
- Textures are files in a folder outside the repository; the name carries the size in mm and the
  surface. `--check` finds low resolution, visible seams, uneven light and a stretched pattern.
- A picture's name holds a hash of all it depends on, so the same job is rendered once.
- Everything in the scenes is drawn here or ships with Blender (the sky), so no credit is due.

## Unconfirmed

- The look of the handle FR014 («Ручка рим 160 мм») is a plain black bar until a photo comes.
- The reception counter is a sample, not a catalogue model.

## Later

Linking the EMAN materials, and calling the tool from the KP program.
