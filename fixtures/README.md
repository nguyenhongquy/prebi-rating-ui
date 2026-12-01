# Analytics Corrections Reference Fixtures

This directory contains reference fixtures for WP3 analytics corrections parity testing.

## Overview

The fixtures validate that the TypeScript implementation in `src/analyticsCorrectionDomain.ts` and `src/analyticsSessionCorrection.ts` produces results equivalent to the Python backend implementation at commit `3ae646fc`.

## Files

- **`analytics-corrections.json`**: Generated test cases covering all correction scenarios
  - 10 synthetic test cases with inputs and expected outputs
  - Covers no-op suppression, attribution, scope changes, splits, merges, and Unicode
  - Uses ReflectionAnalytics contract from backend models
  - Timestamps normalized for deterministic parity testing

- **`generate_fixtures.py`**: Python fixture generator
  - Imports backend `prebi_g1.analytics_models` for validation
  - Creates synthetic test cases with realistic data
  - Ensures all artifacts conform to schema v1.0.0
  - Documents test case intent and expected behavior

## Generating Fixtures

### Prerequisites

```bash
# Backend Python environment must be available
cd /Users/quynguyen/Documents/CodingProjects/prebi-g1-backend
python -m venv venv
source venv/bin/activate
pip install -e ".[dev]"
```

### Generate

```bash
cd prebi-rating-ui
python fixtures/generate_fixtures.py
```

This will:
1. Import backend analytics_models from commit 3ae646fc
2. Create 10 synthetic test cases
3. Validate each case against ReflectionAnalytics contract
4. Write JSON output to `fixtures/analytics-corrections.json`
5. Print summary and test case names

### Output Format

Each test case in `analytics-corrections.json` has:

```json
{
  "name": "test_case_name",
  "description": "Human-readable description of what is tested",
  "input": {
    "original_artifact": { ReflectionAnalytics object },
    "operation": "operation_type",
    "... operation-specific parameters ..."
  },
  "expected_output": {
    "... verification assertions ..."
  }
}
```

## Parity Testing

The TypeScript implementation must produce equivalent results for each test case:

```typescript
// Pseudo-code for parity test
for (const testCase of fixtures.test_cases) {
  const tsResult = applyCorrection(testCase.input);
  
  // Normalize timestamps
  const normalized = {
    ...tsResult,
    metadata: {
      ...tsResult.metadata,
      analysis_timestamp: "2026-12-01T10:00:00Z",  // Normalize
    }
  };
  
  // Verify against expected_output
  assert(normalized.changed === testCase.expected_output.changed);
  // ... additional assertions per test case
}
```

## Test Case Coverage

| Test Case | Scenario | Validates |
|-----------|----------|-----------|
| `noop_classification` | Applying identical classification | Revision not incremented, timestamp unchanged |
| `confidence_change` | Changing label confidence | Reattribution to lecturer, revision incremented |
| `label_addition` | Adding new label | Lecturer attribution, changed detected |
| `label_removal` | Removing label | History preserved, changed detected |
| `scope_change` | Changing segment scope | Scope reattribution, changed detected |
| `text_correction` | Correcting segment text | Offset updates, document_text atomic |
| `split_segment` | Splitting a segment | Two segments created, IDs allocated |
| `merge_segments` | Merging adjacent segments | Single segment, text combined |
| `unicode_emoji` | Segments with emoji | Emoji preserved, correct code-point offsets |
| `unicode_combining` | Combining diacritics | Combining marks preserved |

## Intentional Frontend-Specific Behavior

The TypeScript implementation may differ from Python in these non-semantic ways:

1. **Timestamp format**: Both use ISO 8601, but precision/timezone may vary
   - Normalize to UTC with second precision for parity testing
   
2. **Array vs tuple**: Python uses immutable tuples; TypeScript uses arrays
   - Both represent unordered sets; order-independent comparison applies

3. **Line ending handling**: CRLF vs LF preservation
   - Both should preserve exact original line endings
   - Document fixtures use LF; production testing includes CRLF

## Integration with Tests

The parity tests run as part of `tests/analyticsCorrectionDomain.test.mjs`:

```bash
cd prebi-rating-ui
npm test
```

This:
1. Loads `fixtures/analytics-corrections.json`
2. Runs TypeScript equivalents of each test case
3. Verifies outputs match expected values (normalized for timestamps)
4. Reports any divergences

## Maintaining Fixtures

When updating test cases:

1. Modify `generate_fixtures.py` with new test case functions
2. Run `python fixtures/generate_fixtures.py`
3. Commit updated `analytics-corrections.json`
4. Add corresponding TypeScript test in `tests/analyticsCorrectionDomain.test.mjs`
5. Run full test suite: `npm test`

## References

- **Backend**: `/Users/quynguyen/Documents/CodingProjects/prebi-g1-backend`
- **Analytics models**: `prebi_g1/analytics_models.py`
- **Frontend implementation**: `src/analyticsCorrectionDomain.ts`, `src/analyticsSessionCorrection.ts`
- **Data contract**: `docs/design/g1.1-reflection-analytics-data-contract.md`
- **Issue #22**: G1.1 — M6 WP3: Browser-local correction domain

## Notes

- Fixtures use realistic synthetic data, not real student reflections
- All timestamps normalized to `2026-12-01T10:00:00Z` for reproducibility
- Code-point offsets validated against Unicode standard (consistent with Python `len()`)
- Schema version fixed at `1.0.0`; backward compatibility tested separately
