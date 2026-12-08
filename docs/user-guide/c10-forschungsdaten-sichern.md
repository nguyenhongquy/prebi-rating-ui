---
title: Forschungsdaten sichern und wiederherstellen
---

# Forschungsdaten sichern und wiederherstellen

:::{warning} Entwurfsstand (C0)
Dieses Kapitel ist ein Entwurf. Das endgültige Format der Sicherungsdatei und
die abschließenden Wiederherstellungsschritte werden erst mit dem
freigegebenen Anwendungsstand bestätigt (**Kandidatenabhängig**).
:::

Der gesamte Arbeitsstand liegt **nur lokal in Ihrem Browser**. Für eine
verlässliche Aufbewahrung sichern Sie ihn regelmäßig als Datei und bewahren
diese extern auf.

## Was die Sicherung enthält – und was nicht

Der Export erzeugt eine **JSON-Datei** mit Ihrem vollständigen Arbeitsstand:
alle Reflexionsvorgänge einschließlich **unvollständiger** Vorgänge, dazu
Formatversion, Exportzeitpunkt, Arbeitsbereichscode und Anwendungsversion.

**Nicht enthalten** sind:

- die **vertrauliche Zuordnungsdatei** aus der Vorbereitung – sie wird
  bewusst getrennt gehalten und muss separat gesichert werden (siehe
  [Reflexionen vorbereiten](c02-reflexionen-vorbereiten.md)),
- die ursprünglichen **PDF-Dateien**,
- unter Umständen **noch nicht gespeicherte Eingaben** aus einer gerade
  geöffneten Ansicht (siehe Notexport unten).

## Arbeitsstand exportieren

1. Öffnen Sie im Analyse-Arbeitsbereich **Arbeitsbereich verwalten**.
2. Wählen Sie **Arbeitsstand exportieren** und speichern Sie die
   heruntergeladene JSON-Datei an einem sicheren, externen Ort (zum Beispiel
   verschlüsseltes Laufwerk gemäß den Vorgaben Ihrer Einrichtung).
3. Prüfen Sie die heruntergeladene Datei.

Die Anwendung zeigt den Zeitpunkt des letzten Exports an und empfiehlt einen
Export, wenn sich der Arbeitsstand seither geändert hat.

:::{important} Herunterladen ist keine bestätigte Sicherung
Die Anwendung kann nicht prüfen, wo die Datei gespeichert wurde. Eine externe
oder sichere Aufbewahrung wird durch den Download **nicht** bestätigt – dafür
sind Sie verantwortlich. Bewahren Sie die Sicherung getrennt von der
vertraulichen Zuordnungsdatei auf.
:::

## Arbeitsstand wiederherstellen

1. Öffnen Sie **Arbeitsbereich verwalten** und wählen Sie
   **Arbeitsstand wiederherstellen**.
2. Wählen Sie die zuvor exportierte JSON-Datei aus.

Dabei gilt:

- Die Wiederherstellung **ersetzt den vorhandenen Arbeitsbereich
  vollständig**; sie führt keine Inhalte zusammen. Unterscheidet sich der
  vorhandene Arbeitsbereich, verlangt die Anwendung eine ausdrückliche
  Bestätigung. Exportieren Sie vorher den aktuellen Stand, wenn Sie ihn
  behalten möchten.
- Ist der Inhalt identisch, meldet die Anwendung, dass kein Ersatz
  erforderlich war.
- Zum Zeitpunkt des Exports **unterbrochene Anfragen** werden nach der
  Wiederherstellung als **ungewiss** markiert und nicht automatisch
  fortgesetzt (siehe
  [Arbeit unterbrechen und fortsetzen](c11-arbeit-fortsetzen.md)).

## Notexport

Wenn das lokale Speichern fehlschlägt, bietet die Anwendung einen
**Notexport** an. Er enthält den letzten wiederherstellbaren Arbeitsstand.

:::{important} Grenzen des Notexports
Noch nicht gespeicherte Eingaben aus der gerade geöffneten Ansicht sind unter
Umständen **nicht** im Notexport enthalten; sie verbleiben nur in der offenen
Ansicht. Der Notexport verspricht keine vollständige Wiederherstellung des
zuletzt Sichtbaren – prüfen Sie die heruntergeladene Datei.
:::

## Empfohlene Routine

- Exportieren Sie am Ende jeder Arbeitssitzung sowie vor jeder
  Wiederherstellung und vor Updates der Anwendung.
- Bewahren Sie mehrere Generationen der Sicherung auf.
- Bewahren Sie Sicherungsdateien und die vertrauliche Zuordnungsdatei
  **getrennt** voneinander und geschützt auf.
