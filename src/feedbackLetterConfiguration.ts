export type FeedbackLetterConfiguration = {
  title: string
  salutation: string
  introduction: string
  reflection_heading: string
  section_headings: {
    strengths: string
    weaknesses: string
    suggestions: string
  }
  closing: string
  signature: string
}

export const FIXED_FEEDBACK_DISCLOSURE = 'Diese Rückmeldung wurde KI-gestützt erstellt und von einer Lehrperson zur Weitergabe freigegeben.'

export function defaultFeedbackLetterConfiguration(): FeedbackLetterConfiguration {
  return {
    title: 'Ihre Reflexion im Blick',
    salutation: 'Liebe Studentin, lieber Student,',
    introduction: 'diese Rückmeldung soll Sie dabei unterstützen, Ihre Unterrichtsreflexion weiterzuentwickeln.',
    reflection_heading: 'Ihre annotierte Reflexion',
    section_headings: {
      strengths: 'Stärken der Reflexion',
      weaknesses: 'Anregungen zur Weiterentwicklung',
      suggestions: 'Vorschläge für nächste Schritte',
    },
    closing: 'Mit freundlichen Grüßen',
    signature: 'Ihr PReBi-Team',
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function exactKeys(value: Record<string, unknown>, keys: string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key))
}

function text(value: unknown, limit: number, required = false): value is string {
  return typeof value === 'string'
    && Array.from(value).length <= limit
    && (!required || value.trim().length > 0)
    && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/u.test(value)
    && !/<\/?[A-Za-z][^>]*>/u.test(value)
}

export function parseFeedbackLetterConfiguration(value: unknown): FeedbackLetterConfiguration {
  if (!isRecord(value)
    || !exactKeys(value, ['title', 'salutation', 'introduction', 'reflection_heading', 'section_headings', 'closing', 'signature'])
    || !isRecord(value.section_headings)
    || !exactKeys(value.section_headings, ['strengths', 'weaknesses', 'suggestions'])
    || !text(value.title, 120, true)
    || !text(value.salutation, 200)
    || !text(value.introduction, 2000)
    || !text(value.reflection_heading, 120, true)
    || !text(value.section_headings.strengths, 120, true)
    || !text(value.section_headings.weaknesses, 120, true)
    || !text(value.section_headings.suggestions, 120, true)
    || !text(value.closing, 1000)
    || !text(value.signature, 500)) {
    throw new Error('Ungültige Briefkonfiguration.')
  }
  return {
    title: value.title,
    salutation: value.salutation,
    introduction: value.introduction,
    reflection_heading: value.reflection_heading,
    section_headings: {
      strengths: value.section_headings.strengths,
      weaknesses: value.section_headings.weaknesses,
      suggestions: value.section_headings.suggestions,
    },
    closing: value.closing,
    signature: value.signature,
  }
}
