import { Fragment } from 'react'
import { Font, Image, Link, Page, StyleSheet, Text, View } from '@react-pdf/renderer'
import type { AnnotationConfidence, FeedbackLetter, ReflectionAnnotation, ReflectionSegment } from './feedback'
import {
  getFeedbackItemReferences,
  getFeedbackItemText,
  getReflectionParagraphDisplayIds,
  getReflectionSegments,
  getRenderableSections,
} from './feedback'

const fontPath = '/fonts/Figtree/Figtree-'

Font.register({
  family: 'Figtree',
  fonts: [
    { src: `${fontPath}Regular.ttf`, fontWeight: 400 },
    { src: `${fontPath}Medium.ttf`, fontWeight: 500 },
    { src: `${fontPath}SemiBold.ttf`, fontWeight: 600 },
    { src: `${fontPath}Bold.ttf`, fontWeight: 700 },
  ],
})
Font.registerHyphenationCallback(word => [word])

const styles = StyleSheet.create({
  page: {
    paddingTop: 112,
    paddingHorizontal: 56,
    paddingBottom: 78,
    fontFamily: 'Figtree',
    fontSize: 10.5,
    lineHeight: 1.42,
    color: '#000000',
  },
  header: {
    position: 'absolute',
    top: 24,
    left: 56,
    right: 56,
    height: 48,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  phLogo: { width: 187, height: 38, objectFit: 'contain' },
  prebiLogo: { width: 85, height: 42, objectFit: 'contain' },
  headerRule: {
    position: 'absolute',
    top: 83,
    left: 56,
    right: 56,
    borderBottomWidth: 0.5,
    borderBottomColor: '#c5cec8',
  },
  footerRule: {
    position: 'absolute',
    top: 783,
    left: 56,
    right: 56,
    borderBottomWidth: 0.5,
    borderBottomColor: '#c5cec8',
  },
  footer: {
    position: 'absolute',
    left: 56,
    right: 56,
    top: 792,
    height: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pageNumber: { position: 'absolute', top: 800, right: 56, width: 36, textAlign: 'right', fontSize: 8, color: '#505b56' },
  onion: { width: 26, height: 26, objectFit: 'contain' },
  disclosure: { flexGrow: 1, flexShrink: 1, fontSize: 7.5, lineHeight: 1.25, color: '#505b56' },
  prototypeLabel: {
    marginBottom: 6,
    fontSize: 8,
    fontWeight: 600,
    color: '#505b56',
    letterSpacing: 0.5,
  },
  title: { marginBottom: 4, fontSize: 24, lineHeight: 1.15, fontWeight: 700, color: '#002d20' },
  audience: { marginBottom: 18, color: '#505b56' },
  salutation: { marginBottom: 8 },
  introduction: { marginBottom: 12 },
  reflectionHeading: { marginTop: 4, marginBottom: 5, fontSize: 14, lineHeight: 1.2, fontWeight: 700, color: '#002d20' },
  legend: { marginBottom: 9, padding: 6, backgroundColor: '#f3f5f3', borderWidth: 0.5, borderColor: '#c5cec8' },
  legendRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5 },
  legendText: { fontSize: 7.5, lineHeight: 1.3, color: '#27312c' },
  legendBadge: { fontSize: 7, fontWeight: 700, borderWidth: 0.5, borderColor: '#64716a', paddingHorizontal: 2, borderRadius: 2 },
  segmentAnchor: { height: 0 },
  reflectionParagraph: { marginBottom: 8, textAlign: 'left' },
  displayId: {
    fontSize: 8,
    fontWeight: 700,
    color: '#26332c',
    backgroundColor: '#ffffff',
    borderWidth: 0.6,
    borderColor: '#64716a',
    borderRadius: 2,
    paddingHorizontal: 2.5,
  },
  categoryBadge: { fontSize: 7, fontWeight: 700, borderWidth: 0.5, borderRadius: 2, paddingHorizontal: 2, marginRight: 1 },
  annotationSeparator: { fontSize: 8, color: '#59645e' },
  scopeBadge: {
    fontSize: 7,
    fontWeight: 700,
    color: '#27312c',
    backgroundColor: '#e8ece9',
    borderWidth: 0.5,
    borderColor: '#64716a',
    borderRadius: 2,
    paddingHorizontal: 2,
    marginRight: 1,
  },
  uncertainBadge: { backgroundColor: '#ffffff' },
  feedbackItem: { marginBottom: 7 },
  referenceRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4, marginTop: 2 },
  referenceLabel: { fontSize: 8, color: '#505b56' },
  referenceLink: { color: '#002d20', textDecoration: 'underline' },
  section: { marginBottom: 12 },
  heading: { marginBottom: 5, fontSize: 13, lineHeight: 1.2, fontWeight: 700, color: '#002d20' },
  paragraph: { marginBottom: 7, textAlign: 'left' },
  closing: { marginTop: 5, marginBottom: 8 },
  signature: { fontWeight: 600 },
})

