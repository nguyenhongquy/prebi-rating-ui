# M10 B0 — Operational evidence inventory

Authority: [B0](https://github.com/nguyenhongquy/prebi-rating-ui/issues/51#issuecomment-7522550300),
[Batch B](https://github.com/nguyenhongquy/prebi-rating-ui/issues/51),
[parent #17](https://github.com/nguyenhongquy/prebi-rating-ui/issues/17).
This is static preparation, not WP5 qualification or human acceptance.

## Revision and upstream status

B0 baseline FE `1648d5dba53e3d35f4860f28045e3094f92e00ab` integrates
[accepted A0](https://github.com/nguyenhongquy/prebi-rating-ui/issues/50#issuecomment-7522433875)
at `24b8540921cc0297f9be7247a6bcda2c3bf50f54`. Preserve A0-N01 valid
20-session representation (A1/A2), A0-N02 separately isolated historical
G1 regression (A2), A0-N03 final candidate/platform isolation (A1/A2/B).
Inspection references, not final candidate: FE
`0b9b975d1226ff4eeb71c1b98bd7aee8359d4b84` and BE
`52b9a55704a9f9219ab262f99f92012093c9d80f`.
BE pilot `76c14a3e90dfb049c8fe851c686108ce6cd6c179` differs from M7;
equivalence/integration is unestablished. M8 WP7 and M9 WP3 are provisional,
overall M8/M9 acceptance remains pending.

[M9 WP4](https://github.com/nguyenhongquy/prebi-rating-ui/issues/45#issuecomment-7521824243)
provisionally accepted B01/B02 and FIX-AC01–08 at FE `0b9b975…`; 534 full
regressions and other overlapping suites were **reported**, not run in B0.
Human functional checks unconfirmed; actual pilot capacity and peak memory
unverified. Revalidate candidate and domain/ordering regressions in B1/A.
[M9 WP5](https://github.com/nguyenhongquy/prebi-rating-ui/issues/46#issuecomment-7522209166)
approved annotation conventions and conditional React-PDF 4.9.2 investigation;
neither adoption nor renderer acceptance follows. Earlier A0 pending-status
statements are historical, not modified. WP6/WP8 collective contracts and
actual outputs await acceptance.

## Static evidence keys

All FE paths below refer to FE `0b9b975d1226ff4eeb71c1b98bd7aee8359d4b84`;
all BE paths to BE `52b9a55704a9f9219ab262f99f92012093c9d80f`.
Every key has **E1 static inspection / not executed in B0** status. Source
assertions and historical reported runs are not new executions. Applicability
to final candidate is pending accepted integration and revision revalidation;
backend also needs effective running build/config verification.

| Key | Exact file / assertion or source observation |
| --- | --- |
| S1 | FE `tests/wp7.browser.test.mjs:81`, `WP4 actual IndexedDB export and restore preserve custom configuration and every research session`: complete download stream parsed; config and each session compared after fresh restore. `:107`, `WP4 snapshot cannot mix an interleaved atomic metadata and session write`: export old pair, storage new pair. Imported ten, not timed twenty. |
| S2 | FE `tests/wp7/browserHelpers.mjs:5`: Vite dev server, new context blocks service workers, routes off-origin and `/api/`, 7 s default, captures page errors/blocked requests and test-only IndexedDB failed candidate and counters. No explicit WS or redirect guard. `tests/m7_wp7/browser_journeys.mjs:44` fresh context and WS blocking; `:258` exact recovery/no redispatch, `:309` both partial failure directions. No benchmark. |
| S3 | FE `tests/m7_wp7/verify_integration.mjs:13`: BE pinned, clean source, guide Playwright 1.65.1, built FE, fixed port 8000, `.venv/bin/python`, macOS sandbox and fake backend; production preview plus dev proxy. Synthetic M7 browser run historically reported, not rerun here. `tests/run.mjs:8` shared schema/questionnaire copies require sequential runs. |
| S4 | FE `tests/wp7/fixtures.mjs:10`: fixed synthetic source, states built with transitions; `:35` visible feedback interpolates condition; `:135` attempt IDs use `randomUUID`. Unsuitable unmodified as reproducible neutral fixtures. `tests/g11Workspace.test.mjs` twenty-session import is not continuous mixed workload. |
| S5 | BE `src/prebi_g1/analytics_service.py:40`: prompt 1.2.0, model default Gemini 3.5 Flash-Lite, configurable model and timeout default 60 s, SDK `retries=1`, up to three service attempts with a limiter reservation per attempt. `tests/test_analytics_inference.py:629`, despite its name, asserts `retries == 1` and timeout 60; `:651` asserts custom timeout reaches SDK. Source defaults, not effective runtime. |
| S6 | BE `src/prebi_g1/g1_service.py:26` legacy G1 model default, SDK `retries=0`, no explicit timeout; effective timeout unknown. `src/prebi_g1/feedback_service.py:45` paired-feedback service (including G1/G1.1 conditions): configurable model, 60 s default, SDK `retries=0`, up to three service attempts and reservations. Distinguish legacy endpoint G1 from paired condition G1. |
| S7 | BE `tests/test_feedback_sdk_limits.py:65`, `test_installed_sdk_retries_zero_means_one_intercepted_transport_request`: network guard, synthetic SDK 503, one intercepted transport attempt at 0.25 s; `:94`, `test_sdk_network_guard_fails_closed`: checks socket/DNS guard; `:114`, `test_feedback_service_uses_specific_model_timeout_and_actual_identifier`: fake factory receives configured model/12.5 s. `tests/test_rate_limit.py:8`, `test_local_request_slots_are_spaced_by_7_5_seconds`: controlled clock, second reservation waits 6.5 s after 1 s. `src/reflection_assessment_feedback/rate_limit.py:1`: shared file lock, wall-clock and fsync. No live request or platform-wide guarantee. |
| S8 | BE `tests/test_feedback_api.py:319`, `test_feedback_generation_retries_mixed_failures_with_identical_prompt`: three scripted model calls/reservations, matching prompts; `:337` temporary errors exhaust three, 401 stops after one; `:356` safe response/log excludes sentinel; `:380` credential/tracing/limiter errors prevent invocation. FE `tests/m7_wp7/browser_journeys.mjs:354` uncertain response does not trigger automatic frontend retry. Fake/instrumented only. |
| S9 | BE `src/prebi_g1/tracing.py:14` defaults off, rejects ambient tracing, requires explicit opt-in, key/project and EU endpoint; `src/reflection_assessment_feedback/tracing.py:11` would call `read_project` if truly enabled. `tests/test_g1_parity.py:105`, `test_tracing_rejected_before_provider_or_rate_limit`: ambient tracing blocked before model/limiter; `:131`, `test_invalid_research_tracing_configuration_fails_before_inference`: invalid opt-in, missing configuration/non-EU rejected. `tests/test_research_tracing.py:11`, `test_explicit_tracing_checks_eu_project`: fake client checks EU endpoint/project; `tests/test_analytics_inference.py:584`, `test_analytics_disables_tracing_by_default`: default off/callbacks empty; `:597`, `test_analytics_uses_explicit_research_tracing_context`: mocked enabled context. Paired feedback explicitly forbids tracing. No tracing connection established. |
| S10 | BE `tests/test_g1_parity.py:44`, `test_research_prompt_and_schema_fingerprints`: pinned prompt/schema fingerprints and no analytics in G1; `:66`, `test_runner_returns_original_output_and_uses_segment_ids`: fake model output unchanged and callbacks empty. `tests/test_m7_generation_core.py:170`, `test_feedback_prompt_is_deterministic_and_preserves_exact_segment_input`: exact Unicode segments/deterministic prompt; `:208`, `test_feedback_runner_invokes_one_structured_model_and_records_resources`: fake structured runner has one call, output/resource fingerprints and callbacks empty. No live-provider reliability claim. |
| S11 | FE `package-lock.json`: `fast-uri` 3.1.8, Vite 8.3.2, AJV 8.20.0, pdfjs-dist 6.5.438; FE `package.json` lists dependencies. BE `pyproject.toml`/`uv.lock` pin project dependencies; guide at B0 baseline `docs/user-guide/package.json` and `package-lock.json` isolates MyST 1.14.0/Playwright 1.65.1. Historical M7 L02 advisory findings are not a fresh audit. React-PDF is conditional investigation, not adopted. |
| S12 | [BE #19](https://github.com/nguyenhongquy/prebi-g1-backend/issues/19#issuecomment-7424124299): historical reported synthetic real-provider UAT, prompt 1.2.0, revision-0 evaluation only; actual runtime commit, artifact provenance, exact reconstruction, reload and correction persistence unverified. [M7 L01–04](https://github.com/nguyenhongquy/prebi-rating-ui/issues/34#issuecomment-7477644230) qualify provider, security/dependencies, WP2 documentary distinction and no pedagogical superiority. |
| S13 | [B0 fixture specification](m10-b0-benchmark-fixtures.md), [protocol](m10-b0-benchmark-protocol.md) and [A0 matrix](m10-a0-verification-matrix.md): proposed inputs, targets and limitations only; no observations. [CR-01](https://github.com/nguyenhongquy/prebi-rating-ui/issues/16#issuecomment-7488030769) defines expanded/historical scope. |

## Configuration and boundary interpretation

Analytics SDK `retries=1` is separate from the service's maximum three
validation/temporary-error attempts; paired feedback has SDK `retries=0`
and its own maximum three service attempts; legacy G1 has its own one
reservation and no explicit timeout in its factory. The paired endpoint's
G1 condition is not the legacy G1 endpoint. An explicit frontend retry is
another request; each service attempt reserves a shared 7.5 s file slot.
Do not infer actual transport count from a setting, a single synthetic SDK
interception, or count of committed originals. Lost responses and explicit
retry may repeat provider execution; no exactly-once claim.

Future B1 must inspect effective runtime model, timeout, SDK versions and
retry behavior using isolated synthetic failure seams, configuration validity,
actual provenance and timing. Guard all socket/DNS and tracing paths first;
classify each pytest test/fixture individually before invoking. Safe future
targets for review include `tests/test_feedback_sdk_limits.py::test_installed_sdk_retries_zero_means_one_intercepted_transport_request`,
`tests/test_rate_limit.py::test_local_request_slots_are_spaced_by_7_5_seconds`,
`tests/test_research_tracing.py::test_explicit_tracing_checks_eu_project` and
the cited tests in S8–S10, but do not assume entire pytest suites are offline.
Use temporary HOME/limiter, synthetic credentials and mocked client; ensure
fail-closed network guard covers initialization and execution. Tracing
enablement here means mock-only verification: real `read_project` is external
and requires separate approval. No secrets in recorded configuration.

Provider L01 authentication/latency/quotas/live structured-output reliability
remain unverified. Three synthetic reflections × analytics/G1/G1.1 = nine
normal requests is a **planning scenario**, not provider authorization,
budget or transport-attempt bound. B2 requires distinct provider, privacy and
budget authorization, explicit model/limits and failure stop rules; no
participant data. Earlier escaped request forwarding remains unknown: B3
must inventory available **local** evidence, record uncertainty and secure
privacy-owner disposition; no investigative live requests or speculation.

## Dependencies, risk and readiness

Inventory final candidate FE `package-lock.json`, BE `pyproject.toml` and
`uv.lock`, isolated guide locks and any finally adopted renderer, transitives,
licenses, browser compatibility, bundle impact and provenance. M7 L02
accepted a temporary moderate production `fast-uri@3.1.8` via AJV and high
development `vite@8.3.2` finding, not security clearance; applicability and
advisory database were not exhaustively verified. Before release, separately
authorize a current advisory/license refresh and upgrades if needed, assess
exposure and compensating controls, record owner, remediation or explicit
human risk disposition. Conditional React-PDF 4.9.2 requires dependency,
license, compatibility and actual navigation proof before adoption.
No external audit query or upgrade in B0.

R1 can only be **qualified synthetic technical readiness** if provider
verification is explicitly deferred, not full operational verification.
R2 does not authorize participant data. R3 deployed readiness belongs to M11;
M11 WP5 depends on M10 acceptance, not WP2 packaging. Institutional,
billing, privacy, IAM, spending controls and deployment require separate
authorization. No empirical effectiveness/superiority claim.

## 53-identifier traceability

Each row inherits exact source, assertion, execution status and applicability
from the key above. `Partial` is coverage, not a pass; `Missing` means no
inspected evidence establishes the requirement. Action owners are future
work, not activation. B3 and human decide final disposition.

| ID | Evidence | Coverage | Owner and remaining action |
| --- | --- | --- | --- |
| WP5-R01 | S3, S5, S6 | Partial | B1 pin actual FE/BE/runtime/config and compatible accepted candidate. |
| WP5-R02 | S1, S4, S13 | Partial | A1/A2/B1 build admissible transitioned B-MIX20. |
| WP5-R03 | S13 | Missing | Upstream/B1 build and verify B-PDF20. |
| WP5-R04 | S2, S13 | Missing | B1 measure three ordinary UI actions. |
| WP5-R05 | S2, S13 | Missing | B1 separate opening and switching. |
| WP5-R06 | S1, S13 | Partial | B1 time complete JSON and durable restore on B-MIX20. |
| WP5-R07 | S13 | Missing | Upstream/B1 measure actual PDF/ZIP and failure behavior. |
| WP5-R08 | S3, S7 | Partial | B1 verify actual environments; no platform inference. |
| WP5-R09 | S5, S6 | Partial | B1 record effective runtime config/provenance. |
| WP5-R10 | S5, S6, S7, S8 | Partial | B1 inspect actual limiter, retry, timeout and layers. |
| WP5-R11 | S8 | Partial | B1 verify safe failures and partial state against final candidate. |
| WP5-R12 | S2, S3, S9 | Partial | B1 prove guarded local/network boundaries. |
| WP5-R13 | S9 | Partial | B1 mock default, opt-in and fail-closed paths; no external tracing. |
| WP5-R14 | S10, S12 | Partial | B1/B3 assess historical evidence applicability. |
| WP5-R15 | S12 | Missing | Human/B2 separate provider/privacy/budget authorization or deferral. |
| WP5-R16 | S12 | Missing | Human/B3 local escaped-request evidence and privacy disposition. |
| WP5-R17 | S11 | Partial | B3 refresh advisories/licenses and disposition separately. |
| WP5-R18 | S3, S11, S12 | Partial | B3/human consolidate limitations, verified compatibility and readiness. |
| WP5-AC01 | S3, S5, S6 | Partial | B1 actual candidate/environment register. |
| WP5-AC02 | S1, S4, S13 | Missing | B1 measure accepted 20-session workspace. |
| WP5-AC03 | S13 | Missing | B1 verify 20 eligible actual PDFs. |
| WP5-AC04 | S2, S13 | Missing | B1 collect raw repeatable UI observations. |
| WP5-AC05 | S2, S13 | Missing | B1 collect separate open/switch observations. |
| WP5-AC06 | S1, S13 | Partial | B1 measure stream completion and durable restore. |
| WP5-AC07 | S13 | Missing | B1 actual individual/ZIP performance and failures. |
| WP5-AC08 | S3, S7 | Missing | B1 verify each claimed supported environment. |
| WP5-AC09 | S5, S6 | Partial | B1 verify effective config and runtime commit. |
| WP5-AC10 | S7, S8 | Partial | B1 synthetic config/failure and limiter verification. |
| WP5-AC11 | S2, S3, S9 | Partial | B1 guarded network/tracing evidence, no external traffic. |
| WP5-AC12 | S10, S12 | Partial | B2/human authorized provider evidence or qualified deferral. |
| WP5-AC13 | S12 | Missing | B3/human explicit privacy disposition including escaped request. |
| WP5-AC14 | S11 | Missing | B3/human current dependency, security, license disposition. |
| WP5-AC15 | S12, S13 | Missing | B3/human consolidate evidence and explicitly accept or defer. |
| B-D01 | S3 | Partial | B1 exact integrated candidate and applicability. |
| B-D02 | S1, S13 | Missing | A1/A2/B1 admissible mixed 20. |
| B-D03 | S13 | Missing | Upstream/B1 distinct 20 eligible PDFs. |
| B-D04 | S2, S13 | Missing | B1 lightweight monotonic reproducible harness. |
| B-D05 | S13 | Partial | B1 report targets/outliers, B3 human disposition. |
| B-D06 | S3, S7 | Partial | B1 verified environments only. |
| B-D07 | S1, S8, S10, S12 | Partial | B1 assess applicability and reuse only sufficient evidence. |
| B-D08 | S12 | Partial | B2/human minimize separately authorized provider use. |
| B-D09 | S9 | Partial | B1 prove default off and mock opt-in safely. |
| B-D10 | S8, S12 | Partial | B3/human explicit privacy/security and escaped-request decision. |
| B-D11 | S11 | Partial | B3 separately refresh dependency and license evidence. |
| B-D12 | S12, S13 | Partial | B3/human/M11 apply readiness and deployment boundaries. |
| BB-TD01 | S1, S2, S4 | Partial | B1 reuse and adapt appropriate synthetic test seams. |
| BB-TD02 | S4, S13 | Partial | B1 construct and hash neutral reproducible fixtures. |
| BB-TD03 | S13 | Missing | B1 retain raw observations and environment metadata. |
| BB-TD04 | S1, S2, S13 | Partial | B1 measure usable state and complete downloads, not event alone. |
| BB-TD05 | S5, S7, S13 | Missing | B1 separate local, limiter and synthetic model timing; B2 real-provider separately. |
| BB-TD06 | S5, S6, S8 | Partial | B1 inspect effective config and synthetic failures. |
| BB-TD07 | S2, S3, S9 | Partial | B1 fail-closed HTTP/WS/redirect and mock tracing. |
| BB-TD08 | S13 | Partial | B1 retain Markdown evidence without monitoring system. |
