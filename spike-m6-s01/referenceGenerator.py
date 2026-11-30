#!/usr/bin/env python3
"""
M6-S01 Spike: Python Reference Implementation for Cross-Language Testing

This script generates reference artifacts using the existing Python
analytics models and correction functions, which can then be compared
with TypeScript implementations for compatibility validation.
"""

import json
from datetime import datetime, timezone
from typing import Any

# Using the backend analytics models
import sys
sys.path.insert(0, '/Users/quynguyen/Documents/CodingProjects/prebi-g1-backend/src')

from prebi_g1.analytics_models import (
    ProcessLabel,
    SegmentClassification,
    SegmentSnapshot,
    SegmentAnalytics,
    AnalyticsMetadata,
    ReflectionAnalytics,
)

class PythonReferenceGenerator:
    """Generate reference test artifacts using Python backend models."""

    @staticmethod
    def create_metadata() -> AnalyticsMetadata:
        """Create test metadata."""
        return AnalyticsMetadata(
            schema_version="1.0.0",
            codebook_version="0.2.0",
            prompt_version="1.1.0",
            model_identifier="test-model",
            analysis_timestamp=datetime(2026, 11, 30, 12, 30, 0, tzinfo=timezone.utc)
        )

    @staticmethod
    def create_original_analytics() -> ReflectionAnalytics:
        """Create a test original analytics artifact."""
        
        metadata = PythonReferenceGenerator.create_metadata()
        
        # Segment 1: "😀 é " (Unicode test)
        segment_1_text = "😀 é "
        segment_1 = SegmentAnalytics(
            segment_id="s1",
            text=segment_1_text,
            char_offset_start=0,
            char_offset_end=5,
            order=0,
            scope="uncertain",
            scope_confidence="uncertain",
            scope_explanation="Relevance is unclear.",
            boundary_uncertainty="The boundary is unclear.",
            process_labels=(
                ProcessLabel(
                    label="SW",
                    source="llm",
                    confidence="uncertain",
                    explanation="Limited evidence."
                ),
                ProcessLabel(
                    label="UA",
                    source="llm",
                    confidence="confirmed",
                    explanation=None
                )
            ),
            edit_history=()
        )

        # Segment 2: "text\nwith é"
        segment_2_text = "text\nwith é"
        segment_2 = SegmentAnalytics(
            segment_id="s2",
            text=segment_2_text,
            char_offset_start=5,
            char_offset_end=16,
            order=1,
            scope="in_scope",
            scope_confidence="confirmed",
            scope_explanation=None,
            boundary_uncertainty=None,
            process_labels=(),
            edit_history=()
        )

        original_text = "😀 é text\nwith é"
        
        analytics = ReflectionAnalytics(
            document_id="550e8400-e29b-41d4-a716-446655440001",
            original_text=original_text,
            document_text=original_text,
            segments=(segment_1, segment_2),
            state="original",
            metadata=metadata,
            next_segment_number=3
        )
        
        return analytics

    @staticmethod
    def create_working_analytics() -> ReflectionAnalytics:
        """Create a working analytics with text correction."""
        
        original = PythonReferenceGenerator.create_original_analytics()
        
        # Modify first segment text to "Corrected 😀 é "
        corrected_text = "Corrected 😀 é "
        
        # Recalculate offsets
        new_offset_end = len(corrected_text)
        offset_delta = new_offset_end - 5
        
        segment_1_before = original.segments[0]
        segment_1_after_snapshot = SegmentSnapshot(
            segment_id="s1",
            text=corrected_text,
            char_offset_start=0,
            char_offset_end=new_offset_end,
            order=0,
            scope="uncertain",
            scope_confidence="uncertain",
            scope_explanation="Relevance is unclear.",
            boundary_uncertainty="The boundary is unclear.",
            process_labels=(
                ProcessLabel(
                    label="SW",
                    source="llm",
                    confidence="uncertain",
                    explanation="Limited evidence."
                ),
                ProcessLabel(
                    label="UA",
                    source="llm",
                    confidence="confirmed",
                    explanation=None
                )
            )
        )
        
        # Create edit
        from prebi_g1.analytics_models import SegmentEdit
        edit = SegmentEdit(
            timestamp=datetime(2026, 11, 30, 12, 30, 1, tzinfo=timezone.utc),
            actor="lecturer",
            operation="corrected_text",
            before=(segment_1_before,),
            after=(segment_1_after_snapshot,),
            rationale="Text correction for clarity"
        )
        
        # Update segment 1 with edit history
        segment_1_working = SegmentAnalytics(
            segment_id="s1",
            text=corrected_text,
            char_offset_start=0,
            char_offset_end=new_offset_end,
            order=0,
            scope="uncertain",
            scope_confidence="uncertain",
            scope_explanation="Relevance is unclear.",
            boundary_uncertainty="The boundary is unclear.",
            process_labels=(
                ProcessLabel(
                    label="SW",
                    source="llm",
                    confidence="uncertain",
                    explanation="Limited evidence."
                ),
                ProcessLabel(
                    label="UA",
                    source="llm",
                    confidence="confirmed",
                    explanation=None
                )
            ),
            edit_history=(edit,)
        )
        
        # Update segment 2 offsets
        segment_2_before = original.segments[1]
        segment_2_working = SegmentAnalytics(
            segment_id="s2",
            text=segment_2_before.text,
            char_offset_start=5 + offset_delta,
            char_offset_end=16 + offset_delta,
            order=1,
            scope="in_scope",
            scope_confidence="confirmed",
            scope_explanation=None,
            boundary_uncertainty=None,
            process_labels=(),
            edit_history=()
        )
        
        document_text = corrected_text + segment_2_before.text
        
        analytics = ReflectionAnalytics(
            document_id=original.document_id,
            original_text=original.original_text,
            document_text=document_text,
            segments=(segment_1_working, segment_2_working),
            state="working",
            metadata=original.metadata,
            next_segment_number=3
        )
        
        return analytics

    @staticmethod
    def to_json(analytics: ReflectionAnalytics) -> dict:
        """Convert analytics to JSON-serializable dict."""
        return json.loads(analytics.model_dump_json())

    @staticmethod
    def save_artifacts(output_dir: str = "/Users/quynguyen/Documents/CodingProjects/prebi-rating-ui/spike-m6-s01") -> None:
        """Generate and save reference artifacts."""
        import os
        os.makedirs(output_dir, exist_ok=True)
        
        print("Generating Python reference artifacts...")
        
        # Generate original artifact
        original = PythonReferenceGenerator.create_original_analytics()
        original_json = PythonReferenceGenerator.to_json(original)
        
        with open(f"{output_dir}/reference-original.json", "w") as f:
            json.dump(original_json, f, indent=2)
        print(f"✓ Saved reference-original.json")
        
        # Generate working artifact
        working = PythonReferenceGenerator.create_working_analytics()
        working_json = PythonReferenceGenerator.to_json(working)
        
        with open(f"{output_dir}/reference-working.json", "w") as f:
            json.dump(working_json, f, indent=2)
        print(f"✓ Saved reference-working.json")
        
        # Validate structure
        print("\nValidating artifacts...")
        try:
            ReflectionAnalytics.model_validate(original_json)
            print("✓ Original artifact validates")
        except Exception as e:
            print(f"✗ Original artifact validation failed: {e}")
        
        try:
            ReflectionAnalytics.model_validate(working_json)
            print("✓ Working artifact validates")
        except Exception as e:
            print(f"✗ Working artifact validation failed: {e}")
        
        print(f"\nArtifacts saved to {output_dir}")

if __name__ == "__main__":
    PythonReferenceGenerator.save_artifacts()
