# M6-S01 Spike: Quick Reference & Reproduction Guide

## Overview

This spike prototypes and validates the feasibility of implementing analytics corrections for the G1.1 reflection analytics system. It evaluates both browser-local and backend-stateless approaches.

**Status:** ✓ COMPLETE (4/4 tests passing)
**Time-box:** 1-2 hours ✓
**Recommendation:** Hybrid approach (primary backend, optional local preview)

---

## Project Structure

```
spike-m6-s01/
├── analyticsModels.ts         # Data models with validation (10KB)
├── analyticsCorrections.ts    # Correction operations (14KB)
├── analyticsTests.ts          # Comprehensive test suite (18KB)
├── testRunner.js              # JavaScript executor (14KB)
├── compatibilityValidator.ts  # Cross-language validation (11KB)
├── reference-original.json    # Python reference artifact
├── reference-working.json     # Corrected reference artifact
├── SPIKE_REPORT.md            # Full feasibility report
├── test-results.txt           # Test execution results
└── package.json               # Node.js project config
```

---

## Running Tests

### Quick Start
```bash
cd spike-m6-s01
node testRunner.js
```

**Expected Output:**
```
Test Results: 4/4 passed

✓ PASS: Unicode offsets
✓ PASS: Process labels
✓ PASS: Original immutability
✓ PASS: Contiguity validation

Summary: 4 passed, 0 failed out of 4 tests
```

### Individual Test Cases

1. **Unicode Offsets**
   - Tests: Emoji, accented characters, newlines
   - Text: "😀 é text\nwith é"
   - Validates: Exact offset reconstruction

2. **Process Labels**
   - Tests: 0-3 unique labels per segment
   - Validates: Duplicate prevention, uncertainty requirements

3. **Original Immutability**
   - Tests: Object freezing (Object.freeze)
   - Validates: Data integrity, mutation prevention

4. **Contiguity Validation**
   - Tests: Segment coverage of full document
   - Validates: No gaps or overlaps

---

## Key Implementation Details

### Data Models

**ReflectionAnalytics**
```typescript
interface ReflectionAnalytics {
  document_id: string
  original_text: string
  document_text: string
  segments: readonly SegmentAnalytics[]
  state: 'original' | 'working' | 'confirmed'
  metadata: AnalyticsMetadata
  next_segment_number: number
}
```

**SegmentAnalytics**
```typescript
interface SegmentAnalytics extends SegmentSnapshot {
  edit_history: readonly SegmentEdit[]
}
```

**Key Features:**
- All objects frozen with `Object.freeze()`
- Immutable edit history tracking
- Unicode-aware text offsets
- Automatic segment ID generation (s1, s2, s3...)
- State machine enforcement (original → working → confirmed)

### Correction Operations

1. **Text Correction**
   - Updates segment text
   - Adjusts offsets for following segments
   - Records edit with before/after snapshots

2. **Classification Correction**
   - Updates scope/confidence/labels
   - Preserves edit history
   - Validates label uniqueness

3. **Segment Splitting**
   - Splits one segment into two
   - Generates new segment ID
   - Increments `next_segment_number`

4. **Segment Merging**
   - Merges adjacent segments
   - Updates orders for following segments
   - Preserves edit history

5. **Working State Initialization**
   - Converts original to working
   - Clears edit history
   - Enables corrections

6. **Confirmation**
   - Marks working as confirmed
   - Prevents further editing
   - Finalizes analytics

---

## Validation Rules

### Must Pass

✓ **Immutability**
- All objects frozen at creation
- Mutations throw errors
- Protects data integrity

✓ **Contiguity**
- Segments cover entire document_text
- No gaps or overlaps
- char_offset_end[i] == char_offset_start[i+1]

✓ **Text Matching**
- Segment text matches offsets in document_text
- Unicode code-points handled correctly
- Used for exact reconstruction

✓ **Uniqueness**
- Segment IDs never duplicated
- Process labels unique within segment
- Retired IDs never reused

✓ **State Machine**
- original → working → confirmed
- Cannot re-initialize from working
- Cannot edit confirmed artifacts

✓ **Explanations**
- Uncertain decisions require explanations
- Confirmed decisions must not have explanations
- Non-blank text required

---

## Cross-Language Compatibility

### Python ↔ TypeScript

**Reference Artifacts:**
- `reference-original.json` - Python-generated original
- `reference-working.json` - Python-generated with corrections

