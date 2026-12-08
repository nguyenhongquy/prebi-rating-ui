---
title: Reflexionsanalysen erstellen
---

# Reflexionsanalysen erstellen

:::{warning} Entwurfsstand (C0)
Dieses Kapitel ist ein Entwurf. Die beschriebenen Abläufe sind durch den
geprüften Quellstand belegt; endgültige Bezeichnungen einzelner Bedienelemente
werden erst gegen den freigegebenen Anwendungsstand bestätigt
(**Kandidatenabhängig**).
:::

Im Analyse-Arbeitsbereich lassen Sie vorbereitete Reflexionen durch den
Analysedienst analysieren. Wählen Sie dazu oben die Aufgabe **Analytik**.

## Voraussetzungen

- Die Reflexionen wurden vorbereitet und in den Arbeitsbereich übernommen
  (siehe [Reflexionen vorbereiten](c02-reflexionen-vorbereiten.md)).
- Der Arbeitsbereich ist bearbeitbar (nicht schreibgeschützt) und der
  aktuelle Stand ist lokal gespeichert.

## Reflexionen auswählen und zustimmen

1. Wählen Sie in der **Reflexionsübersicht** die zu analysierenden
   Reflexionen aus. Der Statusfilter (zum Beispiel **Analyse ausstehend**)
   hilft bei der Übersicht, ändert aber die getroffene Auswahl nicht.
2. Erteilen Sie unter **Analyse starten** die Zustimmung:

   > „Ich stimme der externen Verarbeitung der ausgewählten Reflexionen durch
   > den Analysedienst zu. Diese Zustimmung gilt nur für diese
   > Anwendungssitzung.“

   Ohne diese Zustimmung bleibt der Start gesperrt. Die Zustimmung gilt nur
   für die laufende Anwendungssitzung und muss in einer neuen Sitzung erneut
   erteilt werden.

## Ablauf und Fortschritt

Die ausgewählten Reflexionen werden **nacheinander** analysiert. Die
Anwendung zeigt den Fortschritt der Warteschlange an: laufende Analyse,
abgeschlossene Reflexionen und gegebenenfalls eine Pause der Warteschlange.

Sie können den Browser während einer laufenden Analyse geöffnet lassen und
in der Zwischenzeit andere Reflexionen prüfen.

## Fehler, Unterbrechungen und ausdrückliche Wiederholung

Die Anwendung wiederholt **nichts automatisch**. Je nach Situation bietet sie
eigene, ausdrückliche Aktionen an:

- **Fehlgeschlagene Analyse ausdrücklich erneut versuchen** – wenn eine
  Analyse mit einem Fehler beendet wurde.
- **Unterbrochene Analyse ausdrücklich erneut starten** – wenn eine Anfrage
  unterbrochen wurde (zum Beispiel durch Zeitüberschreitung,
  Verbindungsabbruch oder Neuladen der Seite).
- **Warteschlange ausdrücklich fortsetzen** – wenn die Warteschlange pausiert
  wurde.

:::{important} Unterbrochene Anfragen haben einen ungewissen Ausgang
Bei einer Unterbrechung ist unklar, ob der Analysedienst die Anfrage noch
verarbeitet hat. Die Anwendung markiert solche Anfragen als ungewiss und
sendet nichts erneut. Eine ausdrückliche Wiederholung startet eine **neue**
Verarbeitung; es ist nicht garantiert, dass die ursprüngliche Anfrage nicht
doch bereits verarbeitet wurde.
:::

## Nächster Schritt

Sobald eine Analyse vorliegt (Status **Prüfung bereit**), prüfen und
bestätigen Sie sie – siehe
[Analysen prüfen und bestätigen](c04-analysen-pruefen.md).
