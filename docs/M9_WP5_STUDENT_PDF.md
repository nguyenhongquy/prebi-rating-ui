# M9 WP5: student feedback PDF

Status: implementation candidate for independent review, not Gate B acceptance.
The governing records are [WP5 Gate A](https://github.com/nguyenhongquy/prebi-rating-ui/issues/46#issuecomment-7522209166)
and [ADR-01](https://github.com/nguyenhongquy/prebi-rating-ui/issues/46#issuecomment-7527442513).
ADR-01 supersedes the specified CR01–CR04 requirements; their evidence and failures remain historical.

## Boundary

`createStudentLetterPresentation` resolves the approved M8 scope and copies the
validated letter configuration and reflection label into a narrow snapshot.
It does **not** establish durability or consent. The caller must use the existing
durable disclosure/ownership guards; WP6 owns frozen export inputs and
orchestration. The renderer receives no research session and generates a local
Blob without saving it or changing research data. The only destinations are
the sequential student-facing segment IDs; source text is not interpreted as
HTML, Markdown or an external link.

Expanded letters include the reflection, annotation context, legend, feedback
and individual references. Historical feedback-only letters have no reflection,
legend or references. The fixed disclosure is always included. Asset use is
limited to the existing locally served Figtree Regular font; institutional logo
authorization remains an upstream release obligation.

## Text and typography

The source snapshot is not modified. In temporary presentation text only,
ASCII spaces and tabs are collapsed and trimmed per explicit line, and U+2003
is replaced with an ordinary visible space. CRLF and standalone CR are converted
to LF for PDF presentation, preserving line-break counts; LF remains unchanged.
No other characters are substituted. Unsupported graphemes are rejected before
rendering; failure to load the font or generate a nonempty PDF also rejects.

The current deliberately bounded repertoire is printable ASCII, U+00A0–U+00FF
except U+00AD, `–—„“”‚‘’…•€−™`, decomposed German umlauts, and `e` plus
combining acute. Line breaks, tabs and U+2003 are handled as above. Emoji,
other combining sequences and unlisted scripts are rejected, not removed.
This is not a universal Unicode or shaping guarantee. Word breaking uses the
public React-PDF callback for long grapheme runs; its threshold is not a
clipping guarantee for arbitrary input. No generalized runtime postflight is
performed. Research JSON remains the authoritative lossless representation.

Figtree Regular 2.002 is distributed under the SIL OFL in
[`public/fonts/Figtree/OFL.txt`](../public/fonts/Figtree/OFL.txt). The
synthetic expanded PDF contains a Figtree font descriptor and embedded
`FontFile2`. React-PDF 4.9.2 is MIT licensed; the lockfile adds 53 package
entries with declared MIT (49) or ISC (4) licenses. Node 26.13.1 and Chromium
159.0.8154.6 were exercised; other browser versions have not been independently
verified. `Intl.Segmenter`, Blob and local font loading are required.

## Verification and traceability

Run `npm run test:wp5` using the existing Playwright installation in
`docs/user-guide/node_modules`. To retain synthetic PDFs and page images, create
an empty evidence directory and set `WP5_EVIDENCE_DIR` to its absolute path.
The test uses the same local test runner as existing suites, which creates and
removes `node_modules/schemas` and `node_modules/questionnaires`; do not run
multiple instances concurrently or use it when those paths contain user data.

| Suite | Executed evidence |
| --- | --- |
| E01 | Expanded approved and synthetic annotation fixtures; all nine configuration fields, disclosure, literal text, duplicate/blank items and grayscale page image. |
| E02 | German punctuation, symbols, composed/decomposed umlauts, realistic long word, CR/CRLF/LF, consecutive mixed line breaks, paragraphs and authorized spacing; earlier isolated typography PDF also checks the broader sampled symbols. |
| E03 | 720 words once and in order over three A4 pages; repeated segment context, page numbers, extracted text bounds, long multi-page framing and rendered images. Automated bounds are not a complete overlap or accessibility audit. |
| E04 | Four individually ordered links and exact named destinations, including a forced next-page boundary at `(page 2, x=48, y=793.890015)` and multipage segment context. |
| E05 | Historical and expanded scope, revision zero and revised selection despite differing preference, stale/unapproved/rejected rejection; existing WP4 tests exercise durable guard and legacy cases. |
| E06 | Synthetic identifier/sentinel checks in snapshot, content, metadata and destination names; unchanged input, storage inventories and zero external requests in sampled browser; unsupported graphemes and aborted font loading reject, and a later retry succeeds. Storage inventory checks do not prove arbitrary storage contents were unchanged. |

AC01–06 map to E05–E06; AC07–09 and AC12–18 to E01–E03; AC10–11 to
E04; AC19–20 to E06; AC21 to the dependency review below; AC22 to the sampled
timings below; AC23–24 to the commands, synthetic evidence and human review.
Existing regression coverage does not replace independent review.

Executed in this environment: `npm run test:wp5` (2 tests), `npm test` (534),
`npm run test:wp7` (2), `npm run test:wp6-browser` (29),
`npm run test:wp7-browser` (24), and `npm run build`, all passing. PDF.js
6.5.438 emitted standard-font-data warnings during image rendering. A sampled
run measured about 168 ms for the 720-word expanded fixture and 5 ms for the
short historical fixture after warmup; timer callbacks occurred during the
batch. These are not peak-memory, near-limit, or responsiveness guarantees.
The independent reviewer must inspect representative PDFs, exact links,
continuation and grayscale behavior, failure handling and exclusion boundaries.

The renderer is not connected to a production navigation path in WP5. An
isolated minified Vite library build measured approximately 2,202 kB
(631 kB gzip) for the lazy React-PDF chunk, excluding the existing local font;
this is not an integrated WP6 bundle measurement. The ordinary production
build retains an existing >500 kB chunk warning.

`npm audit --omit=dev` reported one inherited moderate `fast-uri` finding;
full `npm audit` also reported an inherited high-severity Vite development
dependency finding. Both commands exited nonzero; the same findings occur
against the baseline lockfile. No unrelated upgrade was made. These findings,
the previously altered ignored npm cache whose byte identity is unproven,
institutional asset authorization, upstream checks, other browser coverage and
the WP6 durability/orchestration boundary remain open qualifications.
No schema version, approval contract, WP6–WP8 implementation or research data
was changed.

## RC01 and RC02 correction

RC01 found no extraneous segment headers in the sampled actual PDFs, but
exposed a standalone CR rendered as a space in the original expanded fixture.
Its strengthened regression checks both the preceding text and the following
lines; the initial WP5 claim that all three line endings were preserved was
incorrect. RC02 converts CRLF and standalone CR to LF in temporary PDF
presentation text before validation. It does not change the stored source.
The actual-PDF test checks the original four separate lines, consecutive and
mixed line-break counts, unchanged browser inputs and the RC01 continuation,
destination and ordered-content assertions. See the independent human review
for broader layout, fidelity and remaining release qualifications.
