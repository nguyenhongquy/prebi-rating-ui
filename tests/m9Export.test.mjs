import assert from 'node:assert/strict'
import test from 'node:test'

const {
  getFeedbackItemReferences,
  getFeedbackItemText,
  getReflectionParagraphDisplayIds,
  getReflectionSegments,
  getRenderableSections,
  validateFeedbackReferences,
} = await import(process.env.PREBI_M9_FEEDBACK_MODULE)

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

test('ordered reflection text, annotations, and multiple display references are retained', () => {
  const letter = {
    title: 'Synthetic',
    salutation: 'Hello',
    introduction: 'Intro',
    reflection: {
      paragraphs: [{
        segments: [
          { text: ' First exact segment. ', annotations: [{ category: 'SW', confidence: 'confirmed' }], scope: 'in-scope' },
          { text: 'Second exact segment.', annotations: [{ category: 'UA', confidence: 'mixed' }], scope: 'in-scope' },
        ],
      }],
    },
    sections: [{
      heading: 'Feedback',
      paragraphs: [{ text: 'Keep this feedback.', references: [2, 1] }, 'No reference.'],
    }],
    closing: 'Bye',
    signature: 'Team',
  }

  validateFeedbackReferences(letter)
  assert.deepEqual(getReflectionSegments(letter.reflection).map(segment => segment.text), [
    ' First exact segment. ',
    'Second exact segment.',
  ])
  assert.deepEqual(getReflectionSegments(letter.reflection)[1].annotations, [
    { category: 'UA', confidence: 'mixed' },
  ])
  assert.deepEqual(getReflectionParagraphDisplayIds(letter.reflection), [1, 1])
  assert.equal(getFeedbackItemText(letter.sections[0].paragraphs[0]), 'Keep this feedback.')
  assert.deepEqual(getFeedbackItemReferences(letter.sections[0].paragraphs[0]), [2, 1])
  assert.deepEqual(getFeedbackItemReferences(letter.sections[0].paragraphs[1]), [])
})

test('invalid or feedback-only reflection references fail before PDF rendering', () => {
  const baseLetter = {
    title: 'Synthetic',
    salutation: 'Hello',
    introduction: 'Intro',
    sections: [{ heading: 'Feedback', paragraphs: [{ text: 'Reference.', references: [1] }] }],
    closing: 'Bye',
    signature: 'Team',
  }

  assert.throws(() => validateFeedbackReferences(baseLetter), /outside the available display IDs/)
  assert.throws(() => validateFeedbackReferences({
    ...baseLetter,
    reflection: { paragraphs: [{ segments: [{ text: 'One.', annotations: [], scope: 'in-scope' }] }] },
    sections: [{ heading: 'Feedback', paragraphs: [{ text: 'Reference.', references: [2] }] }],
  }), /outside the available display IDs/)
  assert.doesNotThrow(() => validateFeedbackReferences({
    ...baseLetter,
    sections: [{ heading: 'Feedback', paragraphs: ['Historical feedback only.'] }],
  }))
})
