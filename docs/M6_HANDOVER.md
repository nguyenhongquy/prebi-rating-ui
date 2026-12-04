# M6 handover — submitted for independent review

## Status and baselines

[M6 #14](https://github.com/nguyenhongquy/prebi-rating-ui/issues/14) and [WP7 #26](https://github.com/nguyenhongquy/prebi-rating-ui/issues/26) remain open. Stages A–D were accepted by the human developer; this Stage E documentation package is submitted for final independent review and human acceptance. It does not declare M6 complete or authorize a merge.

| Work package | Responsibility | Status and reference |
|---|---|---|
| WP1 | Research contracts, versioning and migration | Accepted/closed: [#21](https://github.com/nguyenhongquy/prebi-rating-ui/issues/21). |
| WP2 | Backend analytics API and operational controls | Accepted/closed: [backend #11](https://github.com/nguyenhongquy/prebi-g1-backend/issues/11). |
| WP3 | Browser-local annotation correction domain | Accepted/closed: [#22](https://github.com/nguyenhongquy/prebi-rating-ui/issues/22); see [WP3 report](../M6_WP3_IMPLEMENTATION.md) for the approved validation clarification. |
| WP4 | Individual and sequential batch generation | Accepted/closed: [#23](https://github.com/nguyenhongquy/prebi-rating-ui/issues/23); [WP4 report](M6_WP4_IMPLEMENTATION.md). |
| WP5 | Review and correction interface | Accepted/closed: [#24](https://github.com/nguyenhongquy/prebi-rating-ui/issues/24); [WP5 report](M6_WP5_IMPLEMENTATION.md). |
| WP6 | Retrospective evaluation and final decisions | Accepted/closed: [#25](https://github.com/nguyenhongquy/prebi-rating-ui/issues/25); [WP6 report](M6_WP6_IMPLEMENTATION.md). |
| WP7 | Integrated verification and acceptance | V01–V17 documented; [verification report](M6_WP7_VERIFICATION.md) submitted, independent acceptance pending. |

- Frontend executable application: accepted WP6 baseline `52870690977f0df8d46fcaf320aa1f74200b9f67`; Stage D tested frontend revision `1204b0e7888b3e5f8f20d705b3efff4d00aa4876` has the same application source, with WP7 test/documentation changes.
- Backend: accepted WP2 baseline `3ae646fc83242bbdc03c28679112d8751fff3ed6`; corrected and verified M6 runtime `5318316482c4861be4746ce28545746cc21eda65`. The latter is the Stage D generation provenance, not the schema-source commit.
- The accepted Stage D report commit `f6342812b1faf20493669148ff1d636d81a96542` is documentation, not the tested runtime. Exact test revisions and evidence are in the [verification report](M6_WP7_VERIFICATION.md#revisions-and-environment).
- Recommend acceptance within the verified local-first scope after independent review and explicit human acceptance. A merge decision and merge authorization remain separate.

## Supported local workflow

Prepare and pseudonymize reflections locally, verify extracted text, and import the prepared bundle into the G1.1 workspace. Grant explicit external-processing consent before individual generation or a sequential batch; pause/resume and failed/interrupted generation retry are explicit. Run the clean backend on loopback and use the supported same-origin frontend proxy (`PREBI_G1_BACKEND_URL`); credentials belong only to the backend and tracing remains disabled unless separately authorized. Do not expose the unauthenticated backend publicly.

Inspect the immutable original and apply annotation-only corrections in the browser. Review may include optional retrospective ratings or a general comment. Explicit confirmation or rejection is irreversible; postponement means remaining in review. Rejected analytics cannot initiate feedback generation.

## Research integrity and recovery

- Prepared text and original analytics remain unchanged; working analytics retain correction history, actor, timestamps and label attribution. New reviewed analytics reconstruct the prepared text exactly.
- Schema `source_commit` and `source_schema_version` identify the contract source; `generation_backend_commit` records the separately attested runtime revision. Historical unknown runtime provenance remains null. The supported local path relies on clean backend attestation, not independent authentication by a header-format check.
- IndexedDB, workspace Web Locks, request identity and revision guards protect local sessions. A failed persistence operation requires an explicit retry of the exact applied snapshot, not another generation or repeated research transition. Emergency export includes valid applied snapshots; unfinished drafts are excluded.
- Migration validates historical versions, preserves existing records and histories, and writes atomically under exclusive ownership. Valid historical text-corrected artifacts remain importable; incompatible working artifacts are read-only for new annotation corrections. Export initiation is not proof of a retained backup.

## M7 dependencies

M6 supplies stable prepared reflections, original and confirmed analytics, correction histories, versioned contracts, provenance and local persistence for subsequent feedback work. Confirmed analytics are the required source state; rejected or unconfirmed analytics are ineligible. Existing lifecycle rules preserve the analytics lock from the first feedback request and provenance across retries.

See [M6 #14](https://github.com/nguyenhongquy/prebi-rating-ui/issues/14) and the [backend M7 requirements draft, #9](https://github.com/nguyenhongquy/prebi-g1-backend/issues/9). M7 requirements and implementation are not represented here as accepted; the draft's approval and relevant M6 decisions remain prerequisites.

## Known limitations

- Verification is local-first and operational, not a scientific analytics-quality evaluation or a claim of representative latency, production reliability or remote-deployment readiness. The single Stage D frontend request returned HTTP 200 in 1,195.5 ms; the exact backend provider attempt count is unverified.
- Stage D used ASCII-only input; broader Unicode integrity was verified separately under V07. Credential isolation and disabled tracing were established partly by human confirmation.
- Accessibility verification was focused, not comprehensive. The existing production build chunk-size advisory remains. Lecturer API mode has mocked tests, not live-provider browser integration.
- Abrupt browser closure may lose unsaved changes; frontend cancellation or backend timeout does not prove provider termination. Docker/packaged runtime provenance and remote access control are outside the verified local workflow.
- WP3's duplicated semantic validation is an accepted nonblocking maintainability limitation; do not silently tighten historical import compatibility. See [WP3 report](../M6_WP3_IMPLEMENTATION.md) and [verification limitations](M6_WP7_VERIFICATION.md#limitations-and-remaining-blockers).

No real research data were used. No new provider request, regression rerun, issue closure, merge or M7 implementation is part of this documentation submission.
