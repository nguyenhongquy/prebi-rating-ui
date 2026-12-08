# M8 WP7 implementation verification

**Status:** Candidate submitted for independent Gate B review. This report does not claim Gate B acceptance or human approval.

**Authority:** M8-WP7-GA-01, issue #15 comment 7509786431. **Baseline:** `91de7389b1f5a1b94796ffecfebd277db4265c6d`, branch `m5-uat-improvements`. The repository, branch, exact baseline and clean worktree were verified before implementation. Schema v1.4.0, accepted review semantics, immutable source artifacts, research-consent gates and pending M9 annotation conventions are preserved.

## Synthetic workspace and walkthrough

[`tests/wp7/fixtures.mjs`](../tests/wp7/fixtures.mjs) builds and validates a synthetic v1.4.0 workspace through the existing research contracts. All data is generated locally; the browser harness blocks API and external requests. The examples share one synthetic lecturer and bundle and use distinct sessions/reflections:

| Reflection | Scenario |
|---|---|
| R001 | Comparable pair, initially unassigned; actual UI assignment, paired evaluation, selection, baseline skip, final outcomes, preview and approval. |
| R002 | Incomplete paired-evaluation draft. |
| R003 | Submitted comparable evaluation awaiting practical selection. |
| R004 | Selected candidate with baseline unresolved. |
| R005 | Durable selected-feedback draft with baseline resolved; reload/resume. |
| R006 | Historical final-questionnaire response bound to an earlier revision while a later revision exists. |
| R007 | Approved annotated reflection with two confirmed process labels. |
| R008 | Rejected feedback with a reason. |
| R009 | Migrated historical feedback-only approval. |
| R010 | Incomplete pair with one successful and one failed generation record. |

Run `npm run test:wp7-browser` for the actual-interface walkthrough. It imports the synthetic workspace through the UI, performs R001's progression and durable failure/retry checkpoints, reloads R005, exercises R002 preference-A/select-B/revise/approve, R003 tie/select/revise/reset, R004 rejection and R006 questionnaire re-resolution, checks the consent-gated approved R007 projection, downloads an export and restores it in a fresh browser context, injects a failed workspace replacement and retries, transfers real same-origin Web Lock ownership, imports a valid bundle, and exercises keyboard focus/evidence navigation at a 390px viewport. `npm run test:wp7` validates the fixture and historical/projection contracts. The workspace is generated programmatically rather than stored as a potentially stale JSON snapshot.

## Implemented corrections

Browser verification reproduced two UI defects:

1. Workspace replacement surfaced “must be explicitly confirmed” as an error instead of opening the replacement-confirmation prompt. The UI matched a contiguous phrase that the workspace error message did not contain. The workspace error now uses the phrase expected by that existing confirmation branch. The browser test proves the first IndexedDB replacement transaction aborts without changing durable state, then counts and verifies the successful retry.
2. An approved terminal view could request student content before research consent and leave the view in a loading/error state after consent was granted. Terminal disclosure now waits for current consent and writable ownership, and retries when either changes. The other review-disclosure effect is skipped for terminal sessions to avoid competing durable disclosure operations.

No new dependency, production test hook, schema change, persistence architecture, real provider request, or research-methodology change was introduced.

## Executed verification

| Command | Result |
|---|---:|
| `npm test` | **503 passed, 0 failed** |
| `npm run test:wp3` | **11 passed, 0 failed** |
| `npm run test:wp4` | **36 passed, 0 failed** |
| `npm run test:cr01` | **279 passed, 0 failed** |
| `npm run test:wp6-browser` | **28 passed, 0 failed** |
| `npm run test:wp7` | **1 passed, 0 failed** |
| `npm run test:wp7-browser` | **14 passed, 0 failed** |
| `npm run build` | Passed; TypeScript check and Vite 8.3.2 production build. Existing chunk-size warning remains. |
| `git diff --check` | Passed |

Runtime: Node `v26.13.1`, Playwright `1.65.1` with the repository's existing installation in `docs/user-guide/node_modules`. Network access is blocked by the harness. Fault injection wraps the browser's real `IDBObjectStore.put` method and is not production code.

## Requirements-to-evidence traceability

