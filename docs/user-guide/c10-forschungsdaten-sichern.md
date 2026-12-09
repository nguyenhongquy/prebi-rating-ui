---
title: Forschungsdaten sichern und wiederherstellen
---

# Forschungsdaten sichern und wiederherstellen

:::{warning} Entwurfsstand (C2a)
Die folgenden Schritte beschreiben die Backup- und Restore-Funktionen des
provisionalen Frontend-Snapshots. Sie belegen weder eine qualifizierte
Frontend-/Backend-Kombination noch eine bestätigte externe Sicherung.
:::

Der Analyse-Arbeitsbereich wird lokal im Browser gespeichert. Erstellen Sie
regelmäßig eine JSON-Sicherung und bewahren Sie sie nach den Vorgaben Ihrer
Einrichtung außerhalb des Geräts auf. Ein Download allein bestätigt keine
sichere externe Aufbewahrung.

## Was der Arbeitsstand-Export enthält

Öffnen Sie den G1.1-Arbeitsbereich und dann **Arbeitsbereich verwalten**.
Die Aktion **Arbeitsstand exportieren** erzeugt einen konsistenten Snapshot
des dauerhaft gespeicherten Arbeitsbereichs. Er umfasst den gesamten
Arbeitsbereich mit allen Datensätzen, auch unvollständigen
Reflexionsvorgängen, sowie die gespeicherte Briefkonfiguration. Es gibt keine
stillschweigende Teilauswahl: Scheitert die Exportberechtigungs- oder
Integritätsprüfung eines Datensatzes, wird der Export insgesamt abgewiesen.

Im referenzierten Stand gelten diese Formate:

- `WorkspaceExport` **1.5.0**
- darin enthaltene `ResearchSession`-Datensätze **1.4.0**

Die Briefkonfiguration ist Bestandteil der gespeicherten Exportdaten. In
diesem Frontend gibt es jedoch keinen Dozierenden-Editor, um sie zu ändern.
Ändern Sie keine Forschungsdaten, um eine Export-Sperre zu umgehen.

Nicht enthalten sind die ursprünglichen PDF-Dateien und die vertrauliche
Zuordnungsdatei aus der Vorbereitung. Noch nicht angewendete oder anderweitig
nicht dauerhaft gespeicherte Eingaben einer geöffneten Ansicht gehören nicht
verlässlich zu diesem normalen Export.

## Normalen Arbeitsstand exportieren

1. Öffnen Sie im G1.1-Arbeitsbereich **Arbeitsbereich verwalten**.
2. Wählen Sie **Arbeitsstand exportieren**.
3. Speichern Sie die heruntergeladene JSON-Datei an einem geschützten,
   externen Ort und prüfen Sie, ob die Datei tatsächlich vorhanden ist.
4. Bewahren Sie sie getrennt von der vertraulichen Zuordnungsdatei auf.

Vor dem normalen Export versucht die Anwendung, ausstehende dauerhafte
Speicherungen abzuschließen, und erstellt den Export aus dem zusammenhängenden
gespeicherten Stand. Wenn das Speichern oder eine Exportprüfung fehlschlägt,
wird der normale Export nicht als erfolgreich behandelt. Die Anzeige des
letzten Exports bestätigt weder den Speicherort noch die sichere externe
Aufbewahrung.

Der normale Export und die normale Wiederherstellung sind auf **50.000.000
UTF-8-Bytes** begrenzt. Ein zu großer normaler Export wird abgewiesen.

## Notexport bei Speicherproblemen

Bei einem Speicherfehler kann die Anwendung einen **Notexport** anbieten,
zum Beispiel **Notexport aller betroffenen Arbeitsstände** oder
**Notexport herunterladen**. Er versucht, den letzten wiederherstellbaren
Zustand zu sichern, auch wenn das Leeren der ausstehenden Speicherungen
fehlgeschlagen ist.

Der Notexport umfasst nur anwendbare, rekonstruierbare Zustände. Er unterliegt
weiterhin den Exportberechtigungs-, Integritäts- und Konfliktprüfungen und
kann deshalb ebenfalls scheitern. Flüchtige, noch nicht angewendete Eingaben
aus einer geöffneten Ansicht sind nicht garantiert enthalten.

Ein Notexport über **50.000.000 UTF-8-Bytes** kann heruntergeladen werden;
die Anwendung zeigt dann ausdrücklich an, dass er **nicht mit der normalen
Wiederherstellung importiert werden kann**. Die Dateigröße nicht durch
Änderungen an Forschungsdaten zu umgehen versuchen.

## Arbeitsstand wiederherstellen

1. Öffnen Sie **Arbeitsbereich verwalten** und wählen Sie
   **Arbeitsstand wiederherstellen**.
2. Wählen Sie eine gültige JSON-Sicherung bis zur genannten Größenbegrenzung.
3. Prüfen Sie die angekündigte Ersetzung. Bei einem abweichenden vorhandenen
   Arbeitsbereich ist eine ausdrückliche Bestätigung erforderlich.

Die Wiederherstellung **ersetzt** den vorhandenen Arbeitsbereich; sie führt
keine Datensätze zusammen. Exportieren Sie den vorhandenen Stand zuerst,
wenn Sie ihn behalten möchten. Ist der importierte Inhalt identisch, meldet
die Anwendung, dass kein Ersatz nötig war. Scheitert die Ersetzung, bleibt
der bisherige Arbeitsbereich erhalten.

Unterstützte historische Workspace-Exportformate werden bei der
Wiederherstellung migriert; ein anschließend neu erzeugter Export verwendet
das aktuelle Format 1.5.0. Während der Wiederherstellung werden unterbrochene
Anfragen als **ungewiss** markiert. Sie werden nicht automatisch erneut an
einen Dienst gesendet; eine spätere ausdrückliche Wiederholung kann eine neue
externe Verarbeitung auslösen (siehe
[Arbeit unterbrechen und fortsetzen](c11-arbeit-fortsetzen.md)).

## Routine

- Sichern Sie den Arbeitsstand am Ende einer Arbeitssitzung und vor jeder
  Wiederherstellung oder einem Anwendungsupdate.
- Prüfen Sie die heruntergeladene Datei und bewahren Sie mehrere Generationen
  an einem geschützten Ort auf.
- Halten Sie Sicherungen und Zuordnungsdatei getrennt.
- Behandeln Sie die Sicherung wegen ihres Inhalts weiterhin als vertraulich.
