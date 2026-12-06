# M7 WP6 - Paired feedback generation

## Status and baseline

- Repository: `nguyenhongquy/prebi-rating-ui`
- Branch: `m5-uat-improvements`
- WP6 issue: [#33](https://github.com/nguyenhongquy/prebi-rating-ui/issues/33)
- Approved Gate A: [issue comment](https://github.com/nguyenhongquy/prebi-rating-ui/issues/33#issuecomment-7457817297)
- Frontend baseline: `89c3e077e9cc9166f34eb3ace55eb300cbf6489c`
- CORR-02 Phase 0 baseline: `166123ddca9fdc3b79815ae3f0bde5efb383c347` (published CORR-01)
- Backend reference: `52b9a55704a9f9219ab262f99f92012093c9d80f`
- Implementation is limited to the approved frontend scope. No backend, M8, or M9 changes were made.
- CORR-02 evidence below supersedes the earlier browser blocker and OBS01/OBS02 assessments. Gate B remains on hold.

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
| R37-R39; AC14-15 | Automated verification, isolated B01-B06 evidence, and this report are recorded below. The initial integrated-browser blocker was later resolved using standalone Playwright; this handoff still stops before independent review and Gate B. |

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

## Initial integrated browser blocker (historical; superseded)

Gate A requires production `dist` on a loopback-only static server, no listener at the backend/proxy target, a fresh context with service workers blocked, context-wide interception before navigation, and fail-closed handling of APIs, external requests, and WebSockets.

- `PREBI_G1_BACKEND_URL` was unset; the configured backend target was `127.0.0.1:8000`. No listeners were present on ports 8000 or 5174. The production build server responded on loopback port 4174.
- A fresh Playwright context was created with `serviceWorkers: 'block'`; context-wide request and WebSocket routing were registered before creating its page.
- `browserContext.newPage()` failed before navigation with `Protocol error (Target.createTarget): Sandboxed browser views must use their owning agent session storage affinity`.
- The integrated runner did not expose a browser version, and a usable local Playwright browser was not available. No existing-context or live-backend fallback was attempted.
- Therefore B01 individual consent/pair; B02 mixed batch/partial/pause/resume; B03 missing-only retry/reload; B04 pending/outcome save failures and exact recovery; B05 noncomparable/historical/pre-review safeguards; and B06 M6 navigation, keyboard, and narrow-screen checks remain unverified.
- No application API request, provider call, or WebSocket was made. The temporary server and synthetic fixture were removed.

This recorded the initial integrated-runner limitation only. Standalone verification later passed for COR-01 and the final COR-02 candidate, as recorded below. It was not Gate B approval.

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

### OBS01 — raw error detail assessment (pre-CORR-02; resolved below)

`feedbackProgress.message` is rendered by `src/G11Workbench.tsx`. `PairedFeedbackGenerationCoordinator.handleQueueError` copied an arbitrary thrown `Error.message`, and persistence-failure/recovery paths appended `error.message` (`src/feedbackGeneration.ts`). Those paths could therefore expose local storage or runtime exception details. The provider API boundary was narrower: `src/feedbackApi.ts` maps known status/category pairs to fixed messages and does not render response bodies. No sanitization was authorized in CORR-01; BD04 below later authorized and resolved these feedback-generation sinks.

### OBS02 — refresh/persistence publication race assessment (pre-CORR-02; resolved below)

`createWorkspaceRefreshCoordinator.refresh` rejected stale snapshots before returning. However, `G11Workbench.refresh` then awaited another `workspace.current.list()` before publishing the selected session and other snapshot state, without rechecking freshness. The workspace persistence callback also independently published a list result without a freshness token. This was a source-level asynchronous interleaving assessment; it was not dynamically forced in the COR-01 browser run. No fix was authorized in COR-01; BD05 below later authorized and resolved the race with a coherent snapshot and deferred-read regressions.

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

The temporary browser harness, standalone Playwright install, and server were removed. At the time of this COR-01 report, its correction was committed locally but not pushed; CORR-02 Phase 0 later verified the published COR-01 baseline at `166123dd`. OBS01/OBS02 were resolved by the separately authorized CORR-02 changes below. Gate B remains HOLD.

## CORR-02 — authorized final targeted corrections

CORR-02 was approved in [FE #33 correction comment](https://github.com/nguyenhongquy/prebi-rating-ui/issues/33#issuecomment-7459708329); Gate A and CORR-01 remain authoritative. Phase 0 confirmed a clean `m5-uat-improvements` branch at published CORR-01 commit `166123ddca9fdc3b79815ae3f0bde5efb383c347`, matching `origin`; it descends from CORR-01 `7752b13ead5fb7135912419ea37c7b4274ea89c3`. Backend `m7-feedback-generation` remained at `52b9a55704a9f9219ab262f99f92012093c9d80f`. Baseline `npm test` passed 386 tests; `npm run build` and `git diff --check` passed.

### CORR-02 implementation traceability

- **BD04 (OBS01; R23, AC12, V25):** `feedbackGeneration.ts` now preserves only known `FeedbackApiError` guidance and explicitly controlled queue messages; arbitrary runtime/storage exceptions use a fixed actionable German message. Pending-save, outcome-save, retained-outcome, and resume failures no longer append exception details. Eligibility/preflight exceptions, workbench feedback actions, refresh, persistence retry, and export paths use safe feedback-facing messages. Backend API mappings and provider behavior are unchanged.
- **BD05 (OBS02; R25/R30-R33, AC10/13, V18/19/24):** `G11Workspace.listSnapshot()` returns applied and persisted sessions from one storage read. The existing refresh coordinator publishes that coherent snapshot only while current and now supports explicit invalidation. `G11Workbench.refresh` publishes selection, session, persistence, and durable-pair state without a second unguarded list read; its persistence callback uses the same guarded refresh. Selection, lock, initialization, import/export, and restore transitions invalidate in-flight reads. No new state library, queue lifecycle, schema, or readiness flag was added.
- **CORR-01 preserved:** BD01-BD03/NB01-NB02 remain intact. The earlier OBS01/OBS02 text above records the pre-CORR-02 findings only; both are resolved by BD04/BD05 and their deterministic regressions.

### Final automated verification

| Check | Result |
| --- | --- |
| Phase 0 `npm test` | Passed: 386 tests. |
| Phase 0 `npm run build` / `git diff --check` | Passed. |
| Final `npm test` | Passed: 390 tests, 0 failures. |
| Final `npm run build` | Passed; the existing non-failing >500 kB Vite chunk warning remains. |
| Final `git diff --check` | Passed. |

Four deterministic regressions were added: unexpected storage exceptions do not leak through queue progress/action errors; preflight exceptions produce a fixed eligibility reason; a delayed persisted read cannot overwrite a newer exact save/readiness snapshot; and explicit workspace-transition invalidation prevents stale publication. Existing pending/outcome save tests now also inject sentinels through exact-save and resume recovery and assert no duplicate dispatch.

### Isolated B01-B06 browser verification

The final production `dist` was served only at `http://127.0.0.1:4182` using `python3 -m http.server 4182 --bind 127.0.0.1 --directory dist`. A fresh standalone Playwright 1.65.1 context used installed Google Chrome 158.0.8127.108, `serviceWorkers: 'block'`, and context-wide HTTP/WebSocket routing registered before navigation and kept through context close. Only same-origin static GET/HEAD assets and the exact synthetic `POST /api/v2/feedback` endpoint were allowed. The backend URL was unset; ports 8000 and 5174 had no listeners. Ten schema-validated synthetic sessions were restored. All synthetic API requests asserted consent and exact equality with the session's locked reviewed-analytics source and confirmed reference. No real backend/provider call was possible or made.

| Scenario | Assertions and result |
| --- | --- |
| **B01 — individual pair and consent** | R006 dispatched exactly `G1`, then `G1.1`, using the exact locked source/reference; both originals became durable (2/2). No individual action was available before consent. For R010, consent was withdrawn during a held G1 request: its result was discarded, the queue paused, and G1.1 was not dispatched. |
| **B02 — mixed batch, pause/resume, partial retry** | Three selected reflections represented five missing condition tasks. The held first request did not advance until explicit resume; active task switching and a duplicate batch start were disabled. Exact order: `R002:G1.1`, `R004:G1`, `R004:G1.1`, `R005:G1`, `R005:G1.1`. R005:G1.1 received a synthetic `502 invalid_feedback` containing a sentinel; the sentinel did not appear in UI text. Retrying R005 dispatched only its missing G1.1. |
| **B03 — reload recovery and missing-only retry** | Imported pending R003:G1.1 became interrupted after reload with zero automatic dispatch. Explicit retry sent only G1.1; after durable pair completion, another reload caused no redispatch. |
| **B04 — exact-save recovery** | A one-shot IndexedDB `put` fault with a storage sentinel prevented pending-state dispatch; exact-save retry itself sent nothing, and explicit resume sent G1/G1.1 once. A second fault after successful R010:G1 retained the exact outcome; exact-save retry did not repeat G1, and explicit resume sent only G1.1. Neither storage sentinel appeared in UI text. |
| **B05 — pair/history/pre-review safeguards** | R007's complete noncomparable pair remained preserved without retry. R009 remained a distinct read-only historical single-generation record with no paired denominator or generation action. R008's unconfirmed analytics left feedback selection disabled and offered no generation action. |
| **B06 — M6 regression** | R008 analytics correction left the original unchanged, restored focus to the affected segment heading, and persisted after a confirmed local save and reload. Keyboard task switching and previous/next reflection navigation passed. At 375×812, document/body widths were both 375px (no horizontal overflow). |

Isolation counters: 66 same-origin static requests; exactly 14 synthetic feedback calls; 0 unexpected/blocked HTTP requests; 0 WebSocket attempts; 0 page errors; 0 service workers. The browser test additionally asserted no paired candidate-content sentinel appeared in the WP6 view. Tool versions: Playwright 1.65.1, Chrome 158.0.8127.108, Node v26.13.1, npm 11.20.0, Python 3.14.7.

Commands used:

```sh
npm install --prefix /tmp/wp6-corr02-playwright --no-save --ignore-scripts --offline playwright@1.65.1
npm run build
python3 -m http.server 4182 --bind 127.0.0.1 --directory dist
node ./.corr02-standalone-browser-verify.mjs
npm test
npm run build
git diff --check
```

The standalone harness, temporary Playwright install, and loopback server were removed after the successful run; no dependency or test infrastructure was added. For reproduction, rebuild `dist`, create a fresh Playwright context with service workers blocked, install fail-closed context routes before navigation, restore the ten synthetic M3-validated sessions, and reproduce the B01-B06 assertions and one-shot IndexedDB faults listed above. The exact production URLs, dispatch sequence, fixture roles, assertions, versions, and isolation counters are recorded here. The accepted Gate A M8 companion-source limitation remains unchanged; no M8/M9 behavior was implemented.

### V01-V26 evidence map

| Gate A verification IDs | Evidence |
| --- | --- |
| V01, V03, V16, V19 | B01 exact source/reference, consent-gated G1→G1.1, consent withdrawal, and durable readiness; coordinator lock and consent tests in `tests/feedbackGeneration.test.mjs`. |
| V02, V20, V21, V22 | B05 ineligible, noncomparable, and historical safeguards; paired candidate-content sentinel stayed out of the WP6 view; presentation tests preserve distinct historical states. |
| V04, V05, V06, V08 | COR-01 filter-independent count evidence and B02 exact mixed-batch order, pause/resume, held-task duplicate/cross-task guards; queue ownership and stale-work tests in `tests/feedbackGeneration.test.mjs`. |
| V07, V17 | `feedback queue ownership excludes stale work and another task lease` and `ownership loss on feedback success or failure rejects stale outcomes and clears the lifecycle` in `tests/feedbackGeneration.test.mjs`. |
| V09 | `an earlier failed outcome is not attributed to an explicit retry attempt` in `tests/feedbackGenerationPresentation.test.mjs`. |
| V10, V11 | B02 missing-only retry plus `reflection-specific G1 failure continues to G1.1 and retry preserves the successful condition` in `tests/feedbackGeneration.test.mjs`. |
| V12, V13 | B04 pending/outcome storage faults and exact-save/no-redispatch assertions; deterministic coordinator regressions in `tests/feedbackGeneration.test.mjs`. |
| V14 | `completed feedback is persisted and emergency-exportable while another session has a failed save` in `tests/feedbackGeneration.test.mjs`. |
| V15 | B03 reload converted pending to interrupted without automatic dispatch. |
| V18 | New delayed-read/durable-readiness regression in `tests/g11Workspace.test.mjs` and `a comparable in-memory pair is not ready until the pair is durably saved` in `tests/feedbackGenerationPresentation.test.mjs`. |
| V23 | Existing correction/finalization guards in `tests/g11Workspace.test.mjs`; B06 correction persistence and focus assertions. |
| V24 | B06 stable labels/navigation, keyboard controls, responsive width, and analytics correction; prior COR-01 B06 evidence remains above. |
| V25 | B04 browser sentinels plus queue, preflight, pending-save, outcome-save, and resume sentinel tests in `tests/feedbackGeneration.test.mjs`. |
| V26 | `npm test` 390/390, `npm run build`, and `git diff --check` passed. |

No verification blocker remains for CORR-02. The correction commit and normal fast-forward publication are subject to the final ancestry/remote checks; the consolidated commit SHA and push confirmation are reported on FE #33. Stop for independent review and human Gate B; no Gate B acceptance, merge, deployment, provider call, or issue closure is authorized.

## CORR-03 — authorized queue-action ownership correction

CORR-03 was approved in [FE #33 correction comment](https://github.com/nguyenhongquy/prebi-rating-ui/issues/33#issuecomment-7460395454); Gate A and the prior corrections remain authoritative. Phase 0 confirmed the clean `m5-uat-improvements` branch at published commit `89e5819f45926b301f14b3d0e1dcb39a82070cc9`, matching `origin`; the backend reference remained `52b9a55704a9f9219ab262f99f92012093c9d80f`. Before source changes, `npm test` passed 390 tests, `npm run build` passed, and `git diff --check` passed.

### BD06 baseline reproduction and correction

Before modifying application code, a synthetic G1 request was held in flight and a competing start was invoked. On the baseline, the rejected action was handled as a queue failure: it cleared the active session/condition and attempt context. Releasing the held request then discarded its result, left G1 durably pending, and dispatched no G1.1. Three deterministic deferred-promise regressions failed on the baseline, reproducing competing start during a request, competing resume during retained-outcome recovery, and duplicate start during preparation.

The correction gives each feedback queue action explicit ownership. Competing starts, resumes, and starts during another generation lease reject before queue-error handling can mutate the owner’s state; lifecycle errors are associated with their owning action. The workbench now reports the caught controlled rejection and uses an action-owner token for the shared `generationPreparing` state, so a rejected competing UI action cannot clear the active action’s pending indicator. CORR-01/02 behavior, queue lifecycle, and persistence format remain unchanged.

Four deterministic concurrency regressions now pass in `tests/feedbackGeneration.test.mjs`: cross-task lease exclusion, rejection of a competing start during a held request, rejection of a competing resume during retained-outcome recovery, and rejection of a duplicate start during preparation. The retained-outcome case also verifies that a new start cannot take ownership before explicit resume.

### Final automated verification

| Check | Result |
| --- | --- |
| Phase 0 `npm test` | Passed: 390 tests. |
| Phase 0 `npm run build` / `git diff --check` | Passed. |
| Final `npm test` | Passed: 394 tests, 0 failures. |
| Final `npm run build` | Passed; the existing non-failing >500 kB Vite chunk warning remains. |
| Final `git diff --check` | Passed. |

### Isolated production B01/B02/B04 verification

The production `dist` was served only at `http://127.0.0.1:4183` with `python3 -m http.server 4183 --bind 127.0.0.1 --directory dist`. A standalone Playwright 1.65.1 run used Google Chrome 158.0.8127.108, fresh browser contexts, `serviceWorkers: 'block'`, and fail-closed context-wide HTTP and WebSocket routing installed before navigation. Only same-origin static GET/HEAD assets and the exact synthetic `POST /api/v2/feedback` endpoint were allowed. The backend URL was unset; ports 8000 and 5174 had no listeners. Ten schema-validated synthetic sessions were seeded. Every synthetic request asserted explicit UI consent and exact equality with the locked reviewed-analytics source and confirmed reference.

| Scenario | Assertions and result |
| --- | --- |
| **B01 — individual pair and consent withdrawal** | R006 dispatched exactly G1 then G1.1. In a separate held-request case, withdrawing consent discarded the G1 result, paused the queue, and prevented G1.1 dispatch. |
| **B02 — queue ownership, pause/resume, and missing-only retry** | A held R002:G1.1 did not advance until the queue was explicitly resumed; task switching and duplicate-start controls stayed disabled while the owning action was active. Batch order was `R002:G1.1`, `R004:G1`, `R004:G1.1`, `R005:G1`, `R005:G1.1`. R005:G1.1 received a synthetic 502 with an error sentinel; the sentinel did not appear in UI text. Retrying R005 dispatched only its missing G1.1. |
| **B04 — exact-save recovery** | A one-shot IndexedDB fault on pending G1 prevented dispatch; retrying the exact save dispatched nothing, and explicit resume dispatched G1/G1.1 once. A second fault after successful R010:G1 retained the outcome; exact-save retry did not repeat G1, and explicit resume dispatched only G1.1. Storage sentinels did not appear in UI text. |

Isolation counters: 110 same-origin static requests; 13 synthetic feedback calls; 0 unexpected/blocked HTTP requests; 0 WebSocket attempts; 0 page errors; 0 service workers. Versions: Node v26.13.1, npm 11.20.0, Python 3.14.7, Playwright 1.65.1, Chrome 158.0.8127.108.

Commands used:

```sh
npm install --prefix /tmp/wp6-corr03-playwright --no-save --ignore-scripts --offline playwright@1.65.1
npm run build
python3 -m http.server 4183 --bind 127.0.0.1 --directory dist
node ./.corr03-standalone-browser-verify.mjs
npm test
npm run build
git diff --check
```

The temporary standalone harness and Playwright install are removed after verification; the loopback server is stopped. The harness deliberately did not mutate a disabled button to simulate a user action: React correctly suppresses the handler for a disabled control. B02 therefore verifies the real UI lockout, while deterministic coordinator regressions cover the competing-action rejection and state ownership. B03/B05/B06 were not rerun for CORR-03; their CORR-02 evidence above remains applicable. No provider/backend call, M8/M9 behavior, merge, deployment, Gate B acceptance, or issue closure was performed. Stop for independent review and human Gate B.
