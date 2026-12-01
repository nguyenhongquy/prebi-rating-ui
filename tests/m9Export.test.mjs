import assert from 'node:assert/strict'
import test from 'node:test'

const { getRenderableSections } = await import(process.env.PREBI_M9_FEEDBACK_MODULE)

test('empty sections are omitted without altering any non-empty feedback text', () => {
  const sections = [
    { heading: 'Empty', paragraphs: ['', ' \n\t'] },
    { heading: 'Feedback', paragraphs: [' Keep this wording. ', 'Second paragraph — unchanged.'] },
  ]
  const result = getRenderableSections(sections)
  assert.deepEqual(result, [sections[1]])
  assert.deepEqual(sections[1].paragraphs, [' Keep this wording. ', 'Second paragraph — unchanged.'])
})

test('sections with no paragraphs or whitespace-only paragraphs are omitted', () => {
  assert.deepEqual(getRenderableSections([
    { heading: 'No paragraphs', paragraphs: [] },
    { heading: 'Whitespace', paragraphs: ['\t', '\n'] },
  ]), [])
})
