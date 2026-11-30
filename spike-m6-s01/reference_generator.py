#!/usr/bin/env python3
"""Generate synthetic analytics references by executing the backend models and corrections."""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path


SPIKE_DIR = Path(__file__).resolve().parent
FRONTEND_ROOT = SPIKE_DIR.parent
DEFAULT_BACKEND_ROOT = FRONTEND_ROOT.parent / "prebi-g1-backend"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--backend-root", type=Path, default=DEFAULT_BACKEND_ROOT)
    parser.add_argument("--output-dir", type=Path, default=SPIKE_DIR)
    args = parser.parse_args()

    backend_root = args.backend_root.resolve()
    sys.path.insert(0, str(backend_root / "src"))

    from prebi_g1.analytics_models import (  # noqa: PLC0415
        LLMSegmentationOutput,
        ProcessLabel,
        SegmentClassification,
        ReflectionAnalytics,
    )
    from prebi_g1.analytics_service import (  # noqa: PLC0415
        correct_text,
        create_original_analytics,
        merge_segments,
        split_segment,
        transition_to_confirmed,
        transition_to_working,
        update_classification,
    )

    document_text = "😀 e\u0301 text"
    llm_output = LLMSegmentationOutput.model_validate(
        {
            "segments": [
                {
                    "text": "😀 e\u0301",
                    "scope": "uncertain",
                    "scope_explanation": "Relevance is unclear.",
                    "boundary_uncertainty": "The boundary is unclear.",
                    "process_labels": [
                        {"label": "SW", "uncertainty": "Limited evidence."},
                        {"label": "UA"},
                    ],
                },
                {"text": " text", "scope": "in_scope", "process_labels": []},
            ]
        }
    )
    original = create_original_analytics(
        "550e8400-e29b-41d4-a716-446655440001",
        document_text,
        llm_output,
        codebook_version="0.2.0",
        prompt_version="1.1.0",
        model_identifier="synthetic-test-model",
    )
    working = transition_to_working(original)

    # This sequence is mirrored exactly by run-tests.mjs.
    working = correct_text(
        working,
        "s1",
        "Corrected 😀 e\u0301 ",
        actor="lecturer",
        rationale="synthetic text correction",
    )
    second_segment_classification = SegmentClassification(
        scope="out_of_scope",
        scope_confidence="confirmed",
        process_labels=[],
    )
    working = update_classification(
        working,
        "s2",
        second_segment_classification,
        actor="lecturer",
        rationale="synthetic classification correction",
    )

    left_classification = SegmentClassification(
        scope="in_scope",
        scope_confidence="confirmed",
        process_labels=[
            ProcessLabel(label="HA", source="lecturer", confidence="confirmed")
        ],
    )
    right_classification = SegmentClassification(
        scope="uncertain",
        scope_confidence="uncertain",
        scope_explanation="Unclear process evidence.",
        boundary_uncertainty="Boundary needs review.",
        process_labels=[],
    )
    working = split_segment(
        working,
        "s1",
        10,
        left_classification,
        right_classification,
        actor="lecturer",
        rationale="synthetic split",
    )
    working = update_classification(
        working,
        "s1",
        left_classification,
        actor="lecturer",
        rationale="synthetic left classification",
    )
    working = update_classification(
        working,
        "s3",
        right_classification,
        actor="lecturer",
        rationale="synthetic right classification",
    )
    merged_classification = SegmentClassification(
        scope="in_scope",
        scope_confidence="confirmed",
        process_labels=[],
    )
    working = merge_segments(
        working,
        "s1",
        "s3",
        merged_classification,
        actor="lecturer",
        rationale="synthetic merge",
    )
    confirmed = transition_to_confirmed(working)

    artifacts = {
        "reference-original.json": original,
        "reference-working.json": working,
        "reference-confirmed.json": confirmed,
    }
    args.output_dir.mkdir(parents=True, exist_ok=True)
    for filename, artifact in artifacts.items():
        validated = ReflectionAnalytics.model_validate(artifact.model_dump())
        (args.output_dir / filename).write_text(
            json.dumps(validated.model_dump(mode="json"), ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )

    backend_commit = subprocess.run(
        ["git", "-C", str(backend_root), "rev-parse", "HEAD"],
        check=True,
        capture_output=True,
        text=True,
    ).stdout.strip()
    (args.output_dir / "backend-source.txt").write_text(
        f"backend_commit={backend_commit}\n",
        encoding="utf-8",
    )
    print(f"Generated and Pydantic-validated {len(artifacts)} artifacts.")
    print(f"Backend source commit: {backend_commit}")
    print(f"Unicode offsets: {original.segments[0].char_offset_end} code points in first segment.")


if __name__ == "__main__":
    main()
