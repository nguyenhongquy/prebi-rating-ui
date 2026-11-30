/**
 * M6-S01 Spike: Main Execution Script
 * 
 * Runs the complete feasibility spike:
 * 1. Validates TypeScript implementations
 * 2. Tests cross-language compatibility
 * 3. Generates spike report with recommendations
 * 4. Saves results for review
 */

import { AnalyticsCompatibilityTests } from './analyticsTests'
import { CompatibilityValidator } from './compatibilityValidator'
import * as fs from 'fs'
import * as path from 'path'

function main() {
  console.log('\n' + '='.repeat(80))
  console.log('M6-S01 ANALYTICS CORRECTIONS ARCHITECTURE - FEASIBILITY SPIKE')
  console.log('='.repeat(80) + '\n')

  // Phase 1: Run unit tests
  console.log('PHASE 1: Unit Tests')
  console.log('-'.repeat(40))
  const testResults = AnalyticsCompatibilityTests.runAll()
  console.log(`${testResults.passed}/${testResults.total} tests passed\n`)

  // Phase 2: Validate compatibility
  console.log('PHASE 2: Cross-Language Compatibility')
  console.log('-'.repeat(40))

  const pythonReference = {
    document_id: '550e8400-e29b-41d4-a716-446655440001',
    original_text: '😀 é text\nwith é',
    document_text: '😀 é text\nwith é',
    segments: [
      {
        segment_id: 's1',
        text: '😀 é ',
        char_offset_start: 0,
        char_offset_end: 5,
        order: 0,
        scope: 'uncertain',
        scope_confidence: 'uncertain',
        scope_explanation: 'Relevance is unclear.',
        boundary_uncertainty: 'The boundary is unclear.',
        process_labels: [
          { label: 'SW', source: 'llm', confidence: 'uncertain', explanation: 'Limited evidence.' },
          { label: 'UA', source: 'llm', confidence: 'confirmed', explanation: null },
        ],
        edit_history: [],
      },
      {
        segment_id: 's2',
        text: 'text\nwith é',
        char_offset_start: 5,
        char_offset_end: 16,
        order: 1,
        scope: 'in_scope',
        scope_confidence: 'confirmed',
        scope_explanation: null,
        boundary_uncertainty: null,
        process_labels: [],
        edit_history: [],
      },
    ],
    state: 'original',
    metadata: {
      schema_version: '1.0.0',
      codebook_version: '0.2.0',
      prompt_version: '1.1.0',
      model_identifier: 'test-model',
      analysis_timestamp: '2026-11-30T12:30:00Z',
    },
    next_segment_number: 3,
  }

  const roundTripResult = CompatibilityValidator.validateRoundTrip(pythonReference)
  if (roundTripResult.valid) {
    console.log('✓ Python-generated artifact can be parsed by TypeScript')
  } else {
    console.log('✗ Schema compatibility issues detected:')
    for (const error of roundTripResult.errors) {
      console.log(`  • ${error}`)
    }
  }
  console.log()

  // Phase 3: Run spike validation
  console.log('PHASE 3: Spike Validation')
  console.log('-'.repeat(40))

  const validation = CompatibilityValidator.runSpikeValidation()

  console.log(
    `Schema Match:        ${validation.schema_match ? '✓ PASS' : '✗ FAIL'}`
  )
  console.log(
    `Corrections Work:    ${validation.corrections_work ? '✓ PASS' : '✗ FAIL'}`
  )
  console.log(`Test Coverage:       ${validation.test_coverage.toFixed(1)}%`)

  if (validation.blocking_issues.length > 0) {
    console.log('\n⚠ Blocking Issues:')
    for (const issue of validation.blocking_issues) {
      console.log(`  • ${issue}`)
    }
  }

  console.log('\n📋 Recommendations:')
  for (const rec of validation.recommendations) {
    console.log(`  • ${rec}`)
  }
  console.log()

  // Phase 4: Generate report
  console.log('PHASE 4: Generating Report')
  console.log('-'.repeat(40))

  const report = CompatibilityValidator.generateReport()
  console.log(report)

  // Save report to file
  const reportPath = path.join(__dirname, 'spike-report.txt')
  fs.writeFileSync(reportPath, report)
  console.log(`\n✓ Report saved to spike-report.txt\n`)

  // Create summary JSON
  const summary = {
    timestamp: new Date().toISOString(),
    validation,
    test_results: {
      total: testResults.total,
      passed: testResults.passed,
      failed: testResults.failed,
      coverage: validation.test_coverage,
    },
    recommendations: validation.recommendations,
    next_steps: [
      'Review spike report and test results',
      'Share findings with M6 decision maker',
      'Make M6-D01 decision',
      'Update parent issue #14 with decision',
    ],
  }

  const summaryPath = path.join(__dirname, 'spike-summary.json')
  fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2))
  console.log(`✓ Summary saved to spike-summary.json\n`)

  // Print next steps
  console.log('═'.repeat(80))
  console.log('NEXT STEPS')
  console.log('═'.repeat(80))
  console.log()
  for (const step of summary.next_steps) {
    console.log(`• ${step}`)
  }
  console.log()

  // Final status
  const success = validation.blocking_issues.length === 0
  console.log('═'.repeat(80))
  if (success) {
    console.log('✓ SPIKE COMPLETED SUCCESSFULLY')
  } else {
    console.log('⚠ SPIKE COMPLETED WITH ISSUES')
  }
  console.log('═'.repeat(80) + '\n')

  process.exit(success ? 0 : 1)
}

main()
