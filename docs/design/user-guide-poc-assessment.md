# User Guide Proof-of-Concept: Technical Assessment

**Assessment date:** 2026-12-01
**Scope:** One German chapter for the synthetic lecturer demo, local MyST HTML,
and reproducible Playwright screenshots. This is not a full workflow or
deployment acceptance test.

## Environment and fresh-checkout setup

The documented baseline is Node.js **22.12.0 or newer**. The locked Vite 8
version declares `^20.19.0 || >=22.12.0`; Playwright declares Node.js `>=20`.
The pinned MyST package does not declare an `engines.node` value. The commands
below were validated with Node.js **26.13.1** and npm **11.20.0**.

From the frontend repository root:

```bash
npm ci
cd docs/user-guide
npm ci
npx playwright install chromium
npm run screenshots
npm run build
npm run start
```

The first install supplies Vite and the application dependencies used by the
screenshot script. The second install keeps MyST and Playwright isolated from
the application package. Playwright downloads Chromium; the first MyST start
may download the book theme. Both first-time downloads need internet access.
The local preview is not a deployment.

## Command results and timings

Wall times below are the observed `/usr/bin/time -p` results on the assessment
machine. npm and browser caches were warm unless noted. The clean frontend
install ran in a temporary copy of the root manifests so it would not replace
the shared checkout's `node_modules`.

| Command | Result | Observed time |
| --- | --- | ---: |
| Root `npm ci` in isolated copy | Success; 36 packages added, 37 audited | 1.41 s |
| `docs/user-guide` `npm ci` | Success; 3 packages added, 4 audited, 0 vulnerabilities | 0.61 s |
| `npx playwright install chromium` | Success; used the existing Chromium cache | 0.78 s |
| `npm run screenshots` | Success; generated all 5 PNGs | 3.54 s |
| `npm run build` | Success; generated 2 HTML pages | 1.29 s |

The uncached Playwright install performed earlier in this proof of concept
downloaded the Chromium browser, headless shell, and FFmpeg artifacts
(approximately 294 MiB combined). Its first-download time is not included in
the cached 0.78-second result.

The root `npm ci` reported two dependency audit findings (one moderate, one
high) and npm's `install-scripts` warning that the optional `fsevents` install
script had not been approved. These findings predate the isolated
documentation dependencies; this assessment did not run `npm audit fix` or
change the application dependencies.

Screenshot capture also emitted Vite warnings for four existing font URLs
using `/public/fonts/...` instead of `/fonts/...`. Capture still succeeded;
application code was intentionally left unchanged. The MyST build succeeded
with Node warnings for experimental `localStorage` availability and the
deprecated `url.parse()` API in a dependency.

## Browser and readability inspection

The MyST preview was started locally with
`npm run start -- --port 3213 --server-port 3214`; the page returned HTTP 200.
Headless Chromium confirmed the home and chapter titles and loaded all five
chapter images. The technical assessment is stored under `docs/design/` and
is not included in the end-user book navigation.

The chapter was visually inspected in the MyST book theme and the source PNGs
were inspected at full resolution. The screenshots are **850 px wide** and
display at approximately 721 px in the 1440 px-wide book view. The workflow
labels, warnings, scores, candidate comparison, evidence references, and
approval status remain legible at that size. The full-page captures are tall;
small source/provenance details may require opening or zooming an image.
Alternative browsers, mobile breakpoints, and assistive-technology use were
not evaluated.

The five source PNGs total approximately 845 KiB. They contain only the
fixed synthetic example and deterministic IDs produced by the capture script.

## Workflow accuracy check

The guide was checked against `src/LecturerWorkbench.tsx`,
`src/lecturerService.ts`, and `src/lecturerSession.ts`:

- The route is `?workflow=lecturer`; the Vite development port is 5174.
- The default service uses a fixed synthetic case and simulated G1/G2
  candidates; it does not call a backend or model.
- SW, UA, and HA scores use 0.5-point steps from 0 to 3 and must be confirmed
  before candidate simulation.
