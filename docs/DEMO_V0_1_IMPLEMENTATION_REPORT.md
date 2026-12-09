# PReBi Demo v0.1: local implementation report

## Status and scope

The synthetic lecturer workflow and local release candidate are prepared for
independent review. Gate B is **not accepted**, deployment is **not
authorized**, and publication is blocked by outstanding decisions below.

- Original approved baseline: `8b154421f6c2cb125b31189c4b87a20a046c8b96`.
- Foundation: `ceba5f679afe426fa81835c38e6a6de902fe1a24`; its incomplete
  report: `ed0729e24fdc5ac479b20b467e8f3d601cb8339e`.
- Continuation began on clean `demo-v0.1` at `ed0729e24fdc5ac479b20b467e8f3d601cb8339e`.
- Workflow implementation: `24057e5bdedd1489a7d4d196caef6a22e1022cf7`.
- DEMO-U01 continuation began on clean `demo-v0.1` at
  `68ea2f54ee654fa38cb90d7cc4e54c795c786999`; navigation implementation and
  screenshot evidence: `4946dc7604331977032b889136679e7922739964`.
- DEMO-REL01 began on clean `demo-v0.1` at
  `79b09f1d7c2a7cbc20a4d6236df0bb9a30715a6a`.
  Hardening: `1039c60701c9cefbb72c09d9c7e3870ae3a686b6`; additional
  provenance tests and final candidate source/build-input commit:
  `4a8eb20e71e9d53f9c7c1454c37cb37a363d3af0`.
- This report is committed separately; its exact commit is available in
  `git log -- docs/DEMO_V0_1_IMPLEMENTATION_REPORT.md`.
- Issue #60 and its comments were retrieved with `gh issue view`. Earlier
  continuation and U01 commits were pushed at the user's subsequent request.
  No REL01 commit was pushed and no deployment, issue modification or
  infrastructure creation was performed. The existing Pages workflow is unchanged.

## Implementation and provenance

Three bundled German examples start at prepared, analytics-confirmed and
analytics-review stages. The third is a longer synthetic reflection, not a fix
for M8-U01. Local adapters supply deterministic analytics and paired feedback
through existing API validators, coordinators and workflow components.
Unsupported reflection ID/text combinations fail rather than falling back to
the network. Arbitrary PDF preparation and research imports are unavailable;
only compatible demo backup restoration is exposed. The feedback channel is
intentionally absent pending institutional selection.

The DEMO-REL01 issue comment and current human instruction explicitly approve
the existing compile-time demo-only synthetic provenance exception. They also
confirm institutional publication and branding authorization. Neither decision
grants Gate B acceptance, selects a feedback channel, approves privacy/legal
information or authorizes deployment.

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
| U01-AC03 | Passed | `Demo v0.1` checked on every destination at desktop and mobile widths; both existing logos appear in screenshots. Institutional branding authorization was subsequently confirmed in REL01. |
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
Gate B, deployment and the outstanding security, privacy and other acceptance
gaps below remain open.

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

These results describe the earlier continuation. REL01 results below supersede
its dependency and recovery findings. Browser tests are focused scenarios, not
a proof of every path or a security penetration test.

## DEMO-REL01 release preparation

