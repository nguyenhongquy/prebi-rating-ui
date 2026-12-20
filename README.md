# PReBi Evaluator Guide

## Production builds (developers)

Run `npm run build` to type-check and create the production site in `dist/`.
Each workflow is loaded on demand, with shared dependencies split into common
chunks; the loading message remains visible until the selected workflow loads.
This replaced an initial JavaScript chunk over Vite's 500 kB warning threshold.
Check the reported minified chunk sizes after build changes; do not suppress the
warning by raising the threshold. Sizes are uncompressed unless marked gzip.

## G1 feedback generation (developers)

The standalone G1 workspace is available at `?workflow=g1`. The default expert
evaluation and its stored data remain separate. Paste a German reflection;
a period followed by a line break divides segments. Periods without a following
line break and line breaks without a preceding period do not split the text.
Common abbreviations (such as `z. B.`, `d. h.`, `Dr.` and `usw.`) and
decimal numbers are protected heuristically; the heuristic is not a full
sentence tokenizer and may keep a sentence-ending abbreviation with the next
line. Review the displayed boundaries and edit the input before confirming.
Leading and trailing whitespace is removed from each segment. The generated
segment IDs are used for evidence references; boundaries may affect research output.

The local service sends the reflection to Google Gemini. Only use material
approved for external processing, and explicitly confirm that authorization.
The output is model-generated and requires human review. Neither the input nor
the result is persisted by this workspace; download the original response JSON
before leaving. The response itself does not include the input reflection,
feedback letter, or provenance. Handle downloads as potentially sensitive.

Run the standalone service as described in
[`prebi-g1-backend/README.md`](../prebi-g1-backend/README.md), then start the
UI with `npm run dev`. By default Vite forwards `/api/g1/*` unchanged to
`http://127.0.0.1:8000`. The existing lecturer `/api/*` proxy continues to
strip `/api`. If both distinct backends are needed concurrently, run G1 on a
different port and start Vite with, for example,
`PREBI_G1_BACKEND_URL=http://127.0.0.1:8001 npm run dev`.
The Vite proxy is development-only; preview or production hosting needs
equivalent same-origin routes and an appropriate access policy. Never expose
the unauthenticated G1 service publicly or put provider keys in the frontend.
Generation requests are not retried automatically: a timeout or disconnect
does not guarantee that the provider stopped processing or billing.

## Lecturer workflow demo (developers)

The existing evaluator remains the default. A separate **synthetic-only**
lecturer workspace is available at `?workflow=lecturer`:

```bash
npm run dev
# Open http://127.0.0.1:5174/?workflow=lecturer
```

It demonstrates preparation of a fixed fictional reflection, SW/UA/HA rating,
explicit sequential G1/G2 simulation, required preference (including tie or
neither), editing with evidence, and human-reviewed approval. Use the labeled
G2 failure switch to exercise partial failure and explicit retry. The successful
candidate is retained. Pending work restored after a reload is marked
interrupted/unknown and is never automatically retried.

**This demo mode does not ingest PDFs, call an API/provider, supply an approved
rubric, export student reports or deliver feedback.**
Do not use real student material. Its read-only rubric and predictions are
illustrative, not the approved research scoring protocol.

Confirmed ratings can be reopened after a warning; doing so clears both
candidates, comparison, draft and approval history. Changing preference retains
the draft, requires explicit reconfirmation and makes previous approvals stale.
Draft edits also stale approval; originals and past approval snapshots remain
unchanged. Starting from G1/G2 or an empty draft is independent of preference.
Unlinked items warn for human review; invalid/duplicate evidence references and
empty feedback at approval are rejected.

Exactly one demo case is saved in a distinct IndexedDB namespace
(`lecturer-workflow::synthetic::v1`). Autosave requires IndexedDB and Web Locks
on a secure context (localhost qualifies). Save failures and multi-tab conflicts
are surfaced without overwriting conflicting work. Export before closing if
saving fails, then reload to read the current local version. Unknown/corrupt
versions are not silently migrated: explicitly restore a valid backup or delete
the local demo case. Session backup/restore accepts only the new
`prebi_lecturer_workflow` schema `1.0.0`, with a 5 MB UTF-8 backup limit enforced
on imports and session changes so accepted work remains restorable; it does not
migrate existing research/review sessions. Backups contain the whole session,
not student-ready feedback. Browser storage is not private or guaranteed durable;
export needed work before clearing it and delete demo data on shared devices.

Implementation entry points:

- [`src/LecturerWorkbench.tsx`](./src/LecturerWorkbench.tsx): five-step UI.
- [`src/lecturerSession.ts`](./src/lecturerSession.ts): runtime validation,
  workflow gates, provenance, invalidation and immutable snapshots.
