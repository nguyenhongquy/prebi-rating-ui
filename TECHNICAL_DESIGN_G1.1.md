# G1.1 Research Session Data Contracts — Technical Design

## Overview

This document describes the frontend-owned research contracts for autonomous lecturer work across multiple reflections. The design implements M3 decisions (M3-D01–D08) for the prebi G1.1 pilot.

## M6 WP1 contract evolution

New research sessions and workspace exports use 1.1.0; the 1.0.0 definitions
and examples below remain supported as historical contracts. Reflection bundles,
ReflectionAnalytics and feedback questionnaires remain 1.0.0. A new
`analytics_review` 1.1.0 definition describes a retrospective assessment of
the original analytics; historical questionnaire versions are preserved.

Sessions carry the original zero-based `bundle_position`, or null when unknown.
Analytics containers carry `generation_backend_commit`, separate from schema
provenance; historical unknown generation revisions remain null. New successful
generation transitions require a generation revision in 40-character lowercase
hexadecimal format. This is a format check, not authentication or verification
of a backend build.

Migration validates historical data, preserves research history and revisions,
and does not invent positions or provenance. Incompatible historical reviewed
text is classified read-only and remains available. The workspace migration and
backup lifecycle are described in [TECHNICAL_DESIGN_M4.md](./TECHNICAL_DESIGN_M4.md).
The following contract sections describe the historical M3 1.0.0 baseline.

**Handover constraints:**
- WP3 must independently enforce the read-only classification in the correction
  domain, not only in the UI. Its tests must reject corrections to incompatible
  historical working artifacts while preserving them unchanged.
- WP4 must verify generation provenance against the running backend's verified
  clean build revision via the approved response header before accepting a new
  successful result. A syntactically valid commit alone is not evidence of
  authenticity; missing or unverified provenance must not be recorded as verified.

**Key Principles:**
- Frontend owns research contracts; backend owns analytics and feedback artifacts
- Automatic UUID v4 identifiers; manually entered lecturer pseudonym per workspace
- Lightweight prepared-text bundle; preserve originals and meaningful revision snapshots
- Lock analytics when feedback generation starts
- Semantic research events and optional evaluations
- Versioned JSON Schemas with strict validation; TypeScript types derived from schemas
- Unified JSON export for research submission and recovery with explicit restoration validation

## Contracts

### 1. ReflectionBundle v1.0.0

**Purpose:** Container for prepared reflection inputs. Frontend-owned; contains only prepared texts.

**Schema:** `schemas/g1.1/reflection-bundle-1.0.0.schema.json`

**Fields:**
- `kind`: Always `"prebi_reflection_bundle"`
- `schema_version`: Always `"1.0.0"`; versions other than 1.0.0 are unsupported and rejected
- `bundle_id`: UUID v4, unique per bundle
- `created_at`: ISO 8601 UTC timestamp
- `reflections[]`: Array of prepared reflection objects
  - `reflection_id`: UUID v4, unique within bundle
  - `reflection_label`: Human-readable label (e.g., `R001`, `R002`); matches `/^R\d{3,}$/`
  - `prepared_text`: Prepared text with exact Unicode and whitespace preservation (min 1 char, max 100,000 chars)

**Constraints:**
- Reflection IDs and labels must be unique within bundle
- Prepared text must be nonblank (after trimming whitespace)
- No original PDFs, filenames, raw extraction, analytics, feedback, or logs
- Text must be reviewed for identifying information before external processing

**Validation:**
- AJV structural validation against JSON Schema
- Domain checks: unique IDs, unique labels, nonblank text

### 2. ResearchSession v1.0.0

**Purpose:** Self-contained session for a single lecturer-reflection pair. Contains prepared baseline (immutable), analytics (original + optional reviewed), feedback (original + revisions), evaluations, and semantic research events.

**Schema:** `schemas/g1.1/research-session-1.0.0.schema.json`

