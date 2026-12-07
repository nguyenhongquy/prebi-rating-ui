# M9-WP1 browser PDF feasibility

## Result

CR-01 was implemented and exercised on the M9 feasibility branch from baseline
`c2e4d6185a672f5a0df2896b2c9125a1884efcc3` (the prototype baseline recorded by
draft PR #31). This remains a synthetic-data browser prototype, not a production
export or an approved annotation policy.

The amendment demonstrates ordered reflection text, visible segment identifiers,
qualitative feedback, category/confidence/scope markers, paragraph-level internal
references, multi-page layout, and printed page counters. The direct
segment-level-link criterion is only partially met: a reference resolves to the
start of the paragraph containing the segment, not to the exact inline segment.
That limitation and the marker convention require review before any production
decision.

## Prototype behavior

- The existing feedback-only fixtures remain supported. The `annotated` fixture
  combines synthetic SW/UA/HA feedback, multi-label and confidence states,
  unclassified and scope states, multiple references, an unreferenced item, and
  a long reflection paragraph spanning pages.
- Reflection text is rendered in source order without rewriting its content.
  Display-only sequential segment labels and annotation markers are added; no
  student or research identifiers are introduced.
- A single confirmed category receives a pale category background. Multi-label
  segments instead show all category markers with confidence suffixes and no
  prioritized background. This is a feasibility convention, not a final
  annotation policy.
- A compact legend explains category, confidence, and scope markers. Feedback
  references are validated against the reflection before PDF generation.
- Internal PDF destinations are generated document-only paragraph anchors. They
  do not encode source-system identifiers. React-PDF did not register IDs on
  nested inline text, so each segment reference is mapped to its containing
  paragraph anchor. The long segment's reference was manually activated from
  page 5 and navigated to page 1, where the paragraph begins. Other segments in
  that paragraph likewise resolve to its beginning; visible segment labels help
  locate the exact segment. This is a documented partial result, not exact
  segment-level linking.
- Printed `current / total` page counters are present on every page, implemented
  with React-PDF's dynamic text render callback. Generated PDFs omit author
  metadata and contain no external URI actions.
- The fixed disclosure remains on every page:
  “Diese Rückmeldung wurde KI-gestützt erstellt und von einer Lehrperson zur
  Weitergabe freigegeben.”

## Generated browser PDFs

All four PDFs below were generated from the running browser harness and the
resulting browser Blobs were archived as the example deliverables. They are
synthetic examples, not student data.

| Fixture | File | Pages | Size (bytes) | Generation time |
| --- | --- | ---: | ---: | ---: |
| Short | [m9-wp1-short.pdf](examples/m9-wp1-short.pdf) | 1 | 928,984 | 0.68 s |
| Long | [m9-wp1-long.pdf](examples/m9-wp1-long.pdf) | 2 | 936,022 | 0.62 s |
| Edge | [m9-wp1-edge.pdf](examples/m9-wp1-edge.pdf) | 1 | 930,134 | 0.53 s |
| Annotated | [m9-wp1-annotated.pdf](examples/m9-wp1-annotated.pdf) | 6 | 952,360 | 0.56 s |

Generation time is a single browser run measured around PDF generation; it is
not a performance benchmark. The four PDFs were visually inspected in
Chromium's PDF viewer. Short and edge examples fit one page with the repeated
header/disclosure and page counter; the long and annotated examples continue
across pages without observed clipping or overlap. The annotated example's
internal paragraph link was manually clicked and its page destination verified.
Text remained selectable and extractable.

## PDF and browser verification

PDF structure was checked with PDFKit. The generated examples use A4 pages and
embed three Figtree font subsets (Regular, SemiBold, Bold). The annotated
example contains six internal GoTo link actions and zero URI actions. Printed
page counters were checked on every page; extracted text confirms the repeated
long-fixture phrase appears 80 times. The annotated long paragraph remains
selectable across page boundaries.

Browser environment: macOS, Chromium `150.0.7871.250` / Electron `43.8.13`;
React-PDF `4.9.2`. The temporary archive receiver was loopback-only and was not
added to the repository.

### Comparison with the original prototype

The original report's single-run baseline and this amended single-run result are
shown for the shared fixtures. The browser/Electron patch versions differ
(`43.8.9` baseline versus `43.8.13` amended), and these measurements are not
controlled benchmarks; small timing differences should not be interpreted as
performance gains.

| Fixture | Baseline size / time | Amended size / time | Amended minus baseline size |
| --- | --- | --- | ---: |
| Short | 928,912 bytes / 0.74 s | 928,984 bytes / 0.68 s | +72 bytes |
| Long | 935,769 bytes / 0.70 s | 936,022 bytes / 0.62 s | +253 bytes |
| Edge | 930,076 bytes / 0.64 s | 930,134 bytes / 0.53 s | +58 bytes |

The annotated case is new and has no baseline comparison. Single-run
`performance.memory` heap deltas (MiB), which are nonstandard and are neither
peak nor total memory measurements, were:

| Fixture | Baseline delta | Amended delta |
| --- | ---: | ---: |
| Short | +162.7 | +162.6 |
| Long | -40.3 | -39.9 |
| Edge | -50.2 | +60.6 |
| Annotated | n/a | +38.4 |

These inconsistent signed deltas are not suitable for a memory claim. A
repeatable peak-memory measurement remains open.

## Dependency and build impact

No dependency or package-manifest changes were made for CR-01. The prototype
continues to use the baseline React-PDF `4.9.2` dependency and the existing
local Figtree assets. No new runtime or build dependency was introduced.

`npm run build` passes and continues to report the existing main-chunk size
warning (518.47 kB; 153.03 kB gzip). The M9 harness remains outside the
production bundle. The amendment does not add a production export path.

## Verification

- `npm test` — 124 passed.
- `npm run build` — passed; existing main-chunk size warning noted above.
- PDFKit inspection — page sizes/counts, text, embedded fonts, page counters,
  internal links, and absence of external URI actions checked.
- Chromium PDF viewer — all four final examples visually inspected; long
  segment reference manually activated and destination confirmed.
- `git diff --check` — passed on the final worktree.

## Feasibility assessment and boundary

The browser can generate selectable, branded, paginated A4 PDFs for the tested
synthetic short, long, edge, and annotated fixtures without adding dependencies.
The existing feedback-only format remains available. The tested implementation
does not establish real-data privacy, accessibility, browser compatibility
beyond this environment, operational performance, final annotation semantics,
or institutional approval.

Exact inline segment destinations remain unresolved because nested inline IDs
are not registered in the generated PDF. The current paragraph-start fallback
is usable for demonstration but does not satisfy precise segment-level linking.
The marker/background convention also needs human approval. These findings
should be independently reviewed before deciding whether to address the gaps or
proceed to a separately authorized next phase.

This work is limited to the approved feasibility amendment. It does not include
WP2, production integration, deployment, push, merge, or issue closure.
