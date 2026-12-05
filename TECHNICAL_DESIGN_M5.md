# G1.1 M5 Preparation — Approved Technical Design

This design covers the preparation workflow in issue #13. The full workflow
implementation is authorized; final M5 acceptance remains pending. Browser-side
extraction and optional preview were approved after the feasibility review.

## Approval and implementation status

The lecturer approved M5-D01 (browser-side PDF.js extraction) and M5-D03
(on-demand PDF preview) after reviewing the feasibility spike. M5-D02 and
M5-D04–D07 remain unchanged. The full implementation is authorized, but M5 has
not received final acceptance.

Implemented in this branch:

- A separate preparation route, local draft namespace and Web Lock.
- Per-document PDF extraction, page selection, optional manual correction,
  explicit review/pseudonymization acknowledgement, confirmation invalidation
  and overwrite consent before replacing edited text.
- On-demand PDF preview rendered off-canvas and committed only for the current
  document/page, plus hash-verified re-selection after recovery.
- Frozen M3-compatible bundles, confidential CSV mapping, sequential M5/M4
  lock transfer, retry-safe M4 import, JSON-only finalization and cleanup
  gating.
- A progressive finalization page with a package/deferred summary, direct
  transfer as the primary route, single-action storage acknowledgements, and
  lecturer identity setup only when the analytics workspace is uninitialized.
  Successful direct transfer persists cleanup before opening analytics; the
  JSON-only alternative cleans up locally and remains in preparation.

Automated validation: `npm test` passes all 331 tests; `npm run build` passes.
Review-fix browser checks used the supplied synthetic LibreOffice-exported
PDFs on an isolated local origin. They exercised unchanged-text confirmation,
confirmation invalidation after edits, preview switching, frozen-state recovery,
JSON-only completion, deferred-document preservation, and direct M4 import.

Still required for final M5 acceptance: representative, non-sensitive
Microsoft Word-exported PDFs; a lecturer's measured correction effort; and
review of preview responsiveness and the full workflow with those documents.
The synthetic browser checks below do not replace those acceptance checks.

### Issue #37 recovery verification

The attached UAT Unicode PDF has one page. With the batch setting to skip the
first page, `resolvePageSelection` rejects the selection before PDF.js reads
page text. Selecting all pages explicitly then extracted the PDF in the
browser; the supplied Unicode marker sequence matched exactly after collapsing
only extraction whitespace for comparison. No Unicode extraction defect was
observed. The UAT report does not establish why its original file was absent;
the application retains PDF files only in memory, so a reload requires
reselection.

The original columns, pseudonymization, image-only and password fixtures were
not available. Equivalent synthetic PDFs were tested instead. The synthetic
columns were extracted in content-stream order: left top, left bottom, right
top, right bottom. This does not guarantee reading order for other layouts.
Image-only and password-protected documents showed distinct guidance and
could be deferred; a mixed batch became ready after the supported documents
were confirmed and unsupported documents deferred.

### Implementation browser results

The browser was VS Code's integrated Chromium (`Chrome/150.0.7871.250`,
Electron 43.8.9). Results below are measured observations from the synthetic
corpus, not guarantees for Word exports:

