# M9 handover

## Status and baselines

M9 WP1–WP8 received formal human technical Gate B acceptance with the
qualifications below. This is **not deployment readiness**. The authoritative
records are [M9 Gate B](https://github.com/nguyenhongquy/prebi-rating-ui/issues/16#issuecomment-7547521276)
and [WP8 Gate B](https://github.com/nguyenhongquy/prebi-rating-ui/issues/49#issuecomment-7547526503).

- Accepted technical baseline: `3cb058fa8fac274f3569164b5fe73286b203b370`.
- WP7/AC-01 accepted baseline and WP8 starting point:
  `37eab285c71ca47e5e7c862411a743b85a95d3b0`.
- Documentation-only walkthrough baseline:
  `7b78555485809f3b184b88ef3fadc43b724919c6`, a descendant of the
  technical baseline. This handover is a subsequent documentation-only change,
  not a new technical acceptance.
- Branch: `m5-uat-improvements`. Gate B did not authorize merge, closure,
  deployment or M10 implementation.

Human confirmation covers four functional categories: student letters and PDF
navigation; research backup, restoration and file mapping; failure and
recovery; authorization and read-only workflow. It does not attest individual
manual fault-injection, external M5 mapping, or other unrecorded subchecks.
The [walkthrough](M9_HUMAN_WALKTHROUGH.md) has a blank template for additional
checks; it is not a completed test record.

## Delivered capabilities

- Research workspace export and restore retain mixed-stage and historical
  records and the workspace letter configuration. Emergency export and exact
  recovery remain distinct from student disclosure; a downloaded JSON is not
  proof of secure backup.
- Durable approved content drives a shared HTML preview and browser-local PDF:
  expanded approvals include annotated reflections and segment links;
  historical feedback-only approvals are not broadened. Configurable German
  framing and the fixed disclosure are preserved.
- Individual, selected and all-approved PDF exports use pseudonymous filenames;
  ZIPs contain PDF entries, with a ten-document maximum. Partial PDF failures
  and ZIP failures support explicit retry; context loss invalidates results.
  Distribution and the separately protected M5 person-to-file mapping remain
  manual responsibilities.
- Export navigation, durable eligibility, research backup guidance, localized
  status and emergency access preserve continued research work. Local export
  does not create external-processing permission.

## Governing decisions and evidence

- [ADR-01](https://github.com/nguyenhongquy/prebi-rating-ui/issues/46#issuecomment-7527442513):
  German-first, Figtree-first PDF with six essential suites and retained
  approval/privacy obligations. Detected unsupported content must fail
  explicitly; universal Unicode and generalized runtime postflight are not
  promised. See [WP5](M9_WP5_STUDENT_PDF.md).
- [AC-01](https://github.com/nguyenhongquy/prebi-rating-ui/issues/48#issuecomment-7544269146):
  independent, initially false session-local research prerequisite (A01),
  external processing (A02), and student disclosure (A03). External processing
  requires A01+A02; review A01; student preview/PDF/ZIP/retry A01+A03.
  A01/A03 withdrawal invalidates student artifacts; regrant cannot resurrect
  them. Research JSON/emergency recovery retain their existing contract.
  Participant consent and institutional approval are separate obligations.
- [WP8 verification report](https://github.com/nguyenhongquy/prebi-rating-ui/issues/49#issuecomment-7546975119),
  [verification details](M9_WP8_VERIFICATION.md), and
  [synthetic evidence and SHA-256 manifest](https://github.com/nguyenhongquy/prebi-rating-ui/tree/247e4fe5f9dd3f9edee581a780401bb23499b734).
  The reported 937 successful test executions overlap; build and diff checks
  passed. The integrated checkpoint yielded ten short and three mixed
  multipage archives without automatic retries. These repetitions do not
  identify the earlier intermittent failure's cause.
- Independent review inspected source, logs, metrics and sampled visuals, but
  did not independently rerun tests or exhaustively verify evidence hashes.
  Historical candidate reports retain their original contemporaneous status.
- Supporting documentation: [WP3 configuration](M9_WP3_CONFIGURATION.md),
  [WP4 research export](M9_WP4_RESEARCH_EXPORT.md),
  [WP5 PDF](M9_WP5_STUDENT_PDF.md), and
  [WP6 execution](M9_WP6_EXECUTION.md).

## Binding qualifications Q01–Q11

These are retained in the acceptance, not silently waived:

| ID | Qualification and continuity |
| --- | --- |
| Q01 | Intermittent missing archive remains unexplained. Preserve diagnostics and investigate recurrence; passing repetitions are not root-cause proof. |
| Q02 | Inherited moderate `fast-uri` audit finding requires release disposition. |
| Q03 | Inherited high Vite audit finding requires release disposition. No upgrade or security acceptance is implied. |
| Q04 | Institutional authorization and asset/branding approval remain unverified; obtain owner confirmation before applicable use. |
| Q05 | M7 operational and security qualifications remain outstanding; do not infer provider or deployment readiness. |
| Q06 | M8 provisional acceptance, usability, lecturer walkthrough and final annotation approval retain their own upstream obligations; M9 category confirmation does not close them. |
| Q07 | PDF support is German-first under ADR-01, not a universal Unicode guarantee. Unsupported detected content must fail explicitly. |
| Q08 | Ten-PDF batch cap remains enforced; no larger-batch capacity is established. |
| Q09 | Verification is scoped to the recorded Chromium environment and representative basic accessibility. Other browsers and advanced accessibility remain unverified. |
| Q10 | Performance and responsiveness evidence is representative only; actual peak memory and slow-device limits remain unverified. |
| Q11 | Structural privacy checks do not guarantee semantic anonymization; a full network audit remains outstanding. |

Individual manual failure/recovery and ZIP/retry checks, external M5 mapping,
and other unrecorded operational subchecks are not established by the
category-level confirmation. Applicable checks must be performed and recorded
before the relevant operational use. The [M8 verification report](M8_WP7_VERIFICATION.md)
and [M7 verification report](M7_WP7_VERIFICATION.md) describe their own
limitations; no upstream acceptance is expanded here.

## Development continuity and accounting

Work from the accepted technical lineage and preserve the authoritative M3–M8
contracts, durable approval, scoped projection, original retry disclosure guard
and AC-01 boundaries. Use synthetic fixtures and isolated profiles for
verification; do not overwrite research data. The focused command is
`npm run test:m9-wp8`; the test runner shares temporary schema directories, so
run its suites sequentially. See [WP8 verification](M9_WP8_VERIFICATION.md)
for commands, observed environment, results and limitations.

WP8 reported approximately 56 of its 60 minutes through reporting. Exact
final-review elapsed time and cumulative M9 elapsed accounting were not
established; do not invent totals or infer remaining time. Any future work,
release, closure or M10 activation requires the appropriate separate human
authorization and disposition of applicable qualifications.