| Requirement | Status | Evidence and limitations |
| --- | --- | --- |
| REL01 | Passed | Fresh `npm audit` initially found moderate fast-uri and high Vite advisories. The existing transitive `fast-uri` was overridden from 3.1.8 to 3.1.9; Vite was pinned from 8.3.2 to 8.3.3. Final full and `--omit=dev` audits each report zero findings. No runtime dependency was added. |
| REL02 | Blocked | Nine production Chromium scenarios exercised subpath hosting, route tampering, network isolation, exports, reset/restore and a real standard-database sentinel. Same-origin isolation and CSP allowances remain security decisions, not a boundary; the deployment origin is undecided. Direct unsupported adapter calls have not been independently exercised. |
| REL03 | Partially verified | The demo browser test stalls an actual local response after durable pending state, closes the tab and checks interrupted recovery without retry; another injects a quota failure during correction, retries and reloads the exact state. Desktop/mobile workflows, two-tab locking and standard sentinel preservation also passed. Exhaustive storage/race, keyboard-only end-to-end and human accessibility testing remain outstanding. |
| REL04 | Blocked | Candidate inventory, fixture review, pattern scan and license metadata review are below. The narrow scan does not prove absence of all confidential data or satisfy independent redistribution clearance and complete third-party notice obligations. |
| REL05 | Passed | German introduction and quick start prohibit real reflections, personal and research data, explain local simulation and generic first-segment feedback, and retain the not-yet-released statement. |
| REL06 | Blocked | Feedback and privacy/legal integration plan and proposed wording are below; URLs, approvals and collection remain absent. |
| REL07 | Passed | Candidate built and tested from exact committed inputs, with toolchain, lockfile digest and file checksums below. The candidate is local and is not published. |
| REL08 | Prepared; blocked for deployment | Conditional separate Pages configuration, origin assessment and rollback are documented below. No target, credentials, workflow or deployment was created. |
| REL09 | Prepared for independent review | This report records evidence, a walkthrough and outstanding decisions. It does not declare Gate B or publication ready. |
| REL10 | Deferred | Deployment and post-deployment checks require separate authorization. |

### REL01 executed checks

- `npm audit` and `npm audit --omit=dev`: **0 vulnerabilities** after updates.
  The original full audit reported four fast-uri advisories
  (GHSA-w74x-v6f9-j3xg, GHSA-xhq7-xmqj-769h, GHSA-wjr9-j795-jxcr,
  GHSA-333x-w4r6-6crp) and six Vite advisories
  (GHSA-698v-4r3x-3vcv, GHSA-r825-w8mm-5pxw, GHSA-587h-7wmj-h5pm,
  GHSA-9jrq-w75r-8gcw, GHSA-rq7h-c2jc-7f22, GHSA-vfpm-58rq-9qcg).
  Vite's large-chunk build warning remains a performance advisory.
- `npm test`: **537 passed, 0 failed** with patched dependencies, including
  standard-mode rejection of the synthetic backend sentinel.
- `npm run test:wp6-browser`: **29 passed, 0 failed** with patched dependencies.
- `npm run build -- --outDir <session>/files/rel01-standard-build`: passed.
- `npm run build:demo -- --outDir <session>/files/rel01-final-candidate`:
  passed from clean committed source `4a8eb20e71e9d53f9c7c1454c37cb37a363d3af0`.
- `DEMO_BUILD_DIR=<session>/files/rel01-final-candidate node --test tests/demo.browser.test.mjs`:
  **9 passed, 0 failed**. Full approval/export/reset/restore ran at 1440×900
  and 375×812; correction/rejection, keyboard navigation, interrupted request
  recovery, write-failure retry and draft preservation were also checked.
  The tests asserted demo zero-sentinel/model/fixture provenance, rejected
  tampered synthetic provenance and an incompatible backup, and observed no
  unexpected API/external requests. Standard-mode tests separately reject the
  sentinel. The test which checks PDF and ZIP also recorded no CSP violations.
- `git diff --check`: passed before each code commit.

### CSP and origin assessment

The prior `connect-src 'self'` policy blocked React-PDF's embedded WASM
`data:` fetch. React-PDF fell back to synchronous decoding and the PDFs still
rendered, but a CSP violation was observed. This revision **explicitly widens**
only `connect-src` to `'self' data:` to permit that local data URL. It does not
permit an additional network origin; browser checks subsequently saw no CSP
violations in the exercised PDF/ZIP workflow. `script-src 'unsafe-eval'` remains
necessary for current AJV runtime compilation; inline styles, data/blob images,
data fonts and blob workers remain permitted. `object-src`, `base-uri` and
`form-action` are `none`. The meta policy does not stop same-origin API calls
and cannot provide all protections available via HTTP response headers. A
security reviewer must assess the allowances, possible precompiled validators
and production host headers before release.

