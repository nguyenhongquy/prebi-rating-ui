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
- DEMO-REL02 began on clean `demo-v0.1` at
  `28e13d7f19223da7f2aac3b1c6cdd5059fb9cee7`.
  Release-input implementation:
  `e4673aac7989a578d9465e9798768ccb0d97e946`; test synchronization and final
  candidate build-input commit: `f7758755557ec2f3e2776800476b26af229f4374`.
- This report is committed separately; its exact commit is available in
  `git log -- docs/DEMO_V0_1_IMPLEMENTATION_REPORT.md`.
- Issue #60 and its comments were retrieved through GitHub. Earlier
  continuation, U01, REL01 and REL02 commits were pushed at the user's
  subsequent requests. LIC01 is local only; no deployment, issue modification
  or infrastructure creation was performed. The existing Pages workflow is unchanged.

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

## DEMO-REL01 release preparation (historical)

This section records the REL01 state at its original commit; the REL02 section
below supersedes its remaining verification and candidate inventory.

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

## DEMO-REL02 final release closure

The REL02 issue comment was retrieved through GitHub. The following supersedes
the REL01 results where it adds evidence; REL01's manifest is historical.
Scope remains frozen, and no new dependency, backend, research instrument or
active deployment workflow was added.

| Requirement | Disposition | Evidence and remaining work |
| --- | --- | --- |
| RC01 | Prepared; human decision pending | The inactive [Pages workflow example](demo-pages-workflow.example.yml) requires an approved target, distinct HTTPS host, source SHA, locked toolchain, exact manifest, manual trigger and protected deployment job. It is not in an active workflows directory and cannot select or create a hostname. Review action pins, target access, host control, permissions and protection before use. The original Pages workflow/site are unchanged. |
| RC02 | Tested; security disposition pending | The CSP review below covers every directive and the AJV alternative. Production browser tests recorded and blocked unexpected external/API requests; direct unsupported adapter inputs fail without global `fetch`. Meta CSP and same-origin policies are not a security boundary or proof about untested paths. |
| RC03 | Blocked | The candidate emits `THIRD_PARTY_NOTICES.txt` based on 52 actual bundled npm packages and Figtree. Five packages have no complete installed or upstream notice; nested components and version-specific upstream attribution require review. Legal/institutional redistribution clearance remains outstanding. |
| RC04 | Focused tests passed | T01–T08 are mapped below. These tests use synthetic browser storage, fault injection and Chromium; they do not prove every race, browser, quota failure or same-origin threat is safe. |
| RC05 | Focused tests passed; human walkthrough pending | A keyboard-driven desktop journey covers permissions, four destinations, selection, correction, a draft dialog and focus wrap/Escape, explicit failed-edit recovery, comparison, editing, approval, JSON export and reset cancellation. The 375×812 journey exercises approval, PDF/ZIP/JSON, reset and restoration. Dialog confirmations were accepted/dismissed by the Playwright dialog handler, not by physical keyboard. This is not a full WCAG or assistive-technology audit. |
| RC06 | Candidate prepared; publication blocked | Both standard and demo builds, regressions, browser checks and audits ran. Two demo builds from the final source commit with the same installed dependency tree and toolchain matched on all 15 paths and SHA-256 hashes. A separate clean-install/cross-platform reproduction and notice clearance remain required before release. |

### Focused storage and recovery evidence

| Test | Result | Production-browser evidence |
| --- | --- | --- |
| T01 | Passed | Two fresh tabs loaded concurrently; only the lock owner could initialize. The resulting store had exactly three sessions, with no second start control or replacement from the read-only tab. |
| T02 | Passed | A second tab with the first tab owning the lock saw reset disabled; the full demo store remained unchanged. |
| T03 | Passed | A valid older backup was restored over a corrected workspace with a `QuotaExceededError` injected after transaction deletes were queued. The transaction aborted, every stored entry remained identical, and the correction survived reload. |
| T04 | Passed | A paired G1 response was stalled after its pending attempt was durable; reopening marked that same attempt interrupted with no generated original or automatic retry. |
| T05 | Passed | A feedback-draft write was failed, the entered text remained visible, explicit exact recovery completed, and the recovered draft survived reload. The keyboard journey also exercises the error and recovery control. |
| T06 | Passed | Direct Vite-loaded adapter tests reject unknown/altered reflection inputs, empty or malformed segments, invalid conditions and missing references with explicit invalid-request errors. A throwing global `fetch` recorded zero calls. This direct adapter test is not a production-browser invocation; production browser workflows independently assert no unauthorized requests. |
| T07 | Passed, scoped | Initialization, reset and compatible restore preserved a complete snapshot of the test standard IndexedDB store, containing synthetic markers at standard workspace, session and preparation keys, plus representative standard localStorage keys. These markers are not a real research workspace or exhaustive storage proof. |
| T08 | Passed | Research-format, tampered-provenance and unsupported-text backups were rejected; a before/after comparison of every demo store entry showed no partial replacement. |

