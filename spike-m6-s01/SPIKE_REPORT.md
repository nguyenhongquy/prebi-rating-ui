# M6-S01: corrective feasibility findings

**Status:** Corrective iteration evidence prepared; awaiting human review.
M6-D01 remains open. This spike does not authorize production implementation.

## Reproduction and observed results

From the frontend repository root, run:

```sh
node spike-m6-s01/run-tests.mjs
```

The runner generates synthetic references by executing the backend Pydantic
models and correction functions, compiles the spike TypeScript and existing
M3 parser, runs the TypeScript prototype tests, compares results for an
identical correction sequence, and validates M3 session/export parsing.

Observed:

- TypeScript prototype: **10/10 tests passed**. This is a pass rate; code
  coverage was not measured.
- Python/TypeScript: normalized serialized outputs matched for the tested
  sequence. Only generated edit timestamps are normalized.
- M3 `parseResearchSession` accepted the synthetic original and corrected
  working artifacts in a session. M4 `G11Workspace.restore` and
  `exportWorkspace` accepted the export using an in-memory storage adapter.
- Python Pydantic models validated all three generated artifacts.
- Backend commit used: recorded in `backend-source.txt`.
- No LLM, provider, or production endpoint calls are made.
- Existing frontend suite: **192 passed** (`npm test`).
- Backend analytics contract suite: **27 passed**
  (`uv run --project . pytest -q tests/test_analytics_contract.py`).

## Corrections made

1. TypeScript offsets and slicing now use Unicode code points, consistent
   with Python `len` and M3 `Array.from`.
2. The TypeScript tests are compiled and executed from `analyticsTests.ts`;
   the duplicate hand-written JavaScript implementation was removed.
3. Python references now come from `create_original_analytics`,
   `transition_to_working`, `correct_text`, `update_classification`,
   `split_segment`, `merge_segments`, and `transition_to_confirmed`.
4. The Python source commit is recorded with each reference-generation run.
5. Python and TypeScript execute the same synthetic correction sequence.
6. Merge retains histories from both input segments and records a snapshot
   without nested history.
7. Split requires explicit classifications for both results.
8. Original, corrected, and confirmed artifacts are passed through Python
   model validation; M3 session parsing and workspace export/restore parsing
   validate the original and corrected state.
9. Reproduction uses repository-relative paths and supports
   `PREBI_BACKEND_ROOT`; no machine-specific path is embedded.

## Evidence-based comparison

The frontend already has M3 domain transitions and strict parsers, M4
IndexedDB persistence, serialized save queues, revision conflict checks,
pending snapshots, retry/flush, persistence barriers, and interrupted-request
recovery. These reduce the amount of new persistence and validation
infrastructure for either approach. They do not provide an analytics
correction UI or backend correction endpoint.

Evidence: [M3 session validation and transitions](../src/researchContracts.ts),
[M4 workspace persistence/export/restore](../src/g11Workspace.ts), and the
[M4 persistence design](../TECHNICAL_DESIGN_M4.md). The reference uses the
backend correction functions at
`../../prebi-g1-backend/src/prebi_g1/analytics_service.py` from the backend
commit recorded in `backend-source.txt`.

### Browser-local corrections

The prototype applies corrections synchronously and feeds corrected artifacts
into the existing M3 parser. In a production flow, the caller could save
updated sessions through M4's existing autosaver/workspace. Edits can remain
local until the normal save/export boundary; there is no correction-operation
network request or server response to lose. M4 already reports failed writes
and retains pending snapshots for retry. Browser storage still has the
documented risks of eviction, device loss, and unavailable Web Locks.

**Rough effort, using existing M3/M4 facilities: 8–14 hours.** This includes
adapting and hardening the prototype (1–2h), correction/review interaction
work (3–5h), M3/M4 integration and persistence/recovery wiring (2–4h), and
focused testing (2–3h). It is an estimate, not measured implementation time,
and excludes broader milestone work.

### Stateless backend corrections

The backend already has pure model-based correction functions, but the
inspected backend exposes no correction HTTP endpoint. An endpoint would need
the current working artifact and operation data, then return a full corrected
artifact; the frontend would still use M3 validation and M4 persistence.
Sending the current artifact and receiving a replacement for each edit adds
network latency and repeated text/history transfer. It is unavailable offline.

Network failure can leave the client unsure whether a request reached the
server or whether a response was lost. M3 request states and M4 persistence
barriers/recovery can preserve the pending/interrupted state, but recovery
does not automatically retry. A stateless transformation has no correction
database write in the existing functions, so the client can retain its base
artifact and retry explicitly; if endpoint-side audit/log side effects are
added, request idempotency/deduplication will be needed. Corrections should
not be applied locally as a success-shaped fallback when the backend result
is unknown.

**Rough effort, using existing M3/M4 facilities: 9–17 hours.** This includes
endpoint contract/transport and reuse of backend functions (3–5h), M3
request-state and M4 persistence integration (2–4h), explicit timeout,
interrupted, retry/idempotency behavior (2–4h), and tests (2–4h). The range
depends on whether retries require server-side idempotency and on deployed
network/API constraints; it is not measured implementation time.

## Limitations and unresolved questions

- One synthetic dataset and one deterministic correction sequence were
  compared; this is demonstrated compatibility for that sequence, not proof
  of full cross-language equivalence.
- Timestamp normalization is necessary because backend correction functions
  generate timestamps internally. Timestamp format and UTC validity are
  validated by existing model/parser behavior, but exact timestamp equality
  is not compared.
- The M3/M4 test constructs a synthetic session and workspace export in
  memory. It invokes the existing M4 restore/export methods with a mock store,
  not IndexedDB. It does not exercise actual browser restart/recovery or UI
  flows.
- No HTTP correction endpoint exists, so network latency, request-size limits,
  transport retries, and server-side idempotency were assessed from the
  existing request/persistence design, not measured end to end.
- No performance or coverage instrumentation was run.
- The generated backend SHA must match the M3 parser's accepted backend
  commit. A different backend checkout may be rejected by the current parser;
  that is a deliberate contract constraint, not changed by this spike.
- No research contracts, production persistence code, or production UI were
  changed.

## Decision status

This evidence does not record an M6-D01 decision. The relative effort ranges
overlap; local corrections avoid per-operation network uncertainty, whereas
backend corrections centralize transformations but need endpoint, transport,
and explicit recovery semantics. Human review is required before selecting
either approach. M6-D01 remains open.
