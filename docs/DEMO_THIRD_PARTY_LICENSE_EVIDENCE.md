# Demo third-party license evidence: LIC01

Local review only; **not redistribution clearance**. The notice inventory covers
the 52 npm packages in the REL02 demo chunk module graph and Figtree, not every
lockfile entry. This register investigates the 20 specified packages and their
identified embedded components; it does not independently clear all 52.
See [the emitted notices](../licenses/THIRD_PARTY_NOTICES.txt) and the
[implementation report](DEMO_V0_1_IMPLEMENTATION_REPORT.md).

## Method and exact archives

Registry metadata was obtained for each exact version, including author,
repository, `gitHead`, license, tarball URL and integrity. Archives were fetched
with `npm pack --ignore-scripts` to an isolated session directory, not executed
or extracted into the checkout. Their SHA-512 digests were independently
calculated and match both registry metadata and `package-lock.json`; archive
members were inspected read-only. Yoga's archive has a `package` directory
entry without a trailing slash; no unsafe member paths or links were found.
All 20 archives lacked files named LICENSE, COPYING or NOTICE. This naming
check is not proof that no source header or embedded notice exists.

The table gives the npm-declared license and npm `gitHead` where available
(`-` means absent), not a legal conclusion. Registry URLs are
`https://registry.npmjs.org/<name>/<version>`; their `dist.tarball` fields
identify the exact archives. GitHub commit links below are immutable. Matching
an archive or manifest to an upstream revision supports provenance but does
not itself establish complete licensing of generated bundles.

