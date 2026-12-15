# Technical guide

A pnpm + Turborepo monorepo: a Vite React frontend, a NestJS backend, a Python OCR service and one shared TypeScript
package, on one MySQL database. The product flow is described in [README.md](README.md); this file is for people
changing the code.

## Stack

| Part | Technology |
| --- | --- |
| `apps/frontend` | Vite 6, React 19, React Router 7, plain CSS (`login.css`, `portal.css`, CRM styles in `modules/crm/shell/styles/*.css`, injected by `CrmStyles.tsx` only inside the CRM), lucide icons, FontAwesome 6 for portal icons, TinyMCE, tesseract.js |
| `apps/backend` | NestJS 11 on Express, `mysql2` (no ORM), JWT session cookie, helmet, compression, local disk or NAS storage |
| `apps/backend/src/modules/crm/ocr/python` | Python 3.12: RapidOCR, PyMuPDF, Tesseract fallback, kept alive as a worker process started by the backend |
| `packages/shared` | Framework-free TypeScript used by both sides (field definitions, input validation, master catalog, deed workflow), built to ESM + CJS with tsup |
| Tooling | pnpm workspaces, Turborepo (build order + cache), TypeScript 5, Prettier |

## Setup

```bash
pnpm install
cp apps/backend/.env.example apps/backend/.env   # DB_*, JWT_SECRET (32+ chars, required unless NODE_ENV=development), STORAGE_ROOT, CORS_ORIGINS
mysql -u root -p < apps/backend/db/1-schema.sql   # creates crm_liugong with every table (users_* and crm_*)
mysql -u root -p < apps/backend/db/2-seed.sql     # reference / master data and the default workflow
pnpm user:create admin "<password>" "System Admin" --admin       # fresh database only
pnpm dev                                         # frontend http://localhost:3000, API http://localhost:3001
```

OCR: `python -m venv apps/backend/src/modules/crm/ocr/python/.venv`, then `apps/backend/src/modules/crm/ocr/python/.venv/Scripts/pip install -r apps/backend/src/modules/crm/ocr/python/requirements.txt`
(`.venv/bin/pip` on Linux/macOS). The backend finds that virtual environment on its own; `PYTHON_PATH` overrides it.

Root scripts (run through Turborepo, `packages/shared` is always built first):

| Command | What it does |
| --- | --- |
| `pnpm dev` | shared in watch mode, NestJS in watch mode, Vite dev server |
| `pnpm build` | shared → `dist/`, backend → `apps/backend/dist/`, frontend → `apps/frontend/dist/` |
| `pnpm typecheck` | `tsc --noEmit` in every package |
| `pnpm lint` | ESLint (floating promises, React hooks rules) over `apps/*/src` and `apps/backend/test` |
| `pnpm test` | backend tests (`node --test` through tsx); the database tests skip themselves when MySQL is not reachable |
| `pnpm format` / `format:check` | Prettier for the whole repo |
| `pnpm user:create <username> <password> "<Full Name>" [--admin]` | backend script `apps/backend/scripts/create-user.ts` |

Run one package only with `pnpm --filter @liugong/backend <script>` (or `@liugong/frontend`, `@liugong/shared`).

## Layout

