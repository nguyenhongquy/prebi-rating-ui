# M7 WP7 — Integrated verification and handover

**Status:** Verification evidence prepared for independent review and human Gate B. M7 acceptance is not claimed.

**Authority:** [FE #34](https://github.com/nguyenhongquy/prebi-rating-ui/issues/34), approved Gate A comment [M7-WP7-GA-01](https://github.com/nguyenhongquy/prebi-rating-ui/issues/34#issuecomment-7462810015), FE dual-generation amendment [#7444889410](https://github.com/nguyenhongquy/prebi-rating-ui/issues/34#issuecomment-7444889410), backend dual-generation amendment [#7444977720](https://github.com/nguyenhongquy/prebi-g1-backend/issues/9#issuecomment-7444977720), backend WP4a Gate A [#7444985626](https://github.com/nguyenhongquy/prebi-g1-backend/issues/20#issuecomment-7444985626), backend design v0.5 TD14–TD20, and M8 amendment [#7444899011](https://github.com/nguyenhongquy/prebi-rating-ui/issues/15#issuecomment-7444899011). Amendments supersede conflicting single-generation assumptions.

## Executive result

Cross-repository schema, fixture and semantic checks pass. Both repository regression suites and builds pass. A synthetic browser probe using the production frontend build, the configured Vite proxy and the real FastAPI app reproduced a blocking route mismatch:

- Frontend request: `POST /api/v2/feedback`.
- Configured generic proxy rewrite: `/v2/feedback`.
- Backend route: `POST /api/v2/feedback`.
- Observed proxied response: HTTP 404; zero model invocations.

Direct loopback requests to the actual FastAPI route succeeded with the injected scripted model and verified artifact/header commit provenance. Four such calls also verified the approved G1/G1.1 model-input contrast. They were not real-provider calls.

**Recommendation:** Do not accept M7 at Gate B until the proxy mismatch is separately authorized, corrected and the blocked integrated cases are rerun. No production correction was made here.

## Phase 0 — completed before implementation

| Repository | Branch / local and remote HEAD | State and ancestry |
| --- | --- | --- |
| FE `nguyenhongquy/prebi-rating-ui` | `m5-uat-improvements` / `f58b28e333a7c917dae530f778305d55a0957a44` | Clean worktree; local HEAD matched `origin/m5-uat-improvements`; approved WP7 baseline matches the Gate A SHA. The approved WP5 start `390f6aabf7ccd81252f40d6578897cf5b20331bd` is an ancestor. |
| BE `nguyenhongquy/prebi-g1-backend` | `m7-feedback-generation` / `52b9a55704a9f9219ab262f99f92012093c9d80f` | Clean worktree; local HEAD matched `origin/m7-feedback-generation`; approved WP1 start `89ca0d8e5f67e0035da09a4a9cb4f81339ac51b6` is an ancestor. |

Confirmed `package-lock.json`, `uv.lock`, the configured `npm` and `uv` commands, the `FeedbackService(model_factory=..., rate_limit_path=...)` injection seam, the Vite API proxy, backend-owned schema generation, and clean-worktree backend provenance. `get_backend_commit()` reads the backend source repository, requires a tracked source file and rejects dirty/untracked worktrees. No provenance check was bypassed.

Runtime versions: Node `v26.13.1`, npm `11.20.0`, Python `3.13.14`, uv `0.13.9`; integrated browser probe: Playwright `1.65.1`, Chromium `159.0.8154.6`.

## Evidence and commands

### Baseline / full regression

| Repository and command | Result |
| --- | --- |
| FE `npm ci` | Completed from lockfile. npm reported 2 audit findings (1 moderate, 1 high) and an install-script notice for `fsevents`; no dependency changes or audit fixes were made. |
| FE `npm test` | **394 passed, 0 failed.** Existing PDF.js legacy/font warnings were emitted. |
| FE `npm run build` | Passed; Vite `8.3.2`. Existing non-failing warning: a minified chunk exceeds 500 kB. |
| BE `uv sync --frozen` | Passed; 53 packages checked. |
| BE `uv run --frozen pytest` | **332 passed.** |
| BE `uv build --wheel` | Passed; built `prebi_g1_backend-0.1.0-py3-none-any.whl`. |
| BE `uv run --frozen python scripts/generate_feedback_schema.py --check` | Passed; schema 1.0.0 current. |
| BE `uv run --frozen python scripts/generate_feedback_schema.py --version 1.1.0 --check` | Passed; schema 1.1.0 current. |

### D01 — cross-repository contracts (C01–C08)

Retained harness: [`tests/m7_wp7/run_cross_repo.mjs`](../tests/m7_wp7/run_cross_repo.mjs), [`tests/m7_wp7/cross_repo.test.mjs`](../tests/m7_wp7/cross_repo.test.mjs), and [`tests/m7_wp7/backend_validate.py`](../tests/m7_wp7/backend_validate.py).

Command:

```sh
PREBI_G1_BACKEND_PATH="../prebi-g1-backend" node tests/m7_wp7/run_cross_repo.mjs
```

Result: **3 passed, 0 failed.**

| Requirement | Evidence |
| --- | --- |
| C01–C02 | Regenerated/checks passed for backend schemas 1.0.0 and 1.1.0. FE copy metadata names BE commit `52b9a55704a9f9219ab262f99f92012093c9d80f`; both schema files and every fixture file/path compared byte-for-byte to that clean backend checkout. |
| C03 | Canonical 1.0.0 and both 1.1.0 condition request/artifact fixtures exercised through FE validators and backend Pydantic/output validation. |
| C04–C05 | Eight executable mutations rejected by both implementations: unsupported condition, changed reflection text, condition/document/reference mismatch, invalid score, unknown evidence segment and invalid timestamp. |
| C06 | FE pair domain accepted a complete comparable synthetic pair, marked a missing condition incomplete and identified a complete mismatched-source pair as non-comparable. Pair comparability is FE-owned, not duplicated in the backend. |
| C07 | Historical 1.0.0 schema/artifact fixtures remain valid; the full backend suite includes the legacy API and artifact coverage. |
| C08 | Exact leading whitespace, combining marks, emoji and segment text were preserved. Both semantic validators accepted 15,000 Unicode code points and rejected 15,001. FE API tests cover the 2,411,745-byte exact boundary; backend API tests cover that limit and reject an over-limit body. |

Zero-commit fixture values were allowed only for schema/canonical fixture validation. Runtime semantic tests used nonzero synthetic identity. The direct integrated API artifacts used the actual clean backend commit and verified response header.

### D02 / D05 — integrated route and generation method

Retained development-only harness: [`tests/m7_wp7/backend_launcher.py`](../tests/m7_wp7/backend_launcher.py) and [`tests/m7_wp7/verify_integration.mjs`](../tests/m7_wp7/verify_integration.mjs).

Command (after `npm run build`):

```sh
PREBI_G1_BACKEND_PATH="../prebi-g1-backend" node tests/m7_wp7/verify_integration.mjs
```

The harness refuses a dirty or unexpected backend commit and an occupied port 8000. It launches the actual FastAPI app on loopback with `FeedbackService`'s scripted model factory, an isolated rate-limit file and synthetic credentials only. It removes provider/tracing credentials, disables tracing, serves production `dist` assets, routes browser API requests through the configured Vite proxy, blocks browser requests outside the loopback test origin, blocks WebSockets, and deletes temporary state on exit. The backend launcher writes only request paths/statuses and prompt hashes.

Observed result:

```text
FE POST /api/v2/feedback -> Vite rewrite /v2/feedback -> FastAPI 404
FastAPI model invocations for that proxied request: 0
Direct FastAPI POST /api/v2/feedback: 4 synthetic successes
Artifact backend_commit == X-PReBi-Backend-Commit == 52b9a55704a9f9219ab262f99f92012093c9d80f
G1 prompt invariant across analytics-only variants: true
G1.1 prompt differs across those variants: true
Blocked external browser HTTP requests: 0; WebSockets: 0; page errors: 0
Real-provider calls: 0
```

The four direct requests exercised both conditions using the same reflection text, segment IDs/boundaries/order, reference, rubric, prompt and model configuration; only a valid process-label annotation differed between the two synthetic source variants. These calls verify backend behavior and input contrast, **not** FE paired orchestration, persistence or a live provider. No participant data was used.

### D02 — I01–I08 scenario traceability

| Scenario | Evidence / result |
| --- | --- |
| I01 prepared reflection through mocked analytics, lecturer confirmation and pair | Existing FE analytics/workspace tests cover the deterministic state transitions. Browser-level workspace setup was not performed. |
| I02 individual G1 then G1.1 | Four direct scripted FastAPI calls succeeded and verified each condition, but the FE proxy call failed at F01; paired individual dispatch through FE is blocked. |
| I03 mixed sequential batch | FE queue/domain tests cover sequential paired tasks; no integrated batch browser run. |
| I04 partial success both directions and missing-only retry | FE lifecycle tests cover preservation and missing-condition-only retry; no integrated browser retry because of F01. |
| I05 complete non-comparable pair preserved and comparison blocked | FE pair-domain test detects a complete mismatched source and marks it non-comparable; no integrated comparison UI run. |
| I06 ineligible/historical zero dispatch | FE eligibility/history and BE invalid-request tests pass; no integrated UI dispatch counter scenario. |
| I07 reload/export/restore | FE workspace persistence/migration tests pass; no generated pair was restored in the browser. |
| I08 M8 readiness boundary without premature trajectory | FE pair-readiness tests preserve the boundary; no browser-level M8 workflow was entered. |

### D03 — R01–R12 recovery traceability

| Scenario | Existing deterministic evidence |
| --- | --- |
| R01 invalid request, zero invocation | BE request validation/API tests and FE request validation tests. |
| R02 temporary provider exhaustion, maximum three attempts | BE feedback service/API retry-exhaustion tests. |
| R03 invalid output exhaustion | BE invalid-output exhaustion tests; FE maps the safe terminal error. |
| R04 timeout/transport unknown outcome, no automatic retry | FE `feedbackApi.test.mjs` timeout and transport cases. |
| R05 stale/mismatched response | FE API/context validation and coordinator stale-attempt tests. |
| R06 workspace ownership loss | FE paired-generation ownership-loss cases. |
| R07 pending-save failure, zero dispatch | FE lifecycle pending persistence-barrier cases. |
| R08 outcome-save failure, exact retry without redispatch | FE lifecycle exact-outcome save/recovery cases. |
| R09 cooperative pause/resume | FE queue and presentation tests; no integrated browser queue run. |
| R10 competing queue actions | FE shared queue/lease and coordinator exclusion tests. |
| R11 analytics/feedback shared generation lease | FE shared lifecycle/workspace tests. |
| R12 consent withdrawal | FE consent-withdrawal test confirms no subsequent condition dispatch. |

These are deterministic tests, not browser-level recovery evidence; F01 prevents completing the integrated scenarios.

### D04 — P01–P07 integrity traceability

| Requirement | Evidence / boundary |
| --- | --- |
| P01 prepared text and original analytics unchanged | Existing M6 contract/workspace regressions and WP7 Unicode/source checks. |
| P02 exact same permanently locked confirmed snapshot | FE lifecycle tests cover locking/retry source identity; contract mutation tests reject source mismatches. |
| P03 immutable successful originals/no regeneration | FE lifecycle tests preserve successful conditions and retry only missing conditions. |
| P04 actual backend commit equals response header and artifact provenance | Four direct synthetic FastAPI responses matched artifact provenance, response header and clean backend HEAD. |
| P05 independent histories/events | FE research-session/workspace contract and persistence tests. |
| P06 independent editable projection without selected trajectory | FE contract tests preserve an independent projection; WP7 did not initialize an M8 trajectory. |
| P07 privacy-safe errors, no tracing or unexpected network | FE/BE safe-error and tracing tests; harness disabled tracing, used only synthetic credentials, blocked browser external HTTP/WebSockets and observed zero blocked traffic. No broader security audit is claimed. |

### D05 — M01–M05 methodology traceability

| Requirement | Evidence / boundary |
| --- | --- |
| M01 shared prompt 3.0.0 and rubric 1.3.0 | Backend service/resource provenance and full generation tests passed. |
| M02 identical text/segmentation/order/configuration/resources | Direct synthetic requests used the same prepared text and segmentation; backend resource/config tests passed. |
| M03 annotation-only metamorphic contrast | Actual backend prompt hashes were identical for G1 variants and differed for G1.1 variants. The requests differed only in process-label annotation. |
| M04 strict output/evidence validity | Backend output validation tests and FE artifact semantic mutations passed. |
| M05 no mechanical score assignment | Static path review found outputs are generated through the approved prompt/model runner and validated, rather than scores being assigned from analytics fields. This is not a qualitative or empirical pedagogical finding; mocked outputs cannot establish generated-feedback quality. |

### D06 — H01–H06 compatibility traceability

| Requirement | Evidence |
| --- | --- |
| H01 full backend suite | 332 backend tests passed. |
| H02 backend wheel and frontend production build | Backend wheel and FE production build passed. |
| H03 historical G1 endpoint/artifact | Backend legacy endpoint and FE G1 regression tests passed. |
| H04 M6 analytics, questionnaires, corrections and confirmation | Included in the full 394-test FE and 332-test BE suites. |
| H05 mixed-version migration and lossless restore | Existing FE workspace migration/restoration tests passed; no new migration was introduced. |
| H06 inherited/new limitations | F01 and pre-existing warnings/operational constraints are recorded in this report. |

### Existing deterministic and regression evidence

The full suites above exercised existing focused coverage in:

- FE [`tests/feedbackApi.test.mjs`](../tests/feedbackApi.test.mjs): request/response semantics, limits, safe errors, malformed/stale provenance, timeout and uncertain transport without automatic retry.
- FE [`tests/feedbackGeneration.test.mjs`](../tests/feedbackGeneration.test.mjs): eligibility, permanent source locking, individual/sequential paired tasks, partial success, missing-only retry, lease/ownership exclusion, pause/resume, consent withdrawal, interruption and pending/outcome persistence recovery.
- FE [`tests/g11Workspace.test.mjs`](../tests/g11Workspace.test.mjs): durable snapshots, exact save retry, reload/migration, pair readiness and historical compatibility.
- BE `tests/test_feedback_api.py`, `tests/test_feedback_fixtures.py`, `tests/test_feedback_schema.py`, `tests/test_feedback_sdk_limits.py`, and `tests/test_m7_g11_generation.py`: API validation, three-attempt exhaustion, direct artifact/header provenance, legacy/versioned contracts, resource provenance, condition-specific inputs, output/evidence checks, privacy/tracing restrictions and limits.
- Full FE/BE suites additionally cover M6 analytics, questionnaires, corrections, confirmation, workspace and historical migration regressions.

This is unit/domain/API evidence. It does not substitute for the blocked browser-level paired workflow.

## Finding F01 — production proxy path mismatch

Evidence: FE [`src/feedbackApi.ts`](../src/feedbackApi.ts) posts to `/api/v2/feedback`; FE [`vite.config.ts`](../vite.config.ts) routes the path through the generic `/api` proxy and rewrites it by removing `/api`; BE [`src/prebi_g1/main.py`](../../prebi-g1-backend/src/prebi_g1/main.py) registers `/api/v2/feedback`. The retained browser probe observed the resulting backend `/v2/feedback` request and 404 against the real FastAPI application.

**Affected scope:** D02 I01–I08 integrated path; AC04 and integrated portions of AC03, AC05–AC09. Existing deterministic tests pass, but the complete frontend-to-backend lifecycle is not verified. Batch, retry, interruption, ownership/persistence recovery, reload and browser-level M8 boundary scenarios remain unverified end-to-end.

**Correction proposal for separate approval:** Add a more-specific pass-through proxy rule for `/api/v2/feedback` (or equivalent routing that preserves `/api/v2/feedback`) before the generic `/api` rewrite, and add an integration assertion that the backend receives the exact path. No correction was made because Gate A prohibits unapproved production changes.

## D03–D08, acceptance status and handover

| Deliverable / criterion | Status |
| --- | --- |
| D01 / C01–C08 | Contract and fixture checks pass as detailed above. |
| D02 / I01–I08 | **Blocked for full integration by F01.** Direct backend route and synthetic method checks pass; the browser request through FE proxy fails before model dispatch. |
| D03 / R01–R12 | Existing API/domain tests cover invalid requests, provider/output exhaustion, uncertain transport, stale responses, ownership loss, save barriers, exact retry, cooperative pause/resume, queue/lease exclusion and consent withdrawal. Full integrated recovery scenarios remain blocked/unrun. |
| D04 / P01–P07 | Contract/workspace tests preserve prepared source, locked references, originals, independent projection, history and safe errors. Actual direct API commit/header equality passed. Browser egress was loopback-only; no live tracing/provider was used. Full end-to-end persistence/provenance chain remains unverified. |
| D05 / M01–M05 | Approved shared prompt/rubric and backend validation suites pass. Synthetic metamorphic prompt hashes establish G1 invariance and G1.1 annotation-sensitive inputs. This does not establish pedagogical quality, mechanical-score absence empirically, or superiority. |
| D06 / H01–H06 | Both complete suites/builds and schema checks pass; historical/M6 coverage is included. No new historical migration or participant-data changes were made. |
| D07 / AC12 | Explicitly deferred: **zero real-provider calls**. Gate B must record acceptance of this verification limitation; no claims about live authentication, provider reliability, latency, quotas or qualitative quality. |
| D08 / AC14 | This report and M8 handover are prepared. |

Acceptance audit:

- **AC01:** WP1–WP6/WP4a acceptance records were identified by Gate A. Gate A explicitly accepted the documentary distinction that a separate WP2 human acceptance statement was not retrieved.
- **AC02–AC03:** traceability and cross-repository contract evidence are recorded; F01 is an operational integration finding.
- **AC04–AC09:** deterministic suites pass where listed; complete integrated verification is blocked by F01.
- **AC10:** FE 394/394 and BE 332/332 tests passed; frontend build and backend wheel/schema checks passed.
- **AC11:** synthetic fixtures, no real provider, disabled tracing and loopback browser isolation were used. This is not a broader research-data security audit.
- **AC12:** real-provider smoke test deferred; human acceptance is still required at Gate B.
- **AC13:** F01 is unresolved and requires separate human approval/correction; no consequential finding is silently accepted.
- **AC14:** report and handover evidence are complete.
- **AC15:** **not recorded**; formal human Gate B acceptance remains pending.

M8 boundary: preserve both immutable originals and independent provenance/histories, exact locked source and comparable-pair eligibility. M8 owns blinded durable randomization, independent readiness judgments, preference/skip, separate practical selection and one selected revision trajectory. No M8/M9 implementation was performed. Carry forward the historical `feedback_final` evaluation-reference issue, unavailable M8 companion-source reconciliation, WP1 R04 legacy student-facing export for M9, and separately authorized provider operational verification.

## Changed files and repository state

Authorized verification-only additions:

- `tests/m7_wp7/backend_launcher.py`
- `tests/m7_wp7/backend_validate.py`
- `tests/m7_wp7/cross_repo.test.mjs`
- `tests/m7_wp7/run_cross_repo.mjs`
- `tests/m7_wp7/verify_integration.mjs`
- `docs/M7_WP7_VERIFICATION.md`

No backend files, production frontend behavior, production dependencies, prompts, rubrics, research methodology or schemas were changed. At report publication, the backend worktree was clean at `52b9a55704a9f9219ab262f99f92012093c9d80f`, and the frontend verification changes were uncommitted on `m5-uat-improvements` at baseline `f58b28e333a7c917dae530f778305d55a0957a44`. No merge, deployment, release tag or issue closure was performed.

Stop point: evidence is ready for independent review and Gate B. Await separate authorization before any F01 production correction or live-provider smoke test.
