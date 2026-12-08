# M9-WP5 CR02 focused checkpoint: failed

Authority: issue #46 Gate A comment 7522209166, CR01 7525312084 and CR02
7525549197; fast-track authorization #16 comment 7525437952. The checkpoint
failed on substantive Unicode fidelity. Implementation and adoption stopped;
no WP5-WP8 work or Gate B acceptance is claimed.

## Result

The only new presentation substitution was U+2003 EM SPACE to U+0020 SPACE,
before CR01's per-line ASCII space/tab collapse and trimming. No source was
mutated; other Unicode spacing was not substituted. The original fixture
`A\u00a0B C\u2003D` produced `A\u00a0B C D`. In the actual
[whitespace PDF](whitespace.pdf), page 9, PDF.js extracted `A B C D` with
width 41.256 pt. In the preserved CR01 PDF the same line occupied 38.292 pt:
`A B C` ended at x=78.036 pt and `D` started there. The 2.964 pt increase,
actual extraction and page 9 render demonstrate visible separation for
this sampled case. The 180-space and 50-tab fixtures, paragraph breaks,
German punctuation and combining acute also passed the existing assertions.

However, the supplemental substantive-Unicode fixture
`Grüße 漢字 😀 Ende` produced page 10 of the actual PDF with the Han
characters and emoji absent, a stray `"W` and overlapping `Ende` rather than
the source content. PDF.js extracted `Grüße   "W Ende`; the rendered
[page 10](whitespace-page-10.png) confirms visible corruption. The required
assertion exits 1. This is not a permitted whitespace or extraction-only
normalization. Reflection/feedback segment contracts allow strings without a
restriction to Figtree's glyph repertoire. No other font or renderer was
investigated. This is evidence for the tested React-PDF/Figtree setup, not
proof that React-PDF cannot meet the requirements with an authorized font.

Before that final assertion, the existing actual-PDF navigation checks
passed: 4 pages, links S1-S4, 720 numbered words once in order, S3 on page 2
after a forced boundary, and repeated continuation context. Destinations
`(page,x,y)` in points: S1 `(1,48,777.690018)`, S2 `(1,48,745.290016)`,
S3 `(2,48,793.890015)`, S4 `(4,48,534.690002)`. Each target lies within
30 pt above the corresponding first context text. All sampled source
fixtures remained unchanged and no external browser request was attempted.

## Reproduction and evidence

Using the target baseline with its existing lockfile-installed dependencies,
the separate React-PDF feasibility checkout at
`780b9e3dab37f3b3cb1d878417f7e5fe8fc379c9`, and an existing Playwright
installation:

```sh
WP5_BASELINE_REPO=<baseline-checkout> \
WP5_RENDERER_REPO=<react-pdf-feasibility-checkout> \
WP5_PLAYWRIGHT_REPO=<playwright-install-prefix> \
node <checkpoint-directory>/run.mjs
```

Run in a copy to preserve evidence. The command renders both PDFs in Chromium,
checks actual text positions/navigation, writes `results.json` and page
images, then exits **1** on the substantive-Unicode assertion.
`output.txt` redacts the local path only. PDF.js emitted standard-font-data
warnings. Node 26.13.1, Chromium 159.0.8154.6, Playwright 1.65.1,
PDF.js 6.5.438, React 19.3.0, React-PDF 4.9.2 and local Figtree Regular
were used. These are synthetic browser-local probes, not production results.

SHA-256:

```text
e753249ea0bbe177192501226be5d33d0e25cdb2355b9cc222316efe5ea3b0cc  whitespace.pdf
8d3a5612ef803d05c9fd2ae9a9dc18bacef53946519fa6f1a9cd83842e481d51  navigation.pdf
```

Existing evidence is preserved at commits
`9becb02af74a374f242f3c686b9338cd05297028` (Stage A/A.1) and
`e3b1dcef12fb57b85b2efc7f6b0ba6268ee439e1` (CR01 and partial A2).

## State and limits

The target branch remained tracked-clean at
`0b9b975d1226ff4eeb71c1b98bd7aee8359d4b84`. `npm ls --all
--omit=optional` exited 0; tracked package manifests matched HEAD; entries
in the altered ignored npm hidden lock matched tracked lockfile package
versions with no extra entries. These checks do not prove installed files or
the hidden lock are byte-identical to their pre-A2 state. No dependency
installation or upgrade occurred during this checkpoint. The prior inherited
`fast-uri` advisory remains unresolved.

Conservatively counting the shared 240-minute budget from the fast-track
authorization timestamp 2026-12-08 18:34:56 +0100, the checkpoint failure
occurred at 18:41:58, 7 minutes 2 seconds elapsed. The prior-authorized
30-minute review reserve remains mandatory; the human controls the deadline.
The copied-fixture checkpoint started 18:41:08 and failed at 18:41:58, within
15 minutes. Reporting time continues to count. These figures do not reset the
budget or grant additional implementation time.

No full regression/build, dependency adoption, capacity or cross-browser
verification was performed in this failed checkpoint. Existing M8/WP3/WP4
human obligations and the independent combined review and human Gate B remain
outstanding. Human direction is required before proceeding.
