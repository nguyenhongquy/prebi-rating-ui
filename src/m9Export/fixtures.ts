import type { FeedbackLetter } from './feedback'

const longReflectionText = 'Diese längere synthetische Passage prüft den Textfluss eines einzelnen markierten Segments über Zeilen und Seiten hinweg. Der Wortlaut bleibt unverändert; die Segmentkennung verweist weiterhin auf den Beginn der Passage. '.repeat(80)
const syntheticInternalMetadata = { provenance: 'INTERNAL_SENTINEL_NOT_FOR_STUDENTS' }

export const feedbackFixtures = {
  short: {
    title: 'Ihre Reflexion im Blick',
    salutation: 'Liebe Studentin, lieber Student,',
    introduction: 'Vielen Dank für Ihre durchdachte Reflexion. Sie benennen konkrete Beobachtungen und leiten daraus nachvollziehbare Überlegungen ab.',
    sections: [
      {
        heading: 'Stärken der Reflexion',
        paragraphs: ['Sie beschreiben die Situation klar und beziehen die Reaktionen der Lernenden in Ihre Überlegungen ein.'],
      },
      {
        heading: 'Anregungen zur Weiterentwicklung',
        paragraphs: ['Ergänzen Sie bei einer ähnlichen Situation, woran Sie den Lernerfolg erkennen möchten.'],
      },
      {
        heading: 'Vorschläge für nächste Schritte',
        paragraphs: ['Formulieren Sie vorab eine konkrete Beobachtungsfrage für die nächste Unterrichtsstunde.'],
      },
    ],
    closing: 'Mit freundlichen Grüßen',
    signature: 'Ihr PReBi-Team',
  },
  long: {
    title: 'Ihre Reflexion im Blick',
    salutation: 'Liebe Studentin, lieber Student,',
    introduction: 'Diese ausführliche Muster-Rückmeldung enthält ausschließlich erfundene Beispiele. Die Absätze prüfen Seitenumbrüche, den Erhalt längerer Texte und die fortlaufende Gestaltung mehrseitiger Briefe.',
    sections: [
      {
        heading: 'Stärken der Reflexion',
        paragraphs: [
          'Sie beschreiben die Unterrichtssituation aus einer klar erkennbaren Perspektive und unterscheiden dabei zwischen Ihrer Planung und dem tatsächlichen Verlauf. Diese genaue Beobachtung macht nachvollziehbar, an welchen Stellen die Lernenden anders reagiert haben als erwartet. Besonders hilfreich ist, dass Sie mehrere konkrete Gesprächsbeiträge erwähnen und nicht nur einen allgemeinen Eindruck schildern. Dadurch wird Ihre Reflexion anschaulich, ohne einzelne Lernende zu identifizieren.',
          'Ihre Überlegungen berücksichtigen sowohl die Aufgabenstellung als auch die verfügbare Unterrichtszeit. Sie benennen, welche Entscheidung Sie während der Stunde getroffen haben, und erläutern, welche Hinweise Ihnen dabei zur Verfügung standen. Diese Verbindung von Beobachtung und eigener Handlung schafft eine gute Grundlage, um alternative Vorgehensweisen abzuwägen. Zugleich bleibt sichtbar, dass Unterrichtssituationen von vielen Faktoren beeinflusst werden.',
          'Sie greifen die unterschiedlichen Lernwege der Gruppe auf und beschreiben, wie Sie auf Nachfragen reagiert haben. Ihre Rückschau zeigt, dass Sie nicht ausschließlich das geplante Ergebnis betrachten, sondern auch den Weg dorthin. So entsteht ein differenziertes Bild der Stunde, in dem gelungene Schritte und offene Fragen nebeneinander Platz haben.',
          'Ihre Reflexion enthält mehrere konkrete Beispiele, die Ihre Einschätzungen verständlich machen. Die Beispiele sind jeweils mit einer Beobachtung verknüpft und werden nicht als allgemeingültiger Beleg für die gesamte Lerngruppe behandelt. Diese vorsichtige Einordnung unterstützt eine faire und differenzierte Betrachtung des Unterrichtsgeschehens.',
        ],
      },
      {
        heading: 'Anregungen zur Weiterentwicklung',
        paragraphs: [
          'An einzelnen Stellen könnten Sie Beobachtung und Deutung noch deutlicher voneinander trennen. Beschreiben Sie zunächst, was Sie tatsächlich gesehen oder gehört haben; formulieren Sie anschließend, welche Erklärung Sie dafür vermuten. So können Sie prüfen, ob eine alternative Deutung ebenfalls zu den Beobachtungen passt. Das ist besonders nützlich, wenn mehrere Lernende gleichzeitig unterschiedliche Signale geben.',
          'Wenn Sie eine Entscheidung im Rückblick bewerten, könnten Sie ergänzen, welches Ziel für diesen Moment maßgeblich war. Eine kurze Beschreibung des Ziels hilft dabei, verschiedene Handlungsoptionen fair zu vergleichen. Sie müssen dabei nicht jede mögliche Alternative ausführlich darstellen; ein oder zwei realistische Möglichkeiten reichen für eine fokussierte Reflexion aus.',
          'Manche Ihrer Schlussfolgerungen beziehen sich auf die ganze Gruppe, obwohl das Beispiel nur einzelne Beiträge umfasst. Machen Sie in solchen Fällen kenntlich, worauf sich Ihre Einschätzung stützt und welche Fragen noch offen sind. Ein zurückhaltender Hinweis auf die Reichweite einer Beobachtung macht Ihre Argumentation präziser und lässt Raum für weitere Informationen.',
          'Sie könnten außerdem genauer beschreiben, welche Rahmenbedingungen Ihre Entscheidung beeinflusst haben. Dazu gehören etwa die verfügbare Zeit, die Verständlichkeit der Arbeitsanweisung oder die Möglichkeit, einzelne Lernende gezielt zu unterstützen. Diese Ergänzungen sollten nur aufgenommen werden, wenn sie für die konkrete Situation relevant sind.',
        ],
      },
      {
        heading: 'Vorschläge für nächste Schritte',
        paragraphs: [
          'Wählen Sie für die nächste Stunde eine überschaubare Beobachtungsfrage aus, zum Beispiel: „Woran erkenne ich, dass die Arbeitsanweisung für die Gruppe verständlich ist?“ Notieren Sie anschließend zwei oder drei konkrete Hinweise, die Sie während des Unterrichts wahrnehmen. Eine klar eingegrenzte Frage erleichtert es, die Beobachtungen später mit Ihrer ursprünglichen Erwartung zu vergleichen.',
          'Planen Sie für eine wiederkehrende Herausforderung eine zusätzliche Handlungsoption. Beschreiben Sie kurz, unter welchen Bedingungen Sie diese Option nutzen würden und welches Lernziel sie unterstützen soll. Halten Sie nach der Stunde fest, welche Hinweise für oder gegen diese Entscheidung gesprochen haben. So wird aus der Rückschau ein nachvollziehbarer nächster Erprobungsschritt.',
          'Wenn es zu Ihrem Arbeitsauftrag passt, bitten Sie eine Kollegin oder einen Kollegen um eine gezielte Beobachtung zu genau dieser Frage. Vereinbaren Sie vorher, welche Situation betrachtet wird und welche Rückmeldung für Sie hilfreich ist. Eine eng gefasste Beobachtung kann Ihre eigene Wahrnehmung ergänzen, ohne dass daraus eine Bewertung einzelner Lernender entsteht.',
          'Nehmen Sie sich nach der Erprobung einige Minuten Zeit, um Erwartung und tatsächlichen Verlauf nebeneinanderzustellen. Beschreiben Sie dabei auch, was Sie noch nicht sicher wissen. Eine offene Frage ist ein sinnvoller Ausgangspunkt für weitere Planung und muss nicht sofort abschließend beantwortet werden.',
        ],
      },
    ],
    closing: 'Mit freundlichen Grüßen',
    signature: 'Ihr PReBi-Team',
  },
  edge: {
    title: 'Ihre Reflexion im Blick – ein Muster',
    salutation: 'Guten Tag,',
    introduction: 'Ein kurzer Test für deutsche Umlaute (ä, ö, ü, Ä, Ö, Ü), ß, typografische Anführungszeichen „so“, Gedankenstrich – und Auslassungspunkte …',
    sections: [
      {
        heading: 'Stärken der Reflexion',
        paragraphs: ['Die Rückmeldung bewahrt Satzzeichen, Anführungszeichen „wie diese“, Gedankenstriche – und Akzente: café.'],
      },
      {
        heading: 'Leerer Abschnitt wird ausgelassen',
        paragraphs: [' ', '\n\t'],
      },
      {
        heading: 'Anregungen zur Weiterentwicklung',
        paragraphs: ['Dieser längere Musterabsatz enthält nur synthetischen Text. '.repeat(24)],
      },
      {
        heading: 'Vorschläge für nächste Schritte',
        paragraphs: ['Prüfen Sie, wie eine konkrete Beobachtung Ihre nächste Entscheidung unterstützen kann.'],
      },
    ],
    closing: 'Mit freundlichen Grüßen',
    signature: 'Ihr PReBi-Team',
  },
  annotated: {
    title: 'Rückmeldung zu Ihrer Reflexion',
    salutation: 'Guten Tag,',
    introduction: 'Die folgende synthetische Beispieldarstellung zeigt Reflexionstext, sichtbare Segmentkennungen und qualitative Rückmeldungen mit internen PDF-Verweisen.',
    reflection: {
      paragraphs: [
        {
          segments: [
            {
              ...syntheticInternalMetadata,
              display_id: 'S1',
              text: 'Zu Beginn habe ich die Aufgabe gemeinsam mit der Lerngruppe besprochen.',
              process_labels: [{ label: 'SW', confidence: 'confirmed' }],
              scope: 'in_scope',
              scope_confidence: 'confirmed',
              boundary_uncertain: false,
            },
            {
              display_id: 'S2',
              text: ' Einige Lernende fragten nach einem Beispiel, andere begannen direkt mit der Bearbeitung.',
              process_labels: [
                { label: 'SW', confidence: 'confirmed' },
                { label: 'UA', confidence: 'confirmed' },
              ],
              scope: 'in_scope',
              scope_confidence: 'confirmed',
              boundary_uncertain: false,
            },
          ],
        },
        {
          segments: [
            {
              display_id: 'S3',
              text: longReflectionText,
              process_labels: [
                { label: 'SW', confidence: 'confirmed' },
                { label: 'UA', confidence: 'uncertain' },
              ],
              scope: 'in_scope',
              scope_confidence: 'confirmed',
              boundary_uncertain: false,
            },
          ],
        },
        {
          segments: [
            {
              display_id: 'S4',
              text: 'Im weiteren Verlauf änderte ich die Reihenfolge der Aufgaben. ',
              process_labels: [
                { label: 'SW', confidence: 'confirmed' },
                { label: 'UA', confidence: 'confirmed' },
                { label: 'HA', confidence: 'uncertain' },
              ],
              scope: 'in_scope',
              scope_confidence: 'confirmed',
              boundary_uncertain: false,
            },
            {
              display_id: 'S5',
              text: 'Rückblickend ist für mich noch offen, welche Beobachtung diese Entscheidung am besten beschreibt.',
              process_labels: [],
              scope: 'in_scope',
              scope_confidence: 'confirmed',
              boundary_uncertain: false,
            },
          ],
        },
        {
          segments: [
            {
              display_id: 'S6',
              text: 'Ein weiterer Abschnitt liegt außerhalb des Annotationsumfangs. ',
              process_labels: [{ label: 'SW', confidence: 'confirmed' }],
              scope: 'out_of_scope',
              scope_confidence: 'confirmed',
              boundary_uncertain: false,
            },
            {
              display_id: 'S7',
              text: 'Bei der folgenden Beobachtung ist der Zuordnungsumfang noch unklar. ',
              process_labels: [],
              scope: 'uncertain',
              scope_confidence: 'uncertain',
              boundary_uncertain: false,
            },
            {
              display_id: 'S8',
              text: 'Zum Ende der Stunde hielt ich meine nächste Frage schriftlich fest.',
              process_labels: [{ label: 'HA', confidence: 'confirmed' }],
              scope: 'in_scope',
              scope_confidence: 'uncertain',
              boundary_uncertain: true,
            },
            {
              display_id: 'S9',
              text: '  Umlaute ä, ö, ü und e\u0301.\r\nNeue Zeile mit „Zitat“ – Ende.  ',
              process_labels: [{ label: 'UA', confidence: 'confirmed' }],
              scope: 'in_scope',
              scope_confidence: 'confirmed',
              boundary_uncertain: true,
            },
          ],
        },
      ],
    },
    sections: [
      {
        heading: 'Stärken der Reflexion',
        paragraphs: [
          {
            text: 'Sie halten sowohl den Einstieg als auch unterschiedliche Reaktionen fest und zeigen damit mehrere Perspektiven auf die Situation.',
            references: ['S3', 'S1', 'S2', 'S4'],
          },
        ],
      },
      {
        heading: 'Anregungen zur Weiterentwicklung',
        paragraphs: [
          {
            text: 'Bei der längeren Passage können Sie Beobachtung und Deutung noch deutlicher voneinander trennen.',
            references: ['S3'],
          },
          'Diese qualitative Rückmeldung hat absichtlich keinen Reflexionsverweis.',
        ],
      },
      {
        heading: 'Vorschläge für nächste Schritte',
        paragraphs: [
          {
            text: 'Halten Sie für die nächste Stunde eine konkrete Beobachtungsfrage fest und prüfen Sie, welche Hinweise Ihre Einschätzung stützen.',
            references: ['S6', 'S7', 'S8', 'S9'],
          },
        ],
      },
    ],
    closing: 'Mit freundlichen Grüßen',
    signature: 'Ihr PReBi-Team',
  },
} satisfies Record<string, FeedbackLetter>

export type FixtureName = keyof typeof feedbackFixtures