**Fields:**
- `kind`: Always `"prebi_research_session"`
- `schema_version`: Always `"1.0.0"`
- `session_id`: UUID v4, unique per session
- `lecturer_id`: Manually entered pseudonym, same for all sessions in workspace (1–128 chars)
- `bundle_id`: UUID of source reflection bundle
- `reflection_id`: UUID of reflection from bundle; also used as backend `document_id`
- `reflection_label`: Human-readable label (matches `/^R\d{3,}$/`)
- `prepared_text`: Immutable copy at session creation time
- `revision`: Monotonically increasing session revision (starts at 0)
- `created_at`, `updated_at`: ISO 8601 UTC timestamps
- `stage`: Current lifecycle stage (enum below)
- `analytics`: Optional analytics container
- `feedback`: Optional feedback container
- `evaluations[]`: Array of questionnaire submissions and skips
- `events[]`: Array of semantic research events

#### Lifecycle Stages

```
prepared
  ├─→ analytics_review
  │     ├─→ analytics_confirmed
  │     │     ├─→ feedback_review
  │     │     │     ├─→ approved
  │     │     │     └─→ feedback_rejected
  │     │     └─→ feedback_rejected (if feedback rejects)
  │     └─→ analytics_rejected
  └─→ analytics_rejected
```

**Analytics Container:**
- `original`: Immutable backend `ReflectionAnalytics` artifact (versioned snapshot; exact structure may differ but immutable)
- `reviewed`: Optional working/confirmed `ReflectionAnalytics` (may differ from original after lecturer review)
- `confirmed_at`: UTC timestamp when analytics were confirmed (triggers `analytics_confirmed` stage)
- `locked_at`: UTC timestamp when analytics were locked (at first feedback request; prevents further analytics modification)
- `rejection`: Optional object with `timestamp` and optional `explanation` (triggers `analytics_rejected` stage)
- `source_schema_version`: Version of backend ReflectionAnalytics schema
- `source_model_version`: Backend model/codebook version (e.g., `"codebook-1.2.0"`)

**Feedback Container:**
- `original`: Immutable originally generated feedback and provenance
- `draft`: Current draft feedback (working state; may differ from last revision or original)
- `revisions[]`: Array of recorded revision snapshots (full structured snapshots, revision >= 1)
  - `revision`: Snapshot number (1, 2, 3, ... not 0)
  - `timestamp`: ISO 8601 UTC
  - `trigger`: What caused the revision (enum: `field_blur`, `item_added`, `item_removed`, `evidence_changed`, `session_switched`, `approved`, `rejected`)
  - `feedback`: Full structured feedback snapshot
- `approval`: Optional object with `timestamp` and `feedback_revision` (which revision was approved; triggers `approved` stage)
- `rejection`: Optional object with `timestamp`, `reasons[]` (array of predefined rejection reasons), and optional `explanation` (required if only "Sonstiges" selected; triggers `feedback_rejected` stage)

**Rejection Reasons (Feedback):**
- `"Inhaltlich fehlerhaft"` — Content error
- `"Unzureichender Bezug zur Reflexion"` — Insufficient reference to reflection
- `"Pädagogisch nicht angemessen"` — Pedagogically inappropriate
- `"Zu allgemein oder wenig hilfreich"` — Too general or unhelpful
- `"Zu hoher Überarbeitungsaufwand"` — Too much revision work
- `"Sonstiges"` — Other (explanation required)

**Evaluations:**
- `questionnaire_id`: One of `"analytics_review"`, `"feedback_baseline"`, `"feedback_final"`
- `questionnaire_version`: Always `"1.0.0"`
- `status`: `"draft"`, `"submitted"`, or `"skipped"`
- `artifact`: Reference object with `type` (`"analytics"` or `"feedback"`) and `revision` number
- `timestamp`: ISO 8601 UTC
- `responses`: Optional object with optional items (all fields nullable)
  - For `analytics_review`: `segmentation_quality`, `classification_quality`, `comment`
  - For `feedback_baseline`: `overall_quality`, `comment`
  - For `feedback_final`: `overall_quality`, `satisfaction`, `comment`
