# M6 WP3: Browser-local analytics corrections

## Status and scope

This records implementation and verification evidence for WP3 Round 2 corrections. WP3 was accepted and [issue #22](https://github.com/nguyenhongquy/prebi-rating-ui/issues/22) is closed; see the [final acceptance record](https://github.com/nguyenhongquy/prebi-rating-ui/issues/22#issuecomment-7308264704). This acceptance does not constitute integrated M6 acceptance.

Frontend issue branch: `copilot/g11-implement-multi-session-persistence`. Accepted corrective implementation: `0176ca6f9352c46ec8516446aa1b18b93cfff3cd`; accepted verification report: `6807d728d3d89256109f940ce3911b50ec07f5de`. Python reference backend: `3ae646fc83242bbdc03c28679112d8751fff3ed6`.

Implemented within WP3:

- Immutable, browser-local classification, split, and merge operations.
- Session eligibility checks using `parseResearchSession` and the existing `isAnalyticsReviewReadOnly` policy; source validation runs before no-op detection and corrected sessions are validated after substantive changes.
- Semantic no-op suppression, attribution derivation, segment ID allocation/high-water validation, and edit-history snapshots.
- One resolved operation timestamp is used for both session `updated_at` and artifact edit history.
- Code-point domain offsets remain distinct from UI grapheme boundaries. `graphemeBoundaries` uses `Intl.Segmenter`; the supported Node runtime was verified below.
- Complete correction artifact validation, including schema validation, exact reconstruction, contiguous offsets, classifications, history snapshots, and active/retired segment IDs.

Not implemented: text correction, UI, backend endpoints, persistence, LLM/provider calls, and schema version changes. No backend checkout files were changed.

### Accepted validation clarification

The approved [validation clarification](https://github.com/nguyenhongquy/prebi-rating-ui/issues/22#issuecomment-7308258102) keeps `researchContracts.ts` authoritative for complete research-session validation and historical import compatibility. WP3 reuses the authoritative analytics JSON Schema validator and adds semantic checks for correction operations. Some semantic rules remain duplicated; a single shared semantic validator was not fully realized and that maintainability limitation was explicitly accepted.

Valid historical text-corrected analytics remain importable and preserved under the historical research contract. A reviewed artifact whose document text differs from the prepared text is nevertheless ineligible for new annotation corrections; artifact validity and correction eligibility are distinct. Downstream UI must use guarded session-level correction functions, without implicitly tightening historical import validation.

Offsets in the domain are Unicode code points; user-facing split interaction must use the UTF-16 conversion and grapheme-boundary helpers. The independent reviewer inspected source and test integration but did not independently rerun the developer-reported tests, fixture generation, build, or fault injection below.

## Python reference execution and parity

`fixtures/generate_python_reference.py` verifies the backend checkout is exactly `3ae646fc83242bbdc03c28679112d8751fff3ed6`, imports and executes the four real functions from `prebi_g1.analytics_service`, and writes full synthetic input artifacts, parameters, and output artifacts to `fixtures/python_reference_outputs.json`. The fixture operation timestamp is fixed for reproducibility. Generation fails rather than silently using a different backend revision.

Executed command and output:

```text
$ PREBI_BACKEND_ROOT=/Users/quynguyen/Documents/CodingProjects/prebi-g1-backend python3 fixtures/generate_python_reference.py
Backend revision: 3ae646fc83242bbdc03c28679112d8751fff3ed6
Executed Python cases: 6
  transition_to_working: transition_to_working
  update_classification: noop_classification
  update_classification: label_addition
  update_classification: confidence_change
  split_segment: split_segment
  merge_segments: merge_segments
Full input/parameter/output fixtures written: fixtures/python_reference_outputs.json
```

The generation command was run twice with identical output SHA-256:
`d719ed38fd91d598d304222b0ba8211aa4dfbb98db0e176b9fcdc15429c9762e`.
The fixed operation timestamp and omission of a per-run wall-clock timestamp make the fixture byte-reproducible.

`tests/wp3_parity.test.mjs` compares full artifacts for four cases (transition, label addition, split, merge), compares confidence-change mechanics after normalizing only attribution fields, and explicitly asserts the no-op policy difference. The two intentional differences are:

1. Python records an edit for an identical classification; WP3 suppresses the no-op and leaves the artifact/session unchanged.
2. Python preserves the supplied source on a changed label; WP3 attributes changed/added labels to `lecturer`.

No timestamp normalization is needed for these comparisons because the same explicit timestamp is supplied to both implementations.

## Verification evidence

Environment: Node `v26.13.1`, Python `3.14.7`; `Intl.Segmenter` is available. Tests use synthetic analytics only.

Commands run in the frontend repository:

```text
$ npm test
ℹ tests 243
ℹ pass 243
ℹ fail 0

$ npm run build
✓ 2019 modules transformed.
✓ built in 172ms
```

The test runner executes 43 WP3 tests within the 243-test suite: 36 direct production-domain/session tests and 7 Python parity tests. A fault-injection check temporarily disabled classification no-op suppression; the suite failed as expected (4 affected tests). The implementation was restored, after which all tests passed. The production build succeeds; Vite emits its existing large-chunk advisory.

### AC01–AC06 evidence

- **AC01 — original preserved:** deep-copy and nested-immutability tests in `tests/analyticsCorrectionDomain.test.mjs`.
- **AC02 — working state:** session correction test verifies lazy working initialization on the first substantive correction; a semantic no-op does not initialize it.
- **AC03 — history:** classification, split, merge, timestamp, and Python full-output parity tests assert before/after snapshots and ID/history behavior.
- **AC04 — lifecycle:** session correction asserts exactly one revision increment, stable stage/request state, and shared explicit session/history timestamp.
- **AC05 — exact text/Unicode:** conversion, grapheme, CRLF, emoji, combining-mark, and whitespace tests verify code-point operations and exact reconstruction.
- **AC06 — eligibility:** source-contract/no-op validation, read-only policy, text correspondence, reviewed-state, confirmation, and lock rejection tests.

Export/restore is exercised by correcting a synthetic session, round-tripping it through `parseWorkspaceExport`, then validating the restored session with `validateImportedSession`.

## Implemented, tested, pending, limitations

- **Implemented and tested:** browser-local classification, split, merge; eligibility; no-op handling; attribution; immutable result/history behavior; deterministic timestamps; validation; export/restore parsing; Python mechanics parity as specified above.
- **Acceptance:** WP3 is accepted and closed at the implementation and verification revisions above; integrated M6 acceptance remains a separate decision.
- **WP5 handoff:** UI integration should call `graphemeBoundaries` for user-facing split choices and pass the resulting code-point offset to the domain. Existing persistence integration remains outside this implementation.
- **WP6 handoff:** confirmation/locking lifecycle changes remain outside WP3 and are not represented as delivered here.
- **Limitations:** runtime grapheme support requires `Intl.Segmenter`; the utility throws when unavailable. Core domain split offsets are code points, not grapheme constrained. Backend parity covers six synthetic cases and documents the two intentional differences above; it is not evidence of UI, persistence, or provider behavior.

## Relevant files

- `src/analyticsCorrectionDomain.ts`
- `src/analyticsSessionCorrection.ts`
- `tests/analyticsCorrectionDomain.test.mjs`
- `tests/wp3_parity.test.mjs`
- `fixtures/generate_python_reference.py`
- `fixtures/python_reference_outputs.json`
- `fixtures/PYTHON_EXECUTION.md`
