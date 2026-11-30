# M6-S01 corrective iteration

This isolated spike compares browser-local analytics corrections with
stateless backend correction functions. It does not change production code,
research contracts, or persistence behavior; it does not decide M6-D01.

## Reproduce

Prerequisites: Node.js, the frontend repository's installed dependencies,
`uv`, and the backend repository at the sibling path `../prebi-g1-backend`.
No model/provider credentials are used.

From the frontend repository root:

```sh
node spike-m6-s01/run-tests.mjs
```

The runner executes `reference_generator.py` with the backend project's uv
environment, records the backend Git SHA in `backend-source.txt`, compiles
the actual TypeScript prototype, existing M3 parser and M4 workspace, runs all
ten TypeScript tests, compares one identical Python/TypeScript correction
sequence, and validates original/reviewed artifacts through M3 session
parsing and M4 export/restore using an in-memory storage adapter.

If the backend checkout is elsewhere, set `PREBI_BACKEND_ROOT` to its path
before running the command. No repository path is embedded in the code.

## Evidence

- `test-results.txt`: actual test output summary; 10/10 is a pass rate, not
  code coverage. Code coverage was not measured.
- `backend-source.txt`: exact backend commit used to generate artifacts.
- `reference-original.json`, `reference-working.json`,
  `reference-confirmed.json`: synthetic outputs from backend Pydantic models
  and correction functions.
- `analyticsTests.ts`: ten tests executed from the TypeScript implementation.
- `analyticsModels.ts`, `analyticsCorrections.ts`: isolated TypeScript
  prototype.

The cross-language comparison normalizes only generated edit timestamps.
It compares the remaining serialized analytics structure after applying the
same text correction, classification correction, split, two classification
updates, and merge sequence to the same original artifact. This demonstrates
compatibility for that sequence, not complete schema or behavioral
equivalence.

## Findings and limitations

- Both implementations use Unicode code-point offsets, matching Python and
  the M3 parser's `Array.from` convention.
- Splitting requires explicit classifications for both resulting segments.
- Merging retains both input segments' edit histories.
- The M3 parser accepted the synthetic original and corrected artifacts, and
  accepted the containing workspace export. The M4 `G11Workspace.restore`
  and `exportWorkspace` paths also passed using an in-memory store.
- This is a focused synthetic test, not browser/UI acceptance, performance
  measurement, full schema fuzzing, actual IndexedDB/browser recovery, or a
  backend HTTP integration test.
- The backend exposes correction functions but no correction HTTP endpoint.
  Stateless backend corrections would therefore require endpoint and frontend
  transport work.
- Test coverage is unknown; no coverage instrumentation was run.
- M6-D01 remains open for human review.

See [SPIKE_REPORT.md](./SPIKE_REPORT.md) for the architecture comparison and
effort assumptions.