- [`src/lecturerService.ts`](./src/lecturerService.ts): injectable synthetic
  service; generation receives prepared data, condition and attempt ID, never
  lecturer ratings. The `LecturerWorkbench` service prop is a testing seam,
  **not** an approved HTTP contract.
- [`src/lecturerPersistence.ts`](./src/lecturerPersistence.ts): queued,
  conflict-checked persistence using the existing storage helpers.

Run `npm test` for domain/persistence tests and existing research regressions,
and `npm run build` for type-checking and a production build. Browser checks
were performed using the VS Code browser tools; no browser test runner was added.
Real API integration and real-data readiness remain separately gated.

## Local lecturer API integration (developers)

Open `http://127.0.0.1:5174/?workflow=lecturer&source=api` after `npm run dev`.
The existing demo and evaluator routes remain unchanged. This opt-in integration
is for **synthetic test data only**, not authorization to use real student data.

Run a compatible backend separately on `127.0.0.1:8000`. Vite proxies `/api/*`
to that loopback service, stripping `/api`; no browser CORS change is needed.
Vite's proxy is development-only: production/preview hosting needs its own
same-origin `/api` routing and approved access policy. No credentials or provider
keys belong in the frontend.

The API mode:

- Fetches `GET /v1/rating-materials` and uploads a selected nonempty PDF
  (maximum 10 MiB) via multipart `POST /v1/preparations`. Client checks are
  preliminary; the server must validate PDF contents.
- Uses the server's scoring guide, including anchors and half-score guidance.
  Stores rubric/guide identities, versions and hashes, preparation locations,
  original segment order, scope and prediction labels. Out-of-scope `N` is
  displayed distinctly from band zero.
- Requires confirmed lecturer scores and an explicit, non-persisted
  external-generation confirmation before sequential G1/G2 requests.
  Generation sends the prepared document, rubric binding and opt-in; G2 also
  sends predicted analysis. Scores, preference, edits, and derived summaries
  are not sent. Server-side provider authorization is still required.
- Validates response shapes, document/rubric binding, dimensions and evidence
  before accepting a candidate. Preserves full structured output, letter and
  provenance as well as deterministic candidate-scoped feedback items.
- Keeps successful candidates when another request fails. Retry is explicit.
  Requests have a 120-second client deadline and a 5 MB response limit. A
  disconnect/deadline does not prove a provider operation stopped or was not
  billed. Late/obsolete results are ignored by the existing attempt gates.

API sessions use schema `1.1.0` and IndexedDB key
`lecturer-workflow::api::v1.1`, separate from demo schema `1.0.0` and its storage.
Backups retain the complete sensitive session, not the uploaded PDF. Wrong-mode
backups and inconsistent/tampered projections are rejected, not migrated.
These consistency checks do not authenticate unsigned browser-held predictions
or approvals. The existing 5 MB backup limit also applies to API sessions.
Generation confirmation must be renewed after reload, restore or replacement.

Implementation: [`src/lecturerApi.ts`](./src/lecturerApi.ts). Adapter tests inject
`fetch` and use synthetic HTTP responses, including partial failure/retry;
`npm test` and `npm run build` validate the frontend without a backend/provider.
The backend's injected TestClient services are not a runnable synthetic server:
provision a development-only synthetic server separately for real HTTP E2E work.
Do not silently substitute synthetic results when a real backend fails.

Known backend dependencies: safe preparation-error HTTP mapping, deployment
authentication/data policy, resource limits, and model provisioning remain
separate work. Student PDF export remains unavailable.

## Research evaluator

The app opens the blinded PReBi expert evaluation. Use the link, evaluator ID
and bundle file provided by the research team. You do not need to install
anything or create a GitHub account.

## WP04 expert adjudication

The separate local adjudication workspace is available at
`?workflow=adjudication`. It requires the approved 18-case bundle and both
completed independent exports. It checks each export against the bundle hash,
protocol/rubric metadata, distinct reflection IDs, stable case and candidate identifiers, and all 162
judgment units before presenting the researcher attestation.

