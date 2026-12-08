---
title: PReBi-Benutzerhandbuch
---

# PReBi-Benutzerhandbuch

Dieses lokale Handbuch enthält die entstehende G1.1-Anleitung für Dozierende
sowie – deutlich getrennt – die Anleitung zur synthetischen Legacy-Demo.

:::{warning} Entwurfsstand (C0)
Die G1.1-Kapitel sind ein Entwurf. Sie wurden noch nicht gegen den
endgültigen, freigegebenen Anwendungsstand geprüft und sind nicht als
Freigabe- oder Abnahmedokumentation zu verstehen. Mit **Kandidatenabhängig**
markierte Inhalte werden erst in einem späteren Schritt ergänzt oder
bestätigt.
:::

## G1.1-Anleitung (Entwurf)

1. [Anwendung starten](c01-anwendung-starten.md)
2. [Reflexionen vorbereiten](c02-reflexionen-vorbereiten.md)
3. [Reflexionsanalysen erstellen](c03-reflexionsanalysen-erstellen.md)
4. [Analysen prüfen und bestätigen](c04-analysen-pruefen.md)
5. [Rückmeldungen generieren](c05-rueckmeldungen-generieren.md)
6. [Rückmeldungen vergleichen](c06-rueckmeldungen-vergleichen.md)
7. [Rückmeldungen prüfen und überarbeiten](c07-rueckmeldungen-ueberarbeiten.md)
8. [Rückmeldungen freigeben oder ablehnen](c08-rueckmeldungen-freigeben.md)
9. [Rückmeldungen exportieren](c09-rueckmeldungen-exportieren.md)
10. [Forschungsdaten sichern und wiederherstellen](c10-forschungsdaten-sichern.md)
11. [Arbeit unterbrechen und fortsetzen](c11-arbeit-fortsetzen.md)
12. [Datenschutz und häufige Fragen](c12-datenschutz.md)

## Legacy-Demo (keine G1.1-Anleitung)

- [Synthetischen Dozierenden-Workflow durchlaufen](lecturer-demo.md) –
  beschreibt ausschließlich die synthetische Legacy-Demo
  (`?workflow=lecturer`). Sie ist keine G1.1-Anleitung und kein
  freigegebener Forschungs- oder Produktionsablauf.

## Voraussetzungen

Node.js 22.12.0 oder neuer wird empfohlen. Vite 8 benötigt Node.js
`^20.19.0 || >=22.12.0`, Playwright mindestens Node.js 20. npm wird mit
Node.js installiert.

## Installation und lokaler Build

Nach einem frischen Checkout im Frontend-Repository zuerst in dessen
Stammverzeichnis wechseln und dort ausführen:

```bash
npm ci
cd docs/user-guide
npm ci
npx playwright install chromium
npm run screenshots
npm run build
```

`npm ci` im Repository-Root installiert Vite und die Frontend-Abhängigkeiten,
die der Screenshot-Lauf zum Starten der App benötigt. Das zweite `npm ci`
installiert die isolierten Dokumentationswerkzeuge. Der erste
`playwright install` lädt Chromium in den lokalen Playwright-Cache; dafür ist
Internetzugriff erforderlich. `npm run screenshots` startet selbst einen
isolierten Frontend-Server auf `127.0.0.1:4179` und verwendet ausschließlich
den fest eingebauten synthetischen Fall.

Der gewöhnliche Dokumentationsbuild benötigt den Screenshot-Schritt nicht:
`npm run build` in `docs/user-guide` verwendet die bereits eingecheckten,
geprüften Screenshots, startet die Anwendung nicht und ersetzt keine Bilder.
`npm run screenshots` ist nur für die ausdrückliche Neuerzeugung der
Demo-Screenshots erforderlich.

## Lokal ansehen

Im Ordner `docs/user-guide`:

```bash
npm run start
```

MyST startet eine lokale Vorschau. Die erste Ausführung kann das Book-Theme
herunterladen. Der statische HTML-Build liegt unter `_build/html`; er kann
lokal über die Vorschau oder einen statischen HTTP-Server angesehen werden.

## Demo separat ausführen

Für einen manuellen Durchlauf der Frontend-Demo in einem zweiten Terminal im
Stammverzeichnis des Frontend-Repositorys:

```bash
npm run dev
```

Öffnen Sie `http://127.0.0.1:5174/?workflow=lecturer`. Die Demo liest keine
Dateien ein und ruft weder Backend noch Modell auf. Dieser Prototyp wird nicht
automatisch veröffentlicht.
