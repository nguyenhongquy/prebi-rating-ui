# M6 WP6 - Analytics evaluation and review completion

## Status and baseline

- Repository: `nguyenhongquy/prebi-rating-ui`
- Branch: `copilot/g11-implement-multi-session-persistence`
- WP6 issue: #25
- Baseline: `3a4f7b31349aef7ecef9450af749e78c01eedb00`
- Implementation commit: `fbac8815d0e85559a1d0bafe7e26bdcc7fa45ae4`
- Correction round 1 baseline: `10e22aa4567ef4ca9c8d5da9c70f28d51c5f9916`
- Correction implementation commit: `333dd4c1d9b37c53f7427ba1efaabae1ec1eae07`
- WP6 was accepted at `52870690977f0df8d46fcaf320aa1f74200b9f67`; [issue #25 is closed](https://github.com/nguyenhongquy/prebi-rating-ui/issues/25#issuecomment-7314459736). Integrated M6 acceptance and merging remain separate decisions.

## Requirement mapping and changed files

| File | Requirements addressed |
| --- | --- |
| `src/analyticsReviewCompletion.ts` | Implements questionnaire response validation, submitted/skipped evaluation construction, source and revision checks, guarded composition of evaluation plus decision, workspace-wide persistence readiness, one immediate persistence barrier, and exact-snapshot recovery. Correction R01 rechecks workspace persistence immediately before publishing the completed snapshot. |
| `src/researchContracts.ts` | Validates analytics before confirmation, prevents caller-supplied replacement analytics, preserves historical evaluations when requested, and blocks review evaluation changes after completion. No research schema was changed. |
| `src/g11Workspace.ts` | Adds a workspace operation guard for review completion while preserving existing generation and persistence protections. |
| `src/G11Workbench.tsx` | Adds temporary evaluation inputs, session-bound navigation protection, explicit irreversible confirm/reject dialogs, completion and save-recovery states, and keyboard focus handling. Correction R02 renders each historical evaluation using its recorded questionnaire version; correction R03 allows finalization actions to open the Apply/Discard/Stay dialog for an active correction draft. |
| `src/analyticsReviewPresentation.ts` | Resolves historical analytics-review prompts and scale labels from each evaluation's recorded questionnaire identity and version without changing stored responses. |
| `src/AnalyticsReviewPanel.tsx` | Presents completed analytics as read-only without showing an ineligible-review error. |
| `src/G11Workbench.css` | Styles the evaluation and final-decision interface. |
| `tests/g11Workspace.test.mjs` | Exercises production completion and persistence paths, including finalization failure/retry, workspace-wide failure blocking, historical evaluation retention, duplicate-operation exclusion, emergency export, the R01 asynchronous persistence race, and R03 completion acceptance paths. |
| `tests/analyticsReviewPresentation.test.mjs` | Verifies historical display for questionnaire versions 1.0.0 and 1.1.0 while retaining stored status, timestamp, and responses. |
| `tests/researchContracts.test.mjs` | Covers invalid source artifacts, replacement-artifact bypass, and post-completion evaluation guards. |
| `tests/run.mjs` | Compiles the completion and presentation modules for production-path tests. |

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
| `npm test` | Passed: 309 tests, 0 failures. Includes the existing WP3/WP4/WP5 suite and WP6 production-path regressions. |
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

## Correction round 1 - R01-R03

The correction implementation is based on `10e22aa4567ef4ca9c8d5da9c70f28d51c5f9916` and is recorded in commit `333dd4c1d9b37c53f7427ba1efaabae1ec1eae07`.

### R01 - Workspace-wide persistence race

After the final asynchronous session read and revision/ownership/request checks, completion now rechecks workspace-wide persistence readiness synchronously immediately before `markUnsaved()`. There is no asynchronous gap between this final check and publishing the completed snapshot. The production-path regression delays completion's target read, injects a failed outcome save for another reflection, verifies that no completion write or lifecycle transition occurs, retries that exact outcome, and then completes the target successfully.

### R02 - Historical evaluation presentation

The completed-review UI resolves questionnaire wording and scale labels using each evaluation's recorded questionnaire identity and version. The version regression covers `analytics_review` 1.0.0 and 1.1.0 and verifies historical status, response content, comment wording, and timestamps remain unchanged.

### R03 - Targeted acceptance evidence

The production-path tests cover the latest applied annotation and retained uncertainty, rejection with a nonblank general comment without duplicating a rejection explanation, ownership loss and stale revision during asynchronous completion, safe completion while another reflection has an active mocked generation request, and completed-workspace export and restore.

Browser verification used two newly imported synthetic reflections with a mocked `/api/g1.1/analytics` response (`synthetic-browser-mock`):

- On the first reflection, an unfinished evaluation comment remained present after choosing Stay in the navigation guard; explicit discard then allowed navigation.
- A classification correction to `out_of_scope` opened the correction-destination dialog during finalization. Stay preserved the draft; reopening the decision and choosing Apply persisted the correction before confirmation. The completed snapshot showed revision 5 and one correction-history entry.
- On the second reflection, a draft change to `out_of_scope` was explicitly discarded during finalization. The saved completion retained the original `in_scope` classification and zero correction-history entries.
- This browser pass exposed that the finalization buttons were disabled whenever a correction draft existed, preventing the required destination dialog from opening. The draft-only disabling was removed; persistence, ownership, busy, and duplicate-finalization guards remain. The Apply, Discard, and Stay paths were then exercised successfully.

The full frontend suite passed with 309 tests and the production build passed after these corrections. Vite continues to emit the pre-existing non-failing large-chunk warning. These checks used synthetic reflections and mocked responses only; no real research data or real-provider calls were used.

## Deviations, limitations, and unresolved items

- WP6 changed no approved requirement or research contract; WP7 work had not started at the time of this implementation.
- WP6 browser verification used mocked analytics only; the later WP7 real-provider smoke test is documented separately.
- The Vite bundle-size warning remains as noted above.
- WP6 acceptance is recorded above; its historical verification evidence does not itself constitute integrated M6 acceptance.

No real research data were used.
