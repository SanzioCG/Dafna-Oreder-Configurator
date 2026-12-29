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
- `fittings.py` — the shapes of handles, feet and slides (ADR-049), written to
  `packages/engine/catalog/fittings.v1.json`; `python -I tools/bazis/fittings.py modest cyber`
  (`--source CYBER=<folder>` when a family's files lie elsewhere).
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
