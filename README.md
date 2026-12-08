# M9-WP5 Stage A.1: synthetic renderer investigation

## Result

**Blocked; no renderer adoption or WP5 implementation is recommended on this evidence.** The sampled navigation checks succeeded, and a small public-API inline-spacing approach improved common whitespace cases, but it lost a following word after a long tab run. Other tested small adaptations produced compressed spacing, missing-glyph boxes or clipping. The fidelity requirement cannot be declared met. These are counterexamples, not a proof that every possible public-API approach fails. Do not interpret them as Gate B acceptance. Await human direction; alternative renderers require separate authorization.

Authority: issue #46, Gate A comment 7522209166 and Stage A.1 comment 7523267822. Focused experimentation ran 2026-12-08 17:21:21–17:44:49 +0100, **23 minutes 28 seconds**, within the 60-minute budget. All fixtures and outputs are synthetic. Target branch `m5-uat-improvements` remained clean at `0b9b975d1226ff4eeb71c1b98bd7aee8359d4b84`. No production code, dependencies, research data or authoritative source strings were changed.

## Evidence

- [Whitespace PDF](whitespace.pdf) (13 pages); [fixture and adaptation source](whitespace.mjs).
- [Navigation PDF with inline adaptation](navigation-adapted.pdf); [source](navigation-adapted.mjs).
- [Navigation control PDF](navigation.pdf); [source](navigation.mjs).
- [Extraction positions and observations](results.json), [final command output](run-output.txt), [runner and assertions](run.mjs).
- [Rendered whitespace page 7](whitespace-page-7.png), [page 13](whitespace-page-13.png), [adapted navigation page 1](navigation-adapted-page-1.png), [page 2](navigation-adapted-page-2.png). PNGs are PDF.js canvas renders, not browser screenshots.
- Preserved prior Stage A [navigation PDF](previous/wp5-stage-a-browser.pdf), [whitespace PDF](previous/wp5-stage-a-browser-whitespace.pdf), [provenance](previous/PROVENANCE.txt) and [baseline](previous/wp5-stage-a-audit.json) / [candidate](previous/wp5-stage-a-candidate-audit.json) audit JSON.

The prior PDFs, source probes and audit JSON were copied before experiments; originals remain untouched locally. Prior raw command transcripts were not retained, so the provenance observations are reported from the earlier session, not reconstructed as new execution. Prior scripts with machine-specific paths remain preserved locally; the published runner is the new portable A.1 runner. Generated PDF timestamps may make file hashes differ on reproduction.

SHA-256 of newly executed evidence:

```
2d234581620e49634cf13b7acbcbd00cc31437d8ef2a29addcd130fe86721a5d  navigation-adapted.pdf
00904152f366a92175d0bc2a158eacaa300bebae77560a5932434cacfa284a76  navigation.pdf
f7ce84c27baaa34f869e3ab51f850feb753cbddd22499bbf1fdc704dc087610e  whitespace.pdf
4b6511f94f9098b6a06be57e9400ff113789ac2cd0fd331caf9449f2a8deae5a  previous/wp5-stage-a-browser.pdf
b0260bae86ce0199de8d8dbfb310f4c8ae9341ac1962bf2b80cff614383282a3  previous/wp5-stage-a-browser-whitespace.pdf
```

## Whitespace and extraction

Each PDF page shows native rendering, a deliberately simple fixed-column layout (`Adapted`), inline text advance, and grouped whitespace-run spans. The original source strings remain unchanged; splitting them for presentation does not modify them. Inline advance sets Figtree 12 pt `textIndent` to 2.964 pt per leading ASCII space and applies public `Text` `letterSpacing` to tabs, using a fixed **11.856 pt per tab**, not alignment to tab stops. The fixed-column alternative uses 96 pt columns and is not a generally correct tab-stop algorithm.

| Page / case | Actual outcome |
|---|---|
| 1 leading | Native `Alpha`, `Beta`, `Gamma` all start x=48 pt; inline starts at 59.856, 48, 53.928, as required for 4, 0, 2 spaces. Grouped spans lose this indentation. |
| 2 repeated spaces | Different gaps are visible; PDF.js may extract different source counts as the same single space even when widths differ. |
| 3 tabs | Native has zero tab advance. Inline gives measured 11.856 pt per tab, including two consecutive tabs; fixed columns align these short examples. |
| 4 blank/trailing | Two blank lines visually preserved; `Alpha`–`Beta` baselines differ by 48.6 pt. Trailing blanks are not independently visible and were absent from extraction; source remains unchanged. |
| 5 segment boundary | Two nested source spans ending/starting with two spaces give an 11.856 pt visible gap. This is an inline-span sample, not proof for every segment-boundary arrangement; the navigation PDF separately shows adjacent real segment blocks. |
| 6–7 wrapping | Ordinary wrapped text is visible; fixed tab columns wrap the prefix prematurely and overflow the page, while inline advance retains text flow in this sample. |
| 8–10 Unicode/mixed/edge | `e` + combining acute visually appears as `é`; PDF.js returns composed `é` even with `disableNormalization`. German punctuation and blank lines are visible. Inline handles the sampled leading spaces/tabs and a tab at an automatic wrap; this is not exhaustive Unicode/font coverage. |
| 11–12 long whitespace | 180 leading spaces produce a blank line followed by left-aligned text, not the simple indentation model. With 180 internal spaces, PDF.js measures a 435.776 pt gap versus the 533.52 pt sum of source-space advances; the run is not faithfully represented across the wrap. |
| 13 long tab run | For `Before` + 50 tabs + `After`, inline rendering does not visibly display or extract `After`; the expected tab advances alone total 592.8 pt. Grouping runs yields visible missing-glyph boxes, `\\u0000` extraction and a clipped `Afte` at the right edge. Fixed columns also overflow. These are blocking visible/content failures, not permissible extraction normalization. |

