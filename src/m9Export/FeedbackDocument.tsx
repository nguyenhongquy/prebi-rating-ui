import { Font, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer'
import type { FeedbackLetter } from './feedback'
import { getRenderableSections } from './feedback'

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
  section: { marginBottom: 12 },
  heading: { marginBottom: 5, fontSize: 13, lineHeight: 1.2, fontWeight: 700, color: '#002d20' },
  paragraph: { marginBottom: 7, textAlign: 'left' },
  closing: { marginTop: 5, marginBottom: 8 },
  signature: { fontWeight: 600 },
})

const disclosureText = 'Diese Rückmeldung wurde KI-gestützt erstellt und von einer Lehrperson zur Weitergabe freigegeben.'

export function FeedbackPage({ letter }: { letter: FeedbackLetter }) {
  const sections = getRenderableSections(letter.sections)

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
        <Text style={styles.prototypeLabel}>VORLÄUFIGE RÜCKMELDUNG · SYNTHETISCHE DATEN</Text>
        <Text style={styles.title}>{letter.title}</Text>
        <Text style={styles.audience}>Rückmeldung für Studierende</Text>
        <Text style={styles.salutation}>{letter.salutation}</Text>
        <Text style={styles.introduction}>{letter.introduction}</Text>

        {sections.map(section => (
          <View key={section.heading} style={styles.section}>
            <Text style={styles.heading} minPresenceAhead={36}>{section.heading}</Text>
            {section.paragraphs.filter(paragraph => paragraph.trim().length > 0).map((paragraph, index) => (
              <Text key={`${section.heading}-${index}`} style={styles.paragraph}>{paragraph}</Text>
            ))}
          </View>
        ))}

        <Text style={styles.closing}>{letter.closing}</Text>
        <Text style={styles.signature}>{letter.signature}</Text>
    </Page>
  )
}
