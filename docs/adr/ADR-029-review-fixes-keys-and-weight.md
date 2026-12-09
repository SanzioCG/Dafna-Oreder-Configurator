# ADR-029: Own keys for QR links and sessions, every Bazis version frozen, lighter site

- Status: accepted (2026-12-09)
- Builds on: ADR-011 (freeze rule), ADR-024 (staff sign-in), ADR-025 (families from Bazis),
  ADR-028 (the first review fixes, its "still open" list)

## Context

Open after ADR-028, from the review of 2026-12-07:

- The QR link to the assembly PDF (D-12) and the staff session cookie (D-38) were signed with
  keys derived from the Google service-account private key. Rotating that key (a leak, Google's
  advice, a new account) would break every QR code already given to customers and sign every
  staff member out, with nothing to warn about it.
- Only 9 stored applications covered the 45 released Bazis template versions; bazis-param-v1
  (2.0.0) had none, so a change to its generator would go unnoticed.
- Every lookup of one application (the QR link, a resubmit, the ID check, every manager change)
  read the whole "Arizalar" tab, which grows with every application.
- The browser downloaded one 2 MB script: all 45 Bazis versions and the archived
  wardrobe / pedestal / desk templates, although only the server ever regenerates an old one.

## Decision

- **Own keys (optional env vars).** `ASSEMBLY_LINK_SECRET` signs new QR links; links made with
  the derived key stay valid as long as the service-account key is the same
  (`olderLinkSecretsFromEnv`). `SESSION_SECRET` signs staff sessions and reset links. Each is
  used only when at least 32 characters long; a shorter one is ignored (logged by name) so a
  typo never stops applications. Without them everything works as before.
- **Migration without a broken QR code.** `node apps/web/scripts/legacy-link-secret.mjs
service-account.json` prints the key the server used so far; set it as
  `ASSEMBLY_LINK_SECRET`, and every printed link survives a later rotation of the Google key.
  `SESSION_SECRET` may be any new random value: staff sign in once more.
- **Freeze fixtures.** Every released Bazis version has a stored application
  (`<templateId>.<templateVersion>.<case>.json`, 37 defaults + 9 for 2.0.0 at the largest
  customer sizes), written once from the generators as they run today. `test/bazisFreeze.test.ts`
  regenerates all of them and fails when a released version has none, so a new version must
  bring its fixture.
- **One column, one row.** `findById`, `findByKey` and `hasId` read only their column, then the
  one row; the manager page reads its row by number (`findByRef`). If the row changed between
  the two reads (the sheet was sorted by hand), the whole tab is read as before. The list of
  applications, the retry cron and an order's price still read the tab.
- **The browser gets only the current templates.** `src/bazisArchive.ts` holds every version
  (imported only by `regenerate.ts`, i.e. the server); `families.ts` imports only the current
  ones (a test checks they are the archive's newest objects). The generators register in
  `src/generators.ts`, which `index.ts` imports and `package.json` lists under `sideEffects`,
  so the bundler drops unused modules but never a generator. three.js / R3F / React are a
  separate `vendor` chunk that browsers keep cached across deploys. Result: 2.0 MB in one file
  became 0.5 MB (site) + 1.2 MB (vendor).

## Consequences

- To use the new keys the founder sets two env vars in Vercel (Production), then redeploys.
  Nothing breaks if they are never set; the rotation risk then stays.
- A new Bazis version is added in two places: `bazisArchive.ts` (kept forever) and
  `families.ts` (the current model), plus a fixture (tools/bazis/README.md).
- The new fixtures record today's output; they were not checked by production piece by piece
  (the founder's checks of the families stand as they are).
- Still open: an optimistic check between the 1C cron and a manager's save (ADR-028).
