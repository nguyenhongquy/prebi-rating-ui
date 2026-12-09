# M10-C2b-I — Content-to-source traceability

This record maps the 0.3.0-draft guide increment to its authority and source
evidence. It is not application qualification, human documentation acceptance,
or final Batch C acceptance.

## Baseline and retained provenance

| Reference | Revision | Role and limits |
| --- | --- | --- |
| Documentation baseline | `8f7963c392634e55fab1eca1828502c3be1fe228` (`m3-public-pilot`) | Exact C2b-I worktree base. |
| Accepted C2a source | `e74d94d514e67cb384e564e0ee6e8e5632103e2f` | The accepted C2a tree has zero file differences from the authorized C2b-I base. |
| Provisional frontend reference | `0b9b975d1226ff4eeb71c1b98bd7aee8359d4b84` | UI labels and behavior cited by the inherited C2a chapter traceability; provisional only. |
| Historical backend reference | `52b9a55704a9f9219ab262f99f92012093c9d80f` | Source of the inspected rubric and process guidance; does not qualify a current FE/BE combination. |
| Rubric | `src/reflection_assessment_feedback/resources/rubrics/unterrichtsreflexion-expert/1.3.0.json` | Version 1.3.0; document-level rubric and all twelve SW/UA/HA anchors. |
| Process codebook | `src/reflection_assessment_feedback/resources/codebooks/0.2.0/reflection_process_codebook.md` | Version 0.2.0, provisional and not empirically validated. Used for distinctions among labels, scope, context, uncertainty, and document-level depth. |
| Operational process extract | `src/reflection_assessment_feedback/resources/codebooks/operational/0.1.0/reflection_process_operational.md` | Version 0.1.0 draft; not fachlich freigegeben. Supporting terminology only, not treated as an approved instrument. |
| Generation prompt | `src/reflection_assessment_feedback/resources/prompts/generation/3.0.0/system.md` | Historical prompt contract for whole-document synthesis, independent assessment dimensions, evidence references, uncertainty, and feedback structure; not a claim of current application compatibility. |
| Historical segment bands | `prebi_pilot_v1` `8b63f986eb54d2362f2cdc7dfca7531728c15067`, `data/provisional_segment_splits/README.md` | Known in-scope 0 denotes dimension absence; A/B/C are ordered present-process categories. Unknown labels and out-of-scope targets are distinct. Historical modeling terminology, not proof all current outputs contain bands. |
| C2a content traceability | `docs/design/m10-c2a-content-traceability.md` | Retained chapter-by-chapter source mapping for C01–C12. |
| C2a archive | `prebi-user-guide-0.2.0-draft.zip`, SHA-256 `0f32d1c0cae4619ea603cdc7eb535ba6dc066f9e8da1e563a4495d5ca5bdecfb` | Recorded read-only before this increment. The historical archive and its checksum were not changed. |

The four new lecturer-facing reference pages intentionally present only a
bounded conceptual explanation. Their exact source revisions and draft status
remain visible here; the application references are also recorded in the
release manifest. No application code was modified, and no research data,
annotation records, provider output, or model request was used.

## Increment traceability

