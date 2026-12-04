# M6 WP7 Verification — Final Stage E submission

**Status:** V01–V15 passed within the authorized synthetic scope; separately authorized V16 passed as a bounded operational smoke test. V17 documentation is complete for submission, not independently accepted. WP7 and M6 are submitted for final independent review and human acceptance; neither is formally complete.

## Scope and safety

Executed the authorized Stage A–C synthetic verification and the separately authorized Stage D smoke test from [WP7 #26](https://github.com/nguyenhongquy/prebi-rating-ui/issues/26), against the approved requirements and decisions in [M6 #14](https://github.com/nguyenhongquy/prebi-rating-ui/issues/14). Stage E was explicitly authorized for documentation only after human acceptance of Stages A–D. This report maps V01–V17 to FR-01–08, AC-01–06, TC1–TC3 and the parent acceptance and operational safeguards.

Stages A–C used only generated synthetic reflections, a synthetic pairwise example, and mocked generation responses. The loopback backend replaced both analytics and G1 provider services with deterministic synthetic implementations. Stage D used the separately authorized synthetic input and real Gemini provider; credentials were privately configured only for the backend and were not recorded. During WP7 verification, no real research data, external tracing, public backend, remote deployment, M7 implementation, merge, or issue closure occurred.

## Revisions and environment

| Component | Revision and state |
|---|---|
| Frontend source under test | `52870690977f0df8d46fcaf320aa1f74200b9f67` on `copilot/g11-implement-multi-session-persistence`. The report baseline before the previous completion round was `8c00cadd99eefb85ccb86bdaaf4420d5fc26fb2f`; commit `017fc371cc35ddb2a6ac6c79064a91435fe2bf04` added the report updates and V13 restoration regression. The focused V15 browser check ran from that commit. No frontend application source changed in either verification round. |
| Frontend Stage D test revision | `1204b0e7888b3e5f8f20d705b3efff4d00aa4876`. Compared with `52870690977f0df8d46fcaf320aa1f74200b9f67`, only the WP7 report and the V13 test changed; the executable frontend application source was unchanged. |
| Accepted Stage D report revision | `f6342812b1faf20493669148ff1d636d81a96542`; only the WP7 report changed from the Stage D test revision. This is a documentation revision, not the tested runtime revision. |
| Backend pinned baseline | `3ae646fc83242bbdc03c28679112d8751fff3ed6` (`m3-public-pilot` WP2 revision). |
| Corrected backend under test | `5318316482c4861be4746ce28545746cc21eda65`; reachable from `origin/m3-public-pilot`. The observed remote branch head is `4e4a3a32786b2b5a64ec8229acc28942fdc981e5`, which contains the correction. |
| Report | This report is a frontend documentation deliverable. The pre-existing untracked `docs/user-guide/` directory was left untouched. |

Environment: macOS on Apple Silicon; Node `v26.13.1`, Python `3.14.7`, uv `0.13.9`; VS Code-integrated Chromium `150.0.7871.250` / Electron `43.8.9`. Synthetic backend listened only on `127.0.0.1:18765`; Vite used isolated origins `127.0.0.1:23175` and `127.0.0.1:23176`, with `PREBI_G1_BACKEND_URL=http://127.0.0.1:18765`. The second origin was verified empty before workspace restore.

Stage D used separate detached pinned worktrees, frontend Vite `8.3.2` on `127.0.0.1:23177`, and backend Python `3.13.14` with `uv sync --locked` dependencies on `127.0.0.1:18765`. The integrated browser was used on a separate origin; its version was not independently remeasured during Stage D. Stage E reviews and documents the existing evidence; it does not rerun tests, builds, or provider requests.

## Accepted work-package references

| Work package | Accepted record and revision |
|---|---|
| WP1 — research contracts and migration | [#21](https://github.com/nguyenhongquy/prebi-rating-ui/issues/21), accepted/closed; implementation `591e924d9c6568f1fa80ab0ff19c14bd03cec394`, review-follow-up documentation `2e9c2bb56fe0d9e6ebc72e19118f54db5ed511b2`. |
| WP2 — backend analytics API | [backend #11](https://github.com/nguyenhongquy/prebi-g1-backend/issues/11), accepted/closed at `3ae646fc83242bbdc03c28679112d8751fff3ed6`; WP7 provenance correction `5318316482c4861be4746ce28545746cc21eda65` is the tested runtime baseline. |
| WP3 — browser-local correction domain | [#22](https://github.com/nguyenhongquy/prebi-rating-ui/issues/22#issuecomment-7308264704), accepted/closed; implementation `0176ca6f9352c46ec8516446aa1b18b93cfff3cd`, verification report `6807d728d3d89256109f940ce3911b50ec07f5de`. The approved [validation clarification](https://github.com/nguyenhongquy/prebi-rating-ui/issues/22#issuecomment-7308258102) is retained in [the WP3 report](../M6_WP3_IMPLEMENTATION.md). |
| WP4 — generation and orchestration | [#23](https://github.com/nguyenhongquy/prebi-rating-ui/issues/23#issuecomment-7311330525), accepted/closed at `177726edbb7c50e56aafa54e29d420fdbe49737d`; see [WP4](M6_WP4_IMPLEMENTATION.md). |
| WP5 — analytics review and correction UI | [#24](https://github.com/nguyenhongquy/prebi-rating-ui/issues/24#issuecomment-7313286395), accepted/closed at `3a4f7b31349aef7ecef9450af749e78c01eedb00`; see [WP5](M6_WP5_IMPLEMENTATION.md). |
| WP6 — evaluation and final decisions | [#25](https://github.com/nguyenhongquy/prebi-rating-ui/issues/25#issuecomment-7314459736), accepted/closed; accepted baseline `52870690977f0df8d46fcaf320aa1f74200b9f67`, with executable correction `333dd4c1d9b37c53f7427ba1efaabae1ec1eae07`; see [WP6](M6_WP6_IMPLEMENTATION.md). |
| WP7 — integrated verification | [#26](https://github.com/nguyenhongquy/prebi-rating-ui/issues/26) remains open; this report and [handover](M6_HANDOVER.md) are the Stage E submission for independent review and human acceptance. |

## Verification matrix

Status definitions: **Passed** means the documented execution or documentation review supports the check, not independent acceptance; **Failed** means an executed check did not meet its criteria; **Blocked** means a required portion remains unverified; **Not Run** means no execution is claimed.

| Check | Status | Evidence and authoritative reference |
|---|---|---|
| V01 — Complete regressions and builds | **Passed** | Frontend `npm test`: 310 passed, 0 failed, including the new emergency-export restore regression. `npm run build`: TypeScript check and Vite production build passed. Pinned backend pytest suite: 156 passed; `uv build` passed. The corrected backend suite also passed 156 tests and built successfully. |
| V02 — Contracts, parity, historical compatibility | **Passed** | Frontend research-contract, Python parity, analytics API, and historical questionnaire tests passed as part of the full suite. Backend contract and API suites passed at both pinned and corrected revisions. Browser restore preserved the exported session structures exactly (V13). |
| V03 — API, provenance, and operational safeguards | **Passed** | Synthetic requests through Vite reached `/api/g1.1/analytics` without path rewriting and forwarded `X-PReBi-Backend-Commit: 5318316482c4861be4746ce28545746cc21eda65`. The unchanged G1 and generic `/api` fallback behavior is covered by `tests/viteProxy.test.mjs`; a browser G1 request also completed against the mock. Credential and tracing variables were absent/disabled. |
| V04 — Individual generation and consent | **Passed** | On the actual app, consent was required before dispatch. Individual synthetic analytics completed and the IndexedDB snapshot recorded the backend provenance and lifecycle events. |
| V05 — Batch generation, pause/resume, failure | **Passed** | Three-item synthetic batch R004–R006: withdrew consent while delayed R004 was active; its outcome persisted and R005/R006 remained waiting. After consent and explicit resume, R005 completed in order and R006 received a controlled one-shot provider failure. R006 then required its explicit per-session retry, which used a new attempt ID and succeeded. Production-path failure/resume regressions are mapped under R02 below. |
| V06 — Annotation correction | **Passed** | Applied a synthetic classification correction to R006 and verified its persisted working artifact and edit history. A later synthetic uncertainty correction was also persisted and included in workspace export. |
| V07 — Unicode integrity | **Passed** | R007 included CRLF, repeated whitespace, tab, combining mark, supplementary emoji, ZWJ family emoji, leading/trailing whitespace and newline. Stored text, request body, backend artifact and segment text matched exactly; code-point offsets ended at 65. The textarea display normalized CRLF, but the persisted and transmitted values remained exact. |
| V08 — Evaluation and final decisions | **Passed** | R007 was confirmed with ratings, general comment and retained uncertainty; persisted as `analytics_confirmed` with questionnaire v1.1.0. R006 was rejected with a nonblank general comment; the comment was not duplicated into a rejection explanation. Terminal stages, evaluations and lifecycle events were inspected in IndexedDB. |
| V09 — Persistence failure, exact retry, emergency export | **Passed** | Injected a one-shot `QuotaExceededError` by intercepting the target session's IndexedDB `put` (restored the original method before throwing; no recursive injection). The durable snapshot remained at revision 4 while the in-memory applied snapshot advanced to revision 5. Emergency export contained revision 5 and the new classification; explicit retry persisted that exact revision and classification, cleared retry controls, and returned the workspace to saved. Production-path retry/flush cases also pass in `tests/g11Workspace.test.mjs`; export code reads only applied/pending snapshots and supplied unsaved snapshots, not transient correction/evaluation drafts or queue state. |
| V10 — Restart/interrupted request recovery | **Passed** | Reloaded during R010's delayed request. The stored attempt recovered as `interrupted`, with one `analytics_requested` and one `analytics_interrupted` lifecycle event, no analytics outcome, and exactly one observed POST. No second dispatch occurred during the following five seconds or on recovery. |
| V11 — Ownership and asynchronous selection | **Passed** | Actual two-tab Web Locks check on a fresh synthetic origin: the nonowner was read-only; navigating the owner out of G1.1 released the lock; the second tab explicitly reacquired it, applied a correction, and persisted revision 3. The former owner then reopened read-only and displayed that exact revision/classification. Separately, during R009's delayed request, selected R001; R001 remained selected with its own snapshot after R009 completed and persisted. |
| V12 — Historical migration and rollback | **Passed** | Production-path tests in `tests/g11Workspace.test.mjs` cover atomic historical migration, migration before recovery, invalid historical data leaving storage unchanged, transaction rollback, and releasing the workspace lock during pending migration. Source inspection of `migrateResearchSession` in `src/researchContracts.ts` confirms migration spreads the validated historical session and changes only schema version, bundle position and provenance field; existing working artifacts and histories are retained. Full frontend suite passed. |
| V13 — Export and fresh-workspace restore | **Passed** | Exported the actual seven-session workspace (schema 1.1.0; 32,774 bytes). A separate origin had zero IndexedDB keys before initialization and zero session keys after creating only the empty workspace shell. Restored through the production UI and compared stable serialized session objects: 7/7 exact matches, including revisions, artifacts, provenance, histories, evaluations and terminal decisions. The new production-workspace regression also injects a failed autosave, emergency-exports the latest applied snapshot, restores that exact artifact into an empty workspace, and compares every restored session with the export. |
| V14 — Accessibility and responsive layout | **Passed** | The added actual-browser check verified keyboard-only reflection selection, original/working review switching, native classification type-ahead, split, merge and final confirmation. Escape closed both the correction-destination and final-decision dialogs and restored focus to their respective initiating controls. At 390, 680 and 1,440 CSS px there was no horizontal overflow; the 15,000-code-point segment wrapped and its selector remained responsive. These are focused checks, not a claim of comprehensive accessibility conformance. |
| V15 — Existing workflow compatibility | **Passed** | Existing browser scenarios covered preparation/PDF selection and bundles, G1 generation, the lecturer demo, and expert pairwise workflow. The focused browser check below exercised the documented `?workflow=review` route with the repository's synthetic bundle, an edit/annotation/approval, local persistence across navigation, resume, and navigation back to the prior workflow. Lecturer API mode remains covered by synthetic mocked tests rather than a live-provider browser run. |
| V16 — Authorized real-provider integration | **Passed** | One synthetic individual request, HTTP 200, exact schema/text/offsets and runtime provenance, durable outcome and browser-local correction; see Stage D below for human-confirmed configuration and unverified attempt count. |
| V17 — Traceability and final documentation | **Passed for submission** | Work-package acceptance records, requirement-to-evidence map, historical corrections and limitations are documented here and in [the handover](M6_HANDOVER.md). Independent review and human acceptance remain pending. |

## Requirement-to-evidence traceability

| Parent requirement | Evidence |
|---|---|
| FR-01 — generation | V03–V04 and V16: exact payload, validation, provenance, consent and durable individual outcome. |
| FR-02 — batch orchestration | V05, V09–V11 and R02: ordering, pause/resume, consent and persistence barriers. |
| FR-03 — review interface | V06, V14 and [WP5](M6_WP5_IMPLEMENTATION.md): original/working views, classifications, uncertainty and history. |
| FR-04 — local annotation corrections | V06–V07 and V16: guarded correction, immutability, attribution, exact text and local execution. |
| FR-05 — correction interaction | V06–V07 and V14: drafts, split/merge, conflict resolution, no-op and navigation guards. |
| FR-06 — evaluation | V08 and [WP6](M6_WP6_IMPLEMENTATION.md): retrospective optional ratings/comment, skipped evaluation and versioned wording. |
| FR-07 — completion | V08 and [WP6](M6_WP6_IMPLEMENTATION.md): irreversible confirmation/rejection, source validation, locks and blocked rejected feedback. |
| FR-08 — persistence | V09–V13: latest applied snapshots, exact retry, interrupted recovery, ownership, migration and restoration. |
| AC-01 — research contracts | V01–V02, V12–V13: authoritative schemas, historical compatibility, migration and parity. |
| AC-02 — text integrity | V06–V07, V13 and V16: reconstruction, Unicode code points, coverage and exact restoration. |
| AC-03 — research provenance | V02–V03, V06, V12–V13 and V16: original/working artifacts, histories, schema versus runtime commit, and unknown historical provenance. |
| AC-04 — external processing | V03–V05 and V16: consent, bounded retry configuration, safe errors, backend-only credentials and disabled tracing. |
| AC-05 — local-first architecture | V04–V05, V09–V13 and V16: local workspace, browser correction, loopback and same-origin proxy. |
| AC-06 — workflow compatibility | V02, V14–V15: historic contracts and existing G1, expert, lecturer and preparation workflows. |
| TC1 — API and operational controls | V03–V05, V10 and V16: request limits, safe outcomes, timeout uncertainty, retry behavior, proxy and runtime provenance. |
| TC2 — contract consistency and attribution | V02, V05–V08 and V12–V13: bundle order, schema/questionnaire versions, label attribution and historical nulls. |
| TC3 — engineering and verification | V01, V06–V14 and V16: parity, Unicode, guarded asynchronous transitions, atomic migration, recovery and browser/provider evidence. |
| Section 7 — acceptance criteria | Generation/batch V03–V05; review/correction V06–V07; evaluation/completion V08; persistence/recovery V09–V13; regression and operational verification V01–V03, V14–V17. |

Within the approved local trust boundary, the frontend checks header presence/format and relies on the backend's clean-runtime attestation; a 40-character format check alone does not authenticate a backend. The actual Stage D operator verified the running checkout and compared the returned header with the pinned runtime. This is not a remote-deployment attestation mechanism.

### Stage A — Commands and outcomes

- Frontend: `npm test` — **310 passed, 0 failed**.
- Frontend: `npm run build` — passed (TypeScript and production build). Existing Vite chunk-size warning remains: main JS about 521.13 kB and PDF worker about 1,271.91 kB.
- Pinned backend: `cd /tmp/prebi-g1-backend-wp7-3ae646f && PYTHONPATH=/tmp/prebi-g1-backend-wp7-3ae646f/src /Users/quynguyen/Documents/CodingProjects/prebi-g1-backend/.venv/bin/python -m pytest -q --tb=short` — **156 passed**.
- Corrected backend: `cd /tmp/prebi-g1-backend-wp7-corrected && PYTHONPATH=/tmp/prebi-g1-backend-wp7-corrected/src /Users/quynguyen/Documents/CodingProjects/prebi-g1-backend/.venv/bin/python -m pytest -q --tb=short` — **156 passed**.
- Backend package build in both worktrees: `uv build` — passed.
- No dependencies or tooling were installed for Stage A verification. Stage D separately installed the locked backend environment as recorded above.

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

1. Lecturer API mode was not exercised end-to-end in a browser. `lecturerApi.test.mjs` and `lecturerPersistence.test.mjs` cover opt-in, request validation, persistence and recovery with synthetic/mocked APIs; no live provider was invoked for that mode.
2. V14 focused keyboard, dialog-focus, responsive and long-segment checks pass; they do not establish comprehensive accessibility conformance.
3. Stage D's exact backend provider attempt count remains unverified; its approved ASCII-only input does not independently exercise non-ASCII offset boundaries, which were tested separately in V07.
4. The Vite chunk-size advisory remains. Abrupt browser closure may lose unsaved changes; frontend cancellation or timeout does not establish backend/provider termination. Export initiation does not prove a retained backup.
5. Docker, packaged-runtime and remote-deployment provenance are outside the verified local workflow. Remote access control, scientific analytics quality, representative performance and production reliability remain unverified.
6. WP3's accepted semantic-validator duplication is a nonblocking maintainability limitation; historical validity must not be tightened to match correction eligibility.

## Round 2 completion evidence (R01–R04)

The criterion-level review identified that emergency-export inclusion and fresh-workspace restoration had been tested separately, but that exact artifact round-trip had not. Added `tests/g11Workspace.test.mjs` — **“emergency export restores the latest applied snapshot into a fresh workspace”** — using a synthetic completed outcome, injected autosave failure, actual `G11Workspace.exportWorkspace()` and `restore()`, and full-session equality after restoration. The targeted test passed in the full `npm test` run (**310 passed, 0 failed**); `npm run build` also passed. The only build warning remains the existing large-chunk warning noted above.

### V15 — Feedback-review browser compatibility

**Result: Passed.** On 2026-12-01, opened the documented `http://127.0.0.1:4174/?workflow=review` route in the VS Code-integrated Chromium browser (150.0.7871.250 / Electron 43.8.9). The application was served from loopback only.

- Entered the synthetic reviewer code `WP7-V15-SYNTHETIC-20261201` and used **Synthetisches Beispiel öffnen**. The app loaded `public/examples/synthetic-review-bundle.json`, bundle `synthetic-lecturer-review-001`, with packets `synthetic-review-01` and `synthetic-review-02`. The first packet rendered its three synthetic reflection segments, generated strengths/development feedback/suggestion, evidence links, and review controls.
- Marked “Stärken 1” as **Passt**, edited its text to “Synthetische Überarbeitung: unterschiedliche Lösungswege werden anhand konkreter Beobachtungen benannt.”, and used **Speichern & weiter**. The draft selected **Mit Änderungen verwenden**; the app approved the first packet, displayed “Prüfentscheidung übernommen. Es wurde kein Feedback versendet.”, advanced to packet 2, and showed **Lokal gespeichert**.
- Navigated away using **Dozierende** to `?workflow=preparation`, then used browser Back. The review route presented **Feedbackprüfung fortsetzen** with 2/2 cases seen. After **Fortsetzen**, packet 2 was selected; returning to packet 1 showed the edited text, pressed “Passt” state, and “Freigegeben: Mit Änderungen verwenden”. Persistence status returned to **Lokal gespeichert**.
- This was a real browser route and local IndexedDB/session-resume check using synthetic data. The review flow only fetched its bundled static fixture; it made no analytics, lecturer API, or provider request. No implementation defect was observed.

The route is directly selected by the application's documented `workflow=review` query parameter. Header navigation away and browser-history return both worked; no new navigation feature or code change was needed.

### R01 — V14 keyboard and focus verification

**Result: Passed; no implementation defect demonstrated.** The earlier failed `ArrowDown` automation attempt was inconclusive for Chromium's native select. On an isolated fresh origin (`http://127.0.0.1:4175`, new IndexedDB workspace), keyboard type-ahead on the actual native scope select changed the selection to “Außerhalb des Geltungsbereichs”; the temporary draft was then discarded. This distinguishes the earlier automation limitation from an application failure.

Browser: VS Code-integrated Chromium 150.0.7871.250 / Electron 43.8.9 on macOS, 1,024 × 768 CSS px (device-pixel ratio 2). All analytics responses on this origin were fulfilled by an exact-path in-browser synthetic route mock with the synthetic backend commit header; no provider endpoint was configured or called.

| Keyboard interaction | Expected | Observed |
|---|---|---|
| Tab to “Klassifikation bearbeiten”, Enter, Tab to the native scope select, type “Außerhalb” | The labeled native select changes to the matching scope option. | “Außerhalb des Geltungsbereichs” became selected in the real browser; the draft remained temporary until explicitly discarded or applied. |
| Open the correction-destination dialog, press Escape | The dialog closes without navigation and focus returns to its initiating control. | The correction dialog closed and focus returned to the “Vorbereitung” link. |
| Open final-decision dialog, press Escape | Cancel without a lifecycle transition; return focus to the decision button. | Dialog initially focused “Abbrechen”; Escape canceled and focus returned to “Analytik bestätigen”. |
| Keyboard through review, split and merge | Controls can be reached and activated without pointer input; applying split then merge preserves exact text. | Tab/Enter switched original/working views, opened the split and adjacent-merge editors, and applied both. Split produced exact contiguous text; merge restored the exact original 46-code-point text and one segment. |
| Keyboard through final completion | Reach the decision, confirm explicitly, and move focus to the completion result. | Tab/Enter opened and confirmed the final dialog; `analytics_confirmed` was saved at revision 7 and focus moved to “Analytikprüfung bestätigt”. |
| Keyboard reflection navigation | Select a different session and display that session's own snapshot. | With two synthetic sessions present, Tab reached “Sitzung auswählen”; type-ahead selected the other session ID and its matching text/analytics appeared. |

The final decision above affected only the generated synthetic fixture on the isolated origin. The earlier saved seven-session workspace and the pre-existing 4174 origin were not modified by the R01 check. Prior V14 observations remain applicable: viewports 390/680/1,440 CSS px had no horizontal overflow, the 15,000-code-point segment wrapped, and its selector exposed 14,999 interior boundaries in about 234 ms.

### R02 — V05 failure/resume evidence

The existing executed production-path regression `tests/analyticsGeneration.test.mjs` — **“reflection-specific errors continue; systemic errors pause without automatic retry”** — covers both requested failure classes using the real `AnalyticsGenerationCoordinator` and workspace:

- Reflection-specific invalid analytics fails the first reflection, then the waiting reflection succeeds; exactly two requests occur.
- A systemic credentials error pauses a two-item queue after one request. Only explicit `resume()` processes the waiting reflection; the failed first reflection keeps one attempt, is not automatically regenerated, and no duplicate dispatch occurs.

The three-item consent-withdrawal regression in the same file — **“consent withdrawal preserves waiting batch items until explicit authorized resume”** — additionally verifies the active outcome is persisted, both waiters remain `idle`, unauthorized resume is rejected, and authorized resume processes them in order. These tests passed in the full 310-test frontend run; no duplicated batch test was added.

### R03 — V11 actual Web Locks ownership release and reacquisition

On the isolated synthetic origin, the first actual tab held the workspace Web Lock. A second tab showed the read-only status and disabled selection, batch and persistence controls. The owner navigated through the supported “Vorbereitung” link, which unmounted G1.1 and released the lock. The second tab then used “Bearbeitung aktivieren”, became writable, applied the synthetic `in_scope` → `out_of_scope` correction, and displayed “Lokal gespeichert” at revision 3. Reopening G1.1 in the former owner tab showed revision 3 and the same classification while remaining read-only. No concurrent or stale write was observed; no pre-existing workspace data were changed.

This browser evidence complements `tests/g11Workspace.test.mjs` — **“exclusive lock settles an in-flight save before handover”** — and `src/g11Workspace.ts`'s navigator Web Locks lease and ownership checks. The browser check exercised actual tabs and the actual `navigator.locks` implementation rather than the test double.

### R04 — V01–V15 criterion-level traceability

Each row below accounts for every mandatory checklist item in that V group. V15 is supported by the focused browser evidence above; its remaining lecturer API limitation is stated separately. These V01–V15 checks used no real provider.

| Check | Status | Mandatory subcriteria and concrete evidence |
|---|---|---|
| V01 | **Passed** | Frontend and pinned/corrected backend full suites; frontend production build and backend package builds; six pinned Python parity fixtures; frontend provenance/no-op tests; commands, counts and existing chunk warnings are recorded above. Frontend source remained at the accepted `5287069` revision; the documentation-only delivery baseline is stated under Revisions. |
| V02 | **Passed** | `researchContracts.test.mjs` covers ResearchSession/WorkspaceExport 1.1.0, historical 1.0.0, ReflectionAnalytics/ReflectionBundle 1.0.0, unsupported versions, historical null bundle positions/provenance, and bundle ordering (`WP1 orders bundles and positions without inferring historical positions`). `WP1 validates questionnaire versions by identity and preserves historical versions` plus `analyticsReviewPresentation.test.mjs` cover analytics-review questionnaire 1.0.0/1.1.0, recorded wording/status/timestamp and no rewrite. Frontend/backend contract suites cover feedback questionnaire compatibility and separated schema/runtime provenance; fresh restore comparison is V13 evidence. |
| V03 | **Passed** | `analyticsApi.test.mjs` and backend API tests cover exact `{document_id, reflection_text}` payload, Unicode preservation, identifier/text/body bounds, invalid-input rejection, status/category mapping, redaction and timeout/body transport behavior. Backend tests cover bounded inference attempts, disabled SDK retries, limiter/timeouts and tracing. The browser proxy evidence above verifies unchanged `/api/g1.1/analytics`, provenance forwarding and G1/generic fallback; backend provenance regression and clean-build checks cover clean/dirty or unavailable attestation safeguards. |
| V04 | **Passed** | Browser consent and individual dispatch; captured request contained only prepared text and reflection ID (no PDF, filename, local mapping, evaluation or correction history); pending/outcome durability is covered by `analyticsGeneration.test.mjs` barrier tests. `analyticsApi.test.mjs` covers limits/no dispatch; browser text/artifact checks verify no truncation, valid provenance and exact source text. `researchContracts.test.mjs` rejects regeneration after success; batch/browser failure retry and interrupted recovery evidence verify explicit retry/new attempt identity. |
| V05 | **Passed** | Same endpoint and serialized pending/outcome-before-advance are covered by `analyticsGeneration.test.mjs` ordering test. Browser batches cover TC2 bundle order, visible queue states, one active request, cooperative pause, explicit resume, consent pause and reflection-specific failure/retry. The R02 test name and assertions cover reflection-specific continuation, systemic pause with waiting items, explicit resume, no automatic retry and no duplicate dispatch. `researchContracts.test.mjs` covers known/unknown historical ordering; API unknown-error mapping tests cover fail-closed pause. |
| V06 | **Passed** | Browser original/working views and correction history plus `AnalyticsReviewPanel.tsx` presentation. `analyticsCorrectionDomain.test.mjs`, `analyticsReviewDraft.test.mjs` and `analyticsReviewPresentation.test.mjs` cover independent scope/labels/uncertainty, explanations, guarded split/merge, explicit merge-conflict resolution, Apply/Discard/no-op, attribution, IDs/high-water/retired IDs, history/lineage and read-only historical artifacts. Browser correction scenarios verified applied snapshots/history and no additional generation call. |
| V07 | **Passed** | Browser R007 exact CRLF/whitespace/combining/supplementary/ZWJ/edge whitespace checks and captured request/artifact equality. `analyticsCorrectionDomain.test.mjs` and `analyticsReviewDraft.test.mjs` cover code-point offsets, endpoint/interior rejection, grapheme-safe split, exact split/merge, CRLF and missing `Intl.Segmenter`; the browser near-limit run covers 15,000 code points, 14,999 interior options, latency, wrapping and exact reconstruction. |
| V08 | **Passed** | Browser confirms with uncertainty and evaluation, rejects with a nonblank general comment without duplicating a rejection explanation, inspects terminal artifacts/events and revision 0 evaluation linkage. `g11Workspace.test.mjs` covers empty/skipped evaluation, one-snapshot completion, failed finalization retry, latest annotation/remaining uncertainty, rejection comments, ownership/stale revision, active draft completion choices and safe completion during another generation. `analyticsReviewPresentation.test.mjs` covers recorded questionnaire wording/version. |
| V09 | **Passed** | Browser one-shot nonrecursive IndexedDB failure, latest applied snapshot in emergency export, exact explicit retry and saved status are detailed above. `g11Workspace.test.mjs` covers pending/outcome/correction/finalization failures, nonselected workspace-wide failures, unresolved-progression guards, rapid/older write ordering, ordinary flush not retrying, exact retry without regeneration, export conflicts, transient-draft preservation/exclusion, and emergency-export restoration into a fresh workspace. Source inspection confirms transient evaluation inputs and queue state are not workspace snapshots supplied to export. |
| V10 | **Passed** | Browser reload during R010 verifies one pending attempt becomes interrupted and no second POST/automatic resume occurs; R006 provides explicit retry with new attempt ID. `analyticsApi.test.mjs` covers timeout/body interruption and uncertain outcomes; workspace/generation tests cover interrupted restore/retry, durable switching/reload and no false backend-termination claim. Source/UI evidence in `G11Workbench.tsx` and `g11Workspace.ts` covers unsaved warnings; abrupt-close durability limitation is documented above. |
| V11 | **Passed** | Actual-tab release/reacquisition/write evidence is in R03; R009 browser selection during active generation is in Stage C. `analyticsGeneration.test.mjs` and `g11Workspace.test.mjs` cover attempt/request identity, stale outcomes, intended selection, ownership/revision loss, duplicate Apply/finalization, safe completion during other generation and generation/import/restore exclusion. `exclusive lock settles an in-flight save before handover` covers save-before-release. |
| V12 | **Passed** | `g11Workspace.test.mjs` production-path historical fixtures cover 1.0.0 migration, exclusive ownership, atomic rollback, original storage preservation, blocked editing after failure, IDs/revisions/timestamps/artifacts/evaluations/events, terminal protection, null new fields, separate interrupted recovery, incompatible working artifacts and backup reminder. `historical restore is migrated before comparing and never invents positions` covers historical exports. Source inspection of `migrateResearchSession` confirms preservation of validated historical artifacts and histories. |
| V13 | **Passed** | Actual seven-session export and restore into a separate initially empty origin, with 7/7 stable session comparisons, are detailed above. `g11Workspace.test.mjs` covers identical/new/conflicting/equal-revision restore, historical normalization, emergency-export conflict checks and pending recovery. The new `emergency export restores the latest applied snapshot into a fresh workspace` production-path test covers the emergency artifact round-trip after injected autosave failure; browser comparison includes membership/order, exact text, revisions, provenance, histories, evaluations and terminal decisions. |
| V14 | **Passed** | R01 above records actual keyboard-only reflection selection, original/working review, classification native-select type-ahead, split, merge and final completion; both correction and decision dialogs restored focus on Escape. Actual browser labels/status text and source `role=status`/`aria-live` checks cover non-color status/uncertainty; viewport, long text, wrapping and near-limit selector observations are specified above. No broader conformance claim is made. |
| V15 | **Passed** | Existing browser evidence covers G1 pairwise, expert pairwise, lecturer demo, preparation/PDF/bundles and G1.1 persistence/export/recovery. The feedback-review route was opened with the synthetic fixture; review annotation, text edit, approval, transition to the next packet, local save, navigation away/back, resume and persisted edit/approval were verified in the browser above. `lecturerApi.test.mjs` and `lecturerPersistence.test.mjs` provide synthetic mocked API-mode coverage; live-provider integration was intentionally not attempted. |

## Stage A–C completion and Stage D outcome

Stage A–C are complete within the approved synthetic-only restrictions. V01–V15 have Passed evidence. Stage D passed one bounded Google Gemini operational smoke test after resolving the initial preflight blockers documented below. Stage E prepares documentation for review only; no merge, issue closure, M6 completion declaration, or M7 implementation occurred.

## Stage D — Authorized preflight and V16 result

**Authorization:** The user explicitly authorized Stage D on 2026-12-04, limited to Google Gemini `gemini-3.5-flash-lite`, at most one frontend generation request, at most three backend provider attempts, no frontend retries or batch generation, tracing disabled, loopback-only backend access through the supported same-origin proxy, and the approved synthetic reflection below. This authorizes this smoke test only.

**Approved input:** “Synthetic smoke-test reflection: Two learners had difficulty with a group task. Next time I will ask each group to restate the instructions.”

The initial preflight stopped before dispatch because the backend checkout was not at the pinned revision and credentials were unavailable to the launch environment. It sent **zero frontend requests and zero provider attempts**. The previously used corrected backend worktree was missing; a new clean detached worktree was prepared at the pinned revision. The developer then privately configured the credential, started the backend, and confirmed the authorized runtime settings.

| Preflight item | Result |
|---|---|
| Frontend baseline | **Passed:** exact frontend `1204b0e7888b3e5f8f20d705b3efff4d00aa4876`, tested from a separate detached worktree using existing local Node dependencies. The development branch is `copilot/g11-implement-multi-session-persistence`; the pre-existing untracked `docs/user-guide/` directory was preserved. |
| Backend baseline and provenance | **Passed:** clean detached worktree at `5318316482c4861be4746ce28545746cc21eda65`; locked Python dependencies installed, app import and provenance lookup verified. The listening process used that worktree and its Python environment. The original `m3-public-pilot` checkout at `89ca0d8e5f67e0035da09a4a9cb4f81339ac51b6` was not changed. |
| Provider, credentials and model | **Passed with human confirmation:** the developer confirmed the Gemini credential was available only to the backend and the authorized model was configured; no credential value was inspected or recorded. The pinned source defaults to `gemini-3.5-flash-lite`, and the returned artifact independently reports that model. The frontend server was launched with a cleared environment, without provider credentials. |
| Retry bound | **Passed:** pinned source limits analytics to `MAX_INFERENCE_ATTEMPTS = 3`; its provider adapter uses one transport attempt per invocation, with pinned tests asserting that configuration. Frontend retries and batch generation were not used. |
| Tracing and exporters | **Passed with human confirmation:** the developer confirmed `G1_ENABLE_TRACING=false` and the instructed tracing/exporter settings were unset or disabled. Runtime environment values and credentials were not read. |
| Loopback and proxy | **Passed:** backend listener on `127.0.0.1:18765`, frontend listener on `127.0.0.1:23177`; Vite was configured with the supported `/api/g1.1` same-origin proxy targeting the backend. The actual request reached that proxy and returned the backend provenance header. |
| Synthetic browser workspace | **Passed:** isolated origin with an empty research workspace; one synthetic reflection bundle was imported through the supported UI. The selected, durably stored prepared text was checked for exact equality with the approved input before consent and dispatch. |

| V16 evidence | Result |
|---|---|
| Frontend generation requests | **1** individual POST, no frontend retry or batch request. An in-browser observer captured the request and guarded against a second analytics dispatch. |
| Backend provider attempts | **Unverified:** the successful artifact and available safe operational evidence do not expose an exact attempt count. The configured maximum was three; no tracing or additional request was used to determine the count. |
| HTTP outcome / latency | **HTTP 200** through `http://127.0.0.1:23177/api/g1.1/analytics`; observed browser fetch-to-complete-response-body latency **1,195.5 ms**. Persisted frontend request timestamps span approximately 1,205 ms. |
| Request payload | Captured JSON contained exactly `document_id` and `reflection_text`; the synthetic document ID was `9b751657-c81c-44de-8b5a-8f46c7dc0001` and the text exactly matched the approved input. |
| Original artifact and offsets | **Passed:** the authoritative frontend `ReflectionAnalytics` schema validator accepted the original; document ID and original/document text matched exactly. Two ordered segments covered code-point offsets `[0,80)` and `[80,140)` contiguously, each substring matched, and concatenation reconstructed all 140 code points exactly. The approved input contains only ASCII, so this run does not independently exercise non-ASCII offset boundaries. |
| Metadata and provenance | Artifact metadata reports schema `1.0.0`, model `gemini-3.5-flash-lite`, prompt `1.1.0`, codebook `0.1.0`, and analysis timestamp `2026-12-04T10:17:41.189916Z`. Persisted schema provenance is `source_schema_version=1.0.0`, `source_commit=25cf9c5f3de3ef4b7d1da72fece8f93dc991ba98`; this schema source commit is distinct from the runtime generation backend commit. The returned `X-PReBi-Backend-Commit` and persisted `generation_backend_commit` both equal `5318316482c4861be4746ce28545746cc21eda65`. |
| Persistence and review | IndexedDB stored the original artifact identical to the response, generation metadata, and the successful request outcome with a single frontend attempt ID. The original was inspected in the actual review UI. |
| Local correction | Added one `UA` label to segment `s1` via the review UI as an operational correction, not a quality judgment. IndexedDB revision 3 retained a valid working artifact, exact reconstructed text and contiguous offsets, unchanged original, and one `reclassified` history record with before/after snapshots and actor `synthetic-wp7-smoke`; the new label is attributed to `lecturer`. The working state and history persisted after a browser reload. |
| Provider calls during review/correction | The browser observer recorded no additional analytics request during original inspection, correction, and history review. A defensive analytics-request interception during reload observed no attempted request. |
| **V16 status** | **Passed**, with backend attempt count unverified and non-ASCII offset boundaries not independently exercised by this approved input. |

This single operational smoke test does not establish scientific analytics quality, representative latency, production reliability, or remote deployment readiness.

## Stage E — Submission and recommendations

V17 is complete for submission: accepted work-package records, evidence and requirement traceability are consolidated above, stale implementation-report status is synchronized, and the concise [M6 handover](M6_HANDOVER.md) documents operational use and limitations. This documentation pass reviewed previously recorded test and browser evidence; it did not independently rerun those tests or repeat the provider request.

**M6 acceptance recommendation:** recommend acceptance within the approved local-first M6 scope, subject to independent review and explicit human acceptance of this submission and its stated limitations. WP7 and M6 remain open and are not declared complete.

**Merge-readiness recommendation:** the documented M6 baseline is ready for an independent merge decision after successful final review and human acceptance, subject to the stated limitations. Merging itself requires separate explicit authorization; this submission does not authorize or perform it.
