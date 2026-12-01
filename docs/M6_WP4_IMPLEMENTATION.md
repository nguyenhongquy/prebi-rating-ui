# M6 WP4 — Generation and batch orchestration

## Baselines and commits

| Component | Branch | Baseline SHA |
| --- | --- | --- |
| Frontend (`nguyenhongquy/prebi-rating-ui`) | `copilot/g11-implement-multi-session-persistence` | `6807d728d3d89256109f940ce3911b50ec07f5de` |
| Backend (`nguyenhongquy/prebi-g1-backend`) | `m3-public-pilot` | `3ae646fc83242bbdc03c28679112d8751fff3ed6` |

Frontend implementation commit: `53b6dea3d547764b5c94cf0cda0bba5d4338c499`.

The backend was inspected at its stated baseline; no backend files, API schemas, or contracts were changed. Scope is limited to M6 WP4; no WP5–WP7 work was included.

## Requirement mapping and changed files

| Files | WP4 responsibilities |
| --- | --- |
| [`src/analyticsApi.ts`](../src/analyticsApi.ts) | Same-origin generation request; exact identifier/text payload; Unicode and serialized-body limits; timeout and safe failure categories; response schema, identity, provenance, segmentation, and backend-commit validation. |
| [`src/analyticsGeneration.ts`](../src/analyticsGeneration.ts) | Shared individual/batch coordinator; bundle-order sequential execution; fresh eligibility and consent checks; persistence barriers; pause/resume; explicit retry; stale request-context and ownership guards. |
| [`src/g11Workspace.ts`](../src/g11Workspace.ts) | Generation leases and request contexts; applied-versus-durable snapshots; workspace-wide persistence status; explicit save retry; pending-request recovery; emergency export of all dirty sessions with equal-revision conflict detection. |
| [`src/G11Workbench.tsx`](../src/G11Workbench.tsx), [`src/G11Workbench.css`](../src/G11Workbench.css) | Session-only consent, batch selection, individual and batch controls, progress and per-session statuses, save retry, and workspace-wide emergency-export warning. |
| [`vite.config.ts`](../vite.config.ts) | Same-origin `/api/g1.1` proxy to `PREBI_G1_BACKEND_URL`, with the existing local development default. |
| [`tests/analyticsApi.test.mjs`](../tests/analyticsApi.test.mjs), [`tests/analyticsGeneration.test.mjs`](../tests/analyticsGeneration.test.mjs), [`tests/g11Workspace.test.mjs`](../tests/g11Workspace.test.mjs), [`tests/run.mjs`](../tests/run.mjs) | Production-path API, queue, persistence, recovery, retry, race, export-conflict, and failure-injection coverage; registered in the existing test runner. |

## Design and implementation decisions

- Generation uses the existing M3 validators and analytics endpoint, sending only `document_id` and the unchanged `reflection_text`. Requests are bounded to 128 Unicode code points for IDs, 15,000 for text, and 100 KiB for the serialized body. Successful responses must preserve the requested identity and exact text, pass the M3 analytics validator and segmentation checks, remain in original state with automatic label provenance, and include a valid 40-character `X-PReBi-Backend-Commit`.
- Known reflection-level rejections may continue the queue; systemic, unknown, malformed, or unverified responses pause it. Timeouts and transport uncertainty are recorded as interrupted. The frontend does not retry an uncertain request automatically.
- Each run holds a generation lease tied to workspace ownership. Each request also captures its session and attempt context. The coordinator persists the pending state before dispatch and persists the outcome before advancing; it rechecks consent, eligibility, persistence, and context at dispatch.
- Consent is held only in component/session memory. A reload clears consent and recovery marks a durable pending request interrupted without resending it. A retry or queue continuation is explicit.
- Persistence distinguishes the latest in-memory applied snapshot from the durable snapshot. A known failed save requires an explicit retry of that exact snapshot. Emergency export includes all dirty session snapshots and refuses equal-revision divergent content rather than silently choosing one.

## Validation evidence

### Automated tests and build

- `npm test` — **261 passed, 0 failed** (2.07 seconds).
- `npm run build` — **passed**, including `tsc --noEmit` and the production Vite build. Vite emitted a large-chunk advisory for the 520.92 kB minified index bundle; the build completed successfully.
- `git diff --cached --check` — passed before implementation commit.

Focused production-path fault/race cases include:

- Pending-state persistence failure blocks external dispatch; explicit save retry retains the same attempt and subsequent continuation dispatches once.
- Outcome-save failure retains the complete generated result and exact snapshot; retry does not regenerate or duplicate the success event.
- A pause waits for the active outcome, then requires explicit resume; reflection-specific failures and systemic failures follow their distinct queue policies.
- Consent is rechecked after the persistence barrier; stale outcomes cannot mutate a workspace after ownership release.
- Workspace tests cover an older save completion versus a newer applied snapshot and emergency export conflict detection across non-selected sessions.

### Synthetic browser integration

All generation responses were supplied by a local mock backend; no real provider was contacted.

- A delayed synthetic request for reflection `00000005-0000-4000-8000-000000000005` was dispatched once, then the browser was reloaded while it was in flight. On reload the UI showed the request as interrupted, reported that nothing was resent, and showed consent unchecked. The mock request counter remained unchanged after recovery.
- A two-item batch for reflections `00000006-0000-4000-8000-000000000006` and `00000007-0000-4000-8000-000000000007` was paused after the first active request. The UI showed `1/2` completed and awaited explicit resume; after resuming, both completed in the expected request order.
- A synthetic IndexedDB write-failure injection prevented request dispatch and showed workspace-wide failed-save status. Synthetic successful responses were accepted and persisted.

The browser-only exact-save-retry path was not used as acceptance evidence after an earlier prototype monkeypatch caused recursive failure. Exact snapshot retry and no-regeneration behavior are covered by the automated production-path tests above. Navigation-away during an active request was not separately exercised in the browser; stale ownership/context behavior is covered by the automated race test.

## Deviations, limitations, and data handling

- No real research data, real provider credentials, or real-provider smoke tests were used. Browser verification used synthetic reflections and mocked analytics responses only.
- No research schemas, backend contracts, issue requirements, or issue states were changed.
- The repository had untracked files beneath `docs/user-guide/`; they were left untouched and excluded from both commits.
- Passing tests are implementation evidence, not WP4 acceptance. Independent review and explicit human acceptance remain required.