| Requirement | Guide evidence | Source basis and boundary |
| --- | --- | --- |
| C2BI-R01 — lecturer orientation and purpose | `index.md`, `arbeitsablauf.md` | M10-BC-GA-01 chapter scope; C0 guide structure. Orientation is distinct from local developer startup and makes no deployment claim. |
| C2BI-R02 — conceptual workflow | `arbeitsablauf.md` | Existing C02–C12 instructions and C2a traceability. Summary links to procedures instead of duplicating them. |
| C2BI-R03 — authoritative 4×3 rubric | `bewertungsraster.md` | Exact four main anchors for SW, UA and HA from rubric 1.3.0, including level zero. |
| C2BI-R04 — distinguish quality constructs | `arbeitsablauf.md`, `ki-ergebnisse-verstehen.md`, `bewertungsraster.md` | Rubric assesses the full reflection document; C04 separately offers optional segmentation/classification ratings; C06–C08 preserve independent feedback review, preference, selection, editing and approval. No combined score is introduced. |
| C2BI-R05 — explain analytical concepts | `ki-ergebnisse-verstehen.md`, `glossar.md` | Process codebook 0.2.0 and operational draft 0.1.0; terminology preserves independent/multiple/no labels, scope uncertainty, and the difference between segment references and document depth. |
| C2BI-R06 — concise German glossary | `glossar.md` | UI terms are inherited from the provisional FE traceability; unverified terms are not presented as final. |
| C2BI-R07 — regroup navigation, preserve C01–C12 | `index.md`, `myst.yml` | Twelve chapter identifiers remain; the legacy demo is kept separate and unchanged. |
| C2BI-R08 — introductions, contextual links, FAQ | `index.md`, `arbeitsablauf.md`, relevant chapter cross-links | Lecturer-oriented entry points link to existing procedural chapters; C12 remains the FAQ destination. |
| C2BI-R09 — separate technical startup from orientation | `index.md`, `c01-anwendung-starten.md` | The local Vite commands and routes remain explicitly development/test instructions, not deployment or supported-service guidance. |
| C2BI-R10 — traceability, tests and draft archive | This record; guide content and archive tests | Source traceability, C01–C12 navigation, all twelve rubric anchors, responsive rubric, representative search and links are checked by the existing guide toolchain and focused regressions. |
| M10-C2BI-RC01 / GB-N01 — ordinal scoring | `bewertungsraster.md` | The approved clarification identifies ordered scores and the half-step convention without assuming equal intervals. |
| M10-C2BI-RC01 / GB-N02 — research-use boundary | `bewertungsraster.md`, `ki-ergebnisse-verstehen.md` | General orientation and informed feedback review do not replace the research protocol for independent research assessments. |
| M10-C2BI-RC02 — responsive rubric | `bewertungsraster.md` | The twelve unchanged rubric 1.3.0 anchor descriptions are grouped by dimension and level as always-visible lists instead of a wide table. |
| M10-C2BI-RC03 — segment bands and document values | `ki-ergebnisse-verstehen.md`, `bewertungsraster.md`, `glossar.md`, `c04-analysen-pruefen.md`, `c07-rueckmeldungen-ueberarbeiten.md` | Historical segment-band definitions and generation prompt 3.0.0; known absence is distinct from unknown and out-of-scope, and document values cannot be computed mechanically from segment bands. |

RC03 UI correspondence at provisional FE `0b9b975d1226ff4eeb71c1b98bd7aee8359d4b84`:
`src/AnalyticsReviewPanel.tsx` lines 30–42 and 134–150 uses SW/UA/HA,
Geltungsbereich and confidence controls rather than segment-depth band
controls. `src/FeedbackReviewWorkbench.tsx` lines 622–625 displays scope and
process labels; lines 895 and 903–908 display `Band` / `Band (0 bis 3 in
halben Schritten)` for the document assessment, with internal field `band`.
The guide preserves that literal UI label while distinguishing its conceptual
document value from segment bands. This UI terminology discrepancy requires
candidate-specific review in C2b-II; no UI or API rename is made here.
`src/SegmentSummaryPanel.tsx` lines 15–25 also uses A/B/C for a separate
reference-summary context and notes that A can include missing or insufficient
performance; do not assume that wording or historical annotations are
interchangeable across contexts. Reconcile this distinction in C2b-II.

## Research-sensitive draft passages for human review

- `bewertungsraster.md`: the twelve anchor texts and scoring explanation.
- `ki-ergebnisse-verstehen.md`: distinctions among constructs, scope,
  uncertainty and evidence synthesis, plus the synthetic illustration.
- `arbeitsablauf.md`: the conceptual framing of separate review and selection
  decisions.

These passages require explicit human pedagogical and research review before
acceptance. The synthetic illustration is not a gold label or a complete
worked example. No new criteria, condition-specific clues, actual research
data, or model/provider calls were introduced. Existing disclosure and
blinding safeguards in C05–C09 and the approved student-facing disclosure
remain unchanged.

## Verification allocation and deferred decisions

The guide test suite covers navigation identifiers, the twelve grouped anchors,
the exact release-state metadata, local archive routes, search, internal
links, and narrow-screen rendering including the rubric. Packaging remains a
separate clean-source step and does not start the application or capture
screenshots.

Still unverified or deferred: human pedagogical/research review; live UI
walkthrough against an accepted integrated candidate; final C04 annotation
conventions; production PDF/ZIP workflow and corresponding M9 acceptance;
offline qualification; full DOC01–DOC11 qualification; documentation
acceptance (DOC12); and all C2b-II/C2c/C3/C4 and upstream acceptance
obligations. The version remains draft, application compatibility
`not_qualified`, and documentation acceptance `pending`.
