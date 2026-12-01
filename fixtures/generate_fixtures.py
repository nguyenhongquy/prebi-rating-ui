#!/usr/bin/env python3
"""
Generate reference fixtures for WP3 analytics corrections.

This script creates synthetic test cases covering various correction scenarios
and captures the expected behavior for parity testing against the TypeScript
implementation.

Synthetic cases include:
- No-op classification (unchanged)
- Confidence/explanation changes only (should reattribute to lecturer)
- Label additions (should be lecturer)
- Label removals (preserve attribution in history)
- Scope changes
- Process labels permutations
- Text corrections
- Split/merge operations

Usage:
  python fixtures/generate_fixtures.py

Output:
  fixtures/analytics-corrections.json

The fixtures are generated using the backend analytics_models for validation,
ensuring that all test cases conform to the ReflectionAnalytics contract.
"""

import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

# Add backend to path for imports
backend_path = Path(__file__).parent.parent.parent / "prebi-g1-backend" / "src"
sys.path.insert(0, str(backend_path))

from prebi_g1.analytics_models import (
    ProcessLabel,
    SegmentClassification,
    ReflectionAnalytics,
    SegmentAnalytics,
    SegmentEdit,
    SegmentSnapshot,
    AnalyticsMetadata,
)


def create_base_analytics(
    document_id: str = "doc_001",
    original_text: str = "The quick brown fox jumps over the lazy dog.",
    segments_data: list[dict[str, Any]] | None = None,
) -> ReflectionAnalytics:
    """Create a base ReflectionAnalytics artifact."""
    if segments_data is None:
        segments_data = []

    segments: list[SegmentAnalytics] = []
    offset = 0
    
    for idx, seg_data in enumerate(segments_data, 1):
        text = seg_data["text"]
        end_offset = offset + len(text)
        
        # Parse classification data
        scope = seg_data.get("scope", "in_scope")
        scope_confidence = seg_data.get("scope_confidence", "confirmed")
        process_labels_data = seg_data.get("process_labels", [])
        
        # Convert to ProcessLabel objects
        process_labels = tuple(
            ProcessLabel(
                label=pl["label"],
                source=pl.get("source", "llm"),
                confidence=pl.get("confidence", "confirmed"),
                explanation=pl.get("explanation"),
            )
            for pl in process_labels_data
        )
        
        # Create segment
        segment = SegmentAnalytics(
            segment_id=f"s{idx}",
            text=text,
            char_offset_start=offset,
            char_offset_end=end_offset,
            order=idx - 1,
            scope=scope,
            scope_confidence=scope_confidence,
            scope_explanation=seg_data.get("scope_explanation"),
            boundary_uncertainty=seg_data.get("boundary_uncertainty"),
            process_labels=process_labels,
            edit_history=[],
        )
        segments.append(segment)
        offset = end_offset
    
    metadata = AnalyticsMetadata(
        schema_version="1.0.0",
        codebook_version="0.2.0",
        prompt_version="1.0",
        model_identifier="claude-opus",
        analysis_timestamp="2026-12-01T10:00:00Z",
    )
    
    return ReflectionAnalytics(
        document_id=document_id,
        original_text=original_text,
        document_text=original_text,
        segments=segments,
        state="original",
        metadata=metadata,
        next_segment_number=len(segments_data) + 1,
    )


def test_case_noop_classification() -> dict[str, Any]:
    """
    No-op classification: Applying same classification should be detected as no-op.
    """
    original = create_base_analytics(
        original_text="The quick brown fox",
        segments_data=[
            {
                "text": "The quick brown fox",
                "scope": "in_scope",
                "scope_confidence": "confirmed",
                "process_labels": [
                    {"label": "SW", "source": "llm", "confidence": "confirmed"}
                ],
            }
        ]
    )
    
    # Apply same classification (no-op)
    updated = json.loads(original.model_dump_json())
    
    return {
        "name": "noop_classification",
        "description": "Applying identical classification should not change artifact or increment revision",
        "input": {
            "original_artifact": json.loads(original.model_dump_json()),
            "operation": "apply_classification",
            "segment_index": 0,
            "new_classification": {
                "scope": "in_scope",
                "scope_confidence": "confirmed",
                "scope_explanation": None,
                "boundary_uncertainty": None,
                "process_labels": [
                    {"label": "SW", "source": "llm", "confidence": "confirmed", "explanation": None}
                ],
            },
        },
        "expected_output": {
            "changed": False,
            "revision_incremented": False,
            "timestamp_updated": False,
        },
    }


