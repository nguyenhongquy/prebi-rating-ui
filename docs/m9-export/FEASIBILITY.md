# M9-WP1 PDF feasibility: CR-01 correction R2

## Status and scope

R2 investigates the approved [R2-01–R2-04 handoff](https://github.com/nguyenhongquy/prebi-rating-ui/issues/29#issuecomment-7489588201)
on `m9-export-feasibility`. Before editing, the clean worktree and PR #31 head
were verified at `e2a3f6df99a12062f52b0dd4a94a0df310071ba9`; the initial
prototype base was `c2e4d6185a672f5a0df2896b2c9125a1884efcc3`. The accepted M8
semantic reference is `7ce9943dfd4d6dece5b9a4fe20a148c4d6cd00f5`. This is a
synthetic, development-only investigation, not production integration.

**Gate B remains pending.** Exact segment navigation is not achieved; exact
Unicode/whitespace preservation in extracted PDF text is also not established
and has a reproducible counterexample below. Investigation completion is not
renderer validation or human acceptance. The provisional annotation convention
and institutional branding require human review.

## R2-01: navigation investigation

The renderer retains paragraph flow and maps ordered `S1`, `S2`, … feedback
references to paragraph-start destinations. References are separately clickable
and retain their display IDs, but distinct segments in the same paragraph share
a destination. This is a fallback, **not exact segment navigation**.

The earlier inline-ID experiment produced no named destinations for nested
`Text` elements; a zero-height block `View` at the paragraph start did produce a
destination. A block ID attached to a long split text resolved to its last
page, not its beginning. R2 examined React-PDF 4.9.2 rendering: `renderNode`
does not recurse through `Text` children, and `setDestination` operates on
rendered nodes with boxes. An additional browser experiment inspected the
document's private `_INTERNAL__LAYOUT__DATA_` callback: nested inline text
children had zero-sized boxes, while line runs belonged to their parent text
layout. Obtaining exact per-segment destinations would require associating
shaped runs with original segment boundaries and reconciling page splits and
coordinates in a second pass using private layout details. That was not
implemented as a reliable minimal mechanism; no artificial paragraph breaks
were introduced. This is an investigated limitation, not proof no alternative
exists.

For the canonical annotated PDF, PDF.js `getDestination` reports `S1` and
`S3` on page 1, `S4` and `S6` on page 5; `S2` has no destination of its own.
The nine GoTo actions preserve the visible order `S3,S1,S2,S4`, `S3`, and
`S6,S7,S8,S9`, but `S2` points to `S1`, and `S7`–`S9` point to `S6`.
Chromium viewer activation of `S2` in the final R2 PDF returned to the first
paragraph on page 1; activation of multipage `S3` returned to its paragraph on
page 1. PDF destinations/actions were independently inspected for those same
bytes. No external URI action was found.

## R2-02 and R2-03: model and presentation

The temporary segment fields mirror the accepted M8 student segment structure:
`display_id`, exact supplied `text`, `scope` (`in_scope`, `out_of_scope`,
`uncertain`), independent `scope_confidence`, `boundary_uncertain`, and zero
to three unique `process_labels` with independently confirmed/uncertain
confidence. The prototype groups these segments into explicit paragraphs; it
does not import the M8 production module or establish a contract. References
are ordered display-ID strings; duplicate or dangling references and invalid
label combinations are rejected before PDF generation. Feedback-only strings
remain supported. Only explicit presentation fields are rendered.

The legend now distinguishes **SW Situationswahrnehmung**, **UA
Ursachenanalyse**, and **HA Handlungsalternativen** from the unchanged
qualitative feedback headings. A single confirmed in-scope label with confirmed
scope gets a pale category background; multiple or uncertain labels use
separate colored markers without priority. `?` denotes an uncertain label;
`Ø` no process category; `A` out of annotation scope; `U?` uncertain scope;
`K?` uncertain scope confidence; `G?` uncertain segment boundary. Labels are
shown independently of scope. Confirmed in-scope with confirmed scope
confidence is the implicit default. These markers are provisional, not new
classification semantics.

The canonical annotated example shows the marker only at the start of the
long, multi-page segment: continuation pages do **not** repeat its ID or
legend. A feedback reference row also flows onto the next page after its
message. In the Chromium viewer the text and headers/footers were visible
without observed clipping; the compact 7–8 pt markers and legend merit print
usability review. Symbols and letters add non-color distinctions, but no
physical print or grayscale proof, accessibility audit, or second-viewer test
was performed. Exact byte-preserving PDF extraction is not demonstrated:
the `S9` input contains decomposed `e` + combining acute, CRLF and surrounding
spaces; PDFKit extracted composed `é`, a newline and trimmed surrounding
spaces. Display markers are inserted between source segments as well. The model
test preserves the original strings, but the resulting PDF must not be claimed
as an exact copy/paste representation of arbitrary source text.

## R2-04: canonical browser artifacts

Generated locally in Chromium `150.0.7871.250` / Electron `43.8.13` on macOS
using React-PDF `4.9.2`. The harness generated Blobs without a PDF backend;
a temporary, loopback-only receiver archived them in this directory and was
stopped afterwards. The fixture counts below are JavaScript string lengths
(UTF-16 code units); blank edge paragraphs count as feedback items.

| Fixture | Feedback items / chars | Reflection segments / chars | Pages | Bytes | Time | Heap delta |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Short](examples/m9-wp1-short.pdf) | 3 / 276 | 0 / 0 | 1 | 928,984 | 0.65 s | +43.3 MiB |
| [Long](examples/m9-wp1-long.pdf) | 12 / 4,609 | 0 / 0 | 2 | 936,022 | 0.58 s | +33.1 MiB |
| [Edge](examples/m9-wp1-edge.pdf) | 5 / 1,633 | 0 / 0 | 1 | 930,134 | 0.52 s | +27.5 MiB |
| [Annotated](examples/m9-wp1-annotated.pdf) | 4 / 425 | 9 / 18,256 | 6 | 953,821 | 0.79 s | +218.8 MiB |

