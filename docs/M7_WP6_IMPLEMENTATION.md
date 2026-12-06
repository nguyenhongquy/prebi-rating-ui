# M7 WP6 - Paired feedback generation

## Status and baseline

- Repository: `nguyenhongquy/prebi-rating-ui`
- Branch: `m5-uat-improvements`
- WP6 issue: [#33](https://github.com/nguyenhongquy/prebi-rating-ui/issues/33)
- Approved Gate A: [issue comment](https://github.com/nguyenhongquy/prebi-rating-ui/issues/33#issuecomment-7457817297)
- Frontend baseline: `89c3e077e9cc9166f34eb3ace55eb300cbf6489c`
- Backend reference: `52b9a55704a9f9219ab262f99f92012093c9d80f`
- Implementation is limited to the approved frontend scope. No backend, M8, or M9 changes were made.

## Requirement traceability

| Requirements | Implementation and evidence |
| --- | --- |
| R01-R05, R30, R32; AC01-03, AC12-13 | `src/G11Workbench.tsx` adds the shared Analytik/Rückmeldungen switch, independent temporary selections and filters, eligibility-based controls, visible disabled reasons, and existing consent, ownership, correction, and finalization guards. It calls the existing paired coordinator rather than duplicating request validation. |
| R06-R11; AC04-06 | `src/G11Workbench.tsx` adds eligible select-all/deselect-all, selection counts independent of filtering, sequential batch actions, progress reporting, and task-switch blocking during preparation or an active/retained workspace generation lease. |
| R12-R17, R23; AC05-07, AC12 | `src/feedbackGenerationPresentation.ts` presents pair state separately from condition status, current-attempt identity, persistence, safe failure guidance, and batch outcomes. `src/feedbackGeneration.ts` carries selected reflection IDs into that summary. |
| R18-R24; AC08-09, AC11-12 | Individual start, batch start, missing-condition retry, pause/resume, exact-save retry, and recovery continue through `PairedFeedbackGenerationCoordinator`, `SharedGenerationQueueCoordinator`, and `G11Workspace`. No lifecycle or persistence schema was added. Existing coordinator and workspace tests remain in the full suite. |
| R25-R29; AC10-11 | Readiness uses the persisted session, saved persistence state, feedback-review stage, and the existing pair comparator. Complete noncomparable pairs stay preserved and unavailable for retry. Paired candidate content is not routed through the historical draft/original display. |
| R31, R33-R34; AC12-13 | Existing analytics review/correction/evaluation, workspace identity and recovery behavior remain in the shared workbench. No new pedagogical stage, readiness flag, queue schema, or dependency was introduced. |
| R35-R36; AC14, V26 | `tests/feedbackGenerationPresentation.test.mjs` adds four deterministic presentation cases and is registered with its compiled module in `tests/run.mjs`. |
| R37-R39; AC14-15 | Automated verification and this report are recorded below. Browser B01-B06 could not be executed under the required isolation, so this handoff stops before independent review and Gate B. |

### New focused tests

- Partial success reports one durable original, the failed condition, current attempt, and safe retry guidance without exposing reflection content.
- A comparable in-memory pair is not ready until both originals are durable.
- A complete noncomparable pair remains preserved; historical single-generation and legacy formats remain distinct.
- Batch summaries separate selected reflections, missing condition tasks, persisted terminal outcomes, durable originals, comparable pairs, and exclusions.

These are deterministic presentation tests, not React/browser interaction tests. They do not substitute for B01-B06.

## Verification

| Command | Result |
| --- | --- |
| Phase 0 baseline `npm test` | Passed: 377 tests. |
| Phase 0 baseline `npm run build` | Passed. |
| Phase 0 baseline `git diff --check` | Passed. |
| Final `npm test` | Passed: 381 tests, 0 failures (four added). |
| Final `npm run build` | Passed. Vite retains its non-failing warning for chunks above 500 kB. |
| Final `git diff --check` | Passed. |

## Isolated browser verification blocker

Gate A requires production `dist` on a loopback-only static server, no listener at the backend/proxy target, a fresh context with service workers blocked, context-wide interception before navigation, and fail-closed handling of APIs, external requests, and WebSockets.

- `PREBI_G1_BACKEND_URL` was unset; the configured backend target was `127.0.0.1:8000`. No listeners were present on ports 8000 or 5174. The production build server responded on loopback port 4174.
- A fresh Playwright context was created with `serviceWorkers: 'block'`; context-wide request and WebSocket routing were registered before creating its page.
- `browserContext.newPage()` failed before navigation with `Protocol error (Target.createTarget): Sandboxed browser views must use their owning agent session storage affinity`.
- The integrated runner did not expose a browser version, and a usable local Playwright browser was not available. No existing-context or live-backend fallback was attempted.
- Therefore B01 individual consent/pair; B02 mixed batch/partial/pause/resume; B03 missing-only retry/reload; B04 pending/outcome save failures and exact recovery; B05 noncomparable/historical/pre-review safeguards; and B06 M6 navigation, keyboard, and narrow-screen checks remain unverified.
- No application API request, provider call, or WebSocket was made. The temporary server and synthetic fixture were removed.

This is an environment verification limitation, not a passed browser result. Do not treat this implementation report as Gate B approval.

## Changed files

- `src/G11Workbench.tsx`
- `src/G11Workbench.css`
- `src/feedbackGeneration.ts`
- `src/feedbackGenerationPresentation.ts`
- `tests/feedbackGenerationPresentation.test.mjs`
- `tests/run.mjs`
- `docs/M7_WP6_IMPLEMENTATION.md`

Independent review of the diff and remaining isolated browser checks are required before human Gate B.

## CORR-01 — authorized targeted corrections

CORR-01 was approved in [FE #33 correction comment](https://github.com/nguyenhongquy/prebi-rating-ui/issues/33#issuecomment-7459363858), with Gate A remaining authoritative. Phase 0 verified a clean `m5-uat-improvements` branch at frontend commit `7752b13ead5fb7135912419ea37c7b4274ea89c3`; the frontend remote matched it, and backend `m7-feedback-generation` matched `52b9a55704a9f9219ab262f99f92012093c9d80f`. Pre-change `npm test` passed 381 tests; `npm run build` and `git diff --check` passed.

### Correction traceability

- **BD01 (R11–R17, AC05/07, V07/09):** `SharedGenerationQueueCoordinator` exposes read-only live-lease and remaining-task accessors. `PairedFeedbackGenerationCoordinator` forwards them; workbench queue labels and selected-queue guards now require a live feedback-owned lease and remaining work for that reflection. Skipped exclusions and stale progress fall back to the authoritative pair/persistence presentation. Historical outcomes remain separate, and current-attempt attribution still matches attempt IDs.
- **BD02 (Q02/R29, AC07/12, V21):** historical legacy and single-generation presentations retain their distinct read-only status and viewer, but no longer render paired `0/2` counts in the overview row or selected detail.
- **BD03 (R08, AC04, V04):** the overview reports current feedback selection size separately from its eligible missing-condition task count. The count derives from current eligibility, remains filter-independent, updates on deselection and eligibility changes, and displays “being determined” while any selected eligibility is unknown. The last/current queue execution summary remains separate.
- **NB01:** attention filtering includes partial and noncomparable pairs. Eligibility and coordinator controls remain authoritative: partial pairs can retry only missing conditions; complete noncomparable pairs remain ineligible and cannot be regenerated.
- **NB02:** this section supersedes the earlier browser blocker report for the corrected scenarios. Earlier isolated B01–B06 evidence remains at [FE #33 browser verification comment](https://github.com/nguyenhongquy/prebi-rating-ui/issues/33#issuecomment-7459312750); COR-01 scenario evidence and limitations are recorded below and in the COR-01 follow-up report on FE #33.

### OBS01 — raw error detail assessment (not changed)

`feedbackProgress.message` is rendered by `src/G11Workbench.tsx`. `PairedFeedbackGenerationCoordinator.handleQueueError` copies an arbitrary thrown `Error.message`, and persistence-failure/recovery paths append `error.message` (`src/feedbackGeneration.ts`). Those paths can therefore expose local storage or runtime exception details. The provider API boundary is narrower: `src/feedbackApi.ts` catches transport/parse/validation errors and maps known status/category pairs to fixed messages; unsupported responses use a fixed safe message and do not render response bodies. The inspected request/error path provides no evidence that raw provider response bodies reach the progress message, but raw non-provider runtime/storage details remain a review concern. No sanitization change was authorized or made.

### OBS02 — refresh/persistence publication race assessment (not changed)

`createWorkspaceRefreshCoordinator.refresh` rejects stale snapshots before returning. However, `G11Workbench.refresh` then awaits another `workspace.current.list()` before publishing the selected session and other snapshot state, without rechecking freshness. A later selection/refresh can publish first and then be overwritten by the older request after that list read resolves. The workspace persistence callback also independently runs `workspace.current.list().then(setPersistedSessions)` without a freshness token, so a delayed callback read can replace newer persisted-session state. This is a source-level asynchronous interleaving assessment; it was not dynamically forced in the browser run. No refresh/persistence fix was authorized or made. Independent review should decide whether a generation/version guard is required.

### CORR-01 verification

| Check | Result |
| --- | --- |
| Pre-change `npm test` | Passed: 381 tests. |
| Pre-change `npm run build` / `git diff --check` | Passed. |
| Final `npm test` | Passed: 386 tests, 0 failures (five focused regressions added). |
| Final `npm run build` / `git diff --check` | Passed; the existing >500 kB Vite chunk warning remains non-failing. |
| Standalone browser | B02, B05, B06 and targeted BD01–BD03/NB01 checks passed below. |

Five focused tests cover feedback-owned remaining tasks and cleared ownership while another task holds the shared lease; active/waiting/paused/excluded/stale labels; historical count suppression and attention classification; current selected-task counts including unknown eligibility; and prevention of attributing an earlier failure to a new attempt.

The production build was served at `http://127.0.0.1:4181` with Python’s loopback-only static server. Standalone Playwright **1.65.1**, Chromium **159.0.8154.6**, Node **v26.13.1**, npm **11.20.0**, and Python **3.14.7** were used. `PREBI_G1_BACKEND_URL` was unset and ports 8000/5174 had no listeners. A fresh context blocked service workers; context-wide HTTP/WebSocket routing was installed before navigation. Only same-origin static GET/HEAD requests were allowed through, and the exact synthetic `POST /api/v2/feedback` calls were fulfilled; unexpected HTTP requests were aborted and WebSockets blocked. Ten schema-validated synthetic sessions were loaded. No provider/backend call was made.

```sh
npm install --prefix /tmp/wp6-corr01-playwright --no-save --ignore-scripts --offline playwright@1.65.1
python3 -m http.server 4181 --bind 127.0.0.1 --directory dist
node ./.corr01-standalone-browser-verify.mjs
npm test
npm run build
git diff --check
```

Scenario evidence:

- **B02 / BD01:** R004:G1 was held while pause was requested; no next dispatch occurred before release. Explicit resume completed the mixed run in exact order `R004:G1`, `R004:G1.1`, `R005:G1`, `R005:G1.1`. R005:G1.1 received the deliberately synthetic invalid-feedback response and remained partial; completed/partial rows showed no stale waiting or paused label. Live, waiting, retained-pause, excluded-task, and stale-queue labels were covered by deterministic unit assertions. The excluded-task edge was not forced as a browser interaction.
- **BD03:** current-selection missing-condition counts were 5 for 2+2+1 eligible conditions, remained 5 after filtering, changed to 3 after deselecting an eligible reflection, reached 0 for an empty selection, and updated after the prior queue completed. The previous execution summary remained independently visible as 2 selected reflections / 4 condition tasks.
- **B05 / BD02 / NB01:** partial and complete noncomparable pairs appeared under attention. Partial remained eligible for missing-only retry; noncomparable remained disabled with no retry action. Historical single-generation row and selected detail had no paired `0/2` denominator and retained the read-only historical viewer.
- **B06:** synthetic analytics correction left the original unchanged, restored focus to the affected heading, and survived reload. Keyboard task switching, previous/next navigation, and 375×812 responsive layout passed; document/body widths were 375/375.
- Isolation counters: 22 static requests, exactly four synthetic feedback calls with consent and the locked source/reference asserted, zero blocked/unexpected requests, zero WebSockets, zero page errors, and zero service workers. One console 502 resource message was expected from the deliberately injected synthetic invalid-feedback response.

The temporary browser harness, standalone Playwright install, and server were removed. The COR-01 correction is committed locally; it was not pushed. OBS01/OBS02 remain separate review observations. Gate B remains HOLD; stop here for independent review.
