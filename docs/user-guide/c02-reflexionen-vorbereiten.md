---
title: Reflexionen vorbereiten
---

# Reflexionen vorbereiten

:::{warning} Entwurfsstand (C0)
Dieses Kapitel ist ein Entwurf. Die beschriebenen Abläufe sind durch den
geprüften Quellstand belegt; endgültige Bezeichnungen einzelner Bedienelemente
werden erst gegen den freigegebenen Anwendungsstand bestätigt
(**Kandidatenabhängig**).
:::

Im Vorbereitungsbereich lesen Sie Reflexions-PDFs ein, prüfen den
extrahierten Text, pseudonymisieren ihn und übergeben die vorbereiteten
Reflexionen an den Analyse-Arbeitsbereich. Die Vorbereitung gliedert sich in
drei Schritte: **PDFs hinzufügen**, **prüfen** und
**Vorbereitung abschließen**.

## Schritt 1: PDFs hinzufügen

1. Wählen Sie über **PDFs auswählen** eine oder mehrere PDF-Dateien aus.
2. Legen Sie die Seitenauswahl fest: **Alle Seiten**,
   **Deckblatt überspringen** oder **Seitenbereich** (mit **Von Seite** und
   **Bis Seite**).
3. Starten Sie die Textextraktion.

### Unterstützte und nicht unterstützte PDFs

Die Anwendung verarbeitet nur PDFs mit **Textebene**:

- **Gescannte PDFs** (reine Bilder) werden nicht erkannt; es findet keine
  automatische Texterkennung (OCR) statt. Verwenden Sie für eine notwendige
  Texterkennung ausschließlich datenschutzkonforme, von Ihrer Einrichtung
  freigegebene Verfahren, möglichst lokal auf Ihrem Gerät. Laden Sie
  Reflexions-PDFs mit identifizierenden Angaben nicht in nicht freigegebene
  Online-Dienste hoch.
- **Passwortgeschützte PDFs** können nicht gelesen werden. Entfernen Sie den
  Schutz vorab – auch hierfür nur mit datenschutzkonformen, von Ihrer
  Einrichtung freigegebenen Verfahren, möglichst lokal auf Ihrem Gerät.
- **Beschädigte oder ungültige Dateien** werden mit einer Fehlermeldung
  abgewiesen.

### Seitenauswahl ändern

Wenn Sie die Seitenauswahl nach einer Extraktion ändern, ist der bereits
extrahierte Text veraltet. Die Bestätigung bleibt gesperrt, bis Sie den Text
mit **Seiten erneut extrahieren** auf Basis der aktuellen Auswahl neu
extrahiert haben.

### Originaldateien werden nicht dauerhaft gespeichert

Die ausgewählten PDF-Dateien selbst werden nicht dauerhaft in der Anwendung
abgelegt; gespeichert wird der extrahierte Text. Nach einem Neuladen der Seite
oder auf einem anderen Gerät müssen Sie die Originaldatei bei Bedarf über
**PDF erneut auswählen** erneut bereitstellen, bevor eine neue Extraktion
möglich ist.

## Schritt 2: Texte prüfen und pseudonymisieren

Prüfen Sie für jede Reflexion den extrahierten Text auf Vollständigkeit und
Lesbarkeit.

:::{important} Pseudonymisierung ist Handarbeit
Die Anwendung erkennt oder entfernt personenbezogene Angaben **nicht
automatisch**. Lesen Sie jeden Text selbst, ersetzen Sie Namen und andere
identifizierende Angaben manuell und bestätigen Sie die Pseudonymisierung
ausdrücklich. Ohne diese Bestätigung kann der Text nicht bestätigt werden.
Nur was Sie entfernen, bleibt bei einer späteren externen Verarbeitung außen
vor (siehe [Datenschutz und häufige Fragen](c12-datenschutz.md)).
:::

### Reflexionen zurückstellen oder entfernen

- **Zurückstellen** nimmt eine Reflexion aus dem aktuellen Analysepaket
  heraus, **ohne sie zu löschen**. Zurückgestellte Reflexionen bleiben in der
  Vorbereitung erhalten und können später mit **Wieder aufnehmen**
  weiterbearbeitet werden.
- **Entfernen** ist davon getrennt und löscht den Eintrag aus der
  Vorbereitung.

## Schritt 3: Vorbereitung abschließen

### Vertrauliche Zuordnungsdatei

Beim Abschluss entsteht eine **vertrauliche Zuordnungsdatei**, die die
ursprünglichen Dateinamen den pseudonymisierten Reflexionskennungen zuordnet.

1. Laden Sie die Datei über **Zuordnungsdatei herunterladen** herunter.
2. Bewahren Sie sie geschützt und **getrennt von den Analysedaten** auf.
3. Bestätigen Sie die Aufbewahrung ausdrücklich mit
   **Sichere Aufbewahrung bestätigen**.

Das Herunterladen allein gilt **nicht** als sichere Aufbewahrung; die
Bestätigung ist ein eigener, bewusster Schritt.

### Übergabe an die Analyse

Es gibt zwei Wege, die bestätigten Reflexionen in den Analyse-Arbeitsbereich
zu bringen:

- **Übertragen und zur Analyse**: direkte Übergabe. Nach erfolgreicher
  Übertragung werden die übertragenen Reflexionen und ihre Zuordnung aus der
  aktiven Vorbereitung entfernt; **zurückgestellte Reflexionen bleiben
  erhalten**.
- **Reflexionspaket herunterladen**: Export als JSON-Datei, zum Beispiel für
  die Übergabe auf einem anderen Weg. Auch hier ist die Bestätigung
  **Sichere Aufbewahrung bestätigen und abschließen** ein eigener Schritt;
  die Anwendung kann nicht prüfen, wo und wie sicher die Datei abgelegt
  wurde. Das Paket wird im Analyse-Arbeitsbereich über
  **Reflexionspaket importieren** eingelesen.
