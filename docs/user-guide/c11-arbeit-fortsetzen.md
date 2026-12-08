---
title: Arbeit unterbrechen und fortsetzen
---

# Arbeit unterbrechen und fortsetzen

:::{warning} Entwurfsstand (C0)
Dieses Kapitel ist ein Entwurf. Kandidatenspezifische Bedienelemente werden
erst gegen den freigegebenen Anwendungsstand bestätigt
(**Kandidatenabhängig**).
:::

Sie müssen nicht alles in einer Sitzung erledigen. Dieses Kapitel beschreibt,
was beim Unterbrechen und Fortsetzen der Arbeit gilt – und wo die Grenzen
liegen.

## Arbeit unterbrechen

Angewendete Änderungen werden fortlaufend **lokal gespeichert**; die
Statusanzeige (zum Beispiel „Lokal gespeichert“ oder „Wird lokal
gespeichert …“) zeigt den Speicherzustand an. Sie können den Browser
schließen, wenn der Stand gespeichert ist.

Beachten Sie:

- **Vorläufige Entwürfe** in der Analysekorrektur existieren nur im aktuellen
  Fenster und gehen beim Schließen verloren, wenn sie nicht angewendet
  wurden (siehe [Analysen prüfen und bestätigen](c04-analysen-pruefen.md)).
- Exportieren Sie vor längeren Pausen den Arbeitsstand (siehe
  [Forschungsdaten sichern und wiederherstellen](c10-forschungsdaten-sichern.md)).

## Arbeit fortsetzen

Öffnen Sie die Anwendung **im selben Browser auf demselben Gerät**; der
Arbeitsbereich wird aus der lokalen Speicherung geladen. Auf einem anderen
Gerät oder in einem anderen Browser steht der Stand nur über
Export und Wiederherstellung zur Verfügung.

### Unterbrochene Anfragen

War beim Unterbrechen eine Analyse- oder Rückmeldungsanfrage unterwegs, wird
sie beim Fortsetzen als **unterbrochen/ungewiss** markiert:

- Es wird **nichts automatisch erneut gesendet**; bereits gespeicherte
  Ergebnisse bleiben erhalten.
- Setzen Sie die Arbeit über die ausdrücklichen Aktionen fort (zum Beispiel
  **Unterbrochene Analyse ausdrücklich erneut starten**,
  **Fehlende Variante erneut anfragen**,
  **Warteschlange ausdrücklich fortsetzen**).
- Eine ausdrückliche Wiederholung kann eine erneute externe Verarbeitung
  auslösen, falls der Dienst die ursprüngliche Anfrage trotz verlorener
  Antwort abgeschlossen hatte (siehe
  [Reflexionsanalysen erstellen](c03-reflexionsanalysen-erstellen.md) und
  [Rückmeldungen generieren](c05-rueckmeldungen-generieren.md)).

## Speicherfehler

Wenn das lokale Speichern fehlschlägt:

- zeigt die Statusanzeige einen Fehler (zum Beispiel „Nicht lokal
  gespeichert · bitte exportieren“),
- wiederholen Sie zunächst den **exakten Speicheraufruf** über die angebotene
  Aktion; eine Anfrage wird dadurch nicht automatisch gestartet,
- laden Sie bei anhaltenden Problemen den **Notexport** herunter (siehe
  [Forschungsdaten sichern und wiederherstellen](c10-forschungsdaten-sichern.md)).

## Nur ein Fenster bearbeitet

Der Arbeitsbereich gehört zu genau einem Browserfenster:

- Weitere Fenster oder Tabs sind **schreibgeschützt** („Der Arbeitsbereich
  ist schreibgeschützt. Nur ein Fenster kann gleichzeitig bearbeiten.“).
- Mit **Bearbeitung aktivieren** übernimmt ein Fenster die Bearbeitung, wenn
  kein anderes Fenster sie mehr hält.
- Kann der lokale Speicher nicht geöffnet werden, schließen Sie andere
  PReBi-Fenster und versuchen Sie es erneut.
- Unterstützt der Browser die erforderliche Sperrfunktion nicht, bleibt der
  Arbeitsbereich schreibgeschützt.

## Grenzen

- Keine Cloud-Synchronisierung, keine Anmeldung: Der Stand folgt Ihnen nicht
  automatisch auf andere Geräte.
- Das Löschen von Browser- oder Websitedaten kann den lokalen Arbeitsstand
  entfernen.
- Ein zuverlässiger Offline-Start der Anwendung ist nicht zugesichert.
