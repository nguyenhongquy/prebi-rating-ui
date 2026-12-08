# M8 WP7-CR-01 verification report

**Status:** Candidate for independent Gate B review; human walkthrough and acceptance are not complete. Authority: [WP7 Gate A](https://github.com/nguyenhongquy/prebi-rating-ui/issues/15#issuecomment-7509786431), [WP7-CR-01](https://github.com/nguyenhongquy/prebi-rating-ui/issues/15#issuecomment-7515140125), and the inherited authorities linked therein. The user authorized this correction. Repository, branch `m5-uat-improvements`, clean worktree and exact baseline `cf550f7ea6980b8dac22f5ad4d10d2a8204e70dc` were verified before editing. The predecessor WP7 implementation commits are `1b466524b4cea41e59a0d40839a01ab79214fa0c` and `cf550f7ea6980b8dac22f5ad4d10d2a8204e70dc`. The correction is contained in the local commit containing this report; `git log -1` identifies it without a self-referential hash.

No production code, dependency, research instrument, schema, persistence architecture or methodology was changed in this correction. The predecessor's two demonstrated fixes (workspace replacement confirmation wording and consent/ownership-gated terminal loading) remain in place. N01 typed-error refactoring remains deferred.

## Synthetic examples and execution

[`synthetic-workspace.json`](../tests/wp7/synthetic-workspace.json) is a reusable v1.4.0 export with ten distinct synthetic sessions sharing one lecturer/bundle. [`generateWorkspace.mjs`](../tests/wp7/generateWorkspace.mjs) builds from accepted fixtures, parses contracts and restores/compares all ten sessions through `G11Workspace`; `npm run generate:wp7-workspace` regenerates it with new synthetic IDs. [`wp7.test.mjs`](../tests/wp7.test.mjs) validates the supplied file; `WP7 restores the validated mixed-state...` restores and independently compares every session through the real UI and IndexedDB. [`M8_WP7_LECTURER_WALKTHROUGH.md`](./M8_WP7_LECTURER_WALKTHROUGH.md) describes the ten states and safe dedicated-profile restoration. No real data or provider calls were used.

The browser harness runs an actual local Vite application and Chromium, blocks external/API requests, captures page errors for all tabs, and intercepts real IndexedDB operations without production hooks. Each browser context is isolated except deliberate same-origin Web Locks tests. Exact failed candidates are captured before an injected `put` failure and independently compared with durable reads after retry. Emergency downloads are parsed, restored through the UI in fresh contexts and compared exactly. This is targeted synthetic fault injection, not simulation of every OS or hardware failure.

## Correction traceability

Evidence shorthand below refers to exact test titles in [`wp7.browser.test.mjs`](../tests/wp7.browser.test.mjs) (B7), [`wp6.browser.test.mjs`](../tests/wp6.browser.test.mjs) (B6), [`wp3.test.mjs`](../tests/wp3.test.mjs) (W3), [`wp4.test.mjs`](../tests/wp4.test.mjs) (W4), [`researchContracts.test.mjs`](../tests/researchContracts.test.mjs) (RC), [`g11Workspace.test.mjs`](../tests/g11Workspace.test.mjs) (WS), and [`feedbackContracts.test.mjs`](../tests/feedbackContracts.test.mjs) (FC). Titles or numbered test groups below identify assertions, not merely suite names.

| Correction | Executable evidence / limitation |
|---|---|
| CR-R01 | T01 B7 `R001 actual parent workflow`: prefer/select A, approve R0; T02 `preference A may select and revise B`; T03 `tied paired evaluation` submits a tie, selects B, edits and resets with durable revision history; T04 `skips paired and questionnaires` rejects blank feedback; T05 `preserves an R1 final evaluation` resolves R1, revises, resolves R2 and approves exact R2; T06 R001 injects failures and fresh-context emergency recovery before/after durable selection and exact terminal retry; T07 `incomplete historical pair` and `incomparable and historical single-generation records` block entry, with exports. |
| CR-R02 | B7 R001 captures assignment, paired submission, selection, baseline and approval candidates; `failed checkpoint` and `skips paired and questionnaires` cover checkpoint, final and rejection. Tests compare complete candidates to independent durable reads, gate earlier disclosure/terminal status and check relevant event uniqueness. R001 downloads and restores failed assignment, selection and baseline candidates; B6 `emergency export and retry preserve the exact failed candidate` adds focused recovery. |
| CR-R03 | B7 `WP4-T46 already-durable recovery` uses real IndexedDB `put` instrumentation: monotonic attempted session writes, completed session-write transactions and separate metadata-write attempts; a context switch after the terminal transaction commits triggers recovery. It asserts exact candidate equals durable and recovered state, one approval event, and all counters unchanged by retry. W4 `context change after terminal write` separately checks monotonic in-memory attempts and successful operations; these are not presented as physical writes. |
| CR-R04 | B6 `blinded comparison and selected baseline with assignment 0/1` checks both A/B mappings, complete rendered markup including ARIA attributes, internal IDs/provenance and digest absence at comparison/baseline, and exact questionnaire wording. W3 `all disclosure selectors filter internal identity and provenance sentinels` tests filtering; B7 R001, `failed checkpoint`, `skips paired and questionnaires` test durable predecessor, exact retry and success gating. D11 evidence is below. |
| CR-R05 | M7 cross-repository checks and B01–B05 synthetic browser integration were run against accepted backend `52b9a55704a9f9219ab262f99f92012093c9d80f`; commands and results below. The readiness locator in two existing M7 scripts was updated to the actual exact accessible button name after an initial obsolete-selector failure. No backend changes or real providers. |
| CR-R06 | Individual parent and WP7 matrices, inherited WP6 and D11 evidence, usability register, validated JSON and walkthrough are below. Human walkthrough, independent review and explicit Gate B acceptance remain open. |
| N02–N05 | B7 `lock is exclusive...` always closes context even after both pages close; harness collects second-page errors. `cancelling workspace replacement` checks exact full durable preservation. B7 `keyboard and narrow viewport` tests Enter on S1, focus, 390/1440px overflow; B6 `keyboard editing, exact questionnaire and evidence destinations lead to durable approval` tests keyboard editing and Enter finalization. This report supersedes stale predecessor counts and gaps. |

## Parent AC01–AC32

These are executable evidence references or expressly identified human checks, not a declaration of final acceptance.

| AC | Assertion |
|---|---|
| 01 | FC `pair comparison... detects mismatched shared configuration`; B7 `incomparable and historical single-generation...` and `incomplete historical pair...`. |
| 02 | B7 R001 compares original conditions and analytics before/after; `tied paired evaluation` compares original conditions; `feedbackGeneration.test.mjs` `paired history binds request events, exact analytics references, and the permanent lock`. |
| 03 | W3 `WP3-T01–T04` checks both random draws, bijection, idempotency; B7 R001 failed assignment blocks candidate display. |
| 04 | B6 both `blinded comparison...` permutations; W3 `all disclosure selectors filter...`. |
| 05 | W3 `WP3-T06–T14`; B7 `preference A may select and revise B` blocks incomplete submission. |
| 06 | W3 `WP3-T06–T14` and `WP3-T15–T25`; B7 `preference A...` and `tied paired evaluation...`. |
| 07 | W3 `WP3-T06–T14`; B7 `skips paired and questionnaires...`. |
| 08 | W3 `WP3-T06–T14`; B7 R001 failed submission prevents selection until exact retry. |
| 09 | W3 `WP3-T15–T25`; RC `M8 selected condition and mapping cannot change after assignment`; B7 `preference A...`. |
| 10 | RC `WP2-T01–T02`; [`wp6.test.mjs`](../tests/wp6.test.mjs) `WP6-CR-R06: unselected original is disclosed only after baseline resolution`. |
| 11 | W3 `WP3-T15–T25`; B7 R001 failed baseline prevents informed review; B6 both `blinded comparison...` tests check questions. |
| 12 | RC `CR-R04: a resolved baseline evaluation cannot change...`; B6 `keyboard editing... evidence destinations...`. |
| 13 | FC `editable projection is independent and accepts manual score changes without changing generated originals`; RC `M8 preserves permissive manual assessment and incomplete feedback in v1.3`. |
| 14 | RC `WP2-T10–T13`; B6 `assessment reset preserves a newer edit to feedback...`; browser routes block API calls. |
| 15 | RC `WP2-T04–T06` and `M8 preserves permissive manual assessment...`; B6 `rapid edits and concurrent blur persistence...`. |
| 16 | RC `WP2-T07–T09` and `WP2-T26–T27`; B7 `failed checkpoint...`. |
| 17 | RC `WP2-T10–T13` and `WP2-T14–T18`; B7 `tied paired evaluation...`; B6 `assessment reset preserves a newer edit...`. |
| 18 | W3 `WP3-T26–T41`; W4 `WP4-CR preference and readiness do not determine the selected terminal decision`. |
| 19 | B6 `blinded comparison...` and `keyboard editing, exact questionnaire...` compare labels/scales with versioned definitions. |
| 20 | W3 `WP3-T39–T40: WP2-N01...`; B7 `preserves an R1 final evaluation...`. |
| 21 | W4 `WP4-CR outdated final questionnaire cannot satisfy current checkpoint`; B7 `preserves an R1 final evaluation...`. |
| 22 | W4 `WP4 approval rejects blank content while rejection permits it`; B7 `skips paired and questionnaires...`. |
| 23 | W4 `WP4 approval and rejection preserve exact checkpoint and decision semantics`; B7 `preserves an R1 final evaluation...`. |
| 24 | W4 `WP4-CR failed terminal writes block all dependents and retry the exact stored candidate`; B7 R001 and `WP4-T46 already-durable recovery...`. |
| 25 | W4 `WP4-CR2 approved and rejected sessions reject all terminal mutation paths`; B7 `restored approved terminal is read-only...`. |
| 26 | [`studentFeedbackProjection.test.mjs`](../tests/studentFeedbackProjection.test.mjs) `CR01 projects complete Unicode segments... without internal metadata` and `WP5-T07–T08`. |
| 27 | W4 `WP4-CR exact approved reference and durable mismatch fail closed` and `WP4-CR revised approval resolves only latest selected content...`. |
| 28 | B7 `restores the validated mixed-state...`, `two-label student projection...`, `failed workspace replacement...`; WS `repeated baseline and final drafts persist through workspace save, export and restore`. |
| 29 | W3 `WP3-T51`; W4 `CR01 migration preserves historical approval and restore never broadens its content`; B7 `incomparable and historical single-generation...`. |
| 30 | B7 `lock is exclusive...`, `WP4-T46 already-durable recovery...`, R001 emergency recovery; B6 `failed pending tab navigation resumes only after exact retry and checkpoint`. |
| 31 | B6 both `blinded comparison...`, `keyboard editing...`; B7 `keyboard and narrow viewport...` and R001. Representative coverage, not a comprehensive accessibility audit; human assessment remains open. |
| 32 | Final commands below; human walkthrough and independent Gate B review/acceptance remain open. |

## WP6 corrections, D11 and cross-milestone CR01

| Requirement | Exact evidence |
|---|---|
| WP6 CR-R01 | B6 `historical submitted final questionnaire...` and `historical skipped final questionnaire...`; B7 `preserves an R1 final evaluation...`; W3 `WP2-N01...`. |
| CR-R02 | B6 `rapid edits and concurrent blur persistence...`, `reset completion cannot erase a newer edit...`, `assessment reset preserves a newer edit...`. |
| CR-R03 | B6 `parent session switch checkpoints an autosaved review draft`, `parent normal export...`, `parent initiates an emergency download...`, `parent route change...`, `failed pending tab navigation...`; B7 R001 fresh-context emergency restores. |
| CR-R04 | B6 `blinded comparison...` and `keyboard editing, exact questionnaire...` compare actual labels and scale options to questionnaire files. |
| CR-R05 | B6 `keyboard editing, exact questionnaire and evidence destinations...` checks lecturer and preview destinations; B7 `keyboard and narrow viewport...` activates S1 with Enter. |
| CR-R06 / D11 | [`wp6.test.mjs`](../tests/wp6.test.mjs) `WP6-CR-R06...`; B6 `selected artifact provenance resolves the exact approved rubric anchors and scoring rules` checks the bundled rubric SHA-256 `a44919040b64274985d3a086441ac41f07e58d716175336b4825c64f5d2fbcc0`, every anchor and scoring rule. B6 `mismatched rubric...` covers ID/version/hash, and `rubric digest failure`/`digest mismatch` withhold guidance. Baseline gating is checked by both blinded tests. |
| CR-R07 | B6's historical questionnaire, rapid/concurrent persistence, parent session switch, emergency export, exact questionnaire, evidence destinations, blinded comparison, approval, blank rejection and keyboard tests above cover the requested representative scenarios. B7 adds real IndexedDB and parent integration. |
| Cross-milestone M8-CR01 | [`studentFeedbackProjection.test.mjs`](../tests/studentFeedbackProjection.test.mjs) `CR01 projects complete Unicode segments...`, `CR01 projection rejects dangling...`; W4 `CR01 migration preserves historical approval...` and `CR01 requires scope...`; B7 `two-label student projection survives preview, approval export and fresh-context restore`. Historical feedback-only scope stays unchanged. |

## WP7 Gate A R01–R25, decisions and criteria

| Requirements | Evidence |
|---|---|
| R01–R04 | CR-R01/R02/R04 above; B7 R001 compares the complete original condition records (including provenance/request histories) and locked analytics. |
| R05–R08 | B7 `reload resumes...`, R001 and `failed checkpoint...`, `WP4-T46 already-durable recovery...`. |
| R09–R10 | B7 `lock is exclusive across same-origin tabs and ownership transfer refreshes before editing`. |
| R11–R14 | B7 `complete valid bundle import...`, `restores the validated mixed-state...`, `failed workspace replacement...`, R001 download/fresh restore; `cancelling workspace replacement...`. |
| R15–R16 | W4 `CR01 migration preserves historical approval...`; B7 `two-label student projection...`, R001 preview/approval/export/restore. |
| R17–R20 | B6 `keyboard editing...`, B7 `keyboard and narrow viewport...`, usability register below. No new production fix in this correction; broader changes require human authorization. |
| R21–R25 | Parent/WP6/CR01 matrices, commands, JSON and walkthrough in this report. Selection, baseline, informed edits, revisions, final outcomes and terminal approval are distinct; informed assessment is not independent assessment. |

TD01–TD10: verification first; existing Node/Playwright fixtures; real app and IndexedDB; retained WP6 component race harness; test-only fault interception; same-context tabs/Web Locks; fresh-context restore; unchanged v1.4.0 semantics; bounded accessibility work; this consolidated report. No new dependency or production hook.

| WP7 criterion | Evidence / status |
|---|---|
| AC01 | CR-R01 seven trajectories above. |
| AC02 | B6 two disclosure permutations; B7 R001 failure/restore gates and `reload resumes...`. |
| AC03 | B7 R001 original conditions and locked analytics exact equality. |
| AC04 | B7 R001, checkpoint, final and rejection exact candidate/unique-event assertions. |
| AC05 | B7 `WP4-T46 already-durable recovery...`, physical counters. |
| AC06 | B7 `lock is exclusive...`. |
| AC07 | B7 `complete valid bundle import...` and `restores the validated mixed-state...`. |
| AC08 | B7 `failed workspace replacement aborts...` and `cancelling workspace replacement...`. |
| AC09 | B7 R001 and `two-label student projection...` downloads and fresh restores. |
| AC10 | W4 `CR01 migration...`; B7 historical/incomplete/incomparable cases. |
| AC11 | B7 R001 and `two-label student projection...`; W4 `WP4 exact revised preview and approval preserve student text and isolate metadata`. |
| AC12 | B6 `keyboard editing...`; B7 `keyboard and narrow viewport...`; representative, not comprehensive. |
| AC13 | Engineering usability register below; no lecturer study conducted. |
| AC14 | Final executed commands below. |
| AC15 | Matrices, fixture, walkthrough and reproducibility details in this report. |
| AC16 | **Pending:** independent review, human walkthrough and explicit human Gate B acceptance. |

## Prioritized usability register (R19)

| Priority / classification | Question and finding | Disposition |
|---|---|---|
| P1 / confirmed, corrected in predecessor | Can users restore and see the next action? Restore confirmation previously surfaced as an error; consent-gated approved view could remain loading. Both narrow fixes are retained; B7 replacement and two-label terminal tests exercise them. | Review during human walkthrough. |
| P2 / recommendation | Can evidence be followed without losing context? S1 focuses the intended lecturer/preview segment (B6/B7 keyboard checks). Discoverability and repeated return-to-context effort were not evaluated by a lecturer. | Human walkthrough; do not infer usability acceptance. |
| P2 / recommendation | Are original, current and preview distinguishable? The UI offers separate views and reset; B7 tests current edit, reset and exact preview, but comprehension has not been measured. | Human walkthrough; record confusion before proposing changes. |
| P2 / recommendation | Are mandatory versus optional actions clear? Existing labels distinguish explicit questionnaire skip from selection/outcomes; tests verify gates and exact wording, not user comprehension. | Human walkthrough; do not change instrument wording. |
| P2 / recommendation | Can users pause and finish without unnecessary navigation? B6 navigation checkpoint/export and B7 reload verify persistence; navigation burden has not been evaluated by a lecturer. | Human walkthrough. |
| P1 / consequential, approval required | Any change to phase order, required interactions, selection, two-panel layout, questionnaire semantics or research measures would change the approved workflow. | Escalate; no redesign implemented. |

## Executed verification and boundaries

Domain commands run sequentially because the runner writes shared temporary modules. All examples and the M7 model are synthetic. Initial M7 B01 attempts failed because the prior text locator no longer matched the current UI; the revised exact accessible-button locator is an actual readiness assertion and B01–B05 subsequently passed.

| Command | Result |
|---|---|
| `npm test` | 503 passed, 0 failed |
| `npm run test:wp3` | 11 passed, 0 failed, including WP2-N01 |
| `npm run test:wp4` | 36 passed, 0 failed |
| `npm run test:cr01` | 279 passed, 0 failed |
| `npm run test:wp6-browser` | 29 passed, 0 failed |
| `npm run test:wp7` | 2 passed, 0 failed |
| `npm run test:wp7-browser` | 19 passed, 0 failed |
| `npm run build` | Passed; existing large-chunk warning retained |
| `PREBI_G1_BACKEND_PATH=../prebi-g1-backend node tests/m7_wp7/run_cross_repo.mjs` | 4 passed, 0 failed |
| `PREBI_G1_BACKEND_PATH=../prebi-g1-backend node tests/m7_wp7/verify_integration.mjs` | B01–B05 passed |
| `git diff --check` | Passed |

No tests skipped. Node `v26.13.1`, Playwright `1.65.1`, Chromium `159.0.8154.6`; M7 backend branch `m7-feedback-generation`, accepted exact commit above, clean checkout. Frontend correction baseline is above and the final candidate is the local commit containing this report. M7 integration reported 28 synthetic feedback model invocations, 24 feedback HTTP responses, one synthetic analytics invocation, zero blocked external HTTP, WebSockets or page errors. It isolates a synthetic backend and blocks external network; no real LLM/provider requests. See scripts for reproducible lifecycle and assertions.

Remaining limitations: independent Gate B and human lecturer walkthrough remain open; the evidence is synthetic, not a research effectiveness or comprehensive WCAG claim. Browser fault injection is targeted and cross-tab coverage uses one browser/context; provider operations and M7 security/acceptance qualifications remain unchanged. Semantic anonymization is not guaranteed. M9-WP1 and separate human approval still govern final annotation colors, multilabel/uncertainty presentation and PDF/export extensions. No push, merge, issue closure or deployment is authorized by this increment.
