# ADR-057: A new collection is prepared on /manager

- Status: proposed
- Date: 2026-12-30
- Changes: builds on ADR-025 (Bazis collections), ADR-056 (goods bought outside 1C)

## Context

The founder: collections arrive as Bazis files. When a new one comes, the staff should be reminded
what still has to be filled in, and the purchaser enters the photos and the models there.

## Decision

- **"Kolleksiyalar" › "Yangi kolleksiya tayyorlash"** (`manager/ProjectsSection.tsx`): the staff open
  a collection by its name and put in its Bazis files, photos, boards and fittings.
- **What is missing is counted, not typed** (`manager/projects.ts`): files, photos, boards, fittings,
  a real price of each, a photo of each board and added fitting. The menu shows how many collections
  wait, "Bosh sahifa" says what they lack.
- **Its models are not made by the upload.** A `.b3d` file becomes a template by a developer
  (`tools/bazis`), is checked by the founder and goes live with a release. The list shows this as the
  last step, done once the collection is among the site's models.
- **Kept in "Katalog"** (rows of type `loyiha`), closed and never deleted. `GET /api/catalog` leaves
  them out: the site knows nothing of a collection being prepared.
- **Files are encrypted** (`server/files.ts`, AES-256-GCM). The photo store is open to whoever has an
  address; what lies there is unreadable without the site's own secret, and only signed-in catalogue
  staff get the file back. No new service. At most 4 MB a file once compressed (Vercel's limit of a
  request).

## Consequences

- Files are closed with the assembly link's secret. A changed secret keeps them readable only while
  the older one is still known to the site (`olderLinkSecretsFromEnv`).
- A file taken out of the list stays in the store, unreadable and unused.
