# ADR-039: Decors show their true colour in 3D

- Status: accepted (2026-12-21)
- Builds on: D-21 (decor photos, ADR-017), D-14 (edge colours), the 3D lighting of 2026-12-05

## Context

The founder (2026-12-17): "ba'zi materiallar juda qora ko'rinyapti", the decors must look real.
Measured on a flat board in three 0.187 with the scene's lights:

- React Three Fiber renders with ACES filmic tone mapping by default. It darkened dark decors by
  20-25 % on the lit front face: Antratsit #3b3c3e -> #2d2e30, Eman Thermo #3b2d27 -> #2c211d,
  black metal #26272a -> #1b1c1e. Without tone mapping they stay at the catalogue colour. AgX
  lifts the darks but turns white #f4f4f1 into grey #bcbcbc, so it was not taken.
- There was no environment light: faces turned away from the key light and the inside of the
  carcass got only the hemisphere light, so dark decors went almost black there (#1c1d1e).
- A dark or unevenly lit decor photo makes the board dark whatever the lighting.

## Decision

- The 3D canvas renders without tone mapping (`<Canvas flat>`; output stays sRGB).
- A soft neutral room environment (three's `RoomEnvironment`, built on the device, nothing
  downloaded) at intensity 0.25 lights every face a little and gives the decor photos a faint
  sheen. The hemisphere light goes 1.15 -> 0.7 and the key light 2.6 -> 1.9 so the front faces
  stay at the catalogue colour: white #f4f4f1 -> #efefed, oak #c69661 -> #c39666, Antratsit
  #3b3c3e -> #464748 (slightly lifted on purpose); the far side of Antratsit #1c1d1e -> #29292b.
- The manager page measures a newly uploaded decor photo (average luminance of a 64 px copy).
  Below 60 % of the material colour's luminance it says how much darker the photo is and asks for
  an evenly lit photo or a check of the colour. The upload still goes through.
- Decor photos may be generated (e.g. by ChatGPT, founder 2026-12-21). They must tile seamlessly,
  be flat-lit with no shadow or vignette, match the catalogue colour, and the manager enters the
  real area they show (width x height, mm).

## Consequences

- Visual only: geometry, BOM, price, workshop files and stored applications do not change. The
  3D picture attached to a new application (D-5) is taken with the new light.
- The dark theme's rim light is unchanged.

## Update 2026-12-23: colour as a hex code on /manager

The founder set the colours of three 1C boards and they did not stick (the sizes saved with
them did; the save path was checked and keeps a colour). The browser colour picker on Windows
takes a value only through its own dialog. Beside the picker, the material card and "1C
katalogi" now have a text field for the hex code (`#69615e`, `69615E` or `#abc`); a whole code
changes the colour at once, a half-typed one is marked red and changes nothing.

## Update 2026-12-24: no colour where there is a decor photo

Founder: "tekstura bor joyda rang kerak emas". The 3D view draws a board with a photo from the
photo alone, so the material card asks for a colour only while the board has none; removing the
photo brings the field back. A photo of an added (1C) board is no longer compared with its
colour, which may still be the default; built-in boards keep the dark-photo warning.