After entering a pseudonymous researcher ID, the researcher starts adjudication
directly; there are no separate mapping or frozen-status checkboxes. Starting
the session records the validated E01/E02 mapping, source hashes, baseline ID,
and timestamp as the researcher's attestation to the `hcii27-independent-v1`
baseline and frozen status. The former checkboxes did not validate or correct
the files, so file matching remains automated and the deliberate start action
serves as the single attestation. File matching and metadata checks do not
cryptographically verify baseline provenance or finalization. Reference scoring
is reviewed first and jointly confirmed before feedback is shown.
Progress summaries show aggregate counts for all three judgment types, as
approved by the researcher; feedback access remains stage-gated and condition
mappings are not displayed.
Each task shows its current-reflection and overall open-decision counts before
and after its decisions. Automatically carried agreements and judgments
explicitly documented as unresolved count as handled, not open.
The tracker distinguishes completed and open work for the current reflection
and across all reflections, including uncommitted edits. Step-blocker hints
refer to the current task; remaining overall work is shown separately.
Pairwise comparison for a reflection opens only after all three readiness
judgments for that reflection are saved or explicitly documented as unresolved.
The readiness screen lists any feedback items still blocking the next step.
Once a reflection is complete, the pairwise screen explains any remaining
global judgments and reference confirmations and links to the next unfinished
reflection. Once all reflections are ready, the overall review and both experts'
final confirmations appear at the end of pairwise comparison, without a separate
fourth step. Finalized sessions retain the review, export and correction controls.
It also shows any original readiness explanations beside the corresponding
expert's choice; an explanation retained after changing to "ready" is identified
as potentially belonging to an earlier choice.
Disagreements require an explicit consensus or unresolved
outcome; agreements are carried forward.

The session and incomplete editor drafts use separate local IndexedDB keys.
Draft edits are autosaved locally but remain unconfirmed; they must be saved as
decisions or discarded before navigation or confirmation. Session backups do
not include incomplete editor drafts. An end-of-task warning identifies each
unsaved decision or rubric marking and links back to its editor; incomplete
reference judgments are also explained beside the confirmation area.
Saving requires IndexedDB and Web Locks;
storage errors and conflicting tabs are reported without overwriting local work.
If a draft exists without its session, it is preserved and opening a replacement
session is blocked for recovery.
Final exports preserve the source bundle, exact source export contents and
hashes, attestation, original judgments, decisions, rationales and
confirmations. Finalized versions are read-only; corrections create linked
revisions. Browser storage and downloaded files are not private or guaranteed
durable. Use only the secure data handling procedure approved by the research
team. Implementation tests use synthetic data only.

