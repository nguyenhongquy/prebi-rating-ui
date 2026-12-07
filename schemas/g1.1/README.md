# G1.1 contract artifacts

The feedback-generation 1.0.0 and 1.1.0 schemas and fixture files are copied unchanged from `nguyenhongquy/prebi-g1-backend` at commit `52b9a55704a9f9219ab262f99f92012093c9d80f`:

- `src/reflection_assessment_feedback/resources/schemas/feedback-generation/`
- `src/reflection_assessment_feedback/resources/fixtures/feedback-generation/`

ResearchSession and WorkspaceExport schemas are frontend-owned contracts, not backend-deployed schemas. Versions 1.0.0, 1.1.0, and 1.2.0 remain available for validation; 1.3.0 adds optional paired-research review data and selected-feedback references while preserving the M7 paired-generation container. `feedback.review` records the M8 protocol/version, blinded `display_order` and assignment time, `paired_evaluation`, immutable candidate `selection`, and one typed `selected_review` trajectory. Editing and final-review records remain gated until the selected-original baseline resolves; assessment and feedback outcomes may be persisted independently, while terminal decisions require both outcomes and an exact decision event. Modern questionnaire and decision references identify `{type, condition, generation_run_id, revision}`; revision 0 is the selected original and later revisions are complete editable-content snapshots. The frontend migrates exports sequentially through these versions and preserves historical evaluation references without rewriting them. The synthetic `examples/example-research-session-1.2.0.json` is preserved from the same backend commit's `docs/design/fixtures/m7/` as a historical single-generation example. It is not a paired example or evidence of a deployed 1.2.0 backend contract.

The WP2 domain in `src/researchContracts.ts` resolves selected originals, R0 projections, drafts, checkpoints and component comparisons without modifying stored data. Draft updates do not create research events; meaningful checkpoints create one full snapshot and revision event and invalidate active outcomes. Component resets preserve the other draft component. Use `field_blur` for generic reorder or category-move checkpoints. The 500-checkpoint and 10,000-event limits are enforced without truncation.

The pure `projectStudentFeedback` helper in `src/studentFeedbackProjection.ts` emits only ordered qualitative category identifiers and exact message strings. It does not establish approval or export eligibility; future renderers must render those strings safely as text.

WP4 finalization uses the existing review coordinator to persist a prepared checkpoint and commit one terminal decision from an exact durable predecessor. `previewSelectedStudentContent` and `resolveApprovedStudentContent` are structural selectors, not evidence of persistence. Use the coordinator's `previewFinalization` and `approvedStudentContent` methods when durable state and current authorization are required; emergency exports alone are not approval receipts.

The approved-content selector resolves the latest selected checkpoint only after modern terminal validation has bound the approved decision to that exact checkpoint (WP4-N01); it must not be used as a fallback for an invalid decision reference.
