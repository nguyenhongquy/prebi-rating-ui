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

test('R2 preserves ordered Unicode text, independent labels, scope, and ordered references', () => {
  const letter = {
    title: 'Synthetic',
    salutation: 'Hello',
    introduction: 'Intro',
    reflection: {
      paragraphs: [{
        segments: [
          { display_id: 'S1', text: '  A\r\n', process_labels: [], scope: 'in_scope', scope_confidence: 'confirmed', boundary_uncertain: false },
          { display_id: 'S2', text: 'e\u0301 ', process_labels: [{ label: 'SW', confidence: 'confirmed' }, { label: 'UA', confidence: 'confirmed' }], scope: 'out_of_scope', scope_confidence: 'uncertain', boundary_uncertain: true },
          { display_id: 'S3', text: 'Ende  ', process_labels: [{ label: 'SW', confidence: 'confirmed' }, { label: 'UA', confidence: 'uncertain' }, { label: 'HA', confidence: 'confirmed' }], scope: 'uncertain', scope_confidence: 'confirmed', boundary_uncertain: false },
        ],
      }],
    },
    sections: [{
      heading: 'Feedback',
      paragraphs: [{ text: ' Keep this feedback.\r\n', references: ['S3', 'S1'] }, 'No reference.'],
    }],
    closing: 'Bye',
    signature: 'Team',
  }

  validateFeedbackReferences(letter)
  assert.deepEqual(getReflectionSegments(letter.reflection).map(segment => segment.text), [
    '  A\r\n',
    'e\u0301 ',
    'Ende  ',
  ])
  assert.deepEqual(getReflectionSegments(letter.reflection)[2].process_labels, [
    { label: 'SW', confidence: 'confirmed' },
    { label: 'UA', confidence: 'uncertain' },
    { label: 'HA', confidence: 'confirmed' },
  ])
  assert.deepEqual(getReflectionParagraphDisplayIds(letter.reflection), ['S1', 'S1', 'S1'])
  assert.equal(getFeedbackItemText(letter.sections[0].paragraphs[0]), ' Keep this feedback.\r\n')
  assert.deepEqual(getFeedbackItemReferences(letter.sections[0].paragraphs[0]), ['S3', 'S1'])
  assert.deepEqual(getFeedbackItemReferences(letter.sections[0].paragraphs[1]), [])
})

test('R2 rejects duplicate, dangling, invalid-order references and process labels', () => {
  const baseLetter = {
    title: 'Synthetic',
    salutation: 'Hello',
    introduction: 'Intro',
    sections: [{ heading: 'Feedback', paragraphs: [{ text: 'Reference.', references: ['S1'] }] }],
    closing: 'Bye',
    signature: 'Team',
  }

  assert.throws(() => validateFeedbackReferences(baseLetter), /unique available display IDs/)
  const segment = { display_id: 'S1', text: 'One.', process_labels: [], scope: 'in_scope', scope_confidence: 'confirmed', boundary_uncertain: false }
  const reflection = { paragraphs: [{ segments: [segment] }] }
  assert.throws(() => validateFeedbackReferences({
    ...baseLetter,
    reflection,
    sections: [{ heading: 'Feedback', paragraphs: [{ text: 'Reference.', references: ['S2'] }] }],
  }), /unique available display IDs/)
  assert.throws(() => validateFeedbackReferences({
    ...baseLetter, reflection,
    sections: [{ heading: 'Feedback', paragraphs: [{ text: 'Reference.', references: ['S1', 'S1'] }] }],
  }), /unique available display IDs/)
  assert.throws(() => validateFeedbackReferences({
    ...baseLetter, reflection: { paragraphs: [{ segments: [{ ...segment, display_id: 'S2' }] }] },
  }), /Invalid reflection segment/)
  for (const process_labels of [
    [{ label: 'SW', confidence: 'confirmed' }, { label: 'SW', confidence: 'uncertain' }],
    [{ label: 'SW', confidence: 'mixed' }],
  ]) {
    assert.throws(() => validateFeedbackReferences({
      ...baseLetter, reflection: { paragraphs: [{ segments: [{ ...segment, process_labels }] }] },
    }), /process label/)
  }
  assert.doesNotThrow(() => validateFeedbackReferences({
    ...baseLetter,
    sections: [{ heading: 'Feedback', paragraphs: ['Historical feedback only.'] }],
  }))
})
