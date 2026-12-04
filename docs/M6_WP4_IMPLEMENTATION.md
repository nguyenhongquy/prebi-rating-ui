# M6 WP4 — Generation and batch orchestration

## Baselines and commits

| Component | Branch | Baseline SHA |
| --- | --- | --- |
| Frontend (`nguyenhongquy/prebi-rating-ui`) | `copilot/g11-implement-multi-session-persistence` | `6807d728d3d89256109f940ce3911b50ec07f5de` |
| Backend (`nguyenhongquy/prebi-g1-backend`) | `m3-public-pilot` | `3ae646fc83242bbdc03c28679112d8751fff3ed6` |

Frontend implementation commit: `53b6dea3d547764b5c94cf0cda0bba5d4338c499`.
Correction round 1 code and test commit: `63d33a6b9d12299555de61c0f922cb21b16b4102`.

The backend was inspected at its stated baseline; no backend files, API schemas, or contracts were changed. Scope is limited to M6 WP4; no WP5–WP7 work was included.

## Requirement mapping and changed files

| Files | WP4 responsibilities |
| --- | --- |
| [`src/analyticsApi.ts`](../src/analyticsApi.ts) | Same-origin generation request; exact identifier/text payload; Unicode and serialized-body limits; timeout and safe failure categories; response schema, identity, provenance, segmentation, and backend-commit validation. |
| [`src/analyticsGeneration.ts`](../src/analyticsGeneration.ts) | Shared individual/batch coordinator; bundle-order sequential execution; fresh eligibility and consent checks; persistence barriers; pause/resume; explicit retry; stale request-context and ownership guards. |
| [`src/g11Workspace.ts`](../src/g11Workspace.ts) | Generation leases and request contexts; applied-versus-durable snapshots; workspace-wide persistence status; explicit save retry; pending-request recovery; emergency export of all dirty sessions with equal-revision conflict detection. |
| [`src/G11Workbench.tsx`](../src/G11Workbench.tsx), [`src/G11Workbench.css`](../src/G11Workbench.css) | Session-only consent, batch selection, individual and batch controls, progress and per-session statuses, save retry, and workspace-wide emergency-export warning. |
| [`vite.config.ts`](../vite.config.ts) | Same-origin `/api/g1.1` proxy to `PREBI_G1_BACKEND_URL`, with the existing local development default. |
| [`tests/analyticsApi.test.mjs`](../tests/analyticsApi.test.mjs), [`tests/analyticsGeneration.test.mjs`](../tests/analyticsGeneration.test.mjs), [`tests/g11Workspace.test.mjs`](../tests/g11Workspace.test.mjs), [`tests/viteProxy.test.mjs`](../tests/viteProxy.test.mjs), [`tests/run.mjs`](../tests/run.mjs) | Production-path API, queue, persistence, recovery, retry, race, export-conflict, failure-injection, and proxy integration coverage; registered in the existing test runner. |

## Design and implementation decisions

- Generation uses the existing M3 validators and analytics endpoint, sending only `document_id` and the unchanged `reflection_text`. Requests are bounded to 128 Unicode code points for IDs, 15,000 for text, and 100 KiB for the serialized body. Successful responses must preserve the requested identity and exact text, pass the M3 analytics validator and segmentation checks, remain in original state with automatic label provenance, and include a valid 40-character `X-PReBi-Backend-Commit`.
- Known reflection-level rejections may continue the queue; systemic, unknown, malformed, or unverified responses pause it. Timeouts and transport uncertainty are recorded as interrupted. The frontend does not retry an uncertain request automatically.
- Each run holds a generation lease tied to workspace ownership. Each request also captures its session and attempt context. The coordinator persists the pending state before dispatch and persists the outcome before advancing; it rechecks consent, eligibility, persistence, and context at dispatch.
- Consent is held only in component/session memory. A reload clears consent and recovery marks a durable pending request interrupted without resending it. A retry or queue continuation is explicit.
- Persistence distinguishes the latest in-memory applied snapshot from the durable snapshot. A known failed save requires an explicit retry of that exact snapshot. Emergency export includes all dirty session snapshots and refuses equal-revision divergent content rather than silently choosing one.

## Validation evidence

### Automated tests and build

- `npm test` — **261 passed, 0 failed** (2.07 seconds).
- `npm run build` — **passed**, including `tsc --noEmit` and the production Vite build. Vite emitted a large-chunk advisory for the 520.92 kB minified index bundle; the build completed successfully.
- `git diff --cached --check` — passed before implementation commit.

