---
title: Anwendung starten
---

# Anwendung starten

:::{warning} Entwurfsstand (C2a)
Die Anleitung bezieht sich auf den provisionalen Frontend-Snapshot
`0b9b975d1226ff4eeb71c1b98bd7aee8359d4b84` (`m5-uat-improvements`).
Er ist nicht als qualifizierter Frontend-/Backend-Kandidat bestätigt.
:::

## Wozu dient die Anwendung?

PReBi unterstützt Dozierende dabei, schriftliche Reflexionen vorzubereiten,
Analysen zu prüfen und Rückmeldungen zu bearbeiten. Der Arbeitsbereich wird
lokal im Browser gespeichert. Inhalte können nach ausdrücklicher Zustimmung
zusätzlich an externe Dienste übermittelt werden; deren
Aufbewahrungsbedingungen sind davon getrennt zu prüfen (siehe
[Datenschutz und häufige Fragen](c12-datenschutz.md)).

## Lokaler Einstieg in den Entwicklungsstand

Für einen lokalen technischen Durchlauf benötigen Sie Node.js 22.12 oder
neuer, npm und einen aktuellen Desktop-Browser. Verwenden Sie das
Frontend-Repository auf dem oben genannten Referenz-Commit:

```bash
npm ci
npm run dev
```

Öffnen Sie den Analyse-Arbeitsbereich unter
`http://127.0.0.1:5174/?workflow=g1.1`. Die Vorbereitung ist unter
`http://127.0.0.1:5174/?workflow=preparation` erreichbar. Der Vite-Server
leitet Dienstanfragen standardmäßig an `127.0.0.1:8000` weiter; die lokale
Oberfläche allein stellt daher keine Analyse- oder Feedbackdienste bereit.
Dieser Durchlauf ist für synthetische Daten bestimmt. Verwenden Sie keine
realen Forschungsdaten ohne die dafür gesondert erforderlichen Freigaben.

Die separate synthetische Legacy-Demo unter `?workflow=lecturer` ist kein
Ersatz für die G1.1-Arbeitsbereiche.

## Voraussetzungen im Browser

- Ein aktueller Desktop-Browser. Die Anwendung nutzt Browser-Funktionen für
  lokale Speicherung und exklusive Bearbeitung; ohne diese Funktionen bleibt
  der Arbeitsbereich schreibgeschützt.
- Eine lokal bereitgestellte Anwendung auf dem oben genannten
  Entwicklungsstand.

Die URLs und Befehle beschreiben einen lokalen Start, keine Bereitstellung,
Produktionsfreigabe oder Offline-Zusage.

## Arbeitsbereiche für Dozierende

Die Anwendung bietet für Dozierende zwei zusammengehörende Arbeitsbereiche:

1. **Vorbereitung** – PDF-Dateien einlesen, Texte prüfen, pseudonymisieren
   und als Reflexionspaket an die Analyse übergeben
   (siehe [Reflexionen vorbereiten](c02-reflexionen-vorbereiten.md)).
2. **Analyse** – der G1.1-Arbeitsbereich „Reflexionsanalyse“ mit den Aufgaben
   **Analytik** und **Rückmeldungen** (Kapitel
   [Reflexionsanalysen erstellen](c03-reflexionsanalysen-erstellen.md) bis
   [Rückmeldungen freigeben oder ablehnen](c08-rueckmeldungen-freigeben.md)).

Weitere in der Navigation sichtbare Bereiche können als „in Entwicklung“
gekennzeichnet sein; sie sind nicht Teil dieser Anleitung, solange sie nicht
freigegeben sind.

## Arbeitsbereich einrichten

Beim ersten Öffnen des Analyse-Arbeitsbereichs richten Sie Ihren persönlichen
Arbeitsbereich ein:

1. Geben Sie unter **Arbeitsbereich einrichten** Ihren
   **Arbeitsbereichscode** ein. Verwenden Sie einen Code ohne Namen oder
   andere identifizierende Angaben.
2. Wählen Sie **Arbeitsbereich initialisieren**.

Der Arbeitsbereichscode wird zusammen mit Ihren Arbeitsständen lokal
gespeichert und ist Teil späterer Sicherungsdateien.

## Grundsätze der lokalen Speicherung

- Der Arbeitsbereich wird **lokal in diesem Browser** auf diesem Gerät
  gespeichert; es gibt keine Anmeldung oder Cloud-Synchronisierung für diesen
  Arbeitsstand. Das ist keine Aussage über Aufbewahrung durch externe Dienste,
  wenn Inhalte nach Zustimmung übermittelt werden.
- Lokale Daten sind **keine externe Sicherung**: Das Löschen von Browser-
  oder Websitedaten oder ein Geräteausfall kann den Arbeitsstand entfernen.
  Sichern Sie Ihren Arbeitsstand deshalb regelmäßig extern (siehe
  [Forschungsdaten sichern und wiederherstellen](c10-forschungsdaten-sichern.md)).
- Es kann **nur ein Browserfenster gleichzeitig bearbeiten**. Weitere Fenster
  sind schreibgeschützt; dort kann die Bearbeitung mit
  **Bearbeitung aktivieren** übernommen werden, wenn kein anderes Fenster
  mehr aktiv bearbeitet (siehe
  [Arbeit unterbrechen und fortsetzen](c11-arbeit-fortsetzen.md)).