- G1/G2 are requested sequentially. A preference requires both candidates
  and is not itself an approval. The optional G2 failure control supports
  explicit retry rather than automatic retry.
- The draft can be started from G1, G2, or blank independently of preference.
  Evidence is tied to reflection segments; approval requires an explicit
  review and nonempty feedback.
- Approval is local, sends nothing, and does not create a student export.
  Browser persistence and the backup/restore controls are described with
  their limitations.

These are checks of the documented demo path, not acceptance of the real
G1.1 API or research workflow.

## Screenshot effort: manual and automated

Only automated capture time was measured. Manual effort below is an estimate,
not an observed benchmark. The estimate assumes an already-running local app
and five separate workflow states.

| Activity | Manual process | Automated process |
| --- | --- | --- |
| Create the five screenshots | Estimate: 5–10 minutes to reach each state, capture, name, and save the images | Measured: 3.54 seconds for the Playwright run, including starting and stopping Vite |
| Refresh after a relevant UI change | Estimate: another 5–10 minutes for the five images, followed by visual comparison | Re-run: 3.54 seconds measured; a broken selector may require script maintenance |
| Review and verify | Required; estimate 3–5 minutes to inspect the images and surrounding chapter | Still required; automation does not assess correctness, clipping, or readability |

The script's initial authoring and ongoing selector-maintenance time were not
tracked. Therefore, the measured runtime alone does not establish a net
maintenance saving. Automation makes the capture repeatable and avoids manual
file handling, while human review remains the quality gate.

## Limitations

- One synthetic lecturer demo is covered; PDF preparation, API integration,
  multi-session research, student exports, and real-data readiness are not.
- The screenshots test one Chromium version and a desktop viewport. They are
  not visual regression tests and do not validate copy or research claims.
- A UI change can break a selector or make an image stale; the script and all
  five images still need review after relevant changes.
- MyST's first-time theme download and Playwright's browser install require
  network access. The browser download is sizable.
- No CI workflow, automatic publishing, public deployment, cross-browser
  matrix, or permanent documentation support commitment was added.
- The actual Node runtime was newer than the documented minimum; the minimum
  versions were taken from dependency metadata, not tested in a separate
  minimum-version environment.

## Feasibility recommendation

**Feasible as a local proof of concept; not yet approved as permanent
infrastructure.** Keep Markdown in Git as the source of truth, audience-facing
chapters in `docs/user-guide/`, and technical assessment/design records in
`docs/design/`. MyST/Jupyter Book 2 is a reasonable lightweight candidate for
local HTML review. Retain Playwright for a small number of stable synthetic
flows where the images add value, but require human image and content review.

The measured automated run is fast, but its initial authoring cost was not
measured and first-time browser/theme downloads are nontrivial. Ask a human
reviewer to accept the German chapter, screenshot readability, toolchain
maintenance burden, and repository organization before adding more chapters,
CI, or any public publishing target.

## M10-WP1-GA-01 comparative evaluation (2026-12-08)

### Baseline and scope

The evaluation worktree was created on local branch
`copilot/issue-28-vitepress-evaluation` from the exact approved baseline
`0ef48aec6f59d04266da3e97cc2f03de0fb40d6e`. The existing MyST source,
configuration, lockfile, capture script, and five committed screenshots were
left unchanged. The VitePress copy of `lecturer-demo.md` and each PNG was
SHA-256-verified against MyST; all five images are the existing reviewed
synthetic captures, not regenerated output. No application code, CI, public
hosting, or real API/model workflow was used.

### Fresh-checkout setup

Use Node.js **22.12.0 or newer**, the repository's documented runtime, and npm
bundled with Node.js. The VitePress static site can be built without installing
the frontend application:

```bash
cd docs/user-guide-vitepress
npm ci
npm run build
npm run preview
```