### REL02 executed verification

- `npm test`: **538 passed, 0 failed**.
- `npm run test:wp6-browser`: **29 passed, 0 failed**.
- `npm audit` and `npm audit --omit=dev`: **0 vulnerabilities**.
- `npm run build -- --outDir <session>/files/rel02-final-standard`: passed.
- `npm run build:demo -- --outDir <session>/files/rel02-final-candidate` and
  the same command with `rel02-final-rebuild`: passed. Vite still reports
  chunks over 500 kB. Both used the same local installed dependencies, not
  independently installed dependencies.
- `DEMO_BUILD_DIR=<session>/files/rel02-final-candidate node --test tests/demo.browser.test.mjs tests/demoAdapter.test.mjs`:
  **16 passed, 0 failed** (15 production-browser scenarios, one direct adapter
  scenario). An earlier run exposed an asynchronous selection assertion race
  in the existing mobile navigation test; `f7758755557ec2f3e2776800476b26af229f4374`
  waits for the selected state. Two targeted reruns and the final full run
  passed; no production behavior was changed for that test synchronization.
- The inactive workflow example parsed as YAML, with manual trigger, build
  dependency and least-privilege deploy-job permissions checked locally. Pages
  metadata, permissions, hostname and deployment were not tested live.
- A Vite output chunk-module inventory was rechecked: all 52 observed bundled
  packages appear in the notices. A limited case-sensitive emitted HTML/JS/CSS
  scan for private-key headers, common GitHub/AWS token shapes and
  `PREBI_G1_BACKEND_URL` found no matches. Neither check proves comprehensive
  provenance, confidentiality or redistribution clearance.

### Directive-by-directive CSP assessment

| Directive | Purpose and remaining risk |
| --- | --- |
| `default-src 'self'` | Restricts fallback resource origins, but trusts every application and service worker on the same origin. |
| `connect-src 'self' data:` | `data:` permits the observed embedded React-PDF WASM fetch; `'self'` permits same-origin network endpoints in principle. Tested workflows made no unauthorized network requests, but CSP alone does not enforce backend isolation. |
| `script-src 'self' 'unsafe-eval'` | Existing AJV validators compile schemas at runtime. `unsafe-eval` increases the impact of script injection; no new script allowance was added. |
| `style-src 'self' 'unsafe-inline'` | Existing React/UI styling requires inline styles in current paths; inline CSS remains an injection risk. |
| `img-src 'self' blob: data:` | Supports local images and blob/data content; these schemes broaden accepted content and their minimum necessity was not fully isolated. |
| `font-src 'self' data:` | Allows bundled and embedded fonts; `data:` necessity was not independently minimized. |
| `worker-src 'self' blob:` | Retains compatibility for local/blob workers; the minimum required set was not independently minimized. |
| `object-src 'none'; base-uri 'none'; form-action 'none'` | Blocks object embedding, base URL changes and form submissions respectively. |

AJV standalone precompilation could remove `unsafe-eval`, but the existing
shared validators include multiple historical research and feedback schema
versions, formats and lazy compilation. Replacing them requires a separate
design, parity tests and contract review rather than a release-scope shortcut.
GitHub Pages does not offer general repository-controlled response headers;
meta CSP cannot provide all header-only directives such as `frame-ancestors`.
A security reviewer must disposition the retained allowances, framing,
service-worker and same-origin risks and determine host-level mitigations.

### Notice and content review

`licenses/THIRD_PARTY_NOTICES.txt` is emitted at the candidate root. Vite's
actual output chunk module graph, not lockfile counts alone, identified 52
packages including React, React-PDF, AJV, JSZip, fast-uri and their emitted
transitive modules. Available installed license texts and copyright notices are
reproduced; Figtree's OFL and JSZip's license are also emitted separately.
Brotli decoder source headers identify Google copyright and Apache 2.0; the
Apache text is included. JSZip offers MIT or GPL; MIT is the intended choice.

The installed packages and the inspected public upstream repositories provide
no complete package notice for `brotli`, `dfa`, `hsl-to-hex`,
`hsl-to-rgb-for-reals` or `media-engine`. React-PDF, Yoga and abs-svg-path
notices were sourced from public upstream repository snapshots, not verified
against each exact shipped version. Obtain version-specific copyright/license
texts or rights-holder confirmation, review embedded components (including
Yoga WASM), complete the notice inventory and obtain redistribution clearance
before publication. The notice file explicitly flags these gaps; it is not a
claim of legal approval.

Synthetic examples and fixtures remain those reviewed in REL01, including the
long authored synthetic example and generic first-segment feedback limitation.
The human-confirmed institutional branding authorization covers the two
project logos, not independent third-party legal clearance. Limited content and
secret scans do not replace independent review of all emitted material.

