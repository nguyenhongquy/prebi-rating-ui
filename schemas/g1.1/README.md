# G1.1 contract artifacts

The feedback-generation 1.0.0 and 1.1.0 schemas and fixture files are copied unchanged from `nguyenhongquy/prebi-g1-backend` at commit `52b9a55704a9f9219ab262f99f92012093c9d80f`:

- `src/reflection_assessment_feedback/resources/schemas/feedback-generation/`
- `src/reflection_assessment_feedback/resources/fixtures/feedback-generation/`

ResearchSession and WorkspaceExport schemas are frontend-owned contracts, not backend-deployed schemas. Versions 1.0.0, 1.1.0, and 1.2.0 remain available for validation; 1.3.0 adds optional paired-research review data and selected-feedback references while preserving the M7 paired-generation container. `feedback.review` records the M8 protocol/version, blinded `display_order` and assignment time, `paired_evaluation`, immutable candidate `selection`, and one typed `selected_review` trajectory. Modern questionnaire and decision references identify `{type, condition, generation_run_id, revision}`; revision 0 is the selected original and later revisions are complete editable-content snapshots. The frontend migrates exports sequentially through these versions and preserves historical evaluation references without rewriting them. The synthetic `examples/example-research-session-1.2.0.json` is preserved from the same backend commit's `docs/design/fixtures/m7/` as a historical single-generation example. It is not a paired example or evidence of a deployed 1.2.0 backend contract.