The preview uses `http://localhost:4174/`. VitePress `1.6.4` and its complete
dependency graph are pinned in this evaluation directory's package manifest
and lockfile. For the existing screenshot workflow only, install frontend
dependencies at the repository root (`npm ci`), then run `npm ci` and
`npx playwright install chromium` in `docs/user-guide/` before
`npm run screenshots`. That unchanged script uses the fixed synthetic lecturer
demo and writes into the MyST image directory. It was inspected but not run
during this comparison so the five reviewed PNGs would not be overwritten.

### Measured comparison

Both renderers were run sequentially on Node.js **26.13.1** and npm
**11.20.0**. Install/build times are `/usr/bin/time -p` wall times with warm
package caches; the MyST theme cache was also warm for the comparable build.
Disk sizes are `du -sk` measurements. These are one-machine observations,
not performance guarantees.

| Measure | MyST 1.14.0 baseline | VitePress 1.6.4 evaluation |
| --- | ---: | ---: |
| Clean `npm ci` | 0.54 s; 3 packages added | 1.42 s; 126 packages added |
| Lockfile package entries | 4 | 174 |
| Installed documentation `node_modules` | 32,856 KiB | 102,676 KiB |
| Warm HTML build (`npm run build`) | 1.87 s | 2.10 s |
| Build output | 2 pages; 24,024 KiB; 570 files | 2 pages; 1,928 KiB; 34 files |
| `npm audit` findings | 0 | 3 (2 moderate, 1 high; no fix available) |
| Build warnings | Node experimental `localStorage` and deprecated `url.parse()` warnings | None observed |

The first MyST build took **5.86 s** and fetched its book theme through
`api.mystmd.org` and GitHub; that one-off network-dependent run is not the
warm-build figure above. Its subsequent build still emitted the Node warnings.
VitePress installation also warned about unapproved `esbuild` and `fsevents`
install scripts. Its audit report names `vitepress` (moderate), `esbuild`
(moderate), and `vite` (high); npm reported no available fixes. The VitePress
output is about 12.5 times smaller, while its installed dependency tree is
about 3.1 times larger. Build times are effectively comparable in this
single-run sample.

### Rendering, links, search, and screenshot reuse

The local VitePress preview returned HTTP 200. Its German navigation and local
search were exercised; searching for “Bewertungen bestätigen” returned the
matching chapter section. All five chapter images loaded at their original
850-pixel width, and all 14 in-page anchor links resolved. Desktop
**1440×900** and narrow **390×844** views were inspected. The first narrow
inspection exposed horizontal overflow from the long site title; shortening
the VitePress navbar title to `PReBi-Handbuch` removed the overflow. The final
narrow view had no horizontal document overflow, and each image fit the
content column.

The MyST preview was also inspected at desktop and narrow widths. Its local
search returned the same chapter content, and all five images loaded. The
original chapter's long title wraps over several lines on a narrow screen.
MyST's initial theme download and VitePress's larger dependency tree are the
main practical differences beyond the measured output size.

The existing Playwright script is reusable without rewriting: it launches
Vite locally, drives the lecturer route with deterministic synthetic data,
and does not invoke a backend or model. Screenshot generation, manual capture
time, and selector-maintenance time were not re-measured here. The prior
2026-12-01 assessment reports a **3.54 s** automated capture run and estimates
**5–10 minutes** for manual capture of five states; treat those as prior
reported evidence, not measurements from this evaluation. Human image and
instruction review remains necessary.

### Recommendation for Gate B

**Recommend retaining MyST/Jupyter Book 2 for human Gate B acceptance at this
time.** It provides the same local searchable book experience, has nearly
identical warm build time, and has a substantially smaller installed
dependency tree with no audit findings. VitePress produced a smaller static
site and a clean, readable mobile layout, but its current isolated install
reported three unresolved audit findings and a materially larger dependency
tree. Review those findings before accepting VitePress as permanent tooling.

This is a recommendation, not Gate B acceptance or a permanent migration. The
VitePress directory is an evaluation-only copy; do not retain both frameworks
as a permanent setup. A human reviewer should make the final selection after
considering the VitePress audit findings, MyST's first-build network
dependency, and the repository's desired maintenance burden.