- Items use 1–5 scale; comments up to 5000 chars

**Research Events:**
- `sequence`: Unique sequential number (monotonically increasing, starts at 1)
- `timestamp`: ISO 8601 UTC
- `type`: Semantic event type (enum below)
- `details`: Type-specific event data (optional)

**Event Types:**
- `reflection_prepared` — Reflection prepared (details: preparation_method)
- `analytics_requested` — Analytics generation requested (details: attempt_id)
- `analytics_succeeded` — Analytics generation succeeded (details: attempt_id)
- `analytics_failed` — Analytics generation failed (details: attempt_id, safe_error_category)
- `analytics_interrupted` — Analytics request interrupted on restore (details: attempt_id)
- `analytics_confirmed` — Analytics confirmed (details: null)
- `analytics_rejected` — Analytics rejected (details: null)
- `feedback_requested` — Feedback generation requested (details: attempt_id, confirmed_analytics_reference)
- `feedback_succeeded` — Feedback generation succeeded (details: attempt_id)
- `feedback_failed` — Feedback generation failed (details: attempt_id, safe_error_category)
- `feedback_interrupted` — Feedback request interrupted on restore (details: attempt_id)
- `feedback_revision_recorded` — Feedback revision snapshot recorded (details: feedback_revision, trigger)
- `feedback_approved` — Feedback approved (details: revision_reference)
- `feedback_rejected` — Feedback rejected (details: null)
- `evaluation_submitted` — Evaluation submitted (details: questionnaire_id, questionnaire_version)
- `evaluation_updated` — Evaluation updated (details: questionnaire_id, questionnaire_version)
- `evaluation_skipped` — Evaluation skipped (details: questionnaire_id, questionnaire_version)

**Constraints:**
- Prepared baseline is immutable; no automatic matching of independently prepared texts
- Analytics: original artifact is immutable; reviewed may differ after lecturer review
- Feedback: original is immutable; draft and revisions track changes
- Revisions record only full snapshots when changed from last recorded version; not per-keystroke
- Event sequences must be unique and monotonically increasing
- Approval/rejection references must exist and be internally consistent
- Only approved feedback is eligible for student delivery; all sessions eligible for research export

**Validation:**
- AJV structural validation against JSON Schema
- Domain checks:
  - Unique session ID, bundle ID, reflection ID consistency
  - Prepared text matches original/baseline
  - Analytics and feedback consistency with stage
  - Event sequence uniqueness and monotonicity
  - Artifact references in evaluations and decisions
  - Questionnaire version and response compatibility

### 3. WorkspaceExport v1.0.0

**Purpose:** Unified JSON export for research submission and recovery. Contains lecturer identity and all sessions (prepared, incomplete, rejected, approved) with artifacts, evaluations, history, and provenance.

**Schema:** `schemas/g1.1/workspace-export-1.0.0.schema.json`

**Fields:**
- `kind`: Always `"prebi_workspace_export"`
- `schema_version`: Always `"1.0.0"`
- `exported_at`: ISO 8601 UTC timestamp
- `lecturer_id`: Same as all sessions in export
- `application_version`: Frontend application version at export time
- `sessions[]`: All sessions (each session matches ResearchSession schema)

**Constraints:**
- All sessions must share the same `lecturer_id` as workspace
- No duplicate lecturer-reflection pairs
- Do not duplicate input bundle when texts already in sessions
- No credentials, tokens, original PDFs, or local-only secrets

**Validation:**
- AJV structural validation; each session validated as ResearchSession
- Domain checks: lecturer ID consistency, unique lecturer-reflection pairs

**Suggested Filename Format:**
```
prebi-g1.1_L03_2026-11-29_160000.json
```

### 4. Static Questionnaire Definitions

