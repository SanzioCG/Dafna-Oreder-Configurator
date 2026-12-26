# ADR-038: The CYBER collection (five cabinets from Dafna's Bazis files)

- Status: accepted (2026-12-21; founder: "CYBER bu yangi kolleksiya", "Hozircha faqat shkaflar")
- Builds on: ADR-025 (families from Bazis), ADR-011 / ADR-029 (frozen templates)
- Analysis: [docs/production/bazis/CYBER/ANALIZ.md](../production/bazis/CYBER/ANALIZ.md)

## Context

Dafna sent a new collection, CYBER: five cabinets as `.b3d` files and four PDF drawings (desks
"stol lev / prav / 2mest", CYBER SINGLE, shelves polka 60 / 140, a desk partition) with three
renders. The founder: the PDFs and renders show the collection's look in general; the site gets
the cabinets now, the desks later (decision card, 2026-12-21: "Hozircha faqat shkaflar"). The
materials are linked to 1C on the manager page later ("materiallarni aniqla, keyin 1C dan
qo'shamiz").

CYBER is two-coloured: a white smooth body (`ЛДСП белый гладкий 4.57 кв. УФА` #0100) and smoky
green fronts (`ЛДСП Ультрадекор 5,796 Дымчатый Зеленый 16мм` #C521 SU) with a green edge band. The
fronts have no handle: they open on a push (tip-on, `Тип он` FZ003 / Hettich 1235teg32).

## Decision

1. **Five models, read as drawn** (`tools/bazis/families/cyber.json`, templates 1.0.0):
   `cyber-office` 800×1830×400, `cyber-office-small` 800×1200×400, `cyber-wardrobe`
   800×1830×400, `cyber-wardrobe-small` 800×1200×400, `cyber-combined` 1200×1200×400. Each file's
   parts, edge bands and hardware exactly as in the file. The importer stops on anything unknown,
   as for MODEST.
2. **Only the model's own block** (`mainOnly`) for the three 1200 high files: they also keep an
   800 high cabinet and a mirrored copy after the model, inside its box and of its boards, which
   the MODEST rule (ADR-025) would have taken in.
3. **Sold as drawn** (templates 2.0.0, `tools/bazis/families/cyber.param.json`): one width, depth
   and height each (the drawn ones, confirmed: nothing is computed), one decor (the white body).
   More sizes, shelves and fills wait for the founder.
4. **Generator `bazis-param-v5`** = v4 plus the two-colour rule: the decor replaces the body's
   board only (the 16 mm LDSP most drawn parts are made of) and its bands; parts drawn in another
   board (the green fronts) keep it; the drawn body board changes nothing. v4 stays as it was for
   MODEST (its decor turns every 16 mm part into the decor, Kashemir keeps the drawn board).
5. **Catalogues:** material catalog 1.4.0 = 1.3.0 + the two CYBER boards (CYBER templates use it);
   hardware: `push_tipon_fz003`, `push_tipon_hettich` (kind `handle`: counted with the fronts, one
   per door; demo prices). Bands are ids only (`pvc_white_ufa_1_19`, `pvc_white_ufa_0_4_19`,
   `pvc_smoky_green_c521_1_19`). Everything new is `unconfirmed` until the office links its 1C
   article on the manager page (the boards appear in "Materiallar", the tip-ons in "Furnitura").
6. The `.b3d` files stay out of the repo, as MODEST's (`.gitignore`); the import is rerun from
   a local copy in `docs/production/bazis/CYBER/`.

## Not done

- The desks, the two shelves and the partition: drawings only, no `.b3d` (founder: later).
- The designer's start-screen pictures: CYBER's cards are drawn from the geometry for now.

## Update (2026-12-21): choosing a cabinet by collection

Founder: "kolleksiyalar bo'yicha qanday tanlaydigan qilamiz? shkaf tanlaganda", "UX tomondan eng
sodda ko'rinishda", then (after a dropdown was tried) "dropdown emas, ustiga bosganda turlari
chiqadi", "menu ko'rinishida". A product with models of more than one collection (now "Shkaf": MODEST
and CYBER) lists its collections as rows, "MODEST kolleksiyasi 4 ta model ⌄" (one compact line, founder: "joylarni ekonom qil"), all closed; a
tap opens that collection's models under it and closes the other (one open at a time); a second
tap closes it. The open row is kept while the customer goes to a model and back; picking a product
closes them. A product of one collection lists its models at once under its heading, as before.

## Update 2026-12-21: sizes, body colour, shelves (templates 3.0.0)

The founder chose (decision card "O'lcham + korpus rangi + ichki") to give the CYBER cabinets
MODEST's choices. Templates `cyber-*.v3.json` (3.0.0, same generator `bazis-param-v5`; 2.0.0 stays
in the archive with its fixtures):

- **Sizes.** Width / depth / height as on the site's buttons (office and small office 60–100 cm,
  garderobs 70–100, combined 100–140; depth 40–60; tall ones from 160/183 to 220, low ones
  100/110–140). Stretch planes keep the drawing's logic: the width grows the compartments, the
  half-height doors keep their height and the extra height goes to the open part above them (the
  tall garderob: the whole height), the depth grows the middle. Every offered combination builds,
  a door leaf stays ≤ 60 cm (test `cyber.test.ts`).
