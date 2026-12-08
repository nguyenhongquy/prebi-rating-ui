# G1.1 M4 Persistence and Browser Acceptance

This document supplements, and does not replace, the M3 research-contract
design in [`TECHNICAL_DESIGN_G1.1.md`](./TECHNICAL_DESIGN_G1.1.md). M4 reuses
the versioned M3 reflection bundle, research session, workspace export, domain
transitions, and validators without changing their public contracts.

The M6 WP1 additions described here upgrade sessions and workspace exports to
1.1.0; the remaining M4 description records the original 1.0.0 baseline.

## Scope and dependencies

M4 provides frontend-managed persistence for multiple G1.1 research sessions.
It adds no server, backend endpoint, provider call, or schema migration. The
existing G1, lecturer, review, and expert-evaluation workflows retain separate
storage namespaces and routes.

The implementation uses the browser's IndexedDB and Web Locks APIs. A secure
context is required for UUID generation; `localhost` is suitable for local
development. If Web Locks are unavailable, the workspace remains read-only.

## IndexedDB layout

The existing `prebi-local-sessions` database and `sessions` object store are
reused. The G1.1 namespace is `g1.1::`:

| Key | Value |
| --- | --- |
| `g1.1::workspace` | Lecturer pseudonym, selected session ID, last initiated export timestamp, exported session revisions and last exported schema version |
| `g1.1::session::<session_id>` | One complete M3 `ResearchSession` |

Other workflows' records are not included in G1.1 listing, replacement, export,
or restore. Session IDs remain the identity of persisted records; a lecturer
and reflection pair is not duplicated on bundle re-import.

Single-session reads and writes use their own IndexedDB transactions and resolve
only after transaction completion. Bundle import writes its new session records
and selected-session metadata in one read-write transaction. Workspace
replacement deletes the G1.1 keys and inserts the validated metadata and all
imported sessions in one transaction; an abort leaves the prior workspace
intact.

## Autosave and failures

`createAutosaver` coalesces scheduled snapshots per session with an initial
500 ms debounce. Persistence operations are serialized by the workspace queue.
Older revisions cannot overwrite newer revisions, and revision conflicts or
terminal sessions are rejected. Session switching and export flush scheduled
work. Request-start barriers persist pending request state before an external
request may be initiated by a later milestone.

The workspace retains pending snapshots after failed writes so callers can
retry. The UI distinguishes unsaved, saving, saved, and failed states and
surfaces errors rather than reporting false success. Browser storage cannot
recover changes that were never committed and does not protect against browser
data deletion, eviction, device loss, or a full disk.

The **Synthetischen Autosave testen** control creates a valid M3 synthetic
session and exercises the normal debounced autosaver against an in-memory sink.
It does not use IndexedDB, mutate the session's immutable `prepared_text`, write
to the research workspace, or create research events/artifacts.

## Lock and recovery lifecycle

The workspace uses the exclusive Web Lock `prebi:g1.1:workspace`, regardless
of tab visibility. A tab may display persisted data read-only while another
tab owns the lock. Import, restore, export, session switching, initialization,
and synthetic autosave controls remain disabled without ownership.

After lock acquisition, the UI keeps editing disabled while it:

1. Validates historical sessions and atomically migrates them to 1.1.0, before ordinary loading or recovery.
2. Applies the M3 `recoverInterruptedRequests` transition to pending requests.
3. Persists and flushes recovered snapshots.
4. Reloads workspace metadata and the selected session from IndexedDB.
5. Enables editing only after those steps succeed.

If recovery or the final reload fails, the UI stays read-only and releases the
lock so the invalid state cannot be overwritten by ordinary editing. A user can
repair/restore the workspace and explicitly attempt acquisition again. Recovery
does not retry analytics or feedback requests; it records an interrupted,
uncertain outcome and preserves attempt history and confirmed analytics locks.
Closing the lock-owning tab releases the browser-managed lock.

## Export, backup status, and restoration

For the M9-WP3 candidate, workspace exports use v1.5.0 and also include a
validated durable letter configuration. Configuration-aware restore and
export-snapshot tracking supersede the corresponding M4-only descriptions
below; see [M9-WP3 configuration](docs/M9_WP3_CONFIGURATION.md). Research
sessions remain v1.4.0.

Normal export flushes pending autosaves, takes a workspace snapshot containing
all sessions, validates the complete snapshot with the authoritative M3
`parseWorkspaceExport` validator, and only then initiates the JSON download.
Emergency export may include valid in-memory snapshots when persistence has
failed; it still validates the complete result before download. The export
contains no browser storage metadata, PDFs, credentials, or tokens.

