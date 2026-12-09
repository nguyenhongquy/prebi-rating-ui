# M9: Funktionaler Prüfablauf für Lehrende

**Status:** Die menschliche Gate-B-Entscheidung bestätigt eine positive
Gesamtbewertung und alle vier Bereiche auf Kategorieebene:
Studierendenbriefe/PDF-Navigation, Forschungssicherung/Wiederherstellung/
Dateizuordnung, Fehler/Wiederherstellung sowie Berechtigung/Schreibschutz.
Siehe [M9 Gate B](https://github.com/nguyenhongquy/prebi-rating-ui/issues/16#issuecomment-7547521276)
und [WP8 Gate B](https://github.com/nguyenhongquy/prebi-rating-ui/issues/49#issuecomment-7547526503).

Diese Bestätigung belegt keine einzelnen, nicht dokumentierten Prüfschritte,
insbesondere keine manuelle Fehler-Injektion oder externe M5-Zuordnung.
Der folgende Ablauf und das leere Ergebnisprotokoll sind eine Vorlage für
weitere Prüfungen, kein ausgefüllter Nachweis der bereits bestätigten
Kategorien. Nicht belegte operative Einzelprüfungen bleiben offen.

## Vorbereitung

- Stand: Commit `3cb058fa8fac274f3569164b5fe73286b203b370`,
  Branch `m5-uat-improvements`. Browser, Version, Betriebssystem, Datum und
  prüfende Person im Ergebnisprotokoll notieren.
- Ausschließlich ein **separates Browser-Testprofil** mit synthetischen Daten
  verwenden. Wiederherstellung kann den gesamten lokalen Arbeitsbereich
  ersetzen. Niemals einen echten Forschungsarbeitsbereich überschreiben.
  Keine Generierung, keinen Provider und keine echten Studierendendaten nutzen.
- Im Repository `npm run dev` starten und die angezeigte lokale Adresse mit
  `?workflow=g1.1` öffnen. Arbeitsbereichscode `wp7-synthetic-lecturer`
  eingeben und **Arbeitsbereich initialisieren** wählen.
- Unter **Arbeitsbereich verwalten → Arbeitsstand wiederherstellen**
  [`synthetic-workspace.json`](../tests/wp7/synthetic-workspace.json)
  auswählen. Einen Austausch nur im Testprofil bestätigen. Zehn Reflexionen
  sollten vorliegen: R007 ist erweitert freigegeben, R009 historisch nur für
  Feedback freigegeben, R008 abgelehnt und R005 noch in Bearbeitung.
- Forschungsvoraussetzungen und lokale Exportzustimmung sind getrennte,
  sitzungsbezogene Bestätigungen. Im Testprofil nur für dieses synthetische
  Szenario bestätigen; sie ersetzen keine echte Einwilligung oder Genehmigung.

## 1. Studierendenbriefe und PDF-Navigation

1. **Export** öffnen. Vor der lokalen Exportzustimmung sind Vorschau und
   PDF-Erstellung gesperrt; nach Bestätigung sind R007 und R009 verfügbar,
   R008 nicht. Den Status und die angezeigten Dateikennungen notieren.
2. **Vorschau R007** öffnen: Reflexion, Segment S1 mit SW und UA sowie die
   freigegebenen qualitativen Rückmeldungen prüfen. Den S1-Verweis per Maus und
   Tastatur aktivieren und das Ziel prüfen.
3. **PDF erstellen R007 → PDF herunterladen**. Die Datei in einem PDF-Viewer
   öffnen, jeden Verweis anklicken und prüfen, dass er zum richtigen Segment
   springt. Inhalt mit der Vorschau vergleichen; Schrift, Seitenumbrüche,
   Seitenzahlen und den festen KI-Hinweis auf allen Seiten prüfen. Keine
   Forschungsbewertungen, Begründungen oder alternative Rückmeldungen erwarten.
4. **Vorschau R009** und dessen Einzel-PDF prüfen: qualitatives Feedback ist
   enthalten, aber weder annotierte Reflexion noch Segmentverweise. Auch hier
   Inhalt und festen KI-Hinweis vergleichen.
5. In **Briefvorlage bearbeiten** einen eindeutig synthetischen Titel speichern.
   Neue Vorschau und neues PDF prüfen; ein ungespeicherter Entwurf darf nicht
   als gespeicherte Vorlage erscheinen.
6. Nur R007 auswählen und **Auswahl als ZIP erstellen**; ZIP herunterladen,
   öffnen und genau die angezeigte R007-PDF-Datei prüfen. Anschließend
   **Alle Freigaben als ZIP erstellen**: Das ZIP muss genau R007 und R009
   enthalten. Stimmen die Dateinamen mit den angezeigten Kennungen und den
   Einzel-PDF-Namen überein? Beide PDFs öffnen und ihren Inhalt prüfen.
   PDF-Binärdateien aus getrennten Erzeugungen müssen nicht bytegleich sein.
7. Für eine mehrseitige visuelle Prüfung zusätzlich das synthetische
   [R001-PDF](https://github.com/nguyenhongquy/prebi-rating-ui/blob/247e4fe5f9dd3f9edee581a780401bb23499b734/artifacts/mixed-R001.pdf)
   öffnen: alle drei Seiten, Fortsetzungskopf, Seitenzahlen und S1-Verweise
   prüfen. Das ist veröffentlichtes Testevidenzmaterial, kein eigener Export.

## 2. Forschungssicherung, Wiederherstellung und Zuordnung

1. Unter **Forschungsdaten → Arbeitsstand exportieren** die JSON-Datei
   herunterladen und lesbar öffnen. Der Download allein beweist keine sichere
   externe Aufbewahrung. Im Testprofil eine getrennte Sicherung anlegen.
2. In einem zweiten **leeren Testprofil** die heruntergeladene JSON-Datei über
   **Arbeitsstand wiederherstellen** einlesen. Nur dort einen Austausch
   bestätigen. Zehn Reflexionen, den gespeicherten synthetischen Brief-Titel
   sowie R007 (erweitert), R008 (abgelehnt), R009 (nur Feedback) und R005
   (unfertig) vergleichen. Im zweiten Profil eine Vorschau öffnen.
3. Dateinamen der Einzel-PDFs und ZIP-Einträge mit den auf **Export**
   angezeigten R-Kürzeln und Kennungen vergleichen. Die Zuordnung zu Personen
   erfolgt außerhalb der Anwendung über die **getrennt geschützte M5-Zuordnung**;
   die synthetische Arbeitsbereichsdatei enthält keine solche Namenszuordnung.
   Falls ein separates synthetisches M5-Zuordnungsbeispiel verfügbar ist, die
   Zuordnung daran prüfen; sonst diesen Teil ausdrücklich als offen markieren.
   Keine echte Zuordnung oder Studierenden-PDFs teilen.

## 3. Fehler und Wiederherstellung

1. Ohne einen Fehler zu erzeugen **Notexport erstellen** ausprobieren und
   dessen JSON in einem weiteren leeren Testprofil wiederherstellen.
   Prüfen, ob die erwarteten synthetischen Arbeitsstände sichtbar sind.
   Dies allein prüft **nicht** die Wiederherstellung eines fehlgeschlagenen
   Speicherkandidaten.
2. Falls in einer isolierten Testumgebung ein reproduzierbarer Speicherfehler
   bereitgestellt wird: in R005 eine eindeutig synthetische Änderung machen,
   den Fehler abwarten und **Export** aufrufen. Der Notexport zur
   Wiederherstellung muss erreichbar bleiben, während Studierendenexport
   gesperrt ist. Notexport herunterladen und die genaue Änderung darin prüfen;
   **Exakte nicht gespeicherte Änderung wiederherstellen** wählen und den
   identischen Stand nach erneutem Laden prüfen. Keine Entwurfsentscheidung
   überspringen und keinen realen Speicher manipulieren.
3. Falls ein reproduzierbarer PDF- oder ZIP-Fehler bereitgestellt wird:
   Fehlermeldung und Status prüfen. Bei Teilerfolg das ZIP auf ausschließlich
   erfolgreiche Dateien prüfen; **Fehlgeschlagene Dateien / ZIP wiederholen**
   explizit wählen und das neue ZIP prüfen. Bei ZIP-Fehler darf kein altes ZIP
   als Ergebnis angeboten werden; Wiederholung muss ein gültiges ZIP liefern.
4. Ohne bereitgestellte Fehlerauslösung bleiben die manuellen Fehlerszenarien
   **offen**. Die vorhandenen synthetischen
   [Screenshots und ZIPs](https://github.com/nguyenhongquy/prebi-rating-ui/tree/247e4fe5f9dd3f9edee581a780401bb23499b734/artifacts)
   (`pdf-font-failure.png`, `partial-failure.png`, `zip-failure.png` und
   Wiederholungen) zeigen automatisierte Fehler-Injektionen, ersetzen aber
   keine menschliche Ausführung.
5. Bei fehlendem Archiv, falschem Inhalt oder Datenschutzproblem sofort stoppen.
   Keine automatischen Wiederholungen; Status, Schritte und ausschließlich
   synthetische Belege sichern. Die ältere sporadische Archivstörung ist nicht
   ursächlich geklärt.

## 4. Berechtigungen und schreibgeschützter Arbeitsbereich

1. In einer frischen Sitzung **Export** öffnen. Ohne bestätigte
   Forschungsvoraussetzungen beziehungsweise ohne lokale Exportzustimmung muss
   der Studierendenexport gesperrt und die Bedingung erklärt sein.
   Lokale Exportzustimmung allein darf keine externe Verarbeitung erlauben:
   unter **Analyse** prüfen, dass deren separate Zustimmung nicht gesetzt ist.
   Keine externe Anfrage auslösen.
2. Beide für den Studierendenexport nötigen Bestätigungen setzen, eine
   Vorschau und ein ZIP erstellen. Lokale Exportzustimmung entziehen:
   Vorschau und Download/Wiederholung dürfen nicht verfügbar bleiben. Erneut
   zustimmen: alte Ergebnisse dürfen nicht wieder erscheinen. Entzug der
   Forschungsvoraussetzungen ebenso prüfen.
3. Im selben Testprofil einen zweiten Tab derselben lokalen Adresse öffnen,
   während der erste die Bearbeitung hält. Im zweiten Tab **Export** prüfen:
   Hinweis auf Schreibschutz, `0 aktuell exportierbar` und gesperrte
   PDF-Aktionen. Keine Bearbeitung übernehmen, bevor der erste Tab geschlossen
   ist; danach gegebenenfalls **Bearbeitung aktivieren** und den Status prüfen.
4. Im ersten beziehungsweise anschließend wieder bearbeitbaren Tab zu
   **Analyse** zurückkehren und R005 öffnen. Prüfen, dass der vorhandene
   Forschungsstand weiterhin zugänglich ist. Bei einer offenen
   Entwurfsentscheidung bewusst **Hier bleiben** wählen und den Inhalt
   erhalten; keine ungewollte Verwerfung bestätigen.

## Ergebnisprotokoll für eine zusätzliche Prüfung

| Bereich | Ergebnis (Bestanden / Fehlgeschlagen / Nicht geprüft) | Beobachtung, Schritte, synthetischer Nachweis |
| --- | --- | --- |
| Studierendenbriefe und PDF-Navigation | Nicht geprüft | |
| Forschungssicherung, Wiederherstellung, Dateizuordnung | Nicht geprüft | |
| Notexport ohne Fehler | Nicht geprüft | |
| Speicherfehler und exakte Wiederherstellung | Nicht geprüft | |
| PDF-Teilfehler und Wiederholung | Nicht geprüft | |
| ZIP-Fehler und Wiederholung | Nicht geprüft | |
| Zustimmung, Entzug und schreibgeschützter Zugriff | Nicht geprüft | |

Prüfperson: __________ Datum: __________ Browser/Version: __________
Betriebssystem: __________ Commit: __________

Offene Punkte und Abweichungen: ________________________________

Eine zusätzliche Teilprüfung ist keine Einsatzfreigabe. Die technische
Gate-B-Abnahme ist erfolgt; institutionelle Freigaben, Sicherheitsbefunde und
weitere Einsatzvoraussetzungen bleiben gesondert zu klären.
