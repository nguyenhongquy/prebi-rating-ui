# M9-WP5 CR03 bounded checkpoint: FAIL

Authority: #46 comments 7522209166, 7525312084, 7525549197, 7525877110;
#16 comments 7525437952 and 7525908812. This was an isolated synthetic
checkpoint, not production implementation, renderer adoption or acceptance.
The existing CR02 fixture and runner were copied and extended; prior evidence
at `9becb02af74a374f242f3c686b9338cd05297028`,
`e3b1dcef12fb57b85b2efc7f6b0ba6268ee439e1` and
`dea90cbd1d5628d91c2428d2e4f7b979b3e616fb` is unchanged.

## Blocking result

The known source `Grüße 漢字 😀 Ende` rendered and extracted correctly with
explicit per-grapheme font choices: Figtree for Latin, Noto Sans CJK SC for
Han, and Noto Emoji for the face. The [actual PDF](whitespace.pdf) page 10
and [render](whitespace-page-10.png) show the expected characters without
the prior overlapping or stray glyphs. PDF.js positions give `漢字` at
x=84.156, width 24; `😀` at x=111.12, width 15.234375; and `Ende` at
x=129.318375, width 27.384 pt.

**The required long-word regression failed.** The fixture contains 60
consecutive `W` characters between `Start` and `Ende`. In page 12 of the
actual PDF only 48 `W`s are extracted; its text starts at x=48 pt and ends at
x=596.921 pt, beyond the approximately 595.28 pt A4 page width. The
[page render](whitespace-page-12.png) shows it clipped at the right edge.
The existing CR02 hyphenation callback returns the whole word unchanged.
The test runner asserted completeness and exited 1. This is visible content
loss, not permitted extraction normalization. It is a finding in this probe
configuration, not a proof that React-PDF cannot support long words.
The stop condition was applied; no workaround or additional renderer/font
exploration was undertaken after this failure.

## Other measured observations

- The 180-space and 50-tab fixtures yield `Before After`; explicit blank
  lines, German punctuation and combining acute pass the existing assertions.
  PDF.js composes the input `e\u0301` to `é` in extraction.
- The CR02 U+2003-to-space substitution produced `A B C D`, width 41.256 pt;
  the same-font control `A B CD` measured 38.292 pt. The actual extra
  advance is 2.964 pt. NBSP was retained in the presentation source.
- The mixed `Grüße αβ Привет ∑ Ende` sample appears and extracts in order
  using Figtree, Noto Sans and Noto CJK; PDF.js items have nonoverlapping
  adjacent positions. A single screenshot is not a full typography audit.
- Sample preflight rejection was observed before PDF generation for
  U+10FFFF, `👩‍🏫` and the unapproved combining sequence `a\u0308`.
  Noto Emoji's cmap covers the ZWJ example and its fontkit shaping produces
  a single glyph, but the probe deliberately rejects all unverified
  multi-code-point graphemes except the tested `e\u0301`. It uses
  `Intl.Segmenter`, a restrictive repertoire and fontkit glyph/shaping
  checks, not cmap alone. **General reliability is not established**:
  the guard has no comprehensive rendered-PDF fidelity/overflow postflight,
  and the accepted long word nonetheless produced a clipped PDF. The guard
  is scratch evidence only, not a production-ready solution. No schema or
  stored input was restricted.
- Navigation assertions completed before the failure: four distinct links
  S1-S4, 720 words once in order, S3 after a forced boundary on page 2,
  repeated continuation context. `(page,x,y)` in points: S1
  `(1,48,777.690018)`, S2 `(1,48,745.290016)`, S3 `(2,48,793.890015)`,
  S4 `(4,48,534.690002)`. Each target was within 30 pt above the first
  corresponding context item. Fixture strings remained unchanged and no
  external browser requests were attempted.
- `results.json` and page images were saved before the final long-word
  assertion. Guard outcomes are recorded, but the runner's subsequent guard
  assertion was not reached. The failure is not an overall pass.

## Fonts and dependency implications

Local font files were loaded over loopback only. No font files were added to
the production checkout. Hashes and exact downloads:

