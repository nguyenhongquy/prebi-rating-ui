---
title: PReBi-Benutzerhandbuch
---

# PReBi-Benutzerhandbuch

Dieser lokale Prototyp zeigt, wie eine kurze, aufgabenorientierte Anleitung
für die PReBi-Anwendung veröffentlicht werden könnte. Das einzige Beispiel
ist der synthetische Dozierenden-Workflow. Er ist eine Demo und kein freigegebener
Forschungs- oder Produktionsablauf.

## Kapitel

- [Synthetischen Dozierenden-Workflow durchlaufen](lecturer-demo.md)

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
