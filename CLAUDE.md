# Dafna Configurator — notes for Claude

Self-service 3D furniture configurator (Dafna / EMAN showroom kiosks and the website): the
customer picks a collection model (MODEST from Dafna's Bazis files, ADR-025), size and decor,
sees it in 3D and sends an application; the office works it on `/manager` and hands it to the
workshop. Context: [README.md](README.md), [docs/PROJECT.md](docs/PROJECT.md), `docs/adr/`.

## Structure

- `packages/engine` (`@dafna/engine`): pure TypeScript — no DOM, React or three.js (tsconfig
  `lib: ES2022`, ESLint `no-restricted-imports` / `no-restricted-globals`). Templates
  (`templates/*.json`, `templates/bazis/*.json`), catalogs, generators, validation, BOM,
  nesting / price, `regenerateApplication`. All dimensions in mm.
- `apps/web/src`: React 19 + Vite + React Three Fiber UI (steps, 3D, manager page, i18n uz/ru).
- `apps/web/server`: Vercel Function handlers (TS) + tests. `scripts/build-api.mjs` bundles
  `server/entries/*.ts` with esbuild into `apps/web/api/*.js` — **the bundles are committed**.
- `docs/adr`: decisions (ADR-001 … ADR-052). `tools/bazis`: Python Bazis reader (run by hand).

## Commands (repo root, pnpm 12 via corepack, Node ≥ 20)

- `pnpm test` · `pnpm lint` (eslint + prettier --check) · `pnpm typecheck` · `pnpm build`
- Full gate: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Quiet`
  (exit 0 pass, 1 a step failed, 2 environment problem).
- After changing server, engine or i18n: in `apps/web` run `node scripts/build-api.mjs`,
  otherwise `server/bundle.test.ts` fails (stale bundle).
- Dev: `pnpm dev` → http://localhost:5173/ (`/manager`, `?mode=staff`).
- `tools/render`: photoreal pictures for price offers (Blender, run by hand, own README).

## Hard rules

- A template JSON is never edited in place: a change is a new template version plus an
  application fixture in `packages/engine/test/fixtures/applications/` (ADR-002, ADR-011).
  Never regenerate fixtures to make a test pass.
- Freeze rule: a generator that has produced a submitted application never changes. A
  construction change gets a new generator id + template version; the old one stays
  registered (`packages/engine/src/regenerate.ts`).
- Sheet columns (`apps/web/server/columns.ts`) are only ever appended at the end; bump
  `SHEET_FORMAT_VERSION` (`server/sheetFormat.ts`).
- A construction value production has not confirmed carries `unconfirmed: true` + `note`.
- Customer mode never shows technical warnings or unconfirmed markers (staff mode does).
- The price is computed on the server only; customers get the final number (ADR-016).
- Secrets live only in Vercel env vars — never in the repo, client bundle, logs or reports.
- Every decision gets an ADR, or an "Update" section in the ADR it changes.

## Workflow

- One branch per batch; one commit per part of it.
- At the end run the gate once; fix only what failed; rerun it once.
- Pushing `main` = Vercel production deploy. Merge only on a green gate.
- A batch that touches workshop files (GibLab, order PDF) or the price: report and wait for
  the founder's approval before merging.

## Report (Uzbek, ≤ 20 lines)

Changed files · gate result (+ merge hash) · manual test steps · open questions.
