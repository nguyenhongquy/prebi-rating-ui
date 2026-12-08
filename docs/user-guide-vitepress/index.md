---
title: PReBi-Benutzerhandbuch
---

# PReBi-Benutzerhandbuch

Dieser lokale VitePress-Vergleich rendert das bestehende Kapitel zum
synthetischen Dozierenden-Workflow mit denselben fünf geprüften Screenshots.
Die Demo ist kein freigegebener Forschungs- oder Produktionsablauf und keine
Anleitung für G1.1.

## Kapitel

- [Synthetischen Dozierenden-Workflow durchlaufen](lecturer-demo.md)

## Voraussetzungen und lokaler Build

Node.js 22.12.0 oder neuer wird für dieses Repository empfohlen. Nach einem
frischen Checkout im Repository-Stammverzeichnis:

```bash
cd docs/user-guide-vitepress
npm ci
npm run build
npm run preview
```

VitePress und seine fixierten Abhängigkeiten sind in diesem Evaluierungsordner
isoliert. Der Build benötigt keine Frontend-Abhängigkeiten und verändert oder
veröffentlicht die Anwendung nicht.

## Demo separat ausführen

Für einen manuellen Durchlauf der Frontend-Demo in einem zweiten Terminal im
Stammverzeichnis des Frontend-Repositorys:

```bash
npm ci
npm run dev
```

Öffnen Sie `http://127.0.0.1:5174/?workflow=lecturer`. Die Demo liest keine
Dateien ein und ruft weder Backend noch Modell auf. Dieser Prototyp wird nicht
automatisch veröffentlicht.
