# M6 WP5 Implementation Report

## Baseline and implementation commit

- Repository: `nguyenhongquy/prebi-rating-ui`
- Branch: `copilot/g11-implement-multi-session-persistence`
- Accepted WP4 baseline: `177726edbb7c50e56aafa54e29d420fdbe49737d`
- WP5 implementation commit: `0d75dfbc858db893309d3ddf2080a3d7557e334a`
- Requirements: [issue #24](https://github.com/nguyenhongquy/prebi-rating-ui/issues/24), with parent requirements in [issue #14](https://github.com/nguyenhongquy/prebi-rating-ui/issues/14)

## Implementation and requirement mapping

| Requirement area | Implementation |
| --- | --- |
| Review original and working analytics; preserve exact text and provenance | [`AnalyticsReviewPanel.tsx`](../src/AnalyticsReviewPanel.tsx) shows read-only original and editable working views, segment text and offsets, classifications, uncertainty, source attribution, metadata, and history. |
| Revision-bound correction drafts and guarded domain transitions | [`analyticsReviewDraft.ts`](../src/analyticsReviewDraft.ts) keeps one ephemeral session/revision-bound draft and applies classification, split, and merge operations through the existing guarded correction APIs. |
| Workspace, navigation, persistence, and generation integration | [`G11Workbench.tsx`](../src/G11Workbench.tsx) and [`AppShell.tsx`](../src/AppShell.tsx) guard draft exits and workspace operations, use workspace-wide save readiness, persist applied changes through the existing autosaver, and warn on unload. |
| Responsive and accessible presentation | [`G11Workbench.css`](../src/G11Workbench.css) adds responsive review, editor, history, and draft-dialog styles. |
| Domain, Unicode, history, and stale-draft regression coverage | [`analyticsReviewDraft.test.mjs`](../tests/analyticsReviewDraft.test.mjs) exercises guarded corrections, no-op behavior, stale/cross-session rejection, grapheme-safe splitting, and deduplicated split/merge history. |
| Persistence, reload, and export integration | [`g11Workspace.test.mjs`](../tests/g11Workspace.test.mjs) verifies applied corrections survive autosave, reload, and export while drafts are excluded. |
| Safe coexistence with active generation | [`analyticsGeneration.test.mjs`](../tests/analyticsGeneration.test.mjs) runs an applied correction on another reflection while a generation request is suspended, then verifies generation proceeds in order after the correction is durable. |
| Test compilation and registration | [`run.mjs`](../tests/run.mjs) compiles the new draft module and registers the focused test file. |

The implementation adds no research schema, backend contract, or provider integration. Drafts remain component state and are never included in workspace snapshots or exports. Applied corrections preserve the original analytics and use the authoritative domain transitions. Split positions are selected and revalidated against grapheme boundaries; merge requires explicit acknowledgement after reviewing both source classifications.

## Verification

### Automated tests

- Command: `npm test`
- Result: **284 tests passed, 0 failed.**
- Coverage includes existing WP3/WP4 regressions and WP5 production-path domain, workspace persistence, export, and generation integration tests. The concurrent-generation case uses a suspended synthetic request and verifies the other reflection's correction is saved before the queue advances.

### Production build

- Command: `npm run build`
- Result: **Passed** (`tsc --noEmit` and Vite production build; 2,025 modules transformed).
- Vite emitted a non-fatal advisory that some generated chunks exceed 500 kB. No build error resulted.

### Synthetic browser verification

The workbench was exercised at a fresh local origin (`127.0.0.1:5176`) with synthetic reflections and a mocked analytics response. Browser checks covered:

- Original/working review views and read-only original analytics.
- Classification correction and persistence, Unicode grapheme-safe split previews, history lineage, and explicit merge-conflict acknowledgement.
- Draft navigation protection and a native before-unload confirmation when navigating with an unapplied draft.
- Existing preparation and G1 workflows.

The prior test draft was discarded and its local server was stopped. Browser generation responses were mocked; no real-provider request was made.

## Independent review correction round 1 (R01–R09)

- Correction baseline: `fdef2f875911a00d80631d529e7277da202c5957`
- Correction implementation commit: `a3e5db66e7968e583f7eb560980bfd9e96000b6f`
- Requirements remain [WP5 issue #24](https://github.com/nguyenhongquy/prebi-rating-ui/issues/24) and parent [M6 issue #14](https://github.com/nguyenhongquy/prebi-rating-ui/issues/14).
- Changed implementation and test files: [`AnalyticsReviewPanel.tsx`](../src/AnalyticsReviewPanel.tsx), [`G11Workbench.css`](../src/G11Workbench.css), [`G11Workbench.tsx`](../src/G11Workbench.tsx), [`analyticsCorrectionDomain.ts`](../src/analyticsCorrectionDomain.ts), [`analyticsReviewDraft.ts`](../src/analyticsReviewDraft.ts), [`g11Workspace.ts`](../src/g11Workspace.ts), [`analyticsReviewDraft.test.mjs`](../tests/analyticsReviewDraft.test.mjs), and [`g11Workspace.test.mjs`](../tests/g11Workspace.test.mjs).

| Finding | Correction |
| --- | --- |
| R01 | Removed rationale from the transient correction draft and editor. Historical rationales remain visible from authoritative history events. |
| R02 | Merge drafts now detect differences in scope, confidence, scope and label explanations, boundary uncertainty, label membership, and label confidence. Conflicts start unresolved, must be resolved individually, and do not silently union labels. |
| R03 | Emergency export bypasses the draft-exit dialog, exports latest applied snapshots, and leaves the transient draft unchanged and excluded. A workspace production-path regression and a browser failure/export scenario cover a failed nonselected snapshot while a draft is open. |
| R04 | Splitting is unavailable with no internal grapheme boundary or without `Intl.Segmenter`; draft validation rejects both endpoints. Boundary choices now use short contextual labels while exact split previews remain separate. Tests cover CRLF, repeated whitespace, combining marks, surrogate pairs, multi-code-point emoji, and long segments. |
| R05 | Before/after history snapshots display full classifications, explanations, boundary uncertainty, affected identities, historical rationale, and deduplicated lineage. |
| R06 | Removing labels or changing confidence now emits a visible status message when an existing explanation is cleared. Existing domain constraints and semantic no-op behavior remain authoritative. |
| R07 | Merge UI displays each source text with preserved whitespace and an exact concatenated preview derived from stored segment text. |
| R08 | Correction application now holds a workspace operation guard across asynchronous reads, revalidates ownership, selection, persistence, active-request context, and latest revision immediately before applying, and blocks duplicate Apply actions. Deterministic production-path tests cover ownership loss during a delayed read, duplicate Apply, and conflicting selection/import. |
| R09 | Refreshes use a latest-request guard plus a selection version, preventing obsolete asynchronous completions from replacing the current selection. A deliberately reversed completion-order test covers the production guard. |

### Correction-round verification

- `npm test` — **291 passed, 0 failed** (includes existing WP3/WP4 regressions and WP5 correction regressions).
- `npm run build` — **passed** (`tsc --noEmit`; Vite transformed 2,025 modules). The existing non-fatal advisory for generated chunks over 500 kB remains.
- `git diff --check` — passed.

### Synthetic browser evidence

The local G1.1 browser scenario used the preloaded synthetic WP5 session and the repository's synthetic 20-reflection bundle. No real-provider call was made.

- A controlled, one-shot `IDBObjectStore.prototype.put` failure targeted one session write. Before explicit retry, IndexedDB retained revision 7 while the latest applied revision 8 remained available in memory. The explicit exact-save retry persisted revision 8 and its corrected scope; no generation request was sent.
- A mocked HTTP 503 response was used for a synthetic batch item. While that request was active, the browser selected a different reflection and opened a correction draft. A one-shot failure on the batch outcome write produced a workspace-wide failed state for the nonselected reflection. Emergency export completed while the draft remained open and unchanged. After the exact outcome save retry, explicit queue resume completed 1/1 with **zero additional dispatches**.
- Keyboard checks activated classification, split, and merge actions and Apply with Enter; split-boundary selection used keyboard type-ahead. Tab/Shift+Tab remained within the draft-exit dialog, and closing it restored focus to the initiating export button.
- Explanation-removal notices were verified for confidence changes and label removal. Exact merge preview matched the concatenated source texts.
- At a 390 px viewport, the G1.1 workbench had no horizontal document overflow after correcting a long session-select/heading layout issue; the desktop viewport also fit. Segment text uses wrapping styles, and long-segment cases are covered by automated Unicode/domain tests.
- Preparation loaded successfully. The existing G1 workflow rendered and enabled generation only after synthetic text, consent, and segmentation acknowledgement; the generate action was not invoked.

The imported fixture sessions and the additional 15,000-code-point reflection remain only in the local browser's IndexedDB as synthetic test data. No research data, schema, backend contract, or provider integration was changed.

## Independent review correction round 2 (R10–R11)

- Correction baseline: `cc5c1457dd582b7de6e9e05a213e941d7d2bb93b`
- Correction implementation commit: `00ce42d5c0319f73f7b8bc196396309767669763`
- Requirements remain [WP5 issue #24](https://github.com/nguyenhongquy/prebi-rating-ui/issues/24) and parent [M6 issue #14](https://github.com/nguyenhongquy/prebi-rating-ui/issues/14).
- Changed implementation and test files: [`G11Workbench.tsx`](../src/G11Workbench.tsx), [`g11Workspace.ts`](../src/g11Workspace.ts), [`AnalyticsReviewPanel.tsx`](../src/AnalyticsReviewPanel.tsx), [`analyticsCorrectionDomain.ts`](../src/analyticsCorrectionDomain.ts), [`analyticsReviewDraft.ts`](../src/analyticsReviewDraft.ts), [`g11Workspace.test.mjs`](../tests/g11Workspace.test.mjs), [`analyticsCorrectionDomain.test.mjs`](../tests/analyticsCorrectionDomain.test.mjs), and [`analyticsReviewDraft.test.mjs`](../tests/analyticsReviewDraft.test.mjs).

| Finding | Correction |
| --- | --- |
| R10 | Workspace refresh coordination now tracks intended selection separately from the last rendered selection. Explicit selection updates intent before awaiting persistence; generation-triggered background refreshes load that intended session, and obsolete completions cannot overwrite newer refreshes. Failed selection writes roll back to the prior persisted selection, falling back to persisted metadata if rollback itself fails. Drafts remain bound to their original session and base revision. A production-path workspace regression delays B's load, starts a newer background generation refresh, completes the refreshes in reverse order, and verifies B's snapshot remains selected. |
| R11 | Grapheme calculation now creates code-point and boundary arrays once and maps Intl.Segmenter UTF-16 offsets with a single forward scan rather than repeatedly converting string prefixes. Segment cards memoize reusable split data; the same data is passed into draft creation and the editor. Boundary labels and exact previews are separately memoized, so classification-only draft edits do not regenerate them. No Unicode dependency or correction semantics changed. |

### Correction-round verification

- `npm test` — **293 passed, 0 failed**, including the retained WP3/WP4/WP5 suite and new deterministic selection-order and 15,000-code-point tests.
- `npm run build` — **passed** (`tsc --noEmit`; Vite transformed 2,025 modules). The existing non-fatal large-chunk advisory remains.
- `git diff --check` — passed.

### Synthetic browser evidence

- With a mocked HTTP 500 response holding a synthetic generation request for reflection `00000002-0000-4000-8000-000000000002`, the browser switched to the existing synthetic review reflection `90000000-0000-4000-8000-000000000002` while the request was active and opened a correction draft there. After releasing the mocked response, generation paused as expected; the selected session and its snapshot remained correct, and the draft remained open at the same revision. No real provider was contacted.
- A one-shot IndexedDB metadata-write failure during an explicit reflection switch triggered rollback. The rendered selector and stored `selected_session_id` both returned to the original synthetic 15,000-code-point session.
- The actual browser imported and generated analysis for a synthetic reflection containing **15,000 code points** using a mocked successful response. Opening the split editor rendered **14,998 internal grapheme-safe options in 279 ms**; the two exact previews contained 7,500 code points each and concatenated exactly to the source text.

The browser's IndexedDB still contains the prior synthetic fixtures and the additional synthetic 15,000-code-point session. This verification used synthetic text and mocked responses only; no research data, schema, backend contract, or provider integration was changed.

## Deviations, limitations, and acceptance

- No approved requirement was intentionally deferred or changed.
- Browser verification was performed manually against the local synthetic app; it is evidence in addition to, not a replacement for, the automated suite. The responsive layout measurement used the seeded synthetic reflection; the split-editor performance check used a separate 15,000-code-point synthetic reflection.
- The 15,000-code-point editor still presents 14,998 native select options. It rendered in 279 ms in the verification browser, but lower-powered devices and assistive-technology navigation were not separately profiled.
- The Vite chunk-size advisory remains unresolved and is not a WP5 acceptance failure.
- WP5 was accepted at `3a4f7b31349aef7ecef9450af749e78c01eedb00`; [issue #24 is closed](https://github.com/nguyenhongquy/prebi-rating-ui/issues/24#issuecomment-7313286395). Integrated M6 acceptance remains separate.
- **No real research data were used.** All test sessions and browser content were synthetic, and all generation responses were mocked.
