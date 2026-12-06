# G1.1 feedback compatibility fixtures

`request.json` and `artifact.json` are reusable, synthetic WP5 contract examples.
The tests load both files and validate them with the production request,
artifact, analytics-eligibility, output, and evidence-reference validators.

The request contains exact leading whitespace, a newline, non-ASCII text, an
emoji, a decomposed combining character, uncertain scope and confidence, and
boundary uncertainty. Its analytics and generation output are synthetic.
`artifact.json` is not evidence of provider execution: the run ID and timestamp
are fixed, the model and generation parameters identify fixture mode, and the
all-zero backend commit is an explicit synthetic sentinel. The fixture's prompt
and rubric resource hashes are actual hashes of the approved checked-in
resources. Its rendered-prompt hash is computed by the production renderer from
`request.json`.

Invalid cases are deterministic mutations of these two valid base examples;
there is no separate fixture file for each failure:

| Case | Mutation | Production validation expected |
|---|---|---|
| F04 | Replace an evidence ID with an unknown ID, or duplicate an ID in one evidence list. | `validate_feedback_output` rejects the reference list. |
| F05 | Use an unsupported score or remove the required intermediate-score explanation. | `DocumentGenerationOutput.model_validate` rejects the score/explanation. |
| F06 | Blank a required justification or empty every qualitative feedback group. | `validate_feedback_output` rejects the content. |
| F07 | Change analytics state to original, working, or text-corrected. | `prepare_g11_feedback_request` rejects the ineligible analytics. |
| F08 | Change the artifact schema version or corrupt a provenance field. | `FeedbackGenerationArtifact.model_validate` rejects the artifact. |

F01–F03 are the two valid base fixtures. The focused fixture tests also verify
the production-rendered prompt hash and actual prompt/rubric resource hashes,
then exercise each invalid mutation without any provider call.
