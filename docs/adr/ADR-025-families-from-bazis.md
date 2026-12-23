# ADR-025: Furniture families from Dafna's Bazis models (MODEST first, Lester off)

- Status: accepted (2026-12-01; founder: "modellarni Bazisdan olamiz doim" - models always come from Bazis)
- Builds on: ADR-011 (reproducible applications), ADR-014 (products), ADR-020 (Bazis construction),
  ADR-022 (Samet hardware), ADR-016 / D-60 (prices, joint raskroy)
- Analysis: [docs/production/bazis/MODEST/ANALIZ.md](../production/bazis/MODEST/ANALIZ.md)

## Context

Dafna sells furniture by **family**. The first family on the site was "Lester", built from parametric
templates (any width / height within limits). The founder (2026-12-01): a new family **MODEST** came
(15 Bazis files, Kashemir LDSP); Lester is not needed now; families are added one after another; choosing
a product ("Tumba") shows the pedestals of every family. A model's construction never changes: when a
model's variants differ only in size, the customer picks one of those sizes. Hinges and mechanisms are Samet.

## Decision

1. **A family is a set of fixed models read from Dafna's Bazis files.** Each model is a construction; its sizes
   are the variants Dafna drew (no sizes in between). Every size keeps the file's parts exactly: board, cut size,
   position, edge bands per edge, hardware. One versioned template per model (ADR-011 freeze: a stored
   application regenerates exactly).
2. **A new generator, `bazis-model`,** returns the same result as the other generators (panels with edges and
   grain, sections, dimensions), so the price and joint raskroy (D-60), the BOM, the 3D view, the PDFs and the
   order flow work unchanged. The template also lists the model's hardware explicitly (the BOM takes it from
   there instead of the Lester rules): hinges by mount → Samet Master 18 mm (inset) / 0 mm (overlay) + plate,
   ball slides by length → Camet SO Class, `Бинго 2 см.` feet, glides, handles, shelf pins, the wardrobe rail,
   connectors.