- **Body colour.** White smooth UFA first, then MODEST's decors (Kashemir, Oak Sonoma, Egger U963,
  H3710). The fronts stay smoky green (v5).
- **Shelves ("ichki").** The shelf count of the full-height shelf column: garderob 2–5, small
  garderob 1–3. MODEST's per-compartment fills (long / short clothes / shelves) are not offered:
  CYBER's half-height doors and open niches need their own layout rules (a new generator) - asked
  of the founder later.
- All computed sizes are `unconfirmed: true` with a note; the pull-out hanger stays the drawn
  350 mm at every depth. The technologist checks sample cut lists before production.

## Update 2026-12-21: the interior (templates 4.0.0, bazis-param-v6)

The founder chose (card "Garderob: kiyim/polka, ofis: polka"; "mijozda tanlov qolishi kerak"):

- **Garderobs.** Each compartment takes MODEST's fill (bazis-param-v4 rules): long clothes, short
  clothes + shelves, shelves; the low garderob (120 cm) long clothes or shelves only (no room for
  short clothes). The shelf count is the "Javonlar" compartment's. v6: a hanging compartment drawn
  with no shelf (the low garderob's) hangs under the top - its drawn hanger stays.
- **Office, small office, combined.** New in bazis-param-v6: `param.zones` - the shelf count of a
  height zone, the same in each of its columns: behind the doors (0–2; drawn 1) and, the office,
  in the open part between the doors' top shelf and the top niche (1–3; drawn 2). Another count
  replaces the column's shelves with copies of its drawn one, spread evenly; the drawn count keeps
  the drawing. The combined cabinet's open top has no drawn shelf: no count offered.
- bazis-param-v5 stays registered for the 2.0.0 / 3.0.0 templates (unchanged); 4.0.0 fixtures in
  `packages/engine/test/fixtures/applications/`. Every interior choice is `unconfirmed: true`.

## Update 2026-12-26: even rows at every height (templates 5.0.0)

Founder: when a cabinet's size changes the shelves must place themselves, dividing the height
evenly. Every offered height of every cabinet (MODEST and CYBER) was measured. The garderobs and
MODEST already spread their shelves again; three CYBER cabinets did not:

- **Office.** Its extra height went to the middle open row and the top niche only: at 220 cm the
  open rows were 212 / 397 / 213 mm. Now the three rows share it: 274 / 274 / 275. The doors and the
  part behind them stay as drawn, the top niche grows as before.
- **Small office and combined.** Drawn as three equal rows (356 / 355 / 355), but the extra height
  went to the open top row only: 356 / 355 / 555 at 140 cm. Now all three grow: 422 / 421 / 423. The
  doors close on the second shelf, so **they grow with it** (737 mm drawn, 869 at 140 cm, 671 at
  110). This replaces "the half-height doors keep their height" of 3.0.0 for these two. The shares are
  0.33 / 0.33 / 0.34, so a door stays a whole number of millimetres at the offered heights.

Only the stretch planes changed (`tools/bazis/families/cyber.param.json`), so the generator is still
`bazis-param-v6`; the drawn sizes are still exactly the files. 4.0.0 stays in the archive for the
applications made with it. The garderobs stay 4.0.0 (`make_param.py`: a model may carry its own
`templateVersion` and `note`).
