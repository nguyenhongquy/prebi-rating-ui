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
No unrelated upgrades were applied. Because WP7 has not yet connected the
execution service to its lecturer UI, the production build does not yet include
the JSZip module in an application chunk; UI bundle impact must be remeasured
when that authorized integration occurs.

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

## Verification

- `npm run test:m9-wp6`: 8/8 focused tests passed.
- `npm test`: 534/534 passed.
- `npm run test:wp5`: 2/2; `npm run test:wp6`: 3/3; `npm run test:wp7`: 2/2.
- `npm run test:wp6-browser`: 29/29; `npm run test:wp7-browser`: 24/24.
- `npm run build`, `npm ls --all --omit=optional` and `git diff --check` passed.
  Build retains the existing >500 kB chunk warning. The dependency tree has no
  missing required packages; platform-specific optional packages are omitted.

Focused reproductions and actual PDF/ZIP evidence are attached to the WP6
implementation report. WP7 UI integration, WP8 representative end-to-end
verification, inherited audit remediation, institutional asset authorization,
independent review and combined Gate B remain outstanding.