SHA-256 hashes of the actual files:

| Fixture | SHA-256 |
| --- | --- |
| Short | `6084781e7f93e50c2feca3cdaf474ed57dd76bc811895d8b166b3074cb85d468` |
| Long | `306dbd6749423245a29abb62321489c0891d9d9fd3857d2bf6f74978a217c096` |
| Edge | `bde051e10ff40ab5224a4ec8b96840bcb22ec1d87eadeec58f3f4a1b8fe8c1e9` |
| Annotated | `9e9929b30db98e379cee03d508e775661d5733234b8c0b92845ebcd824511f9e` |

Times are single runs, not benchmarks. The nonstandard `performance.memory`
heap delta is sampled before/after generation, not peak memory; different
garbage-collection and warm-up states make it unsuitable for comparison. The
annotated run followed a browser reload; the other runs shared a warm page.
The previous CR-01 report recorded 0.68/0.62/0.53/0.56 s and
928,984/936,022/930,134/952,360 bytes respectively. No R2 dependency or
manifest changes were made. The production build still excludes the M9
harness; its existing main chunk is 518.47 kB (153.03 kB gzip).

### Executed checks and coverage

| Requirement | Evidence and result |
| --- | --- |
| T01 same-paragraph targets | `S1`/`S2` fixture and final PDF destination/action inspection; **exact target unmet**, fallback verified. |
| T02 multipage segment | `S3` spans pages 1–5; paragraph-start destination on page 1 verified structurally and by clicking. Continuation context is not repeated. |
| T03 ordered references | Model test checks `S3,S1`; final PDF actions show `S3,S1,S2,S4` in that order. |
| T04 duplicate/dangling | Focused model test rejects both, as well as duplicate labels and invalid ordering. |
| T05–T11 label/scope/boundary combinations | Synthetic `S2`, `S4`–`S9`, model tests and Chromium visual inspection cover zero/two/three labels, mixed independent confidence, out-of-scope labels, uncertain scope/confidence and uncertain boundaries. Not an independent accessibility or classification validation. |
| T12 Unicode/CRLF/whitespace | Model test preserves input exactly; PDFKit extraction of `S9` **does not preserve code-point/whitespace identity**, as described above. |
| T13 feedback-only | Short, long and edge PDF generation and existing focused tests retained. |
| T14 metadata exclusion | Synthetic segment contains `INTERNAL_SENTINEL_NOT_FOR_STUDENTS`; PDF.js and PDFKit extraction of final annotated PDF did not find it. This tests that sentinel, not every possible metadata channel. |
| T15 pagination/traceability | File hashes above; PDF.js checked A4 page sizes, printed counters and fixed disclosure on every page, nine GoTo actions and zero URI actions; PDFKit independently checked page counts and text extraction. |

The annotated fixture contains 80 repetitions of the long synthetic sentence
at input. A PDFKit extraction with whitespace normalization found 76 complete
instances of a chosen longer phrase; phrase spans across page headers/footers
confound that count. This check is **not** proof of full exact text preservation
across every page. Short, long and edge layouts were visually inspected in the
preceding CR-01 run; the final R2 annotated layout was inspected in Chromium.
PDF.js reported three available embedded font objects on the annotated first
page; the preceding CR-01 PDFKit inspection identified Figtree Regular,
SemiBold and Bold subsets. The R2 inspection did not independently verify every
font on every page. The viewer displayed selectable text; only the stated
extractor and browser were exercised.

- Targeted `node --test tests/m9Export.test.mjs` after compiling the model:
  **4 passed**.
- `npm test`: **124 passed**.
- `npm run build`: **passed**, with the pre-existing Vite 500 kB chunk warning.
- `git diff --check`: **passed**.

## Reuse and remaining decisions

The local AP4 visual references are the PReBi and PH Ludwigsburg logos, AP4
onion and Figtree font assets. Figtree includes `public/fonts/Figtree/OFL.txt`;
logo/onion licence and institutional-use approval remain unresolved. No remote
font or PDF service was added. The original prototype recommends investigating
React-PDF as a candidate, but the unresolved exact-navigation and extraction
findings preclude claiming successful validation or production adoption.

No production UI, M8 contract/approval/persistence, research methodology,
backend, ZIP, template editor, automatic distribution, or WP2 activation is
included. Merge, issue closure and Gate B acceptance remain separate human
decisions.
