# M7 WP7 CORR01 — correction and verification report

## B02–B05 continuation — current consolidated status

**Verification complete for the approved synthetic browser journeys; independent review and human Gate B are pending.** This section supersedes the earlier blocked status and file list below; those sections remain historical evidence. The recommendation is to proceed to independent review, not to accept or close M7. Authorities: [Gate A](https://github.com/nguyenhongquy/prebi-rating-ui/issues/34#issuecomment-7462810015), [CORR01](https://github.com/nguyenhongquy/prebi-rating-ui/issues/34#issuecomment-7463420698), [F06 extension](https://github.com/nguyenhongquy/prebi-rating-ui/issues/34#issuecomment-7475269915), and the continuation request. The human reported that independent source review confirmed F01/F06; this does not constitute Gate B.

### Baselines and changed scope

- FE local and remote `m5-uat-improvements`: **`432a8441d3368ca35bc50c726c6fbfa3c888be86`**, including the reviewed F01/F06 production corrections. BE local and remote `m7-feedback-generation`: **`52b9a55704a9f9219ab262f99f92012093c9d80f`**, clean and unchanged. Both worktrees were clean at continuation start; BE remained clean.
- Continuation changes are **local and uncommitted** against the FE commit: `tests/m7_wp7/backend_launcher.py`, `tests/m7_wp7/verify_integration.mjs`, new `tests/m7_wp7/browser_journeys.mjs`, and this report. [Reviewable test-harness patch](https://github.com/nguyenhongquy/prebi-rating-ui/issues/34#issuecomment-7476925892). No new production or BE changes, dependency upgrades, API/schema/prompt/rubric/methodology changes, push, merge, deployment, release or closure.
- Before provider-facing execution, the macOS sandbox again denied non-loopback IPv4/IPv6 TCP and UDP; the launcher repeats the check before startup, uses synthetic model factories and credential sentinel, disables tracing and historical G1 provider access, isolates HOME and limiter, and retains real clean BE provenance. Browser contexts block service workers, non-origin HTTP and WebSockets. Tests use synthetic data only. Local state controls failure scripts at the model seam; there is no production control API. The actual limiter and FastAPI services remain active.

### Executed browser journeys

Production `dist` runs through the actual configured Vite proxy to real FastAPI and synthetic provider seams. The integration command prints B01–B05 separately and exits nonzero if any is missing or fails. Assertions include locked source/reference, full ordered analytics, exact response/original equality, commit headers, pair configuration and distinct run identities, independent condition histories, preserved noncomparable and historical records, and absence of a premature editing trajectory.

| Journey | Result and measured evidence |
| --- | --- |
| B01 — I01, I02, I07; P01–P05 | **PASS.** Prepared synthetic reflection, analytics, lecturer confirmation, G1 then G1.1, durable pair, reload, browser export and fresh-context restore. 2 workflow feedback dispatches, 2 feedback model invocations, 2 originals; 1 analytics dispatch/invocation. Both exact response timestamps and originals survive reload/export/restore. |
| B02 — I03, I05, I06; R09; P02–P05 | **PASS.** Mixed synthetic workspace: 2 eligible confirmed reflections, 1 legacy historical record and 1 complete noncomparable pair. The latter two remain unchanged and ineligible; comparison/retry are blocked. The two eligible pairs execute in order with at most 1 concurrent feedback request. Cooperative pause stops after the active request; explicit resume continues. 4 feedback dispatches, 4 model invocations, 4 new originals. Reload and disabled selection verify duplicate prevention. |
| B03 — I04; R02, R03; P03 | **PASS.** G1 invalid-output exhaustion (3 invocations) continues to successful G1.1; G1-success/G1.1 temporary-provider exhaustion (3 invocations) pauses and is explicitly resumed. In both directions only the missing condition is explicitly retried, preserving the successful original. Each direction: 3 HTTP dispatches, 5 model invocations, 2 durable originals. |
| B04 — R07, R08; P03 | **PASS.** Fresh contexts inject one IndexedDB put failure on the synthetic pending or success snapshot. Pending failure sends 0 requests; outcome failure sends 1. Exact failed snapshots are saved on retry without redispatch; explicit resume completes each pair. Each case: 2 total feedback dispatches, 2 model invocations, 2 originals. |
| B05 — I07, I08; R04, R11, R12; P05–P07 | **PASS.** A real backend response is deliberately lost after execution: G1 is recorded interrupted with no original and no automatic retry; withdrawing consent prevents resume. The analytics task switch is disabled while the feedback lease is active. Re-consent, explicit resume, then explicit missing-G1 retry complete the pair. 3 HTTP dispatches, 3 model invocations, 2 originals; the first uncertain invocation had already reached the backend. B01 supplies the actual fresh-context export/restore. No editing trajectory is created. |

Final run totals: **24 feedback HTTP responses**, comprising 19 application-journey dispatches plus 1 proxy fixture probe and 4 direct method probes; **28 feedback-model invocations**, including six attempts in the two exhaustion cases; **16 durable originals summed across isolated journey workspaces**, plus 1 analytics model invocation. These are separate measures: an uncertain transport outcome is not evidence that the server cancelled, and one persisted original is not exactly-once provider execution. The direct probes are method/proxy evidence, not lecturer journeys. No real-provider invocation occurred.

### Regressions and traceability

| Command/evidence | Result |
| --- | --- |
| `npm test` | **396 passed, 0 failed**. |
| `npm run build` | Passed; existing Vite chunk-size warning. |
| `PREBI_G1_BACKEND_PATH="$(cd ../prebi-g1-backend && pwd)" node tests/m7_wp7/run_cross_repo.mjs` | **4 passed**, including F06 positive BE/FE timestamp parity. |
| `PREBI_G1_BACKEND_PATH="$(cd ../prebi-g1-backend && pwd)" node tests/m7_wp7/verify_integration.mjs` | **B01–B05 passed**; earlier incomplete runs explicitly exited nonzero. |
| `git diff --check` in FE and BE | Passed. BE **332 tests**, wheel and two schema checks are reused from the [prior verification](https://github.com/nguyenhongquy/prebi-rating-ui/issues/34#issuecomment-7463114942) at the identical clean BE commit, not rerun here. |

Node `v26.13.1`, npm `11.20.0`, Python `3.13.14`, uv `0.13.9`, Playwright `1.65.1`, Chromium `159.0.8154.6`. FE `package-lock.json` SHA-256 `08bd85a4b4622a106f5f12885175a732c11935ae92bb41a9acaaf6f62cb51a38`; BE `uv.lock` `4d6f02e7727515811e920e3440431b7be0906f5e60615f141675da218971c600`. Canonical G1 request fixture hash `6dba873a22a9286567330b2179796a1c9e3ff1dc8905b6e0d1e6e3eb62a5257c`; G1.1 artifact fixture hash `11e6a627685181eba8bb740a64f9cbeb6bb0770d05770ddecba174035f25f626`.

F01 routing and F06 timestamp correction remain unchanged and verified; F02 is covered by B01–B05; F03 isolation was reverified first; F04 contract assertions pass; F05 risks remain unresolved below. C01–C08 are covered by cross-repository and existing FE/BE checks. R01 is retained from the existing BE invalid-request tests; R02/R03 are B03, R04/R12 B05, R05/R06/R10 existing deterministic FE tests, R07/R08 B04, R09 B02 and R11 B05 plus deterministic lease tests. P01/P02 are B01/B02, P03 B02–B04, P04 B01/B02, P05 B02/B05, P06 existing editable-projection tests plus the browser no-trajectory assertions, and P07 the isolation, safe-error and consent checks. M01–M05 retain prior deterministic prompt/rubric and metamorphic evidence; synthetic output does not demonstrate pedagogical quality or superiority. Historical endpoint/schema and mixed-version migration evidence is retained from prior tests; this sandbox intentionally disables the historical provider path.

D01/AC03: contract evidence passed. D02/AC04–AC05: B01–B03 cover individual, batch, guards and retry. D03/AC06: B02–B05 plus the specified deterministic and BE cases cover recovery. D04/AC07/AC11: source, provenance, immutable histories and isolation are covered as above. D05/AC08: technical methodological consistency only. D06/AC09–AC10: FE regressions/build and unchanged BE evidence pass; restore and historical checks are documented. D07/AC12 remains **deferred**: no real-provider authentication, latency, quotas, live structured-output reliability or qualitative assessment was tested; explicit human disposition is required. D08/AC02/AC14: this report and linked prior evidence form the handover. AC01 retains Gate A's accepted WP2 documentary distinction. AC13 requires human disposition of the dependency risks and inherited limitations. AC15 remains **not accepted** until independent review and formal human Gate B.

The read-only F05 audit findings remain: moderate production `fast-uri@3.1.8` via AJV and high development `vite@8.3.2`; applicability, advisory links and recommended separate dependency review are detailed below. No automatic fix or upgrade was performed. M8 owns blinded randomization, independent readiness, preference/skip, practical selection and one revision trajectory; M9 owns research export and approved PDF. Carry forward the historical `feedback_final` evaluation-reference issue, unavailable M8 companion-source reconciliation, WP1 R04 legacy student-facing export for M9, and separately authorized provider operational verification.

Harness contexts, servers and temporary state were cleaned up; the final run reported no unexpected external browser HTTP, WebSockets, page errors or service workers. These are scoped execution controls, not a general security assessment. Stop for independent review and Gate B.

---

## Historical CORR01-F06 continuation status

**BLOCKED: B02–B05 remain incomplete. Independent review and Gate B remain pending; do not accept the milestone on this evidence.** The historical report below records the earlier failure; this continuation supersedes its status, test counts, file list, and conclusions about F06 and B01. Authority: [F06 extension](https://github.com/nguyenhongquy/prebi-rating-ui/issues/34#issuecomment-7475269915) and [CORR01](https://github.com/nguyenhongquy/prebi-rating-ui/issues/34#issuecomment-7463420698).

Both local and remote heads were reverified at FE `069cb828dcd819879aebe4a8af84a793dfc14525` and BE `52b9a55704a9f9219ab262f99f92012093c9d80f`. The BE is clean and unchanged. Existing six CORR01 files were preserved. All FE changes remain local and uncommitted; no push is authorized by the continuation.

The [reviewable source patch](https://github.com/nguyenhongquy/prebi-rating-ui/issues/34#issuecomment-7475417599) records the current uncommitted changes against that FE baseline.

- **F01:** specific proxy path remains in place. The real browser/configured proxy/FastAPI path returned 200 with matching backend header and artifact commit; the generic proxy rewrite and targets were checked.
- **F03:** before provider-facing runs, a separate `sandbox-exec` probe and the launcher verified that non-loopback IPv4/IPv6 TCP and UDP connects fail with permission denial. The launcher used only scripted synthetic analytics/feedback models, a synthetic credential, isolated limiter/home and disabled historical G1. The browser blocked non-origin HTTP, WebSockets and service workers. No real-provider calls occurred. These are harness controls, not a general security audit.
- **F04:** cross-repository validators, shared mutations, positive comparable pair and negative pair assertions passed. The former F06 mismatch test now positively checks backend semantic, FE schema and FE semantic acceptance.
- **F05:** unresolved moderate production `fast-uri@3.1.8` and high development `vite@8.3.2` advisories remain as detailed below. No dependency upgrades; independent risk disposition is required.
- **F06:** dedicated generation-provenance validation accepts strict canonical UTC calendar times with 0–6 fractional digits, years 0001–9999, without changing stored values. Confirmed-reference validation remains unchanged. Both current-condition artifacts and historical artifact compatibility are tested. Both response timestamps were compared exactly with persisted browser originals; both originals survived reload and browser export/restore into a fresh context. Unit coverage also checks both conditions through API validation, persistence, reload and export/restore.
- **F02:** B01 lifecycle is now executed: synthetic prepared reflection, analytics, lecturer confirmation, locked source, sequential pair, persistence and reload. A browser export/restore into a fresh context also passed. This is only part of B05; B02, B03, B04 and the remaining B05 requirements have **not** been executed as required browser journeys. Existing deterministic tests cover portions of recovery, ownership and consent, but do not replace them. No claim is made that the complete CORR01 integration harness has passed.

### Verification and traceability

| Scope | Result |
| --- | --- |
| `npm test` | **396 passed, 0 failed**. Includes strict timestamp edge cases and exact two-condition API/workspace round-trip. |
| `npm run build` | Passed; existing large-chunk warning. |
| `PREBI_G1_BACKEND_PATH=... node tests/m7_wp7/run_cross_repo.mjs` | **4 passed**; six-digit FE/BE semantic parity now positive. |
| `PREBI_G1_BACKEND_PATH=... node tests/m7_wp7/verify_integration.mjs` | Existing B01 and fresh-context export/restore passed; **not** the complete B01–B05 harness. |
| FE and BE `git diff --check` | Passed. BE 332 tests, wheel and schema checks are reused from the prior report at the same clean SHA. |

Final browser run: one proxy fixture feedback HTTP dispatch, four direct synthetic method feedback dispatches, two lecturer-workflow feedback dispatches, one lecturer analytics dispatch; seven feedback-model and one analytics-model invocations; two durable lecturer originals. There were no additional feedback dispatches on reload/export/restore. Both response timestamps match the corresponding originals exactly. G1 method prompt hashes remained invariant and G1.1 changed with the analytics variant; these synthetic assertions do not establish qualitative superiority. Browser blocked-external counts, WebSockets, page errors and service workers were zero. Harness servers and temporary state were cleaned up.

| Journey / requirements | Current status |
| --- | --- |
| B01: I01, I02, I07, P01–P05 | Lifecycle and reload executed; broader requirement acceptance still depends on remaining journeys. |
| B02: I03, I05, I06, P03 | Not executed as a mixed-batch browser journey. |
| B03: I04, R02, R03, R09, P03 | Not executed as a browser exhaustion/partial-success journey. |
| B04: R07, R08, P03 | Not executed with browser persistence fault injection. |
| B05: I07, I08, R04, R11, R12, P05–P07 | Fresh-context export/restore executed; interruption, consent and shared-lease browser journey incomplete. |
| R01, R05, R06, R10 | Existing backend/deterministic FE evidence remains as described below, not new browser evidence. |

D01/AC03 now has positive F06 parity and retained contract checks. D02/AC04–AC05 and D03/AC06 remain incomplete for the unexecuted journeys. D04/AC07/AC11 has B01 provenance and source evidence, but broader recovery/integrity remains incomplete. D05/AC08 retains synthetic method evidence and no qualitative claim. D06/AC09–AC10 has FE and unchanged BE regressions plus browser export/restore, but full integrated verification remains incomplete. D07/AC12 is explicitly deferred. D08/AC02/AC14 reports this incomplete handover. AC01 retains prior Gate A audit; AC13 requires disposition of incomplete verification and dependency risks; AC15 remains unaccepted. M8/M9 boundaries and inherited limitations below remain unchanged.

Current FE files: `vite.config.ts`, `src/feedbackContracts.ts`, `tests/viteProxy.test.mjs`, `tests/feedbackContracts.test.mjs`, `tests/g11Workspace.test.mjs`, `tests/m7_wp7/backend_launcher.py`, `tests/m7_wp7/cross_repo.test.mjs`, `tests/m7_wp7/verify_integration.mjs`, and this report. Only proxy and timestamp validator are production changes. No BE, schema, API, prompt, rubric, methodology or dependency change; no merge, deployment, release or closure.

---

## Historical CORR01 report before F06 correction

**Status: BLOCKED — independent review and human Gate B pending.** This report supersedes the current-status portions of the [WP7 verification report](https://github.com/nguyenhongquy/prebi-rating-ui/issues/34#issuecomment-7463114942), while preserving its historical evidence. Authority: [CORR01](https://github.com/nguyenhongquy/prebi-rating-ui/issues/34#issuecomment-7463420698), [Gate A](https://github.com/nguyenhongquy/prebi-rating-ui/issues/34#issuecomment-7462810015), [FE #34](https://github.com/nguyenhongquy/prebi-rating-ui/issues/34), and its dual-generation amendment.

## Summary

- **F01 corrected:** the specific `/api/v2/feedback` proxy preserves the path and configured backend target. A synthetic browser request through the real configured proxy reached FastAPI, returned HTTP 200 and matched artifact and header provenance.
- **F03 isolation:** before provider-facing execution, macOS `sandbox-exec` was verified to permit loopback and deny non-loopback connections. The backend launcher now refuses to run unless IPv4/IPv6 TCP and UDP non-loopback connects fail with `EPERM`/`EACCES`, and uses scripted analytics/feedback provider factories. Historical G1 is disabled. Browser routing blocks non-test origins and WebSockets. The backend commit checks were not mocked.
- **F04:** cross-repository tests now explicitly assert positive comparability, empty reasons, negative comparability, duplicate evidence, intermediate-score explanations and shared configuration mismatches.
- **F05:** read-only npm audit triage identified one moderate and one high package finding, detailed below. No dependency or lockfile changes were made.
- **New blocker F06:** the actual lecturer workflow reached the backend and received HTTP 200, but the backend's valid UTC generation timestamp with six fractional digits was rejected by the FE validator, which permits only zero or three fractional digits. The FE persisted `malformed_success`, retained no original and paused. This prevents a complete integrated pair and the remaining browser journeys. No unapproved production correction was made.
- **F02 remains incomplete:** B01 was executed through prepared reflection, analytics, lecturer confirmation and the first feedback response, but stopped at F06. B02–B05 were not executed. The failing integrated harness is retained; it does not count the blocked journey as a pass.

Recommendation: **do not accept M7** until F06 receives separate human-approved correction and the complete B01–B05 scope is rerun. D07 remains deferred and requires separate authorization. No real-provider calls, merge, deployment, release, closure or formal Gate B acceptance occurred.

## Baselines and execution order

Before changes, both worktrees were clean and local and remote branch heads matched the approved CORR01 values:

| Repository | Branch | HEAD / remote head | Ancestry |
| --- | --- | --- | --- |
| FE | `m5-uat-improvements` | `069cb828dcd819879aebe4a8af84a793dfc14525` | Gate A FE baseline `f58b28e333a7c917dae530f778305d55a0957a44` is an ancestor. |
| BE | `m7-feedback-generation` | `52b9a55704a9f9219ab262f99f92012093c9d80f` | Approved M7 start `89ca0d8e5f67e0035da09a4a9cb4f81339ac51b6` is an ancestor. |

`069cb828dcd819879aebe4a8af84a793dfc14525` is the published verification-only FE commit, not the CORR01 implementation commit. The BE remained clean and unchanged at its exact approved SHA. This CORR01 implementation is **uncommitted** at the FE baseline above.

The sequence was: verify baselines; demonstrate and implement OS-level isolation and scripted provider seams; correct the authorized proxy rule; execute contract and integrated checks; run read-only audit and regression checks. The old expected-404 probe was replaced with a positive assertion; an incomplete workflow exits nonzero rather than being reported as a successful integration.

## F03 isolation and synthetic execution

The backend runs under macOS `sandbox-exec` with a loopback-only network profile. A separate process probe allowed TCP loopback and returned `EPERM` for a non-loopback connection. The actual launcher verifies both TCP and UDP denial on IPv4 and IPv6 before loading a provider service; failure stops startup. The launcher checks the actual clean backend commit before and during normal FastAPI request handling. It removes real provider/tracing credentials, supplies a synthetic sentinel, disables tracing, uses an isolated HOME and limiter file, injects `AnalyticsService` and `FeedbackService` model factories, rejects non-synthetic text and overrides historical G1 with HTTP 503. It exposes no provider-control API.

The browser uses a fresh Playwright context, blocks service workers, non-origin HTTP and WebSockets, and routes requests through production `dist` and the actual Vite proxy to the loopback FastAPI server. The harness asserts that every configured API target resolves to the isolated `127.0.0.1:8000` backend. In the F06 reproduction, blocked/unexpected browser HTTP, WebSockets, page errors and service workers were all zero. Backend limiter state and browser storage were temporary; the harness stopped all servers and removed its temporary state. No participant workspace was accessed.

These are execution controls for the tested harness, not a general security audit. D07 provider operational behavior, live authentication, latency, quotas and qualitative quality remain unverified.

## F01 and F06 — actual browser/proxy/BE evidence

`npm run build` was followed by:

```sh
PREBI_G1_BACKEND_PATH="$(cd ../prebi-g1-backend && pwd)" node tests/m7_wp7/verify_integration.mjs
```

The corrected proxy sent `/api/v2/feedback` unchanged to FastAPI. The initial scripted synthetic request returned HTTP 200 and `X-PReBi-Backend-Commit` and artifact `backend_commit` both matched `52b9a55704a9f9219ab262f99f92012093c9d80f`. Historical `/api/g1/generate` returned 503 with no provider call. Four further direct synthetic backend requests verified that G1 prompt hashes stayed invariant across two analytics-only variants while G1.1 hashes differed. Those direct requests are method evidence, not FE workflow evidence.

The B01 browser journey initialized a fresh workspace, imported one explicitly synthetic prepared reflection, obtained scripted analytics through FastAPI, completed lecturer confirmation, and initiated the paired feedback action. The first G1 response was HTTP 200 with the verified backend header and artifact commit, but included e.g. `2026-12-06T22:09:43.700653Z`. FE `isUtcTimestamp` accepts seconds or exactly three fractional digits, so it rejected that timestamp. The frontend persisted the G1 request as `failed` / `malformed_success`, kept both condition originals null, retained the confirmed analytics lock and paused. The actual request's complete confirmed analytics and logical reference matched the persisted locked source exactly. During a further one-second observation no automatic request was sent and G1.1 was not dispatched.

For the final run:

| Counter | Count |
| --- | ---: |
| Browser fixture probe feedback HTTP dispatches | 1 |
| Direct synthetic backend method feedback HTTP dispatches | 4 |
| Actual lecturer workflow feedback HTTP dispatches | 1 (G1) |
| Actual lecturer workflow analytics HTTP dispatches | 1 |
| Feedback model invocations | 6 |
| Analytics model invocations | 1 |
| Durable feedback originals in the lecturer workspace | 0 |
| Real-provider invocations | 0 |

The command deliberately **failed** on F06. The six feedback invocations include the five distinct synthetic probe/method calls and the actual first workflow call; they are not retries. Exactly one successful persisted original per condition would not imply exactly-once provider execution.

The [backend provenance model](https://github.com/nguyenhongquy/prebi-g1-backend/blob/52b9a55704a9f9219ab262f99f92012093c9d80f/src/prebi_g1/feedback_models.py) accepts an aware UTC `datetime` and serializes actual microseconds; the [FE artifact semantic validator](https://github.com/nguyenhongquy/prebi-rating-ui/blob/069cb828dcd819879aebe4a8af84a793dfc14525/src/feedbackContracts.ts) calls `isUtcTimestamp`, whose regex rejects six-digit fractional UTC timestamps. A focused cross-repository test independently verifies that a six-digit timestamp is accepted by the BE semantic validator and FE JSON Schema but rejected by FE artifact semantic validation. This is a shared contract incompatibility, not a schema fixture failure.

**Targeted proposal for separate approval:** reconcile the FE artifact generation-timestamp validator with the backend-owned UTC timestamp contract, preserving exact provenance and strict UTC/calendar validation; add cross-repository and actual browser regressions. Confirm independently whether confirmed-reference timestamp rules should remain separate. Do not normalize the backend response or relax unrelated validators. No such correction is authorized or implemented in CORR01.

## F02 — journey mapping and remaining work

| Journey | Requirements | Result |
| --- | --- | --- |
| B01 prepared reflection, analytics, confirmation, pair, reload | I01, I02, I07, P01–P05 | Partial: prepared text, scripted analytics, lecturer confirmation, locked source and first G1 HTTP response verified. F06 prevented persistence of the original, pair completion and reload verification. |
| B02 mixed batch, eligibility, duplicate and historical/noncomparable guards | I03, I05, I06, P03 | Not run end-to-end; F06 blocks successful pair generation. |
| B03 exhaustion, partial success in both directions, pause/resume, missing-only retry | I04, R02, R03, R09, P03 | Not run end-to-end; F06 blocks successful persistence. |
| B04 pending/outcome save failures and exact recovery | R07, R08, P03 | Not run in browser; existing deterministic FE persistence tests passed in the full suite. |
| B05 interrupted/uncertain transport, consent, shared lease, M8 boundary, export/restore | I07, I08, R04, R11, R12, P05–P07 | Not run end-to-end. Existing deterministic FE tests cover relevant individual behaviors but do not replace browser evidence. |

R01 invalid HTTP request/zero invocation and R03 invalid-output exhaustion remain covered by existing backend tests, not rerun through this browser harness. R05 stale response, R06 ownership loss, and R10 competing queue actions remain covered by the existing focused deterministic tests. No claim is made that these tests establish the unexecuted integrated scenarios.

## F04 / D01 contract evidence

Command:

```sh
PREBI_G1_BACKEND_PATH="$(cd ../prebi-g1-backend && pwd)" node tests/m7_wp7/run_cross_repo.mjs
```

Result: **4 tests passed**, including the explicit F06 discrepancy reproduction. This pass confirms detection of the mismatch; it does **not** mean FE/BE timestamp semantics agree.

- C01–C03: both backend schema regeneration checks, backend source metadata, FE/BE schema and fixture byte parity, and canonical fixture validators pass.
- C04–C05: both applicable validators reject condition, changed source, artifact condition/document/reference, invalid score, unknown and duplicate evidence, missing intermediate explanation and invalid calendar timestamp mutations. Six-digit timestamp behavior is the separately documented F06 discrepancy.
- C06: the FE domain asserts `complete === true`, `comparable === true`, and empty reasons for a complete comparable pair; incomplete and noncomparable pairs are explicitly rejected for comparison. Shared model/rubric/pipeline/commit configuration mismatches are checked in FE only.
- C07–C08: existing 1.0.0 fixture compatibility and 15,000/15,001 Unicode code-point checks pass; the full suites retain exact UTF-8 body-size and historical endpoint coverage. Zero commit remains limited to canonical schema/synthetic validation, while real integrated artifacts use verified nonzero backend provenance.

## F05 — dependency risk triage, read-only

`npm audit --json` returned exit 1 and reported **2 affected packages**:

| Package and path | Applicability and risk | Recommendation |
| --- | --- | --- |
| `fast-uri@3.1.8` via production `ajv@8.20.0` (also via `ajv-formats`) | Moderate [GHSA-w74x-v6f9-j3xg](https://github.com/advisories/GHSA-w74x-v6f9-j3xg) / CVE-2026-110306: percent-encoded schemes can normalize to dangerous schemes if an application screens raw input and then renders or trusts the normalized URL; related URI normalization/host confusion advisories are [GHSA-xhq7-xmqj-769h](https://github.com/advisories/GHSA-xhq7-xmqj-769h), [GHSA-wjr9-j795-jxcr](https://github.com/advisories/GHSA-wjr9-j795-jxcr) and [GHSA-333x-w4r6-6crp](https://github.com/advisories/GHSA-333x-w4r6-6crp). AJV is a production dependency; no direct unsafe URL-rendering path was established in this targeted inspection. | Treat as an unresolved production dependency risk; separately review URL/URI consumers and authorize an appropriate patched dependency update. Do not accept solely on this limited inspection. |
| `vite@8.3.2`, direct development dependency (also via `@vitejs/plugin-react`) | High [GHSA-587h-7wmj-h5pm](https://github.com/advisories/GHSA-587h-7wmj-h5pm) / CVE-2026-112942: Windows `launch-editor` path-check bypass combined with [GHSA-698v-4r3x-3vcv](https://github.com/advisories/GHSA-698v-4r3x-3vcv) may lead to command injection when the attacker controls the file argument. Other advisories include [GHSA-r825-w8mm-5pxw](https://github.com/advisories/GHSA-r825-w8mm-5pxw), [GHSA-9jrq-w75r-8gcw](https://github.com/advisories/GHSA-9jrq-w75r-8gcw), [GHSA-rq7h-c2jc-7f22](https://github.com/advisories/GHSA-rq7h-c2jc-7f22), and [GHSA-vfpm-58rq-9qcg](https://github.com/advisories/GHSA-vfpm-58rq-9qcg). Vite is development/build tooling; the high path is Windows-specific, while some moderate dev-server paths also affect non-Windows under stated exposure/import conditions. | Escalate for developer review and separately authorized update. Restrict development server access to trusted local use and avoid untrusted editor/file requests; do not treat loopback as a complete mitigation. No dependency upgrade was performed. |

`npm ls fast-uri vite ajv --all` confirmed the dependency paths and versions above. Advisory preconditions are not evidence of exploitability in this application; no broad vulnerability assessment was performed.

## Regression, D01–D08 and acceptance mapping

Runtime: Node `v26.13.1`, npm `11.20.0`, uv `0.13.9`, Python `3.13.14`, Playwright `1.65.1`, Chromium `159.0.8154.6`. Existing `package-lock.json` and BE `uv.lock` were unchanged.

| Command / evidence | Result |
| --- | --- |
| `npm test` | **394 passed, 0 failed**; existing PDF.js warnings. |
| `npm run build` | Passed; existing Vite chunk-size warning. |
| `PREBI_G1_BACKEND_PATH=... node tests/m7_wp7/run_cross_repo.mjs` | **4 passed**; includes explicit F06 discrepancy detection. |
| `PREBI_G1_BACKEND_PATH=... node tests/m7_wp7/verify_integration.mjs` | **Failed as expected on F06**; see actual workflow evidence above. |
| FE and BE `git diff --check` | Passed. |
| BE suite/build/schema checks | Reused previously executed **332 passed**, wheel build and both schema checks from [WP7 report](https://github.com/nguyenhongquy/prebi-rating-ui/issues/34#issuecomment-7463114942); backend remained unchanged and clean at `52b9a55704a9f9219ab262f99f92012093c9d80f`. |

| Deliverable / criteria | Status |
| --- | --- |
| D01 / AC03 | Schema and most mutation checks pass, but **F06 disproves complete semantic consistency**. |
| D02 / AC04–AC05 | F01 path corrected; actual pair, batch and reload workflows **blocked by F06**. |
| D03 / AC06 | Existing deterministic tests pass; required integrated B03–B05 recovery evidence is incomplete. |
| D04 / AC07, AC11 | Actual first response had verified backend commit and exact locked source; no successful original persisted. Broader integrated integrity and recovery remain unverified. |
| D05 / AC08 | Earlier and repeated deterministic prompt/rubric and metamorphic input evidence preserved. Mocked outputs do not establish pedagogical quality or superiority. |
| D06 / AC09–AC10 | FE suite/build and unchanged BE evidence pass; integrated workspace round-trip remains unverified. |
| D07 / AC12 | Explicitly deferred; no real-provider calls. The limitation requires human acceptance at Gate B. |
| D08 / AC02, AC14 | This report maps the approved scope and remaining work; final milestone handover is incomplete until blockers are resolved. |
| AC01 | Gate A acceptance audit retained, including the accepted documentary distinction for WP2. |
| AC13 | F06 unresolved; dependency risks escalated for separate human review. |
| AC15 | Formal human Gate B acceptance not recorded. |

M8/M9 boundaries remain unchanged: preserve both immutable originals, source, histories and provenance; M8 owns blinded randomization, independent readiness, preference/skip, practical selection and one revision trajectory. Carry forward the historical `feedback_final` evaluation-reference issue, unavailable M8 companion-source reconciliation, WP1 R04 legacy student-facing export for M9, and separately authorized provider operational verification.

## Files and stop point

Changed FE files: `vite.config.ts` (the only production change); `tests/viteProxy.test.mjs`; `tests/m7_wp7/backend_launcher.py`; `tests/m7_wp7/cross_repo.test.mjs`; `tests/m7_wp7/verify_integration.mjs`; and `docs/M7_WP7_CORR01.md`. No backend changes, dependency upgrades, API/schema/prompt/rubric/methodology changes or participant data.

Work remains local and uncommitted at FE baseline `069cb828dcd819879aebe4a8af84a793dfc14525`. Stop for independent review and human authorization of the separate F06 correction and remaining verification; do not merge, deploy, tag or close.
