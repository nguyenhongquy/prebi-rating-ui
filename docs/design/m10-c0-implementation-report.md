# M10 C0 — Implementation report (stable German guide content preparation)

Authority: M10-C0-ACT-01 handoff on issue #52 (approval M10-C0-GA-01,
2026-12-08), under M10-BC-GA-01 rev. 1.0. Scope: C0 only; C1–C4 and
batches A/B/D remain parked. This report records implementation evidence; it
makes **no** final documentation acceptance claim (DOC12 remains a human
decision).

## 1. Baseline and worktree

- Repository: `nguyenhongquy/prebi-rating-ui`.
- Remote baseline reverified before editing: `origin/m3-public-pilot` at
  `b07063b3e4dd35871ce6a3ec39a90443b88ea082` (matched the authorized commit
  exactly via `git ls-remote`).
- Work performed on local branch `copilot/issue-52-m10-c0` in a separate,
  clean worktree created from the exact baseline commit. No unexpected
  changes or conflicts were encountered.
- The implementation commit reference is reported in the activation response,
  not in this file, to avoid a circular self-reference.

## 2. Source and requirements revisions used

| Source | Revision / record |
| --- | --- |
| FE M6 accepted | `2bf400119f4269ce361aa8e78d987ccfa57fe031` (#14 comment 7409802326) |
| BE M6 accepted | `5318316482c4861be4746ce28545746cc21eda65` (#14 comment 7409802326) |
| FE M7 accepted | `d20bd628300b8f53c8f768eb0e5c4b481534d600` (#34 comment 7477644230) |
| BE M7 accepted | `52b9a55704a9f9219ab262f99f92012093c9d80f` (#34 comment 7477644230) |
| FE M8 provisional | `14af9ff3bdb625ea7a8a1601a4c4c6f4dfd1bfed` (#15 comment 7516413591) |
| CR-01 approved requirements | #16 comment 7488030769 |
| Chapter requirements and findings | #52 (M10-BC-GA-01 rev. 1.0) and the M10-C0-ACT-01 handoff |

Frontend implementation and tests were inspected in a separate read-only
detached worktree at `14af9ff3…`. Preparation/analytics/generation domain
files were additionally verified byte-identical at the accepted M7 revision
`d20bd62…` (`git diff` empty for those paths), so their instructions rest on
an accepted baseline; comparison/review/approval files exist only at the
provisional M8 revision. The legacy demo checkout was not used as a proxy for
G1.1 behavior. Details per chapter:
[m10-c0-content-traceability.md](m10-c0-content-traceability.md).

## 3. Changed files (allowlist compliance)

Modified:

1. `docs/user-guide/index.md` — G1.1 draft chapter list, explicit legacy-demo
   separation, draft-status warning; existing setup information retained,
   plus a clarification that the ordinary build does not require the
   screenshot step.
2. `docs/user-guide/myst.yml` — twelve chapters added to the TOC in a
   "G1.1-Anleitung (Entwurf)" group; legacy demo preserved in a separate
   "Legacy-Demo (keine G1.1-Anleitung)" group; title/description updated to
   draft status.

Added under `docs/user-guide/`: `c01-anwendung-starten.md`,
`c02-reflexionen-vorbereiten.md`, `c03-reflexionsanalysen-erstellen.md`,
`c04-analysen-pruefen.md`, `c05-rueckmeldungen-generieren.md`,
`c06-rueckmeldungen-vergleichen.md`, `c07-rueckmeldungen-ueberarbeiten.md`,
`c08-rueckmeldungen-freigeben.md`, `c09-rueckmeldungen-exportieren.md`,
`c10-forschungsdaten-sichern.md`, `c11-arbeit-fortsetzen.md`,
`c12-datenschutz.md`.

Added under `docs/design/`: `m10-c0-content-traceability.md` and this report
(16 files total, within the approved maximum).

Unchanged, verified by diff review: `lecturer-demo.md`, the five reviewed
screenshots under `docs/user-guide/images/`,
`scripts/capture-screenshots.mjs`, `package.json`, `package-lock.json`, all
application code, schemas, tests and production configuration. No new
dependencies were introduced.

## 4. Commands, environment and results

Environment: macOS; Node.js `v26.13.1`; npm `11.20.0` (within the documented
Node.js ≥ 22.12.0 guidance).

| Step | Command (in `docs/user-guide/`) | Result |
| --- | --- | --- |
| Install isolated docs tooling | `npm ci` | Succeeded in <1 s from the local npm cache ("added 3 packages"); no network fetch was observed. On a machine without a populated npm cache this step requires registry access. `mystmd` 1.14.0 confirmed. |
| Baseline build (before edits) | `npm run build` | Succeeded; 2 pages. First build in the fresh worktree saved the `book-theme` template to `_build/templates/…` — template retrieval is a first-build prerequisite that in general requires network access; subsequent builds reused it. |
| Content build (after edits) | `npm run build` | Succeeded; **14 pages** (index, c01–c12, lecturer-demo) built with no MyST warnings or broken-reference messages. The application was **not** started and no screenshots were regenerated (C0-AC07). A Node.js `url.parse()` deprecation warning from the pinned toolchain is pre-existing and unrelated. |
| Local viewing | Static `_build/html` served via a local HTTP server (existing preview mechanism documented in the guide index also available via `npm run start`) | All chapter routes returned HTTP 200. |

Verification checks (Playwright from the existing isolated docs
`devDependencies`, Chromium from the existing local Playwright cache; a
temporary, uncommitted script with a fail-closed route filter that blocked
all non-local requests):

- **Navigation (C0-AC02, preliminary DOC07):** the sidebar lists all twelve
  chapters with correct German titles inside the "G1.1-Anleitung (Entwurf)"
  group; the legacy demo is reachable via the separate collapsible
  "Legacy-Demo (keine G1.1-Anleitung)" group; every chapter page rendered
  with the correct H1; all 14 internal content links between chapters
  resolved with HTTP 200; previous/next navigation present.
- **Search (preliminary DOC07):** the search dialog (⌘K) for
  "Pseudonymisierung" surfaced the preparation chapter; `myst.search.json`
  contains all twelve chapters.
- **Rendering (C0-AC08, preliminary DOC08):** desktop 1280 px rendering
  checked (no horizontal scrolling); narrow rendering checked at 360–414 px.
  At ≥ 390 px there is no horizontal overflow. At 360–375 px a minor 3–18 px
  horizontal scroll occurs from the theme's article grid; no element or text
  is clipped and content remains readable (screenshot-inspected). Recorded
  as a cosmetic theme limitation, not a content defect.
- **Viewing-time network observation (preliminary AC14 evidence):** the
  theme attempts requests to `cdn.jsdelivr.net` and `cdnjs.cloudflare.com`
  (fonts/assets). With all external requests blocked, pages still rendered,
  navigated and searched correctly in these checks. Formal offline-viewing
  qualification (DOC10) remains for C3.
- **Neutrality scan (preliminary DOC03 evidence):** no chapter, filename or
  searchable string names the feedback generation conditions, methods or
  legacy research terminology; the generated pair is described only as two
  feedback drafts whose assignment and technical origin remain hidden.

## 5. C0 acceptance criteria status

| Criterion | Status |
| --- | --- |
| C0-AC01 twelve chapter files with correct German titles | Met (c01–c12 as allowlisted; titles per #52 chapter table) |
| C0-AC02 navigation and internal links resolve | Met (checks above) |
| C0-AC03 stable instructions supported by authoritative sources | Met; per-claim mapping in the traceability record |
| C0-AC04 provisional/candidate-dependent content visibly identified | Met (warning admonition per chapter; inline "Kandidatenabhängig" notes; index-level draft notice) |
| C0-AC05 research neutrality and disclosure boundaries | Met to the extent verifiable without human review (scan + sequencing review in traceability); human disclosure review remains outstanding |
| C0-AC06 legacy demo accessible and explicitly separate | Met (separate TOC group, unchanged chapter, explicit non-G1.1 labeling) |
| C0-AC07 ordinary build without app start or screenshot regeneration | Met (build log; screenshots byte-identical) |
| C0-AC08 navigation and desktop/narrow rendering checked | Met (with the 360–375 px cosmetic limitation recorded) |
| C0-AC09 English traceability and implementation report complete | Met (this report and the traceability record) |
| C0-AC10 diff within approved scope; assets/dependencies unchanged | Met (diff review in section 3) |

## 6. Deviations and limitations

- No material deviations from the handoff occurred; no stop condition was
  triggered.
- Minor cosmetic horizontal overflow (3–18 px) below 390 px viewport width,
  caused by the pinned book-theme grid; readable, nothing clipped.
- C06–C08 (and parts of C01, C03–C05 UI strings, C10–C11 workspace behavior)
  rest on the **provisionally** accepted M8 revision; the human lecturer
  walkthrough for M8 is explicitly deferred, so these chapters are marked as
  provisional drafts.
- C09 documents approved CR-01 boundaries only; no production export
  instructions exist yet and the chapter says so. The earlier feedback-only
  feasibility prototype is explicitly not documented as production behavior.
- Verification used an ad-hoc local static server and a temporary
  Playwright check script (removed afterwards); reusable capture/check
  infrastructure is a C1 obligation.
- This C0 evidence is preliminary for DOC01–DOC03, DOC07–DOC08 and DOC11
  only. It is **not** DOC06 fresh-checkout qualification, screenshot
  qualification, DOC10 offline qualification or DOC12 release acceptance.
- Backend revisions were recorded but not independently inspected; frontend
  behavior governs the lecturer instructions at this stage.

## 7. Remaining C1/C2 obligations (unchanged scope)

- C1: maintenance separation, reusable capture helpers, release metadata and
  local packaging preparation.
- C2: exact UI labels against the accepted integrated candidate, production
  export instructions (accepted M9), final screenshots, supported
  environment guidance, final annotation conventions, disposition of
  outstanding operational/privacy questions; requires accepted M8/M9
  integration and applicable Batch A/B evidence.
- C3/C4: DOC01–DOC11 qualification, release archive, evidence
  consolidation, human review and DOC12 acceptance.

No application code, schemas, tests, research instruments, production
configuration, screenshots, dependencies or C1 infrastructure were changed.
No provider calls, pushes, merges, issue closures or deployments were
performed.

## 8. M10-C0-CORR01 targeted corrections (2026-12-08)

Authority: M10-C0-CORR01 handoff on #52. Correction baseline verified:
local branch `copilot/issue-52-m10-c0` clean at
`acaa155c76a4a8da3b7bd19816ebdb32269ed8ab`, identical to the reverified
remote head. The correction commit reference is reported in the activation
response, not in this file, to avoid a circular self-reference.

Changed files (within the approved five-file allowlist):
`docs/user-guide/c02-reflexionen-vorbereiten.md`,
`docs/user-guide/c04-analysen-pruefen.md`,
`docs/user-guide/c12-datenschutz.md`, this report and
`docs/design/m10-c0-content-traceability.md`.

Disposition of blocking findings:

- **C0-F01 — resolved (C02):** OCR/conversion and password-removal guidance
  now requires datenschutzkonforme, institutionally approved, preferably
  local procedures and warns against uploading identifiable PDFs to
  non-approved services.
- **C0-F02 — resolved (C04):** "Anwenden" übernimmt die Korrektur; durable
  local persistence must be confirmed via the Speicherstatusanzeige
  (`PersistenceStatus`, `src/WorkflowSupport.tsx`); the chapter links to the
  storage-failure guidance in C11 and no longer implies persistence success
  on apply.
- **C0-F03 — resolved (C12):** mapping lifecycle verified against the source
  at `14af9ff3…` (`src/preparationDraft.ts`: `pending_finalization.mapping`
  persisted within the draft via `src/preparationPersistence.ts` under
  `g1.1-preparation::draft`; `completeFinalization` removes it;
  `src/g11Workspace.ts` export and `src/analyticsApi.ts`/`src/feedbackApi.ts`
  payloads contain no mapping). C12 now distinguishes the active preparation
  state (including the pending mapping) from the finalized analysis
  workspace and its exports, and distinguishes local application persistence
  from external processing with separate, unresolved backend/provider
  retention conditions. No retention guarantees are stated.

Verification: existing `npm run build` rerun (all pages, no MyST warnings;
no application start or screenshot regeneration); affected chapters
re-reviewed; scoped diff reviewed (allowlist only; assets and dependencies
unchanged); research-neutrality scan of chapters, filenames and searchable
content repeated with no findings; draft/candidate-dependent markings
unchanged and intact.

Nonblocking findings remain deferred as approved: N01 narrow overflow (C3),
N02 maintenance separation (C1), N03 CDN/offline qualification (DOC10),
N04 historical export distribution wording (C2). No final acceptance claim
is made.
