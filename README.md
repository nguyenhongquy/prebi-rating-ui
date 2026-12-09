# M9-WP7-RC01 AC-01 synthetic evidence

This evidence contains only generated fixtures, PDFs, ZIPs, screenshots and
verification logs. It contains no real research records. Provider requests in
the authorization tests are intercepted and answered locally; no real
external service is called.

The local implementation commit is
`37eab285c71ca47e5e7c862411a743b85a95d3b0`. With that commit checked out and
the repository's existing dependencies
available, run:

```sh
npm run test:m9-wp7
npm run test:m9-wp6
npm run test:wp5
npm run test:wp6
npm run test:wp7
npm run test:wp6-browser
npm run test:wp7-browser
npm run test:cr01
npm test
npm run build
git diff --check
```

Set `M9_WP7_EVIDENCE` to a writable directory when running the focused suite
to regenerate its PDFs, archive and screenshots. Test fixtures generate random
identifiers, so regenerated binary hashes may differ. The PDF and archive
content is synthetic; the suite checks PDF text and archive entries. The
recovery screenshot shows the deliberately injected IndexedDB failure.

`SHA256SUMS` records the hashes of the files in this evidence snapshot.
