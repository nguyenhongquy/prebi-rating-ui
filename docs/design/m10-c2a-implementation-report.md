# M10-C2a — Implementation report

Authority: M10-C2A-GA-01 (issue #52, comment 7525832202) and the separate
implementation activation supplied for this increment. This report records a
local documentation candidate only. It does not claim independent review,
human Gate B, final Batch C acceptance, application qualification, or
publication.

## Repository, baselines and worktrees

- Repository: `nguyenhongquy/prebi-rating-ui`.
- Documentation baseline: `m3-public-pilot` at
  `802c7c4ad8bad0d34a88fb98638cf509b3dbb372`; verified against the remote
  branch head before creating the implementation branch.
- Implementation branch: `copilot/issue-52-m10-c2a`, created at that exact
  baseline in `prebi-rating-ui-m10-c2a`.
- Application reference: detached worktree `prebi-rating-ui-m10-c2a-app-ref`
  at `0b9b975d1226ff4eeb71c1b98bd7aee8359d4b84` (`m5-uat-improvements`).
- Historical accepted backend reference:
  `52b9a55704a9f9219ab262f99f92012093c9d80f`.
- Observed backend pilot head:
  `76c14a3e90dfb049c8fe851c686108ce6cd6c179`. Neither backend reference
  establishes a newly qualified frontend/backend combination.
- The target branch was absent locally and remotely before creation. The
  documentation and application worktrees were clean at creation.
- The active M9 checkout `prebi-rating-ui-m9-export-feasibility-cr01` was
  inspected read-only and remained at
  `780b9e3dab37f3b3cb1d878417f7e5fe8fc379c9`; it was not edited.

## Implementation scope

The changed files stay within the approved documentation allowlist:

- `docs/user-guide/index.md` and the existing C01–C12 chapters.
- `docs/user-guide/README.md` and `release-manifest.json`.
- `docs/user-guide/scripts/package-guide.mjs`,
  `package-guide.test.mjs`, and `verify-guide-archive.mjs`.
- `docs/design/m10-c2a-content-traceability.md` and this report.

The German guide is versioned `0.2.0-draft`. The manifest preserves
`release_status: draft`, `application_compatibility.status: not_qualified`,
null compatibility commits, and `documentation_acceptance: pending`. A
separate provisional documentation reference records the exact frontend
snapshot and historical accepted backend reference. Package provenance now
requires the C2a traceability and implementation reports to be committed as
well as the guide sources.

C01 now documents the source-backed local G1.1 and preparation URLs and
runtime commands. C09 distinguishes unavailable student PDF/ZIP export and
configuration editing from approved future constraints. C10 documents the
implemented WP3/WP4 workspace export, emergency recovery, eligibility,
limits and replacement behavior. Other chapters retain C01–C12 and update
their draft status. Research neutrality, privacy boundaries, unresolved
annotation conventions, and the exact approved student disclosure are
preserved.

## Verification

Commands are run from `docs/user-guide` unless noted:

| Command/check | Result |
| --- | --- |
| `npm ci` | Passed in `docs/user-guide`; installed the locked dependencies, 4 packages audited, 0 vulnerabilities. |
| `npm test` | Passed: 9 tests, 0 failures, including capture guards, source-bound packaging, and refusal of dirty C2a evidence. |
| `npm run build` | Passed: 14 HTML pages built without starting the PReBi application or capturing screenshots. MyST fetched its book-theme template on the first build. |
| Temporary archive preflight | Passed extraction, manifest, all 12 chapter routes, internal links and anchors, representative search, desktop/narrow layout, and all 5 retained images. This preflight used synthetic build metadata and is not the deliverable archive. |
| `npm run package` | Passed on committed source `55c9c5eaeef65a9709a9ff8a639729d5430cace0`: fresh build, actual ZIP creation, extracted-archive verification, and exact source provenance. The archive is regenerated after this report-only verification update. |
| `npm run verify:archive` | Passed on the generated 0.2.0-draft archive; final archive verification is rerun after this report update. |
| `git diff --check` | Passed. |
| Complete chapter navigation, representative search, internal-link targets and narrow-screen layout | Passed via the temporary archive preflight. At 375px, the main article content fits; the MyST next-chapter footer link on C09 extends about 12px beyond the viewport. The verifier records this existing theme limitation and rejects other content overflow. |
| Screenshot strategy | Deferred: no G1.1 isolation contract was established; existing legacy screenshots were not changed or promoted. |

The first archive preflight exposed a roughly 12px narrow-screen overflow in
the MyST next-chapter footer link on C09. The article body itself fits; the
final verifier permits only this bounded footer overflow and rejects other
content overflow. The rerun passed.

No PReBi application tests or provider/backend calls were run. No real
research data was used. The application behavior section of the traceability
record is based on source and existing-test inspection, not execution.

The archive preflight blocked the observed optional viewing-time origins
`https://cdn.jsdelivr.net` and `https://cdnjs.cloudflare.com`; local
navigation, search and reviewed images still worked. The MyST CLI emitted its
existing experimental `localStorage` and `url.parse()` deprecation warnings;
neither prevented the build.

## Limitations and outstanding checks

- The archive is a local draft artifact, not a publication or offline
  qualification. MyST theme retrieval and optional theme resources may require
  network access, as documented in the maintenance README.
- No live application walkthrough was performed. Human Gate B must still
  follow representative guide instructions against the pinned application,
  inspect draft limitations and privacy wording, and review the archive.
- No independent review has been performed. This implementation stops at the
  reviewable candidate for that review and human Gate B.
- C04 annotation conventions remain unresolved; C09 student PDF/ZIP export
  and a lecturer-facing letter-configuration editor remain unavailable.
- M9 WP5–WP8, CR01/CR02, annotation, upstream qualification, final candidate
  alignment and human acceptance obligations remain outstanding.

No remote push, merge, issue closure, deployment, provider call or external
publication was performed.
