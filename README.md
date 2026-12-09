# M9-WP8 synthetic evidence

Implementation baseline: `37eab285c71ca47e5e7c862411a743b85a95d3b0`.
Verification commit: `3cb058fa8fac274f3569164b5fe73286b203b370`.
All workspaces, text, PDFs, ZIPs, images and failure injections are synthetic.

On the verification commit, run `M9_WP8_EVIDENCE=<empty-directory> npm run
test:m9-wp8`. The separate suites in `logs/` were run sequentially; see
`docs/M9_WP8_VERIFICATION.md` on that commit. The first reliability run preceded
the additional transition instrumentation. Later runs strengthened coverage;
none failed and there were no automatic retries.

`artifacts/` contains the final run's ten short and three mixed downloaded ZIPs,
workspace JSONs, individual PDFs, ZIP byte-comparison output, timing/heap
samples, preview, failure/retry screenshots and extracted PDF pages. The font
failure and partial/ZIP failure scenarios are deliberately injected; retries
are explicit test actions separate from the reliability repetitions.
`logs/wp8-dependencies.log` has its local root path redacted. Audit output is
included without claiming the reported findings are resolved.

`SHA256SUMS` records every file other than itself. The test only observes the
specified browser and fixtures; independent review and human Gate B are pending.