Project Pages repositories under `https://nguyenhongquy.github.io/` share the
same scheme, host and port. The proposed `nguyenhongquy/prebi-demo` repository
would therefore share an origin with the existing Pages site, despite separate
paths and repository names. IndexedDB/Web Lock namespaces reduce accidental
collisions but do not protect against another same-origin application or service
worker. **Recommendation:** use a separately controlled, distinct HTTPS origin
for the demo; alternatively obtain an explicit documented security/privacy
acceptance of the shared-origin risks and service-worker scope. The responsible
human must decide before configuring any host.

### Content, asset and redistribution audit

Only the two project logos, Figtree fonts and license, JSZip license, generated
HTML/CSS/JS and PDF code were emitted; the exact candidate inventory follows.
The three displayed examples are sourced from the first two synthetic bundle
entries and the separately authored long synthetic text in `demoFixtures.ts`.
The two feedback artifacts originate in versioned synthetic schema fixtures.
The adapter replaces claims with generic text and points them to the first
segment, regardless of substance: this is simulation, not inference, evidence
of an actual model, or a pedagogical assessment. There is no arbitrary PDF or
research input UI; the separate backup envelope and model/sentinel checks
prevent accidental operational import, not intentional malicious changes.

A case-sensitive scan of emitted HTML/JS/CSS/JSON for private-key headers,
GitHub-token/AWS-key patterns and `PREBI_G1_BACKEND_URL` found no matches. An
earlier case-insensitive scan flagged the React-PDF bundle, but exact
case-sensitive key patterns returned no match. This limited pattern scan and
fixture inspection cannot guarantee absence of every credential or private
content; independent content and generated-bundle review remain required.
Figtree's OFL and the chosen JSZip MIT license are emitted. Locked non-dev
entries report MIT (83), ISC (5), BSD-3-Clause (1), Apache-2.0 (1),
MIT-or-GPL (1), and MIT-and-Zlib (1), with no missing lockfile license metadata.
These counts include optional/dependency entries, not a proven list of shipped
modules. License metadata is not a substitute for checking each included
component's notices and redistribution terms; a complete third-party notice
inventory and approval are required before publication.

### Proposed feedback and privacy/legal integration (not enabled)

After an institution selects and approves a destination, add a clearly
labelled, ordinary user-initiated link, with no automatic workspace data,
reflection text, identifiers or evaluation responses attached. Proposed
German label: **„Freiwilliges Feedback zur Bedienbarkeit“**. Proposed notice:
**„Der Link öffnet einen externen Dienst. Bitte übermitteln Sie keine
personenbezogenen Daten oder Reflexionstexte.“** Obtain and display the
approved external destination and privacy notice only after review. Any
proposed questions must concern formative usability only, not a new research
instrument or LLM/pedagogical effectiveness assessment. Proposed legal link
labels are **„Datenschutz“** and **„Impressum“**, with text, destination,
retention, hosting and any provider disclosures supplied and approved by the
responsible institution. No destination, legal wording or data collection is
approved by this plan.

### Human walkthrough and technical recommendation

1. On a local production build, inspect the German demo notice, prohibition,
   Kurzanleitung, branding and preparation examples; verify a fresh start and
   that reload does not replace an existing workspace.
2. With simulated permissions only, take R001 through analysis, confirmation,
   feedback comparison, editing and approval; examine DEMO-marked PDF, ZIP and
   JSON. On R003, inspect and correct the long example; exercise rejection on
   another reflection.
3. Check keyboard navigation and a narrow viewport, reload, second-tab lock,
   confirmed reset and demo-backup restoration. Inspect network activity; do
   not enter real or personal data.
4. Review the asset, license, origin and CSP dispositions and compare the
   candidate files with the checksum manifest.

Recommendation: **submit for independent technical and human Gate B review,
not acceptance**. Resolve the outstanding origin/security, notice/asset,
feedback and legal/privacy decisions and additional focused checks before
proposing publication. Deployment remains separately authorized.

