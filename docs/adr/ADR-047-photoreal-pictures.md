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

## Update 2026-12-25: a page for the staff, in the cloud

Founder, 2026-12-25: the pictures are to be made in the cloud, not through Claude.

- `tools/render/cloud`: a page with one shared password on Modal, apart from the site. A page server
  takes the orders, a second function draws them (8 processor cores, at most two at a time, at most
  six unfinished orders, so the cost has a ceiling). Orders, pictures and textures are files on a volume.
- `service.py` knows nothing of Modal, so another cloud or an office computer (`local.py`) can take over.
- An order may only name models, sizes and decors the catalogue or the textures folder has. Uploaded
  photos are decoded and saved anew. The password lives only in Modal's secrets.
- The geometry comes as one bundled file: after a change of the catalogue or a model the tool is
  deployed again.

## Second update 2026-12-25: Dafna's studio, own models

Founder, 2026-12-25: pieces one by one or together, one setup for the studio, Dafna's own scene, and
models that are not in the catalogue.

- Scenes `dafna` and `oq-fon` share one setup (`Studio.stage`): the same turn, lens and direction. The
  distance and the surroundings follow the size of the furniture, so a pedestal fills its picture like
  a cabinet does.
- `dafna` is a pale seamless backdrop, lit by an HDR picture of a real photo studio (nearly without its
  colour) and softboxes, set so that a decor comes out in the colour of its photo. The founder took out
  the logo and the blue-edged stage of the first version the same day.
- Every board takes its decor from its own place of the sheet; two doors no longer look the same.
- One order of several pieces gives a picture of each, or one of all; twelve unfinished orders at most.
- Own models are GLB files with their own materials. The staff give the true height, which sets the
  scale. Kind "other" (chairs, sofas) stands in the studio only. Decors cannot be put on them yet.

## Third update 2026-12-25: furniture of real offers

