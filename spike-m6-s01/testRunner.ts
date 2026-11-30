/**
 * M6-S01 Spike: Test Runner
 * Executes all tests and generates a report
 */

import { AnalyticsCompatibilityTests } from './analyticsTests'

function main() {
  console.log('='.repeat(80))
  console.log('M6-S01 Analytics Corrections Spike - TypeScript Prototype Test Suite')
  console.log('='.repeat(80))
  console.log()

  const results = AnalyticsCompatibilityTests.runAll()

  console.log(`Test Results: ${results.passed}/${results.total} passed`)
  console.log()

  for (const result of results.results) {
    const status = result.passed ? '✓ PASS' : '✗ FAIL'
    console.log(`${status}: ${result.test}`)
    console.log(`  ${result.message}`)
  }

  console.log()
  console.log('='.repeat(80))
  console.log(
    `Summary: ${results.passed} passed, ${results.failed} failed out of ${results.total} tests`
  )
  console.log('='.repeat(80))

  process.exit(results.failed > 0 ? 1 : 0)
}

main()