const disclosureText = 'Diese Rückmeldung wurde KI-gestützt erstellt und von einer Lehrperson zur Weitergabe freigegeben.'

const categoryColors = {
  SW: { color: '#762e38', backgroundColor: '#f5dadd', borderColor: '#9b5962' },
  UA: { color: '#285d38', backgroundColor: '#deeddf', borderColor: '#62866a' },
  HA: { color: '#294c78', backgroundColor: '#dce8f6', borderColor: '#6883a4' },
} satisfies Record<ReflectionAnnotation['label'], { color: string; backgroundColor: string; borderColor: string }>

function getConfidenceMarker(confidence: AnnotationConfidence): string {
  if (confidence === 'uncertain') return '?'
  return ''
}

function getSegmentBackground(segment: ReflectionSegment): string | undefined {
  if (segment.scope !== 'in_scope' || segment.scope_confidence !== 'confirmed' || segment.process_labels.length !== 1) return undefined
  const [annotation] = segment.process_labels
  return annotation.confidence === 'confirmed' ? categoryColors[annotation.label].backgroundColor : undefined
}

function getScopeMarkers(segment: ReflectionSegment): string[] {
  const markers: string[] = []
  if (segment.process_labels.length === 0) markers.push('Ø')
  if (segment.scope === 'out_of_scope') markers.push('A')
  if (segment.scope === 'uncertain') markers.push('U?')
  if (segment.scope_confidence === 'uncertain') markers.push('K?')
  if (segment.boundary_uncertain) markers.push('G?')
  return markers
}

function getAnchorId(displayId: string): string {
  return `reflection-segment-${displayId}`
}

