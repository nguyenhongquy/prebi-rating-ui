// Supplement to the validated reference_scoring dimensions from the frozen WP01 rubric.
export const frozenRubricContext = {
  rubric_id: 'unterrichtsreflexion-expert',
  version: '1.2.0',
  level: 'document',
  scale: {
    min: 0,
    max: 3,
    anchors: [0, 1, 2, 3],
    interpretation: 'Ordinal verankerte Dokumentbewertung mit vier Hauptankern und drei operational definierten Zwischenwerten. Halbschritte sind eine Bewertungskonvention, kein Nachweis intervallskalierter Messung.',
    step: 0.5,
    allowed_scores: [0, 0.5, 1, 1.5, 2, 2.5, 3],
    intermediate_scores: [0.5, 1.5, 2.5],
  },
  glossary: {
    bedeutsame_und_reflexionsrelevante_situation: 'Ein konkreter Unterrichts-, Handlungs- oder Interaktionsmoment mit erkennbarem Potenzial zur professionellen Reflexion. Bedeutsamkeit kann sich aus Lernprozessen, Spannungen, Entscheidungen, Routinen oder pädagogischen Dilemmata ergeben; ein außergewöhnlicher Routinebruch ist nicht erforderlich.',
    tiefenstrukturen_und_ursachenanalyse: 'Erklärende oder interpretierende Auseinandersetzung mit Bedingungen, Motiven, Mechanismen und Zusammenhängen des Unterrichtsgeschehens, die über eine bloße Beschreibung hinausgeht. Beobachtungen, Perspektivwechsel, professionelles Wissen und Theorien können die Analyse stützen.',
    handlungsalternativen: 'Konkrete oder begründet abgeleitete Optionen für zukünftiges professionelles Handeln, einschließlich begründeter Beibehaltung oder Anpassung bisheriger Vorgehensweisen.',
    core_reflections: 'Reflexion über persönliche Werte, Überzeugungen, professionelle Identität, Ideale oder Kernqualitäten und deren Bedeutung für das eigene pädagogische Handeln. Ein möglicher, aber nicht obligatorischer Weg zu vertiefter Reflexion.',
    analyse_und_reflexion: 'Unterrichtsanalyse untersucht und interpretiert Unterrichtsgeschehen. Professionelle Reflexion setzt die Erkenntnisse in Bezug zu pädagogischen Entscheidungen, eigenem Handeln oder professionellen Orientierungen; explizite Identitätsreflexion ist nicht in jeder Dimension oder auf jeder Stufe erforderlich.',
  },
  assessment_principles: {
    unit: 'Gesamtes Reflexionsdokument; relevante Textstellen können gemeinsam eine Leistung belegen.',
    segment_evidence: 'Segmentlabels A/B/C sind Hinweise auf lokalisierte Evidenz, keine Dokumentnoten. Häufigkeiten, Mittelwerte, Mehrheits- oder Maximalwerte bestimmen die Dokumentnote nicht.',
    synthesis_criteria: {
      demonstrated_depth: 'Welche Qualität der dimensionsspezifischen Reflexionsleistung ist tatsächlich belegt?',
      development: 'Wie konkret, nachvollziehbar und hinreichend ausgearbeitet sind die relevanten Beiträge?',
      integrative_coherence: 'Wie sinnvoll beziehen sich einschlägige Aussagen und Belege aufeinander? Nicht jede Dimension verlangt eine vollständige SW-UA-HA-Kette.',
    },
    decision_rule: 'Bewerte jede Dimension anhand des vollständigen Dokuments. Ermittle zuerst den höchsten vollständig durch die Gesamtevidenz gestützten Hauptanker (0, 1, 2 oder 3). Vergib einen Zwischenwert nur dann, wenn der niedrigere Hauptanker erfüllt ist und konkrete Merkmale des nächsthöheren Ankers erkennbar, dessen Anforderungen insgesamt aber noch nicht hinreichend erfüllt sind. Vergib den nächsthöheren ganzzahligen Wert nur, wenn dessen Anforderungen hinreichend belegt sind. Keine mechanische Aggregation von Segmentlabels; fehlende Evidenz nicht ergänzen.',
    evidence_requirements: 'Begründe jede Bewertung durch konkrete Textbezüge und benenne wesentliche Grenzen oder Unsicherheiten. Fehlende Leistungen dürfen nur aus dem vollständig vorliegenden Dokument beurteilt werden.',
    scoring_precision: 'Zulässige Scores ausschließlich 0, 0.5, 1, 1.5, 2, 2.5, 3. Zwischenwerte sind begründungspflichtige Urteile zwischen benachbarten Hauptankern; sie entstehen nicht durch Mittelung, Rundung oder arithmetische Interpolation von Segmentwerten. Diese Auflösung ist eine operationale Konvention und muss hinsichtlich Übereinstimmung und Stabilität empirisch geprüft werden.',
    intermediate_score_rule: {
      '0.5': 'Anker 0 ist erfüllt; einzelne nachvollziehbare Merkmale von Anker 1 sind vorhanden, reichen für Anker 1 insgesamt aber nicht aus.',
      '1.5': 'Anker 1 ist erfüllt; einzelne nachvollziehbare Merkmale von Anker 2 sind vorhanden, reichen für Anker 2 insgesamt aber nicht aus.',
      '2.5': 'Anker 2 ist erfüllt; einzelne nachvollziehbare Merkmale von Anker 3 sind vorhanden, reichen für Anker 3 insgesamt aber nicht aus.',
      justification: 'Bei Zwischenwerten konkret benennen, welche Anforderungen des unteren Ankers erfüllt sind, welche Merkmale des oberen Ankers erkennbar sind und was zur vollen Erfüllung fehlt.',
    },
  },
}