```
apps/
  frontend/
    index.html, vite.config.ts      dev proxy: /api and /documents → backend (API_URL, default :3001)
    public/                         img/, tinymce/ (served as-is)
    src/
      main.tsx, App.tsx             router (every page is its own lazy chunk; one ErrorBoundary around the routes, reset on every navigation)
      modules/<domain>/            one folder per domain, same layout everywhere:
                                      *Page.tsx      route entry (only these sit at the feature root)
                                      components/    .tsx only; subfolders per tab / section when a screen is big
                                      hooks/         React state + handlers (use*.ts)
                                      lib/           pure logic and types (.ts), no React
                                      styles/        .css files (CRM only)
        users/                      the Apps Hub side (portal access, no CRM role needed)
          auth/                     LoginPage; components/LoginForm
          portal/                   GalleryPage; components/PortalShell (navbar, menu, password dialog)
          user-management/          UserManagementPage; components/ (screen, ui/, forms/), lib/ (types, um-api)
        crm/                        the CRM app; every CRM domain is a folder in here
          shell/                    CrmLayout; components/ (CrmProvider, CrmShell, CrmStyles, AccessGate, PageHeading,
                                    ChangePasswordModal, lazy = code-split heavy screens); styles/01-...-*.css
          overview/                 dashboard
          applications/             list, new and detail pages; components/ApplicationWorkspace (layout only) +
                                    workspace/ (header/, tabs/, customer/ (the 9 FAP form sections), dialogs/, action bars);
                                    hooks/ (useApplicationWorkspace composes stage sync, access, NIB OCR, FAP approval,
                                    save, print, activity, live FAP data, deed approval); lib/workspace/
          fap/                      components/ (FapSheetPreview, archive modal), lib/ (cell maps, template);
                                    comparison/ (studio/ compare views, hooks/ sheet data + OCR polling + section nav,
                                    lib/ comparison rows); legal/ (LegalEditor, StakeholderModalDialog, hooks, lib)
          preanalysis/              components/PreAnalysisForm (layout only) + form/ (7 sections) + preview/ (document;
                                    PreAnalysisStaticDocument is the read-only copy used by the comparison and the archive);
                                    hooks/, PreAnalysisContext, lib/ (diff, defaults, preview-cells, ...);
                                    comparison/ = the signed document comparison (the counterpart of fap/comparison):
                                      studio/ Pa* views (PaRedesignView with table, focus and side-by-side views, PaFileHeaderCard,
                                      PaEmptyUploadView, PaDiffActions, PaVerificationRemarks, PaUploadHistoryModal, PaArchiveModal,
                                      PaSignedFilePane, PaStatusPill), hooks/ (usePaComparison: upload, polling, remarks, submit;
                                      PaComparisonContext; useFitZoom), lib/pa-comparison-rows.ts (server rows to table rows)
          documents/                components/Documents + studio/ (evidence/ viewer); hooks/; DocumentDesk
          customers/  inbox/        customer directory; inbox
          master-data/  master-approval/  workflow/  activity/  ocr/
                                    master catalog and its approvals; workflow editor; activity feed; OCR parsers and modals
      shared/                       used by many modules; never imports from modules/
        lib/                        api client (identical GETs within 1.5 s share one call), session guard (session.tsx), routes, auth,
                                    formatters, dates, departments, client-log, static-asset; error-pages (texts of the error screens),
                                    safe-path, sanitize-html, address-wilayah, useAsyncEffect, useClickOutside,
                                    useEscapeKey (stacked: only the top dialog reacts), useObjectUrl
        ui/                         Badge, IconBox, Fields (+ fields/), Repeater, Modal, ConfirmDialog, ConfirmUploadBubble, ErrorPage,
                                    ErrorBoundary, SafeHtml (the only place that renders HTML, through DOMPurify), Pagination,
                                    MultiSelectFilter, AccordionSection, ClearableSelect, EntryCards / EntryControls / EntryTable,
                                    ActivityLog, ApplicationsDialog, VersionTimeline, RequiredStar, rich-editor/ (+ css)
        master-data/                catalog store, mandatory rules, wilayah matching, MasterSelect, MasterItemDialog
  backend/
    src/
      main.ts                       bootstrap: helmet, compression, CORS allowlist, trust proxy, body parsers
      app.module.ts                 imports every domain module; registers the global guards/interceptor/filter
      config/load-env.ts            loads apps/backend/.env
      core/                         shared by every module
        http/                       guards (origin, session, write validation), result interceptor, problem filter,
                                    body parsers, @ApiReq() / @Public() decorators
        db/                         connection pool, one/many/exec/tx helpers, audit context, setup (migrations)
        domain/                     Problem/ensure + business rules (stakeholders, financials, installment)
        storage.ts, ready.ts        file storage (disk or NAS); database readiness check
      modules/                      grouped by app; one folder per domain: <name>.module.ts, <name>.controller.ts, *.repository.ts
        users/                      the Apps Hub side
          auth/                     /api/auth/* (login, logout, password, heartbeat), /auth/me, sessions/JWT
          portal/                   Apps Hub gallery, page access
          users/                    /um/* user management (ManageSystemGuard)
        crm/                        the CRM app
          customers/  applications/ customer directory; application intake, page saves, workflow, checklist
          preanalysis/              Pre-Analysis form, freeze, comparison with the signed document
          fap/                      FAP OCR comparison, approval, immutable submission archive; comparison-state.ts;
                                    legal/ (legal draft and deed approval); identity-documents/ (KTP / NPWP / passport / KITAS)
          documents/                uploads, signed file links, document desk, /documents/* files
          freeze/  approvals/       application snapshots; approval steps
          workflows/  master-approvals/  master-data/  activity/  ocr/ (incl. python/ OCR service)
                                    workflow editor; master approvals; master catalog, mandatory rules, wilayah lookup;
                                    activity feed and notifications; Python OCR worker client & service
        system/  client-logs/       health checks; browser log intake (neither users nor CRM)
    db/                             1-schema.sql (all DDL), 2-seed.sql (reference data and default workflow),
                                    3-CRM_Liugong_Database.xlsx (design workbook), PREANALYSIS.xlsx (Pre-Analysis design)
    test/                           *.test.ts (node --test); _e2e, _sum, _fixture are tools for the Pre-Analysis comparison
    scripts/                        create-user.ts, dev/ (mint-session, check-password, check-form-fields)
packages/
  shared/src/                       one file per topic, all re-exported by index.ts:
                                    address (street address hints), age and experience (date to years and months),
                                    approval-labels (how an approver is named), authorities (authority catalog and CrmAuthorityName),
                                    codes (the one code standard), deed-workflow (deed approval states), document-file-types
                                    (allowed file types, MIME and extension tables), fap-template (FAP terms columns),
                                    fields (field definitions), form-rules (mandatory rules meet the forms),
                                    input-validation (shared input rules), master-catalog (master data types),
                                    screens (form to screen map), stored-documents (file URL helper), globals.d.ts (type shim)
```

