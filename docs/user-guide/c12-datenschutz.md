---
title: Datenschutz und häufige Fragen
---

# Datenschutz und häufige Fragen

:::{warning} Entwurfsstand (C2a)
Dieses Kapitel beschreibt den provisionalen Frontend-Snapshot. Die
betrieblichen und datenschutzbezogenen Bedingungen externer Dienste sind
nicht durch diese Anleitung qualifiziert.
:::

## Wo liegen die Daten?

- Alle Arbeitsstände (vorbereitete Reflexionen, Analysen, Bewertungen,
  Rückmeldungen, Freigaben) werden **lokal in Ihrem Browser** auf Ihrem Gerät
  gespeichert.
- Es gibt für den Arbeitsbereich **keine Anmeldung oder
  Cloud-Synchronisierung**. Das sagt nichts über die Aufbewahrung von
  Inhalten aus, die nach Zustimmung an externe Dienste übermittelt werden.
  Sicherungen erstellen Sie selbst als Datei
  (siehe
  [Forschungsdaten sichern und wiederherstellen](c10-forschungsdaten-sichern.md)).
- Auf gemeinsam genutzten Geräten sind Browserdaten nicht privat. Verwenden
  Sie ein eigenes Benutzerkonto des Betriebssystems.

## Was verlässt den Browser – und wann?

Inhalte werden nur in zwei Fällen extern verarbeitet, jeweils **nur nach
Ihrer ausdrücklichen Zustimmung**, die pro Anwendungssitzung gilt:

1. **Analyse**: Die vorbereiteten, von Ihnen pseudonymisierten
   Reflexionstexte werden an den Analysedienst übermittelt (siehe
   [Reflexionsanalysen erstellen](c03-reflexionsanalysen-erstellen.md)).
2. **Rückmeldungen**: Die bestätigte Analyse – einschließlich des
   zugehörigen Reflexionstexts – wird an den Feedbackdienst übermittelt
   (siehe [Rückmeldungen generieren](c05-rueckmeldungen-generieren.md)).

Ohne Zustimmung startet keine externe Verarbeitung. Ein Rückzug der
Zustimmung pausiert ausstehende Anfragen; bereits übermittelte Anfragen kann
er nicht zurückholen.

:::{note} Lokale Speicherung und externe Verarbeitung sind zu unterscheiden
Die Anwendung speichert den Arbeitsstand lokal im Browser. Davon zu
unterscheiden ist die externe Verarbeitung durch die Analyse- und
Feedbackdienste: Für diese Dienste gelten eigene Aufbewahrungs- und
Datenschutzbedingungen, die gesondert zu beachten sind. Diese Anleitung
trifft keine Aussage darüber, ob und wie lange übermittelte Inhalte dort
gespeichert werden.
:::

:::{important} Pseudonymisierung bleibt Ihre Aufgabe
Die Anwendung erkennt personenbezogene Angaben **nicht automatisch**. Alles,
was Sie in der Vorbereitung nicht entfernen, ist Teil des Textes, der extern
verarbeitet wird (siehe
[Reflexionen vorbereiten](c02-reflexionen-vorbereiten.md)).
:::

## Die vertrauliche Zuordnungsdatei

Die Zuordnung zwischen Studierenden (ursprünglichen Dateinamen) und
pseudonymisierten Reflexionskennungen entsteht in der Vorbereitung. Dabei
gilt:

- **Während des laufenden Abschlusses der Vorbereitung** ist die Zuordnung
  Teil des lokal in diesem Browser gespeicherten Vorbereitungsstands. Erst
  mit dem erfolgreichen Abschluss (Übertragung oder bestätigter
  JSON-Abschluss) wird sie aus dem lokalen Vorbereitungsstand entfernt.
- **Danach** steht die Zuordnung nur noch in der heruntergeladenen
  vertraulichen Zuordnungsdatei.
- Die Zuordnung ist **nicht** Teil des Analyse-Arbeitsbereichs, seiner
  Sicherungsdateien (Arbeitsstand-Exporte) oder der extern verarbeiteten
  Inhalte.

Bewahren Sie die Zuordnungsdatei geschützt und getrennt von allen anderen
Dateien auf. Ohne sie können Rückmeldungen später nicht mehr den
Studierenden zugeordnet werden; mit ihr zusammen wären Sicherungen
re-identifizierbar.

## Weitergabe an Studierende

Ein Studierendenexport ist im referenzierten Stand nicht verfügbar. Für einen
künftigen, genehmigten Briefexport gelten die in
[Rückmeldungen exportieren](c09-rueckmeldungen-exportieren.md) beschriebenen
Grenzen: keine Bewertungszahlen, internen Forschungsangaben oder Angaben zur
Herkunft der Rückmeldung; die Weitergabe wäre manuell durch Sie. Die dort
wiedergegebene studentenseitige Offenlegung ist eine genehmigte Anforderung,
kein Nachweis, dass sie bereits in einem Brief erscheint.

## Häufige Fragen

**Eine PDF-Datei wird nicht angenommen.**
Gescannte PDFs ohne Textebene, passwortgeschützte und beschädigte Dateien
werden nicht verarbeitet – siehe
[Reflexionen vorbereiten](c02-reflexionen-vorbereiten.md).

**Eine Analyse oder Rückmeldung wurde unterbrochen. Sind Daten verloren?**
Gespeicherte Ergebnisse bleiben erhalten; die unterbrochene Anfrage wird als
ungewiss markiert und kann ausdrücklich wiederholt werden – siehe
[Arbeit unterbrechen und fortsetzen](c11-arbeit-fortsetzen.md).

**Der Arbeitsbereich ist schreibgeschützt.**
Es bearbeitet bereits ein anderes Fenster, oder die Bearbeitung wurde noch
nicht übernommen – siehe
[Arbeit unterbrechen und fortsetzen](c11-arbeit-fortsetzen.md).

**Nach dem Löschen von Browserdaten fehlt der Arbeitsstand.**
Lokale Daten sind keine Sicherung. Stellen Sie den Stand aus Ihrer zuletzt
exportierten Datei wieder her – siehe
[Forschungsdaten sichern und wiederherstellen](c10-forschungsdaten-sichern.md).

**Kann ich auf einem zweiten Gerät weiterarbeiten?**
Ja, über Export auf dem einen und Wiederherstellung auf dem anderen Gerät.
Beachten Sie, dass die Wiederherstellung den dortigen Arbeitsbereich ersetzt.

**Darf ich echte Studierendendaten in der Legacy-Demo verwenden?**
Nein. Die Legacy-Demo ist eine rein synthetische Demonstration und nicht Teil
des G1.1-Arbeitsablaufs.