**Questionnaire resources** are static, versioned JSON files in `questionnaires/g1.1/`.

#### analytics_review-1.0.0.json
**Purpose:** Evaluate quality of automatic segmentation and classification.

**Items:**
- `segmentation_quality`: "Wie angemessen ist die ursprüngliche automatische Segmentierung der Reflexion?" (1–5 scale, optional)
- `classification_quality`: "Wie angemessen ist die ursprüngliche automatische Zuordnung der Reflexionsprozessmerkmale (SW, UA, HA)?" (1–5 scale, optional)
- `comment`: Optional text comment (up to 5000 chars)

#### feedback_baseline-1.0.0.json
**Purpose:** Evaluate quality of originally generated feedback before revisions.

**Items:**
- `overall_quality`: "Wie beurteilen Sie die Qualität der ursprünglich generierten Rückmeldung insgesamt?" (1–5 scale: Sehr schlecht → Sehr gut, optional)
- `comment`: Optional text comment

#### feedback_final-1.0.0.json
**Purpose:** Evaluate quality and satisfaction with final version after revisions.

**Items:**
- `overall_quality`: "Wie beurteilen Sie die Qualität der Rückmeldung in ihrer aktuellen Fassung insgesamt?" (1–5 scale: Sehr schlecht → Sehr gut, optional)
- `satisfaction`: "Wie zufrieden sind Sie mit der abschließenden Rückmeldung?" (1–5 scale: Sehr unzufrieden → Sehr zufrieden, optional)
- `comment`: Optional text comment

## Correction Implementation for Issue #6

### Authoritative Backend Compatibility

- The authoritative backend repository is
  <https://github.com/nguyenhongquy/prebi-g1-backend>, branch `m3-public-pilot`.
- Source model: `src/prebi_g1/analytics_models.py`,
  `prebi_g1.analytics_models.ReflectionAnalytics`.
- Exact inspected backend source commit:
  `25cf9c5f3de3ef4b7d1da72fece8f93dc991ba98`.
- `reflection-analytics-1.0.0.schema.json` is the direct Pydantic
  `ReflectionAnalytics.model_json_schema()` export for that commit.
- It covers process labels, uncertain scope and explanations, exact segment
  offsets, metadata, analysis state, and ordered split/merge/text/reclassification
  edit history.
- The session stores `source_commit`, `source_schema_version`, and
  `source_model_version`. Declared analytics artifacts cannot fall back to the
  legacy unknown-object bypass.
- Original and optional reviewed analytics are both validated against the
  Pydantic-compatible envelope and document identity. Frontend working state may
  preserve uncertainty explanations and ordered segment edit history without
  changing the immutable backend original.

The corrected implementation closes the following G1.1 acceptance gaps:

- The contracts use browser APIs (`globalThis.crypto.randomUUID`) and imported JSON resources; Node-only `require()`, `path`, and `crypto` imports are not used by `src/researchContracts.ts`.
- Reflection IDs are UUID v4 values. Bundle reflection labels are generated by the factory as `R001`, `R002`, and onward.
- `schemas/g1.1/reflection-analytics-1.0.0.schema.json` is the direct Pydantic export of backend `ReflectionAnalytics`. Analytics parsing checks document identity, immutable `original_text`, segment offsets/text, process-label uniqueness, uncertainty explanations, metadata, edit history and original/working/confirmed state.
- Lifecycle mutation is exposed through pure transition functions. Original analytics and feedback artifacts are cloned rather than mutated, and terminal sessions (`approved`, `analytics_rejected`, `feedback_rejected`) reject further transitions.
- Technical request state is persisted on sessions with attempt ID, timestamps, state, and a safe error category. First feedback request locks analytics immediately, and failed/interrupted feedback attempts retain that lock.
- Feedback revisions are append-only snapshots. Duplicate content does not create a new snapshot. Approval and rejection decisions reference revision numbers and carry stable machine-readable reason codes.
- `Sonstiges` is prohibited without a nonblank explanation.
- Event payloads and artifact references are checked by domain validation. Evaluations are checked against questionnaire-specific response fields and artifact revisions.
- Static questionnaire definitions are imported with the contract module and are exposed through `getQuestionnaireDefinition()`.
- Workspace restoration uses `classifyWorkspaceRestore()` to classify identical, new, mixed-conflict, and invalid/unsupported imports instead of comparing only one session.
- Analytics confirmation prefers an existing reviewed working artifact and
  transitions that exact artifact to confirmed state. If no reviewed artifact
  exists, it confirms the immutable original artifact copy.
