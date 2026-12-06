# Paired feedback synthetic fixtures

`g1-request.json` and `g11-request.json` use the same synthetic locked
analytics snapshot and reference. Their corresponding artifacts have fixed,
distinct run IDs and a synthetic all-zero backend commit sentinel; neither
records a provider call. The output and request derive from the unchanged
v1.0.0 synthetic fixtures. The prompt and rubric hashes are the actual
checked-in resource hashes, and each rendered-prompt hash is computed by the
production renderer for its condition.

`tests/test_feedback_fixtures.py` validates both requests, artifacts, output
and references and exercises invalid mutations: unsupported condition, extra
or missing request fields, unsupported schema, invalid provenance or scores,
and unknown evidence. JSON Schema alone does not express every semantic
validator; consumers must also check source relationships and evidence.
