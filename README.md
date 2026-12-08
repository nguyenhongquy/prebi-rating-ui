# M9-WP5 ADR-01 — synthetic evidence and implementation report

Status: **candidate for independent review**, not Gate B acceptance. Authority:
[ADR-01](https://github.com/nguyenhongquy/prebi-rating-ui/issues/46#issuecomment-7527442513),
[parent allocation](https://github.com/nguyenhongquy/prebi-rating-ui/issues/16#issuecomment-7527446906)
and [original Gate A](https://github.com/nguyenhongquy/prebi-rating-ui/issues/46#issuecomment-7522209166).
Specified CR01–CR04 requirements are superseded; their evidence and failures
remain historical. No CR05, alternative-renderer exploration, WP6–WP8,
merge, issue closure or deployment.

Target branch baseline: `0b9b975d1226ff4eeb71c1b98bd7aee8359d4b84`.
Implementation commit **local only**:
`8d2f44263f39c0efff0a373a8952430b36073370`. This evidence-only branch does
not publish the implementation commit; its source and reproduction test
become available remotely only when the human authorizes publishing that
commit. Worktree clean after the commit. This repository contains only
synthetic evidence and logs, not research records.

## Stage A: essential feasibility

The isolated Figtree-only React-PDF 4.9.2 browser probe passed sampled German
typography, symbols, composed/decomposed umlauts, paragraphs, authorized
ASCII-space/tab normalization and U+2003 substitution, rejection of emoji,
U+10FFFF and an unverified combining sequence. Source fixtures were unchanged
and no external request was observed. The navigation PDF has distinct S1–S4
links and destinations, a forced S3 start on page 2, all 720 words once and in
order, and repeated S3 context on continuation pages. Destinations (points):
S1 `(1,48,777.690018)`, S2 `(1,48,745.290016)`,
S3 `(2,48,793.890015)`, S4 `(4,48,534.690002)`.
Continuation headers were checked by PDF.js extraction and matching rendered
pixels. [Results](feasibility/results.json), [probe](feasibility/probe.mjs),
[runner](feasibility/run.mjs), [typography PDF](feasibility/whitespace.pdf),
[navigation PDF](feasibility/navigation.pdf). The probe used the clean
baseline scratch checkout and renderer checkout
`780b9e3dab37f3b3cb1d878417f7e5fe8fc379c9`; Vite warned that unrelated scratch
prebundling was skipped. The explicit aliases nevertheless generated the
actual PDFs. PDF.js warned about standard font data during image rendering.

This sampled feasibility passed; it is not an exhaustive Unicode or layout
guarantee. Implementation proceeded under the conditional authority.

## Candidate implementation

The narrow snapshot uses the M8 approved-content resolver and validated
configuration; the caller must independently obtain a durable, consented
session through the existing guards. WP6 owns frozen inputs and orchestration.
The async renderer accepts only the snapshot, produces an in-memory local Blob,
does not persist or mutate research data, uses fixed text-only identity and
local Figtree, and provides an explicit unsupported-grapheme/generation error.
No generalized runtime postflight, broad Unicode stack, schema changes or
institutional logos were added. Exact source data stays in research JSON.

Temporary display normalization is limited to per-line ASCII space/tab
collapse/edge trimming and U+2003 to visible space. CR, CRLF and LF remain
line breaks. Supported graphemes are printable ASCII, U+00A0–U+00FF except
U+00AD, `–—„“”‚‘’…•€−™`, German decomposed umlauts and `e` plus combining
acute; other graphemes are rejected. The public word-break callback's
35-grapheme threshold is not a universal no-clipping guarantee.

## Six essential suites and actual artifacts

* **E01:** [expanded annotation/layout fixture](production/expanded.pdf)
  covers zero through three labels, independent uncertainties, literal
  markup/URL, duplicates and blank items, all nine customized configuration
  fields, disclosure and [grayscale view](production/expanded-grayscale.png).
  [Approved expanded fixture](production/approved.pdf) is produced from a
  synthetic approved session.
* **E02:** German punctuation, `ß`, currency, composed/decomposed umlauts,
  realistic long word, CR/CRLF/LF, paragraphs and authorized spacing checked
  by actual extraction and rendered images. Wider sampled symbols are in the
  feasibility typography PDF.
* **E03:** Expanded PDF has 720 words once and in order over three A4 pages;
  continued segment context and each page number are present, extracted text
  bounds lie within the page, and the pages were visually inspected.
  [Long framing PDF](production/framing.pdf) spans three pages and retains
  all 180 numbered framing tokens. Automated bounds do not prove all possible
  overlap, orphaning or accessibility cases.
* **E04:** Four separate links in approved order with matching destination
  positions. [Forced-boundary PDF](production/boundary.pdf) places S2 at the
  beginning of page 2 `(48,793.890015)` and checks the anchor against the
  first visible header. The 720-word segment is checked across pages.
* **E05:** [Historical PDF](production/historical.pdf) has no reflection,
  legend or links. Snapshot tests exercise approved revision 0 and revision 1,
  differing comparison preference and selection, stale, rejected and
  unapproved inputs; existing WP4 suites cover durable/legacy guards.
* **E06:** Synthetic sentinel and identifier checks cover snapshot, PDF text,
  metadata and destination names; inputs are unchanged. The sampled browser
  observed zero external requests and unchanged storage inventories; that is
  not a full comparison of all IndexedDB contents. Unsupported emoji,
  U+10FFFF and an unverified combining sequence reject; an aborted font request
  rejects and a retry succeeds. Content URLs do not become external links.

AC01–06 map to E05–E06; AC07–09 and AC12–18 to E01–E03; AC10–11 to E04;
AC19–20 to E06; AC21 to dependency review; AC22 to sampled performance;
AC23–24 to tests, evidence and mandatory human checks. These are execution
observations, not independent review or human acceptance.

## Commands, environment and limitations

Executed successfully: `npm run test:wp5` (2 tests),
`npm test` (534), `npm run test:wp7` (2),
`npm run test:wp6-browser` (29), `npm run test:wp7-browser` (24),
`npm run build`, `npm ls --all --omit=optional` and `git diff --check`.
See [test and build logs](production/). The WP5 suite saves actual PDFs and
images when `WP5_EVIDENCE_DIR` names an existing directory. It requires the
existing `docs/user-guide` Playwright installation; do not run the shared
test runner concurrently, since it creates and removes two fixed directories
under `node_modules`. One trailing space was removed from the published build
log; the original local log is unchanged.

Node 26.13.1, Chromium 159.0.8154.6, Playwright 1.65.1 and PDF.js 6.5.438
were exercised. One sampled run was 168 ms for the 720-word expanded PDF and
5 ms for the short historical PDF; timer callbacks occurred during a larger
batch. These samples do not establish peak memory, near-limit capacity or
cross-browser responsiveness. The ordinary production build does not
integrate the WP5 API and retains an existing >500 kB chunk warning. An
isolated minified renderer build measured approximately 2,202 kB (631 kB gzip)
for the lazy React-PDF chunk; it is not an integrated WP6 bundle measurement.

The expanded PDF contains a Figtree font descriptor and embedded FontFile2.
Figtree Regular 2.002 is SIL OFL; React-PDF 4.9.2 is MIT. The lockfile adds
53 package entries with declared MIT (49) or ISC (4) licenses. Installed
versions of existing packages were unchanged.

`npm audit --omit=dev` exited 1 with the inherited moderate `fast-uri`
advisory. Full `npm audit` exited 1 with that finding and an inherited
high-severity Vite development dependency finding. The
[baseline full audit](production/baseline-full-audit.log) reports both;
neither was fixed by unrelated upgrades. An earlier ignored npm hidden lock
was rewritten during a prior investigation: package versions/entries matched
the tracked baseline, but byte identity was not established.

Authorization timestamp 19:48:21 CET to local implementation commit
21:10:45 CET: **82m24s**. Publication/reporting continues to count toward the
160-minute WP5 cap. Human review, institutional asset authorization,
upstream checks, browser coverage, WP6 durability/orchestration and the
remaining 60-minute final M9 review reserve remain outstanding.
