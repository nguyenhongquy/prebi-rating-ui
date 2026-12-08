# M9-WP5-RC01 — continuation verified; separate fidelity blocker

Status: **blocked; no Gate B acceptance**. The requested continuation check
found no stray or duplicated segment headers in the inspected fixtures. A
separate supported-input fidelity failure was discovered, so RC01 stopped
without changing production rendering. Independent review and human direction
are required before further correction.

## Baseline and time

Baseline `0b9b975d1226ff4eeb71c1b98bd7aee8359d4b84`; candidate
`8d2f44263f39c0efff0a373a8952430b36073370`; previous evidence
`53b6f50f20b1561f6f7d896ea5071539dea311c8`. At 21:27:18 CET local HEAD and
the live remote `m5-uat-improvements` were both the candidate, the tracked
worktree was clean, and `npm ls --all --omit=optional` succeeded. The candidate
has the baseline as its direct parent. The earlier report's local-only claim
was accurate when published; the user subsequently explicitly requested a
push, which moved the remote from baseline to candidate. No implementation
branch push or reset occurred during RC01. `npm ls` does not prove file byte
integrity; the previously rewritten ignored npm cache remains unverified.

The ADR-01 authorization was 19:48:21 CET. At RC01 request 21:26:24, 98m03s
had elapsed and 61m57s remained before the original 160-minute cap at
22:28:21. The 20-minute RC01 limit ends at 21:46:24. This checkpoint does not
consume the separate final M9 review reserve.

## Continuation and actual-PDF assertions

Visually inspected every page of the original evidence's expanded PDF (three
pages) and boundary PDF (two pages); the new synthetic PDFs in this evidence
reproduce those cases. PDF.js extraction produced these context sequences:

* expanded: `[S1,S2,S3]`, `[S3]`, `[S3,S4]`;
* boundary: `[S1]`, `[S2]`, with S2 at page 2 `(48,793.890015)`;
* additional four-long-segment plus long-feedback fixture: `[S1]`,
  `[S1,S2]`, `[S2]`, `[S2,S3]`, `[S3,S4]`, `[S4]`, `[S4]`, then four
  feedback-only pages with no segment headers.

The added assertion derives expected segment headers from each page's
distinctive segment body tokens, permitting pages containing multiple
segments. It checks exactly one header per present segment, no unrelated
headers, ordering before body, each destination at its first visible header,
page numbering and text bounds. It also checks all 720 numbered words in the
expanded fixture, all words in four long segments and all 950 feedback tokens,
in order. The page-boundary fixture verifies both destinations and link order.
[Successful continuation run](focused.log) exited 0; the stronger final run
reached and passed those continuation checks before failing the separate CR
assertion ([log](cr-regression-failure.log)). Text-bounds checks and sampled
visual inspection do not guarantee all layouts or accessibility. PDF.js emitted
standard-font-data warnings.

[Expanded PDF](expanded.pdf): [p1](expanded-1.png), [p2](expanded-2.png),
[p3](expanded-3.png). [Boundary PDF](boundary.pdf):
[p1](boundary-1.png), [p2](boundary-2.png). [Stress PDF](stress.pdf):
[multiple segments](stress-2.png), [last segment plus feedback](stress-7.png),
[feedback-only page](stress-8.png). All content is synthetic.

## Consequential blocker: standalone CR lost visually

The original expanded fixture includes
`Unterrichtsreflexionsentwicklung.\rErsteCR\r\nZweiteCRLF\nDritteLF`.
The original published candidate PDF already shows the first two phrases on
the **same line**: PDF.js positions the preceding text and `ErsteCR` at the
same y coordinate `545.040015` on page 1. `ZweiteCRLF` is at y `529.640015`
and `DritteLF` at y `514.240015`. This is a visible loss of the standalone
CR line break, not a research-data mutation. ADR-01 and CR01 require explicit
line/paragraph breaks for supported text. The prior WP5 report's claim that
CR, CRLF and LF were all preserved was too broad: its test compared only the
positions after the first CR, not the preceding line to the first CR.

The [regression patch](regression.patch) adds the continuation assertions and
the missing before/after-CR assertion against the candidate. Apply it locally
to candidate `8d2f442` and run `npm run test:wp5`; the expected current result
is a **failure** at the CR assertion. The patch is retained uncommitted in the
implementation worktree, so it is not a verified candidate commit. The failed
log is redacted only to remove its local machine path. No production code,
dependency, schema or research record was modified.

The evidence commit's patch file contains normal single-space blank context
lines required by unified-diff format; a blanket evidence `git diff --check`
therefore reports trailing whitespace in the patch. The implementation
worktree's `git diff --check` passed. Full `npm test` and `npm run build` were **not**
rerun after the consequential blocker, in accordance with the stop rule; do
not interpret the prior successful WP5 verification as current acceptance.
The inherited moderate `fast-uri` production advisory and high Vite
development advisory remain as previously reported; audits were not rerun
in RC01. Existing compatibility, privacy, font coverage, audit, asset,
durability and upstream limitations remain in force. No WP6–WP8, merge,
closure, deployment or Gate B acceptance is authorized.