def test_case_confidence_change() -> dict[str, Any]:
    """
    Confidence change: Changing confidence should reattribute to lecturer.
    """
    original = create_base_analytics(
        original_text="The quick brown fox",
        segments_data=[
            {
                "text": "The quick brown fox",
                "scope": "in_scope",
                "scope_confidence": "confirmed",
                "process_labels": [
                    {"label": "SW", "source": "llm", "confidence": "confirmed"}
                ],
            }
        ]
    )
    
    return {
        "name": "confidence_change",
        "description": "Changing label confidence should reattribute to lecturer",
        "input": {
            "original_artifact": json.loads(original.model_dump_json()),
            "operation": "apply_classification",
            "segment_index": 0,
            "new_classification": {
                "scope": "in_scope",
                "scope_confidence": "confirmed",
                "scope_explanation": None,
                "boundary_uncertainty": None,
                "process_labels": [
                    {"label": "SW", "source": "llm", "confidence": "uncertain", "explanation": "Needs review"}
                ],
            },
        },
        "expected_output": {
            "changed": True,
            "revision_incremented": True,
            "process_labels_after": [
                {"label": "SW", "source": "lecturer", "confidence": "uncertain", "explanation": "Needs review"}
            ],
        },
    }


def test_case_label_addition() -> dict[str, Any]:
    """
    Label addition: Adding a new label should be attributed to lecturer.
    """
    original = create_base_analytics(
        original_text="The quick brown fox",
        segments_data=[
            {
                "text": "The quick brown fox",
                "scope": "in_scope",
                "scope_confidence": "confirmed",
                "process_labels": [
                    {"label": "SW", "source": "llm", "confidence": "confirmed"}
                ],
            }
        ]
    )
    
    return {
        "name": "label_addition",
        "description": "Adding a new label should be attributed to lecturer",
        "input": {
            "original_artifact": json.loads(original.model_dump_json()),
            "operation": "apply_classification",
            "segment_index": 0,
            "new_classification": {
                "scope": "in_scope",
                "scope_confidence": "confirmed",
                "scope_explanation": None,
                "boundary_uncertainty": None,
                "process_labels": [
                    {"label": "SW", "source": "llm", "confidence": "confirmed", "explanation": None},
                    {"label": "UA", "source": "lecturer", "confidence": "confirmed", "explanation": None},
                ],
            },
        },
        "expected_output": {
            "changed": True,
            "revision_incremented": True,
            "process_labels_after": [
                {"label": "SW", "source": "llm", "confidence": "confirmed"},
                {"label": "UA", "source": "lecturer", "confidence": "confirmed"},
            ],
        },
    }


def test_case_label_removal() -> dict[str, Any]:
    """
    Label removal: Removing a label should preserve source in history.
    """
    original = create_base_analytics(
        original_text="The quick brown fox",
        segments_data=[
            {
                "text": "The quick brown fox",
                "scope": "in_scope",
                "scope_confidence": "confirmed",
                "process_labels": [
                    {"label": "SW", "source": "llm", "confidence": "confirmed"},
                    {"label": "UA", "source": "lecturer", "confidence": "confirmed"},
                ],
            }
        ]
    )
    
    return {
        "name": "label_removal",
        "description": "Removing a label should preserve source in edit history",
        "input": {
            "original_artifact": json.loads(original.model_dump_json()),
            "operation": "apply_classification",
            "segment_index": 0,
            "new_classification": {
                "scope": "in_scope",
                "scope_confidence": "confirmed",
                "scope_explanation": None,
                "boundary_uncertainty": None,
                "process_labels": [
                    {"label": "SW", "source": "llm", "confidence": "confirmed", "explanation": None}
                ],
            },
        },
        "expected_output": {
            "changed": True,
            "revision_incremented": True,
            "process_labels_after": [
                {"label": "SW", "source": "llm", "confidence": "confirmed"}
            ],
            "history_preserved": True,
        },
    }


