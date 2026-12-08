# M9-WP4 research workspace export

## Status and authority

Independent Gate B candidate, **not acceptance**. Implementation activation was
provided separately by the user. The governing records are
[Gate A](https://github.com/nguyenhongquy/prebi-rating-ui/issues/45#issuecomment-7518047286),
[CR-01](https://github.com/nguyenhongquy/prebi-rating-ui/issues/45#issuecomment-7518263685),
[CR-02](https://github.com/nguyenhongquy/prebi-rating-ui/issues/45#issuecomment-7518673874),
[CR-03](https://github.com/nguyenhongquy/prebi-rating-ui/issues/45#issuecomment-7519217786),
and [CR-04](https://github.com/nguyenhongquy/prebi-rating-ui/issues/45#issuecomment-7519637491).
Amendments qualify historical export compatibility and emergency backup
availability; they do not invalidate or alter stored research records.

Repository `nguyenhongquy/prebi-rating-ui`, branch `m5-uat-improvements`:

- Baseline: `7bc0161a9a726b829e623af7c2f0325cfafc88f6`; repository, exact
  branch, baseline and clean worktree were verified before editing.
- Implementation: `c74102ada7e00f733397fff9a74b12cb616a2231`.
- This report is committed separately; its commit is the one containing this
  file. A commit cannot include its own final hash in its contents.
- Changed implementation files: `src/g11Workspace.ts`,
  `src/G11Workbench.tsx`, `src/workspaceExportEligibility.ts`,
  `tests/g11Workspace.test.mjs`, `tests/feedbackTestUtils.mjs`,
  `tests/wp4.test.mjs`, `tests/wp7.browser.test.mjs`, and
  `tests/wp7/fixtures.mjs`. This report is the only additional file.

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
| ReflectionAnalytics original/reviewed | Existing ReflectionAnalytics validator and schemas validate the artifact; model identifier and prompt version additionally use the exact registries below. Analytics source version has its own registry. |
| Historical `uncertainty_explanations`, `segment_edit_history` | CR-02: absence, null where contract-valid, `{}` and `[]` as applicable are retained exactly; populated values fail both modes. They remain valid historical research data where accepted by the existing contract. No authoritative populated nested producer was established. |
| Historical feedback original, draft, revisions | Schema-valid FeedbackGeneration v1.0/v1.1 artifacts are checked as their actual artifact version and provenance; closed modern editable content uses the session schema definition. Null/absent drafts remain unchanged. Other populated objects fail closed, including opaque legacy fixtures; schemas and stored originals remain unchanged. Historical nonpaired containers themselves have generic artifact slots; this check does not assert an undocumented producer or rewrite historical format. |
| Paired originals and historical artifact provenance | Existing FeedbackGeneration schemas validate closed artifact structure; model names and generation parameters additionally use the exact domains below. Production-incompatible `fixture_mode` is not accepted merely because a contract fixture contains it. |
| Event details | Closed, event-specific keys and domains in `workspaceExportEligibility.ts`: manual preparation; attempt/run identifiers; condition; locked analytics reference; revision and producer-backed trigger; artifact reference and reason codes; A/B order, paired status, selection, and questionnaire identity/version/reference. Optional historical details remain optional. Unknown keys or nested structures fail closed. |
| Request and event error categories | Null where valid, or only the enumerated producer-backed categories in `workspaceExportEligibility.ts`; unknown categories fail, never become `unknown_error` automatically. |
| Technical identifiers and versions | Contract UUIDs, attempt/run IDs, event/condition enums, UTC timestamps, hashes and schema/codebook/prompt-component/rubric/pipeline versions retain their existing contract constraints. Configurable analytics model/source/prompt and feedback model strings require field-specific exact registries. `application_version` is generated as `0.1.0`. Edit-history actor is a research pseudonym, not a model identifier; legitimate research text and pseudonymous actors are not semantically scanned or anonymized. |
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
| `analytics.source_model_version` | `gemini-3.5-flash-lite`, `0.1.0`, `0.2.0` |
| Analytics original/reviewed `metadata.prompt_version` | `1.0.0`, `1.1.0`, `1.2.0` |
| Historical and paired feedback `provenance.model_name` | `gemini-3.5-flash-lite` |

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
| `npm test` | 530/530 passed |
| `npm run test:wp3` | 11/11 passed |
| `npm run test:wp4` | 36/36 passed |
| `npm run test:cr01` | 306/306 passed |
| `npm run test:wp6-browser` | 29/29 passed |
| `npm run test:wp7` | 2/2 passed |
| `npm run test:wp7-browser` | 23/23 passed |
| `node tests/run.mjs --letter-configuration` | 179/179 passed |
| `PREBI_G1_BACKEND_PATH=../prebi-g1-backend node tests/m7_wp7/run_cross_repo.mjs` | 4/4 passed |
| `npm run build` | Passed; existing Vite chunk-size warning remains. |
| `git diff --check` | Passed for implementation changes. |

Measured mixed ten-session synthetic workspace: **272,626 UTF-8 bytes**.
Oversized synthetic emergency artifact: **50,272,541 bytes**, downloadable with
warning. Exact boundary and multibyte cases were tested. These measurements do
not establish capacity or compatibility for an actual pilot; no pilot data was
inspected. Escalate an insufficient limit or legitimate ineligible pilot data
before affected pilot use.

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