| Package | Declared | npm gitHead | SHA-512 integrity |
| --- | --- | --- | --- |
| `brotli@2.2.0` | MIT | `b382e31f2aec134a22003303c1e8aaa8bfe9ea43` | `sha512-rgAdFn9g2B2bY1zSaojrjamA6aa7zrt8iFfGr4rziJv6aCg2CT5beDXo15vXv+tM3qRI6kiOPfZOUtfaLCK/8w==` |
| `dfa@2.0.0` | MIT | `0205982a2a4fff76a43ca0b678460925b409e1e9` | `sha512-4Z/ig4JY/6CyXaPvkjuJu7q5+6SikugixA/1wf/52A9Z+WOJr8NFKd60pv6KCwsdVdDmCCE3JrGwPFYxNcw8xw==` |
| `hsl-to-hex@1.0.0` | MIT | - | `sha512-K6GVpucS5wFf44X0h2bLVRDsycgJmf9FF2elg+CrqD8GcFU8c6vYhgXn8NjUkFCwj+xDFb70qgLbTUm6sxwPmA==` |
| `hsl-to-rgb-for-reals@1.1.1` | ISC | `f5c494e4c8ddb31262326304690964379f1ed697` | `sha512-LgOWAkrN0rFaQpfdWBQlv/VhkOxb5AsBjk6NQVx4yEzWS923T07X0M1Y0VNko2H52HeSpZrZNNMJ0aFqsdVzQg==` |
| `media-engine@2.0.0` | MIT | `491a0a6b8be9af2166a515af0bbc427a81f00930` | `sha512-FqNmlXKYrp5d3g7xEOMJb+6gXZE0fTssdyIQqYR4LbkifbNbS0hDylhNDOh8r6tCgLboHd8+mwgH2njgSYDpnQ==` |
| `@react-pdf/fns@3.1.3` | MIT | `a8301b239f750ee2a74e851522daadc3718b30e3` | `sha512-0I7pApDr1/RLAKbizuLy/IHTEa93LSPy/bEwYniboC3Xqnp6Od8xFJKbKEzGw2wh/5zKFFwl00g4t9RwgIMc3w==` |
| `@react-pdf/font@4.2.0` | MIT | `3d0e2dad461f4896e40794932ebcd39e60da24b7` | `sha512-4WIZDn81CV0vhvc2A9E60xwfk852Xzg3rJaxuW+eXJaBX6gl9aDgDiazh0byLCLS188vEsPF6srWmniaJeL7Mw==` |
| `@react-pdf/hyphenate@0.1.1` | MIT | `b787565f0a76168b326e21acd04bed19b58fac0f` | `sha512-VK85ch/NrZk1PlRmYSxc6mWsInilZ6PjNMNfYanmYZ9toaEipt2zfmX++EERWAPPORyp0OIVmdJDMdghSsDMGg==` |
| `@react-pdf/image@3.1.3` | MIT | `b787565f0a76168b326e21acd04bed19b58fac0f` | `sha512-X/v2Uox5+mWoBZ1VMetiCGHtvX73lQcxAbQCELWg1EVjz+nZ1JvsAgzlBNjWZarCuFiP7E6IBq+ffCCk7gq5EA==` |
| `@react-pdf/layout@5.2.2` | MIT | `3d0e2dad461f4896e40794932ebcd39e60da24b7` | `sha512-X0lZ3Wj3ZdMUvZgvhxT+Yh98HNV9IARPfrnlxIOn5B8aFzR2F80UUxhq85cun1L9avrW5HUM3ngaPi9qPUyxCw==` |
| `@react-pdf/paginate@1.0.2` | MIT | `b787565f0a76168b326e21acd04bed19b58fac0f` | `sha512-UzncVFLEYGGeDaD4y01nl0Y9z7gTwYaDErsrVAsJLKZ00vSy8xF01nV9cT8xaxIiLJln6kP2C/YDdRgQ5Y9eKA==` |
| `@react-pdf/primitives@4.4.0` | MIT | `d5adf3db48fff165c433aaf5ba54600542700cff` | `sha512-BFpuhNH6ffSFjTTMnpdUoZxWoXdhPmFDdrSVBl0i/zMR4yDTEfYOW3AcfjjmNIOpm9+LnIXbgELLklQJ+nD3oA==` |
| `@react-pdf/reconciler@2.0.0` | MIT | `52e97fd0052f4e634d8b39143154e0a09ff98cba` | `sha512-7zaPRujpbHSmCpIrZ+b9HSTJHthcVZzX0Wx7RzvQGsGBUbHP4p6s5itXrAIOuQuPvDepoHGNOvf6xUuMVvdoyw==` |
| `@react-pdf/render@4.7.2` | MIT | `3d0e2dad461f4896e40794932ebcd39e60da24b7` | `sha512-ieeHJmrC9pOIYp5ZS5Zfvuad0QtvQMXlhwCePEmqj6SgCGuXmwOJywVe5mBGCtoLIhHVk9cIrVl058kP2S2tEw==` |
| `@react-pdf/renderer@4.9.2` | MIT | `3d0e2dad461f4896e40794932ebcd39e60da24b7` | `sha512-M38igYETqOTMtahS+ubA1DQl1i+2kVmuqUCGpTNir/sEOTg+jTiTL1ubLo+DocLKujWWqCQIldyoNNYSjTGmuA==` |
| `@react-pdf/stylesheet@6.3.4` | MIT | `3d0e2dad461f4896e40794932ebcd39e60da24b7` | `sha512-T18S2t5v4LEW1hNyKHnJ7RgnHDHjhb0JRCkp0HuyH2WrZUzzWnQ+FgIwIB+ick9fXt1Oif0ULQraBdpTRmJ+2w==` |
| `@react-pdf/svg@1.1.1` | MIT | `d5adf3db48fff165c433aaf5ba54600542700cff` | `sha512-m1GmGxV2wg/3VpoQ0aCJ598fBedCCfN+HtxKx1lq5kdwUWEaTbfXI1DGFAUedprFDd/i24okKFaUhV/KVZIqIQ==` |
| `@react-pdf/textkit@7.1.0` | MIT | `3d0e2dad461f4896e40794932ebcd39e60da24b7` | `sha512-NOEqQWdn6qxVeIqKKfWOPo3HVdJucyxpHYPso9dqBUB6ewb34ReUGOJguh8JyycqCuhIwXjHHkwR2i/YYWPtAw==` |
| `yoga-layout@3.2.1` | MIT | - | `sha512-0LPOt3AxKqMdFBZA3HBAt/t/8vIKq7VaQYbuA8WxCgung+p9TVyKRYdpvCb80HcdTN2NkbIKbhNwKUfm3tQywQ==` |
| `abs-svg-path@0.1.1` | MIT | - | `sha512-d8XPSGjfyzlXC3Xx891DJRyZfqk5JU0BJrDQcsWomFIV1/BIzPW5HDH5iDdWpqWaav0YVIEzT1RHTwWr0FFshA==` |

## Findings and disposition

