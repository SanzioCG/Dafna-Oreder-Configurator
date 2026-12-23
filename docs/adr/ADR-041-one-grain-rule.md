# ADR-041: One grain rule for the cutting, the price and the 3D view

- Status: accepted (2026-12-22), merge waits for the founder (touches the price nesting)
- Builds on: ADR-040 (decor photos at 1:1 scale), D-64-era GibLab export (`grainAcross`)

## Context

The engine's `grainDirection` is a placeholder: 'length' on every wood board. A door leaf is
stored with its width as length (MODEST door 491 × 1742), so read literally its grain runs across.
Three places read it differently:

- GibLab export (workshop): already turned doors ("a door's grain runs up its height").
- Nesting (sheet count -> price): did not. A tall wood door was laid with its height across the
  sheet (2070 mm side); a 2400 mm door did not fit at all and was left out of the sheet count
  (fixtures 0.5.0 / 0.6.0 / 0.7.0: 0 sheets of the door decor, now 1-2).
- 3D (ADR-040 first draft): the board's longer side. Wrong for narrow shelves (252 × 377: grain
  should run left to right, along the length) and drawer sides.

The founder (2026-12-22, decision card): the cutting must follow the same rule as the 3D view.

## Decision

- One rule, `grainAcross(panel)` in the engine (nesting.ts): the grain runs along the panel's
  length, except `grainDirection: 'width'` and doors, whose grain runs up their height (widthMm).
  No grain (HDF, plain decors in the nesting) never turns or is fixed.
- The nesting (`panelPart`), the GibLab export (re-exports it) and the 3D UVs use it.
- Generators and templates are unchanged (freeze rule): only how panels are read changes.

## Consequences

- Price: the sheet count of wood decors with doors can change (tall doors now fit and are
  counted). Plain decors (Kashemir, Antratsit, white) are unchanged: they may turn freely.
- The workshop's GibLab file is unchanged (it already used this rule).
- Open: the real grain per board from Bazis; drawer sides keep the engine value.