The founder's first real offer has furniture no collection has, and the B2B staff are to make such
pictures themselves. `studio/custom.py` draws the usual kinds with free sizes and two decors: a desk and
a coffee table on a steel frame, a mobile pedestal, a wardrobe, an office cabinet with open shelves, the
manager's desk REZE. They are looks only: no parts list, no price, nothing for the workshop. What an
offer does not say (board thickness, tube 30 mm, REZE's side cabinet 450 x 1600 mm) is our guess.

`assets/studio.exr` is `studio.exr` of the npm package `@pmndrs/assets` 1.7.0 (CC0, from Poly Haven).

Scene `shaffof` (founder, the same day: "PNG, not with a white background") is the studio's light with
nothing behind the furniture: a PNG with a transparent background and a light shadow that fades before
the picture's edge.

## Fourth update 2026-12-26: faster pictures

Founder, 2026-12-26: which technology for a fast render. Cycles stays. About 97% of a picture's time is
light paths, and with the denoiser 16 per pixel look the same as 64: the office took 66 s instead of 258,
the loft desk 35 s instead of 132 (4 cores). `SAMPLES` is 16 now.

- Eevee, tried on the same scenes, gives other light, colour and shadows; every scene would have to be
  set up again. Path tracing in the browser depends on the staff's own computers. Unreal means building
  the scenes anew and may cost a licence per seat.
- Next: a graphics card on Modal. `cloud/gpu_sinov.py` draws one office picture on each of three cards
  and prints seconds and cents; the page moves to a card only if that proves faster for about the same money.

## Fifth update 2026-12-26: how the boards look close up

Founder, 2026-12-26: work on the quality of the materials too. Each picture still takes 0 to 8 s more on
4 cores.

- A photo narrower than 900 mm no longer repeats like wallpaper: two places of it take turns in streaks
  along the grain. A true photo of a whole door is still better, so the staff are asked for one.
- Wood: the dark grain lies deeper and shines less, fine pores run along it. One-colour boards got a soft
  pearl. The colours stay the photo's.
- `custom.py` furniture has its edge bands as the site draws them (ADR-043): 2 mm on the face, a glue
  line, the grain along the edge.

## Sixth update 2026-12-26: volume, and other decors on a finished picture

Founder, 2026-12-26: hardly any difference seen in the boards, perhaps because of the model. Tried apart on
one wardrobe: a larger decor photo changes little, light clearly more, a model with an open door and an
inside the most.

- The studio has one softbox from the front left and little fill, so the sides fall into shade. The front
  still shows a decor in the colour of its photo (Дуб Сонома 208, 173, 140; photo 198, 165, 136).
- `"open": true` opens the left door of `b2b-wardrobe`. What is inside is our guess.
- Tried, not built: a finished picture takes another decor without a new render. Two renders of the piece
  (grey boards, black boards) and a map of places on the boards give light and sheen apart from the decor.
  Against a real render of the same decor the boards differ by 2.5 of 255 on average. It does not carry the
  decor's own relief or gloss, nor the colour it throws on its surroundings.

## Seventh update 2026-12-26: any angle, doors open or hidden

Founder, 2026-12-26: turn the model too, and open or hide the doors to show the inside.

- A studio job takes `turn`, `height` and `doors` (closed, open, hidden) for all its pieces; this replaces
  `"open": true`. The camera's lens and the light stay, so the piece turns as on a turntable.
- The site's models open as in the site's own viewer (its angles: 100°, 85° where two doors share a board).
- The staff page has a small 3D view (three.js, bundled by `geometry.mjs --bundle` into `dist/spin.js`). It
  shows boards in one colour each, turned with the mouse or the arrow keys, and hands its angle to the
  picture. It asks the server for the boards only when a size or a model changes.

## Eighth update 2026-12-26: B2B furniture has one definition

Founder's choice after the audit of B2B and the studio, 2026-12-26: gather the furniture in one place first.
`custom.py` and `b2bFurniture.ts` (ADR-048) had drawn apart: a wardrobe of 1800 mm had three doors in the
picture and two in the cost.

- `custom.py` is gone. A `b2b-…` piece is built by the engine's `buildB2b`; `apps/web/src/b2b/picture.ts`
  hands its boards, tubes and rails to Blender and adds only looks: castors, feet, glides, cable covers, lock.
- A job may say what is inside (`build`: compartments, shelves, drawers, rail, doors, castors) and give the
  top its own decor (`top`). The staff page has the same choices as `/b2b`; the open shelving is new there.
- The construction and the cost did not change. The pictures did: thin white backs, a double top on REZE,
  drawer grain across, doors by compartment.
- `picture.test.ts` compares every board of the picture with the parts the cost is counted from.
- `/b2b` has a button that opens the line in the studio (`studioLink.ts`): the piece goes in the address after
  `#`, which no server sees, without the customer or the price. 1C boards put in by hand do not go along.

## Update 2026-12-29: no background is a way to save, not a scene

Founder: "fonsiz" is not to be a render of its own but a choice when the picture is saved. The scene
`shaffof` is gone. Every studio picture (`dafna`, `oq-fon`) now comes with the same picture as a PNG
without a background: two short passes after the render give the furniture's outline and the empty
backdrop, and what the backdrop lost in light is the shadow. The desk at 800 x 600 took 19 s on 4
cores, about 6 to 9 s of it for these passes. Rooms have none: their furniture stands behind lamps, chairs and laptops. Old
`shaffof` pictures stay in the staff page's list.

## Update 2026-12-30: the PNG without a background has no shadow

Founder, on an offer where the pale shadow ended in a straight line: "the shadow can go when it is rendered". The PNG is the
furniture's outline alone; the picture with the studio behind it keeps its shadow. The program is part of a picture's
fingerprint, so the same furniture ordered again is drawn anew.

## Second update 2026-12-30: a board looks as on the site

Founder: a wardrobe in Дуб Сонома ordered from `/b2b` came out in one flat colour, while the configurator shows its
grain. Two causes: `/b2b` asks for a board by its catalogue id, and the staff's photos were looked up by their name
only; and the photos the office gives to boards on `/manager` live in the site's catalogue, which the tool never saw.

- The tool reads the site's public catalogue (`GET /api/catalog`, no prices) when a picture is ordered, at most once a
  minute (`studio/site.py`), and applies it as the site does. New boards and photos need no deploy of the tool any more.
- A board's look, in this order: the staff's photo of its name, the photo from `/manager`, the photo built into the
  site, its colour. A photo from the site is pressed in like wood for the group "wood", matt otherwise.
- When the site does not answer, the last known catalogue is used. A photo that cannot be fetched is told as a warning
  and leaves the colour; the picture is drawn anew once the photo is there.
- A picture depends on the looks of its own boards only: a new photo of another board leaves it as it is.
