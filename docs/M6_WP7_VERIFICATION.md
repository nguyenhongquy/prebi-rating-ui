# M6 WP7 Synthetic Verification — Stages A–C

**Status:** Interim evidence for independent review. WP7/M6 remain pending independent review and human acceptance. Stage D was not run.

## Scope and safety

Executed the authorized Stage A–C synthetic verification from WP7 issue [#26](https://github.com/nguyenhongquy/prebi-rating-ui/issues/26), against the parent requirements in [#14](https://github.com/nguyenhongquy/prebi-rating-ui/issues/14). This report maps the V01–V15 checks in issue #26 to the parent FR-01–08, AC-01–06, TC1–TC3 and operational safeguards where applicable.

Only generated synthetic reflections, a synthetic pairwise example, and mocked generation responses were used. The loopback backend replaced both analytics and G1 provider services with deterministic synthetic implementations. Provider credentials and tracing configuration were unset/disabled. No real research data, provider calls, external tracing, public backend, remote deployment, M7 implementation, merge, or issue closure occurred.

## Revisions and environment

| Component | Revision and state |
|---|---|
| Frontend accepted baseline | `52870690977f0df8d46fcaf320aa1f74200b9f67` on `copilot/g11-implement-multi-session-persistence`; matched `origin` at the last check. No frontend source changes were made. |
| Backend pinned baseline | `3ae646fc83242bbdc03c28679112d8751fff3ed6` (`m3-public-pilot` WP2 revision). |
| Backend correction | `5318316482c4861be4746ce28545746cc21eda65`; reachable from `origin/m3-public-pilot`. The observed remote branch head was `4e4a3a32786b2b5a64ec8229acc28942fdc981e5`. |
| Report | This report is a frontend documentation deliverable. The pre-existing untracked `docs/user-guide/` directory was left untouched. |

Environment: macOS on Apple Silicon; Node `v26.13.1`, Python `3.14.7`, uv `0.13.9`; VS Code-integrated Chromium `150.0.7871.250` / Electron `43.8.9`. Synthetic backend listened only on `127.0.0.1:18765`; Vite used isolated origins `127.0.0.1:23175` and `127.0.0.1:23176`, with `PREBI_G1_BACKEND_URL=http://127.0.0.1:18765`. The second origin was verified empty before workspace restore.

## Verification matrix

Status definitions: **Passed** means executed evidence supports the check; **Blocked** means a required portion remains unverified; **Not Run** means no execution is claimed.

| Check | Status | Evidence and authoritative reference |
|---|---|---|
| V01 — Complete regressions and builds | **Passed** | Frontend `npm test`: 309 passed, 0 failed. `npm run build`: TypeScript check and Vite production build passed. Pinned backend pytest suite: 156 passed; `uv build` passed. The corrected backend suite also passed 156 tests and built successfully. |
| V02 — Contracts, parity, historical compatibility | **Passed** | Frontend research-contract, Python parity, analytics API, and historical questionnaire tests passed as part of the full suite. Backend contract and API suites passed at both pinned and corrected revisions. Browser restore preserved the exported session structures exactly (V13). |
| V03 — API, provenance, and operational safeguards | **Passed** | Synthetic requests through Vite reached `/api/g1.1/analytics` without path rewriting and forwarded `X-PReBi-Backend-Commit: 5318316482c4861be4746ce28545746cc21eda65`. The unchanged G1 and generic `/api` fallback behavior is covered by `tests/viteProxy.test.mjs`; a browser G1 request also completed against the mock. Credential and tracing variables were absent/disabled. |
| V04 — Individual generation and consent | **Passed** | On the actual app, consent was required before dispatch. Individual synthetic analytics completed and the IndexedDB snapshot recorded the backend provenance and lifecycle events. |
| V05 — Batch generation, pause/resume, failure | **Passed** | Three-item synthetic batch R004–R006: withdrew consent while delayed R004 was active; its outcome persisted and R005/R006 remained waiting. After consent and explicit resume, R005 completed in order and R006 received a controlled one-shot provider failure. R006 then required its explicit per-session retry, which used a new attempt ID and succeeded. |
| V06 — Annotation correction | **Passed** | Applied a synthetic classification correction to R006 and verified its persisted working artifact and edit history. A later synthetic uncertainty correction was also persisted and included in workspace export. |
| V07 — Unicode integrity | **Passed** | R007 included CRLF, repeated whitespace, tab, combining mark, supplementary emoji, ZWJ family emoji, leading/trailing whitespace and newline. Stored text, request body, backend artifact and segment text matched exactly; code-point offsets ended at 65. The textarea display normalized CRLF, but the persisted and transmitted values remained exact. |
| V08 — Evaluation and final decisions | **Passed** | R007 was confirmed with ratings, general comment and retained uncertainty; persisted as `analytics_confirmed` with questionnaire v1.1.0. R006 was rejected with a nonblank general comment; the comment was not duplicated into a rejection explanation. Terminal stages, evaluations and lifecycle events were inspected in IndexedDB. |
| V09 — Persistence failure, exact retry, emergency export | **Passed** | Injected a one-shot `QuotaExceededError` by intercepting the target session's IndexedDB `put` (restored the original method before throwing; no recursive injection). The durable snapshot remained at revision 4 while the in-memory applied snapshot advanced to revision 5. Emergency export contained revision 5 and the new classification; explicit retry persisted that exact revision and classification, cleared retry controls, and returned the workspace to saved. Production-path retry/flush cases also pass in `tests/g11Workspace.test.mjs`. |
| V10 — Restart/interrupted request recovery | **Passed** | Reloaded during R010's delayed request. The stored attempt recovered as `interrupted`, with one `analytics_requested` and one `analytics_interrupted` lifecycle event, no analytics outcome, and exactly one observed POST. No second dispatch occurred during the following five seconds or on recovery. |
| V11 — Ownership and asynchronous selection | **Passed** | A real second tab on the same origin was read-only under Web Locks while the owner tab remained editable. During R009's delayed active request, selected R001; after R009 completed, R001 remained selected and displayed its own snapshot while R009's success was independently persisted. |
| V12 — Historical migration and rollback | **Passed** | Production-path tests in `tests/g11Workspace.test.mjs` cover atomic historical migration, migration before recovery, invalid historical data leaving storage unchanged, transaction rollback, and releasing the workspace lock during pending migration. Full frontend suite passed. |
| V13 — Export and fresh-workspace restore | **Passed** | Exported the actual seven-session workspace (schema 1.1.0; 32,774 bytes). A separate origin had zero IndexedDB keys before initialization and zero session keys after creating only the empty workspace shell. Restored through the production UI and compared stable serialized session objects: 7/7 exact matches, including revisions, artifacts, provenance, histories, evaluations and terminal decisions. |
| V14 — Accessibility and responsive layout | **Blocked** | Responsive measurements at 390, 680 and 1,440 CSS px showed no horizontal document overflow. A 15,000-code-point segment wrapped (`pre-wrap`, `overflow-wrap:anywhere`). Split and merge draft actions were activated/applied with Enter; the final-decision dialog kept focus within its controls. Keyboard-only classification selection and focus restoration after dialog close were not conclusively verified. A Chromium keyboard attempt did not change the native classification select; its unchanged draft was discarded. This is incomplete evidence, not a confirmed application defect. |
| V15 — Existing workflow compatibility | **Passed** | Actual browser smoke scenarios covered preparation, G1 generation against the synthetic service, the lecturer synthetic demo (score, mocked G1/G2 generation, preference and draft), and the expert pairwise workflow (synthetic example, first reflection's reference scores, three release decisions and three pairwise decisions). Preparation and G1.1 flows also ran in the integrated scenarios. Lecturer API mode and the separate feedback-review route were not exercised. |

### Stage A — Commands and outcomes

- Frontend: `npm test` — **309 passed, 0 failed**.
- Frontend: `npm run build` — passed (TypeScript and production build). Existing Vite chunk-size warning remains: main JS about 521.13 kB and PDF worker about 1,271.91 kB.
- Pinned backend: `cd /tmp/prebi-g1-backend-wp7-3ae646f && PYTHONPATH=/tmp/prebi-g1-backend-wp7-3ae646f/src /Users/quynguyen/Documents/CodingProjects/prebi-g1-backend/.venv/bin/python -m pytest -q --tb=short` — **156 passed**.
- Corrected backend: `cd /tmp/prebi-g1-backend-wp7-corrected && PYTHONPATH=/tmp/prebi-g1-backend-wp7-corrected/src /Users/quynguyen/Documents/CodingProjects/prebi-g1-backend/.venv/bin/python -m pytest -q --tb=short` — **156 passed**.
- Backend package build in both worktrees: `uv build` — passed.
- No dependencies or tooling were installed for verification.

### Defect and corrective commit

**Finding:** Backend provenance lookup failed for a source file nested beneath the repository root.

- **Reproduction:** At pinned backend revision `3ae646fc83242bbdc03c28679112d8751fff3ed6`, call `get_backend_commit()` for the nested backend module. Git pathspec operations were issued from the source directory while given repository-root-relative paths, so the provenance lookup could fail.
- **Requirement / severity:** WP7 V02–V03; provenance traceability. **Moderate** operational/verification defect; no research artifact was changed.
- **Correction:** Commit `5318316482c4861be4746ce28545746cc21eda65` runs the pathspec operations from the discovered repository root and adds a nested `src/prebi_g1/` regression fixture. Corrected runtime returned the correction SHA; full backend suite and package build passed.

## Stage B — Integrated synthetic browser observations

- Began in the existing preparation workflow. Generated synthetic single-page PDFs, prepared nonsequential labels R001/R003, deferred R002, then prepared R002 separately. Inspected the prepared artifacts and imported them into G1.1.
- Consent prevented generation before opt-in. Individual generation completed through the configured loopback proxy.
- For the R004–R006 batch, R004 used a controlled four-second delay. Consent withdrawal did not consume R005 or R006. Explicit re-consent/resume processed waiting items in order. The controlled R006 provider failure remained explicit; the queue's resume did not re-dispatch it automatically, and a per-session explicit retry succeeded with a new attempt ID.
- A synthetic correction to R006 persisted as a working artifact with one history entry.
- R007 verified exact whitespace and Unicode transport/storage. An initial correction attempt was correctly rejected until its required scope-uncertainty explanation was supplied; the corrected draft then applied.
- Confirm/reject artifacts were inspected directly in IndexedDB, not inferred from UI state alone.
- The Vite proxy preserved `/api/g1.1/analytics`, forwarded backend provenance, and kept existing G1/generic routing compatible. The G1 browser workflow completed with a fully synthetic G1 response.

## Stage C — Reliability, recovery, and compatibility evidence

- Browser-level persistence injection failed exactly one session write. The failed durable revision remained unchanged; emergency export contained the latest applied snapshot; the explicit retry persisted that same snapshot without dispatching generation.
- R010 was reloaded during an active delayed request. Recovery recorded an interrupted outcome and did not resend it.
- The two-tab ownership check used actual browser tabs and Web Locks. The active-selection check changed selection during a delayed request and verified the intended selection after completion.
- Migration and rollback evidence comes from production-path automated workspace tests; no migration failure was observed in the browser.
- Fresh-workspace restoration was performed on a distinct, initially empty origin. The seven restored sessions exactly matched the actual exported sessions after stable key ordering.
- A 15,000-code-point synthetic segment (15,005 UTF-16 code units) generated with exact text and offset end 15,000. The split selector exposed 14,999 interior boundaries and became usable in about 234 ms; a midpoint split produced two 7,500-code-point parts with exact reconstruction. A keyboard-activated merge restored one exact 15,000-code-point segment and retained split/reclassification/merge history.
- Viewport checks at 390, 680 and 1,440 CSS px reported document widths 375, 665 and 1,425 px respectively (no horizontal overflow). Long segment `pre` elements fit their client width.
- Actual browser smoke coverage included G1, preparation, lecturer synthetic demo and one complete expert pairwise case. No real-provider path was enabled.

## Limitations and remaining blockers

1. **V14 is blocked:** keyboard-only classification value selection and focus restoration after dialog close need a deterministic browser check. Responsive wrapping, Enter activation for split/merge and focus containment were observed, but do not satisfy the missing V14 portions.
2. Lecturer API mode was intentionally not exercised because a real backend could invoke a provider. The default lecturer demo explicitly states it uses no API or provider.
3. The separate feedback-review route was not browser-tested; its existing automated contract/session tests passed as part of `npm test`.
4. No Stage D real-provider smoke test was executed. WP7/M6 remain pending independent review and human acceptance.

## Stage D proposal — not authorized or executed

Only after separate explicit human authorization, use one short synthetic reflection with no names or identifiers, for example: “Synthetic smoke-test reflection: Two learners had difficulty with a group task. Next time I will ask each group to restate the instructions.”

- **Provider/model:** Google Gemini, backend default `gemini-3.5-flash-lite`.
- **Request bound:** at most one frontend POST to `/api/g1.1/analytics`; do not run batch or retries from the frontend.
- **Backend retry exposure:** allow the configured backend retry behavior, up to three provider attempts for that single submitted request; report the attempt count and stop afterward.
- **Tracing:** disabled (`G1_ENABLE_TRACING=false`; tracing credentials and exporters unset).
- **Data/output:** synthetic text only; inspect the returned artifact and provenance locally; no external tracing or deployment.

This is a proposal only. Do not execute without separate authorization.
