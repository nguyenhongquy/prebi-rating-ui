# G1.1 workspace technical design

## Scope and contract compatibility

The current checkout does not contain `researchContracts.ts`,
`lecturerPersistence.ts` for M3 research sessions, `schemas/g1.1/`,
`questionnaires/g1.1/`, or the versioned M3 unified workspace export contract
described by issue #11. The G1.1 code therefore provides an isolated,
minimal pilot adapter in `src/g11Workspace.ts`; its session/export shape is
**not asserted to be wire-compatible with the missing M3 contract**. Human
review and alignment with the authoritative M3 schemas are required before
using this route as a milestone-accepted research workspace. This limitation
is intentionally explicit rather than silently changing another workflow's
contract.

## Storage and transaction boundaries

- Records remain in the existing `prebi-local-sessions` IndexedDB database and
  `sessions` object store.
- G1.1 keys use the separate `g1.1::` namespace: one `g1.1::workspace`
  metadata record and independent `g1.1::session::<session_id>` records.
- Metadata records the pseudonym, selected session, last initiated export
  time, and exported session revision references. Browser-only metadata is
  excluded from portable workspace JSON.
- Individual record writes resolve only after the existing IndexedDB
  transaction commits. Workspace replacement uses `replaceSessions`, which
  removes and inserts the G1.1 namespace in one read-write transaction. An
  aborted transaction preserves the previous namespace.
- Each saved session carries a persistence revision. Writes reject older
  revisions and same-revision divergent content; terminal approved/rejected
  sessions reject edits.

## Autosave and persistence failure

`createAutosaver` keeps only the latest scheduled snapshot per session and
debounces edits for 500 ms. Its explicit flush commits all scheduled states
before session selection and normal export. `G11Workspace.save` serializes
writes, retains failed snapshots for retry, and reports `unsaved`, `saving`,
`saved`, and `failed` states. `persistenceBarrier` resolves only after its
session write commits and can be used by later external-request integrations.
Local autosaves do not add research events or snapshots.

The UI warns before closing while changes are not saved. A failed normal
export is not replaced with stale data: an explicit emergency export may
combine the current in-memory session and retained failed-save snapshots with
the other persisted sessions.

## Lock lifecycle and recovery

The workspace uses one exclusive Web Lock (`prebi:g1.1:workspace`) held for
the lifetime of the editing tab, independent of visibility or focus. Other
tabs remain read-only and can explicitly retry acquisition. After acquisition
the UI reloads persisted state and changes pending analytics/feedback attempts
to `interrupted`, retaining attempt IDs and history; it never repeats an
external operation. If Web Locks are unavailable, write actions remain
disabled with an explanation.

## Import, export, and restoration

Reflection import checks the bundle and reflection identifiers and returns an
existing same-pseudonym/reflection session without replacing its contribution.
The current pilot adapter accepts a JSON object with `bundle_id`,
`reflection_id`, and a non-null `reflection` property.

Normal export flushes pending autosaves and validates all sessions before
starting a JSON download. It includes every session regardless of stage and
then records the initiated export timestamp and revision map. A browser
download initiation does not prove that the file was retained elsewhere.
Restoration validates the entire supported export before mutation; invalid
input is rejected, identical content is a no-op, and replacing existing
sessions requires explicit confirmation. Replacement is one IndexedDB
transaction and recovery runs before restored editing resumes. No merge or
schema migration is attempted.

## Browser requirements and limitations

IndexedDB and the Web Locks API are required for writes. Browser local storage
does not guarantee recovery of uncommitted changes and does not protect
against browser data deletion, storage eviction, profile loss, device failure,
or malicious local access. Export important work regularly.

The automated suite includes a deterministic, mocked 20-session round-trip
and mocked failure/rollback scenarios. A separate local browser smoke test on
2026-11-29 used headless Chrome 157.0.0.0 on Linux. It verified debounced edit
persistence across route reload, pending-request recovery with the same
attempt ID and no repeat, read-only behavior in a second tab, explicit lock
acquisition after closing the owner tab, importing a second session, exporting
both sessions (1,920 bytes of formatted JSON), and restoring an identical
export without replacement. This is not the required 20-session
realistic-artifact browser acceptance test; no browser test with 20 sessions
or representative M3 research artifacts has been run.

## Manual browser verification still required

1. In a supported browser profile, open `?workflow=g1.1`, initialize a
   pseudonym, then import 20 synthetic bundles with distinct IDs and
   representative M3 artifacts once those contracts are available.
2. Edit several sessions rapidly, switch sessions, refresh, and verify the
   latest committed text and selected session return.
3. Open the same route in another tab. Verify it is read-only regardless of
   tab visibility; close the owner tab and explicitly acquire editing in the
   second tab.
4. Persist a synthetic pending request and close the owner browser tab.
   Reopen the workspace and verify it becomes interrupted with the same
   attempt ID and no repeated request.
5. Export the workspace, restore it in a fresh profile, and compare session
   counts and artifacts. Try invalid JSON and a failed replacement while
   confirming the original workspace remains intact.
6. Record browser/version, session count, approximate export size, test
   procedures, results, and observed limitations before milestone acceptance.

## M5–M9 integration guidance

Before M5 imports real prepared bundles, adapt `parseReflectionBundle` and
session construction to the authoritative M3 bundle/session validators.
Later analytics and feedback integrations should persist pending attempts
through `persistenceBarrier` before network work, retain new attempt IDs on
manual retry, and use the domain contracts for artifacts, histories,
provenance, evaluations, and comments. Keep local persistence metadata out of
the M3 portable export. Add real-browser recovery checks before claiming the
20-session acceptance requirement.
