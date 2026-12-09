# M9-WP6 browser-local PDF execution

WP6 adds the bounded execution service consumed by the follow-on lecturer UI.
`createStudentPdfExportSnapshot` flushes pending autosaves and persistence,
requires exact applied/durable session equality, checks current consent,
lecturer ownership, generation and pending recovery, then freezes the approved
presentation, stored letter configuration, revision and filename. It derives
names from all durable workspace reflection identities, including unselected
sessions. The M3 UUID-v4 and M5 `R` label contracts remain authoritative.

`StudentPdfBatchExportController` handles individual, selected-approved and
all-approved work sequentially. It keeps successful PDF Blobs in memory for
failed-only retries, invalidates a prior partial archive at retry start, and
supports ZIP-only retry without rendering again. PDF bytes and student-facing
filenames are validated before archive assembly. Context loss discards held
results and disables retry. Errors exposed in progress are sanitized. No
generated files are written to research persistence.

Under WP7 AC-01, the UI's snapshot guard requires both the session-local
research prerequisite confirmation and the separate local student-disclosure
authorization. External-processing authorization is independent and is not
required for student export. Withdrawal of either required authorization
invalidates held results; granting it again does not restore them.

## Acceptance trace

| Suite | Coverage |
| --- | --- |
| E01 | Exact applied/persisted revisions, approved scope, stored configuration, complete identity set, frozen inputs, consent/ownership/generation/recovery and persistence gates. |
| E02 | M5 label and UUID-v4 contracts, deterministic collision extension across unselected identities, order independence, historical feedback-only approval, invalid modes, empty/ineligible/duplicate selections. |
| E03 | Actual individual and selected/all-approved browser PDFs and ZIPs; verified `%PDF-` binaries, exact archive names and PDF bytes; serialized rendering and one global controller guard. |
| E04 | Partial/all-failed results, failed-only retry, ZIP-only retry, stale archive removal, context invalidation and progress-callback exception cleanup. |
| E05 | Actual production renderer measurements for 1, 2 and 10 PDFs; enforced maximum of 10 and rejection above the limit. |
| E06 | Sanitized errors, no external requests or persistent binaries, unchanged fixture/storage state, invalidated-context result suppression, and focused/full regressions. |

JSZip is pinned to 3.10.2 and emits `STORE` archives containing only verified
PDF entries. The selected MIT notice is retained in
[`licenses/JSZip-LICENSE.markdown`](../licenses/JSZip-LICENSE.markdown).
The baseline audit reported moderate `fast-uri` and high Vite findings; the
post-addition audit reported the same two findings and no new JSZip advisory.
No unrelated upgrades were applied. At the WP6 baseline the execution
service was not yet connected to the lecturer UI. WP7 integration and its
production bundle impact are documented in the WP7 implementation report.

## Measured operating boundary

Chromium 159.0.8154.6, Node 26.13.1; synthetic approved German-first Figtree
fixture; one-page PDFs; no external requests; two timer ticks during the
10-item operation. The final cold individual render took about 283 ms
(including initial renderer/font setup). Two selected PDFs plus ZIP took
16.6 ms; ten all-approved PDFs plus ZIP took 56.6 ms. Individual files were
8,590–8,713 bytes; the ten-entry STORE archive was 88,060 bytes. Chromium
reported 37,300,000 bytes used JavaScript heap against a 3,760,000,000-byte
limit after the run. This is a post-run observation, not peak memory or a
cross-browser capacity guarantee. The enforced maximum is ten PDFs; larger
selections are rejected, never truncated. Batches beyond ten and extended
browser coverage remain unverified.

## RC01 correction and representative batch

The original export context guard remains bound throughout retries; retry
callers cannot replace it. Ownership loss, consent withdrawal and workspace
replacement invalidate and discard held artifacts before retry. Ordinary
selection and configuration changes leave the frozen snapshot intact.

The RC01 synthetic mixed batch uses four expanded three-page WP5 fixtures,
two eleven-page WP5 stress fixtures and four one-page documents. The actual
renderer and ZIP builder completed ten PDFs in 815.4 ms: 803.7 ms rendering
and 4.8 ms ZIP assembly. The STORE archive was 173,856 bytes; 23 timer
callbacks ran. Text order, PDF page bounds and numbering, ZIP filenames and
entry-byte equality were checked. Representative pages were inspected.
Chromium reported a constant 10 MB in sampled `performance.memory` values
(3.76 GB limit); this coarse observation is not a peak-memory measurement.
The ten-document limit remains in place; longer documents, other browsers,
slower devices and true peak memory remain unverified.

## Verification

- Original WP6 `npm run test:m9-wp6`: 8/8 focused tests passed.
- `npm test`: 534/534 passed.
- `npm run test:wp5`: 2/2; `npm run test:wp6`: 3/3; `npm run test:wp7`: 2/2.
- `npm run test:wp6-browser`: 29/29; `npm run test:wp7-browser`: 24/24.
- `npm run build`, `npm ls --all --omit=optional` and `git diff --check` passed.
  Build retains the existing >500 kB chunk warning. The dependency tree has no
  missing required packages; platform-specific optional packages are omitted.
- RC01: focused WP6 12/12, full suite 534/534, WP5 2/2, WP6 3/3, WP7 2/2,
  WP6 browser 29/29 and WP7 browser 24/24 passed; build and diff check passed.
  One intermediate run of the original short-document browser scenario failed
  because its archive was absent; the initial test did not preserve the
  underlying failure. Subsequent instrumented runs passed; the cause remains
  unverified and is a residual reliability concern for independent review.

The original WP6 report recorded hashes for locally retained synthetic files,
but did not attach them. RC01 publishes those files and its own synthetic
evidence separately from the implementation branch. WP7 independent review,
WP8 representative end-to-end verification, inherited audit remediation,
institutional asset authorization and combined Gate B remain outstanding.
