# M9-WP4 research workspace export

## Status and authority

Independent Gate B candidate, **not acceptance**. Implementation activation was
provided separately by the user. The governing records are
[Gate A](https://github.com/nguyenhongquy/prebi-rating-ui/issues/45#issuecomment-7518047286),
[CR-01](https://github.com/nguyenhongquy/prebi-rating-ui/issues/45#issuecomment-7518263685),
[CR-02](https://github.com/nguyenhongquy/prebi-rating-ui/issues/45#issuecomment-7518673874),
[CR-03](https://github.com/nguyenhongquy/prebi-rating-ui/issues/45#issuecomment-7519217786),
[CR-04](https://github.com/nguyenhongquy/prebi-rating-ui/issues/45#issuecomment-7519637491),
and [CR-R01](https://github.com/nguyenhongquy/prebi-rating-ui/issues/45#issuecomment-7520853462).
Amendments qualify historical export compatibility and emergency backup
availability; they do not invalidate or alter stored research records.

Repository `nguyenhongquy/prebi-rating-ui`, branch `m5-uat-improvements`:

- Baseline: `7bc0161a9a726b829e623af7c2f0325cfafc88f6`; repository, exact
  branch, baseline and clean worktree were verified before editing.
- Implementation: `c74102ada7e00f733397fff9a74b12cb616a2231`.
- Initial implementation report: `85ba7720dcf94184420231e03b5104a943f7c2b8`.
- Correction implementation: `81a6b8d080b65800020487b690e942381332012e`,
  based on `85ba7720dcf94184420231e03b5104a943f7c2b8`. Repository, branch,
  exact baseline and clean worktree were verified before correction edits.
- This updated report is committed separately; its commit is the one containing
  this file. A commit cannot include its own final hash in its contents.
- Changed implementation files: `src/g11Workspace.ts`,
  `src/G11Workbench.tsx`, `src/workspaceExportEligibility.ts`,
  `tests/g11Workspace.test.mjs`, `tests/feedbackTestUtils.mjs`,
  `tests/wp4.test.mjs`, `tests/wp7.browser.test.mjs`, and
  `tests/wp7/fixtures.mjs`. This report is the only additional file.
- Correction implementation and tests changed `src/g11Workspace.ts`,
  `src/workspaceExportEligibility.ts`, `tests/feedbackTestUtils.mjs`,
  `tests/g11Workspace.test.mjs`, and `tests/wp7.browser.test.mjs`; this report
  records the correction separately.

WorkspaceExport remains v1.5.0 and ResearchSession remains v1.4.0. No schema,
backend, object store, dependency, research semantics or approval scope was
changed. The separate feasibility branch was not modified.

## Implementation and recovery

`listSessions` obtains workspace metadata and all G1.1 session entries with one
IndexedDB `getAll` in one readonly transaction. A normal export flushes first,
uses that durable snapshot, validates the complete workspace and applies export
eligibility before serialization. Generation finishing after the snapshot
boundary belongs to the next backup. An emergency export attempts the same
flush but can overlay applied, pending and supplied recoverable snapshots;
equal-revision conflicts fail instead of selecting a winner. Transient unapplied
drafts are not exported. Emergency export is not proof of durable persistence.
CR-R01 compares every durable/applied/pending/supplied candidate for each
session and revision before selection. It then processes candidates in
increasing revision order, retaining transition validation and selecting the
latest valid recoverable state. A newer candidate cannot hide an older conflict.

The exact downloaded JSON serialization determines the UTF-8 byte count. The
shared limit is 50,000,000 bytes: normal export is blocked above it; an
oversized emergency artifact can be downloaded with a persistent warning that
standard restoration cannot accept it. No truncation or splitting occurs.

Restore uses existing source validation and v1.0–v1.4 migration before atomic
replacement and existing interrupted-request recovery. Current round trips
compare full session objects and configuration; historical results are compared
with established migrations, and recovery is a separate, permitted
transformation. No generation is automatically retried and no provenance,
selection or terminal-state transition is invented. Replacement confirmation
and failure preserve the prior workspace.

Freshness compares the complete session ID/revision set, schema and
configuration, including removals; selection alone does not make it dirty.
Export recording checks the exact exported object, ownership and in-memory
workspace epoch so an earlier download cannot mark a replacement as exported.
Download initiation is not proof of an external backup.

## Acceptance traceability

Evidence abbreviations: **G** = `tests/g11Workspace.test.mjs`; **B** =
`tests/wp7.browser.test.mjs` and existing browser harness; **R** = existing
`tests/researchContracts.test.mjs` and upstream regression suites; **F** =
`tests/wp7/fixtures.mjs` and its ten-session synthetic source. Coverage is
subject to the eligibility qualifications below.

| AC | Evidence and result |
|---|---|
| 01 | G/R: current workspace/session versions and service contract validation. |
| 02 | F/G/B: mixed-stage IDs, complete sessions and prepared text compared. |
| 03 | F/G/B: analytics, corrections and provenance preserved; CR-02 restricts populated generic historical fields. |
| 04 | F/G/B/R: paired originals, references, requests and histories retained. |
| 05 | F/B/R: incomplete, failed, interrupted and noncomparable data retained without fabrication. |
| 06 | F/B/R: assignment, paired evaluations and selections retained. |
| 07 | F/G/B/R: drafts, revisions, resets, questionnaires and references retained. |
| 08 | F/B and `tests/wp4.test.mjs`: outcomes and exact terminal decisions retained. |
| 09 | R and `tests/wp4.test.mjs`: approval scope and historical feedback-only semantics retained; opaque historical objects remain importable but may be ineligible for export. |
| 10 | F/G/B: full-object and configuration comparisons include events, timestamps and provenance. |
| 11 | G: normal export flushes and captures latest durable applied state. |
| 12 | G and WP6 browser: failed persistence blocks normal export. |
| 13 | G/B: atomic metadata/session interleaving produces one coherent snapshot. |
| 14 | G: generation completion after snapshot boundary appears in the next export. |
| 15 | G: workspace-level validation occurs at service boundary before eligibility. |
| 16 | G/WP6 browser: emergency recovery includes valid applied nonselected snapshots, subject to eligibility. |
| 17 | G: equal-revision conflicting snapshots rejected. |
| 18 | G: populated v1.0–v1.4 artifacts restore through established migrations. |
| 19 | G/R: existing migration retains historical provenance and does not invent evaluation or paired-generation data. |
| 20 | G/R: invalid or unsupported source rejected before replacement. |
| 21 | G: cancelled replacement leaves records and configuration intact. |
| 22 | G/B: injected replacement failure preserves the previous workspace atomically. |
| 23 | G/B/R: pending-request recovery follows existing interrupted transformation without dispatch. |
| 24 | G/B/R: terminal protection survives restore and unfinished work remains available. |
| 25 | G: additions, revisions, removals and configuration changes detected. |
| 26 | G/B: exact snapshot, replacement epoch and ownership prevent stale exported status. |
| 27 | G: exact serialized UTF-8 size, multibyte text and 50,000,000-byte boundary. |
| 28 | G/B: oversized normal export blocked; emergency download and persistent warning verified. |
| 29 | G: synthetic unrelated storage records excluded; generic metadata eligibility is separately fail-closed. |
| 30 | B: export/restore browser request assertions; no export-related generation, external transfer or tracing requests observed in synthetic journeys. |
| 31 | R/G/B: WP3 runtime/schema parity and actual IndexedDB custom configuration round trip. |
| 32 | B: real IndexedDB snapshot, restore, failure and ownership journeys. |
| 33 | Commands and results below, including upstream and cross-repository regression. |
| 34 | This report: contract, migration, snapshot, privacy and capacity inventory. |
| 35 | **Pending:** independent review and human acceptance; no claim of completion. |

Gate A scenario mapping: S01 prepared (F/B); S02 analytics pending, failed and
interrupted (F/G/R); S03 corrected segments, uncertainty and incomplete
evaluation (F/G/R, subject to CR-02); S04 confirmed/rejected analytics (F/B);
S05 neither/one original and failed/interrupted condition (F/G/B); S06
comparable/noncomparable pairs (F/B); S07 absent/draft/submitted/skipped paired
evaluation (F/B/R); S08 none/A/B selections (F/B/R); S09 baseline, drafts,
multiple revisions and resets (F/G/B); S10 outcomes and final references
(F/B/R); S11 original/revision approval and rejection (F/B and WP4 tests);
S12 expanded/historical/legacy scopes (G/R and WP4 tests, subject to privacy
eligibility); S13 default/custom configuration (G/B/R); S14 populated supported
historical versions (G). These are combined synthetic regression evidence,
not a claim that every Cartesian combination was exercised in a browser.

## Privacy and contract coverage inventory

Full `parseM3WorkspaceExport`/ResearchSession validation precedes the pure
`validateWorkspaceExportEligibility` check for both modes. A contract-valid
object is not necessarily export eligible. No import validator is weakened,
and rejected values are not rewritten, removed, normalized or silently
omitted. Eligible objects are serialized unchanged.

| Surface | Authoritative boundary / export disposition |
|---|---|
| Workspace, identity, reflection, sessions, request state, review, decisions, evaluations, references and paired feedback | Existing workspace/session and feedback schemas and `researchContracts.ts` validate closed structures and cross-field relationships. Legitimate research content is preserved; original source PDFs, preparation records and mapping records are not workspace members. |
| ReflectionAnalytics original/reviewed | Existing ReflectionAnalytics validator and schemas validate the artifact; schema, codebook, model and prompt versions/identifiers additionally use the exact registries below. Analytics source version has its own registry. Runtime session validation requires reviewed metadata to preserve original metadata. |
| Historical `uncertainty_explanations`, `segment_edit_history` | CR-02: absence, null where contract-valid, `{}` and `[]` as applicable are retained exactly; populated values fail both modes. They remain valid historical research data where accepted by the existing contract. No authoritative populated nested producer was established. |
| Historical feedback original, draft, revisions | Schema-valid FeedbackGeneration v1.0/v1.1 artifacts are checked as their actual artifact version and provenance; closed modern editable content uses the session schema definition. Null/absent drafts remain unchanged. Other populated objects fail closed, including opaque legacy fixtures; schemas and stored originals remain unchanged. Historical nonpaired containers themselves have generic artifact slots; this check does not assert an undocumented producer or rewrite historical format. |
| Paired originals and historical artifact provenance | Existing FeedbackGeneration schemas validate closed artifact structure; model name, rubric, pipeline and prompt component identifiers/versions and generation parameters additionally use the exact domains below. For paired artifacts runtime validation also checks condition-specific ordered components. Production-incompatible `fixture_mode` is not accepted merely because a contract fixture contains it. |
| Event details | Closed, event-specific keys and domains in `workspaceExportEligibility.ts`: manual preparation; attempt/run identifiers; condition; locked analytics reference; revision and producer-backed trigger; artifact reference and reason codes; A/B order, paired status, selection, and questionnaire identity/version/reference. Optional historical details remain optional. Unknown keys or nested structures fail closed. |
| Request and event error categories | Null where valid, or only the enumerated producer-backed categories in `workspaceExportEligibility.ts`; unknown categories fail, never become `unknown_error` automatically. |
| Technical identifiers and versions | See the corrected scalar audit below. Syntax alone is not a trusted domain for configurable model, codebook, schema, rubric, pipeline or prompt values. Generated research IDs, timestamps and references are distinguished from configurable technical metadata. |
| UI and external state | Temporary UI state, preparation drafts, credentials, PDF binaries/filenames, rendered prompts, provider logs and unrelated local records are not exported as independent artifacts. Unknown generic metadata that cannot be established safe blocks export rather than being filtered. |

Event and category domains are enumerated in the implementation and derived
from current/historical research producers and existing contracts, rather than
fixture-only values. Generation parameters are exactly `temperature` (finite
0–2), `top_p` (finite 0–1), `top_k` and `max_output_tokens` (positive safe
integers), and `seed` (safe integer); an empty object is permitted. Keys come
from the accepted backend
`reflection_assessment_feedback/generator.py:_model_details`; types and bounds
were checked against pinned `langchain-google-genai==4.4.0` implementation.
Unknown keys, nested objects, arrays and unsupported values fail closed.

### Exact technical registry and maintenance

| Field | Recognized exact values |
|---|---|
| Analytics original/reviewed `metadata.model_identifier` | `gemini-3.5-flash-lite` |
| Analytics original/reviewed `metadata.schema_version` | `1.0.0` |
| Analytics original/reviewed `metadata.codebook_version` | `0.1.0`, `0.2.0` |
| `analytics.source_model_version` | `gemini-3.5-flash-lite`, `0.1.0`, `0.2.0` |
| Analytics original/reviewed `metadata.prompt_version` | `1.0.0`, `1.1.0`, `1.2.0` |
| Historical and paired feedback `provenance.model_name` | `gemini-3.5-flash-lite` |
| Historical and paired feedback `provenance.rubric_id` / `rubric_version` | `unterrichtsreflexion-expert` / `1.3.0` |
| Historical and paired feedback `provenance.pipeline_version` | `2.0.0` |
| Historical and paired feedback prompt component `artifact_id` / `version` | `generation` / `3.0.0`; `generation_g11_confirmed_analytics` / `1.0.0` |

Evidence: accepted backend commit `52b9a55704a9f9219ab262f99f92012093c9d80f`,
its `src/prebi_g1/analytics_service.py`, `feedback_service.py`, documented
default and codebook configurations; historical first-parent producer commits
`4c06367c9af4b17eb5ed005900adf7f388394311`,
`25cf9c5f3de3ef4b7d1da72fece8f93dc991ba98`,
`9b0039dc41f92e198ae9505b481d8318c761685a` and
`b47ef7dfe5941a6dab2dc0f897b07abceb5d9242`. Historical analytics source
schema describes source model version as model/codebook version; backend
codebooks establish `0.1.0` and `0.2.0`. Values are not inferred from arbitrary
environment variables, imports or synthetic fixtures. Future additions require
field-specific authoritative nonconfidential producer/configuration evidence
or explicit human approval for otherwise unsupported deployment identifiers,
with updated tests and this inventory.

CR-R01 source-level evidence at accepted backend
`52b9a55704a9f9219ab262f99f92012093c9d80f`:

- [`analytics_service.py` lines 39–44, 208 and 346–356](https://github.com/nguyenhongquy/prebi-g1-backend/blob/52b9a55704a9f9219ab262f99f92012093c9d80f/src/prebi_g1/analytics_service.py#L39)
  sets schema `1.0.0`, default model, and records the resolved codebook/prompt.
  The checked-in
  [codebook manifest](https://github.com/nguyenhongquy/prebi-g1-backend/blob/52b9a55704a9f9219ab262f99f92012093c9d80f/src/reflection_assessment_feedback/resources/codebooks/manifest.json)
  registers the source `0.2.0` and operational `0.1.0`; the
  [analytics adapter](https://github.com/nguyenhongquy/prebi-g1-backend/blob/52b9a55704a9f9219ab262f99f92012093c9d80f/src/reflection_assessment_feedback/analytics_adapter.py#L16)
  requires schema `1.0.0` and operational `0.1.0` for paired feedback.
- [`feedback_service.py` lines 47, 85 and 217–249](https://github.com/nguyenhongquy/prebi-g1-backend/blob/52b9a55704a9f9219ab262f99f92012093c9d80f/src/prebi_g1/feedback_service.py#L217)
  pins the rubric and records the run provenance for both artifact versions;
  [`generator.py` lines 376–385 and 397–412](https://github.com/nguyenhongquy/prebi-g1-backend/blob/52b9a55704a9f9219ab262f99f92012093c9d80f/src/reflection_assessment_feedback/generator.py#L376)
  resolves the named prompt components;
  [`models.py` line 34](https://github.com/nguyenhongquy/prebi-g1-backend/blob/52b9a55704a9f9219ab262f99f92012093c9d80f/src/reflection_assessment_feedback/models.py#L34)
  defines pipeline `2.0.0`. The
  [prompt](https://github.com/nguyenhongquy/prebi-g1-backend/blob/52b9a55704a9f9219ab262f99f92012093c9d80f/src/reflection_assessment_feedback/resources/prompts/manifest.json)
  and [rubric manifests](https://github.com/nguyenhongquy/prebi-g1-backend/blob/52b9a55704a9f9219ab262f99f92012093c9d80f/src/reflection_assessment_feedback/resources/rubrics/manifest.json)
  register those versions. Historical public feedback producer commit
  `f79999e` also pins rubric `1.3.0`, emits artifact v1.0 and uses pipeline
  `2.0.0`. Other manifest resources exist but are not evidence that the public
  feedback artifact producer used them; they are not added speculatively.

### CR-R01 technical scalar audit

| Surface | Actual contract and eligibility disposition |
|---|---|
| Workspace/ResearchSession and FeedbackGeneration schema versions | Workspace/session runtime dispatch and schemas recognize explicit supported versions; feedback validator dispatches v1.0/v1.1. Export emits workspace v1.5.0 and migrated sessions v1.4.0, unchanged. Analytics `source_schema_version` runtime requires `1.0.0`; embedded analytics metadata schema now independently requires exact `1.0.0`. |
| Analytics codebook, prompt, source model, model | ReflectionAnalytics schema permits strings; `researchContracts.ts` requires semver syntax for embedded schema/codebook and equality of original/reviewed metadata, but syntax is not an authoritative domain. Exact field-specific eligibility registries above apply to both embedded artifacts and the source model. |
| Feedback rubric, pipeline and prompt components | Feedback schemas constrain identifier syntax, semver and hashes but do not establish known resource values for historical generic objects. Both historical and paired artifacts use the exact producer-backed rubric, pipeline and component ID/version domains above. Paired runtime validation additionally requires exact ordered condition composition. Hashes retain their fixed-length hexadecimal contract, not treated as configurable free text. |
| Other protocol/questionnaire versions | Paired review requires `m8_paired_feedback_review` / `1.0.0`; questionnaire identities and allowed versions are checked together in `researchContracts.ts` and events by the eligibility boundary. These are closed protocol domains, not configurable model metadata. |
| Application version | Imports retain their existing contract. Export constructs the constant `0.1.0` in `g11Workspace.ts`; it is not copied from imported application metadata. |
| Commits, hashes, IDs and references | Source commit is constrained to the frontend's accepted backend schema commit; generation/backend commits and SHA-256 digests have existing fixed-length lowercase hex validation. Session, reflection, bundle and feedback run IDs are schema-constrained UUIDs; segment IDs and references use existing structural and relationship checks; attempt IDs use the existing bounded identifier domain. These identify generated research activity, not configurable resource versions. |
| Timestamps, enums, numeric values and research content | Existing UTC, enum, relationship and numeric constraints apply. Reflection text, feedback, evaluation comments and edit-history actors are legitimate research content/pseudonyms, not technical registry values. This boundary does not semantically scan or anonymize them. |

Unknown contract-valid technical metadata is preserved by import and storage,
but blocks both export modes without echoing the value. The original historical
schema fixture remains unchanged; synthetic exportable variants use recognized
producer-compatible provenance in memory. This limits backup compatibility and
does not prove an actual pilot's identifiers are covered.

### CR-R01 correction traceability

| Criterion | Evidence |
|---|---|
| FIX-AC01 | Scalar audit and precise backend sources above; model, schema, codebook, rubric, pipeline and prompt component domains reconciled with runtime validators. |
| FIX-AC02 | `tests/g11Workspace.test.mjs` verifies both accepted codebooks and schema on original/reviewed analytics, unchanged in both modes. |
| FIX-AC03 | Same tests reject unknown semver and semver suffixes, and unknown historical/paired rubric, pipeline and component metadata; both modes. Paired ordered component values are also constrained by existing runtime validation. |
| FIX-AC04 | Tests assert value-free field diagnostics, unchanged records and backup metadata after rejection, and preservation of unknown values through restoration. |
| FIX-AC05 | Before correction, the synthetic regression reproduced missing rejection when a newer revision preceded a conflicting durable revision. Tests now exercise both orders and conflicts between two non-durable lower-revision candidates, plus the applied/supplied boundary. |
| FIX-AC06 | Tests exercise identical duplicates and different candidate orders, select the latest snapshot, and retain transition rejection. The Chromium IndexedDB test exercises conflict and latest selection. |
| FIX-AC07 | Sequential regression, build, cross-repository and browser results below. |
| FIX-AC08 | This correction traceability, scalar inventory and source-level registry evidence. |

Before correction the focused run had 179 passes and two expected failures:
both the unknown analytics version and hidden equal-revision conflict were
incorrectly accepted. The initial corrected browser run exposed a synthetic
historical fixture with non-producer provenance; its in-memory export variant
was updated to producer-compatible values, while the original schema fixture
and import/storage compatibility remain unchanged. The rerun passed.

CR-01's synthetic filename/provider-log event probe and CR-04's model
identifier probes were reproduced against contract-valid data. Both modes
reject them without changing stored records or advancing backup status.
Diagnostics use fixed codes, validated pseudonymous session IDs, trusted field
paths, numeric indices and validated event types; unknown keys, values and raw
contract-validator exceptions are not interpolated.

### Amendment acceptance

| Criteria | Evidence |
|---|---|
| CR-AC01–07 | G privacy probe, both modes, unchanged storage/status, recognized event cases, safe diagnostics and fail-closed unknown structures; contract/eligibility distinction above. |
| CR2-AC01–07 | G empty/absent and populated historical fields, both modes, import/storage preservation, status and safe diagnostics; historical limitation above. |
| CR3-AC01–04 | G recognized historical artifacts/drafts/revisions and rejected unknown or prohibited nested metadata; stored values unchanged. |
| CR3-AC05–06 | G/R recognized event domains and rejection of unknown keys/nested data. |
| CR3-AC07–10 | G historical/paired parameter and request/event error domain tests; known values retained, unknown values rejected. |
| CR3-AC11–14 | G safe diagnostics, no mutation/status update, earlier amendment regression, and contract validation before eligibility. |
| CR3-AC15–17 | Inventory above; B eligible mixed historical/current round trip; G filename-like legitimate research text preserved. |
| CR4-AC01–05 | G recognized and unknown model identifiers, synthetic filename/log probes, both modes, historical import/storage and value-free diagnostics. |
| CR4-AC06–08 | Registry evidence and scalar dispositions above; all prior suites below. |

## Verification

All data and probes were synthetic. Suites were executed sequentially because
the runner shares temporary schema directories. Browser: Chromium
`159.0.8154.6`. Cross-repository backend was clean at
`52b9a55704a9f9219ab262f99f92012093c9d80f`.

| Command | Result |
|---|---|
| `npm test` | 534/534 passed |
| `npm run test:wp3` | 11/11 passed |
| `npm run test:wp4` | 36/36 passed |
| `npm run test:cr01` | 310/310 passed |
| `npm run test:wp6-browser` | 29/29 passed |
| `npm run test:wp7` | 2/2 passed |
| `npm run test:wp7-browser` | 24/24 passed |
| `node tests/run.mjs --letter-configuration` | 183/183 passed |
| `PREBI_G1_BACKEND_PATH=../prebi-g1-backend node tests/m7_wp7/run_cross_repo.mjs` | 4/4 passed |
| `npm run build` | Passed; existing Vite chunk-size warning remains. |
| `git diff --check` | Passed for implementation changes. |

Measured mixed ten-session synthetic workspace: **272,626 UTF-8 bytes**.
Oversized synthetic emergency artifact: **50,272,541 bytes**, downloadable with
warning. Exact boundary and multibyte cases were tested. These measurements do
not establish capacity or compatibility for an actual pilot; no pilot data was
inspected. Escalate an insufficient limit or legitimate ineligible pilot data
before affected pilot use. Serialization, validation, canonical comparison and
Blob creation can temporarily hold multiple copies near the limit; peak memory
and browser-specific resource limits were not measured.

## Limitations and retained obligations

- Unknown model identifiers, unknown technical metadata, opaque historical
  feedback and populated CR-02 fields can block the **entire** workspace backup,
  including emergency export. Import/storage compatibility remains, but no
  remediation or unrestricted backup is authorized.
- Structural eligibility is not anonymization and does not detect confidential
  information in legitimate free text. Registry and historical coverage are
  bounded by documented producer evidence, not a production inventory.
- WP3 N01 parity, N02 populated migration, N03 actual IndexedDB coverage and
  L01 snapshot/removal concerns are addressed by the evidence above. L02 PDF
  remains WP5; L03 editor remains WP7; L04 integrated/human verification remains
  WP8. Outstanding M8 and WP3 human functional verification and upstream
  acceptance obligations are not reported as passed.
- Independent Gate B review, AC35 and human acceptance remain pending. No push,
  merge, issue closure, deployment or subsequent work-package activation is
  authorized by this implementation.
