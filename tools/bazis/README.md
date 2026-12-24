# tools/bazis — Dafna's Bazis files → family models (ADR-025)

Dafna draws its furniture in Bazis-Mebelshchik. A **family** (MODEST, …) arrives as `.b3d` files, one per
size. This tool reads them and writes the engine's templates: every board exactly as in the file and the
hardware the file lists. The site never computes a family model's parts.

```
python -I tools/bazis/import_family.py tools/bazis/families/modest.json
```

- `b3d.py` — reads a `.b3d`: the model tree (zlib + tag-length-value; field ids are shuffled per file, so
  fields are found by their shape), world positions, each board's outline, edge bands per outline segment,
  hardware items.
- `import_family.py` — per size: the file's main model (its block, plus parts Bazis stored right after it
  that use the model's boards and lie inside it — older variants and other products in the same file are
  left out), each board as an engine panel (size, centre, rotation, the edge band of each edge, the Bazis
  name as `label`), the role from the name and the place, doors' hinge side and mounting from the hinges,
  drawer parts grouped by their front; hardware mapped to catalogue items (each place counted once).
- `parts.py` — the part list of any `.b3d`, custom furniture included, with no config: boards, cut-outs,
  edge bands, grooves (name only), holes, hardware, extra materials. Run
  `python -I tools/bazis/parts.py "<file>.b3d" [out.json]`. It reads only the live model: a `.b3d` also
  keeps the undo history after it. Hole positions are not yet compared with a real CNC program, and the
  file holds Bazis's cost figures, so the raw file is not for workshop operators.
- `families/<family>.json` — the family's config: its files and models (a model = one construction; its
  sizes = the files that differ only in size), boards and edge bands by Bazis name / article, hardware
  rules, the founder's changes on top of the files (`additions`).

The import **stops** on anything the config does not know (a board, an edge band, a hardware name, a part
without a role), so a new family is reviewed, never guessed. Each family has an analysis next to its files
(`docs/production/bazis/<FAMILY>/ANALIZ.md`).

Templates are archived data (ADR-011): never overwrite a released version — raise `templateVersion` in the
config, add the new file to `packages/engine/src/bazisArchive.ts` and keep the old one; point the model's
entry in `packages/engine/src/families.ts` (the current models, the only ones the browser loads, ADR-029)
at the new file, and add a fixture of the new version (`packages/engine/test/fixtures/applications/`).
