# M10 A0 — Future Batch A execution plan

This is a static plan, not an activation or test result. Authority:
[M10-A0-ACT-01](https://github.com/nguyenhongquy/prebi-rating-ui/issues/50#issuecomment-7521379904).
A1/A2 execution requires separate authorization and an accepted compatible
M8/M9 integration. M8 overall acceptance and M9 WP3–WP8 acceptance remain
pending; M9 WP4 B01/B02 and FIX-AC01–08 are pending. Do not freeze the
candidate's provisional workspace v1.5/session v1.4 as final.

## Static command inventory

Verified against FE `85ba7720dcf94184420231e03b5104a943f7c2b8`,
`package.json`, `tests/run.mjs`, `tests/m7_wp7/run_cross_repo.mjs` and
`tests/m7_wp7/verify_integration.mjs`. No command below was run in A0.
Reinspect exact accepted candidate scripts and dependencies before use.

| Command from frontend root | Observed selection / prerequisite |
| --- | --- |
| `npm test` | `node tests/run.mjs`; default domain suite, including preparation, analytics, feedback, workspace, WP3/WP4/WP6; not WP6/WP7 browser or WP7 standalone. |
| `npm run test:wp3` | `node tests/run.mjs --wp3` → `tests/wp3.test.mjs`. |
| `npm run test:wp4` | `node tests/run.mjs --wp4` → `tests/wp4.test.mjs`. |
| `npm run test:cr01` | `node tests/run.mjs --cr01` → research contracts, projection, workspace, feedback contracts/generation, analytics correction, WP3/WP4/WP6. |
| `npm run test:wp6` | `node tests/run.mjs --wp6` → `tests/wp6.test.mjs`. |
| `npm run test:wp6-browser` | `node tests/run.mjs --wp6-browser` → `tests/wp6.browser.test.mjs`; browser dependencies required. |
| `npm run test:wp7` | `node tests/run.mjs --wp7` → `tests/wp7.test.mjs`. |
| `npm run test:wp7-browser` | `node tests/run.mjs --wp7-browser` → `tests/wp7.browser.test.mjs`. |
| `node tests/run.mjs --letter-configuration` | `tests/researchContracts.test.mjs` plus `tests/g11Workspace.test.mjs`; no dedicated npm alias. |
| `npm run build` | `tsc --noEmit && vite build`. |
| `git diff --check` | Whitespace/conflict marker check; also check tracked/untracked scope and HEAD. |
| `PREBI_G1_BACKEND_PATH=<clean-absolute-backend-worktree> node tests/m7_wp7/run_cross_repo.mjs` | Compiles FE validators, invokes cross-repo tests and BE schema checks. Pinned BE expected by tests; clean worktree/venv required. |
| `PREBI_G1_BACKEND_PATH=<clean-absolute-backend-worktree> node tests/m7_wp7/verify_integration.mjs` | Requires prior production FE build, exact BE `52b9a557…`, clean BE, `docs/user-guide` Playwright `1.65.1`, `.venv/bin/python`, macOS `/usr/bin/sandbox-exec` and free loopback port 8000. Starts frontend and synthetic backend; only after separate authorization and revalidation. |

Run suites **sequentially**, because `tests/run.mjs` copies/removes shared
`node_modules/schemas` and `node_modules/questionnaires`; overlapping suite
counts are not additive. The cross-repo runner uses a separate temporary
directory, but execute sequentially with the rest to avoid shared state.
`npm run build` is necessary before the M7 integration launcher, not itself
evidence of user workflows. Classify every future backend pytest target for
network safety from the actual fixture and transport implementation first:
do not assume an entire suite is offline simply because some tests use fakes.
Provider/benchmark execution requires separate authorization.

## Environment, provenance and isolation

1. Select exact accepted integrated FE and compatible BE revisions, record
   remote and local SHA, clean worktree status including untracked files and
   dependencies, and map historical evidence against them. Do not use the
   dirty candidate worktree. Ensure BE runtime provenance matches the clean
   source and record configuration without credentials.
2. Record OS, Node/npm/Python, browser and dependency versions, command,
   selected tests, fixture hashes and environment requirements. Playwright
   `1.65.1` is loaded from the isolated guide tools by the M7 integration
   launcher, not a root package dependency at the inspected candidate.
3. Use synthetic fixtures only, isolated fresh contexts, `serviceWorkers:
   'block'`, and guards installed before navigation. Explicitly allow only
   required loopback static resources and synthetic API endpoints; validate
   origin/method/resource type/path and block redirects or revalidate every
   destination without following unguarded. Block external HTTP and all
   upstream WebSocket connections; unexpected blocked attempts are findings,
   not successful silent fallbacks. Capture page errors and request failures.
4. `tests/wp7/browserHelpers.mjs` blocks external and `/api/` requests and
   service workers, but has **no explicit WebSocket interception** and does
   not protect redirects as required. M7 and C1 helpers show useful patterns,
   not wholesale drop-in fixtures. Revalidate guards and expected HMR
   exception (blocked/recorded without upstream connection) for the actual
   harness. Do not introduce production test hooks.
5. `verify_integration.mjs` currently hardcodes port 8000, `.venv/bin/python`,
   macOS `sandbox-exec` and exact M7 BE SHA. Its launcher actively verifies
   denied external IPv4/IPv6 TCP/UDP egress, strips credentials and disables
   tracing, injects fake models and rejects nonsynthetic text. These are
   platform-specific controls, not proof of Linux/container isolation.
   Adapt only as separately authorized and verify isolation before dispatch.
   The launcher disables historical G1; plan a separate safe legacy test.
6. Snapshot/reset synthetic workspace and limiter state between runs. Reuse
   existing IndexedDB fault interception, failed-candidate capture and
   attempted/committed transaction counters where applicable. Check exact
   durable state, retry and no extra writes, not just UI messages.
7. Inspect actual downloaded research JSON, individual PDF and ZIP content,
   association and exclusions, and restore in a fresh browser context. Match
   exact locked reflection and approved revision. Historical feedback-only
   remains narrower; legacy ineligible remains ineligible. Final CR-01
   annotation presentation requires human decision.

## BA-TD01–12 disposition

| ID | Future execution action |
| --- | --- |
| BA-TD01 | Reuse domain, browser and cross-repository infrastructure only after final candidate applicability review. |
| BA-TD02 | Use the [matrix](m10-a0-verification-matrix.md) evidence keys to pin exact tests, assertions, revisions, execution status and limitations; update for accepted candidate. |
| BA-TD03 | Reuse accepted M9 WP8 journeys where sufficient; fill actual PDF/ZIP and associations gaps. |
| BA-TD04 | Run shared-path suites sequentially as above. |
| BA-TD05 | Use enumerated commands above and record command/results individually. |
| BA-TD06 | Pin clean backend worktree/runtime provenance; revalidate candidate, avoid inspecting mutable dirty worktrees. |
| BA-TD07 | Isolated Playwright 1.65.1 and deterministic synthetic fixtures, fresh contexts. |
| BA-TD08 | Install fail-closed HTTP/API/WS and redirect controls before navigation; classify unexpected attempts as failures. |
| BA-TD09 | Adapt fixture/launcher only as needed and separately authorized; preserve current contracts and no live services. |
| BA-TD10 | Inspect actual JSON/PDF/ZIP and durable state, not just mocked projections. |
| BA-TD11 | Reuse monotonic physical attempted/committed write counters and exact failed candidate when applicable. |
| BA-TD12 | No new framework, production hooks, real data or implicit provider calls. |

## Allocation and acceptance

- **A1:** E01–E09, J01–J03, RI01–RI14 and actual mixed research/student
  exports; accept/reuse WP8 only when its final evidence applies.
- **A2:** J04, P01–P14, 20 mixed sessions, ownership/migration/atomicity,
  B02 conflict regression and E10 legacy inventory, complete applicable suite
  reruns and consolidated evidence.
- **Upstream:** M8/M9 acceptance, WP4 B01/B02 and FIX-AC01–08, final
  CR-01 multi-label/uncertainty decisions and M9 WP8 actual outputs.
- **Separate batches:** B0's 20 eligible PDFs and performance/provider
  qualification are not A0; C2–C4/D remain parked. M11 WP5 depends on M10
  acceptance. Institutional/billing/privacy/IAM approvals remain separate.

Record actual execution separately from acceptance; a report or historical
reported pass is not a new pass. Human acceptance of BA-AC01–12 remains
necessary. Uncertain transport can repeat provider execution after explicit
retry; a single committed original is not an exactly-once guarantee.