| Check | Observed result |
| --- | --- |
| Extraction | Warm re-extraction of the 3-page `05_multipage.pdf`, selected pages 2–3, including IndexedDB save: 152 ms. The output contained only the page-2 and page-3 end markers. |
| Preview | A warm preview rendered a 596×842 canvas in 199 ms. |
| Preview/editor responsiveness | In a separate warm run, an editor update while preview rendering was in progress completed in 12 ms; the textarea remained enabled and retained the edit. |
| Page-selection safety | Changing the effective selection cleared confirmation, disabled confirmation until re-extraction, and successful re-extraction reset manual correction/pseudonymization acknowledgements. Replacing an edited text showed an explicit confirmation dialog. |
| Recovery/hash check | Reload restored the draft, edited text, page range, and confirmation state. The original PDF bytes were absent; a mismatching PDF was rejected, while the exact hash reselected successfully. |
| Unsupported files | Image-only PDF was rejected with a no-text/OCR explanation; the password-protected PDF was rejected independently with a password-specific message. |
| Workspace transfer/cleanup | Two confirmed synthetic reflections imported into M4 and appeared as two sessions with their prepared text. Finalization removed only those transferred records; deferred unsupported files remained. |
| Network | Resource entries during preparation all used the local app origin (`127.0.0.1:5174`); no external-origin resource was observed. This browser observation does not replace a production network audit. |
| M5-R01 — unchanged confirmation | In a clean local browser origin, both extracted synthetic PDFs were confirmed without changing their text after explicit review/pseudonymization acknowledgement. A subsequent text edit cleared confirmation and pseudonymization acknowledgement until the lecturer confirmed again. |
| M5-R02 — preview association | Preview rendered for R001 and R002. Switching reflections cleared the canvas. A second browser run switched from R004 to R003 while the R004 preview status showed rendering; after the render settled, the R003 canvas remained blank. Rendering uses a detached canvas and only copies to the visible canvas if its request generation, reflection ID, and page are still current. |
| M5-R03 — JSON-only completion | The frozen bundle survived reload with the same bundle ID. JSON storage acknowledgement plus confidential-mapping acknowledgement enabled cleanup without initializing M4; the deferred R002 remained in the draft. |
| M5-R03 — direct import | The deferred reflection was resumed, frozen, and imported after initializing a fresh M4 workspace. Import status was persisted and finalization removed the completed document. |
| JSON/CSV download | Browser clicks enabled each secure-storage acknowledgement and both paths completed. The integrated automation did not capture a browser download event or verify saved-file bytes; verify actual file retention manually before final M5 acceptance. CSV escaping/formula neutralization is covered by unit tests. |

### Issue #38 finalization verification

On an isolated local origin, a synthetic prepared reflection was confirmed,
frozen, and transferred into a newly initialized analytics workspace. The
completion message appeared in G1.1, the one-time route flag was removed, and
the imported session was selected without starting analytics generation. A
second browser flow reused the existing workspace identity without displaying
an identity input, confirmed the mapping and JSON storage actions, and remained
in preparation after cleanup. The single deferred reflection remained
available and was excluded from the frozen package. The finalization view
exposed no checkboxes or bundle UUIDs. Browser verification exercised download
buttons but did not verify saved-file bytes or the user's chosen storage
location.

The production build emitted the PDF.js code as a separate lazy chunk
(446.43 kB raw / 134.49 kB gzip) and the worker as a separate 1,271.91 kB
asset. The main entry chunk was 520.47 kB / 153.49 kB gzip, compared with
519.84 kB / 153.32 kB before the preparation route: +0.63 kB raw / +0.17 kB
gzip. The existing main-chunk warning above 500 kB remains. This validates
code splitting and initial bundle impact, not a cold-cache production network
trace. At runtime, PDF.js and the worker are loaded only after file selection
or an explicit preview request.

## Design decision

Keep preparation entirely in the browser. Use PDF.js (`pdfjs-dist`) for text
extraction and approved on-demand page rendering. Run extraction in PDF.js's
local worker; dynamically load the PDF.js code only when a PDF is selected or
the preview is requested, rather than when the preparation route opens. Do not
add a backend endpoint, OCR, external PDF viewer, or LLM call.

PDF.js can expose text items from digitally generated PDFs, but extraction does
not guarantee semantic reading order or paragraph reconstruction. Preserve
page and item order, use only conservative line/spacing reconstruction, and
require lecturer review. Scanned/image-only pages are unsupported. Password
protected, malformed, and textless files must fail per document with actionable
German messages; none should abort processing of other files.

## Reuse and isolation

- Validate the finalized artifact with M3 `parseReflectionBundle`; do not
  change the `ReflectionBundle` schema or research-session contract.
- Import through M4 `G11Workspace.importBundle` to retain its validation,
  atomic persistence, and duplicate handling. Acquire the M4 workspace lock
  and complete its recovery lifecycle before writing. If unavailable, keep the
  preparation draft and let the lecturer retry or download the frozen bundle.
- Reuse `localSessions`' IndexedDB database and transaction helpers, but not
  `createAutosaver`: that helper is typed to research sessions and M4 revisions.
  Preparation needs its own validated draft model, debounced writer, retryable
  save state, and lock lifecycle.
- Store drafts under a separate top-level prefix such as
  `g1.1-preparation::`, not `g1.1::`. M4 workspace restore deletes all keys
  beginning with `g1.1::`; a nested preparation prefix would therefore be
  deleted by an unrelated workspace restore. Use an exclusive preparation
  Web Lock (for example `prebi:g1.1:preparation`) and remain read-only if locks
  are unavailable.