### REL02 candidate and reproducibility

Final build input: `f7758755557ec2f3e2776800476b26af229f4374`; the subsequent
manifest/report commit changes no build input. Platform: Darwin arm64, Node
`v26.13.1`, npm `11.20.0`, Vite `8.3.3`; lockfile SHA-256
`2e1824a242b5967defdb75457a6f599d50401b80a3e92bdd3f963c1c35d0ee26`.
The 15-file SHA-256 inventory is [demo-rel02-SHA256SUMS.txt](demo-rel02-SHA256SUMS.txt).
Local candidate: `<session>/files/rel02-final-candidate`; matching independent
output directory: `<session>/files/rel02-final-rebuild`. Both were built from
the same clean committed checkout and installed dependencies, and their full
file sets and hashes matched. This is same-environment repeatability, not yet
an independent clean-install or cross-platform reproduction.

For a future independently authorized reproduction, use an isolated checkout
of the exact build-input commit, verify the lockfile digest and reviewed
Node/npm versions, run `npm ci`, the listed audits/tests and
`npm run build:demo`, then verify every manifest hash and that there are no
extra files. If source, notices, dependencies, toolchain or assets change,
rebuild, review and approve a new commit and manifest rather than reusing this
candidate. A clean `npm ci` was not run in this shared working environment.

The inactive Pages example expects the approved manifest as
`release/SHA256SUMS` in the separately authorized target configuration. Before
any future deployment, independently approve the target and distinct host,
pin action commits, protect the `github-pages` environment, verify source
access and compare Pages' actual HTTPS host. Retain a previous approved
artifact and manifest for rollback, or document withdrawal if none exists.
Live host/header checks, publication and post-deployment smoke tests remain
deferred. No hostname, target repository, credentials or infrastructure has
been created.

## DEMO-LIC01 targeted licensing remediation

The parent issue and LIC01 approval comment were retrieved through GitHub.
LIC01 began on clean `demo-v0.1` at
`164d4039138b568200c4a39c061f42c84b7e04d3`. The exact candidate build input
is `bdc3e189f6475716e752ce554fc9ab2defeefdbe`. The subsequent manifest/report
commit changes no build input; its exact hash is available through
`git log -1 -- docs/DEMO_V0_1_IMPLEMENTATION_REPORT.md`.

| Criterion | Status | Evidence or remaining gap |
| --- | --- | --- |
| LIC-AC01 | Blocked on notices | All five exact archives and available published revisions were investigated. Brotli's Google decoder copyright attribution and Apache-2.0 text are retained alongside the unresolved port license. HSL-to-hex declares MIT in metadata but ISC in its README; the HSL fork inherits the original. Complete notices and rights remain unresolved for all five. |
| LIC-AC02 | Root notices mapped | The 13 exact package versions match manifests at their npm gitHeads. The corresponding root MIT notices are included, including the 2017 historical text for fns and reconciler; nested/generated material needs further review. |
| LIC-AC03 | Partially verified | The abs-svg-path 0.1.1 source and notice match its tag. Yoga's selected Node.cpp source and root MIT notice match v3.2.1, but published WASM/toolchain component attribution and notices are not yet established. |
| LIC-AC04 | Passed, qualified | The [evidence register](DEMO_THIRD_PARTY_LICENSE_EVIDENCE.md) records all 20 exact integrity values, revisions, source links, findings and explicit uncertainties. |
| LIC-AC05 | Updated; clearance blocked | The emitted notices retain existing attribution and disclaimers and add verified historical attribution and unresolved disclosures. They are not represented as a complete redistribution notice. |
| LIC-AC06 | Passed | Only the evidence register and notice file changed in the build-input commit; application source, CSP, package manifests, lockfile and deployment workflow were unchanged. |
| LIC-AC07 | Passed, same environment | Both builds and checks below ran from the committed build input. The [15-file manifest](demo-lic01-SHA256SUMS.txt) covers the candidate; a separate clean-install reproduction remains open. |
| LIC-AC08 | Escalated | Clarification drafts are recorded in the evidence register and were not sent. Institutional legal review and redistribution clearance remain required. |

### LIC01 verification and candidate

- On Darwin arm64, Node `v26.13.1`, npm `11.20.0` and Vite `8.3.3`,
  `npm pack --ignore-scripts` collected 20 exact archives in the session.
  Independently calculated SHA-512 values matched registry metadata and
  `package-lock.json`; no downloaded package code was executed. Immutable
  upstream trees, relevant notices, manifests and selected source files were
  reviewed as detailed in the evidence register. All 13 React-PDF historical
  root notices were independently checked for complete inclusion.
