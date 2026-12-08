# M10 C1 — Implementation report

Authority: M10-C1-ACT-01 on issue #52, approved under M10-C1-GA-01 on
2026-12-08. This report records C1 implementation evidence only. It is not a
G1.1 release, compatibility qualification, or DOC12 acceptance.

## Revisions and worktree

- Repository: `nguyenhongquy/prebi-rating-ui`.
- Authorized baseline: `cf8601f941cc8b02f08a68d84c49bc056d5a6c7a`, the exact
  `origin/m3-public-pilot` head rechecked with `git ls-remote` before editing.
  The baseline is the M10 C0 integration merge (#54).
- The target branch was absent locally and remotely before work began. The
  clean worktree `prebi-rating-ui-m10-c1` was created on
  `copilot/issue-52-m10-c1` at that exact commit.
- The pre-existing `prebi-rating-ui` worktree contained unrelated edits on
  `m5-uat-improvements`; it was left untouched.
- The accepted M7 capture reference was inspected at
  `d20bd628300b8f53c8f768eb0e5c4b481534d600:tests/m7_wp7/browser_journeys.mjs`.
  The implementation reuses its fresh-context, service-worker blocking, HTTP
  routing, and WebSocket routing patterns; it does not copy its application
  fixtures.
- The exact implementation commit is the sole commit on the authorized branch
  containing this report. Its SHA is recorded in the generated archive's
  `build_metadata.documentation_source_commit` and in the completion record;
  it is not self-referenced in this committed report.

## Changed files and scope

The 12-file allowlist was respected:

1. Modified `docs/user-guide/index.md`: retained the draft warning and
   lecturer-facing chapter navigation, separated the legacy demo, and removed
   developer setup and maintenance instructions.
2. Added `docs/user-guide/README.md`: English maintenance, build, preview,
   capture, staged replacement, human review, packaging, and release guidance.
3. Modified `docs/user-guide/.gitignore`: ignored local archive and capture
   staging output.
4. Modified `docs/user-guide/package.json`: preserved `build`, `start`, and
   `screenshots`; added test, package, and archive-verification commands.
5. Modified `docs/user-guide/scripts/capture-screenshots.mjs`: stages outputs
   separately, runs capture checks, and closes browser/server resources even
   on failure.
6. Added `docs/user-guide/scripts/capture-helpers.mjs`: fresh isolated capture
   contexts, fail-closed request guards, error tracking, complete-set checks,
   and staging creation.
7. Added `docs/user-guide/scripts/capture-helpers.test.mjs`: local fixture
   tests for allowed static resources, blocked external/API/WebSocket
   requests, page errors, and incomplete captures.
8. Added `docs/user-guide/release-manifest.json`: draft version, unqualified
   compatibility, and pending documentation acceptance.
9. Added `docs/user-guide/scripts/package-guide.mjs`: generates a local ZIP
   from the actual built HTML, with generated commit/runtime/tool metadata.
10. Added `docs/user-guide/scripts/package-guide.test.mjs`: verifies explicit
    missing-build failure and archive contents.
11. Added `docs/user-guide/scripts/verify-guide-archive.mjs`: safely inspects,
    extracts, and serves the archive locally for navigation, search, image,
    and blocked-network checks.
12. Added this report at `docs/design/m10-c1-implementation-report.md`.

The C01–C12 chapter files, legacy chapter, MyST navigation, reviewed images,
both lockfiles, application source/tests, and production configuration are
unchanged. No dependencies were added or updated.

## Verification evidence

Environment: macOS, Node.js `v26.13.1`, npm `11.20.0`, Vite `8.3.2`,
MyST `1.14.0`, Playwright `1.65.1`, Chromium `159.0.8154.6`.

| Command or check | Result |
| --- | --- |
| `npm ci` in `docs/user-guide` | Succeeded; installed the locked MyST and Playwright packages. |
| `npm ci` in the repository root | Succeeded. npm reported two audit findings (one moderate, one high); dependencies and lockfiles were not changed or auto-fixed. |
| `npm test` in `docs/user-guide` | **5 passed, 0 failed** using Node's built-in test runner. |
| `npm run build` in `docs/user-guide` | **14 HTML pages built** without starting the application or running screenshot capture. A fresh cache retrieved the MyST Book Theme; the subsequent build reused it. |
| `npm run screenshots` | Completed all five synthetic legacy steps into ignored `.capture-staging/run-*`; two local Vite HMR WebSocket attempts were blocked and recorded. No WebSocket was connected. |
| `npm run screenshots -- --test-fail-after-first-image` | Failed deliberately after staging only `01-start.png`; browser and local server were closed. A follow-up request to `127.0.0.1:4179` confirmed the server was no longer listening. |
| Reviewed-image comparison | All five reviewed image SHA-256 values matched the successful staged set; `git diff` confirmed the reviewed images remained unchanged after successful and failed captures. |
| Archive verification | The packaged archive was integrity-checked, extracted, and served over local HTTP. The verifier confirmed all 12 chapters plus the legacy page and search index; representative navigation, search for `Pseudonymisierung`, and all five images passed. External requests were blocked. |
| Scope and preservation checks | The diff is limited to the 12 allowlisted files; chapter content, navigation configuration, screenshots, application files, and package lockfiles are unchanged. |

Reviewed and staged screenshot hashes:

| Image | SHA-256 |
| --- | --- |
| `01-start.png` | `88eb9ad620b4c683c05632dfaf6ba7ce0b75d0b4624092b737ad4e2652dfb8ed` |
| `02-bewerten.png` | `3068404eb52feff4019d89759525aa35dca5e818f73470cb57efdd8dded26e68` |
| `03-vergleichen.png` | `ca7927a4992cc57066b4931dbbe2bd530416affe2a90a29b6805eba26659a115` |
| `04-entwurf.png` | `2b08a0507aa33d6c9f8f5c4a331bda4fd1d9c4d46221347f86b38fe9a981afc5` |
| `05-freigeben.png` | `8cfd2bd58bf110936abac434048c7de4f46d7aabf71ce4a85d9862b09464a6c0` |

## C1 acceptance criteria

| Criterion | Status | Evidence |
| --- | --- | --- |
| C1-AC01 — Lecturer guide and maintenance instructions separated | Met | German index and English maintenance README. |
| C1-AC02 — Ordinary build requires neither app startup nor capture | Met | MyST built 14 pages independently; reviewed images stayed unchanged. |
| C1-AC03 — HTTP/API and WebSocket protection installed before navigation | Met | New context blocks service workers and installs both guards before `page.goto`. |
| C1-AC04 — Unexpected network fails closed | Met | External HTTP, same-origin API, and WebSocket fixture attempts were blocked; `assertClean()` fails the capture. |
| C1-AC05 — Success and deliberate failure preserve reviewed images | Met | Complete five-image capture and deliberate one-image failure; all reviewed hashes unchanged. |
| C1-AC06 — Draft version and compatibility metadata correct | Met | Template and generated archive manifest retain all approved states and null commits. |
| C1-AC07 — Actual static archive generated and inspected | Met | ZIP integrity check, extraction, manifest, and German viewing guide verified. |
| C1-AC08 — Navigation, search, and images work over local HTTP | Met | Extracted archive browser check passed navigation, search result, and five images. |
| C1-AC09 — Build-time and viewing-time network requirements recorded | Met | First theme retrieval and blocked viewing-time CDN requests recorded below and in maintenance guidance. |
| C1-AC10 — Maintenance and human-review procedure documented | Met | README documents staged replacement and explicit human approval. |
| C1-AC11 — Scope and preserved content/dependencies verified | Met | Twelve-file allowlist; C01–C12, legacy content, images, configuration, and lockfiles unchanged. |
| C1-AC12 — Implementation evidence reported | Met | This report records revisions, commands, results, warnings, and remaining obligations. |

## Network observations, warnings, and remaining obligations

- The first MyST build queried `api.mystmd.org` for Book Theme metadata and
  fetched the theme archive from GitHub. It saved the template locally. A
  subsequent ordinary build reused the cached template. A fresh npm cache or
  Playwright Chromium installation also requires registry/download access.
- The extracted archive was checked with all external browser requests
  intercepted. Requests to `https://cdn.jsdelivr.net` and
  `https://cdnjs.cloudflare.com` were blocked; navigation, search, and all
  five images still worked over local HTTP. This is preliminary evidence only,
  not final DOC10/offline qualification.
- The synthetic application capture reached only its loopback Vite server.
  Static requests were allowlisted; unexpected HTTP/API requests fail the run.
  The Vite HMR WebSocket was intercepted and closed without connecting
  upstream. No backend or application provider was called.
- Vite emitted existing warnings for the application's `/public/fonts/...`
  URLs. The application is outside this increment's allowlist and was not
  changed; the staged images nevertheless matched all reviewed image hashes.
- MyST emitted an experimental `localStorage` warning and a `url.parse()`
  deprecation warning. Neither prevented the build; no broken-reference or
  page-build warnings were reported.
- Theme content is not pinned by the package lockfile; only the MyST CLI
  version is pinned. C3 must make the final theme/offline determination.
- No material deviations occurred. C1 alone is implemented. C2–C4, final
  G1.1 screenshot qualification, compatibility qualification, release
  approval, and DOC12 acceptance remain deferred. No images were promoted,
  no PR was created, and no merge, issue closure, provider call, or deployment
  was performed.

## M10-C1-CORR01 — Targeted corrections

Authority: M10-C1-CORR01 decision on issue #52, comment 7520723186. The
correction continued the same clean worktree and branch from
`f34e8dc3a7be3a139a70745bd73676446a9503c6`; local `HEAD` and the remote
`origin/copilot/issue-52-m10-c1` matched that revision before editing. The
correction changes only the six-file allowlist:

- `docs/user-guide/scripts/capture-helpers.mjs`
- `docs/user-guide/scripts/capture-helpers.test.mjs`
- `docs/user-guide/scripts/package-guide.mjs`
- `docs/user-guide/scripts/package-guide.test.mjs`
- `docs/user-guide/README.md`
- this report

### C1-F01 — Request allowlist and redirects

The capture helper now allows only the observed local Vite document, exact
Vite client/HMR modules, source module/style extensions, optimized dependency
modules, the Vite environment module, the four used Figtree fonts, and exact
logo/favicon paths. Each request must also use the capture origin, an allowed
HTTP method (`GET`/`HEAD`), and the expected browser resource type. Programmatic
`fetch`/XHR requests to otherwise allowed source paths are denied. Vite's HMR
WebSocket remains explicitly blocked and recorded; other WebSocket attempts
fail the capture.

Allowed HTTP resources are fetched with automatic redirect following disabled.
Redirect responses are recorded and aborted before the browser can request the
destination. Controlled tests return redirects to both same-origin API and
external destinations; neither destination is reached. The tests also check
programmatic access to an otherwise allowed script URL, disallowed `POST`,
external HTTP, same-origin API, and WebSocket attempts. These checks establish
the exercised contract only; this report does not claim general network
isolation beyond those observations.

### C1-F02 — Fresh, source-bound archive build

`npm run package` now refuses dirty/uncommitted documentation sources, records
their exact `HEAD`, removes `_build/html`, and invokes a fresh
`npm run build`. It rechecks source cleanliness and commit identity after the
build, verifies the required generated HTML, creates a candidate ZIP, and runs
the extracted-archive verifier before atomically publishing the final ZIP. A
build, verification, or source-identity failure removes the candidate and
does not leave an old or misleading archive. The generated manifest records
the commit actually used for that build, plus runtime and pinned tool
versions.

Regression coverage starts with deliberately stale HTML in a committed
temporary repository, verifies that the packaging build replaces it, and
checks the exact source SHA. A second case mutates a guide source during the
build and confirms that packaging fails its post-build cleanliness check.
Ordinary `npm run build` remains independent; only packaging enforces a fresh
committed-source build.

### C1-F03 — Loopback viewing

The generated German `ANSEHEN.txt` and maintenance README specify
`python3 -m http.server 8000 --bind 127.0.0.1`. The archive-content test
asserts this exact loopback binding.

### CORR01 reverification

| Command or check | Result |
| --- | --- |
| `npm test` in `docs/user-guide` | **8 passed, 0 failed**, including redirects, programmatic requests, stale HTML, and source mutation during build. |
| `npm run build` in `docs/user-guide` | **14 pages built** without starting the application or running screenshot capture. The cached theme was reused. |
| `npm run screenshots` in `docs/user-guide` | All five synthetic legacy screenshots completed in a fresh staging directory; two local HMR WebSocket attempts were blocked and recorded. |
| `npm run screenshots -- --test-fail-after-first-image` | Failed deliberately after one staged image; browser and Vite server cleanup completed. A follow-up request confirmed port 4179 was closed. |
| Reviewed-image comparison | All five staged hashes exactly matched the reviewed hashes above after both successful and deliberately failed captures; tracked images remain unchanged. |
| `npm run package` after committing CORR01 | Performed its own clean-source fresh build, generated a candidate with the actual CORR01 source commit, verified the extracted candidate, then published the ZIP. |
| `npm run verify:archive` | The generated archive extracted and passed representative lecturer navigation, search for `Pseudonymisierung`, and all five reviewed images via local HTTP. External requests were blocked; observed viewing-time CDN origins remained `cdn.jsdelivr.net` and `cdnjs.cloudflare.com`. |
| Scope and preservation | Exactly the six authorized files changed; reviewed images, chapter content, lockfiles, application code, navigation, and all other C1 files remain unchanged. |

Build warnings were the previously recorded MyST experimental `localStorage`
and `url.parse()` deprecation warnings. Capture still emits existing Vite
warnings about application `/public/fonts/...` URLs. No dependency or
lockfile changes were made. The npm audit findings recorded above remain
unmodified and outside this correction's scope.

CORR01 does not change any C1-AC01–12 disposition or claim final acceptance.
The draft remains unqualified, documentation acceptance remains pending, and
N01/N02/N03/N04 plus prior C0 obligations remain deferred as described in the
authorized handoff. No screenshots were promoted; no provider/backend call,
PR, issue comment, merge, issue closure, deployment, or further activation
occurred.
