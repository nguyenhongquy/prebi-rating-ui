#!/usr/bin/env python3
"""Execute analytics_service correction functions and capture their full JSON results."""

from __future__ import annotations

import json
import os
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


BACKEND_COMMIT = "3ae646fc83242bbdc03c28679112d8751fff3ed6"
FIXED_TIMESTAMP = "2026-12-01T10:00:00Z"
BACKEND_ROOT = Path(
    os.environ.get(
        "PREBI_BACKEND_ROOT",
        str(Path(__file__).resolve().parents[2] / "prebi-g1-backend"),
    )
).resolve()
BACKEND_SRC = BACKEND_ROOT / "src"
OUTPUT = Path(__file__).resolve().parent / "python_reference_outputs.json"

actual_commit = subprocess.check_output(
    ["git", "-C", str(BACKEND_ROOT), "rev-parse", "HEAD"], text=True
).strip()
if actual_commit != BACKEND_COMMIT:
    raise SystemExit(
        f"Expected backend {BACKEND_COMMIT}, found {actual_commit}; "
        "use an isolated checkout of the required commit."
    )
sys.dont_write_bytecode = True
sys.path.insert(0, str(BACKEND_SRC))

from prebi_g1 import analytics_service
from prebi_g1.analytics_models import (
    AnalyticsMetadata,
    ProcessLabel,
    ReflectionAnalytics,
    SegmentAnalytics,
    SegmentClassification,
)


class FixedDatetime(datetime):
    @classmethod
    def now(cls, tz: Any = None) -> datetime:
        return datetime.fromisoformat(FIXED_TIMESTAMP.replace("Z", "+00:00")).astimezone(tz or timezone.utc)


analytics_service.datetime = FixedDatetime


def dump(value: Any) -> Any:
    if hasattr(value, "model_dump"):
        return value.model_dump(mode="json")
    return value


def base_artifact() -> ReflectionAnalytics:
    texts = [
        "This is a reflection text ",
        "with multiple segments ",
        "for testing purpose.",
    ]
    labels = [
        (ProcessLabel(label="SW", source="llm", confidence="confirmed"),),
        (
            ProcessLabel(
                label="UA",
                source="llm",
                confidence="uncertain",
                explanation="Needs review",
            ),
        ),
        (),
    ]
    segments: list[SegmentAnalytics] = []
    cursor = 0
    for order, (text, process_labels) in enumerate(zip(texts, labels)):
        end = cursor + len(text)
        if order == 2:
            scope = "uncertain"
            scope_confidence = "uncertain"
            scope_explanation = "Unclear classification"
            boundary_uncertainty = "Last segment boundary unclear"
        elif order == 1:
            scope = "in_scope"
            scope_confidence = "uncertain"
            scope_explanation = "Unclear boundaries"
            boundary_uncertainty = None
        else:
            scope = "in_scope"
            scope_confidence = "confirmed"
            scope_explanation = None
            boundary_uncertainty = None
        segments.append(
            SegmentAnalytics(
                segment_id=f"s{order + 1}",
                text=text,
                char_offset_start=cursor,
                char_offset_end=end,
                order=order,
                scope=scope,
                scope_confidence=scope_confidence,
                scope_explanation=scope_explanation,
                boundary_uncertainty=boundary_uncertainty,
                process_labels=process_labels,
                edit_history=(),
            )
        )
        cursor = end
    document_text = "".join(texts)
    return ReflectionAnalytics(
        document_id="synthetic-wp3-reference",
        original_text=document_text,
        document_text=document_text,
        segments=tuple(segments),
        state="original",
        metadata=AnalyticsMetadata(
            schema_version="1.0.0",
            codebook_version="0.2.0",
            prompt_version="1.1.0",
            model_identifier="synthetic-reference",
            analysis_timestamp=FIXED_TIMESTAMP,
        ),
        next_segment_number=4,
    )


def classification(segment: SegmentAnalytics) -> SegmentClassification:
    return SegmentClassification(
        scope=segment.scope,
        scope_confidence=segment.scope_confidence,
        scope_explanation=segment.scope_explanation,
        boundary_uncertainty=segment.boundary_uncertainty,
        process_labels=segment.process_labels,
    )


def capture(
    name: str,
    function: str,
    artifact: ReflectionAnalytics,
    parameters: dict[str, Any],
    execute: Any,
) -> dict[str, Any]:
    result = execute()
    return {
        "name": name,
        "function": function,
        "input": {"artifact": dump(artifact)},
        "parameters": parameters,
        "output": dump(result),
    }


