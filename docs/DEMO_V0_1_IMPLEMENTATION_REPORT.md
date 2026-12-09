# PReBi Demo v0.1: local implementation report

## Status and scope

The synthetic lecturer workflow is implemented for independent review. Gate B
is **not accepted** and publication is **not authorized**. Several acceptance
criteria remain blocked by missing evidence or human decisions below.

- Original approved baseline: `8b154421f6c2cb125b31189c4b87a20a046c8b96`.
- Foundation: `ceba5f679afe426fa81835c38e6a6de902fe1a24`; its incomplete
  report: `ed0729e24fdc5ac479b20b467e8f3d601cb8339e`.
- Continuation began on clean `demo-v0.1` at `ed0729e24fdc5ac479b20b467e8f3d601cb8339e`.
- Workflow implementation: `24057e5bdedd1489a7d4d196caef6a22e1022cf7`.
- DEMO-U01 continuation began on clean `demo-v0.1` at
  `68ea2f54ee654fa38cb90d7cc4e54c795c786999`; navigation implementation and
  screenshot evidence: `4946dc7604331977032b889136679e7922739964`.
- This report is committed separately; its exact commit is available in
  `git log -- docs/DEMO_V0_1_IMPLEMENTATION_REPORT.md`.
- Issue #60 and its continuation comment were retrieved with `gh issue view`.
  The existing Pages workflow was not changed. No continuation commit was
  pushed, and no deployment, issue modification or infrastructure creation was
  performed.

## Implementation and provenance

Three bundled German examples start at prepared, analytics-confirmed and
analytics-review stages. The third is a longer synthetic reflection, not a fix
for M8-U01. Local adapters supply deterministic analytics and paired feedback
through existing API validators, coordinators and workflow components.
Unsupported reflection ID/text combinations fail rather than falling back to
the network. Arbitrary PDF preparation and research imports are unavailable;
only compatible demo backup restoration is exposed. The feedback channel is
intentionally absent pending institutional selection.

The previous implementation session recorded human authorization for a
compile-time, demo-only synthetic provenance exception. The original
authorization wording was not independently recovered for this report, and the
continuation comment explicitly notes that independent verification is missing.
The reviewer should confirm the authorization record before Gate B.

The exception accepts an all-zero feedback backend commit only for the demo
build with model `synthetic-fixture-model-no-provider` and
`fixture_mode: synthetic-no-provider`; only a matching synthetic pair is
comparable there. Analytics uses `synthetic-demo-no-provider` and the same zero
generation-backend sentinel. Existing schema metadata still contains its fixed
`source_commit` descriptor; it is **not evidence of an executed backend**.
Standard builds continue to reject the sentinel for generation evidence and
mark synthetic pairs non-comparable. The exception and standard import guard
have focused regression tests.

The demo has separate IndexedDB and Web Lock names. These are isolation against
accidental application interference, **not a security boundary** between
applications sharing an origin. Demo backups use a distinct envelope and
validate bundled reflection identity/text and synthetic provenance; this
prevents accidental mixing, not deliberate file manipulation.

## Quick start

1. Run `npm run build:demo`; serve its static output under a repository subpath.
2. Select **Demo starten**. Activate the two explicitly simulated permissions;
   neither represents research consent.
3. Open R001 to generate and confirm analytics, then generate, compare, edit and
   approve or reject the feedback. R002 and R003 start further along the workflow.
4. Use **Vorbereitung**, **Analyse**, **Feedback** and **Export** to move
   between views without a fixed sequence. Export marked PDF, ZIP or demo JSON
   from **Export**. Use
   **Arbeitsbereich verwalten** for backup restoration or confirmed reset.
   Close an open feedback review via **Zur Generierung** before reset.

Work remains in the current browser and is not an external backup. Do not enter
real participant or operational research data.

## DEMO-U01 navigation correction

The approved issue comment was retrieved through GitHub. The demo now uses the
shared shell for four non-linear destinations. Preparation displays the bundled
synthetic texts; analysis and feedback reuse their existing workbench task
views. Navigation passes through the existing correction/evaluation draft and
review/autosave guards. Switching generation tasks remains unavailable while
the active queue is running or awaiting explicit continuation. Existing
workspace discovery completes before the start control is shown; the original
initialization and lock protections remain in place.

