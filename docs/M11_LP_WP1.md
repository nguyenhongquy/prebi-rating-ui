# M11-LP-WP1 — Lecturer-only frontend build

## Authority and scope

Implemented locally under the human Gate A authorization in the current task,
within [frontend issue #72](https://github.com/nguyenhongquy/prebi-rating-ui/issues/72).
The GitHub issue remains open and its page still labels the requirements draft;
this report records the local authorization and does not change issue state.

The approved frontend starting commit was
`e6cca4a1edb26b6970e9ca7f74ae3f5a39f08299`, originally on
`security/frontend-maintenance`. Work was isolated on
`feature/m11-lp-wp1-lecturer-build`. The approved backend compatibility target
was `nguyenhongquy/prebi-g1-backend@e6d6fc3070fdd2abe67f32fbba36bd77dffa71c0`.
No backend worktree was modified.

The accepted M9 Gate B record identifies technical baseline
`3cb058fa8fac274f3569164b5fe73286b203b370` and WP8 start
`37eab285c71ca47e5e7c862411a743b85a95d3b0`; `8b154421f6c2cb125b31189c4b87a20a046c8b96`
is the M9 handover documentation commit. The approved M10 integration commit
`ee8fa7d71792d8a818a4ad2e300ca739a5a1d6f2` is an ancestor of the frontend
starting commit. Security maintenance commits `a2e762cbb6eca44ff9ce01d010dd6b95eab86f69`
and `e6cca4a1edb26b6970e9ca7f74ae3f5a39f08299` are also in that frontend
lineage. They pin `fast-uri` to 3.1.9 and Vite to `^8.4.3`; package-lock
changes were not needed for WP1.

The pinned backend source exposes `/api/g1.1/analytics`,
`/api/g1.1/feedback`, and `/api/v2/feedback`, with backend provenance in
`X-PReBi-Backend-Commit`. Existing frontend clients use the established
analytics and v2 feedback paths and validate backend provenance. Backend #23
remains open; its current security record does not authorize or establish a
combined accepted FE/BE release pair. Source contract compatibility was
inspected, but deployment compatibility and production routing remain
unqualified.

## Implementation

- Added `lecturer.html`, `src/lecturerMain.tsx`, and `vite.lecturer.config.ts`
  for an independent `npm run build:lecturer-pilot` artifact at
  `dist-lecturer-pilot/`.
- The lecturer entry defaults to preparation and allows only preparation and
  G1.1 analysis, feedback, and export views. Unknown and excluded workflow
  parameters fail closed to preparation.
- The dedicated build imports the existing `PreparationWorkbench` and
  `G11Workbench`; it does not import the expert, pairwise, standalone G1, or
  synthetic lecturer workbenches. Vite resolves their shared shell import to
  a lecturer-only shell, so expert navigation strings/modules are absent from
  the output. Public example assets are not copied.
- Lecturer navigation now exposes preparation, analysis, feedback, and export.
  G1.1 transitions use the existing draft, autosave, and workspace persistence
  guards. Existing expert navigation remains the standard build path.
- Analytics and feedback HTTP 401/403 responses now pause with safe
  reauthentication/access-denied messages. Redirect errors, malformed HTML
  success bodies, and interrupted requests are not accepted as successful
  JSON; generation remains explicit and is not automatically retried.
- The build emits `prebi-build-manifest.json` with the frontend commit,
  `lecturer-pilot` variant, and whether the source worktree was clean. It does
  not alter backend generation provenance.
- No dependencies, research schemas/contracts, questionnaires, prompts,
  pedagogy, or expert workflow behavior were intentionally changed.

## Verification commands and results

Baseline, before code changes:

| Command | Result |
| --- | --- |
| `git status --short` | Clean |
| `git branch --show-current` | `security/frontend-maintenance` |
| `git rev-parse HEAD` | `e6cca4a1edb26b6970e9ca7f74ae3f5a39f08299` |
| `npm test` | 534 passed, 0 failed |
| `npm run build` | Passed; Vite 8.4.3 production build |
| `npm audit --json` | 0 vulnerabilities; 137 total dependency records |

Post-change verification:

| Command | Result |
| --- | --- |
| `npm test` | 541 passed, 0 failed, 0 skipped |
| `npm run build` | Passed; standard expert build retained its existing large-chunk warning |
| `npm run build:lecturer-pilot` | Passed; TypeScript check, dedicated build, and static bundle test |
| `npm run test:lecturer-pilot` | Passed; dedicated build, bundle test, and browser route/navigation smoke |
| `npm run test:lecturer-build` | 1 passed; manifest and emitted bundle/module/route isolation |
| `npm run test:wp7` | 2 passed |
| `npm run test:wp7-browser` | 24 passed, including IndexedDB restore/export, durable review, multi-tab lock, and recovery |
| `npm run test:m9-wp7` | 18 passed, including synthetic export, PDF/ZIP, consent, and safe navigation browser cases |
| `npm audit --json` | 0 vulnerabilities; 137 total dependency records |
| `git diff --check` | Passed |

The lecturer build excludes `examples/` and the excluded workbench modules from
its output; direct pairwise/review URLs were exercised in the built browser
smoke test and resolved to preparation. The browser navigation smoke made no
API calls. API tests use synthetic 401/403 HTML bodies and unexpected HTML
success bodies; each request dispatched once and failed closed.

## FE-AC evidence and disposition

| Criterion | Evidence | Disposition |
| --- | --- | --- |
| FE-AC01 | M9 accepted records, exact frontend lineage, backend target endpoint paths/provenance, and current #23 status were reviewed and recorded above. | **Partial:** contract sources match; no accepted combined FE/BE deployment pair is asserted, and #23 remains open. |
| FE-AC02 | `npm run build` and `npm run build:lecturer-pilot` both pass. | Pass |
| FE-AC03 | Full frontend suite: 541/541; standard expert production build passes. | Pass |
| FE-AC04 | Dedicated entry allowlist tests, built-output module/route scan, and built browser direct-route checks. | Pass |
| FE-AC05 | Existing synthetic preparation, analytics/feedback generation, review, and export domain/browser regressions pass; WP7 browser export journey passes. | **Partial:** a single combined browser transaction from PDF preparation through mocked analytics and feedback generation to final export was not run. No provider was called. |
| FE-AC06 | API tests simulate 401, 403, HTML login/error responses; errors pause, leak no body, and dispatch once. Existing timeout/transport regressions preserve uncertain outcomes without retry. | Pass for synthetic client behavior; real IAP expiry was not exercised. |
| FE-AC07 | Full persistence regressions and 24 actual-browser WP7 checks cover IndexedDB, cross-tab lock, export/restore, durable updates, and interrupted/recovery paths. | Pass for existing persistence behavior |
| FE-AC08 | This report records hashes, commands, results, manifest behavior, and remaining risks. | Pass |
| FE-AC09 | No research contract, questionnaire, prompt, or pedagogy files were changed; `package-lock.json` is unchanged. | Pass |

## Limitations and non-authorizations

- This is a frontend artifact only. The output requires WP2 same-origin static
  hosting/API routing and WP3 IAP/IAM configuration; neither exists by virtue
  of this change. The Vite development proxy is not used in production.
- The production artifact's large PDF worker, React-PDF, and main chunks still
  trigger Vite's size warning. No unrelated code-splitting or dependency work
  was introduced.
- No actual IAP session, backend service, or provider call was made. The
  built-browser test verifies local routing/navigation only; API failure tests
  use synthetic responses.
- AC01 combined release compatibility and AC05 end-to-end synthetic journey
  remain for independent Gate B review/qualification. No real student data was
  used.
- No backend packaging, WP2, WP3/cloud/IAP configuration, WP4 qualification,
  push, merge, issue closure, deployment, or artifact publication was
  performed.

This record is implementation evidence, not Gate B acceptance or deployment
readiness.