- Never hold the M5 preparation lock and M4 workspace lock at the same time.
  Under the M5 lock, persist an immutable transfer snapshot and mark it pending;
  release M5, acquire M4, run M4 recovery and import, release M4, then reacquire
  M5 to record success and clean up. A pending transfer makes its draft
  read-only to other preparation tabs. Failure to acquire either lock preserves
  the snapshot for retry. This single-lock-at-a-time protocol has no lock-order
  cycle.
- M4 exports list only research-session keys and validate the M3 export
  contract. Keep filenames, hashes, mapping rows, and preparation state
  exclusively in the separate preparation namespace; never add them to a
  `ResearchSession` or `WorkspaceExport`.

## Draft model and lifecycle

Persist one draft record containing a draft ID, revision, documents, batch page
settings, and any stable finalized snapshots awaiting transfer or cleanup. For
each document keep only:

- UUID v4 reflection ID and stable `R001`-style label.
- Original filename (only for the confidential mapping).
- SHA-256 of the original bytes (active-batch duplicate detection and
  re-selection verification only).
- Page selection and whether it overrides the batch setting.
- Current editable text, whether it has been manually edited, explicit
  review/pseudonymization acknowledgement, extraction status, and
  confirmation state. Manual text correction is required only when review
  finds extraction errors.

Do not persist the PDF bytes or a second raw extraction copy. Keep selected
files and PDF.js document/page objects in memory only; destroy PDF.js loading
tasks and revoke any object URLs when no longer needed. Re-selecting a PDF may
be required after recovery for preview or re-extraction.

Pending finalization records created before JSON acknowledgement support do not
contain `bundle_saved`; parse them as `false`, preserving the existing direct
M4 retry path without changing the research bundle schema.

On re-selection, calculate SHA-256 over the chosen file's bytes and require an
exact match with the stored digest before attaching it to a recovered record.
A filename match is insufficient. On mismatch, do not preview or extract it as
that record; report the mismatch and leave the persisted draft unchanged.

Lifecycle: `imported → extracted → review → confirmed`, with independent
`deferred`, `failed`, and `removed` outcomes. Any text edit clears confirmation
and pseudonymization acknowledgement. Confirmation is an explicit lecturer
review action and requires nonblank text, an explicit acknowledgement that
identifying information has been pseudonymized, and extraction for the current
effective page set; no artificial text change is required, and confirmation
records no research event. One explicit action records both the acknowledgement
and confirmation in the same draft save. After that save succeeds, the review
continues with the next unconfirmed, non-deferred document (wrapping through the
list if needed); failed extraction remains a review item requiring recovery.
If saving fails, the user remains on the current document and can retry saving;
a successful retry resumes navigation only while the same confirmation draft
and reflection remain current. Other retries do not trigger review navigation.
A page-selection change clears confirmation and
blocks reconfirmation until that page set has been re-extracted successfully.
Re-extraction uses the current effective page range and requires explicit
overwrite consent when text has been edited. Persist edits and status changes;
surface failed writes and retain pending snapshots for retry.

The preparation list derives its status and progress from the draft rather than
persisting additional workflow state. Confirmed, deferred and outstanding
counts are mutually exclusive; deferred documents count as processed but are
excluded from the analysis package. A confirmation awaiting local persistence
remains outstanding until the save succeeds. Finalization availability and
its validation share the same individual checks, including current pages,
pseudonymization, nonblank text, the bundle schema's text limit and absence of
an extraction failure. An all-deferred batch cannot produce an empty bundle.
Validation guidance is derived from the current draft, while persistence and
action-specific errors remain separately visible until resolved. Confirmation
also checks the bundle's Unicode code-point text limit before saving; the text
is never truncated. The draft parser and add operation cap the entire draft at
1,000 documents, so its non-deferred bundle cannot exceed the schema's limit.

Page-selection validity is derived from the effective selection and known page
count. A selection error records the page count but is not recorded as a PDF
extraction error; correcting an old, precisely identified selection error
clears only that error. Existing batch settings continue to affect documents
without individual overrides. One-page conflicts require an explicit choice
to include the available page.

PDF reselection checks identity locally before associating the file. It
automatically starts initial extraction only when the selection is valid, no
prepared text or confirmation can be overwritten, and no unchanged
unsupported failure blocks retry. Existing text requires explicit consent to
replace even when it was not manually edited. Password, no-text, invalid-PDF
and other failures retain separate recovery guidance without adding persisted
failure fields. After a reload, a previous no-text failure conservatively
requires another page-selection change before retrying; original PDF bytes are
never persisted.