def test_case_scope_change() -> dict[str, Any]:
    """
    Scope change: Changing scope should reattribute scope_confidence to lecturer.
    """
    original = create_base_analytics(
        original_text="The quick brown fox",
        segments_data=[
            {
                "text": "The quick brown fox",
                "scope": "in_scope",
                "scope_confidence": "confirmed",
                "process_labels": [],
            }
        ]
    )
    
    return {
        "name": "scope_change",
        "description": "Changing scope should reattribute scope_confidence to lecturer",
        "input": {
            "original_artifact": json.loads(original.model_dump_json()),
            "operation": "apply_classification",
            "segment_index": 0,
            "new_classification": {
                "scope": "uncertain",
                "scope_confidence": "uncertain",
                "scope_explanation": "Ambiguous context",
                "boundary_uncertainty": None,
                "process_labels": [],
            },
        },
        "expected_output": {
            "changed": True,
            "revision_incremented": True,
            "scope_after": "uncertain",
            "scope_confidence_after": "uncertain",
        },
    }


def test_case_text_correction() -> dict[str, Any]:
    """
    Text correction: Correcting segment text should update offsets atomically.
    """
    original_text = "The quick brown fox jumps over the lazy dog."
    original = create_base_analytics(
        original_text=original_text,
        segments_data=[
            {
                "text": "The quick brown fox",
                "scope": "in_scope",
                "scope_confidence": "confirmed",
                "process_labels": [],
            },
            {
                "text": " jumps over the lazy dog.",
                "scope": "out_of_scope",
                "scope_confidence": "confirmed",
                "process_labels": [],
            },
        ]
    )
    
    # Simulate correcting "fox" to "Fox"
    corrected_text = "The quick brown Fox jumps over the lazy dog."
    
    return {
        "name": "text_correction",
        "description": "Correcting segment text updates offsets and document_text atomically",
        "input": {
            "original_artifact": json.loads(original.model_dump_json()),
            "operation": "correct_text",
            "segment_index": 0,
            "corrected_text": "The quick brown Fox",
        },
        "expected_output": {
            "changed": True,
            "document_text_after": corrected_text,
            "segment_text_after": "The quick brown Fox",
            "char_offset_start": 0,
            "char_offset_end": 19,
        },
    }


def test_case_split_segment() -> dict[str, Any]:
    """
    Split segment: Splitting a segment creates two new segments with IDs.
    """
    original = create_base_analytics(
        original_text="The quick brown fox jumps over the lazy dog",
        segments_data=[
            {
                "text": "The quick brown fox jumps over the lazy dog",
                "scope": "in_scope",
                "scope_confidence": "confirmed",
                "process_labels": [
                    {"label": "SW", "source": "llm", "confidence": "confirmed"}
                ],
            }
        ]
    )
    
    return {
        "name": "split_segment",
        "description": "Splitting a segment creates two new segments with new IDs",
        "input": {
            "original_artifact": json.loads(original.model_dump_json()),
            "operation": "split_segment",
            "segment_index": 0,
            "split_position": 19,  # After "fox"
            "new_classifications": [
                {
                    "scope": "in_scope",
                    "scope_confidence": "confirmed",
                    "process_labels": [{"label": "SW", "source": "lecturer", "confidence": "confirmed"}],
                },
                {
                    "scope": "out_of_scope",
                    "scope_confidence": "confirmed",
                    "process_labels": [],
                },
            ],
        },
        "expected_output": {
            "changed": True,
            "segments_count_after": 2,
            "segment_texts": ["The quick brown fox", " jumps over the lazy dog"],
            "new_ids_allocated": True,
        },
    }