| Criterion | Status | Executed evidence |
| --- | --- | --- |
| U01-AC01 | Passed | Production Chromium traversed all four destinations, checked their order, viewed R001 in preparation and returned to Feedback without a linear sequence. The heading is `Reflexionsanalyse und Feedback`. |
| U01-AC02 | Passed | No `in Entwicklung` label in demo navigation; browser workflow generated, compared, edited, approved and rejected feedback. Existing eligibility and queue guards remain. |
| U01-AC03 | Passed | `Demo v0.1` checked on every destination at desktop and mobile widths; both existing logos appear in screenshots. Branding remains subject to human publication authorization. |
| U01-AC04 | Passed | Exactly one active `aria-current="page"` control checked after each transition. Selected reflection and simulated permissions survive navigation; correction-draft exit is guarded and feedback edits survive switching to Analysis and back. Route manipulation and no API/external requests were tested. |
| U01-AC05 | Passed | Exact neutral introduction and prohibition checked, keyboard-opened Kurzanleitung exposes publication and technical limitations. A saved R003 correction survived reload; no start control was shown after the existing workspace was discovered. |
| U01-AC06 | Passed | Six production-demo browser scenarios, desktop 1440×900 and mobile 375×812 navigation/focus/overflow checks, 537 standard regression tests, 29 standard browser tests and both production builds passed. These focused checks are not a full accessibility audit. |

U01 verification commands:

- `npm run build:demo -- --outDir <session>/files/u01-build-3`: passed.
- `DEMO_BUILD_DIR=<session>/files/u01-build-3 DEMO_SCREENSHOT_DIR=docs/demo-u01 node --test tests/demo.browser.test.mjs`:
  **6 passed, 0 failed**. The production build was served under `/demo/`.
  The scenarios observed no API or external requests on their tested paths.
- `npm run build -- --outDir <session>/files/u01-standard-build-2`: passed.
  Both builds reported Vite's large-chunk advisory.
- `npm test`: **537 passed, 0 failed**.
- `npm run test:wp6-browser`: **29 passed, 0 failed**, including standard
  review checkpoint and keyboard regressions.

Screenshots are locally committed synthetic demo evidence, not publication
approval: [desktop welcome](demo-u01/u01-desktop-welcome.png),
[desktop feedback](demo-u01/u01-desktop-feedback.png),
[mobile welcome](demo-u01/u01-mobile-welcome.png), and
[mobile feedback](demo-u01/u01-mobile-feedback.png). Welcome screenshots show
the expanded keyboard-accessible guide and R001 example; feedback screenshots
show the active destination and R002. Browser tests also checked no horizontal
document overflow in each tested destination.

Changed files: `src/AppShell.tsx`, `src/AppShell.css`,
`src/G11Workbench.tsx`, `src/G11Workbench.css`,
`tests/demo.browser.test.mjs`, the four screenshots in `docs/demo-u01/`,
and this report. Standard navigation and research contracts were not changed.
Gate B, publication and the earlier security, institutional and other
acceptance gaps below remain open.

## Executed verification

Commands ran locally on the continuation implementation:

- `npm test`: **537 passed, 0 failed**. The pre-continuation placeholder report
  described 535 tests; it was not evidence of this workflow.
- `npm run build -- --outDir <session>/files/standard-continuation-build-final`:
  passed, including TypeScript; Vite reported large chunks.
- `npm run build:demo -- --outDir <session>/files/demo-verification-5`: passed,
  including TypeScript; Vite reported large chunks.
- `DEMO_BUILD_DIR=<session>/files/demo-verification-5 node --test tests/demo.browser.test.mjs`:
  **3 passed, 0 failed**, headless Chromium, served locally under `/demo/`.
  The scenarios exercised initialization, analytics generation/confirmation,
  paired generation, comparison, revision, approval and rejection, marked PDF
  text and ZIP contents, JSON backup, rejected research import, reset/restore,
  reload after saved correction, a standard-database sentinel, and second-tab
  read-only locking. They checked observed requests and blocked unexpected
  external or `/api/` requests. Route parameters and initial mobile/keyboard
  navigation were also exercised.