- Successful analytics and feedback requests cannot start a new request. Failed
  and interrupted requests remain retryable.
- Outstanding feedback drafts are captured before approval or rejection. Both
  decisions and their typed events reference the resulting latest revision;
  unchanged original feedback uses revision zero.
- Terminal sessions reject evaluation changes and other domain mutations.
- The synthetic reflection bundle, research session, and workspace export JSON examples are exercised against the contract parser in tests.

### Remaining Limitations

- Request recovery records interrupted or failed request state explicitly; it does not automatically retry external analytics or feedback requests.
- This milestone does not provide IndexedDB persistence or UI controls.
- No new backend endpoint or production feedback artifact contract is introduced.
- Legacy analytics containers and legacy backend `PreparationResponse`,
  `IntermediateAnalysis`, and numerical component-band contracts are not
  production-compatible. Runtime validation requires the exact
  `ReflectionAnalytics` artifact shape.

---

## Implementation Details

### TypeScript Types

All types are defined in `src/researchContracts.ts` with branded string types for UUID and ID fields:

```typescript
export type ReflectionId = string & { readonly __brand: 'ReflectionId' }
export type SessionId = string & { readonly __brand: 'SessionId' }
export type BundleId = string & { readonly __brand: 'BundleId' }
export type LecturerId = string & { readonly __brand: 'LecturerId' }
```

Enums use type literals (not enums) for better tree-shaking and serialization.

### Validation

**AJV Setup:**
- Configured with `allErrors: true` for complete error reporting
- Schemas use `strictSchema: false` to allow `$ref` without explicit `$defs`
- Formats validated via `ajv-formats` (UUID, date-time, etc.)

**Validation Functions:**
- `parseReflectionBundle(value)`: Validates and returns deep copy
- `parseResearchSession(value)`: Validates and returns deep copy
- `parseWorkspaceExport(value)`: Validates all sessions and returns deep copy
- Each function enforces domain constraints beyond schema

**Error Handling:**
- All failures throw descriptive errors (German messages for user-facing errors)
- Errors include validation details for debugging
- No silent repairs; unsupported versions and malformed data are rejected

### Factory Functions

**Bundle Creation:**
```typescript
const bundle = createReflectionBundle(
  [
    { reflection_label: 'R001', prepared_text: '...' },
    { reflection_label: 'R002', prepared_text: '...' },
  ],
  bundleId,  // Optional; generated if not provided
  createdAt  // Optional; uses current timestamp if not provided
)
```

**Session Creation:**
```typescript
const session = createResearchSession(
  lecturerId,
  bundleId,
  reflection,
  sessionId,  // Optional; generated if not provided
  createdAt   // Optional; uses current timestamp if not provided
)
```

Both functions perform full validation after creation.

### Restoration & Conflict Detection

**Conflict Types:**
- `empty-workspace`: No existing sessions; restore allowed
- `identical`: Imported session matches existing; no-op
- `different`: Different content for same lecturer-reflection pair; requires explicit replacement
- `invalid`: Malformed or unsupported format; prohibited
- `unsupported`: Unsupported schema version; prohibited

**Conflict Detection:**
```typescript
const conflict = detectRestoreConflict(currentSessions, importedSession)
if (!conflict) {
  // Safe to restore
}
```