def main() -> None:
    original = base_artifact()
    working = analytics_service.transition_to_working(original)
    actor = "synthetic-wp3-test"
    rationale = "synthetic parity fixture"

    cases = [
        capture(
            "transition_to_working",
            "transition_to_working",
            original,
            {},
            lambda: analytics_service.transition_to_working(original),
        ),
        capture(
            "noop_classification",
            "update_classification",
            working,
            {
                "segment_id": "s1",
                "classification": dump(classification(working.segments[0])),
                "actor": actor,
                "rationale": "semantic no-op",
            },
            lambda: analytics_service.update_classification(
                working,
                "s1",
                classification(working.segments[0]),
                actor=actor,
                rationale="semantic no-op",
            ),
        ),
    ]

    added_classification = SegmentClassification(
        scope="in_scope",
        scope_confidence="confirmed",
        scope_explanation=None,
        boundary_uncertainty=None,
        process_labels=(
            working.segments[0].process_labels[0],
            ProcessLabel(label="HA", source="lecturer", confidence="confirmed"),
        ),
    )
    cases.append(
        capture(
            "label_addition",
            "update_classification",
            working,
            {
                "segment_id": "s1",
                "classification": dump(added_classification),
                "actor": actor,
                "rationale": rationale,
            },
            lambda: analytics_service.update_classification(
                working, "s1", added_classification, actor=actor, rationale=rationale
            ),
        )
    )

    confidence_classification = SegmentClassification(
        scope="in_scope",
        scope_confidence="confirmed",
        scope_explanation=None,
        boundary_uncertainty=None,
        process_labels=(
            ProcessLabel(
                label="SW",
                source="llm",
                confidence="uncertain",
                explanation="Synthetic confidence change",
            ),
        ),
    )
    cases.append(
        capture(
            "confidence_change",
            "update_classification",
            working,
            {
                "segment_id": "s1",
                "classification": dump(confidence_classification),
                "actor": actor,
                "rationale": rationale,
            },
            lambda: analytics_service.update_classification(
                working, "s1", confidence_classification, actor=actor, rationale=rationale
            ),
        )
    )

    first_split = SegmentClassification(
        scope=working.segments[0].scope,
        scope_confidence=working.segments[0].scope_confidence,
        scope_explanation=working.segments[0].scope_explanation,
        boundary_uncertainty=working.segments[0].boundary_uncertainty,
        process_labels=tuple(
            ProcessLabel(
                label=label.label,
                source="lecturer",
                confidence=label.confidence,
                explanation=label.explanation,
            )
            for label in working.segments[0].process_labels
        ),
    )
    second_split = SegmentClassification(
        scope="in_scope",
        scope_confidence="confirmed",
        scope_explanation=None,
        boundary_uncertainty=None,
        process_labels=(),
    )
    cases.append(
        capture(
            "split_segment",
            "split_segment",
            working,
            {
                "segment_id": "s1",
                "position": 13,
                "first": dump(first_split),
                "second": dump(second_split),
                "actor": actor,
                "rationale": rationale,
            },
            lambda: analytics_service.split_segment(
                working,
                "s1",
                13,
                first_split,
                second_split,
                actor=actor,
                rationale=rationale,
            ),
        )
    )

    merge_classification = SegmentClassification(
        scope="in_scope",
        scope_confidence="confirmed",
        scope_explanation=None,
        boundary_uncertainty=None,
        process_labels=(
            ProcessLabel(label="SW", source="lecturer", confidence="confirmed"),
        ),
    )
    cases.append(
        capture(
            "merge_segments",
            "merge_segments",
            working,
            {
                "first_id": "s1",
                "second_id": "s2",
                "classification": dump(merge_classification),
                "actor": actor,
                "rationale": rationale,
            },
            lambda: analytics_service.merge_segments(
                working,
                "s1",
                "s2",
                merge_classification,
                actor=actor,
                rationale=rationale,
            ),
        )
    )

    fixture = {
        "metadata": {
            "backend_commit": actual_commit,
            "python_version": sys.version.split()[0],
            "operation_timestamp": FIXED_TIMESTAMP,
            "functions_executed": [
                "prebi_g1.analytics_service.transition_to_working",
                "prebi_g1.analytics_service.update_classification",
                "prebi_g1.analytics_service.split_segment",
                "prebi_g1.analytics_service.merge_segments",
            ],
        },
        "test_cases": cases,
    }
    OUTPUT.write_text(json.dumps(fixture, indent=2, ensure_ascii=False) + "\n")
    print(f"Backend revision: {actual_commit}")
    print(f"Executed Python cases: {len(cases)}")
    for case in cases:
        print(f"  {case['function']}: {case['name']}")
    print(f"Full input/parameter/output fixtures written: {OUTPUT}")


if __name__ == "__main__":
    main()