def test_case_merge_segments() -> dict[str, Any]:
    """
    Merge segments: Merging adjacent segments combines text and history.
    """
    original = create_base_analytics(
        original_text="The quick brown fox jumps over",
        segments_data=[
            {
                "text": "The quick brown fox",
                "scope": "in_scope",
                "scope_confidence": "confirmed",
                "process_labels": [
                    {"label": "SW", "source": "llm", "confidence": "confirmed"}
                ],
            },
            {
                "text": " jumps over",
                "scope": "out_of_scope",
                "scope_confidence": "confirmed",
                "process_labels": [],
            },
        ]
    )
    
    return {
        "name": "merge_segments",
        "description": "Merging adjacent segments combines text and preserves history",
        "input": {
            "original_artifact": json.loads(original.model_dump_json()),
            "operation": "merge_segments",
            "segment_indices": [0, 1],
            "new_classification": {
                "scope": "in_scope",
                "scope_confidence": "confirmed",
                "process_labels": [
                    {"label": "SW", "source": "lecturer", "confidence": "confirmed"}
                ],
            },
        },
        "expected_output": {
            "changed": True,
            "segments_count_after": 1,
            "merged_text": "The quick brown fox jumps over",
            "retired_ids_preserved": True,
        },
    }


def test_case_unicode_emoji() -> dict[str, Any]:
    """
    Unicode emoji: Segments with emoji preserve exact characters.
    """
    text_with_emoji = "Great work! 👍 Very impressive presentation 🎯"
    original = create_base_analytics(
        original_text=text_with_emoji,
        segments_data=[
            {
                "text": text_with_emoji,
                "scope": "in_scope",
                "scope_confidence": "confirmed",
                "process_labels": [],
            }
        ]
    )
    
    return {
        "name": "unicode_emoji",
        "description": "Segments with emoji preserve exact characters and correct offsets",
        "input": {
            "original_artifact": json.loads(original.model_dump_json()),
            "operation": "validate",
        },
        "expected_output": {
            "text_preserved": text_with_emoji,
            "char_offset_start": 0,
            # Code-point count using Python len()
            "char_offset_end": len(text_with_emoji),
        },
    }


def test_case_unicode_combining() -> dict[str, Any]:
    """
    Unicode combining marks: Preserves combining diacritics.
    """
    text_with_combining = "café naïve résumé"  # With combining marks
    original = create_base_analytics(
        original_text=text_with_combining,
        segments_data=[
            {
                "text": text_with_combining,
                "scope": "in_scope",
                "scope_confidence": "confirmed",
                "process_labels": [],
            }
        ]
    )
    
    return {
        "name": "unicode_combining",
        "description": "Segments with combining marks preserve exact sequences",
        "input": {
            "original_artifact": json.loads(original.model_dump_json()),
            "operation": "validate",
        },
        "expected_output": {
            "text_preserved": text_with_combining,
        },
    }


def generate_all_fixtures() -> dict[str, Any]:
    """Generate all test case fixtures."""
    fixtures = {
        "metadata": {
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "schema_version": "1.0.0",
            "description": "Reference fixtures for WP3 analytics corrections parity testing",
        },
        "test_cases": [
            test_case_noop_classification(),
            test_case_confidence_change(),
            test_case_label_addition(),
            test_case_label_removal(),
            test_case_scope_change(),
            test_case_text_correction(),
            test_case_split_segment(),
            test_case_merge_segments(),
            test_case_unicode_emoji(),
            test_case_unicode_combining(),
        ],
    }
    return fixtures


def main() -> None:
    """Generate and save fixtures."""
    fixtures = generate_all_fixtures()
    
    output_path = Path(__file__).parent / "analytics-corrections.json"
    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(fixtures, f, indent=2, ensure_ascii=False)
    
    print(f"✓ Generated {len(fixtures['test_cases'])} test case fixtures")
    print(f"✓ Saved to {output_path}")
    print()
    print("Test cases:")
    for tc in fixtures["test_cases"]:
        print(f"  - {tc['name']}: {tc['description']}")


if __name__ == "__main__":
    main()
