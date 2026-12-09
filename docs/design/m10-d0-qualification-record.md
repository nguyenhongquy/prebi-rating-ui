# M10 D0 — Consolidated qualification record

Preparation only under [D0 handoff](https://github.com/nguyenhongquy/prebi-rating-ui/issues/53#issuecomment-7523643392),
[Batch D and HVP-01](https://github.com/nguyenhongquy/prebi-rating-ui/issues/53),
and [M10 parent](https://github.com/nguyenhongquy/prebi-rating-ui/issues/17).
This is the single milestone index, not execution or acceptance. All 88
traceability rows below are pending final candidate applicability and human
decision; they do not imply additional tests beyond approved obligations.

## Candidate register

| Item | D0 known state / future D1 field |
| --- | --- |
| Preparation FE baseline | `d96d298300ad0931186b1b65e251b2522a82d04c`, integrated A0/B0 and C0/C1 documentation, **not** accepted integrated application candidate. |
| Final FE / BE | Unknown; record exact clean source commits and upstream acceptance references. M7 accepted references FE `d20bd628300b8f53c8f768eb0e5c4b481534d600`, BE `52b9a55704a9f9219ab262f99f92012093c9d80f`; not automatically final. |
| Running build / configuration | Unknown; record runtime-reported FE/BE identity, build, model, retry, timeout, tracing, configuration and provenance without credentials. Verify running artifacts against source. |
| Guide source and version | Baseline manifest `0.1.0-draft`, `draft`, compatibility `not_qualified`, FE/BE commits null, documentation acceptance `pending`. Final source/version/acceptance unknown. |
| Guide archive / compatibility | Unknown for final candidate: record archive SHA-256, source commit, version, manifest, viewing mechanism and compatibility decision. C1 archive evidence is historical and not independently byte-inspected. |
| Environment | Unknown for final validation: record OS, browser/version, viewport, build, isolation, fixture identity, date and acceptance references. |

[A0 evidence](m10-a0-verification-matrix.md) is preparation (66 mapped IDs),
[A0 fixtures](m10-a0-synthetic-fixtures.md) and
[A0 plan](m10-a0-execution-plan.md) and
[A0 report](m10-a0-implementation-report.md) do not establish Batch A acceptance.
[B0 evidence](m10-b0-operational-evidence.md) is preparation (53 mapped IDs);
its [protocol](m10-b0-benchmark-protocol.md) and
[fixtures](m10-b0-benchmark-fixtures.md) and
[report](m10-b0-implementation-report.md) are not measurements. C0
[traceability](m10-c0-content-traceability.md) and
[report](m10-c0-implementation-report.md), C1
[report](m10-c1-implementation-report.md) and
[guide maintenance](../user-guide/README.md) describe draft infrastructure,
not DOC12 or compatible release.

[A0 acceptance](https://github.com/nguyenhongquy/prebi-rating-ui/issues/50#issuecomment-7522433875)
and [B0 acceptance](https://github.com/nguyenhongquy/prebi-rating-ui/issues/51#issuecomment-7523424723)
are preparation-only; [C0](https://github.com/nguyenhongquy/prebi-rating-ui/issues/52#issuecomment-7519681366)
and [C1](https://github.com/nguyenhongquy/prebi-rating-ui/issues/52#issuecomment-7520997996)
accept only those increments. Their historical execution results were
reported, not independently rerun in D0; human document checks remain
unconfirmed. No acceptance transfers across revisions automatically.

Upstream: M8 WP7 and M9 WP3 provisionally accepted; M8 overall and lecturer
walkthrough and M9 overall remain pending. [WP4](https://github.com/nguyenhongquy/prebi-rating-ui/issues/45#issuecomment-7521824243)
provisionally accepted B01/B02 corrections at FE `0b9b975d1226ff4eeb71c1b98bd7aee8359d4b84`;
534 full regressions reported, not rerun here, human checks unconfirmed,
capacity/peak memory unknown. WP5 [conventions](https://github.com/nguyenhongquy/prebi-rating-ui/issues/46#issuecomment-7522209166)
approved; [bounded whitespace investigation](https://github.com/nguyenhongquy/prebi-rating-ui/issues/46#issuecomment-7523267822)
reports prior navigation success but lost indentation/tab spacing, not
independently verified; Stage A blocked, no renderer adoption or Stage B/C
authorization. WP5/6/8 and overall M9 acceptance remain pending. Earlier
A0 statements reflecting older status remain historical.

## Evidence entry template

Use multiple entries per criterion where necessary, not one blended status.
E1 static source/contract inspection; E2 executed unit/domain; E3 executed
cross-repository; E4 executed browser/integrated; E5 separately authorized
real-provider; E6 human functional validation.

| Requirement ID | Exact candidate revision / runtime | Class | Evidence reference / origin | Execution status | Acceptance disposition | Remaining limitation | Human decision reference |
| --- | --- | --- | --- | --- | --- | --- | --- |
| *to fill* | *unknown until D1* | E1–E6 | *independent inspection vs historically reported vs independently executed* | passed / failed / blocked / not executed | satisfied / qualified / deferred / rejected / pending decision | *explicit* | *reference or pending* |

An unexecuted provider test remains **not executed**, even with an explicit
later deferral. No row below claims a passed final milestone or readiness.

## Batch D requirements and decisions (52)

Evidence and owner in each row refer to future work; all rows inherit
**execution not executed for final candidate; acceptance pending decision**.
T = [technical track](m10-d0-technical-validation.md);
L = [lecturer track](m10-d0-lecturer-validation.md).

| ID | Approved meaning | Evidence / owner and remaining action |
| --- | --- | --- |
| WP8-R01 | Establish exact integrated FE/BE and documentation candidate | D1 candidate register and compatible guide. |
| WP8-R02 | Require accepted upstream M8/M9 and Batch A–C evidence | D1 acceptance references; M8 provisional is not overall acceptance. |
| WP8-R03 | Consolidate requirements-to-evidence traceability | D1/D4 this index and evidence entries. |
| WP8-R04 | Reuse applicable upstream verification without duplication | D1 assess exact revision, including M8 corrections. |
| WP8-R05 | Prepare synthetic lecturer validation environment | D1 isolation and fixtures; no real data. |
| WP8-R06 | Execute H01–H12 human functional tasks | D2 T and L per availability and approved scope. |
| WP8-R07 | Prefer an unfamiliar lecturer for independent usability validation | D2 L; unavailable remains unverified. |
| WP8-R08 | Record task outcomes, interventions and limitations | D2 L observation template. |
| WP8-R09 | Preserve research neutrality and existing research instruments | D2 separate scripted technical and lecturer judgments. |
| WP8-R10 | Reconcile F01–F14 and outstanding cross-milestone UX findings | D1/D3 #42 register and AC11/14/17/22 below. |
| WP8-R11 | Verify essential keyboard, accessibility and recovery interactions | D2 T03/T04/T11/T12/T14, native keyboard and focus. |
| WP8-R12 | Classify defects and require targeted retesting | D3 defect template and affected evidence. |
| WP8-R13 | Record privacy, dependency and provider evidence dispositions | B3/D4 M7 L01–04, BE #19 and local privacy evidence. |
| WP8-R14 | Distinguish R1, R2 and R3 readiness | D4 qualified synthetic vs full operational, below. |
| WP8-R15 | Obtain explicit human M10 acceptance | D4 human decision reference. |
| WP8-R16 | Produce consolidated M11 handover with unresolved prerequisites | D5, including B2a/B2b institutional prerequisites. |
| BD-AC01 | Exact accepted integrated candidate and compatible guide | D1 candidate register and acceptance. |
| BD-AC02 | Batch A–C acceptance obligations reconciled | D1 A/B/C applicable evidence and decisions. |
| BD-AC03 | Complete M10-AC01–AC21 evidence matrix | D1/D4 milestone index below. |
| BD-AC04 | Synthetic-only isolated validation environment | D1 verified pre-navigation guards. |
| BD-AC05 | Track T and H01–H12 execution outcomes recorded | D2 T/L observations. |
| BD-AC06 | Independent lecturer usability demonstrated or explicitly unverified | D2/D4 L; unavailable not assessed. |
| BD-AC07 | Research-neutral validation and unchanged instruments | D2 L script and neutral generation. |
| BD-AC08 | Essential preparation, generation, review and approval checks succeed | D2 T/L and applicable A evidence. |
| BD-AC09 | Student export, research backup and recovery checks succeed | D2 T09–T13/T15 and applicable A evidence. |
| BD-AC10 | UX findings, keyboard and focus obligations dispositioned | D1/D3 #42 mapping and human checks. |
| BD-AC11 | No unresolved blocking defects within accepted readiness scope | D3/D4 resolution and retest. |
| BD-AC12 | Major defects corrected and retested or readiness narrowed | D3/D4 documented human decision. |
| BD-AC13 | O01–O15 and inherited limitations explicitly reconciled | D1/D4 obligations below. |
| BD-AC14 | Readiness level and remaining authorizations stated | D4 readiness decision. |
| BD-AC15 | Explicit human M10 acceptance or rejection | D4 record decision and authority. |
| BD-AC16 | Complete M11 handover | D5 explicit separate handover authorization. |
| D-D01 | WP8 consolidates qualification rather than developing features | D1/D3 reuse and scoped corrections only. |
| D-D02 | Exact accepted candidate and upstream evidence required | D1 candidate register. |
| D-D03 | Reuse applicable evidence, including latest M8 corrections | D1 exact-revision applicability. |
| D-D04 | Prefer one unfamiliar lecturer for formative validation | D2, unavailable remains unassessed. |
| D-D05 | Approximately three synthetic reflections for lecturer walkthrough | D2 planning assumption, not requirement to use real data. |
| D-D06 | Deterministic generation for usability validation | D1/D2 synthetic isolation. |
| D-D07 | Task-based observation, no additional research questionnaire | D2 L template. |
| D-D08 | Record independent, assisted, failed and unassessed outcomes | D2 L definitions. |
| D-D09 | Require independent essential-task completion for independent usability acceptance | D2/D4 assistance means correct/retest or withhold. |
| D-D10 | Reconcile existing UX findings without duplicate issues | D1/D3 existing #42 register. |
| D-D11 | Distinguish R1, R2 and R3 readiness | D4 decision. |
| D-D12 | Explicit human acceptance and M11 handover | D4/D5 separately authorized. |
| BD-TD01 | Maintain one consolidated qualification record | D1/D4 this index. |
| BD-TD02 | Use separate technical and lecturer validation tracks | D2 T/L templates. |
| BD-TD03 | Reuse existing synthetic fixtures and isolated browser harness | D1 adapt and revalidate applicable A0/C1 seams. |
| BD-TD04 | Use Markdown task and observation templates | D2 T/L documents, no observation app. |
| BD-TD05 | Record evidence applicability to exact candidate revisions | D1 evidence entries. |
| BD-TD06 | Separate execution status from acceptance disposition | D1/D4 template above. |
| BD-TD07 | Retest only affected requirements after scoped corrections | D3 defect/retest record. |
| BD-TD08 | Preserve unresolved obligations in the M11 handover | D5 readiness/handover below. |

## Milestone acceptance index (21)

Owners are exactly the approved allocation. Current status for each is
**not executed or not established for final candidate; acceptance pending**.
Historical evidence may be entered separately with its own status and SHA.

| ID | Approved acceptance subject | Owner | Current evidence / remaining action |
| --- | --- | --- | --- |
| M10-AC01 | Accepted integrated baseline | A/D | M8/M9 integration pending; D1 register. |
| M10-AC02 | Complete synthetic workflow | A | A0 J01–J04 plan; integrated execution pending. |
| M10-AC03 | Legacy compatibility | A/B | A0 E10 inventory, historical M6/M7; A0-N02 pending. |
| M10-AC04 | Experimental condition contrast | A | Historical M7 evidence; applicability revalidation. |
| M10-AC05 | Blinding and disclosure | A/C | M8 provisional, guide preliminary; final verification pending. |
| M10-AC06 | Research export integrity | A | WP4 provisional; integrated evidence pending. |
| M10-AC07 | Student PDF approval scope | A | CR-01 approved; accepted actual renderer pending. |
| M10-AC08 | Twenty-session workload | A/B | A0-N01 and B-MIX20 admissibility/measurements pending. |
| M10-AC09 | Persistence and recovery | A | A0 partial upstream evidence; integrated recovery pending. |
| M10-AC10 | No automatic request repetition | A | M7 synthetic historical evidence; final candidate pending. |
| M10-AC11 | Ownership and persistence | A | M8 improved historical evidence; final candidate pending. |
| M10-AC12 | Regression tests and builds | A/B | Final candidate execution pending; reported overlapping counts not additive. |
| M10-AC13 | Supported operating environments | B | Verified environment matrix pending. |
| M10-AC14 | Provider verification | B | M7 partial historical evidence or explicit qualified deferral. |
| M10-AC15 | Security, privacy and dependencies | B | Explicit current disposition pending. |
| M10-AC16 | German lecturer guide | C | WP1 accepted, full guide and DOC12 pending. |
| M10-AC17 | Documentation reproducibility | C | C1 draft infrastructure; final archive and compatibility pending. |
| M10-AC18 | Human functional validation | D | T/L not executed, D2 separate. |
| M10-AC19 | Blocking defect resolution | D | Final assessment/retest pending. |
| M10-AC20 | Limitations and readiness conditions | D | D4 human disposition pending. |
| M10-AC21 | M11 handover | D | D5 separate authorization pending. |

## Existing obligation register (15)

No duplicate issues created. Status is outstanding unless explicitly
superseded by an applicable accepted final-candidate decision.

| ID | Approved obligation | Owner / next disposition |
| --- | --- | --- |
| O01 | Overall M8 acceptance | Upstream: obtain explicit acceptance, not only WP7 provisional. |
| O02 | M8 lecturer walkthrough | Upstream/D2: execute and accept; reuse applicable evidence. |
| O03 | M9 production implementation and acceptance | Upstream: complete WP3–8; WP3/4 provisional only. |
| O04 | Multi-label and uncertainty presentation | Upstream: convention approved, implementation and actual renderer verification pending. |
| O05 | M7 real-provider verification | B2/human: applicable evidence or explicit qualified deferral. |
| O06 | Dependency advisories | B3: refresh against release candidate and disposition. |
| O07 | Earlier escaped request | B3/human: explicit privacy disposition; forwarding unknown, local evidence only. |
| O08 | Keyboard boundary selection | D2 T03: actual native manual verification. |
| O09 | Focus management | D2 T04/T14: actual manual verification. |
| O10 | Continuous integrated workflow | A1/A2: Batch A verification. |
| O11 | Backend #19 runtime provenance | B1: verify running BE commit, artifact prompt 1.2.0 and provenance. |
| O12 | Backend #19 correction persistence | A1: exact reconstruction, reload, correction persistence and original immutable; historical UAT revision 0 only. |
| O13 | German guide and distribution | C2–C4: final guide, archive, DOC12 acceptance. |
| O14 | Independent lecturer usability | D2: unfamiliar lecturer where feasible; unavailable not assessed. |
| O15 | Institutional and deployment prerequisites | M11/human: separately authorize institutional, billing, privacy, IAM and deployment. |

## #42 findings and exact residual obligations

Source [#42 findings register](https://github.com/nguyenhongquy/prebi-rating-ui/issues/42)
and [Gate A](https://github.com/nguyenhongquy/prebi-rating-ui/issues/42#issuecomment-7444308069).
Each finding is an observation, **not** a newly verified defect. F01–F08
preparation redesign was deferred in Gate A; F09/F10 were to be addressed in
touched UI. D1 must find exact accepted candidate evidence or explicitly
leave missing; no evidence is invented or duplicate issue created.

| Finding | Original obligation and next action |
| --- | --- |
| F01 | Dense introductory/editor guidance: preparation redesign deferred; D1 locate disposition. |
| F02 | Crowded navigation/header clipping: D1 verify accepted layout and source evidence. |
| F03 | File overview/editor scrolling: preparation redesign deferred; D1 locate disposition. |
| F04 | Confirmation/status/next action unclear: preparation redesign deferred; D1 locate disposition. |
| F05 | Readiness/progress and completion disconnected: preparation redesign deferred; D1 locate disposition. |
| F06 | Extraction settings/preview and small monospaced editor: preparation redesign deferred; D1 locate disposition. |
| F07 | Locked state/disabled explanation weak; direct transfer previously succeeded: D1 verify, do not claim transfer blocker. |
| F08 | Long completion/mapping/transfer presentation: preparation redesign deferred; preserve safeguards. |
| F09 | Repeated local-save/mapping acknowledgement: D1 verify distinction from external secure storage. |
| F10 | German terminology/file input/grammar: D1 compare candidate and guide. |
| F11 | UUIDs instead of labels: historical position disambiguation reported; D1 verify truthful labels and privacy. |
| F12 | Technical terminology dominates: D1 inspect candidate/guide. |
| F13 | Import/export/restore dominates entry: D1 verify contextual management. |
| F14 | Duplicate dropdown and batch selection: D1 verify distinct active/batch semantics. |

[#42 continuation](https://github.com/nguyenhongquy/prebi-rating-ui/issues/42#issuecomment-7446155320)
reports FE `8083bfc60a132afd4c7347006088d14546e2e02f`, 349 tests and
synthetic browser work; these are historical reported results, not D0
execution or final acceptance. AC11 remains partial: no real request in
that run but prior escaped request forwarding unknown, B3 privacy decision
required. AC14 remains partial: pointer checked, native keyboard `<select>`
did not change; programmatic fallback is **not** a pass (T03). AC17 remains
partial: focus snapshots captured, required focus targets not manually
verified (T04/T14). AC22 remains partial: separated preparation/transfer and
batch/correction evidence is not one continuous full journey (A1/T).
AC11 also requires no unauthorized dispatch, automatic regeneration, raw
provider errors or confidential metadata exposure; T11/T12 and B3 verify
their applicable parts. Exact per-finding final-candidate acceptance evidence
for F01–F14 was not established in D0; D1 must locate it or leave pending.

## Inherited limitations and readiness decision

A0-N01 admissible mixed 20 sessions, A0-N02 isolated legacy G1, A0-N03
final platform/isolation remain open. B0-N01 fixture/hash admissibility,
B0-N02 timing/reset/collective bounds and B0-N03 effective SDK/runtime and
dependency/security evidence remain open. C0-N01 narrow overflow (C3),
C0-N02 maintenance separation resolved in C1, C0-N03 CDN/offline (C3/DOC10),
C0-N04 historical export guidance (C2). C1-N01 portable search (C3), N02
version consolidation, N03 audit findings (B), N04 theme/offline
reproducibility (C3/DOC10). M7 L01 provider auth/latency/quotas/structured
output deferred; L02 fast-uri/Vite security disposition required; L03 WP2
separate acceptance record not recovered; L04 no pedagogical superiority
claim. BE pilot `76c14a3e90dfb049c8fe851c686108ce6cd6c179` differs from
M7 BE; equivalence is unverified.

R1 integrated technical readiness requires synthetic workflow, integrity,
persistence, recovery, operational qualification and compatible docs.
With provider verification explicitly deferred, label **qualified synthetic
technical readiness**, not full operational verification. R2 controlled
lecturer pilot readiness requires independent usability, instructions and
application privacy; it does not authorize real participant data or confer
institutional/research permission. R3 deployed operational readiness,
infrastructure, IAM, spending, monitoring and deployed runtime are M11.

Severity: **blocking** research data loss, premature disclosure, wrong
student association, unauthorized transmission, invalid approval content:
resolve before applicable readiness acceptance. **Major** essential task
not independently completable, unusable guide distribution or unreliable
recovery: correct/retest or explicitly narrow readiness scope. **Minor**
nonessential wording/cosmetic/convenience: documented deferral possible.
**Enhancement** additional filters/automation/convenience: separate backlog.
Accepted limitation is not a resolved defect; privacy, security and research
integrity cannot be downgraded merely to meet a milestone date.

Future defect entry: ID/reference; candidate/build/environment; scenario;
observed vs expected; severity and scope; evidence and privacy-safe details;
owner; correction authorization and commit; affected requirements/evidence;
retest result/revision; residual risk; human disposition/decision. D3 retests
only affected evidence after separately authorized correction; consequential
candidate changes require applicability reassessment.

D1 requires accepted M8/M9, applicable A–C, exact stable candidate, compatible
guide and verified isolation. D2 requires separate human execution
authorization and participant availability. D3 scoped correction; D4
explicit human Gate B; D5 separate closure/M11 authorization. M11 WP5 depends
on M10 acceptance, not WP2 packaging; B2a/B2b institutional, billing and
permission prerequisites remain separate. No real-data or cloud action is
authorized by D0.
