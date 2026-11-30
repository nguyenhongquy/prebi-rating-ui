#!/usr/bin/env node

/**
 * M6-S01 Spike: JavaScript Test Runner
 * Transpiled TypeScript for direct Node.js execution
 * 
 * Runs all analytical tests and generates spike report
 */

// ============================================================================
// MODELS
// ============================================================================

function validateExplanation(uncertain, explanation) {
  if (uncertain) {
    if (!explanation || !explanation.trim()) {
      throw new Error('An uncertain decision requires a nonblank explanation.')
    }
  } else if (explanation !== null) {
    throw new Error('A confirmed decision must not have an explanation.')
  }
}

function validateOptionalExplanation(explanation) {
  if (explanation !== null && !explanation.trim()) {
    throw new Error('An uncertainty explanation must not be blank.')
  }
}

function createProcessLabel(label, confidence, explanation = null, source = 'llm') {
  validateExplanation(confidence === 'uncertain', explanation)
  return Object.freeze({ label, source, confidence, explanation })
}

function createSegmentClassification(
  scope,
  scope_confidence,
  process_labels,
  scope_explanation = null,
  boundary_uncertainty = null
) {
  if (scope === 'uncertain' && scope_confidence !== 'uncertain') {
    throw new Error('Uncertain scope requires uncertain confidence.')
  }
  validateExplanation(scope_confidence === 'uncertain', scope_explanation)
  validateOptionalExplanation(boundary_uncertainty)
  
  const labels = new Set(process_labels.map(l => l.label))
  if (labels.size !== process_labels.length) {
    throw new Error('Process labels must be unique.')
  }
  
  return Object.freeze({
    scope,
    scope_confidence,
    scope_explanation,
    boundary_uncertainty,
    process_labels: Object.freeze([...process_labels])
  })
}

function isSemVer(version) {
  const semverRegex = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/
  return semverRegex.test(version)
}

function createAnalyticsMetadata(
  schema_version,
  codebook_version,
  prompt_version,
  model_identifier,
  analysis_timestamp
) {
  const validateVersion = (v, name) => {
    if (!v || !v.trim()) {
      throw new Error(`${name} must not be blank.`)
    }
    if (!isSemVer(v)) {
      throw new Error(`${name} must use semantic versioning.`)
    }
  }
  
  if (!model_identifier || !model_identifier.trim()) {
    throw new Error('Model identifier must not be blank.')
  }
  
  validateVersion(schema_version, 'Schema version')
  validateVersion(codebook_version, 'Codebook version')
  validateVersion(prompt_version, 'Prompt version')
  
  const date = new Date(analysis_timestamp)
  if (isNaN(date.getTime()) || analysis_timestamp.slice(-1) !== 'Z') {
    throw new Error('Analysis timestamp must be ISO 8601 UTC.')
  }
  
  return Object.freeze({
    schema_version: schema_version.trim(),
    codebook_version: codebook_version.trim(),
    prompt_version: prompt_version.trim(),
    model_identifier: model_identifier.trim(),
    analysis_timestamp
  })
}

function createSegmentSnapshot(
  segment_id,
  text,
  char_offset_start,
  char_offset_end,
  order,
  classification
) {
  if (!/^s[1-9]\d*$/.test(segment_id)) {
    throw new Error(`Invalid segment_id format: ${segment_id}`)
  }
  if (text.length === 0) {
    throw new Error('Segment text must not be empty.')
  }
  if (char_offset_end <= char_offset_start) {
    throw new Error('Segment end must be greater than its start.')
  }
  if (order < 0) {
    throw new Error('Order must be non-negative.')
  }
  
  return Object.freeze({
    ...classification,
    segment_id,
    text,
    char_offset_start,
    char_offset_end,
    order
  })
}

function createSegmentAnalytics(snapshot, edit_history = []) {
  return Object.freeze({
    ...snapshot,
    edit_history: Object.freeze([...edit_history])
  })
}

