# Dafna Configurator

A self-service 3D furniture configurator for Dafna (EMAN): a public website, and the same site
on the touchscreen kiosks in the showrooms (a kiosk is a device opened once with `?kiosk=1`).
A customer picks a product, then a model of one of Dafna's collections, its size and decor,
sees it in 3D, and sends an application (one or several products) with a PDF of the result.
The office works the applications on `/manager` and hands them to the workshop.

Products: **wardrobe** (shkaf), **office pedestal** (tumba) and **desk** (stol). Each product
screen lists the models of every collection. The first collection is **MODEST**: fixed models
read from Dafna's Bazis files, offered in the sizes Dafna drew (ADR-025). The earlier
parametric Lester templates are off the site; their applications still regenerate. The UI is
in Uzbek and Russian.

## Screenshots

> Media goes in `docs/media/` (not added yet).

| Customer mode                                                                             | Staff mode                                                                                        |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `docs/media/customer-flow.gif`: start screen → 4 steps → 360° presentation → contact form | `docs/media/staff-mode.png`: every parameter, engine issues, unconfirmed values, order-draft JSON |
| `docs/media/customer-review.png`: review with dimensions                                  | `docs/media/staff-pdf.png`: application PDF                                                       |

## What it does

- **Engine.** Each model is a versioned JSON template plus a generator. The engine turns
  parameters into panels with their real dimensions, material, edge banding and grain, and
  lists the hardware. Collection models (`templates/bazis/`, generator `bazis-param-v2`) keep
  the drawn construction exactly in every offered size; the older parametric templates
  (wardrobe, pedestal, desk) stay registered for their applications. A UI-free validator flags
  construction and ergonomic problems (GOST and EN 527 / EN 14073 heights and sizes).
  `tools/bazis` reads a collection's `.b3d` files into model data.
- **Live 3D.** React Three Fiber renders the generated panels, with a dimension overlay, a
  smart camera and a full-screen 360° presentation.
- **Two modes.** _Customer mode_ is a short flow in plain language: product → model → size
  (the model's sizes, in centimetres) → decor → review. _Staff mode_ (`?mode=staff`, unlocked
  by a staff sign-in) shows every parameter, technical warnings and assumptions that production
  has not yet confirmed.
- **Reproducible applications.** An application stores only its parameters and template
  version. Templates are never edited in place: a change is always a new version, and archived
  versions stay loadable. So any old application regenerates the exact same order draft,
  covered by fixture tests (ADR-002, ADR-011).
- **Submission pipeline.** A cart holds several products in one order (ADR-019). Serverless
  functions validate the drafts, assign idempotent application IDs, store the applications
  in a Google Sheet with the price the customer saw, and send the sales Telegram chat a
  summary and the order PDF (ADR-011, ADR-026). A cron job retries failed notifications.
- **Live prices.** The price is computed on the server (all pieces of the order nested
  together) from a price list a manager keeps on `/manager`: board sheet prices from Dafna's
  1C (refreshed daily), edge band, hardware, labour, assembly and the profit %. Customers only
  ever receive the final number (ADR-016, ADR-023).
- **Manager page.** `/manager` (staff sign-in, roles admin / manager, ADR-024): prices, the 1C
  catalogue, the collections, staff, and "Buyurtmalar", the applications list with status.
- **Production hand-off.** A bill of materials, the order PDF and a GibLab cutting file. The
  workshop's Telegram chat gets them only when the office sets "Ishlab chiqarishga berildi"
  (ADR-026). The customer gets an assembly-instructions PDF through a signed QR link.
- **Kiosk details.** On-screen keyboard on the contact form. Only on a kiosk device: idle
  timeout with session reset, touch guards (no page zoom or context menu), dark theme by
  default. Light and dark themes have an automated WCAG contrast test.

## Architecture

```mermaid
flowchart LR
  subgraph engine["packages/engine (pure TS, no UI)"]
    T[Templates JSON<br/>versioned] --> G[Generators]
    C[Material / hardware<br/>catalogs] --> G
    G --> V[Validate]
    G --> B[BOM / order draft]
    R[regenerateApplication<br/>template archive]
  end
  subgraph web["apps/web (React + Vite)"]
    UI[Steps UI<br/>customer / staff] --> S[3D scene<br/>React Three Fiber]
  end
  subgraph server["apps/web/server → api/*.js (Vercel Functions)"]
    SUB["/api/submit"] --> PDF[PDF]
    SUB --> STORE[Lead store + notification]
    Q["/api/quote (price)"]
    ORD["/api/orders (manager list, workshop hand-off)"]
    MGR["/api/manager, /api/catalog, /api/erp (1C, daily cron)"]
    RT["/api/retry-telegram (cron)"]
    AUTH["/api/auth (staff sign-in)"]
    ASM["/api/assembly"]
  end
  engine --> web
  engine --> server
  UI -->|order draft| SUB
```

| Path                | What                                                                           |
| ------------------- | ------------------------------------------------------------------------------ |
| `packages/engine`   | Product engine: templates, catalogs, generators, validation, BOM, regeneration |
| `apps/web/src`      | Kiosk UI: start screen, steps, 3D viewer, presentation, contact flow, i18n     |
| `apps/web/server`   | Serverless handlers (TypeScript) and their tests                               |
| `apps/web/api`      | Generated, self-contained function bundles (see below)                         |
| `docs/adr`          | Architecture decision records                                                  |
| `tools/bazis`       | Python reader of Dafna's Bazis (`.b3d`) files, run by hand (ADR-025)           |
| `scripts/check.ps1` | Quality gate                                                                   |

The server code is bundled by `apps/web/scripts/build-api.mjs` (esbuild) into
`apps/web/api/*.js`. **The bundles are committed on purpose:** Vercel runs them as plain JS and
never compiles the workspace engine package. `server/bundle.test.ts` fails when a bundle is
out of date, so run `node scripts/build-api.mjs` (in `apps/web`) after changing the server,
engine or i18n.

## Stack

- **Language:** TypeScript (strict), pnpm workspaces
- **UI:** React 19, Vite, three.js with React Three Fiber and drei, lucide icons, a custom
  token-based design system
- **Server:** Vercel Functions (Node), esbuild bundles, pdf-lib, Google Sheets REST API and
  Telegram Bot API through small adapters (no SDKs)
- **Quality:** Vitest with Testing Library and jsdom, ESLint, Prettier, `tsc --noEmit`

## Getting started

Requires Node.js >= 20 and pnpm 12 (pinned via `packageManager`; run `corepack enable`).

```powershell
pnpm install
pnpm dev
```

- Customer mode: http://localhost:5173/
- Staff mode: http://localhost:5173/?mode=staff
- Manager price page: http://localhost:5173/manager (dev sign-in `admin`, password
  `DEV_ADMIN_PASSWORD`, default `admin`; dev only)

The server functions read their configuration from environment variables only. Nothing secret
is in the repository or in the client bundle.

## Quality gate

```powershell
pnpm test        # vitest (engine + web + server)
pnpm lint        # eslint + prettier --check
pnpm typecheck   # tsc --noEmit in every package
pnpm build       # engine build + web build

# Full gate (lint + typecheck + test + build), non-zero exit on any failure:
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Quiet
```

The tests cover geometry (every panel inside the product's box, for each layout and size),
template migrations, deep-equal regeneration of stored applications, the submission pipeline
with fake adapters, UI flows and colour contrast.
