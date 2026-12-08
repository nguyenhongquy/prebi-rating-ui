# M9-WP3 feedback letter configuration

## Status

This is an implementation candidate for independent Gate B review, not
acceptance or production PDF integration. The authorized starting point was
`14af9ff3bdb625ea7a8a1601a4c4c6f4dfd1bfed` on `m5-uat-improvements`;
requirements are recorded in [the approved handoff](https://github.com/nguyenhongquy/prebi-rating-ui/issues/44#issuecomment-7516500490).
ResearchSession remains at v1.4.0; the M9 feasibility branch was not merged.
The result is the local commit adding this report; `git log --diff-filter=A
--format=%H -- docs/M9_WP3_CONFIGURATION.md` identifies its exact hash.

Changed files: `src/feedbackLetterConfiguration.ts`, `src/researchContracts.ts`,
`src/g11Workspace.ts`, `src/G11Workbench.tsx`,
`schemas/g1.1/workspace-export-1.5.0.schema.json`,
`tests/g11Workspace.test.mjs`, `tests/researchContracts.test.mjs`,
`tests/run.mjs`, `tests/wp4.test.mjs`, `tests/wp7.browser.test.mjs`,
`TECHNICAL_DESIGN_M4.md`, and this report. Historical workspace fixtures remain
historical; only assertions for newly produced exports were advanced to v1.5.
No known approved-scope deviation is claimed.

## Contract and persistence

WorkspaceExport v1.5.0 requires `letter_configuration`. The plain-text model
contains title, salutation, introduction, reflection heading, the M8 category
keys `strengths`, `weaknesses`, `suggestions`, closing and signature. Default
German text is supplied by `defaultFeedbackLetterConfiguration()`. Empty
optional fields remain empty, not replaced with defaults. Required headings
are nonblank and limited to 120 Unicode code points; salutation,
introduction, closing and signature are limited to 200, 2000, 1000 and 500,
respectively. Unsupported control characters, HTML-like tags, unknown fields
and nonstrings are rejected. The fixed AI disclosure, institutional assets,
layout and annotations are not editable fields.

Source workspace exports v1.0–v1.4 are validated against their original
schemas, then sessions are migrated using the existing v1.4 research migration
and only the letter configuration is defaulted. v1.5 requires valid
configuration and is not repaired on import. Unknown versions fail. Migration
is idempotent and preserves historical research semantics, including existing
legacy-final-history handling. Historical schemas and fixtures remain intact.

The IndexedDB workspace metadata gains current configuration and the
configuration snapshot from the last recorded export. Existing metadata with
no configuration receives defaults; a present invalid configuration fails
closed. Missing historical export snapshot is unknown and triggers the export
reminder. Get/save/reset validate and return isolated copies. Saves require
editing ownership and durably complete before success. They do not create
research events or edit sessions. Metadata read-modify-write operations are
guarded against overlap; ownership is rechecked before writes and an in-flight
metadata transaction settles before the editing lock is released.

Normal and emergency exports read durable configuration; an unsuccessful save
does not enter an export. Recording export A after configuration B has been
saved records A, leaving the reminder active for B. Restore validates first,
compares identity, sessions and configuration, and replaces sessions and
metadata atomically. An identical restore leaves metadata untouched.
Configuration-only differences require confirmation for an existing customized
workspace, including one with no sessions. Restoring an old export into such a
workspace also requires confirmation.

## Acceptance evidence

All tests use synthetic data, with no provider calls. Evidence references test
titles in `tests/g11Workspace.test.mjs` (WS) and
`tests/researchContracts.test.mjs` (RC).

| AC | Evidence |
| --- | --- |
| 01 | WS `stored historical metadata migrates defaults...`; RC `WP3 migrates each historical workspace...`; WS new-workspace configuration test. |
| 02 | WS `configuration save, reset, export and restore preserve mixed research sessions` changes all fields including empty salutation. |
| 03 | Strict configuration schema/runtime shape; fixed disclosure constant and unknown-field rejection in RC `WP3 schema and runtime agree...`. Rendering remains deferred. |
| 04 | RC `WP3 schema and runtime agree...` exercises Unicode lengths, blank/missing fields, control characters, markup, nonstrings and unknown fields. |
| 05 | WS `letter configuration saves durably...` saves, releases and reacquires the lock, then checks the durable value and copy isolation. |
| 06 | Same WS test rejects save after release; generation-lease write is also rejected. |
| 07 | Same WS test injects write failures for save/reset and verifies emergency export retains the durable configuration; RC rejects invalid values. |
| 08 | Same WS test verifies exact defaults after explicit reset. |
| 09 | RC tests source schemas 1.0–1.4, rejects unexpected historical fields, and checks migration idempotence; existing historical-session tests retain research migration checks. |
| 10 | WS mixed-session test exports and restores a customized configuration and compares every research session. |
| 11 | WS empty-customized and populated-workspace tests require confirmation for configuration-only changes; rejection and injected replacement failure preserve metadata. Identical restore preserves metadata. |
| 12 | WS `letter configuration saves durably...` records export A after saving B and checks the reminder stays active; the UI uses the same predicate. |
| 13 | WS delayed-read overlap test covers initialize, select, import, restore, reset and record-export exclusion and ownership loss; delayed-write test verifies lock handover waits for commit. |
| 14 | WS mixed-session test compares all ten synthetic WP7 research sessions through configuration save, reset, export and restore. |
| 15 | The sequential commands and results below; this document specifies migration and known limitations. |
| 16 | Independent review and explicit Gate B remain pending. |

## Executed verification

Commands were run sequentially because the existing test runner uses shared
temporary schema paths:

| Command | Result |
| --- | --- |
| `node tests/run.mjs --letter-configuration` | 161 passed |
| `npm test` | 512 passed |
| `npm run test:wp3` | 11 passed |
| `npm run test:wp4` | 36 passed |
| `npm run test:cr01` | 288 passed |
| `npm run test:wp6-browser` | 29 passed |
| `npm run test:wp7` | 2 passed |
| `npm run test:wp7-browser` | 19 passed |
| `PREBI_G1_BACKEND_PATH=../prebi-g1-backend node tests/m7_wp7/run_cross_repo.mjs` | 4 passed against backend `52b9a55704a9f9219ab262f99f92012093c9d80f` |
| `npm run build` | Passed; existing Vite chunk-size warning |
| `git diff --check` | Passed |

## Limitations

WP4 owns the broader coherent-export snapshot/completeness audit and unrelated
removal detection; this change tracks the exported configuration and existing
session revisions only. No configuration editor, renderer, ZIP integration,
research methodology, backend or dependencies were added. WP1 DR01–08, WP2
F01–03 and M8 provisional obligations remain; notably the human lecturer
walkthrough, representative accessibility review, and institutional asset
approval are not completed here. These synthetic tests do not establish
usability, empirical effectiveness, semantic anonymization or production
readiness.
