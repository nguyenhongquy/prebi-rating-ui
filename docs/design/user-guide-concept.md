# PReBi User Documentation Strategy

## Purpose and scope

This concept defines a lightweight way to author, review, and locally publish
task-oriented PReBi user documentation. The current proof of concept covers one
stable, synthetic lecturer workflow only. It does not establish a complete
user manual, a supported production workflow, or a public documentation site.

## Authoritative content and languages

- Markdown files in Git are the authoritative documentation source.
- The target users are lecturers; operational instructions should therefore be
  written in German. Technical assessments and repository decisions may be
  written in English for the development team.
- Chapters should explain one user task at a time, link steps to visible UI
  labels, and state limits and data-handling implications where users need
  them.
- Product and research claims must be checked against the implemented UI,
  domain behavior, and approved protocols. AI assistance may support drafting
  but does not replace that review.

## Repository organization

Keep audience-facing chapters under `docs/user-guide/` and technical strategy,
feasibility, and decision records under `docs/design/`. The documentation
toolchain and generated site remain separate from the frontend application
dependencies and production build. Generated site output, caches, and
installed browser binaries are not committed; reviewed screenshots referenced
by the chapter are committed with their Markdown source.

## Publishing candidate

Use Jupyter Book 2 through the MyST Markdown CLI as the initial publishing
candidate. It renders Markdown to a navigable HTML book and supports a local
preview without changing the product application. Keep the tool versions
isolated and pinned in `docs/user-guide/package.json` and its lock file.

The proof of concept is local-only. Do not add a publishing workflow, CI
integration, or public deployment without a separate human decision.

## Screenshot policy

Use Playwright only for a small number of stable, representative workflows
where screenshots materially improve instruction clarity. The script should
use synthetic fixtures, an isolated browser context, and deterministic setup
where practical. Review generated screenshots for readability and consistency
with the live application before accepting them. Treat screenshots as derived
assets: regenerate and inspect them when relevant UI or workflow changes land.

Do not automate every page or use screenshots as a substitute for accessible,
searchable text instructions.

## Data and safety

Technical examples and captured images must use synthetic data only. Do not
include student records, credentials, provider output, or other sensitive
material. Documentation must distinguish simulations from real backend
behavior and explain when local browser storage, exports, or external
processing are involved.

## Acceptance before expansion

Before adopting this as permanent infrastructure, human reviewers should
confirm:

1. The chapter accurately represents the supported workflow and target users.
2. The local site and screenshot workflow are reproducible on a fresh checkout.
3. Images remain readable and useful across expected display sizes.
4. Maintenance effort is proportionate to the value of the documentation.
5. Repository ownership, versioning, accessibility review, and any future
   publication target are agreed.

The associated implementation evidence and recommendation are recorded in
[`user-guide-poc-assessment.md`](./user-guide-poc-assessment.md).
