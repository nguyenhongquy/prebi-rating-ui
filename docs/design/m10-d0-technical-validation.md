# M10 D0 — Track T technical validation template

Planning only. [HVP-01](https://github.com/nguyenhongquy/prebi-rating-ui/issues/53)
requires human developer verification; none has occurred in D0. Track T
may prescribe trajectories but is narrower than Batch A and should reuse
accepted applicable automated evidence rather than repeating every journey.
Selectors and final candidate behavior are not asserted here.

## Entry, isolation and common evidence

Before any D2 session, D1 must establish exact accepted compatible FE/BE,
actual running build/config and acceptance references; applicable accepted
A/B results; compatible German guide and verified viewing mechanism. Fix
the candidate for the session, and use only a dedicated synthetic workspace
and fresh isolated browser profile. Deterministic generation uses neutral
synthetic fixtures; no participant data, production credentials, external
provider or tracing calls.

Before navigation install fail-closed method/resource/path/origin HTTP/API
guards, block service workers and upstream WebSockets, block redirects or
verify each destination before following, and record unexpected blocked
requests as findings. Reuse applicable
[A0 isolation plan](m10-a0-execution-plan.md) and C1 capture patterns only
after proving their suitability; WP7 dev helper alone lacks explicit WS and
redirect protection. Verify isolation and runtime identity; stop on unknown
or mismatch. No production hooks or new harness are implemented here.

Use the [A0 synthetic fixtures](m10-a0-synthetic-fixtures.md) and separate
[B0 eligible PDF cases](m10-b0-benchmark-fixtures.md) after final-contract
admissibility checks; a subset is sufficient for T and imported setup is not
a continuous Batch A journey. Exact source, IDs, approval scope and
annotation rules must be verified. For each task record candidate FE/BE,
runtime/config and guide, OS/browser, fixture/hash, prerequisite state,
action, observed result, durable/artifact evidence, outcome, blocked requests,
limitations, defect reference, retest revision and human decision. Record
not assessed if not performed; no success from a mock or screenshot alone.

Common retest rule for **every** T01–T15: after an authorized change affecting
the relevant UI, data, runtime, guide, isolation, export or persistence,
recheck candidate identity and repeat that affected task and its dependent
checks; reassess other evidence applicability, not the entire suite blindly.
Any consequential integrity/privacy issue stops applicable readiness.

## Targeted checks

| ID | Prerequisite / synthetic action | Required expected result and evidence |
| --- | --- | --- |
| T01 | Accepted candidate, isolated profile and compatible guide: start application and guide through approved viewing mechanism. | Correct compatible app/guide and environment; record source/runtime/guide/archive identities, manifest and actual viewing mechanism. |
| T02 | Synthetic PDFs with known exact text and pseudonymous mapping: prepare and transfer. | Exact extracted and prepared text and correct pseudonymous association; verify mapping secured separately, no confidential mapping in research workspace; record source and transferred artifacts. |
| T03 | Review a synthetic multi-sentence reflection with valid grapheme-safe alternative boundaries: use **native keyboard interaction** to select a non-sentence boundary, and inspect preview. | Actual selected boundary changes by keyboard and preview is correct; record OS/browser, keys, before/after selection, observable result. Programmatic selection after ineffective keyboard is not a pass; #42 AC14/O08. |
| T04 | Correctable synthetic analytics with Unicode/whitespace, original and editable working state: split with reviewed classifications, cancel, apply and merge, including conflicts; inspect focus after split/merge/cancel and save-failure recovery. | Correct focus returns to affected segment where required; exact text reconstruction, no normalization, original immutable, no cancelled mutation; capture actual focus targets and durable vs unsaved state; #42 AC17/O09. |
| T05 | Applied correction in T04: confirm analytics and reload. | Correct durable reviewed revision, immutable original, exact reconstructed locked source and provenance; compare durable state and downstream source; BE #19 revision-0 UAT is insufficient. |
| T06 | Complete comparable deterministic feedback pair with persisted assignment: enter comparison and progress through approved gates. | Durable blinded assignment before disclosure; no condition identity or premature informed review; record gate sequence and artifacts without revealing conditions to lecturer. |
| T07 | Resolved comparison and selected candidate: revise as required, evaluate exact checkpoint. | Preference, selection and evaluation distinct; exact selected revision retained, correct lineage and prior originals preserved. |
| T08 | Two eligible cases: approve one unchanged and one revised after required evaluations. | Durable approvals reference exactly the appropriate checkpoints and authorized scope; inspect stored decisions, not only UI. |
| T09 | Separate eligible case: reject feedback and attempt student export. | Rejection durable and excluded from student export; research history preserved as permitted; inspect actual eligibility and artifacts. |
| T10 | Accepted renderer and collective contract; approved expanded and historical examples: export individual PDF and ZIP. | Correct student association, exact approved feedback and complete locked reflection for expanded; sequential segments and clickable exact references; historical feedback-only narrower, ineligible excluded; inspect actual PDF/ZIP content and destinations. |
| T11 | Controlled synthetic pending generation: interrupt, reopen and explicitly retry only where permitted. | No automatic repeat, uncertain outcome visible, explicit retry required; record request counters and durable state. An explicit retry can repeat provider execution, not exactly-once. |
| T12 | Test-only synthetic persistence failure at pending/outcome boundary: recover exact failed candidate without dispatching again. | Exact saved recovery, no duplicate generation or committed originals; compare durable candidate and physical attempted/committed writes where applicable. |
| T13 | Committed mixed research workspace and configuration: export JSON, restore into fresh isolated context. | Complete committed record and configuration restored, no confidential mapping or prohibited metadata; compare downloaded bytes/parsed contents and durable storage. |
| T14 | Relevant essential workflow controls available: navigate using actual keyboard, including dialogs, validation and recovery. | Essential controls operable with visible focus and meaningful focus return; observe actual focus targets; #42 AC17/O09. No general accessibility-conformance claim. |
| T15 | Workspace restored by T13 with correct session state: continue working. | Correct workflow state, ownership and available actions; confirm progress and durable state without duplicate generation. |

For T03/T04 retain [#42 continuation](https://github.com/nguyenhongquy/prebi-rating-ui/issues/42#issuecomment-7446155320):
pointer paths and focus snapshots were reported; keyboard selection and
focus-target assertions were not established. T11/T12 support AC11 but do
not resolve the earlier escaped request's unknown forwarding or its privacy
disposition. T01–T15 do not themselves replace the continuous Batch A
preparation-to-finalization requirement (AC22).