| Requirement | Evidence and status |
|---|---|
| R01 / AC01 — integrated trajectories | **Partial.** Actual R001 UI covers assignment, paired evaluation, selection, baseline, final outcomes and approval; R002 covers preference A/select B/revise/approve; R003 covers tie/select/revise/reset; R004 covers baseline/final skip and rejection; R006 covers historical questionnaire re-resolution. R005–R010 provide reload, terminal and migration cases; R010's incomplete pair is verified in the UI as ineligible for modern review. The T04 blank-feedback rejection and explicit paired-skip path, T06 interrupted-request-before/after-selection journey, and T07 UI blocking of incomparable/historical single-generation pairs remain incomplete. |
| R02 / AC02 — exact artifacts, revisions and disclosure | R001 preview/approval is tied to the durable selected checkpoint; R005 reload preserves the durable draft and baseline reference; R006 fixture covers stale questionnaire revision history. Domain, WP3, WP4 and WP6 regressions pass. |
| R03 / AC02 — disclosure guards and accessible content | R001 injected failures block premature transition/disclosure; the R007 approved view preserves both labels and exact segment text. Full matrix of DOM/ARIA disclosure permutations is not established by this WP7 suite. |
| R04 / AC03 — immutable originals and locked analytics | R001 compares original paired artifacts and analytics before/after actual review and approval. |
| R05 — reload/resume | R005 reloads the actual app and compares its durable selected draft and questionnaire reference before/after reload. |
| R06 — failed persistence blocks success | R001 injects failures at assignment, paired submission, selection, baseline and approval; each exact candidate remains unavailable until retry. Atomic restore failure is separately exercised. |
| R07 — exact recovery, no duplicate events | R001 verifies exact retries and single assignment, paired-resolution and approval events. WP4 regression tests additionally cover already-durable terminal recovery without an extra physical write. |
| R08 — durable-write evidence | Browser instrumentation counts committed session-write transactions; workspace restore failure leaves the counter unchanged and successful retry increments it once. WP4 tests verify the already-durable recovery case. |
| R09–R10 / AC06 — Web Locks and ownership | Two pages share a browser context; the second is read-only while the first owns the lock, then takes ownership after closure and refreshes the durable edit before further work. |
| R11 — complete bundle import | Actual valid bundle file import succeeds and pre-existing review records remain unchanged. |
| R12–R13 / AC07–AC08 — workspace restore and atomicity | Actual v1.4.0 mixed-state restore; injected `put` failure leaves the prior workspace unchanged; a subsequent restore is confirmed by a committed-write count and the R101 session. |
| R14 / AC09 — export and fresh-context recovery | Actual approval export is downloaded, parsed and restored into a separate browser context; the durable approved session and decision artifact compare exactly. |
| R15 / AC10 — historical compatibility | R009 migration to feedback-only scope is asserted by domain tests and is present in the mixed-state workspace; historical content is not reinterpreted as annotated reflection. R010's incomplete pair remains exportable and cannot enter modern review through the UI. |
| R16 / AC11 — exact preview and two-label projection | Actual R001 preview and approval are exported/restored; R007 rendering and projection retain both `SW` and `UA` and the exact reflection text. R003 also exercises a tie and candidate B. |
| R17 / AC12 — keyboard/accessibility | Browser test verifies focus, Tab navigation and evidence-reference focus destination. Existing WP6 browser checks exercise keyboard editing and finalization. This is not a comprehensive WCAG audit. |
| R18 / AC12 — responsive UI | Browser verifies no horizontal overflow and a usable focus target at 390px. Broader viewport/device coverage remains for Gate B review. |
| R19 / AC13 — usability review | Engineering walkthrough finds workflow destinations and evidence-reference controls operable with keyboard; compact viewport has no horizontal overflow. Two defects found during this review are corrected above. No lecturer study or empirical usability claim was conducted. |
| R20 — bounded corrections | Only the demonstrated confirmation-message and consent-gated terminal-loading defects were changed. |
| R21 / AC15 — traceability | This table maps all R01–R25; inherited requirements and human-only criteria are identified separately rather than claimed as passed. |
| R22 / AC14 — regressions | Full, targeted WP3/WP4/CR-01/WP6-browser and WP7-browser, build and diff checks are reported separately. |
| R23 / AC15 — examples and walkthrough | The v1.4.0 synthetic builder and fourteen actual browser journeys are reusable. A manually conducted lecturer walkthrough remains a Gate B activity. |
| R24 / AC15 — reproducibility | Commands, baseline, fixture version, test counts and known boundaries are recorded here. Exact candidate commit and runtime versions are added after local commit/final checks. |
| R25 — research semantics | Fixtures retain distinct paired evaluation, selection, baseline, informed review, revision, final outcome and terminal decision states; existing domain tests enforce transition contracts. |

## Limitations and Gate B items

- WP7-AC01 is not complete: several approved trajectories are represented by domain fixtures rather than executed end-to-end through the interface. In particular, tie/alternate selection, reset, rejection and questionnaire revision/re-resolution need direct Gate B walkthrough or additional deterministic interaction coverage.
- The WP7 browser suite is focused coverage, not exhaustive failure injection at every checkpoint or every browser/OS IndexedDB failure mode. Web Locks are tested across same-origin tabs in one browser context.
- Usability evidence is an engineering walkthrough, not participant research. No effectiveness or acceptance claim is made.
- Annotation colors, multilabel presentation and uncertainty presentation remain pending M9-WP1 and human approval. WP7 does not finalize those conventions.
- Independent Gate B review and explicit human acceptance are still required.

The inherited verification runs also exercise the accepted WP3 transition and disclosure contracts, WP4/CR-01 durable finalization/recovery, WP6 correction flows, and D11 rubric-guidance provenance and mismatch withholding. These are regression evidence from their respective suites, not new WP7 browser scenarios. AC01 and the remaining R01 trajectory gaps above require explicit reviewer disposition before human Gate B acceptance.

### Inherited acceptance evidence

| Approved source | Executed evidence |
|---|---|
| Parent AC01–AC32 and accepted WP3/WP4 contracts | `npm test` (503/503), `npm run test:wp3` (11/11), `npm run test:wp4` (36/36), and `npm run test:cr01` (279/279). These preserve previously accepted contracts; they are not a claim that the WP7 browser suite individually replays all 32 parent criteria. |
| WP6-CR-01 CR-R01–R07 and correction regressions | `npm run test:wp6-browser` (28/28), plus the WP6/domain tests within the full and CR-01 runs. The WP7 increment adds only the demonstrated terminal-consent and restore-confirmation fixes. |
| D11 authoritative rubric guidance | The inherited WP6 browser suite includes exact-provenance display and mismatch/digest-failure withholding cases; the same-origin synthetic browser harness blocks provider/network requests. |
| Cross-milestone M8-CR-01 | `npm run test:cr01` (279/279), `npm run test:wp3` (11/11), and `npm run test:wp4` (36/36); these validate the inherited contracts separately from WP7 UI journeys. |
