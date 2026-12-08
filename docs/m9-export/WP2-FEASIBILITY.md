# M9-WP2 batch PDF export feasibility

## Status and scope

This report records the isolated feasibility implementation authorized by the
Gate A handoff in [issue #30](https://github.com/nguyenhongquy/prebi-rating-ui/issues/30).
The dedicated `m9-export-feasibility` branch started at
`5ad38b944071d1e9d8c7834ab86b2b05888c34f1`. The harness uses synthetic
identities and feedback only. It does not import a real mapping file, call a
backend, persist exports, or integrate with production.

The investigation demonstrates browser-local individual PDF generation,
selected-approved and all-approved ZIP batches, deterministic names,
sequential processing, and recovery from PDF and ZIP failures. **This is not
Gate B acceptance or production adoption.** The renderer and policy limitations
recorded in [the WP1 report](./FEASIBILITY.md) remain open.

## Implementation evidence

- M5-shaped identities are validated as UUID v4 plus labels matching `R` and
  at least three digits. Synthetic mapping rows contain `bundle_id`,
  `reflection_id`, `reflection_label`, and `original_filename`; no real CSV is
  loaded and the original filename is not used in an archive name.
- Student-facing filenames are derived once from the complete workspace
  identity set, independent of selection or order. The first two synthetic
  records intentionally share label `R007` and UUID prefixes; the resolver
  extends both prefixes only as far as needed to avoid collisions.
- Each run clones and freezes its selected letters and filenames before
  generation. A browser check changed workspace size during a one-item run;
  the original frozen item still completed.
- PDF generation runs sequentially. A partial batch retains successful PDFs;
  retry regenerates failed items only. An injected ZIP failure produced no
  download link; ZIP-only retry reused the generated PDFs. The all-failed path
  does not create an empty archive. The archive link is hidden while an
  operation is active, preventing a stale partial ZIP from being downloaded
  during retry.
- [JSZip](https://stuk.github.io/jszip/) `3.10.2` creates client-side `STORE`
  archives (no compression). Its package metadata declares
  `(MIT OR GPL-3.0-or-later)`; dependency license approval remains an adoption
  decision.
- Generated PDF Blobs and ZIPs remain in browser memory. Reload recovery,
  persistent export state, backend storage, automated distribution, and
  production data handling are not implemented.

## Actual browser artifacts

The following archives were generated in the local development browser from
the synthetic workspace. The 10-item fixture has nine approved items and one
unapproved item. All entries passed ZIP CRC checks and were extracted as
PDF-named, flat files with `%PDF-` headers and PDF EOF markers. The focused ZIP
test separately verifies byte-for-byte preservation from input PDF Blobs to
extracted entries.

| Scenario | Archive | Entries | Bytes | SHA-256 |
| --- | --- | ---: | ---: | --- |
| Selected approved | [ZIP](./examples/wp2/m9-wp2-selected-complete.zip) | 2 | 1,865,316 | `2d199f0135ac7e5529d325f91b1eefa0e8163a048a8e0663241da019556e4df2` |
| One successful item after injected PDF failure | [ZIP](./examples/wp2/m9-wp2-selected-partial.zip) | 1 | 929,150 | `e97ebeef1fde8a2c2d07501a7fcb74609b4cd4cb9efdf4378a7f8146a53e5fc8` |
| Failed-item retry; successful PDF retained | [ZIP](./examples/wp2/m9-wp2-selected-retry-complete.zip) | 2 | 1,865,316 | `4c1fc7decec9fb130073239d758941c4b44f2095489fe70f90e77d2f12447cfb` |
| ZIP-only retry after injected assembly failure | [ZIP](./examples/wp2/m9-wp2-zip-retry-complete.zip) | 2 | 1,865,316 | `71051abd1c8447dc0337ef32a6a8d86ec1ae0a3a1720ad6ef91f50d76dfd6a6b` |
| All approved items | [ZIP](./examples/wp2/m9-wp2-all-approved-complete.zip) | 9 | 8,434,056 | `ec259a8869356b61a5237a08c92f7c82e366c0fdbc09265ce56557439bf372ba` |

A PDF extracted from the all-approved archive was opened in Chromium and
visually checked: its one-page layout displayed the header, title, body
sections, closing, and footer. This is a spot check, not a full renderer,
print, accessibility, or cross-viewer validation.

## Browser measurements

Measurements are single local Chromium runs and are not performance guarantees.
The actual 9-item all-approved batch generated PDFs sequentially in 7,263 ms,
assembled the ZIP in 125 ms, and took 7,401 ms total; the reported
`performance.memory` heap delta was +85.4 MiB. A separate actual one-item batch
took 907 ms for PDF generation and 16 ms for ZIP assembly (924 ms total), with
a +90.3 MiB heap delta.

The binary-only benchmark generated one short WP1 PDF locally, reused that
same Blob for every entry, and measured ZIP assembly only:

| Entries | ZIP assembly | Archive bytes | Reported heap delta |
| ---: | ---: | ---: | ---: |
| 1 | 15.2 ms | 929,150 | +0.0 MiB |
| 10 | 137.9 ms | 9,291,246 | +18.8 MiB |
| 30 | 408.1 ms | 27,873,646 | -54.2 MiB |
| 100 | 1,362.3 ms | 92,912,046 | +123.6 MiB |

`performance.memory` is a non-standard, before/after used-heap measure, not
peak memory; garbage collection makes these deltas noisy (including a negative
sample). STORE archives grow approximately with their PDF payloads. Actual
30- and 100-PDF render batches were not run: the 9-item render already showed
substantial heap change, while the 100-entry binary-only archive was about
92.9 MB. This stopping decision is precautionary, not a measured browser
capacity limit. Larger real batches need dedicated peak-memory and
responsiveness testing.

## Verification and coverage

| Requirement | Evidence |
| --- | --- |
| Individual, selected-approved, all-approved behavior | Snapshot/controller tests; browser verified one-item and 9-item exports, including eligibility exclusion. |
| Stable names, M5 identity shape, collision handling | Focused filename tests cover malformed IDs/labels, same-label collisions, order independence, and full-prefix collision resolution. |
| Frozen batch contents and workspace-independent names | Deep-copy/freeze tests and browser workspace-size change during an active run. |
| Sequential generation, visible progress, and partial success | Controller tests and browser failure injection; partial archive contains only the successful PDF. |
| Failed-item retry and ZIP-only retry | Tests verify generated-PDF reuse and failed-only regeneration; browser generated retry archives for both paths. |
| ZIP content and safety | Tests compare PDF bytes after extraction and reject empty, duplicate, unsafe-name, and non-PDF entries; saved examples passed CRC and PDF-marker checks. |
| Build and full suite | `npm run build` passed; `npm test` passed with **138 tests**; `git diff --check` passed. The build retains the existing Vite chunk-size warning (518.47 kB / 153.03 kB gzip). |

The dependency installation reported two audit findings and an optional
`fsevents` install-script approval warning. No install script was approved;
the audit findings have not been independently triaged.

## Remaining constraints

This WP2 investigation does not resolve WP1's exact segment linking,
PDF-text-extraction fidelity, provisional annotation presentation,
continuation context, grayscale/accessibility, or institutional-asset approval
questions. It also does not establish a safe production batch-size ceiling,
peak-memory behavior, reload recovery, or usability on other browsers and
devices. Human review and Gate B remain pending; do not activate WP2 or infer
production readiness from these synthetic artifacts.
