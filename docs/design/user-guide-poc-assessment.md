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
