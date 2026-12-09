---
title: Synthetischen Dozierenden-Workflow durchlaufen
---

# Synthetischen Dozierenden-Workflow durchlaufen

> **Legacy-Demo, keine G1.1-Pilotanleitung:** Dieses Kapitel beschreibt
> ausschließlich den synthetischen lokalen Demo-Modus
> `?workflow=lecturer`. Es dokumentiert nicht den G1.1-Arbeitsbereich, die
> lokale API-Integration oder einen freigegebenen Forschungsablauf.

Dieses Kapitel führt durch die lokale Demo unter
`?workflow=lecturer`. Die Demo verwendet einen fest eingebauten, erfundenen
Unterrichtsfall. Sie liest keine Datei ein, ruft weder Backend noch Modell auf
und ist nicht für echte Studierendendaten bestimmt. Rubrik, Bewertungen und
Feedback sind illustrativ und kein freigegebenes Forschungsprotokoll.

## Demo öffnen

1. Im Frontend-Repository `npm run dev` ausführen.
2. `http://127.0.0.1:5174/?workflow=lecturer` öffnen.
3. Den Hinweis **Synthetische Demo** lesen und **Demo-Fall öffnen** auswählen.

Die Anwendung speichert genau einen Demo-Fall lokal im Browser. Browserdaten
sind weder ein Backup noch auf gemeinsam genutzten Geräten privat. Die
Sitzungssicherung enthält Reflexion, Bewertungen, Kandidaten, Entwurf und
Freigaben.

Die hier dokumentierten Schritte wurden gegen den Integrations-Baseline-Commit
`732a7c32218905f5f2624457b6c9dcf26ab89c31` geprüft. Das ist keine
Versionsfreigabe für spätere App-Releases. Prüfen Sie vor jeder Nutzung die
zur Anwendungsversion passende Dokumentation; UI-Änderungen können
Bezeichnungen und Abläufe ändern.

![Start der synthetischen Demo mit Sicherheits- und Datenschutz-Hinweisen](images/01-start.png)

## 1. Reflexion unabhängig bewerten

Die Reflexion enthält drei erfundene Segmente. Lesen Sie Text und
illustrative Rubrik. Wählen Sie für SW, UA und HA jeweils eine Bewertung
zwischen 0 und 3 in Schritten von 0,5. Erst wenn alle drei Werte gesetzt sind,
können Sie **Bewertungen bestätigen und sperren** auswählen.

Die Kandidaten werden vor der Bestätigung nicht angezeigt. Die Bewertungen
werden nicht an die Feedback-Simulation übergeben. Nach dem Sperren sind sie
für diesen Fall festgeschrieben.

![Synthetische Reflexion und unabhängige Bewertung](images/02-bewerten.png)

## 2. G1 und G2 simulieren und vergleichen

Öffnen Sie den Schritt **3. Vergleichen** und wählen Sie
**Fehlende Kandidaten simulieren**. G1 und G2 werden nacheinander durch
festgelegte Beispieldaten dargestellt; es findet keine KI-Generierung statt.
Wählen Sie anschließend eine der erforderlichen Präferenzen: G1, G2,
gleichwertig oder beide ungeeignet.

Optional kann die Demo den nächsten G2-Aufruf fehlschlagen lassen. Damit lässt
sich nachvollziehen, dass ein erfolgreicher Kandidat erhalten bleibt und ein
Fehler nicht automatisch erneut versucht wird. Für diesen Durchlauf bleibt
der Schalter ausgeschaltet.

![Vergleich der simulierten G1- und G2-Kandidaten](images/03-vergleichen.png)

## 3. Entwurf erstellen und bearbeiten

Wählen Sie **Weiter zum Entwurf** und beginnen Sie zum Beispiel mit
**Entwurf aus G1**. Die Präferenz bestimmt die Entwurfsquelle nicht. Die
Originalkandidaten bleiben unverändert. Feedbacktexte, Kategorien und
Belegsegmente können geprüft und bearbeitet werden; ein leerer oder
unbelegter Eintrag wird vor der Freigabe kenntlich gemacht.

![Beispielentwurf mit Herkunft und Belegsegmenten](images/04-entwurf.png)

## 4. Prüfen und freigeben

Gehen Sie zu **Weiter zur Prüfung**, lesen Sie den vollständigen Entwurf und
prüfen Sie die Belege. Aktivieren Sie erst danach die Bestätigung, dass der
aktuelle Text und alle Belege geprüft wurden, und wählen Sie
**Geprüften Stand freigeben**.

Die Freigabe ist nur eine lokale Demo-Aktion: Sie sendet kein Feedback und
erstellt keinen Studierendenexport. Änderungen am Entwurf oder an der
Präferenz machen frühere Freigaben ungültig.

![Menschliche Prüfung und lokale Freigabe des Entwurfs](images/05-freigeben.png)

## Sitzung sichern oder löschen

- **Sitzung sichern** lädt eine JSON-Sicherung des gesamten Demo-Falls herunter.
- **Sicherung wiederherstellen** ersetzt nach Bestätigung den lokalen Fall.
- **Lokalen Fall löschen** entfernt den gespeicherten Demo-Fall nach Bestätigung.

Sichern Sie benötigte Arbeit vor dem Schließen oder Löschen. Browser-Speicher
kann gelöscht werden oder verloren gehen. Eine Sitzungssicherung enthält mehr
als ein Studierenden-Feedback und muss entsprechend geschützt werden.
