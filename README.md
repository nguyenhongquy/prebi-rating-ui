# M9-WP6 RC01 synthetic evidence

This evidence-only branch contains no implementation source or real research
data. `original/` contains the synthetic PDF, ZIP, page image and test logs from
the WP6 implementation report. `rc01/mixed/` contains ten PDFs, their exact
STORE ZIP, six representative page images and measurement data from the
RC01 mixed-batch test. The random UUIDs in filenames are synthetic.

Implementation baseline: `143dd642c8630c61ec4cc1df00b754cd6047e48e`.
Local correction candidate: `2ebe53a646cc025cf5dfadd5002a6c2c9dd2e783`.
The correction commit is local-only until separately published by its owner;
this evidence branch does not publish the implementation branch.

The batch contains four accepted WP5 expanded fixtures (three pages each), two
WP5 stress fixtures (eleven pages each), and four short fixtures (one page
each). The test verifies ordered fixture words, page bounds and numbering,
filenames and exact ZIP entry bytes, plus zero external requests. Heap values
are coarse observations, not peak memory. See `rc01/mixed/metrics.json`.

## Reproduction

With the correction commit available locally, use Node 26.13.1 and the locked
dependencies, including the repository's existing browser test setup:

```sh
git checkout 2ebe53a646cc025cf5dfadd5002a6c2c9dd2e783
npm ci
WP6_RC01_EVIDENCE_DIR=/tmp/wp6-rc01-evidence npm run test:m9-wp6
npm test
npm run test:wp5
npm run test:wp6
npm run test:wp7
npm run test:wp6-browser
npm run test:wp7-browser
npm run build
git diff --check
```

Generated UUIDs, PDF metadata, timings and archive hashes vary across runs.
Verify the captured files with `shasum -a 256 -c SHA256SUMS`.
The `b01-before-fix.log` records the failing regression on the baseline;
`intermediate-archive-failure.log` records one subsequent unlocalized failure
in the existing short-document browser scenario. Local absolute paths have
been replaced with placeholders in these two logs. It did not recur in 19
subsequent focused diagnostic runs; its underlying cause remains unverified.
Trailing whitespace was removed from the two build logs.