- `npm audit --omit=dev`: **one moderate vulnerability**, `fast-uri` 3.0.0–3.1.8
  (GHSA-w74x-v6f9-j3xg, GHSA-xhq7-xmqj-769h, GHSA-wjr9-j795-jxcr,
  GHSA-333x-w4r6-6crp); a fix is available. No dependency was changed.
- `git diff --check`: passed before the implementation commit.

The browser tests are focused scenarios, not a proof of all paths or a security
penetration test. In particular, interrupted in-flight generation recovery,
unsupported adapter inputs through the production browser, and a complete
mobile/keyboard journey were not independently exercised.

## Acceptance evidence

| Criterion | Status | Evidence or remaining gap |
| --- | --- | --- |
| AC01 | Passed | Both final production builds and TypeScript checks passed. |
| AC02 | Passed | 537 existing and added regression tests passed. |
| AC03 | Passed | Production build served under `/demo/`; workflow, reload and required assets worked in Chromium. |
| AC04 | Passed | Fresh workspace initialized with no backend configuration. |
| AC05 | Passed | Both local adapters passed existing validators during browser generation and workflow completion. Unsupported-input browser coverage remains outstanding. |
| AC06 | Passed | Correction, confirmation, comparison, editing, evaluation, approval and rejection exercised; independent human functional review remains required. |
| AC07 | Passed | No API, failed, or external requests observed in the exercised production workflow. This does not prove every possible path. |
| AC08 | Passed | Tested legacy, preparation, review, evaluation and API query parameters did not activate those routes or requests. |
| AC09 | Blocked | Reset and restore preserved a standard IndexedDB sentinel; complete standard storage and all failure/race paths were not independently verified. |
| AC10 | Blocked | Saved correction survives reload and another tab is read-only; interrupted-request recovery and all persistence failure paths were not tested in this demo. |
| AC11 | Passed | Downloaded PDF and ZIP PDF text identify demo; backup is wrapped, restores in demo, and standard research import rejects the wrapper. Protection is against accidents, not tampering. |
| AC12 | Blocked | Emitted file inventory is below and fixtures are synthetic by design, but independent confidential-data, credentials, content and redistribution clearance has not been completed. |
| AC13 | Blocked | CSP and dependency assessment are recorded, but vulnerability, CSP risk, branding, feedback destination and legal/privacy decisions remain open. |
| AC14 | Blocked | German instructions, desktop workflow and initial 375px layout/keyboard focus were checked; full mobile and keyboard workflow and human accessibility review remain outstanding. |
| AC15 | Passed | Source commit, build manifest, conditional publication and rollback procedure are recorded below. This does not authorize release. |

## Publication blockers and recommended decisions

1. **Security:** update the affected transitive `fast-uri` dependency to a
   fixed version under the normal dependency review process, rerun builds,
   tests and audit, or obtain an explicit documented risk acceptance.
2. **CSP:** the demo meta policy uses `connect-src 'self'` for local React-PDF
   font fetches, `unsafe-eval` for AJV and inline styles. It does not prevent
   same-origin API requests by itself. Independent security review should assess
   tightening these allowances, browser compatibility, origin isolation and
   the fail-closed adapters/network evidence.
3. **Institutional:** obtain branding/publication authorization, choose an
   approved feedback channel that does not automatically transmit workspace
   content, and provide approved privacy/legal information.
4. **Research:** independently verify the recorded demo-only provenance
   authorization and review fixture/content/asset clearance. Do not interpret
   simulated consent as approval for research data.
5. **Verification:** exercise interrupted requests and persistence failures,
   initialization against an existing workspace, unsupported adapter input,
   and full mobile/keyboard interactions; complete independent Gate B checks.

## Previous continuation build manifest

The following historical SHA-256 values describe the local production build from
`24057e5bdedd1489a7d4d196caef6a22e1022cf7` at
`<session>/files/demo-verification-5`; they are not the U01 build and are not
published artifacts. A new manifest is required for any proposed release.
The demo copies only explicitly listed logos, the PDF font and licenses;
CSS-imported fonts and compiled code are generated by Vite. Existing synthetic
reflection and feedback fixtures are embedded in compiled JavaScript.

