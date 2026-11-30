# M6-S01 corrective iteration: executive summary

**Review status:** Evidence updated; human review pending.
**M6-D01:** Open. This spike does not approve M6 implementation.

## Verified evidence

- Ten tests execute from the actual TypeScript prototype: **10/10 pass**.
  This is the test pass rate; code coverage was not measured.
- The backend reference generator runs the authoritative Python analytics
  models and correction functions. Its exact source commit is recorded in
  `backend-source.txt`.
- Python and TypeScript outputs match for one identical synthetic correction
  sequence after normalizing generated timestamps.
- The existing M3 parser accepts original and corrected analytics artifacts
  in a synthetic research session. M4 workspace export/restore methods also
  pass against an in-memory storage adapter (not IndexedDB).
- The test fixture includes emoji and combining Unicode marks; offsets and
  slicing use code points.
- Split classifications are explicit for both resulting segments; merging
  preserves edit histories from both segments.
- Existing frontend tests: 192 passed. Backend analytics contract tests:
  27 passed.

Reproduce from the frontend repository root:

```sh
node spike-m6-s01/run-tests.mjs
```

No model/provider calls are made. Code remains isolated under `spike-m6-s01/`;
no production files or research contracts changed.

## Architecture implications

Existing M3 parsers/transitions and M4 IndexedDB autosave, conflict checks,
retry/flush, persistence barriers, and interrupted-request recovery reduce
integration work for both designs.

- **Browser-local:** estimated 8–14 hours using those facilities. Edits can
  be persisted through M4 without a network request per correction. Browser
  storage/Web Lock limitations still apply.
- **Stateless backend:** estimated 9–17 hours. Existing Python correction
  functions can be reused, but no HTTP correction endpoint exists. Sending
  current artifacts and receiving replacements adds latency and data transfer;
  timeouts can leave the client uncertain about the response. M3/M4 can record
  interrupted requests and persist state, but do not automatically retry.
  Explicit retry/idempotency behavior needs design before implementation.

These are rough estimates, not measured implementation time. The tested
sequence demonstrates limited compatibility, not complete behavioral
equivalence. There was no browser/UI acceptance, network endpoint test, or
performance/coverage measurement.

## Decision

The evidence does not settle local versus stateless backend ownership. Their
effort ranges overlap and the trade-offs differ. Human review must record
M6-D01 in the parent issue; until then, the decision remains open and no
production implementation is authorized.