PDF.js represents layout gaps as space items, can collapse multiple spaces in extraction, omits some trailing whitespace, and composes the combining sequence. These are observed extraction differences only; no general normalization is proposed or approved, and none excuses the visible failures. The 50-tab case is short relative to existing 15,000/20,000-character text bounds; no additional whitespace limit was assumed. The runner asserts both positive measurements and the observed counterexamples, so a successful probe exit is **not** a fidelity pass.

## Navigation rerun

The new browser render and PDF.js inspection produced four pages for both PDFs. Four individual links point in order to `S1`–`S4`; all 720 numbered words were extracted exactly once in order, and S3 annotation context appears on its first and continuation pages. Destinations (PDF points, page origin at bottom left):

| PDF | S1 | S2 | S3 | S4 |
|---|---|---|---|---|
| Control | p1 (48, 777.690) | p1 (48, 745.290) | p2 (48, 793.890) | p4 (48, 567.090) |
| Inline-adapted | p1 (48, 777.690) | p1 (48, 745.290) | p2 (48, 793.890) | p4 (48, 534.690) |

In the adapted PDF each destination is 9.5 pt above its segment-context baseline on the same page; S3's first `Testwort0` appears on page 2. The preceding 650 pt spacer forces its anchor to the next page. This demonstrates sampled attachment and context, not a comprehensive orphan, annotation or navigation audit.

## Reproduction and environment

The actual final command was run from the baseline repository with these three environment variables set to the existing baseline checkout, separate feasibility checkout and separate Playwright installation:

```sh
WP5_BASELINE_REPO=<baseline-checkout> \
WP5_RENDERER_REPO=<feasibility-checkout> \
WP5_PLAYWRIGHT_REPO=<playwright-install-prefix> \
node <evidence-directory>/run.mjs
```

Use the baseline checkout at `0b9b975d1226ff4eeb71c1b98bd7aee8359d4b84` and the separate feasibility checkout at `780b9e3dab37f3b3cb1d878417f7e5fe8fc379c9` with their committed lockfiles installed. The baseline provides Vite, PDF.js, optional `@napi-rs/canvas`, and Figtree; the candidate provides React and React-PDF. Playwright was separately installed, not a production dependency; a separate prefix can be prepared with `npm install --prefix <playwright-install-prefix> --no-save playwright@1.65.1` and its Playwright CLI used to install Chromium. Prerequisite setup is guidance, not newly executed here. The runner writes its output PDFs, JSON and PNGs alongside itself, so run from a copy if retaining published evidence.

New execution: Node 26.13.1, npm 11.20.0, Vite 8.3.2, Playwright 1.65.1 / Chromium 159.0.8154.6, PDF.js 6.5.438, `@napi-rs/canvas` 1.2.1, React 19.3.0, React-PDF 4.9.2 (MIT), textkit 7.1.0; local Figtree Regular (OFL). Vite served only loopback, and the browser route rejected any non-loopback-origin requests; none were attempted. The PDF.js canvas renderer emitted two `standardFontDataUrl` warnings; the resulting PNGs and extracted data are included rather than suppressing the warning. No independent browser family or viewer comparison was run.

Prior separately retained `npm audit --omit=dev --json` baseline and candidate reports each identified one moderate vulnerable package: `ajv@8.20.0 → fast-uri@3.1.8`, with GHSA-w74x-v6f9-j3xg (moderate), GHSA-xhq7-xmqj-769h (low), GHSA-wjr9-j795-jxcr (moderate), GHSA-333x-w4r6-6crp (low). Advisory ranges and details are in the preserved JSON. These are inherited candidate/baseline observations, not a prediction of a production adoption lockfile, and were not re-audited in A.1.

## Limitations

No Stage B/C code, dependency adoption, alternative-renderer exploration, production build/regression suite, full glyph coverage, performance, memory, accessibility or human visual acceptance was performed or claimed. Approvals, upstream contracts, assets, outstanding human checks and Gate B remain unchanged. Resolving arbitrary long whitespace and wrapping may require machinery beyond the approved small presentation adaptations; no prohibited custom typesetting or pagination was built.