Rules:

- The frontend talks only to the backend (`/api`, `/documents`). It never knows the OCR service or the database.
- `packages/shared` has no React, NestJS or Node APIs. If both sides need a type, a rule or a constant, it goes there,
  then `pnpm build` catches every place that no longer matches.
- Naming: React components are `PascalCase.tsx` (pages end in `Page.tsx`); hooks are `useX.ts` in camelCase (the one exception
  to kebab-case); everything else is `kebab-case.ts`.
- One domain = one folder on both sides, inside its app group (`apps/backend/src/modules/<users|crm>/<domain>`,
  `apps/frontend/src/modules/<users|crm>/<domain>`). Code
  used by several modules goes to `shared/` (frontend) or `core/` (backend), never the other way round.

Frontend routes (`App.tsx`): `/login`, `/gallery`, `/user-management`, and under `/crm-dashboard`: `applications` (`new`, `:id`), `document-desk`,
`customers` (`:customerKey`), `master-data` (`:category`, `:category/:level`), `workflows` (`:workflowId`; `workflow-pipeline` redirects to it), `notifications`,
`activity`, `inbox`. Every route sits behind the session guard (`RequireSession`); a CRM page also checks its own view authority (`AccessGate`).

## Request flow

1. The browser loads the Vite app. `RequireSession` (`lib/session.tsx`) calls `GET /api/v1/auth/me` and sends signed-out
   users to `/login?next=…`.
2. The browser calls `/api/v1/...` on its own origin; Vite (dev) or the reverse proxy (production) forwards it to NestJS.
3. Express middleware parses JSON, form posts and multipart uploads (max 20 MB; malformed JSON → 400).
4. Global guards run in order: `OriginGuard` (writes from another origin → 403), `SessionGuard` (valid session unless the
   route is `@Public()`), `WriteValidationGuard` (shared input rules from `@liugong/shared` → 422). Module guards follow,
   e.g. `ManageSystemGuard` on `/um/*`.
5. The domain controller runs. `ApiResultInterceptor` binds the audit actor to the MySQL connection (triggers fill
   `created_by` / `updated_by`), sets `Cache-Control: no-store` and sends the returned value as JSON (status 200 unless the
   handler sets another one).
