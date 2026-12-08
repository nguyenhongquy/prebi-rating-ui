---
title: Rückmeldungen generieren
---

# Rückmeldungen generieren

:::{warning} Entwurfsstand (C0) – vorläufig abgenommener Quellstand
Dieses Kapitel beschreibt einen Arbeitsstand, der bislang nur **vorläufig**
abgenommen ist. Abläufe und Bezeichnungen können sich bis zur endgültigen
Freigabe noch ändern (**Kandidatenabhängig**).
:::

Für jede Reflexion mit bestätigter Analyse erzeugt die Anwendung **zwei
Rückmeldungen**, die Sie später verblindet vergleichen. Wählen Sie dazu im
Analyse-Arbeitsbereich die Aufgabe **Rückmeldungen**.

## Voraussetzungen

- Die Analyse der Reflexion wurde ausdrücklich **bestätigt** (abgelehnte
  Analysen sind nicht zulässig; siehe
  [Analysen prüfen und bestätigen](c04-analysen-pruefen.md)).
- Der Arbeitsbereich ist bearbeitbar und der aktuelle Stand ist gespeichert.
- Sie haben die Zustimmung erteilt:

  > „Ich stimme der externen Verarbeitung der ausgewählten Reflexionen durch
  > den Feedbackdienst zu. Diese Zustimmung gilt nur für diese
  > Anwendungssitzung.“

  Wird die Zustimmung zurückgezogen, pausiert die Warteschlange; sie muss
  dann ausdrücklich fortgesetzt werden.

## Paarweise Generierung

1. Wählen Sie in der **Reflexionsübersicht** die gewünschten Reflexionen aus
   (Statusfilter wie **Rückmeldungen ausstehend** helfen bei der Übersicht).
2. Starten Sie die Generierung mit **Beide Rückmeldungen generieren**.

Für jede Reflexion werden die beiden fehlenden Rückmeldungen **nacheinander**
angefragt. Die Fortschrittsanzeige zeigt unter anderem laufende Anfragen,
gespeicherte Rückmeldungen und vollständige Paare an.

:::{note} Verdeckte Herkunft
Welche der beiden Rückmeldungen auf welchem Weg erzeugt wurde, wird Ihnen
bewusst nicht angezeigt – auch nicht beim späteren Vergleich. Das ist
Bestandteil des Verfahrens (siehe
[Rückmeldungen vergleichen](c06-rueckmeldungen-vergleichen.md)).
:::

## Teilerfolge und Wiederholung

Schlägt eine der beiden Anfragen fehl, bleibt die erfolgreiche Rückmeldung
erhalten. Mit **Fehlende Variante erneut anfragen** fordern Sie gezielt nur
die noch fehlende Rückmeldung an; bereits gespeicherte Rückmeldungen werden
nicht erneut erzeugt.

## Unterbrechungen und ungewisser Ausgang

Die Anwendung wiederholt **nichts automatisch**. Bei Zeitüberschreitung,
Verbindungsabbruch oder Neuladen der Seite wird die betroffene Anfrage als
**unterbrochen/ungewiss** markiert.

:::{important} Ausdrückliche Wiederholung kann doppelte Verarbeitung auslösen
Bei einer unterbrochenen Anfrage ist unklar, ob der Feedbackdienst die
Verarbeitung trotz verlorener Antwort abgeschlossen hat. Eine ausdrückliche
Wiederholung sendet eine **neue** Anfrage und kann daher eine erneute externe
Verarbeitung auslösen. Gespeichert wird gleichwohl höchstens eine Rückmeldung
je Platz des Paares.
:::

## Nächster Schritt

Sobald ein vollständiges Paar vorliegt (**Bereit zum Rückmeldungsvergleich**),
öffnen Sie den Vergleich über **Vergleich und Prüfung öffnen** – siehe
[Rückmeldungen vergleichen](c06-rueckmeldungen-vergleichen.md).