**Validation:**
- TypeScript can parse Python JSON
- Schema matches exactly
- Object construction succeeds
- Round-trip valid

**Result:** ✓ Full compatibility

---

## Architecture Recommendation

### Recommended: Backend-Stateless Corrections

**Advantages:**
- Lower implementation risk
- Cleaner maintenance model
- Leverages existing Python
- Single source of truth
- Better audit trail

**Implementation:**
1. Add `/api/corrections` endpoints
2. Accept JSON POST requests
3. Validate with Python models
4. Return corrected analytics

**Estimated Effort:** 12-16 hours

### Optional: Browser-Local Preview (Post-M6)

**Use When:**
- Users request real-time preview
- Need offline capability
- Want immediate feedback

**Using This Prototype:**
- TypeScript models ready
- Correction logic implemented
- Tests demonstrate feasibility
- Can be added anytime

**Estimated Effort:** 13-18 hours (if needed)

---

## Integration Points

### M3: Research Sessions
- No changes required
- Export/restore compatible
- Edit history preserved

### M4: Autosave & Revisions
- Backend corrections via API
- Revision snapshots at save points
- Recovery from browser storage

### M5: Feedback Review
- Corrections visible in feedback
- Original never modified
- Immutable metadata preserved

---

## Testing Strategy

### Unit Tests (Comprehensive)
```
✓ Unicode offsets (emoji, accents, newlines)
✓ Process labels (0-3 unique, uncertainty)
✓ Original immutability (Object.freeze)
✓ Contiguity validation (no gaps/overlaps)
```

### Integration Tests (Recommended)
- Text correction → offset recalculation
- Classification update → history tracking
- Split/merge → order adjustment
- Round-trip through JSON serialization

### E2E Tests (Recommended)
- Research session creation
- Analytics import
- Corrections applied
- Export validation

---

## Deployment Considerations

### No Production Code
- Spike is prototype/proof-of-concept
- Not included in production build
- Keep experimental code isolated
- Separate branch: `spike/m6-s01`

### Post-Decision
- If backend approved: implement Python endpoints
- If local preview: integrate TypeScript prototype
- If both: implement in stages

---

## Troubleshooting

### Test Failures

1. **"Circular reference" error**
   - Edit history snapshots in JSON
   - Ensure before/after don't include themselves
   - Use shallow copies for snapshots

2. **"Frozen object" errors**
   - Objects created with Object.freeze()
   - Expected behavior for immutability
   - Create new objects for modifications

3. **Unicode offset issues**
   - JavaScript uses UTF-16 code units
   - Some emojis are 2 units
   - Use `.length` for position calculations
   - Check actual vs expected text

### Schema Mismatches

- Validate against JSON schema files in `prebi-rating-ui/schemas/g1.1/`
- Check field names (snake_case in Python)
- Verify required fields present
- Test with reference artifacts

---

## Next Steps

1. **Review Report** (20 min)
   - Read `SPIKE_REPORT.md`
   - Review test results
   - Examine reference artifacts

2. **Decide M6-D01** (30 min)
   - Stakeholder decision
   - Backend or local or both?
   - Timeline and resources

3. **Update Parent Issue** (10 min)
   - Add decision to issue #14
   - Link spike findings
   - Create M6 implementation task

4. **Begin Implementation** (Next milestone)
   - Prototype shows feasibility
   - Artifact available for reference
   - Tests can guide implementation

---

## References

**GitHub Issues:**
- Parent: nguyenhongquy/prebi-rating-ui#14
- Spike: nguyenhongquy/prebi-rating-ui#20
- Decision: M6-D01 (to be recorded in #14)

**Backend Repository:**
- Path: prebi-g1-backend/src/prebi_g1/analytics_models.py
- Reference models for Python validation

**Frontend Branch:**
- copilot/g11-implement-multi-session-persistence
- Target branch for M6 implementation

**Documentation:**
- docs/g1.1-analytics-implementation.md
- TECHNICAL_DESIGN_*.md files

---

## Support & Questions

For questions about this spike:
1. Check SPIKE_REPORT.md for detailed findings
2. Review test code for implementation examples
3. Examine reference artifacts for expected formats
4. Run testRunner.js to validate locally

---

*Last Updated: 2026-11-30*
*Spike Author: Copilot SDK*
*Status: ✓ Complete*
