# PReBi User Documentation Strategy

## Purpose and scope

This concept defines a lightweight way to author, review, and locally publish
task-oriented PReBi user documentation. Gate B accepted MyST / Jupyter Book 2,
Markdown, and reviewed screenshots for subsequent documentation work. The
current proof of concept covers one synthetic legacy lecturer demo only. It
does not establish a complete user manual, a supported G1.1 workflow, lecturer
release readiness, or a public documentation site.

## Authoritative content and languages

- Markdown files in Git are the authoritative documentation source.
- Reviewed screenshots are committed in Git alongside the Markdown that
  explains them; they are illustrative and do not replace accessible text.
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

Guide content is versioned independently from application releases. Each guide
release must record the compatible application release(s) it describes; do
not imply compatibility with a newer workflow without review.

## Publishing approach

Use Jupyter Book 2 through the MyST Markdown CLI. It renders Markdown to a
searchable, navigable static HTML book and supports a local preview without
changing the product application. Keep tool versions isolated and pinned in
`docs/user-guide/package.json` and its lock file. The initial output is local
only; public hosting, CI publishing, PDF generation, video tutorials, and
contextual in-app help are deferred pending separate human authorization.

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

The existing lecturer chapter is explicitly a synthetic legacy-demo
walkthrough, not G1.1 pilot instructions. Human reviewers validate
workflow-specific instructions, screenshots, and research-sensitive content
against the compatible application release and approved protocols before
publication or use.

## Acceptance before expansion

Before adding chapters or considering publication, human reviewers should
confirm:

1. The chapter accurately represents the supported workflow and target users.
2. The local site and screenshot workflow are reproducible on a fresh checkout.
3. Images remain readable and useful across expected display sizes.
4. Maintenance effort is proportionate to the value of the documentation.
5. Repository ownership, independent guide versioning and application
   compatibility, accessibility review, and any future publication target are
   agreed.

The accepted comparative evidence and implementation details are recorded in
[`user-guide-poc-assessment.md`](./user-guide-poc-assessment.md).
