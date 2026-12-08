# M10 A0 — Synthetic fixture specification

Planning only; no fixtures were generated or executed. Authority:
[M10-A0-ACT-01](https://github.com/nguyenhongquy/prebi-rating-ui/issues/50#issuecomment-7521379904),
[CR-01](https://github.com/nguyenhongquy/prebi-rating-ui/issues/16#issuecomment-7488030769).
Final construction awaits separately authorized A1/A2 and the accepted
integrated frontend/backend, export contracts, and annotation conventions.

## Twenty-session mixed workspace

Use one synthetic workspace, unique stable workspace/bundle/reflection/session
identifiers, deterministic labels `R001`–`R020`, fixed test clock and
reproducible unique synthetic IDs. Each reflection is invented, explicitly
nonparticipant data, and has exact preserved text, segment order and IDs.
Make state transitions through the applicable UI/domain contract and persist
them; record checkpoints and input/output hashes without logging sensitive
content. Imported setup states can seed targeted tests but do **not** count as
continuous J01–J04 journeys or satisfy twenty transitioned mixed sessions.
The following target states are mutually exclusive; total **20**:

| IDs | Count | Target state and required evidence |
| --- | ---: | --- |
| R001–R002 | 2 | Preparation/analytics pending: one prepared awaiting analytics; one interrupted pending analytics after durable pending and before outcome. Confirm exact source and explicit recovery/no silent dispatch. |
| R003–R004 | 2 | Analytics rejected: preserve original/reviewed histories and rejection; assert ineligible for feedback and student export. |
| R005–R006 | 2 | Analytics confirmed, generation pending: locked source and pending generation; one pending before dispatch, one interrupted during generation. Verify consent and exact candidate recovery. |
| R007–R008 | 2 | Partial pair: alternate failed G1 and G1.1 directions, retain successful immutable original, explicitly retry **only** missing candidate; checkpoint partial state before retry. |
| R009–R011 | 3 | Complete paired evaluation/selection: vary both persisted A/B assignments, readiness and preference; include preference A with practical selection B, plus tie. No premature identity/condition disclosure. |
| R012–R014 | 3 | Selected/revision: baseline resolved or explicitly skipped, edit/reset and preserve originals; R1 final evaluation survives R2 revision and R2 resolution is required. |
| R015–R017 | 3 | Expanded approvals: one unchanged, one revised, one multi-label/uncertainty case; each binds exact approved checkpoint and complete locked confirmed reflection. Export only after final human-approved display conventions and accepted renderer. |
| R018–R019 | 2 | Feedback rejected: persist decision/reason and verify research export retains history while student PDF/ZIP excludes both. |
| R020 | 1 | Historical modern feedback-only approval: construct from accepted populated historical example via established migration, preserve exact prior approval and unknown provenance; never broaden to reflection/annotation scope. |
| **Total** | **20** | **2 + 2 + 2 + 2 + 3 + 3 + 3 + 2 + 1 = 20**. |

Status counts must be taken at an explicit snapshot; R007/R008 can later
transition through retry for E04, with before/after checkpoints preserved.
R001/R002 preparation state may involve preparation workspace state as well
as research sessions: final accepted contract must determine admissible session
representation, rather than inventing invalid records. If a valid 20-session
snapshot cannot represent these statuses, stop and seek a decision before A1/A2.

## Supplementary variations and contracts

- Both A/B assignment permutations; independent practical selection with
  preference A/select B; explicit tie, skipped paired evaluation and skipped
  baseline/final questionnaires. Track distinct preference, selection,
  evaluation and revision fields; never infer one from another.
- R1/R2 evaluation identity and revision lineage; reset followed by edit;
  unchanged versus revised approval and rejection. Original analytics and
  both original feedback artifacts remain immutable.
- Incomplete paired, incomparable paired and historical single-generation
  records remain noncomparable; no fabricated candidate, historical event,
  provenance, timestamp or annotation. Add a separate **legacy ineligible**
  record to a supplementary scenario, not the twenty-session allocation;
  verify it never acquires modern student-export eligibility.
- Unicode, emoji, combining marks, CRLF, repeated whitespace, blank and
  multi-segment content; preserve complete locked text and code-point offsets.
  Include ordered item-level evidence references, reordered segment IDs and
  explicit invalid dangling/duplicate/cross-reflection references. Verify
  visible sequential S1… IDs and individually clickable references in actual
  PDF/ZIP; preserve full text and exact approved qualitative feedback.
- SW/UA/HA labels, multiple labels and uncertainty must follow the ultimately
  human-approved convention; CR-01 specifies black text and SW red/UA
  green/HA blue highlights and a legend, but does not settle presentation of
  multiple labels or uncertainty. Do not invent a convention.
- No scores, research-only metadata, confidential mapping, credentials,
  provider logs or prohibited values in student export. Research export
  retains both candidate originals and histories when eligible, excludes
  mappings/credentials/prohibited metadata, and does not infer unknown
  provenance. Test B01 accepted domain rules for both normal and emergency
  exports without exposing rejected values or changing storage.

## Reuse and suitability

At FE `85ba7720dcf94184420231e03b5104a943f7c2b8`,
`tests/wp7/fixtures.mjs` constructs ten mixed imported states R001–R010 using
domain transitions, fixed bundle/session IDs and a fixed clock from
`tests/feedbackTestUtils.mjs`; it validates each session. Its candidate
feedback text interpolates `condition` into lecturer-visible text, and its
R010 attempt IDs use `randomUUID()`. Therefore it is useful for domain state
and invariant design, **not** a ready-to-use neutral/reproducible lecturer
fixture. Replace condition markers with neutral synthetic wording and inject
deterministic IDs in future test-only construction; assert no condition,
model or provenance markers reach blinded UI before permitted disclosure.
No application production hook or methodology change is authorized.

`tests/g11Workspace.test.mjs`'s 20-session import and
`tests/wp7.browser.test.mjs`'s ten-session imported workspace are useful
partial persistence evidence, not mixed continuous journey evidence.
Reuse accepted M9 WP8 PDF/ZIP journeys only after acceptance and applicability
review. B0's twenty eligible PDFs are a **separate** benchmark fixture, not
these twenty mixed sessions.

## Continuous journeys and expected artifacts

| Journey | Required transitions (not merely import) | Verify |
| --- | --- | --- |
| J01 | Prepare synthetic input → confirm analytics → generate pair → evaluate/select → unchanged approval → export. | Exact source/IDs, same locked source, disclosure gates, originals, approval reference, actual JSON and applicable PDF/ZIP, fresh-context restore. |
| J02 | Prepare → generate analytics → make a supported correction → confirm → pair → select and revise → R1/R2 evaluation → approve → export. | Original vs reviewed analytics history, exact approved revision and student content; no invented annotation rule. |
| J03 | Progress approved, rejected and incomplete cases; export the mixed workspace. | Research JSON retains eligible histories; student outputs include only exact approved scope and correct association; rejection/incomplete excluded. |
| J04 | Progress a twenty-session mixed workload; interrupt, induce authorized test-only persistence faults, explicitly recover, backup and restore in a fresh context. | Physical attempted/committed writes, exact durable candidates, ownership, no duplicate originals, all sessions and configuration coherent. |

Inspect actual downloaded JSON/PDF/ZIP and durable IndexedDB, not only mock
return values. No automated retry on uncertain results; one persisted original
does not prove exactly-once provider execution. No participant data, live
provider or backend execution is authorized by this specification.
