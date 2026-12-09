# M10 B0 — Implementation report

## Authority, baseline and scope

Implemented documentation preparation only under
[M10-B0-ACT-01](https://github.com/nguyenhongquy/prebi-rating-ui/issues/51#issuecomment-7522550300),
[Batch B #51](https://github.com/nguyenhongquy/prebi-rating-ui/issues/51)
and [parent #17](https://github.com/nguyenhongquy/prebi-rating-ui/issues/17).
The separate clean worktree on `copilot/issue-51-m10-b0` started from exact
remote `m3-public-pilot` baseline `1648d5dba53e3d35f4860f28045e3094f92e00ab`;
the target branch was absent locally and remotely. Reference source snapshots:
FE `0b9b975d1226ff4eeb71c1b98bd7aee8359d4b84` and BE
`52b9a55704a9f9219ab262f99f92012093c9d80f`, not the final integrated candidate.
Existing A0 records remain unchanged.

Four new files: [benchmark protocol](m10-b0-benchmark-protocol.md),
[fixture specification](m10-b0-benchmark-fixtures.md),
[operational evidence](m10-b0-operational-evidence.md) and this report.
The commit and remote SHA are reported after publication, not predicted here.

## B0 acceptance checklist

Author-side static preparation checks; independent review and human
acceptance remain separate. No WP5 operational criterion is marked passed.

| ID | Evidence and result |
| --- | --- |
| B0-AC01 | Exact authority, baseline and references recorded; WP4 B01/B02 provisionally accepted, WP5 conventions approved but renderer not accepted; M8/M9 overall pending. |
| B0-AC02 | Evidence table maps each of WP5-R01–18, WP5-AC01–15, B-D01–12 and BB-TD01–08 individually: 53. |
| B0-AC03 | Protocol retains six provisional targets and specific visible/durable/file boundaries; ZIP has no invented duration limit. |
| B0-AC04 | One warm-up, five observations, fixed reset, monotonic clock, separate watchdog, raw outcome/median/max and explicit failure disposition. |
| B0-AC05 | B-MIX20 points to accepted A0 allocation without copying it; A0-N01 and continuous-journey limits retained. |
| B0-AC06 | B-PDF20 specifies disjoint 8/4/4/2/2 eligible categories, deterministic construction, lineage, scope, hashes and separate exclusion cases. |
| B0-AC07 | Protocol specifies actual verified environment matrix and macOS/Unix cross-repo limits. |
| B0-AC08 | Evidence keys identify exact source paths and inspected assertion bodies; proposed reuse and missing isolation/timing are explicit. |
| B0-AC09 | Operational inventory distinguishes defaults from unknown effective runtime, SDK/service/explicit retries, limiter and mock-only tracing. |
| B0-AC10 | M7 provider gaps, earlier escaped request with unknown forwarding and separate provider/privacy/budget authorization retained. |
| B0-AC11 | Dependency/security/license refresh, explicit disposition, M11/institutional and readiness boundaries recorded. |
| B0-AC12 | Four-file scope, limitations and B1–B3 handover documented; no qualification or execution claimed. |

## Static verification and handover

Static checks found 53 distinct mapping rows, no missing or duplicate IDs;
the disjoint PDF ranges contain 20 unique labels with counts 8/4/4/2/2.
All 37 explicitly referenced source locations exist and 15 named assertions
matched the pinned lines; relative document links resolve. The longest
specified repeated-text example is 14,361 code points, below the inspected
15,000-code-point bound. Protocol targets and completion boundaries were
reviewed against #51; `git diff --cached --check` and the staged four-new-file
scope were checked before the commit.

Source inspection is E1; upstream test results are historical
reports, not independently rerun. No runtime tests, build, benchmark,
provider or tracing calls, package installation, external audit, generated
fixtures, application changes or production hooks were performed.

B1 requires separate activation, accepted compatible M8/M9 integration and
applicable A evidence; verify effective configuration, isolation, environments,
fixtures, actual JSON/PDF/ZIP and raw measurements. B2 requires separate
provider/privacy/budget authorization or explicit qualified deferral.
B3 consolidates findings and seeks human privacy, security, dependency,
readiness and final acceptance decisions. Preserve A0-N01–03 and M7 L01–04;
no unsupported runtime, Windows/Linux, exactly-once, real-provider,
pedagogical-effectiveness or deployment claims.