| Relative file | SHA-256 |
| --- | --- |
| `PReBi_Logo.png` | `ffd978f42908a01fb7c1001ea89a0c77240d84a20921eee11f5851e36557a60b` |
| `ph-ludwigsburg-logo.png` | `f3c7c50e265a6cb9b74defc3bb93810c34942105369de5d27a80368276b2b579` |
| `index.html` | `87fc3df3e05af248f1500c293a98add24570261bf1a67c6086c05f8189703b9a` |
| `assets/Figtree-Bold-54LQ8w3B.ttf` | `183bf1a8523731738c72be9aa8236453a21d6a3ed70bd8e5266723b212331dc4` |
| `assets/Figtree-Medium-WmqbKcz4.ttf` | `1d82a420848199557947ec2c42235fd7874a47fa8b03fde0313a1b2f0f5386c4` |
| `assets/Figtree-Regular-q6CWd6s5.ttf` | `4e2e9876c4a908c2cbe410ceb648e4724464a84492bd49cb2d6e7b0d3f769a66` |
| `assets/Figtree-SemiBold-Bfcy6I72.ttf` | `1b76aae525b51758fc0c9c5096f33d90831657d3ad2fe3c34fb7e666d76f8960` |
| `assets/StudentFeedbackLetterPdf-DukwXdAS.js` | `be1bc8a52fcd0fc4bbbdd353da5ac9b07fe365848424d24121c3a777018c0a53` |
| `assets/index-BLaQ-q2h.css` | `e2654e539b410e75b27fe28be24d0121ce39df4cd5fc49c78d85ee867c5a3f2a` |
| `assets/index-CqhVLwZS.js` | `aac33ec2985022ccf69ef3b6df425d2ccf4c7204c02167b1ab18612901ec4362` |
| `assets/react-pdf.browser-DVGhsKXr.js` | `db0a83376a86b5b867704111517ffe906e11a3b54361cbbbf3b541182ade3ef0` |
| `fonts/Figtree/Figtree-Regular.ttf` | `4e2e9876c4a908c2cbe410ceb648e4724464a84492bd49cb2d6e7b0d3f769a66` |
| `fonts/Figtree/OFL.txt` | `15bd7f282c243b67dd3dab48ec06b350d71b2bb91cdac5cc2b4fb2f6e2ba4a9a` |
| `licenses/JSZip-LICENSE.markdown` | `566c953c6090b1218ca6217dd7359d45dde46581968586dc607d59a78af6a9c4` |

## Conditional release and rollback procedure

Only after separate authorization and clearance: select the exact reviewed
commit, install its locked dependencies, rerun the documented tests, audit and
production build, audit every emitted file and record a new checksum manifest.
Publish the verified static output to a separately approved origin/target;
verify its subpath, HTTPS, CSP, network isolation and workflow independently.
Do not modify or replace the existing Pages site. Preserve the prior release
and its manifest before any change.

If a release must be withdrawn, an authorized operator should remove or disable
the demo from its separate target, or restore its previously approved static
release, then verify availability and that the existing website is unchanged.
Local browser data persists after withdrawal; users must separately clear their
own demo site data or use the confirmed reset. No remote action is authorized by
this procedure.

## Changed files

The continuation implementation commit changes:

- `src/AppShell.tsx`, `src/G11Export.tsx`, `src/G11Workbench.tsx`,
  `src/StudentFeedbackLetterPdf.tsx`.
- `src/analyticsApi.ts`, `src/analyticsGeneration.ts`, `src/feedbackApi.ts`,
  `src/feedbackContracts.ts`, `src/feedbackGeneration.ts`,
  `src/g11Workspace.ts`, `src/workspaceExportEligibility.ts`.
- New `src/demoBackup.ts`, `src/demoFixtures.ts`, `src/demoGeneration.ts`,
  `src/demoInitialWorkspace.ts`; updated `src/demoEntry.tsx`.
- `vite.config.ts`, `tests/demo.browser.test.mjs`,
  `tests/feedbackContracts.test.mjs`, `tests/researchContracts.test.mjs`.

The later U01 changes and screenshots are listed in the U01 section above.