- `npm run build -- --outDir <session>/files/lic01-standard` and
  `npm run build:demo -- --outDir <session>/files/lic01-candidate` passed,
  including TypeScript checks; the existing large-chunk warnings remain.
  The new output directories were separate local session paths.
- Compared with the REL02 outputs using complete path sets and SHA-256:
  the standard build's 36 files were identical; the demo build's 15 paths
  matched and 14 files were identical. Only `THIRD_PARTY_NOTICES.txt` changed,
  as intended, and it exactly matches the committed source notice.
- `npm test`: **538 passed**; `npm run test:wp6-browser`: **29 passed**.
  Before each runner invocation its cleanup targets were checked absent.
  `DEMO_BUILD_DIR=<session>/files/lic01-candidate node --test
  tests/demo.browser.test.mjs tests/demoAdapter.test.mjs`: **16 passed**.
  These Chromium scenarios are focused, not exhaustive security testing.
- `npm audit --omit=dev` and `npm audit`: **0 vulnerabilities** reported.
  Lockfile SHA-256 remains
  `2e1824a242b5967defdb75457a6f599d50401b80a3e92bdd3f963c1c35d0ee26`.
  `shasum -a 256 -c` passed all 15 manifest entries; an independent path-set
  check found no missing, duplicate or extra files.

Changed files: `licenses/THIRD_PARTY_NOTICES.txt`,
`docs/DEMO_THIRD_PARTY_LICENSE_EVIDENCE.md`,
`docs/demo-lic01-SHA256SUMS.txt`, and this report. The candidate is local at
`<session>/files/lic01-candidate`, not published. The historical REL02
manifest is retained. The unresolved notices, origin/CSP disposition,
feedback and privacy/legal information, human walkthrough and independent
clean-install reproduction remain publication blockers. Institutional
redistribution clearance, Gate B and deployment authorization require
separate human decisions.

## Acceptance evidence

| Criterion | Status | Evidence or remaining gap |
| --- | --- | --- |
| AC01 | Passed | Both final production builds and TypeScript checks passed. |
| AC02 | Passed | 538 existing and added regression tests passed. |
| AC03 | Passed | Production build served under `/demo/`; workflow, reload and required assets worked in Chromium. |
| AC04 | Passed | Fresh workspace initialized with no backend configuration. |
| AC05 | Passed | Both local adapters passed existing validators during browser generation; direct unsupported adapter inputs and incompatible backups were rejected in REL02. |
| AC06 | Passed | Correction, confirmation, comparison, editing, evaluation, approval and rejection exercised; independent human functional review remains required. |
| AC07 | Passed | No API, failed, or external requests observed in the exercised production workflow. This does not prove every possible path. |
| AC08 | Passed | Tested legacy, preparation, review, evaluation and API query parameters did not activate those routes or requests. |
| AC09 | Blocked | RC04/T07 preserved synthetic markers at standard workspace, session and preparation IndexedDB keys and representative localStorage keys through initialization, reset and restoration. Real standard workspaces and every race/failure path were not independently verified; same-origin storage is not a security boundary. |
| AC10 | Passed, focused | RC04/T01–T05 and T08 exercised locking, reload, interrupted paired and analytics requests, transactional restore failure, invalid backups and explicit save recovery. Exhaustive race and cross-browser coverage is not claimed. |
| AC11 | Passed | Downloaded PDF and ZIP PDF text identify demo; backup is wrapped, restores in demo, and standard research import rejects the wrapper. Protection is against accidents, not tampering. |
| AC12 | Blocked | REL02 inventories emitted files and actual bundled packages and repeats a limited pattern scan; independent confidential-content review and complete third-party notice/redistribution clearance remain. |
| AC13 | Blocked | Dependency audits are clean and branding is authorized; CSP, origin, feedback destination, legal/privacy and remaining redistribution decisions are open. |
| AC14 | Blocked | REL02 exercised German instructions, a keyboard-driven desktop journey and representative mobile workflow; human functional/accessibility walkthrough and broader assistive-technology testing remain outstanding. |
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
   conduct the human walkthrough, additional storage/race and accessibility
   checks, and an isolated clean-install reproduction. Gate B and deployment
   authorization remain separate human decisions.

## Historical REL01 local candidate manifest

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
REL01 changed `package.json`, `package-lock.json`, `src/G11Workbench.tsx`,
`vite.config.ts`, `tests/demo.browser.test.mjs`, and this report. No Pages
workflow or standard research contract was modified.

REL02 changed `src/demoGeneration.ts`, `vite.config.ts`, `tests/run.mjs`,
`tests/demo.browser.test.mjs`, and added `tests/demoAdapter.test.mjs`,
`licenses/THIRD_PARTY_NOTICES.txt` and
`docs/demo-pages-workflow.example.yml`. This report and
`docs/demo-rel02-SHA256SUMS.txt` are committed separately as documentation;
they are not build inputs. The existing active Pages workflow remains unchanged.
