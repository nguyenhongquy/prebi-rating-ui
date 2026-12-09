# M10 B0 — Benchmark protocol

Planning only. Governing [B0 handoff](https://github.com/nguyenhongquy/prebi-rating-ui/issues/51#issuecomment-7522550300),
[Batch B](https://github.com/nguyenhongquy/prebi-rating-ui/issues/51) and
[M10 parent](https://github.com/nguyenhongquy/prebi-rating-ui/issues/17).
No harness, benchmark or build has been executed or authorized by B0. B1
requires separate activation, accepted compatible M8/M9 integration and
applicable Batch A evidence.

## Candidate and environment register

Use the [fixture specification](m10-b0-benchmark-fixtures.md): B-MIX20
inherits A0's exact allocation; B-PDF20 is a separate set of twenty eligible
approvals. Record each environment ID; exact clean FE/BE source and runtime
commit, build and configuration identity; hashes of locks and fixtures;
hardware/CPU/RAM, OS/version, browser/version and viewport, Node/npm/Python,
production build commands and served artifacts, cache state, relevant settings
and sandbox/network controls. Never record credentials. Verify the backend
runtime's reported commit, not merely its source checkout. Record mismatch or
unknown explicitly and stop qualification when applicable.

Use a production build served on loopback; **not Vite dev timing**. Distinguish
frontend-only (no backend or model) from cross-repo synthetic verification.
Primary is macOS Chromium; Windows Chrome/Edge when actual lecturer equipment
requires them; Safari/Firefox exploratory, mobile excluded. Claim only
environments actually verified. The M7 launcher requires macOS
`sandbox-exec`, Unix `.venv/bin/python`, port 8000 and a pinned backend;
the BE file limiter uses Unix `fcntl`. None establishes Windows or Linux
cross-repo compatibility. Document actual tested environment and blockers.

## Measurement and correctness boundaries

Use external Node `performance.now()` at immediately before user action and
after the specified observed completion; keep the same clock for each
duration. Do not mix browser and Node clocks. Establish selector/operation
feasibility and non-interference at the actual candidate in B1. Time initial
app load separately; it is not existing-workspace open.

| Operation | Start → completion | Provisional target |
| --- | --- | --- |
| Ordinary UI: segment expand/collapse, task view switch, eligible feedback field edit | Click/type → correct visible usable state. Time durable save independently, not as a substitute for usability. | 200 ms |
| Session switch | Select session → correct session content **and controls** usable. | 500 ms |
| Existing workspace open | Initiate open → correct list and usable view; initial app load separately. | 5 s |
| Research JSON export | Activate export → complete download stream or successful `saveAs`, not download event alone. | 5 s |
| Research restore | Confirm restore → durable restoration **and** usable view; independently read durable IndexedDB and compare all expected sessions/configuration. | 10 s |
| Individual PDF | Activate export → complete PDF file/stream; inspect content and association. | 5 s |
| Collective PDF | Confirm → complete ZIP **and** terminal progress state; inspect all expected files, association and failure outcomes. | No fixed duration threshold |

For collective output record total elapsed, completeness, bounded processing,
responsive progress and correct partial/failure handling; capture evidence
for bounds and responsiveness without inventing numerical thresholds. Time
only local UI/export operations, excluding real-provider latency. If future
synthetic cross-repo generation is measured separately, report limiter wait,
model execution and local overhead separately and avoid subtracting unrelated
clocks or presenting synthetic latency as provider latency.

## Repeatable procedure and future harness interface

For every repeatable operation and environment, use **one warm-up**, then
**five measured repetitions**, including distinct operation variants. Record
warm-up separately. Restore the same verified synthetic snapshot and
configuration before each; use fresh isolated contexts/profiles when
appropriate, clear test-only limiter state, fix viewport and record cache
preconditioning (including warm or cold as actually applied). Ensure
download destination and previous artifact are independent. Reset is outside
the measurement unless it is the operation itself. Confirm fixture hash and
preconditions before each attempt. Do not use a previous changed state as a
later repetition; never silently replace failed or timed-out observations.

Proposed interface only: `measure(environment, fixture, operation, reset,
action, awaitCompletion, verifyArtifact, watchdog)`; no implementation here.
Reset → verify baseline → register listeners before action → take monotonic
start → action → await correct completion under an explicit watchdog → take
end → inspect artifact/durable state → record outcome and network findings.
On exception/timeout record elapsed, phase, safe error and incomplete
correctness; do not make a failed repetition successful by rerunning it.
Watchdog is a safety bound, **not** the target: choose and record it above
the expected operation duration, particularly >10 s for restore and
sufficient for ZIP; existing WP7 default 7 s is inadequate for both.

Retain all five observations and failures, median and maximum of successful
elapsed measurements, count of attempted/successful/failed/timeouts; if any
observation is missing or fails, median alone cannot meet qualification.
Median within target is necessary for the target, not automatic acceptance:
human B3 explicitly disposes outliers, failures, limitations and deviations.
Do not calculate or claim percentiles from five samples.

Raw Markdown record, one row per attempt, no actual measurements below:

| Environment | Operation / fixture SHA-256 | Repetition | Elapsed ms | Outcome / phase | Artifact bytes | Correctness | Unexpected requests |
| --- | --- | --- | --- | --- | --- | --- | --- |
| *illustrative only* | *example / not computed* | *warm-up or 1–5* | *not measured* | *not run* | *unknown* | *not assessed* | *not assessed* |

## Isolation, reuse and limits

Before navigation install fail-closed method/resource/path/origin allowlists,
block service workers, explicitly block upstream WebSockets and guard every
redirect destination (or block redirects). Use only synthetic state; no
external HTTP, tracing or provider call. Unexpected attempted requests are
findings, including blocked requests, not a silently passing measurement.
Capture page errors, request failures and safe diagnostics. Keep contexts,
download directories and limiter state isolated; inspect the actual JSON,
PDF/ZIP bytes and durable data, not merely completion notifications.

At FE `0b9b975d1226ff4eeb71c1b98bd7aee8359d4b84`,
`tests/wp7.browser.test.mjs:81` reads the whole download stream, parses the
export, compares each session and configuration after a fresh restore;
`:107` asserts an interleaved atomic write does not mix snapshot versions.
`tests/wp7/browserHelpers.mjs` uses Vite **dev**, blocks other origins and
`/api/`, captures failures and uses a 7 s timeout, but does not explicitly
intercept WebSockets or prevent redirected requests. It is not a ready-made
benchmark isolation guarantee. `tests/m7_wp7/browser_journeys.mjs:44` uses
fresh contexts and explicit WebSocket blocking; its origin-only HTTP guard
does not supply the required method/path/redirect policy. At `:258` it
compares recovered exact durable candidates and dispatch counts.
`tests/m7_wp7/verify_integration.mjs:13` supplies a pinned backend and
platform-specific sandbox, fake backend and production preview; inspect
separately before adapting, since it also starts a dev proxy. These are
assertion-level reusable seams, not benchmark execution.

Follow [A0 sequential suite plan](m10-a0-execution-plan.md): `tests/run.mjs`
copies/removes shared schema/questionnaire directories, so do not overlap
suites or add their overlapping counts. No production test hooks, new
framework, dependency changes or live services are authorized by this plan.
Actual selectors, export UI, accepted renderer and workload feasibility are
future verification, not asserted to exist.