## Acceptance evidence

| Criterion | Status | Evidence or remaining gap |
| --- | --- | --- |
| AC01 | Passed | Both final production builds and TypeScript checks passed. |
| AC02 | Passed | 537 existing and added regression tests passed. |
| AC03 | Passed | Production build served under `/demo/`; workflow, reload and required assets worked in Chromium. |
| AC04 | Passed | Fresh workspace initialized with no backend configuration. |
| AC05 | Passed | Both local adapters passed existing validators during browser generation and workflow completion. Incompatible backups were rejected; direct unsupported adapter calls remain untested. |
| AC06 | Passed | Correction, confirmation, comparison, editing, evaluation, approval and rejection exercised; independent human functional review remains required. |
| AC07 | Passed | No API, failed, or external requests observed in the exercised production workflow. This does not prove every possible path. |
| AC08 | Passed | Tested legacy, preparation, review, evaluation and API query parameters did not activate those routes or requests. |
| AC09 | Blocked | Reset and restore preserved a standard IndexedDB sentinel; complete standard storage and all failure/race paths were not independently verified. |
| AC10 | Blocked | Saved correction survives reload, another tab is read-only, and interrupted request and injected failed-save retry were exercised. All persistence failure and race paths were not tested. |
| AC11 | Passed | Downloaded PDF and ZIP PDF text identify demo; backup is wrapped, restores in demo, and standard research import rejects the wrapper. Protection is against accidents, not tampering. |
| AC12 | Blocked | The candidate inventory, synthetic fixture review and limited secret-pattern scan are recorded; independent confidential-content and complete redistribution/notice clearance remain. |
| AC13 | Blocked | Dependency audits are clean and branding is authorized; CSP, origin, feedback destination, legal/privacy and remaining redistribution decisions are open. |
| AC14 | Blocked | German instructions, desktop/mobile workflow and keyboard navigation were checked; a full keyboard-only journey and human accessibility review remain outstanding. |
| AC15 | Passed | Source commit, build manifest, conditional publication and rollback procedure are recorded below. This does not authorize release. |

## Publication blockers and recommended decisions

1. **Security/origin:** decide the distinct-origin recommendation, CSP
   allowances and host headers; independently review network and storage risks.
2. **Institutional/privacy:** select an approved feedback channel, provide
   approved privacy/legal information and decide how external hosting and data
   handling are disclosed.
3. **Content/licensing:** independently clear fixture and asset content,
   complete transitive third-party notice/redistribution review, and retain
   required notices. Institutional branding/publication authorization and the
   narrow provenance exception have been confirmed; simulated consent is not
   approval for research data.
4. **Verification:** independently review the implementation and candidate;
   exercise direct unsupported adapter calls, additional storage/race cases
   and a full keyboard-only journey. Gate B and deployment authorization
   remain separate human decisions.

## REL01 local candidate manifest

Source and build input: `4a8eb20e71e9d53f9c7c1454c37cb37a363d3af0`,
including code commit `1039c60701c9cefbb72c09d9c7e3870ae3a686b6`; subsequent
report-only commits are not build inputs. Candidate location:
`<session>/files/rel01-final-candidate`. Build command:
`npm run build:demo -- --outDir <session>/files/rel01-final-candidate`.
Toolchain: Node `v26.13.1`, npm `11.20.0`, Vite `8.3.3`,
fast-uri `3.1.9`; lockfile SHA-256
`2e1824a242b5967defdb75457a6f599d50401b80a3e92bdd3f963c1c35d0ee26`.
These files are local review material, not published release artifacts.

