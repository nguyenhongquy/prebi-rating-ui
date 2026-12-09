---
title: Analysen prüfen und bestätigen
---

# Analysen prüfen und bestätigen

:::{warning} Entwurfsstand (C2a)
Dieses Kapitel ist ein Entwurf. Die endgültigen Darstellungs- und
Annotationskonventionen (zum Beispiel Farben sowie die Darstellung von
Mehrfachzuordnung und Unsicherheit) sind noch nicht abschließend festgelegt
und bedürfen weiterhin menschlicher Klärung.
:::

Jede erstellte Analyse muss von Ihnen geprüft und ausdrücklich bestätigt oder
abgelehnt werden, bevor Rückmeldungen erzeugt werden können. Die Prüfung
gliedert sich in **1. Analyse prüfen** und **2. Bewertung und Abschluss**.
Die Begriffe SW, UA und HA erläutert
[KI-Ergebnisse verstehen](ki-ergebnisse-verstehen.md); die dokumentbezogenen
Bewertungsanker stehen im [Bewertungsraster](bewertungsraster.md).

## Analyse prüfen und korrigieren

Öffnen Sie eine Reflexion mit dem Status **Prüfung bereit**. Im Bereich
**Analytikprüfung und Korrektur** können Sie zwischen
**Originalanalyse ansehen** und **Analyse bearbeiten** wechseln.

Die Analyse unterteilt den Reflexionstext in Segmente. Für jedes Segment
können Sie:

- die **Zuordnung zu den Reflexionsprozessen** korrigieren. Die drei
  Prozesskategorien sind **SW** (Situation wahrnehmen), **UA** (Ursachen
  analysieren) und **HA** (Handlungsalternativen entwickeln). Ein Segment
  kann mehreren Kategorien zugeordnet sein.
- den **Geltungsbereich** anpassen: **Im Geltungsbereich**,
  **Außerhalb des Geltungsbereichs** oder **Unklar**.
- die Verlässlichkeit je Angabe als **Bestätigt** oder **Unsicher**
  kennzeichnen; bei **Unsicher** ist eine Erläuterung vorgesehen.
- Segmente **teilen** oder **zusammenführen**, wenn die Abgrenzung nicht
  passt.

Die Prozesszuordnungen zeigen nicht notwendigerweise Segmentbänder. Wo
Segmentband-Annotationen vorliegen, unterscheiden sie sich von den
Dokumentwerten; siehe
[Segmentbänder und Dokumentwerte](ki-ergebnisse-verstehen.md#segmentb-nder-und-dokumentwerte).

### Vorläufige Entwürfe und übernommene Korrekturen

Ihre Änderungen sind zunächst ein **vorläufiger Entwurf** („Vorläufiger
Entwurf · nicht gespeichert“). Dieser Entwurf existiert nur im aktuellen
Browserfenster und ist **nicht** Teil von Speicherung oder Export.

- **Anwenden** übernimmt die Korrektur in die Analyse. Prüfen Sie
  anschließend anhand der Speicherstatusanzeige, ob der aktualisierte
  Arbeitsstand erfolgreich lokal gespeichert wurde; erst dann ist die
  Korrektur Teil des gespeicherten Arbeitsstands (zu Speicherfehlern siehe
  [Arbeit unterbrechen und fortsetzen](c11-arbeit-fortsetzen.md)).
- **Abbrechen** verwirft den Entwurf.
- Ein veralteter Entwurf (wenn sich die zugrunde liegende Analyse
  zwischenzeitlich geändert hat) kann nicht angewendet werden.

## Bewertung und Abschluss

Im zweiten Schritt bewerten Sie die Analysequalität:

- **Segmentierung** und **Klassifikation** jeweils optional auf einer Skala
  von 1 bis 5, dazu ein optionaler Kommentar.
- Wenn Sie keine Bewertung abgeben, wird dies ausdrücklich als
  **übersprungen** gespeichert – das ist zulässig.

Schließen Sie die Prüfung ab mit:

- **Analytik bestätigen** – die geprüfte (gegebenenfalls korrigierte)
  Analyse wird zur Grundlage für Rückmeldungen, oder
- **Analytik ablehnen** – die Analyse wird nicht weiterverwendet.

Beides öffnet einen Bestätigungsdialog; der Abschluss erfolgt mit
**Bestätigen und Abschluss speichern** beziehungsweise
**Ablehnen und Abschluss speichern**.

:::{important} Der Abschluss ist endgültig
Nach dem Abschluss wird die Prüfung schreibgeschützt. Die bestätigte Analyse
und Ihre Bewertung werden lokal gespeichert; eine weitere Bearbeitung der
Analyse ist danach nicht mehr vorgesehen. Prüfen Sie Korrekturen deshalb vor
dem Abschluss.
:::

## Nächster Schritt

Für bestätigte Analysen können Sie Rückmeldungen erzeugen – siehe
[Rückmeldungen generieren](c05-rueckmeldungen-generieren.md).
