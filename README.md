# M9-WP5 CR04 final bounded checkpoint: FAIL

Authority: #46 comments 7522209166, 7525312084, 7525549197, 7525877110,
7526684255; #16 comments 7525437952 and 7526688365. No production
implementation, adoption or Gate B acceptance. Independent review and
renewed human authorization remain required. The human must reconsider the
architecture after failure; no further recovery was initiated.

## Decisive failure

The browser-local postflight prototype failed before releasing a validated
PDF. `releaseValidated` called `document.destroy()` on PDF.js 6.5.438's
document proxy; that method is not present and the browser threw
`TypeError: document.destroy is not a function`. The cleanup error can mask
an earlier postflight exception. No successful validated release or reliable
postflight was demonstrated, and the negative tests were not reached. This is
a defect in this scratch prototype, not proof that PDF.js or React-PDF
cannot support postflight. The stop condition was applied; no repair or
further renderer exploration followed the failure.

## Acceptance status

| Criterion | Status and evidence |
|---|---|
| AC01 | F1 partial positive: 60/60 `W` extracted in order and the actual [page](f1-final/whitespace-page-12.png) wraps; no validated release. |
| AC02 | F1 partial positive: 100/100 `W` and 30/30 `A漢字😀` repetitions extracted; sampled item rightmost x was 543.36 and 544.942 pt respectively, within the 547.38 pt right-margin tolerance. See [100 W](f1-final/whitespace-page-15.png) and [mixed token](f1-final/whitespace-page-16.png). No production guarantee. |
| AC03 | F1 known Han/emoji, mixed scripts, whitespace, German punctuation and combining acute assertions passed. No postflight-validated release. |
| AC04 | F1 composed and decomposed `äöü ÄÖÜ` render and extract as expected; PDF.js extraction composes the decomposed form to NFC. See [page](f1-final/whitespace-page-14.png). |
| AC05 | Not met: missing, duplicate, reordered and overflow negative tests were coded but not reached because the positive postflight crashed. |
| AC06 | Not met: F1 preflight rejects sampled U+10FFFF, `👩‍🏫` and `q\u0308` before PDF generation, but postflight reliability and rejection of corrupt output were not demonstrated. |
| AC07 | F1 navigation assertions passed: four links, forced boundary, continuation and 720 words. Actual `(page,x,y)` targets: S1 `(1,48,777.690018)`, S2 `(1,48,745.290016)`, S3 `(2,48,793.890015)`, S4 `(4,48,534.690002)`. The postflight navigation check was not reached. |
| AC08 | F1 sampled fixture objects were unchanged; no external browser request. No source, approval or research data was modified. |
| AC09 | Partially documented: CR03's candidate fonts total 19,029,308 raw bytes including Figtree; Noto files add 18,989,168 bytes. Font loading, validation overhead, bundle impact and sampled memory were not returned before the crash and remain unmeasured. |
| AC10 | This reproducible evidence is isolated; target baseline remained unchanged. Earlier CR03 evidence remains at `41909b180d7f72e701ea5a82cbcb72a6274913a9`. |

F1 uses the public `Font.registerHyphenationCallback` with
`{string, hyphen: null}`. Runs longer than 35 graphemes are offered
grapheme break opportunities; shorter runs are retained whole. This threshold
is only a probe, not proof that every font run fits. Figtree is primary with
explicit Noto Sans, Noto CJK and Noto Emoji selection. Preflight uses a
restrictive repertoire, `Intl.Segmenter`, fontkit coverage and shaping; it
does not establish universal Unicode correctness. The unfinished postflight
tries to check exact NFC/NBSP-normalized text, explicit paragraph line geometry,
allowed line-wrap boundaries, page margins, and navigation; it is not
validated or production-ready. No blanket whitespace or punctuation removal
is authorized.