Store the effective page set used for the last confirmation. Resolve batch
defaults and per-document overrides before comparing; invalidate confirmation
only when that document's effective set of pages changes. If a changed setting
does not affect an individual override's effective page set, its confirmation
remains valid.

Generate IDs when a document enters preparation, not at finalization. Allocate
labels monotonically within the draft and do not renumber after removal or
deferral. At finalization, freeze a snapshot with a bundle UUID v4 and the
selected confirmed documents' existing IDs, labels, and exact text. Validate
that object with the M3 parser. Do not use the current
`createReflectionBundle` factory as-is: it generates new reflection IDs and
labels, which would violate M5's ID preservation requirement. Keep the frozen
snapshot until either the direct M4 import succeeds or the lecturer explicitly
acknowledges secure storage of the JSON bundle, and the lecturer has
acknowledged secure storage of the confidential mapping; retries must reuse
the snapshot. Deferred documents keep their IDs, labels, text, and settings in
the draft.

## Extraction, page selection, and preview

Validate page selections against each PDF's page count before extraction.
Represent `all pages`, `skip first page`, and inclusive custom ranges in one
typed helper; resolve batch defaults and document overrides there so UI and
extraction use the same effective pages. Extract documents independently and
report per-document success/failure and progress.

Load each file locally, call PDF.js `getTextContent()` for selected pages, and
record text, completeness, ordering, German/Unicode preservation, paragraph
structure, and elapsed extraction time. Do not claim header/footer removal or
automatic cover-page recognition. The approved preview renders only a
requested page and must not block editing or extraction. Both operations use
the selected in-memory `File` and local PDF.js worker; each operation opens and
destroys its own PDF.js loading task rather than persisting PDF bytes or a
document proxy.

## Finalization and confidential mapping

Create bundle and mapping rows from the same frozen snapshot. The bundle
contains only M3 fields and exact confirmed text; offer it as a JSON download
as well as direct M4 import. The UTF-8 CSV contains
`bundle_id`, `reflection_id`, `reflection_label`, and `original_filename`;
quote/escape CSV fields and neutralize spreadsheet formulas in exported cells
without changing the filename retained in the draft. Offer the mapping download before draft cleanup and explain in German that it
may identify students and must be kept securely. A download click cannot prove
the file was retained, so require explicit lecturer acknowledgement before
cleanup. Cleanup is permitted only after mapping acknowledgement and either
successful M4 import or explicit JSON secure-storage acknowledgement. Remove
only documents represented by the frozen bundle; preserve deferred documents.

Persist transfer state before releasing the M5 lock. M4's bundle import is
idempotent for the same lecturer/reflection IDs: a retry after successful M4
import but failed M5 cleanup reuses the exact bundle and IDs, so existing
research sessions are recognized rather than duplicated. M4 imports new
sessions atomically; an import failure leaves the pending preparation snapshot
available. Remove only transferred documents after cleanup succeeds; preserve
deferred and failed documents.

## Privacy and failure boundaries

PDF bytes, filenames, hashes, raw extraction, and draft text remain in memory
or the browser's local IndexedDB as specified above. Requests for locally
hosted application assets (including the PDF.js worker) are permitted.
Preparation must never transmit student document data—PDF bytes, filenames,
extracted or edited text, hashes, or mapping rows—to any backend or external
origin. Verify request destinations and payloads in browser network
inspection. Local drafts can contain personal information; warn before use
and explain that browser storage is not a backup. Surface quota, permission,
lock, validation, extraction, and workspace-import failures without discarding
the draft.

## Feasibility spike results

**Run date:** 2026-11-30  
**Browser:** VS Code 1.147.0, Electron 43.8.9 / Chromium 150.0.7871.250  
**PDF library:** `pdfjs-dist` 6.5.438, temporarily installed for this spike  
**Test method:** Select the local files in a browser file input, parse each
independently with `getDocument({ data })`, extract the selected pages with
`getTextContent()`, and compare normalized word tokens with the supplied
references. Text items were joined in PDF.js item order (`hasEOL` becomes a
line break); no layout or header/footer cleanup was applied. Render the first
page of each readable PDF, then render 30 pages repeatedly from the
three-page fixture.

### Corpus and observed extraction