export function FeedbackPage({ letter }: { letter: FeedbackLetter }) {
  const sections = getRenderableSections(letter.sections)
  const paragraphIds = getReflectionParagraphDisplayIds(letter.reflection)
  const paragraphDisplayIds = new Map(getReflectionSegments(letter.reflection).map((segment, index) => [
    segment.display_id, paragraphIds[index],
  ]))

  return (
    <Page size="A4" style={styles.page}>
      <View fixed style={styles.header}>
        <Image src="/ph-ludwigsburg-logo.png" style={styles.phLogo} />
        <Image src="/PReBi_Logo.png" style={styles.prebiLogo} />
      </View>
      <View fixed style={styles.headerRule} />
      <View fixed style={styles.footerRule} />
      <View fixed style={styles.footer}>
        <Image src="/ap4_onion.png" style={styles.onion} />
        <Text style={styles.disclosure}>{disclosureText}</Text>
      </View>
      <Text
        fixed
        style={styles.pageNumber}
        render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`}
      />
      <Text style={styles.prototypeLabel}>VORLÄUFIGE RÜCKMELDUNG · SYNTHETISCHE DATEN</Text>
      <Text style={styles.title}>{letter.title}</Text>
      <Text style={styles.audience}>Rückmeldung für Studierende</Text>
      <Text style={styles.salutation}>{letter.salutation}</Text>
      <Text style={styles.introduction}>{letter.introduction}</Text>

      {letter.reflection && (
        <View>
          <Text style={styles.reflectionHeading} minPresenceAhead={36}>Ihre Reflexion mit Markierungen</Text>
          <View style={styles.legend}>
            <View style={styles.legendRow}>
              <Text style={[styles.legendBadge, { color: categoryColors.SW.color, backgroundColor: categoryColors.SW.backgroundColor, borderColor: categoryColors.SW.borderColor }]}>SW</Text>
              <Text style={styles.legendText}>Situationswahrnehmung</Text>
              <Text style={[styles.legendBadge, { color: categoryColors.UA.color, backgroundColor: categoryColors.UA.backgroundColor, borderColor: categoryColors.UA.borderColor }]}>UA</Text>
              <Text style={styles.legendText}>Ursachenanalyse</Text>
              <Text style={[styles.legendBadge, { color: categoryColors.HA.color, backgroundColor: categoryColors.HA.backgroundColor, borderColor: categoryColors.HA.borderColor }]}>HA</Text>
              <Text style={styles.legendText}>Handlungsalternativen</Text>
            </View>
            <Text style={styles.legendText}>? Prozesskategorie unsicher · Ø Ohne Prozesskategorie · A Außerhalb des Annotationsumfangs · U? Annotationsumfang unklar</Text>
            <Text style={styles.legendText}>K? Sicherheit der Umfangszuordnung unklar · G? Segmentgrenze unsicher · Ohne Umfangsmarker: innerhalb, Umfangszuordnung bestätigt</Text>
          </View>

          {letter.reflection.paragraphs.map((paragraph, paragraphIndex) => {
            const paragraphDisplayId = paragraph.segments[0]?.display_id
            return (
              <Fragment key={`reflection-paragraph-${paragraphIndex}`}>
                {paragraphDisplayId && <View id={getAnchorId(paragraphDisplayId)} minPresenceAhead={18} style={styles.segmentAnchor} />}
                <Text style={styles.reflectionParagraph}>
                  {paragraph.segments.map(segment => {
                    const displayId = segment.display_id
                    const backgroundColor = getSegmentBackground(segment)

                    return (
                      <Text
                        key={getAnchorId(displayId)}
                        style={backgroundColor ? { backgroundColor } : undefined}
                      >
                        <Text style={styles.displayId}>{displayId}</Text>
                        <Text style={styles.annotationSeparator}> · </Text>
                        {segment.process_labels.map(annotation => {
                          const colors = categoryColors[annotation.label]
                          const marker = `${annotation.label}${getConfidenceMarker(annotation.confidence)}`
                          return (
                            <Fragment key={`${displayId}-${annotation.label}`}>
                              <Text
                                style={[
                                  styles.categoryBadge,
                                  { color: colors.color, backgroundColor: colors.backgroundColor, borderColor: colors.borderColor },
                                  annotation.confidence === 'uncertain' ? styles.uncertainBadge : undefined,
                                ]}
                              >
                                {marker}
                              </Text>
                              <Text style={styles.annotationSeparator}>{'\u00a0'}</Text>
                            </Fragment>
                          )
                        })}
                        {getScopeMarkers(segment).map(marker => (
                          <Fragment key={marker}>
                            <Text style={styles.scopeBadge}>{marker}</Text>
                            <Text style={styles.annotationSeparator}>{'\u00a0'}</Text>
                          </Fragment>
                        ))}
                        <Text style={styles.annotationSeparator}> · </Text>
                        {segment.text}
                      </Text>
                    )
                  })}
                </Text>
              </Fragment>
            )
          })}
        </View>
      )}

      {sections.map(section => (
        <View key={section.heading} style={styles.section}>
          <Text style={styles.heading} minPresenceAhead={36}>{section.heading}</Text>
          {section.paragraphs.filter(item => getFeedbackItemText(item).trim().length > 0).map((item, index) => {
            const references = getFeedbackItemReferences(item)
            return (
              <View key={`${section.heading}-${index}`} style={styles.feedbackItem}>
                <Text style={styles.paragraph}>{getFeedbackItemText(item)}</Text>
                {references.length > 0 && (
                  <View style={styles.referenceRow}>
                    <Text style={styles.referenceLabel}>Bezug:</Text>
                    {references.map(reference => (
                      <Link
                        key={reference}
                        src={`#${getAnchorId(paragraphDisplayIds.get(reference)!)}`}
                        style={styles.referenceLink}
                      >
                        <Text style={styles.displayId}>{reference}</Text>
                      </Link>
                    ))}
                  </View>
                )}
              </View>
            )
          })}
        </View>
      ))}

      <Text style={styles.closing}>{letter.closing}</Text>
      <Text style={styles.signature}>{letter.signature}</Text>
    </Page>
  )
}
