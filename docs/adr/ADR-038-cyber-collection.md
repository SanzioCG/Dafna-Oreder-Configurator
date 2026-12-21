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
