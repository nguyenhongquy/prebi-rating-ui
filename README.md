# M9-WP5 CR01 focused checkpoint — failed

Authority: issue #46 Gate A comment 7522209166 and CR01 comment 7525312084. CR01 superseded A2 and permits normalization only of ASCII spaces and tabs in temporary PDF presentation text; other whitespace and Unicode must not be normalized away. **Stop condition reached; no WP5 implementation or renderer adoption.** This observation concerns the tested React-PDF 4.9.2 + Figtree combination; it does not establish that React-PDF cannot work with a suitably licensed font or fallback. No such solution was investigated after the failure.

## Decisive failure

The source `A\u00a0B C\u2003D` and presentation string are identical. In [whitespace.pdf](whitespace.pdf), page 9, the em space U+2003 has zero visible horizontal advance between `C` and `D`: PDF.js reports the preceding item ending at x=78.036 pt and the `D` item starting at x=78.036 pt. The [page render](whitespace-page-9.png) shows `CD` adjacent. Figtree Regular has a nonzero glyph for U+00A0 but no glyph for U+2003 (`fontkit` reports glyph 0 and `hasGlyphForCodePoint` false). This is a visible dropped whitespace/glyph, not the explicitly allowed ASCII normalization or merely extraction normalization.

`verify-nonascii.mjs` asserts a positive visible gap and exits **1**; its [sanitized transcript](nonascii-failure.txt) replaces only the local checkpoint path with `<checkpoint>` for publication. The original transcript remains preserved locally. The initial `run.mjs` prints “checkpoint assertions passed”, but its original assertions did **not** check this non-ASCII visual gap. Treat that output as partial checks only; the overall checkpoint **failed**.

## Partial successful observations

- The 180-space and 50-tab fixtures render and extract `Before After` in order after the authorized ASCII normalization. Leading ASCII whitespace and ordinary tab/space runs normalize; source fixture objects remain unchanged.
- Explicit paragraph breaks are visible: two blank lines separate Alpha and Beta (48.6 pt baseline difference); Gamma follows at 16.2 pt. German punctuation and a combining acute render; PDF.js extraction composes the latter to `é`.
- The [navigation PDF](navigation.pdf) has 4 pages and links individually to S1–S4. Actual destinations (page, x, y): S1 `(1,48,777.690018)`, S2 `(1,48,745.290016)`, S3 `(2,48,793.890015)`, S4 `(4,48,534.690002)`. Each is 9.5 pt above its segment context baseline; S3 begins on page 2 after the forced boundary, its context repeats on continuations, and all 720 numbered words extract once in order.
- Browser generation and local fonts were served from loopback only; no external request was attempted. PDF.js emitted `standardFontDataUrl` warnings, retained in the transcript. Chromium 159.0.8154.6, Playwright 1.65.1, PDF.js 6.5.438, Node 26.13.1, React 19.3.0, React-PDF 4.9.2 and Figtree Regular were used. This is not a production or independent verification.

PDF hashes:

```
bece215bd2ed57bb6c2979f7544011df5f983f8b0173b20a553062c45c755ded  whitespace.pdf
08fa1dfd46d940def7ef350e259b96e776ab741f74fea3255e88068c593e38fa  navigation.pdf
```

## Reproduction

Using the baseline checkout at `0b9b975d1226ff4eeb71c1b98bd7aee8359d4b84`, the prior separate React-PDF feasibility checkout at `780b9e3dab37f3b3cb1d878417f7e5fe8fc379c9` (renderer 4.9.2) with their lockfiles installed, and a separate Playwright 1.65.1 installation:

```sh
WP5_BASELINE_REPO=<baseline-checkout> \
WP5_RENDERER_REPO=<react-pdf-feasibility-checkout> \
WP5_PLAYWRIGHT_REPO=<playwright-install-prefix> \
node <checkpoint-directory>/run.mjs

WP5_BASELINE_REPO=<baseline-checkout> \
node <checkpoint-directory>/verify-nonascii.mjs
```

The first command generates two PDFs and JSON/PNG evidence and checks only the partial successes; the second reads the generated PDF and **must fail** for the measured counterexample. Run in a copy if retaining evidence. The source [probe.mjs](probe.mjs), [runner](run.mjs), [extraction/results](results.json) and original partial run [output](output.txt) are included.

## Earlier evidence and target state

The prior Stage A/A.1 synthetic evidence remains at immutable commit `9becb02af74a374f242f3c686b9338cd05297028`. The interrupted A2 pdfmake investigation was discontinued on receipt of CR01; its three already generated synthetic PDFs, fixture/runner, results and audits are retained under [a2/](a2/). These are incomplete observations, not a pdfmake verdict or implementation. No further alternative-renderer testing was performed.

The target repository was verified clean at branch `m5-uat-improvements`, commit `0b9b975d1226ff4eeb71c1b98bd7aee8359d4b84`, before and after the checkpoint. During the interrupted A2 setup, an npm command inadvertently ran in the target checkout. Its two tracked manifest changes were restored to HEAD, its 16 newly created package directories were removed, and the corresponding entries were removed from npm's ignored `node_modules/.package-lock.json`; this untracked cache file was rewritten and cannot be guaranteed byte-for-byte identical to its earlier state. The separate A2 checkout holds the isolated pdfmake installation. No production source, committed lockfile or research record was changed.

No Stage B/C code, dependency adoption, production build/regressions, full font coverage, performance, cross-browser verification or human acceptance is claimed. Gate B remains mandatory. Human direction is required before proceeding.
