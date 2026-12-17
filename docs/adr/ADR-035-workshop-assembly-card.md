# ADR-035: The assemblers get their own document with every application given to production

- Status: proposed (founder approval needed: a workshop file, CLAUDE.md)
- Builds on: ADR-026 (workshop hand-off), D-57 (the customer's assembly PDF), ADR-025 (MODEST
  from Bazis)

## Context

The founder (2026-12-15): the production workers who assemble (yig'uvchilar) need detailed
instructions in the system. The workshop gets the order PDF (cut list, hardware) and the GibLab
file; the customer gets an IKEA-style assembly PDF. Nothing tells an assembler the order of work,
where each part goes in mm, what to check and how to pack. The founder: a product is assembled
in the workshop **and** at the customer's home, so one card serves both.

## Decision

- **"Sex uchun yig'ish kartasi"**, a PDF in Uzbek, built per application by the engine
  (`server/workshopAssemblyPdf.ts`), with no customer name, phone or price.
  - Page 1: ID, model, size in mm, decor, count, the manager's note and "changed on the phone";
    where it is assembled (two boxes ticked by hand), assembler / start / end; tools; the parts
    table (letter, role and Bazis name, L × W × T, banded edges, decor, count per product and
    for the whole count, a box to tick); every hardware line with its 1C name, **the fasteners
    included** (SamFix, confirmats, dowels, shelf pins: the Bazis file's counts, D-28 keeps them
    out of the BOM and the price, not out of the workshop).
  - One card per step, the same steps, letters and drawings as the customer's PDF (D-57), plus
    "O'lchamlar va joylashuv" measured from the engine's geometry: what stands on what, partition
    offsets, the carcass diagonal, shelf and hanger heights over the bottom, drawer box size,
    slide length, fronts' height from the floor and the gaps between them, each door's size,
    mounting, hinge model × count and side; and "Tekshiring", the checks to tick.
  - Last page: the quality check (OTK), the packing for assembly at home (stickers with ID +
    letter, fronts wrapped apart, fasteners counted in one bag, "Quti N / M", the customer's QR
    instructions; a wardrobe is fixed to the wall), signatures.
- **Never invented.** Drilling and hinge-cup positions are not in the engine (`Operation` is a
  placeholder). The founder (2026-12-15): every hole is drilled on the CNC, so the card says to
  join the parts by their holes, never drill by hand, and stop for the technologist on a misfit. The diagonal
  tolerance (2 mm) is marked "tasdiqlanmagan" until production confirms it.
- **Where.** The manager page: "Sex uchun yig'ish kartasi (PDF)" in the application's drawer,
  `GET /api/orders?assembly=<ID>` (whoever works the applications, an operator too, as the order
  PDF). The hand-off ("Ishlab chiqarishga berildi") sends it to the workshop chat after the order
  PDF and the GibLab file; a card that cannot be built is named in the message, the hand-off goes
  on.
- The customer's PDF does not change (its helpers are only exported).

## Open (founder)

- Hinge and slide position rules of the workshop (if any beyond the CNC holes).
- Whether the workshop's staff sign in themselves (a role without money and customer data).

## Update (2026-12-17): the masters get a drawing, as Bazis prints it

The founder tried the step-by-step card and asked for something else: one document for the
customer (the assembly PDF, D-57, unchanged) and one for the masters (ustalar), and sent the
example to follow, a Bazis drawing of order 5263 ("шкаф комбинированный").

- The masters' PDF is now that drawing (`server/workshopAssemblyPdf.ts`): one A4 sheet,
  landscape, in Russian as the masters read Bazis. The front, side and top views in thin lines
  (doors and drawer fronts heavier), the overall size dimensioned, each part pointed at by its
  position number (the back and the drawer boards from the side); "Спецификация на панели"
  (position, material, part, length, width, count, edge banding [LLWW]); "Спецификация на
  фурнитуру и покупные изделия" per product and per order, fasteners included; the title block
  (product, order = application ID, count, parts per product / per order, creator, scale, date)
  and the manager's note.
- The step cards, checks, OTK and packing are gone from it.
- Still not invented: the example's "Паз" (groove for the HDF) and "Облицовка" columns and the
  drilling are not in the engine, so the sheet leaves them out; holes are drilled on the CNC.
- The manager page calls it "Ustalar uchun chizma (PDF)"; the hand-off sends it to the workshop
  chat as `Dafna-<ID>-chizma.pdf`.
- The founder's monoblock screen in the workshop (showing the drawing there) is an idea, not
  started.

Founder's review (same day): the position numbers run in order down the drawing (1, 2, 3…: the
front view from the top, then the side view), and the drawing adds what a CAD program shows: a
3D (isometric) view of the product beside the top view, and the clear distance between the
shelves, dimensioned inside every opening of each section (from the engine's geometry).

The drawing is not limited to one sheet (founder, 2026-12-17: "1 ta page bo'lishi shart emas,
batafsil bo'lsin"). Sheet 1 carries the views as large as they fit, sheet 2 the 3D view and
both specifications, and from sheet 3 on every position gets its own card: the part drawn alone
with its length and width, the banded edges drawn thick, the grain direction, how many per
product and per order, and a small view of the product with the part filled in to show where it
goes. "Лист n / N" is written once all the sheets exist, so a long hardware list or a model with
many parts still numbers right.

Same day, after comparing with a Bazis sheet: the lines are thinner (frame 0.7 pt, panels
0.25-0.6 pt), and the position numbers stand above and below the front view on slanted
leaders, as Bazis puts them, numbered round the drawing: the upper half left to right, the
lower half left to right, then the parts shown on the side view, top down.
The sizes are black too (the overall sizes bold, with extension lines out from the product);
the customer's PDFs keep the blue sizes (`Writer.dim` takes the colour as an option).