3. **Boards as in the files:** `ЛДСП Кроношпан 4,57 Кашемир 16мм` (#5981) for 12 sizes, `ЛДСП Кашемир 4.57 кв. УФА`
   (#01901) for 3, HDF #05679 backs and drawer bottoms; their 1C articles carry the prices. Дуб сонома waits for the
   technologist's own files.
4. **Changes the founder decided on top of the files:** the wardrobe gets `Вешалка гардеробный 350 мм.` (FSH001)
   under its hat shelf. Everything else is as drawn (feet without castors, handles, gaps).
5. **Customer flow:** product → the models of every family (the family's name on the card) → size (the model's
   sizes as chips) → colour (the model's board; one option until Сонома) → review. No interior or mechanism step:
   the construction is fixed. Founder (2026-12-01): a product's screen lists **collections, not types** — no
   "3 tortmali" / "Eshikli" / "Noldan boshlash"; "Tumba" shows the pedestals of every collection (MODEST's now, a
   next family's — Lester's, say — as it arrives from Bazis), and so do "Shkaf" and "Stol".
6. **Lester off:** its ready models and "Noldan boshlash" leave the site and the kiosk. Old applications still
   open and regenerate with the archived templates; nothing is deleted.
7. **The Bazis reader becomes a repo tool** (a family folder of `.b3d` → model data + an analysis), so the next
   family is data work, not engine work.

## Batches

| Batch | Content                                                                                                                                                                             |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M-1   | Engine: `bazis-model` generator, the 9 MODEST models (15 sizes), explicit hardware in the BOM, the boards and hardware in the catalogue, tests (parts and areas equal to the files) |
| M-2   | Site and kiosk: models of every family per product, size chips, colour, review, 3D (doors / drawers open), PDFs                                                                     |
| M-3   | Lester off (ready models, "Noldan boshlash"), the manager page's Lester-only parts, docs                                                                                            |
| then  | 1C data refreshed automatically every day (founder, 2026-12-01)                                                                                                                     |

## Open

- The assembly PDF's steps are written per Lester product; MODEST needs its own steps (or a generic order).
- Questions 3, 6–10 of the analysis stay "as in the file" until the technologist answers.
- The small wardrobe (550 × 1400) has no hat shelf and no hanger in its file; the founder's hanger was
  decided for the 1800 one only.

## M-1 (2026-12-01): the engine

- `tools/bazis/` (Python, run by hand) reads a family's files and writes one template per model to
  `packages/engine/templates/bazis/` (`modest-desk`, `modest-workdesk-1`, `modest-workdesk-2`,
  `modest-pedestal-3`, `modest-pedestal-2`, `modest-wardrobe`, `modest-office`, `modest-office-open`,
  `modest-combined`, version 1.0.0). A template holds every size's panels (engine format + the Bazis name as
  `label`) and hardware; its parameters are `size` (the drawn sizes) and `decor` (one option, `kashemir`).
- Generator `bazis-model-v1` returns the chosen size's panels as they are, its dimensions, and the hardware
  list (`GenerateResult.hardware`); `computeBom` takes that list instead of the hinge / slide rules. The
  connectors Bazis lists (eccentric bolts → Samet SamFix cam + bolt, euro screws → confirmat, wooden dowels,
  shelf pins) stay in the model's list for the office; as for every product (D-28 `use: production`) they
  are not in the BOM or the price — the founder's test (M-1, 2026-12-01) found the confirmat's stock-report
  price is per pack (35 500 so'm counted per screw made the pedestal dearer than the wardrobe). The slide
  screws are not listed at all.
- Material catalog 1.2.0 = 1.1.0 + `ldsp_kashemir_5981_16` and `ldsp_kashemir_01901_16`; the manager page
  lists them (with the HDF) so the office links each to its 1C article. Hardware catalogue: + `foot_bingo_20`,
  `glide_white_5`, `handle_rim_160`, `hanger_pullout_350`, `shelf_pin_kp003`, `dowel_wood_8x40` (demo prices).
- Archive: `PRODUCT_ARCHIVE` holds the models by templateId; three application fixtures freeze the generator.

## M-2 (2026-12-01): the site and the kiosk

- Start screen: the three products, then the product's models of every collection under a heading per
  collection ("MODEST kolleksiyasi"): thumbnail, name, sizes ("80–140 sm · 6 ta o'lcham"), "Tanlash". No
  types, no "Noldan boshlash", for customers and staff alike (staff now start on this screen too; "Orqaga" on
  step 1 goes back to it).
- A collection model has three steps: "Joy" (its drawn sizes as chips), "Rang" (the board's swatch: Kashemir)
  and the review (Model / O'lcham / Rang). The cart, the joint raskroy (D-60), the submission, Telegram, the
  office PDF (each part with its Bazis name) and the assembly PDF (the model's name and size, the file's
  Samet hinges per door, feet with the base, the hanger with the shelves, handles with the fronts; a work
  desk's pedestal parts between its legs and its top) work by the product id (`currentTemplate`).
- The parametric Lester configurator is no longer reachable; its templates and code stay for the
  applications made with them (they still open and regenerate). Removing the code is M-3.

## Update (2026-12-01): sizes as rows, the mechanisms shown

- "Joy" is one row of chips per dimension (Kenglik, Chuqurlik, Balandlik, as the old size step); a chip
  picks the drawn size with that value that keeps the other dimensions closest. Sizes read
  width × depth × height; exactly half a centimetre is written so ("46,5 sm").
- A model with doors or drawers has a fourth step before the review, "Mexanizmlar": its own hinges and
  slides from the Bazis file (Samet Master, Camet SO Class) with their count, nothing to choose. The 3D
  view opens the doors and pulls the drawers out with the mechanisms highlighted (the file's hinges per
  door), and "Yopilishini ko'rish" plays how one closes. The review adds a "Mexanizmlar" row. The plain
  desk (no door, no drawer) keeps three steps.

## Update (2026-12-01): more sizes, shelves, drawers and decors (bazis-param-v1, templates 2.0.0)

Founder: MODEST is sold in more than the drawn sizes - three widths / heights, standard depths, the
office's shelves (3 / 4 / 5), pedestal 3's drawers (2 / 3 / 4), the desks' widths × depths - and in
five decors (Kashemir, white shagreen, Дуб Сонома 16 mm (catalog 1.3.0), anthracite, walnut). The
construction stays Dafna's: `tools/bazis/make_param.py` writes templates 2.0.0 from the 1.0.0 imports
and `families/modest.param.json`; generator `bazis-param-v1` takes the nearest drawn size as the
prototype and stretches it at the template's planes (a board crossing a plane grows, one past it
moves, a thickness never changes), spreads a shelf group evenly, shares the drawn drawer zone
evenly, counts hinges per door by height (the rule the files follow), a slide pair per drawer, a
handle per front. A drawn size with its drawn counts is exactly its file (tested). Each size /
count is an integer: `min..max` is what the construction allows (one door ≤ 60 cm, the hanger from
40 cm deep, a work desk's pedestal from 50 cm deep), `customerValues` what is sold. The decor
replaces every 16 mm LDSP part and its bands; "Kashemir" keeps each model's drawn board. 1.0.0
stays archived (v1 applications regenerate; their `size` / `kashemir` params also map onto 2.0.0).
The ranges and sample cut lists wait for the technologist (`unconfirmed`). Next: the manager's
lists per collection (decors, hardware, sizes) on the admin page.

## Update (2026-12-01): a collection's assortment on the manager page ("Kolleksiyalar")

Founder: the office chooses per collection what the site sells - its decors (16 mm LDSP only:
built-in or taken from 1C), the hinges / slides it is made with (another item of the same kind:
Samet Master 0 / 8 / 18, Camet SO / Soft / Smart / Slidea, Hettich, Strax) and each model's sizes
and counts within its template's range. Kept in the catalog extension (`collections`, rows
"kolleksiya" in the "Katalog" tab; `collectionsOf` checks them), applied by
`applyCatalogExtension`: the decor offered list (`collectionDecors`; every added 16 mm board stays a
valid decor), the size parameters' `customerValues` (what customer applications are checked
against), and `collectionHardware` - the BOM, the price and the "Mexanizmlar" step use the
replacement; the generated parts never change. Like prices, a replacement applies to whatever is
priced next; an application keeps its own record. Demo for now (the founder's presentation); the
decors and hardware get their 1C articles on the same page.

## Update (2026-12-02): the construction stays exactly the drawn one (bazis-param-v2, templates 3.0.0)

Founder: "o'lchamlar mayli, lekin konstruksiya aynan bir xil bo'lishi kerak". A test now holds it for
every model and every offered size and range end: the same boards (thickness, turn, board, edge
bands, Bazis name), the same hardware items, and every joint, gap, overlap and setback up to 30 mm
between two facing boards (a door's and two doors' gaps, the back's groove, a shelf's setback, a
drawer's slide gap) exactly as drawn; only the spans through a stretch plane grow. Two findings,
fixed in generator `bazis-param-v2`: places were rounded to 0.1 mm, so a joint drawn on a 0.05 mm
place came out 0.1 mm off (now exact); and the office's shelves were all copies of the first one,
losing Dafna's fixed shelf (the 2nd, screwed, banded at the front only) - now a shelf group keeps
each shelf's own construction, the fixed one keeps its place, the count changes the removable ones
(4 pins each). `bazis-param-v1` / templates 2.0.0 stay as they were (archived) for any application
made with them.

## Update (2026-12-04): new sizes, a post from 80 cm (bazis-param-v3, templates 4.0.0)

Founder: "Stol balandligi 70 - 80 - 85 ... Shkaf esa chuqurlik 40 60 gacha, balandlik 183 + 220,
eni 50 da 100 gacha, 80 dan tepaga 1ta ajratuvchi stoyka tushadi". Asked once more: the rules apply
to all four cabinets (garderob, office, office with an open top, combined); heights 183-220 cm; the
desks keep 75 cm next to 70 / 80 / 85; the post stands in the middle from the bottom to the top.

What the site sells (`customerValues`; the manager page may still change it per collection):

- desks (MODEST, work desks 1 and 2): 70 / 75 / 80 / 85 cm high (a stretch plane in each: the
  legs and the modesty panel grow, the work desks' pedestal and drawer keep their box);
- cabinets: 50 / 60 / 70 / 80 / 90 / 100 cm wide (the combined 80 / 90 / 100: it is drawn with its
  own post), 40 / 45 / 50 / 55 / 60 cm deep, 183 / 190 / 200 / 210 / 220 cm high (the founder gave
  the range; the steps are ours, the office can change them on "Kolleksiyalar").

The construction ranges (min..max, staff) keep the drawn sizes, so a drawn size still comes out
exactly as its Bazis file; each default is a sold size (the nearest to the drawn one).

Generator `bazis-param-v3` = v2 plus three rules, each from `bazis.param` and unconfirmed until the
technologist checks a sample cut list:

- `post` (garderob, office, office with an open top; not the combined, which has its own): from 80
  cm wide one post in the middle - a copy of the side (board, edge bands), named "Stoyka" like the
  combined's, from the bottom to the top, from the back panel's face to the side's front. Every
  shelf it crosses becomes two halves, each keeping the drawn shelf's gap to the side;
- `doorMaxMm` 600: a single door wider than 60 cm becomes two leaves with the drawn two doors' gap
  (4 mm) - the garderob from 70 cm (two leaves over the post from 80 cm);
- `openShelves` (the office with an open top, now 183-220 cm): above the fixed shelf over the doors,
  one open shelf per 35 cm of height spread evenly up to the top (140 cm, as drawn: 1; 183: 2;
  220: 3); the doors keep their height.

The hardware follows the boards: a handle per leaf, hinges per leaf by its height, 4 pins per shelf
on pins (banded all round), 4 confirmats per screwed shelf (banded at the front), the post joined to
the top and the bottom like a side (half the drawn connectors), a pull-out hanger in each half.

`bazis-param-v2` / templates 3.0.0 stay frozen for the applications made with them (a fixture now
holds one: `modest-office.3.0.0.800x2000x450-5shelves`); three 4.0.0 fixtures hold the new rules.
The office changes an application with the current template (ADR-026 update): a size it was sold in
stays allowed there even when the site no longer sells it (`checkConfiguration(..., kept)`).

## Update (2026-12-05): the post from 90 cm, inside behind the doors (bazis-param-v4, templates 5.0.0)

Founder, after the live check: "ajratgich 90 cm dan keyin qo'yiladi, biroz ichkarida, eshikdan
ichkarida". The post now comes from 90 cm wide (`post.fromWidthMm` 900; 80 cm cabinets have two
leaves and no post), and generator `bazis-param-v4` sets it inside: its front flush with the
shelves' front (the drawn shelf setback - 17 mm in the garderob, 18 mm in the offices), behind the
doors; the back stays at the back panel's face. Unconfirmed like the rest of v3's rules until the
technologist checks a sample cut list. The same day, from the 3D: "eshiklar o'ng chap ochiladi" -
a single door split in two leaves (the garderob from 70 cm) now opens like the office's two drawn
doors: the left leaf hinged on the left, the right one on the right ("створка правая", section 1);
v3 had copied the drawn left leaf twice. Only the 3D and the data change: the order PDF and the
GibLab file do not read the hinge side. `bazis-param-v3` / templates 4.0.0 (live 2026-12-04 to
2026-12-05) stay frozen for the applications made with them; a 5.0.0 fixture holds the new place
and the two leaves.

Then: "balandlik 1500 dan boshlansin" - the cabinets are sold from 150 cm high: 150 / 160 / 170 /
183 / 190 / 200 / 210 / 220 cm (183 as the founder gave it, 10 cm steps below; every model's
construction range already starts at 140 or lower). The default stays 183 (the nearest to the
drawn 180).

## Update (2026-12-05): "Ichki" - what each compartment holds (templates 5.0.0)

Founder: "shkaf ichidagi tuzilishini ham edit qila olishi kerak, oldingi eski versiyada shunaqa
bor edi" and "ichki degani hamma shkaf va tumbalar uchun". A collection model now has a step
**Ichki** after **Joy** (Joy → Ichki → Rang → Mexanizmlar → Ko'rib chiqish; the pedestal names it
"Tortmalar"), shown only when the template has customer choices with `uiStep: 'interior'`:

- **Cabinets** (garderob, office, combined): per compartment (`interior1` / `interior2`; one
  compartment up to 80 cm, left / right with the post) the customer picks _Uzun kiyimlar_ (a hat
  shelf 250 mm below the top, a fixed bottom shelf 266 mm above the bottom, a pull-out hanger
  under the hat shelf), _Kalta kiyimlar + javonlar_ (hat shelf, the hanger, a fixed shelf in the
  middle, shelves on pins below, one per ~350 mm) or _Javonlar_ (`shelves` shelves spread evenly).
  The compartment can also be tapped in 3D. The shelves' count (now the garderob and the combined
  too, 3 / 4 / 5) is shown only while a compartment holds shelves; the drawers' count (pedestal)
  moves from Joy to this step.
- The **drawn fill** of a compartment (the garderob: long clothes; the office: shelves; the
  combined: long clothes | shelves) keeps exactly the drawn (stretched, split) boards and
  hardware. Another fill is laid out from the model's own shelves (`bazis.param.interior`: the
  screwed shelf, the pinned one, the hat shelf) and, once any compartment differs, the hangers
  are counted one per hanging compartment (`hanger_pullout_350`, added where the drawing has
  none). Pins and confirmats follow the shelves as before; the price follows the boards.
- The generator returns `sections` (fill, shelves, rail, clear hanging height) and `rails`
  (`axis: 'z'`: the pull-out hanger runs front to back); the application's "Bo'limlar" column
  reads "Ichki: 1) Uzun kiyimlar; 2) Javonlar · Polkalar soni: 4".

Still `bazis-param-v4` and 5.0.0 (unreleased, so rewritten from the spec; a second 5.0.0
fixture holds a chosen fill). The fills are `unconfirmed` with a note: the hat-shelf gap, the
bottom shelf, the hanger and the pitch are taken from the garderob's drawing and need the
technologist's check. Not yet: the open office (its closed lower part is 66 cm high) and the
door + shelf + drawer pedestal have no fill choice; drawers inside a cabinet need Dafna's drawing.

## Update (2026-12-05): the hanger follows the depth; the "Joy" step's UX

Founder, from the 3D: "vishalka noto'g'ri tushmoqda" and "veshalkalar ichki kengliklardan kelib
chiqib, mexanizmlar qo'yilayotgan razmerga qarab chiqib keladi" (a pull-out hanger photo for 40 /
45 / 50 cm, a round rail on flanges for 55 / 60 cm). In `bazis-param-v4` (5.0.0, unreleased):

- 40 / 45 / 50 cm deep: the pull-out hanger, the longest of 350 / 400 / 450 mm the shelf takes,
  under the hat shelf, its front end 20 mm behind the shelf's front (it was centred, so it
  looked pushed back). 55 / 60 cm: a rail across the compartment (`rail_oval_25`, by the metre)
  on two `rail_holder`s, 50 mm under the shelf (`bazis.param.interior.pullOuts` / `.rail`).
  `hanger_pullout_400` / `_450` are new catalogue items (unconfirmed, demo price; the office links
  the 1C articles). The drawn size (40 cm deep) keeps the drawing's hardware exactly.
- A hanger hangs only under a shelf in the upper half. The 150-170 cm garderob is made from the
  140 drawing, which has no hat shelf and no hanger: it gets the laid-out hat shelf and the hanger
  (it had a rail under the bottom shelf); the drawn 140 itself stays the drawing.
- 3D: the pull-out hanger sits on a thin profile fixed to the shelf, the rail has a holder at
  each end.

The "Joy" step (founder's UX task; a designer review advised wrapping chips over a stepper): the
title "O'lchamni tanlang", the hint "Tashqi o'lchamlar: eni, chuqurligi, balandligi. 3D darhol
o'zgaradi."; each row "Kenglik · 80 sm" over its customerValues as chips in a grid that wraps (3
columns on a phone, up to 6 in a row on a wider panel, 8 heights as 4 + 4; no sideways scroll);
a value the model cannot take is disabled with its customer reason; notes under the row come from
the template's rules: the post (`post.fromWidthMm`), two leaves (`doorMaxMm`), the pull-out
hanger (a hanging model below `interior.rail.fromDepthMm`); the card ends with "E × Ch × B sm ·
price". Staff get a stepper for a row of more than 6 values with the construction range in mm.
"Ichki": the shelves' count is a "Javonlar" compartment's and shows only with one (short clothes
keep their own shelves). Not done: the optional ceiling-height helper (sqrt(H² + D²) + 50 ≤
ceiling) waits for the founder's approval and a feature flag.

## Update (2026-12-23): the sizes set by product type, by the constructors

User: the constructors must be able to set the sizes too, for every collection, by product type.
Each model's lists could already be edited on "Kolleksiyalar"; what was missing:

- "O'lchamlar" lists a collection's models under Shkaflar / Tumbalar / Stollar. "Barcha shkaflar"
  (tumbalar, stollar) sets width, depth and height for all models of the type at once. It stores
  nothing new: the value is written into each model's own list (`CollectionSettings.sizes`).
- A value goes only to the models whose construction takes it (the template's min..max); the
  others are named with their range. A chip "650 3/4" is in 3 of the 4 models; a click adds it to
  the rest that can take it. A model's only value is never removed.
- CYBER's shelf counts (behind the doors, in the open part) can be set like the other counts.
- A refused value says why (out of range, centimetres typed for millimetres, already there, the
  list is full: `MAX_SIZE_VALUES` = 12, the server's limit).

- A size typed without "+" is added when the field is left, so "Saqlash" saves it too; one that
  cannot be added stops the save with its reason (it used to be dropped without a word).

The construction ranges are unchanged: a wider range is a new template version.
