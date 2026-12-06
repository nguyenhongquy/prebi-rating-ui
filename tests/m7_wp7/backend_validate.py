from __future__ import annotations

import json
import sys
from typing import Any

from pydantic import ValidationError

from prebi_g1.feedback_models import (
    FeedbackGenerationArtifact,
    FeedbackGenerationArtifactV11,
    FeedbackGenerationRequest,
    FeedbackGenerationRequestV2,
)
from reflection_assessment_feedback.analytics_adapter import prepare_feedback_request
from reflection_assessment_feedback.generator import validate_feedback_output
from reflection_assessment_feedback.models import DocumentGenerationOutput
from reflection_assessment_feedback.rubric_registry import resolve_rubric


def validate_case(case: dict[str, Any]) -> None:
    version = case["version"]
    if version == "1.0.0":
        request = FeedbackGenerationRequest.model_validate(case["request"])
        generation_request = prepare_feedback_request(
            request.confirmed_analytics,
            resolve_rubric("unterrichtsreflexion-expert", "1.3.0"),
            "G1.1",
        )
        artifact = FeedbackGenerationArtifact.model_validate(case["artifact"])
    else:
        request = FeedbackGenerationRequestV2.model_validate(case["request"])
        generation_request = prepare_feedback_request(
            request.confirmed_analytics,
            resolve_rubric("unterrichtsreflexion-expert", "1.3.0"),
            request.condition,
        )
        artifact = FeedbackGenerationArtifactV11.model_validate(case["artifact"])
        if artifact.provenance.condition != request.condition:
            raise ValueError("Artifact condition mismatch.")

    if artifact.document_id != request.confirmed_analytics.document_id:
        raise ValueError("Artifact document mismatch.")
    if artifact.confirmed_analytics_reference != request.confirmed_analytics_reference:
        raise ValueError("Artifact source reference mismatch.")
    output = DocumentGenerationOutput.model_validate(
        artifact.output.model_dump(mode="python")
    )
    validate_feedback_output(generation_request, output)


def main() -> None:
    cases = json.load(sys.stdin)
    results = []
    for case in cases:
        try:
            validate_case(case)
            results.append(True)
        except (ValidationError, ValueError, KeyError, TypeError):
            results.append(False)
    print(json.dumps(results))


if __name__ == "__main__":
    main()