6. Every answer has one JSON shape, built only in `core/http/problem.ts`: success `{status:'success', statusCode, data, timestamp}`, error
   `{status:'error', statusCode, code, message, data?, timestamp}` (`data` = `{errors}` or `{missing}`; every `code` is in `packages/shared/src/error-codes.ts`). `ProblemFilter` maps errors without stack traces; a missing or
   expired session answers 401 with a session `code` (NO_SESSION, SESSION_EXPIRED, SESSION_IDLE ...) and clears the cookie. The frontend reads
   it only in `shared/lib/api.ts`.

Adding an endpoint: put a method on the domain's controller (`@Get('applications/:id/x')`, parameters
`@ApiReq() req, @Res() res`), return the result, and keep data access in that module's `*.repository.ts`. A new domain
gets its own folder with `<name>.module.ts` and is added to `AppModule.imports`. Two developers working on different
domains therefore touch different folders.

Roles come from `users_user_app_roles` (application 2 = CRM). `AccessGate` and the navigation hide pages the user has no
authority for; the API enforces roles independently (for example every `/um/*` route needs `manage_system`).

## Security

| Concern | How it is handled |
| --- | --- |
| Secrets | Only in `apps/backend/.env` (git-ignored). The frontend has no secrets; `apps/frontend/.env` is read by `vite.config.ts` only. |
| Sessions | JWT in cookie `los_session` (`HttpOnly; SameSite=Lax`, `Secure` on HTTPS) plus a `users_session_logs` row; the token is never in a response body. |
| CSRF | Writes with a foreign `Origin` are rejected (403). |
| CORS | Off by default (same origin through the proxy). Extra origins go in `CORS_ORIGINS`. |
| Brute force | 10 failed logins per IP lock login for 15 minutes. |
| Headers | helmet (HSTS, nosniff, frame options, referrer policy), no `X-Powered-By`, API responses `Cache-Control: no-store`. |
| Files | `/documents/*` needs a session and is confined to the storage folder (path traversal returns 404). |
| Proxy | `TRUST_PROXY` (default `loopback`) decides which `X-Forwarded-*` headers are trusted. |

## Database

The database is `crm_liugong` (MySQL 8). The design source is `apps/backend/db/1-schema.sql` (tables), `apps/backend/db/2-seed.sql`
(seed data and the default workflow) and `apps/backend/db/3-CRM_Liugong_Database.xlsx` (design workbook); they are kept equal to the
live database. The Pre-Analysis design is in `apps/backend/db/PREANALYSIS.xlsx`. The backend does not create or alter tables; the
schema and seed files own them.

Two table groups share the database. CRM tables use the prefix `crm_` (for example `crm_applications`, `crm_master_branches`); their
names come from one place, `apps/backend/src/core/db/crm-tables.ts` (`CRM.masterBranches` gives `crm_master_branches` with the
`CRM_PREFIX` from `.env`, default `crm_`). Users and auth tables use the prefix `users_` (`users_users`, `users_roles`,
`users_session_logs`, ...), named in `core/db/user-tables.ts` (`USER_MANAGEMENT` in `.env`, default `users_`). A file uses either CRM
tables or users tables, never both: `modules/users/*` never touches `crm_` tables.

Pre-Analysis data is normalized into `crm_preanalysis_*` tables (form, projects, signatories, competitors, ...) with a frozen copy in
`crm_frozen_preanalysis_*` for a submitted application (the header `crm_frozen_preanalysis_forms` and its child tables).

The signed Pre-Analysis document comparison uses:

| Table | What it holds |
| --- | --- |
| `crm_preanalysis_document_ocr_comparisons` | One row per signed file (`document_file_id` is unique): status (PENDING, MATCHED, HAS_DIFFERENCES, APPROVED), `not_read_count`, remarks, review time and user |
| `crm_preanalysis_document_ocr_discrepancies` | The rows of that comparison (section, field, system value, document value, similarity, detail MISSING / EXTRA / NOT_READ, resolution OPEN / NOTED / ACCEPTED_SYSTEM) |
| `crm_frozen_preanalysis_ocr_discrepancies` | Copy of the differences taken at a freeze (SUBMITTED, APPROVED, REJECTED), so an archived version keeps what was found then |
| `crm_frozen_preanalysis_*` (the other child tables) | The form as frozen at upload (UPLOADED freeze), submit and decision |

