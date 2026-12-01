# M9-WP1 browser PDF feasibility

## Result

WP1 is implemented on the isolated `m9-export-feasibility` branch, based on
`main` at `c320f4626ad74d67a853e8cc46af42f93a628707`. This is a feasibility
prototype only: no production workflow, research contract, persistence,
navigation, or milestone branch was changed.

**Recommendation:** retain `@react-pdf/renderer` as the WP2 candidate. Browser
generation, embedded fonts, text preservation, and multi-page layout worked
with the current stack. This is not production approval: page numbering remains
unresolved, and institutional asset use still needs confirmation. Do not treat
the renderer as accepted for production until those issues are reviewed.

## Prototype and visual reference

The development-only page is `m9-export.html`. It selects the short, long, and
German/Unicode synthetic fixtures and exposes a browser-local
`generateFeedbackPdf(letter): Promise<Blob>` function. The temporary model
contains only a title, salutation, introduction, qualitative sections, closing,
signature, and the fixed disclosure. It has no research-session fields or
production integration.

The design was compared with the legacy
`prebi-backend/.../reports/typst/theme.typ` and `student-report.typ`. The
prototype reuses existing local assets rather than copying the Typst template:
PReBi and PH Ludwigsburg logos, the AP4 onion, and Figtree fonts. It applies the
provisional green/gray palette, A4 portrait layout, and consistent repeated
header/footer. Empty sections are filtered and automatic word hyphenation is
disabled to avoid inserting hyphens into supplied feedback.

Figtree is accompanied by `public/fonts/Figtree/OFL.txt`. No asset licence or
institutional-use approval was found for the logos or AP4 onion; confirm those
rights and the provisional branding before production use.

## Browser and PDF verification

Generated in the integrated Chromium browser (user-agent reports Chrome
150.0.7871.250 / Electron 43.8.9) on the local Vite origin. The application
loaded its assets locally and generated each PDF as a browser Blob. A
loopback-only receiver on `127.0.0.1:5180` was used only to archive those
browser-generated Blobs as repository examples; it is not part of the
prototype, does not render PDFs, and is not committed. The final edge fixture's
download link was also clicked successfully.

| Fixture | Pages | Size | Example |
| --- | ---: | ---: | --- |
| Short | 1 | 928,912 bytes | [m9-wp1-short.pdf](examples/m9-wp1-short.pdf) |
| Long | 2 | 935,769 bytes | [m9-wp1-long.pdf](examples/m9-wp1-long.pdf) |
| German/Unicode edge | 1 | 930,076 bytes | [m9-wp1-edge.pdf](examples/m9-wp1-edge.pdf) |

The short, long, and edge PDFs were opened in the browser PDF viewer. Visual
inspection confirmed the logos, typography, section hierarchy, disclosure,
footer, and page flow; the long sample spans two pages with repeated headers
and footers. PDFKit inspection independently confirmed A4 page bounds, page
counts, extractable text, omission of the whitespace-only section, and German
characters and punctuation (`ä`, `ß`, `„…“`, `–`, `…`, and `café`). Embedded
Figtree Regular, SemiBold, and Bold font files are present in the PDFs.

Long text is not rewritten or summarized. The renderer's default hyphenation
initially inserted line-break hyphens, so the prototype now registers a
no-hyphenation callback; final PDF text extraction found no artificial
hyphenated line breaks.

**Unmet requirement — page numbering:** the final PDF pages have no printed
page numbers. A `@react-pdf/renderer` dynamic-render callback experiment did
not produce page-counter text in the PDF, so that code was removed. This
investigation did not determine whether the cause was usage or a library
limitation. Resolve and verify this before WP1 acceptance or production use.

## Performance and dependency impact

One final browser run per fixture measured:

| Fixture | Generation time | PDF size | Observed `usedJSHeapSize` delta |
| --- | ---: | ---: | ---: |
| Short | 0.74 s | 907.1 KiB | +162.7 MiB |
| Long | 0.70 s | 913.8 KiB | -40.3 MiB |
| Edge | 0.64 s | 908.3 KiB | -50.2 MiB |

These are single-run observations, not benchmarks. The heap field is a
non-standard Chromium metric sampled before/after generation, not peak memory;
negative deltas indicate garbage collection and make it unsuitable for memory
estimates. Results should not be generalized to other devices or browsers.

`@react-pdf/renderer@4.9.2` was added as a direct runtime dependency. The lockfile
adds 55 package entries; existing React 19.3.0, React DOM 19.3.0, TypeScript
6.0.3, Vite 8.3.2, and Vite React plugin 6.1.1 remain unchanged. The production
build contains only `dist/index.html` and emits no M9 harness or PDF-renderer
bundle, because the harness is not a production entry. The existing main
JavaScript chunk is 518.47 kB (153.03 kB gzip), triggering Vite's 500 kB
warning. A future production integration can keep generation behind the
function's dynamic import so the renderer loads on demand.

`npm audit` reports one moderate `fast-uri` and one high `vite` advisory; both
were present in the approved base lockfile and were not introduced or changed
by this work.

## Automated verification

- `npm test` — **122 passed, 0 failed**, including two focused empty-section and
  content-preservation tests.
- `npm run build` — **passed**; Vite reports the 500 kB main-chunk warning noted
  above.
- `git diff --check` — **passed**.
- Browser PDF text, pagination, Unicode, and embedded-font inspection — **passed
  for the stated fixtures**.

## Acceptance assessment

| Criterion | Result |
| --- | --- |
| Dedicated branch and exact base recorded | Met |
| React, TypeScript, Vite, and browser compatibility | Met for the tested stack/browser |
| Browser-local generation and download, without PDF backend | Met; final edge download clicked, all three Blobs generated locally |
| No external processing or remote asset requests | Met; app/assets local. A separate loopback receiver only archived generated files |
| AP4 assets and provisional design evaluated | Met; image usage approval remains open |
| Short and multi-page visual inspection | Met |
| German/Unicode, embedded fonts, and extractable text | Met |
| Long-content pagination without clipping or overlap | Met for the synthetic long fixture |
| Empty sections omitted; supplied qualitative text preserved | Met for the tested fixtures |
| Research-only information excluded | Met by the isolated synthetic model and fixtures |
| Tests, build, and dependency/performance report | Met |
| Production contracts, persistence, and workflows unchanged | Met |
| Printed page numbering | **Not met; resolve before acceptance** |

## Integration boundary

WP2 may reuse `src/m9Export/generateFeedbackPdf.ts` as a starting point, but
should map an approved production letter into this minimal rendering model
without changing research contracts or persisting PDF state. Before production
integration, first resolve page numbering, obtain asset/branding approval, and
validate layout against the approved contract and a broader browser/device
matrix. No WP2 work, merge, or issue closure is included here.
