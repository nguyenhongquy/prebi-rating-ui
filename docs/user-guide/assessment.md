---
title: Ergebnisse und Empfehlung
---

# Ergebnisse und Empfehlung des Prototyps

## Ergebnis

Der Prototyp erprobt Markdown als Quelle, Git für Versionsverwaltung,
Jupyter Book 2 über die MyST-CLI als lokalen HTML-Build und Playwright für
wiederholbare Screenshots. Das Kapitel dokumentiert einen durchgängigen
synthetischen Dozierenden-Demo-Ablauf von der unabhängigen Bewertung bis zur
Freigabe. Die Screenshots werden durch ein Skript aus dem Frontend erzeugt;
manuelle Bildbearbeitung ist nicht Teil des Ablaufs.

Die Frontend-Tests verwenden `node:test` und domain/persistence Tests. Vor
diesem Prototyp gab es kein Playwright-Paket und keinen Browser-Screenshot-Test.
Playwright wird deshalb nur in diesem isolierten Dokumentationspaket
installiert. Die bestehende Frontend-Test- und Build-Konfiguration sowie die
Pages-Deployment-Pipeline bleiben unverändert.

## Grenzen und Aufwand

- Das Kapitel deckt nur eine synthetische Demo ab, nicht den vollständigen
  G1.1-Forschungsworkflow, PDF-Vorbereitung, echte Backend-Aufrufe oder
  Studierendenexporte.
- Screenshots zeigen feste Demo-Inhalte. Änderungen an UI-Texten oder Layout
  können Aktualisierungen erfordern; das Skript prüft den dargestellten Ablauf,
  nicht die fachliche Richtigkeit der Anleitung.
- Der erste MyST-Start benötigt Internetzugriff zum Abruf des Themes. Browser
  und Playwright-Chromium müssen lokal installiert sein.
- Screenshot- und Dokumentationsbuilds sind nicht in CI integriert. Es gibt
  keine automatische Aktualisierung oder öffentliche Veröffentlichung.
- Aufwand wurde nicht separat in Stunden erfasst. Der Prototyp zeigt, dass
  neben dem Kapitel ein isoliertes Toolpaket, Browserinstallation,
  Screenshot-Skript und fachliche Prüfung der Bilder nötig sind. Die
  laufende Pflege umfasst mindestens erneutes Durchlaufen des Skripts und
  Prüfen/Ersetzen der Bilder nach relevanten UI-Änderungen.

## Empfehlung

Markdown als maßgebliche Quelle und Jupyter Book 2/MyST als Kandidat für ein
kleines Handbuch weiter prüfen. Inhalte und Build-Konfiguration sollten unter
`docs/user-guide` vom Frontend-Produktbuild getrennt bleiben. Screenshot-
Automatisierung sollte nur für ausgewählte, stabile Abläufe genutzt und vor
einer CI-Integration hinsichtlich Browserwartung und Laufzeit bewertet werden.

Dieser Versuch begründet weder eine dauerhafte Toolchain noch einen
Deployment-Schritt. Vor einer Ausweitung sollten Redaktion und Entwicklung
weitere Kapitel, Änderungsaufwand, Barrierefreiheit, Versionsstrategie und
Zielpublishing gemeinsam bewerten. Eine öffentliche Veröffentlichung ist
nicht Teil des Prototyps und benötigt eine gesonderte Freigabe.

## Reproduzierbare Befehle

Im Frontend-Repository:

```bash
cd docs/user-guide
npm ci
npx playwright install chromium
npm run screenshots
npm run build
```

Für eine lokale Vorschau `npm run start` ausführen. Die App startet das
Screenshot-Skript selbst auf `127.0.0.1:4179`; es verwendet einen frischen,
isolierten Browserkontext und ausschließlich den fest eingebauten Demo-Fall.
