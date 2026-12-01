# M6 WP6 - Analytics evaluation and review completion

## Status and baseline

- Repository: `nguyenhongquy/prebi-rating-ui`
- Branch: `copilot/g11-implement-multi-session-persistence`
- WP6 issue: #25
- Baseline: `3a4f7b31349aef7ecef9450af749e78c01eedb00`
- Implementation commit: `fbac8815d0e85559a1d0bafe7e26bdcc7fa45ae4`
- Independent code review and explicit human acceptance remain pending. No merge or issue closure was performed.

## Requirement mapping and changed files

| File | Requirements addressed |
| --- | --- |
| `src/analyticsReviewCompletion.ts` | Implements questionnaire response validation, submitted/skipped evaluation construction, source and revision checks, guarded composition of evaluation plus decision, workspace-wide persistence readiness, one immediate persistence barrier, and exact-snapshot recovery. |
| `src/researchContracts.ts` | Validates analytics before confirmation, prevents caller-supplied replacement analytics, preserves historical evaluations when requested, and blocks review evaluation changes after completion. No research schema was changed. |
| `src/g11Workspace.ts` | Adds a workspace operation guard for review completion while preserving existing generation and persistence protections. |
| `src/G11Workbench.tsx` | Adds temporary evaluation inputs, session-bound navigation protection, explicit irreversible confirm/reject dialogs, completion and save-recovery states, and keyboard focus handling. |
| `src/AnalyticsReviewPanel.tsx` | Presents completed analytics as read-only without showing an ineligible-review error. |
| `src/G11Workbench.css` | Styles the evaluation and final-decision interface. |
| `tests/g11Workspace.test.mjs` | Exercises production completion and persistence paths, including finalization failure/retry, workspace-wide failure blocking, historical evaluation retention, duplicate-operation exclusion, and emergency export. |
| `tests/researchContracts.test.mjs` | Covers invalid source artifacts, replacement-artifact bypass, and post-completion evaluation guards. |
| `tests/run.mjs` | Compiles the completion module for production-path tests. |

The existing `analytics_review@1.1.0` questionnaire is reused; questionnaire content, research schemas, backend contracts, and backend code were not changed.

## Design and implementation decisions

- Unfinished ratings and comments remain temporary UI state associated with the selected session. They are not written to a research session or included in exports. Nonempty inputs require an explicit navigation decision.
- Completion validates integer ratings in the inclusive 1-5 range and limits comments by Unicode code points to 5,000 without truncation. Whitespace-only comments are stored as null. An evaluation is `submitted` when any rating or nonblank comment is supplied; otherwise it is `skipped`. Both outcomes reference original analytics revision 0.
- Finalization flushes applied corrections, requires workspace-wide persistence readiness, loads and revalidates the latest selected session and revision, composes the evaluation and confirmation/rejection in memory, then publishes one complete snapshot through the existing immediate persistence barrier.
- Historical evaluations are retained. The final decision does not copy the general evaluation comment into a rejection explanation. Confirmation and rejection remain irreversible, and completed analytics are read-only.
- If persistence fails, the complete applied snapshot remains available for explicit exact-snapshot retry and emergency export; lifecycle transitions are not rerun.
- The finalization dialog captures its trigger before asynchronous preparation so cancel/escape reliably restores focus. Successful completion focuses the completed-review heading.
- Finalization of another reflection is allowed during generation only through the existing ownership, request-context, and workspace persistence safeguards. Feedback generation itself remains out of scope.

## Automated verification

| Command | Result |
| --- | --- |
| `npm test` | Passed: 302 tests, 0 failures. Includes the existing WP3/WP4/WP5 suite and WP6 production-path regressions. |
| `npm run build` | Passed: `tsc --noEmit` and production Vite build completed. |
| `git diff --check` | Passed with no whitespace errors. |

Vite reports a non-failing chunk-size warning for bundles above 500 kB. No chunking or unrelated build changes were made as part of WP6.

Failure-injection coverage includes:

- A failed autosave in a nonselected session prevents review completion; the selected session remains in `analytics_review`, no evaluation is persisted, and no implicit second write occurs.
- A failed finalization write retains the combined evaluation-and-decision snapshot. Emergency export contains that complete snapshot, and explicit retry persists an equivalent snapshot without duplicating evaluation or lifecycle events.
- Concurrent finalization and selection changes are rejected while the guarded completion operation is active.
- Existing historical evaluations remain unchanged and precede the newly appended final evaluation.

## Synthetic browser verification

Browser checks used the production preview at `127.0.0.1:4174`, local synthetic reflections, and a mocked analytics response (`synthetic-browser-mock`). No real research data or real provider calls were used.

- Confirmed a synthetic reflection with a submitted evaluation. A controlled one-shot IndexedDB write failure left the complete applied completion unsaved; emergency export included both the evaluation and decision, and explicit retry persisted the exact snapshot. Reload showed the saved completion.
- Rejected a second synthetic reflection with no ratings or comment. The read-only result showed a skipped evaluation and rejected state, blocked further feedback progression, and survived reload.
- Confirmed a third synthetic reflection with no evaluation responses using keyboard interaction. The decision dialog initially focused its cancel control, Escape restored focus to the initiating button, and the final confirm action was completed through keyboard activation. Reload retained the confirmed state and skipped evaluation.
- Checked the evaluation interface at a 375 px viewport; no horizontal page overflow was observed.
- Opened the existing preparation and pairwise workflows and verified their expected page headings.

## Deviations, limitations, and unresolved items

- No approved requirement or research contract was changed. No WP7 work was started.
- Browser verification used mocked analytics only; no real-provider smoke test was performed.
- The Vite bundle-size warning remains as noted above.
- Independent review and explicit human acceptance are still required before WP6 is accepted.

No real research data were used.
