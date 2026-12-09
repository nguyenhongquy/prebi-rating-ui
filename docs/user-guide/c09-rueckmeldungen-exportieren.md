---
title: Rückmeldungen exportieren
---

# Rückmeldungen exportieren

:::{warning} Im Referenzstand nicht verfügbar
Im referenzierten Frontend-Snapshot ist der Navigationspunkt **Export** als
„in Entwicklung“ deaktiviert. Studierendengerichtete PDF-Briefe und
ZIP-Sammlungen sowie ein Editor für Briefkonfigurationen sind nicht
verfügbar. Der in Kapitel 10 beschriebene Arbeitsstand-Export ist eine
JSON-Sicherung des Dozierenden-Arbeitsbereichs und kein Studierendenexport.
:::

## Aktuell mögliche Aktion

Für eine JSON-Sicherung und deren Wiederherstellung verwenden Sie
[Forschungsdaten sichern und wiederherstellen](c10-forschungsdaten-sichern.md).
Im aktuellen Stand gibt es keinen Schritt, mit dem Sie studentische Briefe
als PDF oder ZIP erzeugen oder automatisch zustellen können.

## Genehmigte Grenzen für einen künftigen Briefexport

Die folgenden Anforderungen sind **nicht als verfügbare Funktion zu
verstehen**. Sie beschreiben genehmigte Grenzen für eine spätere Umsetzung:

- Exportierbar wären nur ausdrücklich freigegebene Rückmeldungen; abgelehnte
  oder noch nicht abgeschlossene Vorgänge wären ausgeschlossen.
- Ein erweiterter Brief müsste die vollständige bestätigte Reflexion und
  genau die freigegebene qualitative Rückmeldung enthalten, mit sichtbaren
  Segmentkennungen und auflösbaren Belegstellen. Die endgültige Darstellung
  von Kategorien und Unsicherheiten ist noch festzulegen.
- Bewertungszahlen, interne Forschungsangaben und die Herkunft der
  Rückmeldung dürften nicht enthalten sein.
- Eine Briefüberschrift dürfte konfigurierbar sein; eine inhaltliche
  Veränderung über eine Briefvorlage wäre nicht vorgesehen. Der aktuelle
  Referenzstand bietet dafür keinen Konfiguration-Editor.
- Historische Freigaben, die nur die Rückmeldung umfassen, dürften auch nur
  diese Rückmeldung ausgeben. Inhalte aus der Legacy-Demo wären
  ausgeschlossen.
- Als künftige Formate sind einzelne PDFs und ZIP-Sammlungen genehmigt. Eine
  spätere Implementierung müsste lokal im Browser arbeiten, ohne PDF-Dateien
  dauerhaft in der Anwendung zu speichern oder dafür weitere externe Dienste
  aufzurufen.

Vor einer späteren Weitergabe müsste die Zuordnung zwischen Reflexion und
Person anhand der getrennt verwahrten vertraulichen Zuordnungsdatei geprüft
werden. Die dafür genehmigte studentenseitige Offenlegung lautet genau:

> „Diese Rückmeldung wurde KI-gestützt erstellt und von einer Lehrperson zur
> Weitergabe freigegeben.“

Diese Formulierung ist kein Nachweis, dass sie im aktuellen Stand bereits in
einem exportierten Brief erscheint.