An initial F1 assertion counted 39 instead of 40 `word` occurrences because
its inherited extraction helper inserted a space between `wo` and `rd` at a
permitted line wrap. The [first run](f1-initial/phase-f1.txt), PDF and items
were preserved. Direct inspection showed all 40 words; the revised callback
kept short words intact and the F1 regression runner subsequently exited 0.
F1 success does not supersede the F2 failure.

## Reproduction and evidence

All data is synthetic. Use an isolated baseline checkout at
`0b9b975d1226ff4eeb71c1b98bd7aee8359d4b84`; copy the three pinned licensed
font files from the [CR03 evidence](https://github.com/nguyenhongquy/prebi-rating-ui/blob/41909b180d7f72e701ea5a82cbcb72a6274913a9/README.md)
into `public/fonts/cr03/`, verifying the hashes there. Use the existing
React-PDF checkout at `780b9e3dab37f3b3cb1d878417f7e5fe8fc379c9` with
React-PDF 4.9.2 and fontkit 3.0.0, an existing baseline Vite/PDF.js/canvas
installation, and Playwright 1.65.1. Run in a copy:

```sh
WP5_BASELINE_REPO=<isolated-baseline-checkout> \
WP5_TOOLS_REPO=<baseline-dependency-installation> \
WP5_RENDERER_REPO=<react-pdf-feasibility-checkout> \
WP5_PLAYWRIGHT_REPO=<playwright-install-prefix> \
node <checkpoint-directory>/run.mjs
```

The top-level runner is the failed browser-local F2 prototype and exits 1;
its sanitized transcript is [phase-f2.txt](phase-f2.txt). The separate
`f1-final/run.mjs` and `f1-final/probe.mjs` are the earlier partial-success
runner and fixtures. F1 PDFs, `results.json`, relevant page images, initial
F1 artifacts and both runners are included. F2 did not persist its temporary
in-browser PDFs before the failure. Run in a copy to avoid overwriting F1.

F1 PDF SHA-256:

```text
69f2cf11843bcd308122609a8ac5503cc2e3f2cac4b8211d084fbe103b647c6d  f1-final/whitespace.pdf
744186983928ae8ca27d3dde98bd5ea4fed7e4f4a013410f3d84fe712ab15871  f1-final/navigation.pdf
```

F1 used Chromium 159.0.8154.6, Playwright 1.65.1, PDF.js 6.5.438, Node
26.13.1 and React 19.3.0; PDF.js emitted standard-font-data warnings. Its
first Vite scan skipped unrelated project prebundling because the isolated
checkout had no installed dependencies. F2 failed before any metrics could
be returned. Candidate font versions, pinned sources, hashes, sizes and SIL
OFL license copies are documented in the preserved CR03 evidence; fontkit
3.0.0 is MIT and a direct production import would require separate dependency
review. The inherited `ajv -> fast-uri@3.1.8` advisory remains unresolved.

## State and budget

Before testing, target local and remote were on `m5-uat-improvements` at the
exact baseline; tracked worktree remained clean afterward. `npm ls --all
--omit=optional` exited 0 before/after, tracked manifests matched HEAD, and
the rewritten ignored hidden npm lock had no extra/version-mismatched entries
versus the tracked lock. Those checks do not prove byte-identical cache or
installed files relative to the prior A2 state. No target install, source or
manifest change occurred.
Copies of the font license files are retained verbatim; the evidence-only
git diff check reports their existing CRLF/trailing whitespace.

The user handoff was 19:22:15 +0100; F1 partial success completed at
19:31:40, 9m25s after handoff. **The nominal five-minute F1 allocation was
exceeded**, a deviation; the overall 25-minute cap was not reset. F2 failed
at 19:33:41, 11m26s after handoff and 58m45s after the original 18:34:56
shared-budget start. Reporting and waiting continue counting toward the
original 22:34:56 deadline; the 30-minute review reserve remains binding.
No full regression/build, broad Unicode coverage, performance, cross-browser
verification, combined independent review or human Gate B is claimed.