**Validation:**
```typescript
const session = validateImportedSession(importedData)
// Validates format before attempting any state modification
```

**Atomic Restore (M4):**
- M3 provides pure validation and conflict detection
- M4 implements actual restore UI and atomic storage replacement

---

## Naming & Organization

### File Structure
```
schemas/g1.1/
  ├── reflection-bundle-1.0.0.schema.json
  ├── research-session-1.0.0.schema.json
  ├── workspace-export-1.0.0.schema.json
  ├── example-reflection-bundle.json
  ├── example-research-session.json
  └── example-workspace-export.json

questionnaires/g1.1/
  ├── analytics-review-1.0.0.json
  ├── feedback-baseline-1.0.0.json
  └── feedback-final-1.0.0.json

src/
  └── researchContracts.ts (types, validation, factories)

tests/
  └── researchContracts.test.mjs (comprehensive test suite)
```

### Semantic Versioning

All artifacts use semantic versioning (SemVer):
- **Major:** Breaking changes to schema/semantics (new major version required, old versions unsupported)
- **Minor:** Backward-compatible additions (optional new fields)
- **Patch:** Documentation and clarifications (no functional changes)

The historical M3 contracts are v1.0.0. The dedicated M6 WP1 migration supports
the coordinated session and workspace upgrade to 1.1.0.

---

## Dependencies & Limitations

### Assumptions
- Prepared text is not automatically matched across independent preparations
- Backend schema versions are recorded exactly as source (no transformation)
- Lecturer pseudonym is manually entered once per workspace
- Research events are generated by frontend; backend does not emit them

### Out of Scope (Deferred)
- **M4:** IndexedDB/autosave/backup UI, atomic storage replacement/UI
- **M5:** PDF preparation and segmentation
- **M6:** Analytics UI/API integration
- **M7:** Concrete feedback artifact contract (currently unvalidated JSON)
- **M8:** Editor/questionnaire UI
- **M9:** Student PDF and export UI
- **Later:** Collaboration/shared analytics, central sync, empirical questionnaire validation

### Constraints
- No new backend endpoints, database, or external service required
- Synthetic data only in tests; no generation of fictitious research
- Secure export handling and research authorization remain pilot prerequisites
- Pseudonymized text is not necessarily anonymous

---

## Testing

**Test Coverage:**
1. Valid bundle creation/parsing with unique IDs and labels
2. Missing/duplicate IDs and labels (rejection)
3. Exact Unicode and whitespace preservation
4. Bundle round-trip through JSON serialization
5. Valid empty prepared sessions
6. Analytics and feedback state consistency
7. Revision history and trigger tracking
8. Event sequence uniqueness and monotonicity
9. Evaluation artifact references
10. Session round-trip serialization
11. Workspace consistency and duplicate detection
12. Conflict detection (empty, identical, different)
13. Invalid/unsupported imports
14. Factory functions with optional parameters
15. Domain transitions and state validation

**Test Environment:**
- Node.js test runner (`node:test`)
- AJV for validation
- Module environment variables for schema paths

**Run Tests:**
```bash
npm test
```

---

## Existing Workflow Compatibility

### Preservation

This G1.1 contract design preserves existing G1 and G1/G2 workflows:
- Existing `lecturerSession` and `lecturerApi` modules continue unchanged
- ReflectionBundle and ResearchSession are new, independent data contracts
- WorkspaceExport provides unified serialization; no impact on current local storage

### Migration

M6 WP1 provides the specific validated 1.0.0-to-1.1.0 workspace migration;
unsupported versions are rejected.

---

## References

- Backend analytics models: `prebi-g1-backend/src/prebi_g1/analytics_models.py`
- Existing lecturer session: `src/lecturerSession.ts`, `src/lecturerPersistence.ts`
- Issue M3 decisions: M3-D01–D08 in GitHub issue #6

---

## Document History

- **2026-11-29:** Initial G1.1 technical design (M3 implementation)