function validateReflectionAnalyticsStructure(
  document_id,
  original_text,
  document_text,
  segments,
  state,
  metadata,
  next_segment_number
) {
  if (!document_id || !document_id.trim() || document_id.length > 128) {
    throw new Error('Document ID must be non-blank and ≤128 characters.')
  }
  
  if (state === 'original' && document_text !== original_text) {
    throw new Error('Original artifact text must match original_text.')
  }
  
  if (state === 'original' && segments.some(s => s.edit_history.length > 0)) {
    throw new Error('Original artifacts cannot contain lecturer edits.')
  }
  
  const seen_ids = new Set()
  const all_numbers = []
  let cursor = 0
  
  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i]
    
    if (seen_ids.has(segment.segment_id)) {
      throw new Error('Segment IDs must be unique.')
    }
    seen_ids.add(segment.segment_id)
    all_numbers.push(parseInt(segment.segment_id.slice(1), 10))
    
    if (segment.order !== i || segment.char_offset_start !== cursor) {
      throw new Error('Segments must be ordered and contiguous.')
    }
    
    const actual_text = document_text.slice(segment.char_offset_start, segment.char_offset_end)
    if (actual_text !== segment.text) {
      throw new Error(
        `Segment text mismatch at order ${i}: expected "${segment.text}", ` +
        `got "${actual_text}" from offsets [${segment.char_offset_start}, ${segment.char_offset_end})`
      )
    }
    
    cursor = segment.char_offset_end
    
    for (const edit of segment.edit_history) {
      for (const item of [...edit.before, ...edit.after]) {
        all_numbers.push(parseInt(item.segment_id.slice(1), 10))
      }
    }
  }
  
  if (cursor !== document_text.length) {
    throw new Error('Segments must cover the entire document text.')
  }
  
  if (segments.length === 0) {
    throw new Error('Must have at least one segment.')
  }
  
  if (all_numbers.length > 0 && next_segment_number <= Math.max(...all_numbers)) {
    throw new Error(
      `next_segment_number (${next_segment_number}) must exceed all used segment IDs (max: ${Math.max(...all_numbers)})`
    )
  }
}

function createReflectionAnalytics(
  document_id,
  original_text,
  document_text,
  segments,
  state,
  metadata,
  next_segment_number
) {
  validateReflectionAnalyticsStructure(
    document_id,
    original_text,
    document_text,
    segments,
    state,
    metadata,
    next_segment_number
  )
  
  return Object.freeze({
    document_id,
    original_text,
    document_text,
    segments: Object.freeze([...segments]),
    state,
    metadata,
    next_segment_number
  })
}

// ============================================================================
// TEST DATA GENERATORS
// ============================================================================

const TEST_METADATA = createAnalyticsMetadata(
  '1.0.0',
  '0.2.0',
  '1.1.0',
  'test-model',
  '2026-11-30T12:30:00Z'
)

function createTestAnalyticsOriginal(text, segments_config) {
  let offset = 0
  const segments = segments_config.map((config, order) => {
    const start = offset
    const end = offset + config.text.length
    offset = end

    const labels = config.labels.map(l =>
      createProcessLabel(
        l.label,
        l.confidence,
        l.confidence === 'uncertain' ? (l.explanation || 'Limited evidence.') : null
      )
    )

    const classification = createSegmentClassification(
      config.scope,
      config.scope === 'uncertain' ? 'uncertain' : 'confirmed',
      labels,
      config.scope === 'uncertain' ? 'Uncertainty reason' : null,
      null
    )

    const snapshot = createSegmentSnapshot(
      `s${order + 1}`,
      config.text,
      start,
      end,
      order,
      classification
    )

    return createSegmentAnalytics(snapshot, [])
  })

  return createReflectionAnalytics(
    'test-doc-001',
    text,
    text,
    segments,
    'original',
    TEST_METADATA,
    segments.length + 1
  )
}

// ============================================================================
// TESTS
// ============================================================================

class AnalyticsCompatibilityTests {
  static testUnicodeOffsets() {
    const text = '😀 é text\nwith é'
    const analytics = createTestAnalyticsOriginal(text, [
      {
        text: '😀 é ',
        scope: 'uncertain',
        labels: [
          { label: 'SW', confidence: 'uncertain' },
          { label: 'UA', confidence: 'confirmed' },
        ],
      },
      {
        text: 'text\nwith é',
        scope: 'in_scope',
        labels: [],
      },
    ])

    const reconstructed = analytics.segments
      .map(s => analytics.document_text.slice(s.char_offset_start, s.char_offset_end))
      .join('')

    if (reconstructed !== text) {
      return {
        passed: false,
        message: `Text reconstruction failed. Expected: "${text}", got: "${reconstructed}"`,
      }
    }

    for (const seg of analytics.segments) {
      const actual_text = analytics.document_text.slice(
        seg.char_offset_start,
        seg.char_offset_end
      )
      if (actual_text !== seg.text) {
        return {
          passed: false,
          message: `Segment ${seg.segment_id} text mismatch`,
        }
      }
    }

    return { passed: true, message: 'Unicode offsets correct' }
  }