Focused production-path fault/race cases include:

- Pending-state persistence failure blocks external dispatch; explicit save retry retains the same attempt and subsequent continuation dispatches once.
- Outcome-save failure retains the complete generated result and exact snapshot; retry does not regenerate or duplicate the success event.
- A pause waits for the active outcome, then requires explicit resume; reflection-specific failures and systemic failures follow their distinct queue policies.
- Consent is rechecked after the persistence barrier; stale outcomes cannot mutate a workspace after ownership release.
- Workspace tests cover an older save completion versus a newer applied snapshot and emergency export conflict detection across non-selected sessions.

### Synthetic browser integration

All generation responses were supplied by a local mock backend; no real provider was contacted.

- A delayed synthetic request for reflection `00000005-0000-4000-8000-000000000005` was dispatched once, then the browser was reloaded while it was in flight. On reload the UI showed the request as interrupted, reported that nothing was resent, and showed consent unchecked. The mock request counter remained unchanged after recovery.
- A two-item batch for reflections `00000006-0000-4000-8000-000000000006` and `00000007-0000-4000-8000-000000000007` was paused after the first active request. The UI showed `1/2` completed and awaited explicit resume; after resuming, both completed in the expected request order.
- A synthetic IndexedDB write-failure injection prevented request dispatch and showed workspace-wide failed-save status. Synthetic successful responses were accepted and persisted.

Correction round 1 completed browser exact-save-retry verification using one-shot IndexedDB failure injection. The injection restored the original `IDBObjectStore.prototype.put` before throwing, avoiding recursive failures. A real navigation-away dialog was not opened; the workspace `beforeunload` handler was exercised by dispatching the event and checking that it was prevented. Stale ownership/context behavior is additionally covered by the automated race test.

## Independent review correction round 1 (R01–R08)

Correction code and tests are committed as `63d33a6b9d12299555de61c0f922cb21b16b4102`. The changes stay within WP4, retain the approved architecture and M3 research contracts, and do not alter backend code or schemas.

| Finding | Correction and verification |
| --- | --- |
| **R01 — Interrupted-outcome save recovery** | A failed save of an interrupted outcome now clears pending-dispatch recovery and retains the exact outcome snapshot. Every dispatch reloads and compares the latest session, attempt ID, pending state, and snapshot. The production-path test injects an interrupted-outcome save failure, confirms no dispatch, rejects resume before recovery, retries the exact snapshot, then explicitly resumes without duplicate lifecycle events. |
| **R02 — Consent and queue items** | Consent withdrawal is a systemic blocker: the active outcome is persisted, but waiting queue indices are not consumed. A three-item test withdraws consent during item one, verifies items two and three remain idle/waiting, then explicitly resumes with consent and verifies order. |
| **R03 — Workspace-wide persistence guards** | Persistence status aggregates all tracked sessions and is checked before initiation, dispatch, and continuation. Tests verify a failed non-selected session blocks initiation and that a non-selected save failure during a batch preserves all waiting items until recovery. |
| **R04 — Response-body transport uncertainty** | A response-body read interruption or timeout maps to an interrupted outcome; malformed JSON and invalid contracts remain systemic pauses. Separate API tests exercise body-stream failure, timeout, and malformed JSON. |
| **R05 — Unload warning** | The workbench derives its unload guard from reactive workspace-wide save status, not the selected session. The browser test fails a pending save for non-selected reflection `00000010-0000-4000-8000-000000000010` while `00000011-0000-4000-8000-000000000011` is selected; dispatching `beforeunload` is prevented. Workspace aggregation also has a focused production-path test. |
| **R06 — Resume prerequisites** | Resume validates persistence recovery, consent, ownership, and exact attempt state before clearing the paused state. The interrupted-outcome recovery test confirms a failed early resume leaves the queue paused and recovery controls available, then succeeds after exact-save retry and explicit resume. |
| **R07 — Recovered progress** | Successful exact outcome-save recovery adds the session to completed progress once and maintains current-session and queue status. The multi-item production-path test verifies completed count and per-session durable outcomes after recovery. |
| **R08 — Generic proxy compatibility** | Restored the existing generic `/api` fallback target and rewrite. A Vite integration test verifies `/api/g1.1/analytics` reaches the configured backend with its path unchanged and forwards `X-PReBi-Backend-Commit`; it also verifies existing `/api/g1` path routing and the generic fallback configuration. |