The supplied corpus contains 16 synthetic PDFs: 14 text PDFs, one image-only
PDF, and one password-protected PDF. Its README states that the text PDFs were
exported from generated DOCX using LibreOffice, not Microsoft Word. I also
included one malformed 25-byte PDF as a negative control. No real student
data was used.

| Check | Observed result |
| --- | --- |
| Expected body text and reading order | All 14 text PDFs had 100% reference-token coverage and 100% expected-token order when the full intended body pages were selected. The score is token-based, not exact-byte equivalence. |
| Cover/page ranges | The page-2 selection for the cover fixture and pages 2–3 for the cover/page-number fixture returned the expected body text. For the four-page range fixture, pages 3–4 intentionally omitted the first body page (67% token coverage, 66% order); pages 2–4 returned 100% for both. |
| Unicode | All 18 tested markers were present, including German umlauts/ß/ẞ, curly quotes, subscripts, Greek letters, arrows, micro sign, and accented Latin text. This is a fixture check, not a guarantee for every font encoding. |
| Paragraphs and layout | Paragraph boundaries were not reconstructed: examples with 5 body paragraphs per page produced one blank-line text block per page. PDF.js retained line breaks, but line wrapping and paragraph boundaries were not equivalent. Headers, footers, and page numbers remained in extracted text. Table/column content was flattened to text; visual row/column semantics were not represented. |
| Manual correction estimate | Not measured with lecturers. Based on the observed output, budget roughly 1–3 minutes per ordinary page to restore paragraph breaks, remove repeated headers/footers, and review text; allow an additional 3–8 minutes for a table/column document. These are planning estimates, not usability results. |
| Extraction time | Median 135.6 ms and p95 143.6 ms across the 14 text PDFs in this browser. This includes PDF open/parse and selected-page text extraction, but excludes preview and human review. |
| Preview | First-page rendering succeeded for all 15 unencrypted PDFs, including the image-only control: median 8.4 ms, p95 10.0 ms. Thirty repeated renders of the three-page fixture had no failures (median about 6.9 ms; maximum 13.7 ms). |
| Browser responsiveness | No observed long task over 50 ms; maximum 5 ms heartbeat gap was 8.1 ms during the batch. The spike had no text editor, so editor responsiveness while previewing was not measured. |
| Unsupported files | Image-only input returned zero text; the encrypted PDF raised `PasswordException` (“No password given”); the malformed control raised `InvalidPDFException`. All 17 files were processed independently, with no page errors. |
| Network boundary | The instrumented run recorded 66 GET requests, all to the local test origin for app/dev assets, the PDF.js worker, and synthetic manifest/reference files. No external-origin requests, POSTs, or request bodies were observed. The PDF bytes were supplied through the browser file input and were not uploaded. |

### Bundle-size measurement

A production build with a dynamic PDF.js import was compared with a baseline
using the same temporary Vite 8.4.0 installation. The existing main JS chunk
was 520.38 kB / 153.68 kB gzip before the import and 520.47 kB / 153.73 kB
gzip with it: an increase of about 0.09 kB / 0.05 kB. PDF.js was emitted as a
separate 444.22 kB / 133.59 kB gzip chunk. The worker was a separate 1,271.91
kB asset (about 379.58 kB with gzip). The locked frontend build before the
temporary dependency install used Vite 8.3.2 and had a 519.84 kB / 153.32 kB
gzip main chunk; it already emitted the existing >500 kB warning.

This is build-size evidence for a dynamic import, not a production-browser
network trace. The completed implementation defers the PDF.js chunk and worker
until the lecturer selects a PDF or requests a preview.

### Limitations and recommendation

**Preliminary recommendation: PDF.js extraction and on-demand preview are
technically feasible for this synthetic Word-like corpus, with mandatory
manual review and correction.** Extraction completeness/order, page selection,
Unicode markers, and preview performance were good in this single browser.
Paragraph reconstruction, repeated header/footer removal, and table/column
semantics are not reliable automation outcomes; leave these to the lecturer.
Treat an empty extraction as unsupported text/OCR input and report password
and parse errors per document.

The corpus is not Microsoft Word-exported, only one browser was tested, and
manual correction effort was estimated rather than user-measured. Before
final M5 acceptance, supplement the synthetic corpus with approved Word-exported
documents and measure correction effort with a lecturer. The feasibility spike
alone did not authorize implementation; the later M5-D01/M5-D03 approval and
full implementation authorization did.
