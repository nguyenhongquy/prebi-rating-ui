# M10-C2a — Content-to-source traceability

Authority: M10-C2A-GA-01 (issue #52, comment 7525832202) and the separate
implementation activation supplied for this increment. This record supports
the 0.2.0-draft only; it is not application qualification, documentation
acceptance, or final Batch C acceptance.

## Exact references inspected

| Reference | Revision | Use and limits |
| --- | --- | --- |
| Documentation baseline | `802c7c4ad8bad0d34a88fb98638cf509b3dbb372`, `m3-public-pilot` | Exact authorized source for the isolated implementation branch; matched the remote branch head before work began. |
| Frontend application reference | `0b9b975d1226ff4eeb71c1b98bd7aee8359d4b84`, `m5-uat-improvements` | Exact source used for current UI labels, routes, workspace backup and recovery instructions. Status is provisional. |
| Historical accepted backend reference | `52b9a55704a9f9219ab262f99f92012093c9d80f` | Historical M7 reference only; not evidence of a newly qualified frontend/backend combination. |
| Observed backend pilot head | `76c14a3e90dfb049c8fe851c686108ce6cd6c179` | Recorded for provenance only; it does not qualify the pinned frontend with this backend. |

The application references are read-only and separate from the documentation
branch. The implementation and the chapter instructions do not modify
application behavior.

## Chapter traceability

Source paths below are relative to the frontend repository and were checked at
the exact frontend reference above. The source inspection confirms the
referenced implementation and labels; it is not a live lecturer walkthrough.

| Chapter | Source evidence and resulting guide boundary |
| --- | --- |
| C01 — Anwendung starten | `src/main.tsx`, `vite.config.ts`, `package.json`, `src/AppShell.tsx`, `src/G11Workbench.tsx`: `?workflow=g1.1` and `?workflow=preparation` select the G1.1 work areas; the Vite host/port and local proxy defaults match the instructions. The separate `?workflow=lecturer` is not used as G1.1 evidence. Navigation labels **Vorbereitung** and **Analyse** are available; top-level **Feedback** and **Export** remain disabled as “in Entwicklung”. |
| C02 — Reflexionen vorbereiten | `src/PreparationWorkbench.tsx`, `src/preparationDraft.ts`, `src/pdfPreparation.ts`, `src/preparationFinalization.ts`: PDF text extraction and page selection, manual pseudonymization, deferred items, mapping-file retention confirmation and transfer/download workflow. |
| C03 — Reflexionsanalysen erstellen | `src/G11Workbench.tsx`, `src/analyticsGeneration.ts`, `src/analyticsApi.ts`, `src/generationLifecycle.ts`: session-scoped consent, queued processing, explicit retry and interrupted/uncertain state; no automatic retry is documented. |
| C04 — Analysen prüfen und bestätigen | `src/AnalyticsReviewPanel.tsx`, `src/analyticsReviewDraft.ts`, `src/analyticsReviewCompletion.ts`, `src/WorkflowSupport.tsx`: correction draft, apply/cancel, persistence indication, optional ratings and terminal confirmation. Annotation conventions still require human clarification. |
| C05 — Rückmeldungen generieren | `src/G11Workbench.tsx`, `src/feedbackGeneration.ts`, `src/feedbackApi.ts`: eligible confirmed analyses, paired requests, missing-only retry, consent withdrawal and uncertain interruption. The guide does not reveal candidate origin. |
| C06 — Rückmeldungen vergleichen | `src/FeedbackReviewWorkbench.tsx`, `src/feedbackReviewWorkflow.ts`, `src/feedbackReviewDisclosure.ts`: durable blinded assignment, independent assessments, preference and separate explicit candidate selection. |
| C07 — Rückmeldungen prüfen und überarbeiten | `src/FeedbackReviewWorkbench.tsx`, `src/studentFeedbackProjection.ts`, `src/feedbackReviewWorkflow.ts`: baseline evaluation, editable selected candidate, evidence references, read-only synthesis and unselected original. |
| C08 — Rückmeldungen freigeben oder ablehnen | `src/FeedbackReviewWorkbench.tsx`, `src/feedbackFinalization.ts`, `src/feedbackReviewWorkflow.ts`: exact preview, approval eligibility and scope, rejection reasons and terminal read-only outcomes. |
| C09 — Rückmeldungen exportieren | `src/AppShell.tsx` disables top-level **Export**. `src/G11Workbench.tsx` exposes workspace JSON actions, not student PDF/ZIP creation. `src/feedbackLetterConfiguration.ts` and workspace metadata retain configuration but expose no lecturer configuration editor. The chapter clearly marks student export unavailable and retains approved future constraints as non-operational guidance. |
| C10 — Forschungsdaten sichern und wiederherstellen | `src/g11Workspace.ts`, `src/G11Workbench.tsx`, `src/researchContracts.ts`, `src/workspaceExportEligibility.ts`, `src/feedbackLetterConfiguration.ts`; tests `tests/g11Workspace.test.mjs`, `tests/wp3.test.mjs`, and `tests/wp4.test.mjs`. These establish `WorkspaceExport` 1.5.0, `ResearchSession` 1.4.0, normal and emergency snapshot boundaries, fail-closed eligibility, the 50,000,000-byte limit, migration, replacement and failure preservation. |
| C11 — Arbeit unterbrechen und fortsetzen | `src/G11Workbench.tsx`, `src/g11Workspace.ts`, `src/localSessions.ts`, `src/analyticsApi.ts`, `src/feedbackApi.ts`: local persistence status, one editing lease, explicit recovery and no automatic provider retry. |
| C12 — Datenschutz und häufige Fragen | `src/PreparationWorkbench.tsx`, `src/preparationPersistence.ts`, `src/preparationFinalization.ts`, `src/analyticsApi.ts`, `src/feedbackApi.ts`, `src/studentFeedbackProjection.ts`: manual pseudonymization, confidential mapping lifecycle, consent-scoped transfer and student-facing content boundaries. External service retention is not inferred or guaranteed. |

The legacy lecturer demo remains a separate synthetic-only chapter and is not
used to claim G1.1 functionality. Existing C0 traceability remains historical
context; this table records the C2a check against the newer pinned source.

## M9 workspace backup and recovery evidence

- The normal export flushes durable writes, reads stored sessions and
  configuration, and validates every eligible record before returning a
  coherent snapshot. Export eligibility failures are fail-closed.
- Emergency export may include applied/recoverable in-memory snapshots after
  a persistence failure, but it still applies eligibility and conflict
  checks. Transient unapplied input is not guaranteed.
- Normal export and restore are limited to 50,000,000 UTF-8 bytes. An
  oversized emergency file is warned as non-restorable by the normal path.
- Restore migrates supported historical workspace formats, treats identical
  content as a no-op, otherwise requires explicit replacement confirmation,
  and atomically preserves the previous workspace if replacement fails.
- Interrupted requests are restored as uncertain; restoration does not
  trigger a provider retry.
- Download initiation records local export state only. It cannot verify
  external storage or its security.

No application test suite was executed for this documentation increment;
the listed application tests and implementation are source evidence only.

## Remaining boundaries

- No new screenshots were captured or promoted. The existing capture
  safeguard targets the legacy `?workflow=lecturer` path and is not G1.1
  evidence. The guide is deliberately text-first; a safe G1.1 capture contract
  and human review remain outstanding.
- C04 annotation conventions remain unresolved. Student PDF/ZIP export and a
  configuration editor are unavailable at this reference.
- M9 WP5–WP8, CR01/CR02, annotation and upstream acceptance obligations remain
  in force. Final candidate-specific qualification and human acceptance are
  not inferred from this increment.
- No live application walkthrough, provider call, backend call or real
  research data was used.
