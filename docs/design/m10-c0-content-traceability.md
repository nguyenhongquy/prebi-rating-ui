# M10 C0 — Content-to-source traceability (German lecturer guide)

Status: C0 stable content preparation (M10-C0-ACT-01, issue #52). This record
maps each draft guide chapter to the authoritative sources that support its
stable instructions, the exact revisions inspected, the evidence status, and
the verification that remains outstanding for later batches (C2/C3).

## Inspected revisions and approval references

| Reference | Revision / record | Role |
| --- | --- | --- |
| FE M6 accepted | `2bf400119f4269ce361aa8e78d987ccfa57fe031` (#14 comment 7409802326) | Accepted M6 delivery; legacy demo and docs prototype baseline |
| BE M6 accepted | `5318316482c4861be4746ce28545746cc21eda65` (#14 comment 7409802326) | Accepted backend runtime (not inspected for C0 content; frontend behavior controls lecturer instructions) |
| FE M7 accepted | `d20bd628300b8f53c8f768eb0e5c4b481534d600` (#34 comment 7477644230) | Accepted preparation, analytics and feedback-generation domain/API state; limitations L01–L04 retained |
| BE M7 accepted | `52b9a55704a9f9219ab262f99f92012093c9d80f` (#34 comment 7477644230) | Accepted backend baseline (not independently inspected for C0) |
| FE M8 provisional | `14af9ff3bdb625ea7a8a1601a4c4c6f4dfd1bfed` (#15 comment 7516413591) | Provisionally accepted comparison/review/approval state; human lecturer walkthrough explicitly deferred |
| CR-01 requirements | #16 comment 7488030769 | Approved student letter content requirements; implementation not authorized/completed |
| Chapter requirements | #52 (M10-BC-GA-01 rev. 1.0) and M10-C0-ACT-01 handoff | Approved chapter scope, source-derived findings, C0/C2 allocation |

All frontend source citations below were inspected at
`14af9ff3bdb625ea7a8a1601a4c4c6f4dfd1bfed`. Where a file is byte-identical at
the accepted M7 revision `d20bd62…` (verified with `git diff d20bd62 14af9ff --
<paths>`), the evidence status is recorded as "accepted (M7)"; files that
changed after M7 or were introduced in M8 are "provisional (M8)". The legacy
checkout was not used as a proxy for G1.1 behavior.

## Chapter traceability

### C01 `c01-anwendung-starten.md` — Anwendung starten

| Instruction | Source (at 14af9ff3) | Evidence status | Outstanding (C2) |
| --- | --- | --- | --- |
| Workspace entry, workbench routing, "in Entwicklung" areas | `src/main.tsx` (workflow query routing), `src/AppShell.tsx` (navigation labels "Dozierende", "Vorbereitung", "Analyse", "Feedback (in Entwicklung)", "Export (in Entwicklung)") | provisional (M8) for exact navigation state | Exact entry address, start procedure, supported environment |
| Workspace setup ("Arbeitsbereich einrichten", "Arbeitsbereichscode", "Arbeitsbereich initialisieren") | `src/G11Workbench.tsx` | provisional (M8) | Final labels against accepted candidate |
| Local persistence principles, single-window editing, "Bearbeitung aktivieren" | `src/localSessions.ts` (IndexedDB `prebi-local-sessions`), `src/g11Workspace.ts` (exclusive Web Locks lease), `src/G11Workbench.tsx` (local-storage warning) | localSessions accepted (M7); g11Workspace provisional (M8) | — |

### C02 `c02-reflexionen-vorbereiten.md` — Reflexionen vorbereiten

| Instruction | Source (at 14af9ff3) | Evidence status | Outstanding (C2) |
| --- | --- | --- | --- |
| Three preparation steps; "PDFs auswählen"; page selection options; "Seiten erneut extrahieren" | `src/PreparationWorkbench.tsx` | accepted (M7, identical) | Final UI labels |
| Text-layer requirement; scanned/encrypted/invalid PDF errors | `src/pdfPreparation.ts` | accepted (M7, identical) | — |
| Qualification of external OCR/conversion and password removal (institutionally approved, privacy-compliant, preferably local procedures; no upload of identifiable PDFs implied) | M10-C0-CORR01 finding C0-F01 (privacy constraint, not application behavior) | approved correction wording | — |
| Stale extraction after page-selection change blocks confirmation | `src/preparationDraft.ts` | accepted (M7, identical) | — |
| Manual pseudonymization, explicit confirmation, no automatic detection | `src/PreparationWorkbench.tsx`, `src/preparationDraft.ts` | accepted (M7, identical) | — |
| Original PDFs not persisted; "PDF erneut auswählen" | `src/PreparationWorkbench.tsx` (File objects in component state only) | accepted (M7, identical) | — |
| "Zurückstellen"/"Wieder aufnehmen" vs. "Entfernen"; deferred items preserved | `src/PreparationWorkbench.tsx` | accepted (M7, identical) | — |
| Confidential mapping: download and separate secure-storage confirmation | `src/PreparationWorkbench.tsx`, `src/preparationFinalization.ts` | accepted (M7, identical) | — |
| Transfer removes transferred items and mapping from active preparation; bundle download alternative; "Reflexionspaket importieren" | `src/PreparationWorkbench.tsx`, `src/preparationFinalization.ts`, `src/G11Workbench.tsx` | accepted (M7, identical); import button label provisional (M8) | Final UI labels |

### C03 `c03-reflexionsanalysen-erstellen.md` — Reflexionsanalysen erstellen

| Instruction | Source (at 14af9ff3) | Evidence status | Outstanding (C2) |
| --- | --- | --- | --- |
| Consent wording and session scope; start blocked without consent | `src/G11Workbench.tsx` ("Analyse starten" section) | provisional (M8) for exact strings; domain gating accepted (M7) in `src/analyticsGeneration.ts` | Exact controls |
| Sequential queue, progress, selection unaffected by filter | `src/analyticsGeneration.ts`, `src/generationLifecycle.ts`, `src/G11Workbench.tsx` | domain accepted (M7); UI provisional (M8) | — |
| Explicit retry actions; no automatic retry; uncertain outcome of interrupted requests | `src/analyticsApi.ts`, `src/G11Workbench.tsx` recovery handling | analyticsApi accepted (M7); UI provisional (M8) | — |

### C04 `c04-analysen-pruefen.md` — Analysen prüfen und bestätigen

| Instruction | Source (at 14af9ff3) | Evidence status | Outstanding (C2) |
| --- | --- | --- | --- |
| SW/UA/HA label meanings; multi-label membership; scope and confidence options | `src/AnalyticsReviewPanel.tsx` | accepted (M7, identical) | Final annotation conventions (colors, multilabel/uncertainty representation) pending human approval |
| Provisional draft ("Vorläufiger Entwurf · nicht gespeichert"), window-local, Anwenden/Abbrechen, stale drafts rejected; applying distinguished from confirmed durable persistence via the persistence status indicator | `src/AnalyticsReviewPanel.tsx`, `src/analyticsReviewDraft.ts`, `src/WorkflowSupport.tsx` (`PersistenceStatus`) | accepted (M7, identical); PersistenceStatus provisional (M8); apply-vs-persistence distinction per C0-F02 | — |
| Optional 1–5 evaluation, explicit skipped status | `src/analyticsReviewCompletion.ts`, `src/G11Workbench.tsx` | completion domain accepted (M7); UI provisional (M8) | — |
| Confirm/reject dialog, finality, read-only completed review | `src/G11Workbench.tsx`, `src/analyticsReviewCompletion.ts`, `src/AnalyticsReviewPanel.tsx` | domain accepted (M7); UI provisional (M8) | Final confirmation interaction |

### C05 `c05-rueckmeldungen-generieren.md` — Rückmeldungen generieren

| Instruction | Source (at 14af9ff3) | Evidence status | Outstanding (C2) |
| --- | --- | --- | --- |
| Eligibility: confirmed, non-rejected analytics; writable, saved workspace | `src/feedbackGeneration.ts` | accepted (M7, identical) | — |
| Consent wording (Feedbackdienst), session scope, withdrawal pauses queue | `src/G11Workbench.tsx`, `src/feedbackGeneration.ts` | domain accepted (M7); UI strings provisional (M8) | Exact interactions |
| Sequential paired requests; "Beide Rückmeldungen generieren"; missing-only retry "Fehlende Variante erneut anfragen"; partner success preserved | `src/feedbackGeneration.ts`, `src/G11Workbench.tsx`, `tests/feedbackGeneration.test.mjs` | domain accepted (M7); UI provisional (M8) | — |
| Uncertain transport; no automatic retry; explicit retry may repeat provider execution | `src/feedbackApi.ts`, `tests/feedbackApi.test.mjs` | accepted (M7, identical) | — |
| Hidden candidate origin (research neutrality) | `src/FeedbackReviewWorkbench.tsx` (blinded disclosure), #52 disclosure rules | provisional (M8) | Final disclosure review |

### C06 `c06-rueckmeldungen-vergleichen.md` — Rückmeldungen vergleichen

| Instruction | Source (at 14af9ff3) | Evidence status | Outstanding (C2) |
| --- | --- | --- | --- |
| Durable blinded assignment before display ("Verblindeten Vergleich dauerhaft starten"); origin hidden | `src/FeedbackReviewWorkbench.tsx`, `src/feedbackReviewWorkflow.ts` | provisional (M8) | Final UI and disclosure review |
| Independent per-candidate "Freigabebereitschaft" (Bereit / Überarbeitung erforderlich / Nicht freigabefähig) and comments | `src/FeedbackReviewWorkbench.tsx` | provisional (M8) | — |
| Preference A/B/"Keine Präferenz / gleichwertig"; submit/explicit skip/discard draft | `src/FeedbackReviewWorkbench.tsx` | provisional (M8) | — |
| Explicit selection of exactly one candidate; no preselection; selection distinct from preference; no switching/merging | `src/FeedbackReviewWorkbench.tsx`, `src/feedbackReviewWorkflow.ts`, `src/feedbackReviewDisclosure.ts` | provisional (M8) | — |

Note: the separate three-candidate `PairwiseEvaluationWorkbench` is a distinct
research instrument and is intentionally not documented in the lecturer guide.

### C07 `c07-rueckmeldungen-ueberarbeiten.md` — Rückmeldungen prüfen und überarbeiten

| Instruction | Source (at 14af9ff3) | Evidence status | Outstanding (C2) |
| --- | --- | --- | --- |
| Optional immutable baseline evaluation (draft/submit/explicit skip) | `src/FeedbackReviewWorkbench.tsx` | provisional (M8) | — |
| Informed review tabs (Qualitative Rückmeldung, Bewertung, Evidenzsynthese, Vorschau und Abschluss) | `src/FeedbackReviewWorkbench.tsx` | provisional (M8) | Exact revision controls |
| Edit/move/add/remove feedback items; segment evidence references (S1…); original/current comparison; reset to original | `src/FeedbackReviewWorkbench.tsx`, `src/studentFeedbackProjection.ts` | provisional (M8) | — |
| Assessment bands 0–3 in half steps; justification/intermediate explanation; change hint | `src/FeedbackReviewWorkbench.tsx` | provisional (M8) | — |
| Read-only evidence synthesis; read-only unselected original; unchanged acceptance path | `src/FeedbackReviewWorkbench.tsx`, `src/feedbackReviewDisclosure.ts` | provisional (M8) | — |

### C08 `c08-rueckmeldungen-freigeben.md` — Rückmeldungen freigeben oder ablehnen

| Instruction | Source (at 14af9ff3) | Evidence status | Outstanding (C2) |
| --- | --- | --- | --- |
| Final questionnaire (draft/submit/explicit skip); independent closing assessments | `src/FeedbackReviewWorkbench.tsx` | provisional (M8) | Final approval interaction and representation |
| Mandatory exact preview; prerequisite list before approval | `src/FeedbackReviewWorkbench.tsx` | provisional (M8) | — |
| Approval per reflection; approved scope limited to checkpointed student-facing content | `src/feedbackFinalization.ts`, `src/feedbackReviewWorkflow.ts` | provisional (M8) | — |
| Rejection reasons (OTHER requires explanation); terminal read-only approved/rejected states | `src/FeedbackReviewWorkbench.tsx`, `src/feedbackReviewWorkflow.ts` | provisional (M8) | — |

### C09 `c09-rueckmeldungen-exportieren.md` — Rückmeldungen exportieren

| Instruction | Source | Evidence status | Outstanding (C2) |
| --- | --- | --- | --- |
| Export marked in development; no production instructions in C0 | `src/AppShell.tsx` ("Export (in Entwicklung)") at 14af9ff3 | provisional (M8) | Production PDF/ZIP instructions against accepted M9 implementation |
| Approved letter boundaries: approved-feedback-only eligibility; locked confirmed reflection + exact approved feedback with visible sequential segment IDs and clickable references; highlight legend; exclusion of scores/research metadata/origin; configurable heading; feedback-only historical approvals; legacy ineligible; individual PDF + ZIP; local-only, no persistent PDFs | CR-01 approved requirements (#16 comment 7488030769); scope projection in `src/studentFeedbackProjection.ts`, `src/feedbackFinalization.ts` | approved requirements, not completed production behavior; projection provisional (M8) | Entire chapter completion pending accepted M9 integration; final annotation conventions pending |
| Earlier feedback-only feasibility prototype not documented as production workflow | #52 requirement (C09 constraint) | n/a | — |

### C10 `c10-forschungsdaten-sichern.md` — Forschungsdaten sichern und wiederherstellen

| Instruction | Source (at 14af9ff3) | Evidence status | Outstanding (C2) |
| --- | --- | --- | --- |
| JSON export contents (schema version, timestamp, workspace code, app version, sessions incl. incomplete); mapping and PDFs excluded | `src/g11Workspace.ts` (export), `src/researchContracts.ts` | provisional (M8); final M9 JSON contract pending | Final M9 JSON contract and restoration steps |
| Export flow, last-export display, "externe Aufbewahrung nicht bestätigt" wording | `src/G11Workbench.tsx` ("Arbeitsbereich verwalten") | provisional (M8) | — |
| Restore replaces workspace after explicit confirmation; identical-content case; interrupted requests marked uncertain after restore | `src/G11Workbench.tsx` (restoreWorkspace), `src/g11Workspace.ts`, `src/localSessions.ts` (`replaceSessions`) | provisional (M8); localSessions accepted (M7) | — |
| Emergency export limits (unsaved view inputs may be missing) | `src/G11Workbench.tsx`, `src/FeedbackReviewWorkbench.tsx` (Notexport wording), `src/g11Workspace.ts` | provisional (M8) | — |

### C11 `c11-arbeit-fortsetzen.md` — Arbeit unterbrechen und fortsetzen

| Instruction | Source (at 14af9ff3) | Evidence status | Outstanding (C2) |
| --- | --- | --- | --- |
| Continuous local save and status wording | `src/WorkflowSupport.tsx` (`PersistenceStatus`), `src/G11Workbench.tsx` | provisional (M8) | Candidate-specific controls |
| Reload recovery marks pending requests interrupted/uncertain; nothing resent automatically; explicit retry may repeat provider execution | `src/G11Workbench.tsx` (recover), `src/feedbackGeneration.ts`, `src/analyticsApi.ts`, `src/feedbackApi.ts`, `tests/feedbackGeneration.test.mjs` | domain accepted (M7); workbench provisional (M8) | — |
| Exact-save retry; emergency export on persistence failure | `src/G11Workbench.tsx` (retrySessionSave), `src/WorkflowSupport.tsx` | provisional (M8) | — |
| Single-window editing lease; takeover; blocked IndexedDB message; read-only without Web Locks | `src/g11Workspace.ts`, `src/localSessions.ts`, `src/G11Workbench.tsx` | g11Workspace provisional (M8); localSessions accepted (M7) | — |

### C12 `c12-datenschutz.md` — Datenschutz und häufige Fragen

| Instruction | Source (at 14af9ff3) | Evidence status | Outstanding (C2) |
| --- | --- | --- | --- |
| Local-only persistence; no login/server/cloud | `src/localSessions.ts`, `src/G11Workbench.tsx`, `src/WorkflowSupport.tsx` | mixed (see C01/C10) | Outstanding operational/privacy dispositions |
| External processing only with session-scoped consent; what is transmitted (prepared text to analytics; confirmed analytics incl. text to feedback service) | `src/analyticsApi.ts` (`/api/g1.1/analytics`), `src/feedbackApi.ts` (`/api/v2/feedback`), `src/G11Workbench.tsx` consent strings | APIs accepted (M7); consent strings provisional (M8) | — |
| Manual pseudonymization boundary (unremoved content is transmitted) | `src/PreparationWorkbench.tsx`, `src/feedbackApi.ts` | accepted (M7) | — |
| Confidential mapping lifecycle: part of the locally persisted preparation state while finalization is pending (`pending_finalization.mapping` in the draft persisted under `g1.1-preparation::draft`); removed from local state on completed transfer/JSON finalization; afterwards only in the downloaded file; never part of the analysis workspace, its exports, or API requests | `src/preparationDraft.ts` (MappingRow, `pending_finalization`, `completeFinalization` sets it to null), `src/preparationPersistence.ts` (draft persisted via `localSessions`), `src/preparationFinalization.ts`, `src/g11Workspace.ts` (export shape), `src/analyticsApi.ts`/`src/feedbackApi.ts` (request payloads) | accepted (M7) / provisional (M8); narrowed per C0-F03 | — |
| Local persistence distinguished from external processing; retention/privacy conditions of the external services are separate; no retention guarantees stated | `src/analyticsApi.ts`, `src/feedbackApi.ts` (what is transmitted); C0-F03 approved wording (backend/provider retention unresolved) | approved correction wording | Outstanding operational/privacy dispositions (C2) |
| Student letters exclude scores/research metadata | `src/studentFeedbackProjection.ts`, CR-01 (#16 comment 7488030769) | provisional (M8) + approved requirements | Final M9 behavior |

## Research neutrality and disclosure review (preliminary DOC03 evidence)

- No chapter, filename, heading or searchable string names the feedback
  generation conditions or methods; the pair is described only as "zwei
  Rückmeldungen" whose assignment and technical origin remain hidden, matching
  the blinded UI disclosure.
- Legacy demo research procedures and legacy terminology were not copied into
  the G1.1 chapters; the legacy demo remains a separate TOC part explicitly
  labeled as not being G1.1 guidance.
- Manual pseudonymization, confidential-mapping separation, exact approval
  scope and recovery limitations are stated per the source-derived findings in
  #52; no identifiable student data, credentials, real provider output or
  condition-identifying examples appear in the guide.
- Cross-chapter disclosure sequencing: generation (C05) already warns that the
  origin stays hidden; comparison (C06) instructs independent judgment and not
  to speculate about origin; no later chapter re-identifies candidates.

## M10-C0-CORR01 corrections (2026-12-08)

Authorized by the M10-C0-CORR01 handoff on #52 (baseline
`acaa155c76a4a8da3b7bd19816ebdb32269ed8ab`). Blocking findings resolved:

- **C0-F01 (C02):** external OCR/conversion and password removal qualified to
  institutionally approved, privacy-compliant, preferably local procedures;
  no permission to upload identifiable PDFs implied.
- **C0-F02 (C04):** "Anwenden" now described as taking over the correction,
  with durable persistence to be confirmed via the persistence status
  indicator; no success implied before confirmation.
- **C0-F03 (C12):** absolute privacy claims narrowed. The confidential
  mapping lifecycle was verified against the source (see the C12 table above):
  the mapping is part of the locally persisted preparation state while
  finalization is pending and is removed only on completion; it is never part
  of the analysis workspace, its exports or external processing. Local
  application persistence is now distinguished from external processing and
  its separate, unresolved backend/provider retention conditions; no
  retention guarantees are stated.

## Outstanding verification summary (deferred to C2/C3)

1. Exact entry address, start procedure and supported environment (C01).
2. Final UI labels for all chapters against the exact accepted integrated
   candidate (C01–C08, C10, C11), including final annotation conventions
   (C04, C09) pending human approval.
3. Production export instructions, final screenshots and supported
   environment guidance (C09) against accepted M9 integration.
4. Final M9 workspace JSON contract and restoration steps (C10).
5. Disposition of outstanding operational/privacy questions (C12).
6. Human review of research-sensitive content and disclosure sequencing
   (DOC03 full), candidate UI terminology verification (DOC02 full), and all
   remaining DOC tests; C0 provides preliminary evidence only.