| Relative file | SHA-256 |
| --- | --- |
| `PReBi_Logo.png` | `ffd978f42908a01fb7c1001ea89a0c77240d84a20921eee11f5851e36557a60b` |
| `ph-ludwigsburg-logo.png` | `f3c7c50e265a6cb9b74defc3bb93810c34942105369de5d27a80368276b2b579` |
| `index.html` | `8824bf6c0c089637f66723198cc9414f235ea85e9b8ad93787605a396114043f` |
| `assets/Figtree-Bold-54LQ8w3B.ttf` | `183bf1a8523731738c72be9aa8236453a21d6a3ed70bd8e5266723b212331dc4` |
| `assets/Figtree-Medium-WmqbKcz4.ttf` | `1d82a420848199557947ec2c42235fd7874a47fa8b03fde0313a1b2f0f5386c4` |
| `assets/Figtree-Regular-q6CWd6s5.ttf` | `4e2e9876c4a908c2cbe410ceb648e4724464a84492bd49cb2d6e7b0d3f769a66` |
| `assets/Figtree-SemiBold-Bfcy6I72.ttf` | `1b76aae525b51758fc0c9c5096f33d90831657d3ad2fe3c34fb7e666d76f8960` |
| `assets/StudentFeedbackLetterPdf-BRtLqhk4.js` | `a055cd4ee6895132cec483cf8caf234e2673d9380ad16b6f74ffd58f1e9ccc55` |
| `assets/index-CNCTYAdD.css` | `ce57390d84adfd10da285a214616c17520e67be298b072923d69081ca85d1994` |
| `assets/index-D_9KLkkB.js` | `2ced7aa2c476da314903fdf7379d343a7f13eb47bdca575a6edd7a141bbf9b8f` |
| `assets/react-pdf.browser-Df4uQOOd.js` | `16e4657aeece09cd16ca7c26cf2d0b6d68a2bfb740134c46e959caf716378f6c` |
| `fonts/Figtree/Figtree-Regular.ttf` | `4e2e9876c4a908c2cbe410ceb648e4724464a84492bd49cb2d6e7b0d3f769a66` |
| `fonts/Figtree/OFL.txt` | `15bd7f282c243b67dd3dab48ec06b350d71b2bb91cdac5cc2b4fb2f6e2ba4a9a` |
| `licenses/JSZip-LICENSE.markdown` | `566c953c6090b1218ca6217dd7359d45dde46581968586dc607d59a78af6a9c4` |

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

This is a plan only; it creates no workflow, host or repository. After the
origin decision and separate Gate B and deployment authorization:

1. Select the reviewed immutable source commit and approved target. For a
   separate GitHub Pages project, configure that target's Pages source as
   GitHub Actions only after confirming the approved origin, permissions,
   host headers and service-worker scope. If an independent origin requires a
   different host, adapt the static upload to that host; repository separation
   alone does not provide origin isolation.
2. In an isolated checkout of that exact commit with the reviewed Node/npm
   toolchain, run `npm ci`, the audits and tests listed above, then
   `npm run build:demo`. Review the `dist-demo` contents, calculate SHA-256
   checksums for every file and compare the complete file set and hashes with
   the approved manifest. Investigate differences and obtain review; do not
   silently substitute a new build.
3. If GitHub Pages is approved, a separate target-specific workflow should
   check out the approved commit, set up the reviewed Node version, run
   `npm ci` and the required checks, build `dist-demo`, verify the approved
   manifest, then use Pages configure/upload/deploy actions with artifact path
   `dist-demo`. Grant `contents: read` to build and `pages: write` plus
   `id-token: write` only to a protected `github-pages` deployment job. Pin
   reviewed action versions and restrict deployment to an authorized trigger.
   The existing `.github/workflows/pages.yml`, its `dist` artifact, and the
   existing website must remain unchanged.
4. Preserve an accessible prior approved static artifact and its manifest, and
   document the authorized operator and removal route before publishing. After
   the separately authorized upload, check the exact HTTPS URL and subpath,
   response headers/CSP, all assets, reload, local workflow and network
   isolation, and verify the existing website is unchanged. These live checks
   are explicitly deferred to REL10.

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
REL01 changes `package.json`, `package-lock.json`, `src/G11Workbench.tsx`,
`vite.config.ts`, `tests/demo.browser.test.mjs`, and this report. No Pages
workflow or standard research contract was modified.