The frozen tables and the archive are immutable: the archive routes answer 403 to PUT, POST, PATCH and DELETE.

Pre-Analysis API (all under `/api/v1/applications/:id/`): `pre-analysis-document/upload` (the only way to store the signed file; the checklist
upload of this document answers 422; a scanned file is checked on page 1 only before it is stored, then read whole in the background, a
digital PDF is read whole at once), `pre-analysis-comparison` (GET the comparison of the current file, or of `?fileId=`; while the server reads it
the answer has `status: 'processing'`), `pre-analysis-comparison/run` (POST: scan again; an earlier file cannot be scanned again),
`pre-analysis-comparison/remarks` (POST), `pre-analysis-document/submit` (POST: used when the workflow has no approval section for the document),
`pre-analysis-archive` and `pre-analysis-archive/:archiveId` (GET only). The comparison thresholds are constants in
`modules/crm/preanalysis/comparison/pa-diff.ts` (decided 2026-12-05, provisional): free text matches from similarity 0.90 when its numbers are equal
(`RICH_SIMILARITY`), a piece read below confidence 0.60 is "Not read" (`NOT_READ_CONFIDENCE`), text of up to 40 letters, dates, numbers and ticks
must be exact (`SHORT_FIELD_LETTERS`). Submitting and approving it follows `COMPARISON_PROFILES` in `packages/shared`, shared with the FAP.

Each CRM module becomes Nest providers when it moves: repositories are `@Injectable` classes that receive
`CrmDatabase` (`core/db/crm-database.ts`, a global provider around the pool) and are injected into the module's
service / controller. `modules/crm/master-data` is the reference: `MasterDataService` plus one repository per master group.

## Sessions

`authenticate()` verifies the JWT, the `users_users` row (active, not force-logged-out) and the `users_session_logs` row (not ended,
inside the lifetime and inactivity limits; unlimited for admins). A successful check is cached for 15 seconds per
session; every User Management write clears the cache, so force-logout and role changes apply on the next request.

Limits (minutes, in `core/http/session-port.ts` and `modules/users/auth/session.ts`):

| Key | Default in code | Notes |
| --- | --- | --- |
| `SESSION_INACTIVITY_MINUTES` | 15 | idle logout; a user can have their own value, `0` = none; admins have none unless set |
| `SESSION_MAX_LIFETIME_MINUTES` | 480 | total length of a session with an idle logout; the code never goes below 60. `.env.example` sets 120 |
| `SESSION_ABSOLUTE_MINUTES` | 720 | total length of a session without idle logout; minimum 60 |
| `SESSION_LOG_KEEP_DAYS` | 30 | days a session row stays in the session log after its last activity |

The browser has no idle timer: an expired session shows on the next request (the login screen gets a reason code such as `expired` or `idle`).

`Secure` is added only for HTTPS requests (or `COOKIE_SECURE=true`); otherwise browsers drop the cookie on plain-HTTP
office addresses.

## OCR

`ocr_worker.py` keeps the models loaded and answers one JSON line per request. `apps/backend/src/modules/crm/ocr/ocr-worker.service.ts` starts it
on demand (and `POST /api/v1/ocr/warmup` loads it in the background when the CRM opens), queues requests, and restarts it
after a crash or timeout. A warm scan of a single document takes 0.2–3 s; the first one after a restart waits for the model load. A scanned
Pre-Analysis PDF is read page by page and takes about 8 to 13 s a page on a CPU (a 5 page scan 40 to 85 s depending on the machine load).

OCR settings in `.env`: `OCR_WORKERS` (processes that read at the same time, about 150 MB each; a Pre-Analysis scan needs more while a page is
rendered), `OCR_MAX_QUEUE` (requests allowed to wait), `OCR_THREADS` (CPU threads per process), `OCR_DEVICE` (auto, cuda, dml, cpu),
`OCR_MAX_PAGES` and `OCR_MAX_PIXELS` (limits, checked on every page before it is rendered), `PYTHON_PATH`, `OCR_DIR`, `TESSDATA_PREFIX`,
`TESSERACT_CMD`.