Additional automated tests explicitly cover concurrent queue starts and stale attempts before dispatch and after a response. These prevent overlapping runs or superseded attempts from dispatching or mutating a newer session.

### Correction round verification

- `npm test` — **272 tests passed, 0 failed**. This includes the production-path recovery/race tests and the local Vite proxy integration test.
- `npm run build` — **passed** (`tsc --noEmit` and production Vite build). Vite emitted its existing large-chunk advisory for the 520.92 kB minified main JavaScript bundle; the build completed successfully.
- `git diff --check` — passed.
- Synthetic browser selection race: delayed generation for reflection `00000008-0000-4000-8000-000000000008` was started, selection changed to reflection `00000009-0000-4000-8000-000000000009` while the request was active, and the successful result was applied to reflection 8 while reflection 9 remained selected.
- Synthetic browser persistence recovery: a one-shot `IDBObjectStore.prototype.put` wrapper targeted only the pending snapshot for non-selected reflection 10 and restored the original method before throwing. The workspace showed failed persistence, no request was dispatched, and `beforeunload` was prevented. Retrying “Exakten Stand erneut speichern” saved the exact snapshot without increasing the mock request count; explicit queue continuation then dispatched reflection 10 once and persisted success while reflection 11 remained selected.
- Existing G1 and preparation workflows rendered their expected headings, and navigation generated no `/api/` requests. No provider-backed action was submitted.
- All browser generation responses came from a local synthetic mock backend. No real-provider smoke test or real research data were used.

## Independent review correction round 2 (R09–R11)

Correction code and tests are committed as `126b7d5a3cae152f33527810081681fbc5a56550`. The R01–R08 implementation and regression tests remain intact.

| Finding | Correction and verification |
| --- | --- |
| **R09 — Older save completion** | Save preparation now retains the highest applied revision when an older save finishes or its storage read fails. A successful write clears an applied snapshot only when it matches the durable snapshot; an older write leaves newer revisions available and persistence unsaved. Production-path tests delay revision N, schedule N+1 through the autosaver, finish N first, and verify `load()`, `listApplied()`, emergency export, then final persistence of N+1. A separate delayed read failure confirms that a newer applied snapshot also survives asynchronous save preparation. |
| **R10 — Failed autosave flush** | The autosaver tracks failed snapshots and in-flight writes. Ordinary flush joins an active write, flushes only never-attempted scheduled snapshots, and does not retry a known failed snapshot. The production-path test verifies one failed write attempt, no additional attempt from ordinary flush, availability of the failed snapshot in emergency export, and exact persistence after explicit retry. |
| **R11 — Generation and workspace operation exclusion** | Import and restore acquire a workspace-operation token synchronously and release it in `finally`; generation acquires its lease before asynchronous eligibility checks. Either operation therefore blocks the other for its full execution. Deterministic tests suspend import and restore after entry, attempt generation concurrently, and verify no overlap; successful and failing import/restore cases verify guard cleanup. Session selection remains permitted during generation and is covered while a request is active. |

### Correction round 2 verification

- `npm test` — **277 tests passed, 0 failed**, retaining the R01–R08 regressions.
- `npm run build` — **passed** (`tsc --noEmit` and production Vite build). Vite emitted the same large-chunk advisory for the 520.92 kB minified main JavaScript bundle.
- `git diff --check` — passed.
- All added persistence and concurrency cases use synthetic sessions and the production workspace, autosaver, and generation coordinator. No research schemas, backend contracts, or approved requirements were changed.

## Deviations, limitations, and data handling

- No real research data, real provider credentials, or real-provider smoke tests were used. Browser verification used synthetic reflections and mocked analytics responses only.
- No research schemas, backend contracts, issue requirements, or issue states were changed.
- The repository had untracked files beneath `docs/user-guide/`; they were left untouched and excluded from all commits in this implementation.
- WP4 was independently reviewed and accepted at `177726edbb7c50e56aafa54e29d420fdbe49737d`; [issue #23 is closed](https://github.com/nguyenhongquy/prebi-rating-ui/issues/23#issuecomment-7311330525). Its reported tests and browser scenarios were not independently rerun by the reviewer; integrated M6 acceptance is separate.