| Font | Version / outline | Bytes | SHA-256 | Source |
|---|---|---:|---|---|
| Figtree Regular | 2.002 / TTF glyf | 40,140 | `4e2e9876c4a908c2cbe410ceb648e4724464a84492bd49cb2d6e7b0d3f769a66` | baseline `public/fonts/Figtree/Figtree-Regular.ttf` |
| Noto Sans Regular | 2.008 / TTF glyf | 569,208 | `b85c38ecea8a7cfb39c24e395a4007474fa5a4fc864f6ee33309eb4948d232d5` | [notofonts/noto-fonts pinned revision](https://raw.githubusercontent.com/notofonts/noto-fonts/ffebf8c1ee449e544955a7e813c54f9b73848eac/hinted/ttf/NotoSans/NotoSans-Regular.ttf) |
| Noto Sans CJK SC Regular | 2.004 / OTF CFF | 16,437,364 | `2c76254f6fc379fddfce0a7e84fb5385bb135d3e399294f6eeb6680d0365b74b` | [notofonts/noto-cjk pinned revision](https://raw.githubusercontent.com/notofonts/noto-cjk/f8d157532fbfaeda587e826d4cd5b21a49186f7c/Sans/OTF/SimplifiedChinese/NotoSansCJKsc-Regular.otf) |
| Noto Emoji | 3.002 / variable TTF glyf, wght 300–700 default 400 | 1,982,596 | `de6c18832938afc99caf132b39d6a30a19bac7f2e812e28db2535b4608d27551` | [google/fonts pinned revision](https://raw.githubusercontent.com/google/fonts/1179807583d55291a13604e30b6affd988d08bb4/ofl/notoemoji/NotoEmoji%5Bwght%5D.ttf) |

All four have SIL OFL licenses. The Noto license copies and emoji provenance
are included; Figtree's license is in the baseline. The three Noto files add
18,989,168 raw asset bytes; all four total 19,029,308 bytes. This is not a
measured production bundle or peak-memory figure. The actual whitespace PDF
is 78,273 bytes and contains `/FontFile2` subsets for Figtree, Noto Sans
and Noto Emoji and `/FontFile3` CFF subset for Noto CJK; browser/PDF.js
inspection is sampled, not cross-browser compatibility proof.

React-PDF 4.9.2 and fontkit 3.0.0 were reused from the separate feasibility
checkout. Fontkit is MIT-licensed and already present there as a transitive
dependency; this scratch probe imports it directly, which would require an
explicit reviewed dependency and bundle assessment before any future
production use. No package manifests changed. The inherited moderate
`ajv -> fast-uri@3.1.8` advisory remains unresolved.

## Reproduction

Use an isolated baseline checkout at
`0b9b975d1226ff4eeb71c1b98bd7aee8359d4b84`, the existing renderer checkout at
`780b9e3dab37f3b3cb1d878417f7e5fe8fc379c9` with React-PDF 4.9.2 and
fontkit 3.0.0, a baseline dependency installation with Vite/PDF.js/canvas,
and Playwright 1.65.1. Download the three exact files linked above into the
isolated checkout as `public/fonts/cr03/NotoSans-Regular.ttf`,
`NotoSansCJKsc-Regular.otf` and `NotoEmoji-wght.ttf`, and verify hashes.
Run in a copy to preserve evidence:

```sh
WP5_BASELINE_REPO=<isolated-baseline-checkout> \
WP5_TOOLS_REPO=<baseline-dependency-installation> \
WP5_RENDERER_REPO=<react-pdf-feasibility-checkout> \
WP5_PLAYWRIGHT_REPO=<playwright-install-prefix> \
node <checkpoint-directory>/run.mjs
```

The command writes synthetic PDFs, measurements and page images and exits 1
at the long-word assertion. Chromium 159.0.8154.6, Node 26.13.1,
React 19.3.0 and PDF.js 6.5.438 were used. The isolated checkout had no
installed dependencies: Vite's unrelated source dependency scan warned and
skipped prebundling, while the probe loaded its explicit aliases and generated
the actual PDFs. PDF.js emitted standard-font-data warnings. The published
transcript redacts local path prefixes, not results.

PDF SHA-256:

```text
cc1a0bb51a5fda3a7d5ac9aab933d5bee81b879c218182950c667350524aa642  whitespace.pdf
3f4ffa7043d6e4cfc1fa589fa70b6026c4ead749692c60d5609fb476dd4a8694  navigation.pdf
```

## State and budget

The target remote and local branch matched the exact baseline before testing;
the target worktree remained tracked-clean afterward. `npm ls --all
--omit=optional` exited 0 both before and after; tracked manifests matched
HEAD; the rewritten ignored hidden npm lock had no extra or
version-mismatched package entries versus the tracked lock. Those checks do
not prove byte-identical installed files or hidden cache relative to the
earlier A2 state. No install or unrelated upgrade occurred in the target.
The evidence-only initial commit's `git diff --check` reported whitespace in
the verbatim Figtree license copy (CRLF and an existing trailing space) and
Noto Emoji license copy (an existing trailing space); the upstream license
texts were retained unmodified.

The checkpoint began no earlier than the 18:52:53 +0100 user handoff and
failed at 18:56:37 (3m44s maximum elapsed); the 30-minute cap was not reset.
From the original 18:34:56 fast-track start, 21m41s had elapsed at failure;
reporting and waiting continue counting toward the original 22:34:56
deadline, and the final 30-minute review reserve remains protected. Human
controls the deadline.

No WP5 B/C, WP6–WP8 implementation, full regression/build, dependency
adoption, comprehensive font coverage, independent review or Gate B
acceptance is claimed. All upstream human obligations remain outstanding.
Stop and await renewed human authorization.