  static testProcessLabels() {
    const text = 'Test'
    
    // Valid: 0 labels
    try {
      createTestAnalyticsOriginal(text, [
        { text, scope: 'in_scope', labels: [] },
      ])
    } catch (error) {
      return { passed: false, message: `0 labels should be valid: ${error}` }
    }

    // Valid: 3 labels
    try {
      createTestAnalyticsOriginal(text, [
        {
          text,
          scope: 'in_scope',
          labels: [
            { label: 'SW', confidence: 'confirmed' },
            { label: 'UA', confidence: 'confirmed' },
            { label: 'HA', confidence: 'confirmed' },
          ],
        },
      ])
    } catch (error) {
      return { passed: false, message: `3 labels should be valid: ${error}` }
    }

    // Invalid: duplicate labels
    try {
      createTestAnalyticsOriginal(text, [
        {
          text,
          scope: 'in_scope',
          labels: [
            { label: 'SW', confidence: 'confirmed' },
            { label: 'SW', confidence: 'confirmed' },
          ],
        },
      ])
      return { passed: false, message: 'Should reject duplicate labels' }
    } catch (error) {
      if (error.message.includes('unique')) {
        return { passed: true, message: 'Process labels correctly validated' }
      }
      return { passed: false, message: `Unexpected error: ${error}` }
    }
  }

  static testOriginalImmutability() {
    const original = createTestAnalyticsOriginal('Hello', [
      {
        text: 'Hello',
        scope: 'in_scope',
        labels: [{ label: 'SW', confidence: 'confirmed' }],
      },
    ])

    // Try to mutate
    try {
      original.document_text = 'Goodbye'
      return {
        passed: false,
        message: 'Should not be able to mutate frozen object',
      }
    } catch {
      // Expected - object is frozen
    }

    return { passed: true, message: 'Original artifact is immutable' }
  }

  static testSegmentContiguity() {
    const text = 'Hello world'
    // This should fail because segments don't cover the whole text
    try {
      createReflectionAnalytics(
        'test-doc',
        text,
        text,
        [
          createSegmentAnalytics(
            createSegmentSnapshot(
              's1',
              'Hello',
              0,
              5,
              0,
              createSegmentClassification('in_scope', 'confirmed', [], null, null)
            ),
            []
          ),
        ],
        'original',
        TEST_METADATA,
        2
      )
      return { passed: false, message: 'Should reject non-contiguous segments' }
    } catch (error) {
      if (error.message.includes('cover')) {
        return { passed: true, message: 'Contiguity validation works' }
      }
      return { passed: false, message: `Unexpected error: ${error}` }
    }
  }

  static runAll() {
    const tests = [
      { name: 'Unicode offsets', fn: () => this.testUnicodeOffsets() },
      { name: 'Process labels', fn: () => this.testProcessLabels() },
      { name: 'Original immutability', fn: () => this.testOriginalImmutability() },
      { name: 'Contiguity validation', fn: () => this.testSegmentContiguity() },
    ]

    const results = tests.map(test => ({
      test: test.name,
      ...test.fn(),
    }))

    const passed = results.filter(r => r.passed).length
    const failed = results.length - passed

    return {
      total: results.length,
      passed,
      failed,
      results,
    }
  }
}

// ============================================================================
// MAIN
// ============================================================================

async function main() {
  console.log('\n' + '='.repeat(80))
  console.log('M6-S01 Analytics Corrections Spike - Prototype Test Suite')
  console.log('='.repeat(80) + '\n')

  const results = AnalyticsCompatibilityTests.runAll()

  console.log(`Test Results: ${results.passed}/${results.total} passed\n`)

  for (const result of results.results) {
    const status = result.passed ? '✓ PASS' : '✗ FAIL'
    console.log(`${status}: ${result.test}`)
    console.log(`  ${result.message}`)
  }

  console.log('\n' + '='.repeat(80))
  console.log(
    `Summary: ${results.passed} passed, ${results.failed} failed out of ${results.total} tests`
  )
  console.log('='.repeat(80) + '\n')

  // Write test results to file
  const { writeFileSync } = await import('fs')
  const testReport = `M6-S01 Spike: Test Results
Generated: ${new Date().toISOString()}

Summary:
  Passed: ${results.passed}/${results.total}
  Coverage: ${((results.passed / results.total) * 100).toFixed(1)}%

Results:
${results.results.map(r => `  ${r.passed ? '✓' : '✗'} ${r.test}: ${r.message}`).join('\n')}

Recommendation:
${results.failed === 0 
  ? '  ✓ Core models and validations work correctly'
  : '  ✗ Address test failures before proceeding'}
`
  
writeFileSync('/Users/quynguyen/Documents/CodingProjects/prebi-rating-ui/spike-m6-s01/test-results.txt', testReport)
  console.log('✓ Test results saved to test-results.txt\n')

  process.exit(results.failed > 0 ? 1 : 0)
}

main()