After download initiation, metadata records the export timestamp and revision
of every included session. The UI recommends an external backup if any current
session is new or has a revision different from the one last exported. A
successful link click is not proof that the download completed or that the file
was retained. The persistent status and export notice both state that external
backup retention has not been verified.

Restore first validates the complete M3 workspace export. An identical
workspace is a no-op; replacing a different nonempty workspace requires explicit
confirmation. Replacement is atomic. After restore, interrupted-request
recovery runs before editing is enabled.

Historical exports are validated at their declared version and migrated before
comparison. Migration preserves research revisions and events and invalidates
the previous schema-version backup marker. A new backup is recommended until
a 1.1.0 export is initiated. The same migration runs on direct preparation
import. Historical working analytics with changed text remain read-only.

WP1 synthetic browser checks exercised migration before recovery, unchanged
research revisions, the read-only notice, two-tab exclusion, and IndexedDB
rollback after an injected synchronous write failure. The later M6 review and
generation workflows are not implemented or validated by these checks.

## Integration guidance for M5-M9

- Keep M3 session and export contracts authoritative; use their parsers and pure
  lifecycle transitions at every persistence boundary.
- Schedule frequent draft/text edits through `createAutosaver`; flush on
  session changes and before export. Use immediate saves and
  `persistenceBarrier` for committed decisions and request starts.
- Keep prepared text immutable. New workflow editors should write only the
  contract-defined working fields and must not add per-keystroke research
  events or snapshots.
- Preserve the workspace lock and revision checks. Do not add heartbeat,
  automatic ownership transfer, merge, or cloud-sync behavior.
- Keep synthetic fixtures visibly separate from real research input and never
  substitute synthetic artifacts for failed backend responses.

## 20-session browser acceptance record

**Run date:** 2026-11-29

**Browser:** VS Code integrated browser, Electron 43.8.9 / Chromium 150.0.7871.250

**Dataset:** 20 fictional German reflection texts from
[`synthetic-20-reflection-bundle.json`](./public/examples/synthetic-20-reflection-bundle.json);
no real research data or backend calls. The browser test added representative
M3 states using the existing domain transitions: 17 prepared sessions, one
interrupted analytics request, one confirmed analytics session with an
interrupted feedback request, and one approved session with a feedback revision,
evaluation, and event history.
**Export size:** approximately 42,645 bytes for pretty-printed JSON.

| Scenario | Result |
| --- | --- |
| Import one bundle containing 20 sessions | All 20 appeared and the first session was selected |
| Synthetic autosave control | Debounced save succeeded in memory; prepared text and IndexedDB were untouched |
| Rapid switching among four sessions | Each selected session displayed its own prepared text; no cross-session contamination |
| Reload after session selection | All 20 remained available and the selected session was restored |
| Two tabs and tab handover | Second tab was read-only while the lock was held; explicit acquisition succeeded after the owner was no longer open |
| Reload with pending analytics and feedback requests | Both became `interrupted` without a new request; confirmed analytics remained locked |
| Malformed persisted session during recovery | Validation error was shown and editing controls remained disabled; restoring the synthetic record allowed explicit reacquisition |
| Export and clean-origin restore | Export was initiated and all 20 revisions were tracked; the M3-valid workspace restored on the separate `localhost` origin with 20 sessions and the representative artifacts intact |
| Simulated storage write failure during bundle import | Injected `QuotaExceededError` was surfaced and the existing 20 sessions remained |

The clean-origin restore used `localhost` after exporting from `127.0.0.1`, which
provides a separate origin-scoped IndexedDB store. It was not a separately
installed browser profile. The storage failure was injected at the IndexedDB
write boundary; it was not an actual disk/quota exhaustion test. Browser
download initiation was observed, but file retention cannot be verified by the
application.

Automated regression verification: `npm test` and `npm run build`. The
automated suite also covers duplicate import preservation, revision ordering,
save retries, M3 export validation, and atomic replacement rollback. These
results are distinct from the browser checks above; neither invokes a real
analytics/feedback service.

## Known limitations

- IndexedDB is local to one browser profile and origin; it is not a backup or
  cross-device synchronization mechanism.
- Browser data can be cleared or evicted, and committed local state may still be
  lost with device failure.
- The browser cannot verify that an initiated download was retained.
- Real persistence quota exhaustion, device failure, and real API/LLM behavior
  were not tested.
- The UI is a persistence foundation; later milestones still need their
  contract-backed editing and review workflows.
