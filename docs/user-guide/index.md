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
- [Ergebnisse und Empfehlung des Prototyps](assessment.md)

## Lokal ansehen

Voraussetzung ist Node.js. Im Ordner `docs/user-guide`:

```bash
npm ci
npm run start
```

MyST startet eine lokale Vorschau. Die erste Ausführung kann das Book-Theme
herunterladen. Für einen statischen HTML-Build:

```bash
npm run build
```

Der Build liegt unter `_build/html`. Dieser Prototyp wird nicht automatisch
veröffentlicht.