Adjudication uses schema `1.3.0` and the separately versioned reason vocabulary
`1.0.0`; independent-evaluation schemas are unchanged. Finalized schema `1.2.0`
sessions retain their version. Starting a correction from one requires the
originally downloaded adjudication export, which is checked against the session
and linked by its exact file hash; the new revision uses schema `1.3.0`. Under the
[published Gate A amendment](https://github.com/nguyenhongquy/prebi-rating-ui/issues/62#issuecomment-7827227416),
written justification is optional for resolved readiness and pairwise
disagreements when a standard structured reason is selected. It remains
required for `other`, unresolved judgments, and resolved reference-score
disagreements. Identical original judgments require no new reason or
justification. The outcome-specific readiness wording in the
[readiness correction](https://github.com/nguyenhongquy/prebi-rating-ui/issues/62#issuecomment-7800933306)
and neutral wording for pairwise ties remain unchanged.

The separate ambiguity flag applies only to reference judgments, uses their
dimension, and does not change the decision. Changing a readiness or pairwise
outcome clears the selected reason but retains the draft justification. Unsaved
editor changes must be saved or discarded before navigation or confirmation.
Reference confirmation is per reflection; multi-reflection batch confirmation
remains deferred.

Adjudication schemas `1.0.0` and `1.1.0` are rejected without automatic
migration. Preserve original artifacts unchanged; do not silently migrate,
overwrite, or discard them. The researcher confirmed that no genuine adjudication work was conducted using legacy schemas `1.0.0` or `1.1.0`; consequently, no legacy migration is currently required. Browser storage and all backup locations were not independently inventoried.

Schema and workflow tests were reported passing (134/134), and the build was
reported passing. WP04 was accepted at Gate B by the researcher on 18 December
2026, based on Copilot-reported implementation and verification evidence.
Acceptance does not authorize committing, pushing, merging, deployment, use of
protected research data, or closure of issue #62; these remain subject to
separate authorization. Passing checks do not constitute deployment
authorization or research-use approval.

The canonical SHA-256 of `reference_scoring` must be
`c6611946bed40b956540d46c7d54b3765efa1c13c04ec4df761da7771e7e68d3`.
It was derived from the exact SW/UA/HA dimensions in the
[WP01 frozen rubric](https://github.com/nguyenhongquy/prebi_pilot_v1/blob/e6934d0/rubrics/unterrichtsreflexion-expert/1.2.0.json)
(raw SHA-256 `8ee5a852690a8b198d4bb408de7fffebdb7eb9414430a77d9f57059467a20fe0`)
and the [reference instructions](https://github.com/nguyenhongquy/prebi_pilot_v1/blob/e6934d0/prompts/reflection_reference_score/human/0.2.0.md)
(raw SHA-256 `1c66396814bf9fbbdde5bf69f6fdc5b2f020bcfd860c1ff6646269b64ceb6737`).
The locally displayed remaining rubric content is checked against canonical
SHA-256 `1f91c9a46b695cbc11e238e5147529486257d64babcbc69d5531de926ac4e475`
in the synthetic test suite; together these cover the complete frozen rubric.
The readiness and pairwise prompts and response labels are from the
[original independent evaluator](https://github.com/nguyenhongquy/prebi-rating-ui/blob/924f090fdbfba978f8c882c3a40377b06aea2f5e/src/PairwiseEvaluationWorkbench.tsx);
the independent exports do not identify the exact deployed UI build. The
hash check establishes content consistency, not institutional approval or
baseline identity. Reason labels are documentation aids, not rubric criteria.

## Quick start

1. Open the app link and enter your **Pseudonyme Bewertungs-ID** (see
   [Evaluator ID](#evaluator-id-coder-id)).
2. Select **Evaluationspaket öffnen** and choose the bundle provided for you
   (for example `E01.json`).
3. Work through the reflections as described below. Your work saves
   automatically; you can pause and resume.
4. When finished, select **Bewertungen exportieren** and send the file using
   the secure method provided by the research team. The app never sends data
   automatically.

## Workflow per reflection

Each case shows the reflection, the human segment annotation (skill label and
Band A/B/C), and descriptive segment statistics (no average score).

**0 · Referenzbewertung** – Score the reflection itself on SW, UA and HA
before any feedback is shown:

- a required score from 0,0 to 3,0 in steps of 0,5 (rubric anchors shown);
- an optional **Kommentar (optional)** per dimension.

The guidance follows reference-score protocol
[`reflection_reference_score_human@0.2.0`](../prompts/reflection_reference_score/human/0.2.0.md),
which is embedded in the bundle. Confirming the three scores locks them and
unlocks the feedback steps, so the generated feedback cannot influence the
reference score.

**1 · Freigabebereitschaft** – For each of the three feedback candidates (A, B, C), choose
**Ohne Änderungen freigeben**, **Nach Bearbeitung freigeben**, or **Nicht
freigeben**. An optional explanation field appears for edit and reject
decisions. Evidence references in each feedback statement link back to the
relevant reflection segment.

**2 · Paarpräferenz** – Compare A–B, A–C and B–C, choosing the first candidate,
the second candidate, or **Keine wesentliche Präferenz**. A tie is an explicit
answer, not a missing one.

A case is complete after the confirmed reference scores plus the six feedback
choices (9 entries). You can revisit cases and change release and preference
answers; locked reference scores cannot be changed.

## Evaluator ID (coder ID)

The evaluator ID you type on the start page is the coder ID for your whole
session. It is not stored in the bundle, so the app cannot check it against
the bundle file name.

- **Use the ID that matches your bundle**: enter `E01` for `E01.json` and `E02`
  for `E02.json`. The ID is written into the session backup and the research
  export, and the analysis attributes your answers to it.
- **Type it exactly the same every time.** Autosaved work is stored under the
  ID together with the bundle checksum. IDs are case-sensitive (`E01` ≠ `e01`).
  Another ID, or a different bundle file, opens a new empty session instead of
  your saved work.
- **Session backups are bound to the ID.** **Sitzungssicherung
  wiederherstellen** only accepts a backup when the same ID is entered.
- The ID must be 1–64 characters (letters, digits, `.`, `_`, `-`; no spaces).
  Use only the pseudonymous code, never your name.
- Each expert works in their own session under their own ID. The two experts'
  reference scores are exported and analysed separately and are never averaged.

## Pause, resume and backups

Work autosaves in the browser on the device you are using. To resume, open the
same link, enter the **same evaluator ID**, open the **same bundle**, and choose
**Fortsetzen** if asked.

To protect your work or move to another device, select **Stand exportieren**
to save a session backup. On the other device, enter the same ID and use
**Sitzungssicherung wiederherstellen**. A backup contains the bundle and all
partial answers; it is not the final ratings file.

Do not clear browser data before exporting your ratings. If the app reports
that saving failed, export a session backup before closing the page.

## Research export

**Bewertungen exportieren** produces the file for the research team. It
contains the evaluator ID, completed cases with reference scores (optional
comments and confirmation time), release decisions, pairwise choices
(including explicit `tie` values), the A/B/C display order, timestamps,
protocol/schema versions, and the input bundle's SHA-256 checksum. Partial
sessions are marked `in_progress` and include completed cases only.

## Blinding

The A/B/C order is fixed in each evaluator's bundle and stays the same when a
session is reopened. The mapping from candidates to experimental conditions is
kept separately by the research team. Bundles that contain conditions,
judge/model identifiers, historical lecturer feedback, reference concerns or
fidelity results are rejected on import, and none of these appear in exports.

Bundles and exports use schema version `1.2.0`; older `1.1.0` bundles without
reference scoring are not accepted. A synthetic example bundle is available at
[`public/pairwise-evaluation-example.json`](./public/pairwise-evaluation-example.json).
