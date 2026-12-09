# User-guide maintenance

This directory contains the German 0.3.0-draft lecturer guide and the
separately labelled synthetic legacy-demo chapter. The guide references a
provisional frontend commit only; it is not qualified for a G1.1 release.
The release manifest must remain `draft`, `not_qualified`, and `pending`.

## Requirements and installation

Node.js 22.12.0 or newer is recommended (Vite 8 requires
`^20.19.0 || >=22.12.0`); npm ships with Node.js. Install frontend tooling
from the repository root only when regenerating the legacy screenshots:

```bash
npm ci
```

Install the pinned documentation and browser-test tools from this directory:

```bash
npm ci
npx playwright install chromium
```

`mystmd` remains pinned at 1.14.0 and Playwright at 1.65.1. The pins describe
the CLI and browser automation packages; they do not pin the content of the
MyST `book-theme` template. A first MyST build may retrieve that template and
requires network access. A fresh npm cache or the Chromium installation also
requires package/browser download access.

## Build and preview

The ordinary build reads the reviewed screenshots already in `images/`. It
does not start the application, run a capture, or replace images:

```bash
npm run build
```

The static site is written to `_build/html`. The MyST preview is available
with:

```bash
npm run start
```

Build-time network access (the first theme retrieval) and viewing-time network
access are separate concerns. During the preliminary archive check, browser
requests to external hosts are blocked while the extracted guide is served
over local HTTP; the implementation report records the observed requests and
what remained usable. This is not the final DOC10 offline qualification.

## Synthetic screenshot capture

Capture is an explicit maintenance action. It starts the frontend Vite server
at `127.0.0.1:4179`, uses the built-in synthetic `?workflow=lecturer` scenario,
blocks service workers, and installs HTTP/API and WebSocket guards before
navigating. Only the required local Vite static resources are allowed. A
blocked unexpected request, page error, or incomplete image set makes the run
fail. The local Vite hot-reload WebSocket is also blocked (and recorded); no
WebSocket is connected to an upstream service. Capture outputs go to an
ignored `.capture-staging/run-*` directory; they are never copied over
reviewed images automatically.

```bash
npm run screenshots
```

Review the staged images against the approved scenario and existing reviewed
images. Only after explicit human review, manually promote an approved,
complete set to `images/` and inspect the resulting diff. Never promote a
partial or failed run. The manual legacy demo remains separately available
from the frontend repository root:

```bash
npm run dev
```

Then open `http://127.0.0.1:5174/?workflow=lecturer`. This synthetic prototype
reads no files and calls neither a backend nor a model; it is not the G1.1
application.

The G1.1 source-derived entry instructions in C01 use
`?workflow=g1.1` and `?workflow=preparation`. Do not use the legacy screenshot
command as G1.1 UI verification. This increment is text-first; it does not
run screenshot capture or replace reviewed images. Existing reviewed legacy
images remain unchanged.

## Tests and local archive

Run the Node built-in tests (including fail-closed local capture fixtures,
guide content, archive provenance, and retained evidence cleanliness):

```bash
npm test
```

Create a draft archive (the package command performs a fresh build) and
inspect the extracted archive through a local HTTP server:

```bash
npm run package
npm run verify:archive
```

The package command first requires clean, committed guide sources plus the
C2a traceability and implementation reports, removes any existing generated
HTML, and runs a fresh `npm run build`. It rechecks source identity and
cleanliness before creating a candidate archive, then extracts and checks all
chapter routes, internal links, representative search, narrow-screen layout,
desktop layout, and retained images before publishing the local ZIP. A failed
build or verification removes the candidate and does not leave a success-shaped
archive. Metadata names the exact documentation source commit used by the
build. To view an extracted archive, bind the static server to loopback:

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

The ignored archive is written to `dist/prebi-user-guide-0.3.0-draft.zip`. It
contains `html/`, `release-manifest.json`, and the German `ANSEHEN.txt`; it is
a local draft artifact, not a published release.

Maintain the independent draft states and provisional documentation
references in `release-manifest.json` deliberately. The pinned frontend and
historical backend reference do not establish a newly qualified
frontend/backend combination. Compatibility must remain `not_qualified`;
documentation acceptance stays `pending` until its separate human decision.
Packaging never starts the PReBi application, calls a provider, captures
screenshots, or publishes the archive.
