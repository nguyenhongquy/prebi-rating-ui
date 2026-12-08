# M10 A0 — Verification matrix

Authority: [M10-A0-ACT-01](https://github.com/nguyenhongquy/prebi-rating-ui/issues/50#issuecomment-7521379904),
[Batch A requirements](https://github.com/nguyenhongquy/prebi-rating-ui/issues/50),
and [parent #17](https://github.com/nguyenhongquy/prebi-rating-ui/issues/17).
This is inventory and planning, **not** Batch A acceptance. All assertions
below were inspected statically; no test was executed in A0. Reported M7
results are historical and not independently rerun.

## Evidence keys and applicability

All FE keys refer to the exact unaccepted candidate
`85ba7720dcf94184420231e03b5104a943f7c2b8`; BE keys refer to the qualified M7
backend `52b9a55704a9f9219ab262f99f92012093c9d80f`. Paths are relative to the
respective repository root. Locations identify test bodies, not proof of
execution. FE applicability to the eventual integrated candidate is **pending
M8/M9 acceptance and exact-revision revalidation**; BE applicability requires
the exact compatible backend candidate and revalidation. `Partial` describes
coverage for the mapped requirement, not a passed acceptance criterion;
`missing` means no inspected assertion establishes that requirement.

| Key | Exact source, test or function, and inspected assertion |
| --- | --- |
| F1 | FE `tests/preparation.test.mjs:522`, `unchanged extracted text can be reviewed and confirmed; later edits invalidate confirmation`: confirmed text retained, edits clear confirmation and pseudonymization. `:540`, `finalization freezes stable reflection IDs and escapes confidential CSV cells`: frozen ID preserved, formula-like filename escaped, cleanup after acknowledgements. |
| F2 | FE `tests/analyticsApi.test.mjs:48`, `analytics POST preserves exact unicode text and accepts only verified original provenance`: one POST contains exact ID and Unicode/whitespace text and returns verified backend commit; `:103`, `successful analytics rejects altered text, wrong identity/state, invalid coverage, and non-automatic provenance`: each mutated response is rejected as malformed. Component API assertions; no full journey. |
| F3 | FE `tests/analyticsGeneration.test.mjs:237`, `pending-save failure sends no request; explicit exact save retry and continuation dispatch once`; `:259`, `outcome-save failure retains complete result and exact retry does not regenerate or transition again`. Mocked persistence/request seams. |
| F4 | FE `tests/feedbackGeneration.test.mjs:431`, `partial success is preserved and explicit retry dispatches only the missing condition with the same lock`: G1 original preserved, G1.1 missing, call order G1/G1.1/G1.1 and identical locked analytics/reference. `:467`, `pending-save failure sends no request; exact save retry then explicit resume dispatches once`; `:490`, `G1.1 pending and outcome save retries preserve the attempt without redispatch`; `:555`, `outcome-save failure retries the exact outcome without redispatch or duplicate transition`: one success event. |
| F5 | FE `tests/wp3.test.mjs:146`, `WP3-T01–T04: assignment is unbiased, idempotent, independent, and limited to eligible pairs`: either controlled draw yields its corresponding stable assignment and restore does not redraw; `:246`, `WP3-T15–T25: practical selection is independent and baseline disclosure follows exact resolution`: preference A/select B, source/run reference fixed, baseline resolution gates informed review; `:337`, `WP3-CR-R03: all disclosure selectors filter internal identity and provenance sentinels`: comparison, baseline and informed outputs exclude condition/provenance sentinels. Controlled draws do not statistically prove unbiased randomness. Domain-level coverage; inspect UI again on final candidate. |
| F6 | FE `tests/wp7.browser.test.mjs:240`, `WP7 R001 actual parent workflow holds assignment, paired outcome, selection and baseline behind durable writes`: failed writes prevent disclosure/advancement, exact retries persist candidates, immutable originals and locked analytics preserved, backup and fresh-context restore match. Starts from imported paired fixture, not preparation. |
| F7 | FE `tests/wp7.browser.test.mjs:518`, `WP7 tied paired evaluation preserves candidate B selection and original references`: tie, B selection, reset restores original while checkpoint history remains; `:575`, `WP7 preference A may select and revise B before approval`: A preference, B selected/revised and approved; `:631`, `WP7 preserves an R1 final evaluation and requires R2 resolution before approval`: R1 preserved, R2 must resolve and approval points to R2. |
| F8 | FE `tests/wp7.browser.test.mjs:680`, `WP7 skips paired and questionnaires, blocks blank approval and retries exact rejection`: failed final/rejection candidates recovered exactly, blank approval disabled, one rejection event; `:773`, `WP7 incomplete historical pair remains exportable but cannot enter modern review`; `:801`, `WP7 incomparable and historical single-generation records remain exportable but cannot enter comparison`. |
| F9 | FE `tests/wp4.test.mjs:104`, `CR01 migration preserves historical approval and restore never broadens its content`: v1.3 migrates to `feedback_only`, preserves events/evaluations and no segments/references; `:141`, `CR01 requires scope and rejects stale or forged expanded approval sources`: expanded scope and exact checkpoint/source required. |
| F10 | FE `tests/studentFeedbackProjection.test.mjs:11`, `CR01 projects complete Unicode segments, uncertainty and ordered evidence without internal metadata`: exact concatenation, S1–S3, ordered references and exclusion of private sentinels; `:55`, `CR01 projection rejects dangling, duplicate and cross-reflection evidence and broken boundaries`; `:74`, `CR01 display IDs follow validated order after real segment splits and merges`. No actual PDF/ZIP renderer. |
| F11 | FE `tests/g11Workspace.test.mjs:852`, `persists 20 independent M3 sessions and duplicate bundle imports preserve them`: 20 imported prepared sessions, revision survives duplicate import; **not 20 mixed workflows**. `:887`, `bundle import atomically writes all M3 sessions and metadata`: injected failure leaves zero; later import yields two. |
| F12 | FE `tests/g11Workspace.test.mjs:585`, `populated v1.0 through v1.4 workspaces restore as exact established migrations`: compares restored sessions to migrated sources; 1.0/1.1 exports rejected by privacy eligibility, later fixtures export. Candidate-specific provisional v1.5 workspace/v1.4 session, not universal historical qualification. |
| F13 | FE `tests/g11Workspace.test.mjs:345`, `CR1 rejects unrecognized event metadata in both export modes without disclosing values`: both modes reject and storage is unchanged; `:420`, `CR4 preserves recognized model metadata and rejects unknown values in both export modes`: known models retained and tested unknowns rejected without values/storage changes. Does **not** cover B01's complete domain inventory. |
| F14 | FE `tests/g11Workspace.test.mjs:2341`, `emergency export includes non-selected unsaved snapshots and rejects equal-revision content conflicts`: unsaved later snapshot included, same-revision conflict rejected in tested case. Does not establish B02 across all candidate orders/newer revisions. |
| F15 | FE `tests/wp7.browser.test.mjs:423`, `WP4-T46 already-durable recovery causes no further physical session writes`: instrumented IndexedDB attempts, commits **and metadata writes** unchanged after recovery; recovered and durable values equal candidate with one approval event. `:908`, `WP7 failed workspace replacement aborts the real IndexedDB transaction atomically`: failed replacement leaves full state and committed-write count unchanged. `:961`, `WP7 lock is exclusive across same-origin tabs and ownership transfer refreshes before editing`: second tab waits and sees durable checkpoint after takeover. |
| F16 | FE `tests/wp7.browser.test.mjs:81`, `WP4 actual IndexedDB export and restore preserve custom configuration and every research session`; `:107`, `WP4 snapshot cannot mix an interleaved atomic metadata and session write`; `:160`, `WP4 privacy-ineligible metadata blocks browser normal and emergency downloads`. Applies only to exercised fixtures, not complete B01. |
| F17 | FE `tests/m7_wp7/cross_repo.test.mjs:83`, `backend schemas and fixtures match the pinned source byte-for-byte`: clean backend SHA, schema bytes, fixture paths and hashes; `:139`, `canonical validators agree on valid fixtures and executable contract mutations`: condition, text, identity, score, reference and timestamp mutations; `:219`, `Unicode code-point and whitespace boundaries stay aligned`: exact Unicode, accepted 15,000 and rejected 15,001 code points across frontend/backend; `:258`, `F06 six-digit UTC generation timestamps have backend and frontend parity`: both accept six fractional digits. Historical reported M7 4/4; **not run in A0** and final candidate must be checked. |
| F18 | FE `tests/m7_wp7/browser_journeys.mjs:132`, `verifyBatch`: ordered nonoverlapping calls share exact locked analytics, originals and provenance; `:258`, `verifyPersistence`: exact pending/outcome save recovery does not redispatch; `:309`, `verifyFailures`: both failed-condition directions, missing-only retry; `:354`, `verifyBoundaries`: uncertain transport does not automatically retry. These use imported confirmed workspace. M7 acceptance reported B02–B05; A0 static only. |
| F19 | FE `tests/g1Api.test.mjs:42`, `G1 request uses the standalone endpoint and retains original response`: one POST `/api/g1/generate`, exact request, raw/output preserved; `:59`, `validates every dimension, score, synthesis group and evidence reference`: rejects invalid score/dimension/references; `:83`, `errors are explicit, safe, and never retry automatically`: one call per error, no secret echo. Mocked fetch, not integrated legacy runtime. |
| F20 | FE `tests/lecturerSession.test.mjs:54`, `partial failure preserves success; retries are explicit and sequential`; `:100`, `all preferences are explicit; draft source is independent of preference`; `tests/reviewContract.test.mjs:59`, `edited approval records wall-clock interval and immutable snapshot`. These are legacy/demo and review-contract checks, not substitutes for G1.1 or actual exports. |
| B1 | BE `tests/test_g1_parity.py:44`, `test_research_prompt_and_schema_fingerprints`: fixed historical prompt/schema hashes and no analysis/evidence profile in G1 prompt; `:66`, `test_runner_returns_original_output_and_uses_segment_ids`: fake model output unchanged and callbacks empty; `:81`, `test_invalid_provider_output_is_rejected`: invalid evidence, scores, dimensions and empty feedback rejected; `:105`, `test_tracing_rejected_before_provider_or_rate_limit`; `:186`, `test_g1_rejects_analysis`. Exact M6/M7 accepted baseline context; no real-provider evidence. |
| B2 | BE `tests/test_feedback_api.py:544`, `test_v2_pair_has_identical_source_and_isolated_actual_prompts`: identical source/reference, G1 JSON only rubric/reflection, G1.1 includes approved annotations, distinct run IDs, correct provenance and 7.5s reservations; `tests/test_m7_g11_generation.py:273`, `test_g1_and_g11_prompt_share_base_payload_and_select_only_pinned_supplement`: normalized shared base and condition-specific supplement. Mocks, not provider execution. |
| B3 | BE `tests/test_m7_g11_generation.py:317`, `test_shared_runner_validates_single_structured_invocation_and_records_provenance`: one structured invocation and condition-specific components; `tests/test_m7_generation_core.py:170`, `test_feedback_prompt_is_deterministic_and_preserves_exact_segment_input`; `:291`, `test_feedback_runner_rejects_invalid_structured_output`. |
| B4 | BE `tests/test_feedback_sdk_limits.py:65`, `test_installed_sdk_retries_zero_means_one_intercepted_transport_request`: guard installed, one intercepted `_request_once`, timeout 0.25, max retries zero; `:94`, `test_sdk_network_guard_fails_closed`: socket and DNS operations raise; `:114`, `test_feedback_service_uses_specific_model_timeout_and_actual_identifier`: fake factory receives configured model/timeout. `tests/test_rate_limit.py:8`, `test_local_request_slots_are_spaced_by_7_5_seconds`: fake clock waits 6.5s after 1s; `tests/test_research_tracing.py:11`, `test_explicit_tracing_checks_eu_project`: mocked client, not live service. One intercepted request is not exactly-once provider execution. |

## Requirement mapping

Each row inherits the exact revision, path, test, assertion and applicability
from its evidence keys above; execution is **static inspection / not run in
A0** for every row. `—` means missing candidate evidence. All actions require
separate activation and accepted integrated candidate; A1/A2 are planned
owners, not authorization.

| ID | Evidence | Coverage | Applicability and remaining action |
| --- | --- | --- | --- |
| BA-R01 | F17 | Partial | Historical pinned FE/BE contract only; A1 establish accepted integrated revisions and applicability register. |
| BA-R02 | F1, F6 | Partial | Separate preparation and imported review; A1 continuous preparation-to-export. |
| BA-R03 | F4, F8, F18 | Partial | A1 continuous rejected/partial/retry trajectories. |
| BA-R04 | F5, B2 | Partial | A1 integrated contrast and disclosure in both assignments. |
| BA-R05 | F2, F6, F18, B3 | Partial | A1 exact source, identifiers, originals and history end-to-end. |
| BA-R06 | F6, F16 | Partial | A1 complete mixed export and fresh-context restore after live transitions. |
| BA-R07 | F9, F10 | Partial | A1/WP8 actual individual PDF/ZIP and exact historical versus expanded scope. |
| BA-R08 | F11 | Partial | A2 twenty **mixed transitioned** sessions; import-only test insufficient. |
| BA-R09 | F3, F4, F15, F18 | Partial | A2 browser termination, failure boundaries and explicit recovery. |
| BA-R10 | F12, F15, F16 | Partial | A2 final-schema ownership, atomic replacement and historical migration. |
| BA-R11 | F19, B1 | Partial | A2 run exact legacy inventory against accepted candidate, including actual integration. |
| BA-R12 | F17, F18, B4 | Partial | A1/A2 add pre-navigation fail-closed resource/API/WS and redirect control, record blocked requests; pinned provenance. |
| E01 | F1, F6 | Partial | A1 continuous preparation → analytics → pair → unchanged approval → export. |
| E02 | F7, F10 | Partial | A1 perform actual analytics correction and revised approval continuously. |
| E03 | F3 | Partial | A1 exercise rejection and prove advancement blocked end-to-end. |
| E04 | F4, F18 | Partial | A1 rerun both failure directions on integrated candidate; verify no automatic redispatch. |
| E05 | F7 | Partial | A1 preference A/select B plus both assignments and preserved originals. |
| E06 | F7 | Partial | A1 reset/revise, R1/R2 and final artifact in continuous flow. |
| E07 | F8, F9 | Partial | A1 verify actual student export excludes rejected records. |
| E08 | F6, F16 | Partial | A1 mixed transitioned workspace JSON export and fresh-context restore. |
| E09 | F9, F10 | Partial | A1/WP8 real PDF and ZIP, inspect content, references and associations. |
| E10 | F19, F20, B1, F17 | Partial | A2 run legacy inventory below against accepted compatible candidate. |
| RI01 | F1, F2, F10, B2 | Partial | A1 inspect exact Unicode source and stable IDs through all artifacts. |
| RI02 | F6, F7, F18 | Partial | A1 compare immutable original analytics and both candidates throughout. |
| RI03 | F4, F18, B2 | Partial | A1 assert both requests and outputs use identical locked confirmed source. |
| RI04 | B1, B2 | Partial | A1 verify actual prompts/request projections exclude G1.1 annotations from G1. |
| RI05 | B2, B3 | Partial | A1 pin accepted rubric/prompt components and actual condition contrast. |
| RI06 | F5, F6 | Partial | A1 verify blinded assignment/disclosure sequence with neutral UI fixtures. |
| RI07 | F7 | Partial | A1 validate preference, selected condition, evaluation and revision independently. |
| RI08 | F10 | Partial | A1 inspect exact item references in rendered PDF/ZIP against locked source. |
| RI09 | F6, F18 | Partial | A1 inspect both originals and histories in complete research export. |
| RI10 | F8, F9, F12 | Partial | A2 historical fixtures must not fabricate records or widen approval. |
| RI11 | F9, F10 | Partial | A1 actual renderer, approved revision/reflection and historical feedback-only scope. |
| RI12 | F13, F16 | Partial | Upstream B01/FIX-AC01–04 acceptance; A1 verify both export modes, no values in diagnostics, unchanged storage, no mapping/credentials. |
| RI13 | F4, F18, B4 | Partial | A1 instrument local export requests and telemetry; no backend/LLM export dispatch. |
| RI14 | F8, F12, F13 | Partial | Preserve unknown provenance; distinguish unknown required technical metadata rejection per B01; A2 historical cases. |
| P01 | F11 | Partial | A2 twenty mixed states and real transitions, not only imported sessions. |
| P02 | F6 | Partial | A2 terminate/reopen browser process and inspect durable state. |
| P03 | F3 | Partial | A2 actual browser interrupted analytics and explicit recovery. |
| P04 | F4, F18 | Partial | A2 actual browser interrupted feedback and exact missing-only retry. |
| P05 | F3, F4, F18 | Partial | A2 pending-save failure in both analytics/feedback; no dispatch before durable pending. |
| P06 | F3, F4, F18 | Partial | A2 generated-response write failure retains candidate without redispatch. |
| P07 | F6, F8 | Partial | A2 actual evaluation persistence fault and exact retry; compare durable state. |
| P08 | F6, F8, F15 | Partial | A2 terminal decision fault, exact candidate recovery, one committed event. |
| P09 | F15 | Partial | A2 revalidate cross-tab ownership and handover on final candidate. |
| P10 | F11, F15, F16 | Partial | A2 atomic replacement/configuration with failure and cancellation. |
| P11 | F14 | Partial | Upstream B02/FIX-AC05–06: all equal-revision conflicts before latest selection, including rev5 A / rev6 B / rev5 C; A2 emergency export/recovery limitations. |
| P12 | F6, F14, F16 | Partial | A2 fresh-context restore plus B02 ordering counterexample and atomic replacement. |
| P13 | F15 | Partial | A2 reuse attempted/committed counters; already-durable recovery no additional physical writes. |
| P14 | F9, F12 | Partial | A2 populate and revalidate all accepted historical versions and privacy limitations. |
| J01 | F1, F6 | Missing | A1 single continuous browser journey from preparation through unchanged approval and actual export; imported starts do not count. |
| J02 | F7, F10 | Missing | A1 continuous correction → revised approval → actual export. |
| J03 | F8, F9 | Missing | A1 continuous mixed approved/rejected/incomplete eligibility and actual export. |
| J04 | F11, F15, F16 | Missing | A2 20 mixed sessions through interruption, recovery, backup and restore, not fixture import alone. |
| BA-AC01 | F17 | Partial | A1 accepted candidate and complete applicability register; no acceptance implied. |
| BA-AC02 | F1–F10, F19, F20, B1 | Partial | A1/A2 execute E01–E10, fill gaps and record individual results. |
| BA-AC03 | F1, F6, F7, F11 | Missing | A1/A2 execute J01–J04 continuously. |
| BA-AC04 | F5, F7, F10, F13, B2 | Partial | A1 all RI01–14, including accepted B01 metadata inventory. |
| BA-AC05 | F6, F16 | Partial | A1 complete mixed export and fresh restore, B01 both modes. |
| BA-AC06 | F9, F10 | Missing | A1/WP8 actual rendered PDF/ZIP for historical and expanded scopes. |
| BA-AC07 | F11 | Missing | A2 twenty mixed workflow states with transitions and durable evidence. |
| BA-AC08 | F3, F4, F14, F15 | Partial | A2 P01–P14, including accepted upstream B02 conflict fix. |
| BA-AC09 | F4, F15, F18, B4 | Partial | A2 no automatic repeat or duplicate durable originals; no exactly-once-provider claim. |
| BA-AC10 | F17, F19, B1 | Partial | A2 rerun legacy and applicable upstream regression suites. |
| BA-AC11 | F17, F18 | Partial | A1/A2 isolate HTTP/API/WS/redirects and prove reproducibility on candidate. |
| BA-AC12 | — | Missing | A2 consolidate evidence and seek explicit human acceptance; A0 itself accepts nothing. |

## Legacy G1 inventory (E10)

[M6 acceptance](https://github.com/nguyenhongquy/prebi-rating-ui/issues/14#issuecomment-7409802326)
pins FE `2bf400119f4269ce361aa8e78d987ccfa57fe031`, BE
`5318316482c4861be4746ce28545746cc21eda65`; M6 integration FE
`732a7c32218905f5f2624457b6c9dcf26ab89c31`.
[M7 acceptance](https://github.com/nguyenhongquy/prebi-rating-ui/issues/34#issuecomment-7477644230)
pins FE `d20bd628300b8f53c8f768eb0e5c4b481534d600` and BE B1–B4 above.
Candidate F19/F20 are static at FE `85ba7720…`; their three test files have
identical Git blob IDs at M6 FE `2bf40011…`, M7 FE `d20bd628…`, and the
candidate (`g1Api.test.mjs` `b416dad0d104609eb713b62318ec442a597412d1`,
`lecturerSession.test.mjs` `4ec72e56ce529c02bb961422b0ad96b483bc42f9`,
`reviewContract.test.mjs` `cdf4d1211e6da9233180c9ab31edd1c7749fed6b`).
BE `test_g1_parity.py` blob
`b59b39476157be886564fc36e56706dbdeef1db8` is identical at M6
`53183164…` and M7 `52b9a557…`. This proves test-file identity only, not
candidate behavior or new acceptance. Recompare final candidate before execution:

1. Standalone G1 endpoint, request shape, exact raw/output preservation,
   segmentation IDs, validation, safe errors and no frontend automatic retry:
   F19; rerun accepted tests and compare final candidate behavior.
2. Historical G1 prompt/schema fingerprints, no analytics in request, exact
   segment identities/output, invalid output rejection and tracing disabled
   before model/limiter: B1; check compatibility at final BE candidate.
3. Cross-repository schema/fixture parity, Unicode and provenance: F17;
   M7 browser launcher deliberately disables historical G1, so it is **not**
   an integrated legacy G1 success test. A2 must plan a separately isolated
   synthetic legacy endpoint regression.
4. Legacy demo partial retry and preference/selection distinctions: F20;
   demo is not G1.1 and is not sufficient for E10 by itself.
5. M6 acceptance retains unverified exact Stage D backend attempt count,
   focused accessibility coverage and no scientific-quality,
   production-reliability or deployment claim. M7 retains D07 live-provider
   deferral, L02 dependency risk, L03 WP2 documentary distinction, and L04 no
   pedagogical superiority claim. Preserve these in final applicability.

## Upstream blockers

[M9 WP4 B01/B02 and FIX-AC01–08](https://github.com/nguyenhongquy/prebi-rating-ui/issues/45#issuecomment-7520853462)
remain pending upstream acceptance. B01 requires authoritative domains for
analytics original/reviewed schema/codebook and other configurable technical
metadata, recognized values retained, unknown values rejected where required
in **both** export modes, value-free diagnostics and unchanged storage.
Generated IDs/timestamps/references are not automatically configurable
metadata. B02 requires checking **all** equal-revision conflicts before
selecting the latest: durable rev5 A, applied rev6 B, candidate rev5 C must
fail regardless of ordering. FIX-AC01 inventory, 02 recognized preservation,
03 unknown rejection, 04 safe diagnostics/storage, 05 all conflicts,
06 nonconflicting latest, 07 regression/browser, 08 report/registry evidence
remain pending. A0 defines no competing metadata registry or recovery logic.
Final accepted M9, WP8 and schema/annotation decisions must be revalidated.
