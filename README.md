# M9-WP5-RC02 synthetic evidence

The implementation correction is local commit
`6600d34e843673865626f69881666cb622117bab`, parent
`8d2f44263f39c0efff0a373a8952430b36073370`. The implementation branch was
not pushed. `correction.patch` contains that commit, including the preserved
RC01 regression patch. Apply it to the parent in an isolated checkout to
reproduce the implementation; then run the commands below. The earlier failed
RC01 evidence is at `fbcdbc8705843f84a7f3d77349cfb615e8a27406`.

All PDFs and images here are generated from the repository's synthetic
fixtures. `pdfs/expanded.pdf` and its three `pages/expanded-*.png` pages show
the original CR, CRLF and LF fixture and 720 ordered words. `mixedLines.pdf`
and its page image exercise mixed and consecutive endings.
`boundary.pdf` forces a destination onto its first header on page 2.
`stress.pdf` covers long segments, multiple segments on a page and
feedback-only pages. Other PDFs exercise approved and historical snapshots
and long framing text. The grayscale rendering is also included.

Run sequentially (the existing runner uses fixed temporary directories):

```
WP5_EVIDENCE_DIR=/absolute/path/to/empty/output npm run test:wp5
npm test
npm run test:wp7
npm run test:wp6-browser
npm run test:wp7-browser
npm run build
git diff --check
```

Final logs in `logs/` record WP5 2/2, main suite 534/534, WP7 2/2,
WP6 browser 29/29, WP7 browser 24/24 and a successful build. PDF.js emitted
standard-font-data warnings; the build warned about a chunk over 500 kB.
The tests cover all six ADR-01 essential suites, but extracted text bounds
and sampled visual inspection are not a complete overlap or accessibility
audit. Coverage remains German-first rather than general Unicode; no runtime
postflight was added. Existing upstream obligations, asset authorization,
independent review and combined Gate B remain open. The previously reported
moderate production `fast-uri` and high development Vite audit findings
remain inherited; audits were not rerun or dependencies upgraded in RC02.
`npm ls --all --omit=optional` succeeded at the start; installed-file byte
identity and the previously rewritten ignored npm cache remain unproven.