```
apps/backend/src/modules/crm/ocr/python/
  ocr_service.py        process_document(): PDF/image reading, fallbacks, document type detection
  ocr_worker.py         long-lived process used by the backend
  ocr_cli.py            one-shot: python ocr_cli.py <file> [type]
  limits.py             page and pixel limits (OCR_MAX_PAGES, OCR_MAX_PIXELS) and scrub_paths (removes server folders, also with
                        spaces, from an error text before it leaves the worker)
  tests_caps.py         python tests_caps.py: checks the limits and scrub_paths
  extractors/           one extractor per document type (KTP, NPWP, NIB, KITAS, passport, FAP form and cells) and preanalysis.py
                        (the signed Pre-Analysis reader, doc type `preanalysis`: 20 MB and 30 page limits; a text layer is used when the PDF
                        has one, otherwise each page is rendered at 220 dpi, turned upright and read one page at a time)
  templates/            FAP master pages and the region map
  app/                  schemas and services (ocr_engine, preprocessor)
  tessdata/             Tesseract language data (git-ignored, exported as TESSDATA_PREFIX)
```

The backend looks for the service in `./src/modules/crm/ocr/python` relative to `apps/backend` (`OCR_DIR` overrides it). OCR output is a
suggestion: names and dates need to be checked by a person.

## Deployment

- Other `.env` keys (see `apps/backend/.env.example`): `API_PORT` (3001), `DB_PORT` (3306), `STORAGE_TEMP` (scans that OCR read; clean it by hand),
  `LOG_DIR` and `FRONTEND_LOG_DIR` (daily log files, never deleted by the app), `LOG_SLOW_MS` (a slower request is logged as WARN),
  `LOG_QUIET_PATHS`, `LOG_STACK_LINES`, `SESSION_LOG_KEEP_DAYS`.
- Frontend: `pnpm build`, then serve `apps/frontend/dist/` as static files. Send every unknown path to `index.html`
  (client-side routing) and proxy `/api` and `/documents` to the backend. Files under `assets/` have content hashes and
  can be cached for a year.
- Backend: `pnpm build`, then `node apps/backend/dist/main.js` from `apps/backend` with its `.env`. Set `JWT_SECRET`
  (32+ characters, required unless `NODE_ENV=development`) and `TRUST_PROXY` for the reverse proxy.
- OCR: the Python virtual environment must exist inside `apps/backend/src/modules/crm/ocr/python/.venv` or `PYTHON_PATH` must point to one.

## Performance notes

- Every page is its own chunk; heavy screens (Pre-Analysis, OCR modal, FAP preview, activity) load on demand, and
  tesseract.js only loads when a scan runs. React and TinyMCE are separate vendor chunks.
- `/api/v1/master-data` (about 15 MB of JSON, 3 MB gzip) is revalidated with an ETag, so repeat visits cost a 304.
- Identical GET requests made within 1.5 s share one network call (`apps/frontend/src/shared/lib/api.ts`).
- Stored documents are only served to signed-in users and cached privately for 5 minutes.

## Testing

Run `pnpm test` (CI runs it too, see `.github/workflows/ci.yml`). Frontend unit tests (region matching) run with the backend's tsx:
`cd apps/backend && npx tsx --test ../frontend/test/wilayah.test.ts`. OCR limits: `apps/backend/src/modules/crm/ocr/python/.venv/Scripts/python.exe apps/backend/src/modules/crm/ocr/python/tests_caps.py`. `apps/backend/scripts/dev/mint-session.ts <username>` prints a session cookie for manual API checks with curl.

## Known gaps

- Big screens keep their state in one hook per screen (`use*` in `hooks/`, 300–900 lines) shared with their sections
  through a React context; parts of those hooks call each other before declaration and can only be split further by hand.
- `GET /api/v1/master-data` sends about 15 MB per first load; it should be split or loaded lazily.
- OCR with `doc_type=auto` misdetects KTP/NPWP and fails on the NIB PDF; the UI always sends an explicit type.
- Web-push notifications of the old portal are not ported.
- CRM modules not yet moved to crm_liugong still contain old `CREATE TABLE` / `ALTER` helpers; nothing runs them any more
  and each is removed when its module moves.
