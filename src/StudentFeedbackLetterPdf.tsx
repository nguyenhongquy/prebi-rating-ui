import { Document, Link, Page, Text, View } from '@react-pdf/renderer'
import { FIXED_FEEDBACK_DISCLOSURE } from './feedbackLetterConfiguration'
import type { AnnotatedStudentSegment } from './studentFeedbackProjection'
import type { StudentLetterPresentation } from './studentLetterPresentation'
import { letterHyphenation, letterText } from './studentLetterText'
import { isDemoBuild } from './demoMode'

const colors = { SW: '#F6D6D6', UA: '#D8ECD9', HA: '#D8E6FA' } as const
const labels = { SW: 'Situationswahrnehmung', UA: 'Ursachenanalyse', HA: 'Handlungsalternativen' } as const

function Segment({ segment }: { segment: AnnotatedStudentSegment }) {
  const scope = segment.scope === 'in_scope' ? 'Im Fokus' : segment.scope === 'out_of_scope' ? 'Außerhalb des Fokus' : 'Fokus ungewiss'
  return <>
    <View id={segment.display_id} minPresenceAhead={64} wrap={false} style={{ height: 0 }} />
    <View style={{ marginBottom: 8 }}>
      <Text fixed style={{ fontSize: 9, marginBottom: 3 }}>
        {segment.display_id} · {scope}
        {segment.scope_confidence === 'uncertain' ? ' · Fokus-Zuordnung ungewiss' : ''}
        {segment.boundary_uncertain ? ' · Segmentgrenze ungewiss' : ''}
        {segment.process_labels.length === 0 ? ' · Keine Prozesskategorie zugeordnet' : ''}
        {segment.process_labels.map(item => <Text key={item.label} style={{ backgroundColor: colors[item.label] }}>
          {' · '}{item.label}{item.confidence === 'uncertain' ? ' · ungewiss' : ''}
        </Text>)}
      </Text>
      <Text hyphenationCallback={letterHyphenation} style={segment.process_labels.length === 1
        ? { backgroundColor: colors[segment.process_labels[0].label] } : {}}>
        {letterText(segment.text)}
      </Text>
    </View>
  </>
}

export default function StudentFeedbackLetterPdf({ presentation }: { presentation: StudentLetterPresentation }) {
  const { configuration: config, content } = presentation
  const optional = (value: string) => value.trim() !== ''
  return <Document title={isDemoBuild ? 'DEMO - Synthetische Rückmeldung' : 'Rückmeldung zur Reflexion'} author="PReBi">
    <Page size="A4" style={{ fontFamily: 'PReBiFigtree', fontSize: 11, lineHeight: 1.4, paddingTop: 48, paddingBottom: 48, paddingHorizontal: 48, color: '#000000' }}>
      <Text fixed style={{ position: 'absolute', top: 810, right: 48, fontSize: 9 }}
        render={({ pageNumber, totalPages }) => `Seite ${pageNumber} / ${totalPages}`} />
      {isDemoBuild && <Text fixed style={{ fontSize: 11, marginBottom: 8 }}>DEMO – synthetisches Beispiel, keine echte Rückmeldung</Text>}
      <Text style={{ fontSize: 10, marginBottom: 8 }}>PReBi · {presentation.reflectionLabel}</Text>
      <Text minPresenceAhead={50} hyphenationCallback={letterHyphenation} style={{ fontSize: 17, marginBottom: 12 }}>{letterText(config.title)}</Text>
      {optional(config.salutation) && <Text hyphenationCallback={letterHyphenation} style={{ marginBottom: 8 }}>{letterText(config.salutation)}</Text>}
      {optional(config.introduction) && <Text hyphenationCallback={letterHyphenation} style={{ marginBottom: 12 }}>{letterText(config.introduction)}</Text>}
      {content.scope === 'annotated_reflection_and_feedback' && <>
        <Text minPresenceAhead={72} hyphenationCallback={letterHyphenation} style={{ fontSize: 14, marginBottom: 7 }}>{letterText(config.reflection_heading)}</Text>
        <Text minPresenceAhead={45} style={{ fontSize: 9, marginBottom: 8 }}>
          {Object.entries(labels).map(([key, value]) => `${key}: ${value}`).join(' · ')}
        </Text>
        {content.segments.map(segment => <Segment key={segment.display_id} segment={segment} />)}
      </>}
      {content.sections.map(section => <View key={section.category} style={{ marginTop: 10 }}>
        <Text minPresenceAhead={45} hyphenationCallback={letterHyphenation} style={{ fontSize: 14, marginBottom: 6 }}>{letterText(config.section_headings[section.category])}</Text>
        {'messages' in section
          ? section.messages.map((message, index) => <Text key={index} hyphenationCallback={letterHyphenation} style={{ marginBottom: 6 }}>• {letterText(message)}</Text>)
          : section.items.map((item, index) => <Text key={index} hyphenationCallback={letterHyphenation} style={{ marginBottom: 6 }}>
            • {letterText(item.message)}
            {item.references.map(reference => <Text key={reference}> <Link src={`#${reference}`} style={{ color: '#000000', textDecoration: 'underline' }}>{reference}</Link></Text>)}
          </Text>)}
      </View>)}
      {optional(config.closing) && <Text hyphenationCallback={letterHyphenation} style={{ marginTop: 12 }}>{letterText(config.closing)}</Text>}
      {optional(config.signature) && <Text hyphenationCallback={letterHyphenation} style={{ marginTop: 4 }}>{letterText(config.signature)}</Text>}
      <Text style={{ fontSize: 9, marginTop: 14 }}>{FIXED_FEEDBACK_DISCLOSURE}</Text>
    </Page>
  </Document>
}
