# WP6 synthetic interaction tests

Run `npm run test:wp6-browser` using the existing WP7 browser tooling:
Playwright 1.65.1 and its Chromium browser must be available under
`docs/user-guide/node_modules`, as in `tests/m7_wp7/verify_integration.mjs`.
The command does not install dependencies or call a backend.

The test runner compiles the existing domain fixtures and starts an ephemeral,
loopback-only Vite server. Each test opens a fresh browser context with a
synthetic selected session. The React review workbench uses the real workflow
coordinator and workspace with a cloned in-memory storage adapter. The adapter
can delay or fail the next session write, exposes the attempted candidate and
provides independent reads of stored snapshots. Tests interact through visible
controls and assert stored state; external requests are blocked.
Delay-and-fail injection also verifies that a pending tab intent remains blocked
until exact recovery and checkpointing succeed, including a failed retry.
Cross-component reset coverage exercises the assessment reset from the feedback
editor while feedback input is changed during the pending reset.
Rubric interaction tests check the bundled source digest, exact anchors and
scoring rules, pre-baseline nondisclosure, provenance mismatches and explicit
handling of failed and mismatched digest operations.

The component harness uses an in-memory adapter and stand-in navigation and
export callbacks. Separate parent-workbench tests seed synthetic IndexedDB
sessions, exercise session and task switching, terminal navigation, import
and restore file chooser initiation, route changes, and normal and emergency
downloads. They do not establish comprehensive real IndexedDB failure,
cross-tab locking, or external backup behavior; these remain WP7 concerns.
