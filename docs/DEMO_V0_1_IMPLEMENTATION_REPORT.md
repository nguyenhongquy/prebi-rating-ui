# PReBi Demo v0.1: incomplete implementation report

## Status

Not ready for Gate B or publication. This is a fail-closed foundation, not the
lecturer demo requested in issue #60.

- Approved baseline: `8b154421f6c2cb125b31189c4b87a20a046c8b96`.
- Branch: `demo-v0.1`.
- Foundation commit: `ceba5f679afe426fa81835c38e6a6de902fe1a24`.
- The baseline working tree was clean. The existing Pages workflow was not changed.
- A demo-only exception for the synthetic provenance sentinel was authorized in
  the implementation session, but has **not** been implemented. Production
  research contracts remain unchanged.

The foundation provides a separate demo build and entry point, currently an
unavailable message; it does not expose a workflow. It also selects separate
IndexedDB and Web Lock names when the workspace modules are compiled in demo
mode. Those workspace modules are not yet connected to the demo entry.

Changed files: [`.gitignore`](../.gitignore), [`package.json`](../package.json),
[`vite.config.ts`](../vite.config.ts), [`demoEntry.tsx`](../src/demoEntry.tsx),
[`demoMode.ts`](../src/demoMode.ts), [`localSessions.ts`](../src/localSessions.ts),
[`g11Workspace.ts`](../src/g11Workspace.ts),
[`preparationPersistence.ts`](../src/preparationPersistence.ts),
[`demoFoundation.test.mjs`](../tests/demoFoundation.test.mjs), and
[`run.mjs`](../tests/run.mjs).

## Verification

- `npm test`: 535 passed, 0 failed.
- `node tests/run.mjs --demo-foundation`: 1 passed, 0 failed. This tests database
  and lock name selection with mocks, not actual workspace operations.
- `npm run build -- --outDir /Users/quynguyen/.copilot/session-state/89352da0-4418-4024-a8fd-1966adbf2f45/files/standard-build-final`:
  passed; the standard build retained its large-chunk advisory.
- `npm run build:demo -- --outDir /Users/quynguyen/.copilot/session-state/89352da0-4418-4024-a8fd-1966adbf2f45/files/demo-build-final`:
  passed.
- A production build of the placeholder was served locally under a subpath.
  Browser navigation and reload with `workflow=g1.1&source=api` loaded only the
  HTML, JavaScript, CSS, and local font assets; no API request was observed.
  The placeholder did not open a database. This is not a network audit of the
  requested, as-yet-unimplemented workflow.

## Acceptance criteria

| Criterion | Status | Evidence or gap |
| --- | --- | --- |
| AC01 | Passed | Both production build commands succeeded; demo is a placeholder. |
| AC02 | Passed | 535 regression tests passed. |
| AC03 | Blocked | Placeholder subpath, assets, and reload checked; real workflow absent. |
| AC04 | Failed | One-click workspace initialization is not implemented. |
| AC05 | Failed | Synthetic analytics and paired feedback adapters are not implemented. |
| AC06 | Failed | The demo lecturer workflow is not connected. |
| AC07 | Blocked | Placeholder traffic checked; complete workflow traffic cannot yet be tested. |
| AC08 | Blocked | URL manipulation checked against placeholder only, not the intended workflow. |
| AC09 | Blocked | Namespaces tested with mocks; initialization, reset and restoration do not exist. |
| AC10 | Blocked | Persistence recovery and multiple-tab behavior in the demo cannot yet be tested. |
| AC11 | Failed | Demo export marking, safe import and backup restoration are not implemented. |
| AC12 | Not executed | Fixtures and all copied public build assets have not been audited. |
| AC13 | Blocked | Dependency audit, CSP, institutional approval, feedback channel and legal/privacy information remain unresolved. |
| AC14 | Not executed | Placeholder only; no focused keyboard or desktop/mobile workflow verification. |
| AC15 | Failed | Release manifest, publication procedure and rollback are not documented. |

## Remaining work and deviations

Implement and validate FR02–FR10, including bundled synthetic examples,
simulation through existing coordinators and validators, the authorized
demo-only provenance policy, safe preparation, initialization, recovery, reset,
exports and restoration. Review all copied assets and production network
traffic, evaluate CSP compatibility, run the dependency audit and complete
accessibility and responsive checks. The demo build currently copies the normal
`public/` assets; their inclusion must not be interpreted as a publication audit.

An institutionally approved feedback destination, branding/publication
authorization, privacy/legal information and any security dispositions require
the responsible human decision. No external feedback destination was chosen.
No push, deployment, issue modification or publication was performed.