- **brotli — unresolved, mixed evidence.** The [published revision](https://github.com/devongovett/brotli.js/tree/b382e31f2aec134a22003303c1e8aaa8bfe9ea43)
  has no license file; its README and package metadata say MIT but supply no
  complete port copyright/permission notice. The archived `dec/bit_reader.js`,
  `context.js`, `decode.js`, `dictionary-data.js`, `dictionary.js`,
  `prefix.js` and `transform.js` contain Copyright 2013 Google Inc. and
  Apache-2.0 headers. The README identifies the original Google Brotli source;
  the archive also has a generated encoder. The existing Apache 2.0 text and
  Google attribution are retained. The JS port's complete MIT notice and
  interaction with inherited decoder/encoder rights require clarification.
- **dfa — unresolved.** Its [published revision](https://github.com/devongovett/dfa/tree/0205982a2a4fff76a43ca0b678460925b409e1e9)
  and archive declare MIT but have no complete copyright/permission notice.
  The archive contains generated `dist` files and source maps; their component
  provenance is not independently cleared.
- **hsl-to-hex — conflicting and unresolved.** Archive `package.json` says MIT,
  while `readme.md` says ISC; neither includes a complete notice. No npm
  `gitHead` or version tag was found. Archive `index.js` matches
  [upstream e5f5f40](https://github.com/davidmarkclements/hsl-to-hex/tree/e5f5f40bfd282dc2362eb087eb82c8e73e7fc92a),
  but that revision's package is scoped version 1.0.1 and says ISC, so it is
  not proof of the published 1.0.0 revision or license.
- **hsl-to-rgb-for-reals — unresolved.** Archive `converter.js` matches the
  [fork revision](https://github.com/davidmarkclements/hsl_rgb_converter/tree/f5c494e4c8ddb31262326304690964379f1ed697).
  Its history includes [original implementation commit 98e3722](https://github.com/o-klp/hsl_rgb_converter/commit/98e3722207f4988aed3f72c641c8676e3dda2096);
  the README acknowledges the original project and describes the fork.
  The fork declares ISC but neither its revision nor the original repository
  tree inspected supplied a complete notice. Original and fork attribution
  and licensing must be clarified; acknowledgements do not establish ownership.
- **media-engine — unresolved.** The archive README states `MIT © Diego
  Muracciole`; the [published revision](https://github.com/diegomura/media-engine/tree/491a0a6b8be9af2166a515af0bbc427a81f00930)
  and archive contain no complete permission/warranty text. The attribution is
  evidence, not a basis for inventing a year or filling in a purported notice.
- **React-PDF — root notices verified, nested material not globally cleared.**
  The package manifests at each npm gitHead have the exact version in the
  table. Recursive trees at all five revisions have a root LICENSE and no
  LICENSE/COPYING/NOTICE under the 13 relevant `packages/<name>` directories.
  The five immutable root notices are:
  [a8301b2](https://github.com/diegomura/react-pdf/blob/a8301b239f750ee2a74e851522daadc3718b30e3/LICENSE),
  [3d0e2da](https://github.com/diegomura/react-pdf/blob/3d0e2dad461f4896e40794932ebcd39e60da24b7/LICENSE),
  [b787565](https://github.com/diegomura/react-pdf/blob/b787565f0a76168b326e21acd04bed19b58fac0f/LICENSE),
  [d5adf3d](https://github.com/diegomura/react-pdf/blob/d5adf3db48fff165c433aaf5ba54600542700cff/LICENSE),
  [52e97fd](https://github.com/diegomura/react-pdf/blob/52e97fd0052f4e634d8b39143154e0a09ff98cba/LICENSE).
  Root MIT license text names Diego Muracciole; fns and reconciler revisions
  say 2017, the others 2017-present. Both historical and prior later
  attribution are retained in the notices. Other package-specific licenses in
  those trees belong to different packages, not evidence for these 13.
  Generated files and the many hyphenation pattern files warrant separate
  nested-material review; this root mapping is not a blanket legal clearance.
- **abs-svg-path — package notice verified.** The upstream
  [0.1.1 tag](https://github.com/jkroso/abs-svg-path/tree/f0f57c97b12cdc4fc1d94798256fba357394e40a)
  matches the archive `index.js` byte-for-byte; its `License` contains the
  complete MIT notice, Copyright 2013 Jake Rosoman, retained in the output.
- **yoga-layout — root notice verified; embedded components unresolved.**
  [v3.2.1](https://github.com/facebook/yoga/tree/042f5013152eb81c1552dec945b88f7b95ca350f)
  resolves to commit `042f5013152eb81c1552dec945b88f7b95ca350f`; its root MIT
  LICENSE matches the existing Facebook notice. Archive `src/Node.cpp` matches
  the tag byte-for-byte; the archive package metadata is not byte-identical to
  the source metadata, so this is not a reproducible binary verification.
  The archive ships `dist/binaries/yoga-wasm-base64-esm.js`, embedding WASM.
  The [tagged CMake configuration](https://github.com/facebook/yoga/blob/042f5013152eb81c1552dec945b88f7b95ca350f/javascript/CMakeLists.txt)
  uses Emscripten, embind and emmalloc with a single-file WASM build;
  [the build script](https://github.com/facebook/yoga/blob/042f5013152eb81c1552dec945b88f7b95ca350f/javascript/just.config.cjs)
  specifies emsdk 3.1.28. These are provenance leads, not proof of which
  runtime/library components and notices are embedded in the published
  binary. Obtain component-level provenance and applicable notices before
  redistribution.

## Unsent clarification drafts and human disposition

Do not send without separate authorization. For brotli, dfa, media-engine and
both HSL packages: “For the specified published version and its bundled or
inherited files, please identify the complete applicable copyright,
permission and disclaimer notices and clarify the declared-license conflicts
and generated/third-party components.” For Yoga: “Please identify the exact
source, toolchain/runtime components and notices incorporated in the published
3.2.1 WASM and wrapper.” Ask a qualified institutional reviewer to resolve
these questions, review the other bundled components and authorize
redistribution; do not infer permission from package author fields or treat the
drafts as answers. No upstream contact was made.
