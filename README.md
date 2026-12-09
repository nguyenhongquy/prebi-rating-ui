# M9-WP7 synthetic evidence

The implementation candidate is `3ba5bac50f5376d6b1a4a962f4a64d19ea37e7f7`,
based on `2ebe53a646cc025cf5dfadd5002a6c2c9dd2e783`. The candidate was local
only when this evidence was published and must be made available separately
for remote reproduction. The evidence branch contains no implementation
source or real research data.

The browser suite uses the synthetic mixed-state fixture constructors in the
candidate and blocks external requests. `individual.pdf` is the individual
download; `approved.zip` is the all-approved download. The two
`R*_Rueckmeldung.pdf` files are extracted ZIP entries. `individual-page-1.png`
is rendered from `individual.pdf`. `export.png`, `preview.png`, and
`readonly-mobile.png` show synthetic UI states. The preview screenshot uses a
separately saved synthetic template with a two-paragraph introduction.

To reproduce from the candidate in a prepared checkout with the existing
project dependencies and isolated Playwright installation:

```sh
mkdir -p /tmp/m9-wp7-evidence
M9_WP7_EVIDENCE=/tmp/m9-wp7-evidence npm run test:m9-wp7
```

The ZIP uses STORE entries. Generated PDF timestamps and synthetic random
fixture IDs may vary, so byte-for-byte reproduction is not guaranteed. The
included SHA-256 manifest identifies these exact published files. The logs
record the other sequential regression and build commands. Empty
`diff-check.log` denotes successful `git diff --check`.

The screenshots and automated Chromium tests are not a full accessibility
review, cross-browser validation, research-data assessment, or human Gate B
acceptance. The prior WP6 intermittent missing-archive observation remains
unexplained and is retained for the separately authorized WP8 checkpoint.
