# Tagwerk – Tagesroutine-Tracker

Web-App (PWA) fürs iPhone, läuft komplett offline. Alle Daten bleiben auf dem Gerät.

## Installieren

1. Den Stand in `main` mergen. Der vorhandene Pages-Workflow veröffentlicht die App unter
   `https://<benutzername>.github.io/<repo-name>/routine/`.
2. Die Adresse auf dem iPhone in **Safari** öffnen, **Teilen → Zum Home-Bildschirm**.
3. Danach nur noch über das Symbol öffnen (Safari und die installierte App speichern getrennt).

## Regeln

- **Aufstehen**: Werktags bis 10 Minuten nach dem Wecker abhakbar, am Wochenende bis 30 Minuten oder unbegrenzt.
  Weckzeit und Ausnahme lassen sich nur bis zum Vorabend ändern. Ein Tag geht bis 3 Uhr nachts.
- **Gaming**: zählt auch, wenn „In Gesellschaft gespielt“ gesetzt ist.
- **Serie**: höchstens ein Punkt am Tag darf fehlen.
- **Freie Tage** unterbrechen keine Serie, fehlen in den Quoten und senken das Sportziel der Woche anteilig.
- **Nachtragen**: 7 Tage lang über den Kalender im Dashboard, außer beim Aufstehen.

## Entwickeln

- `logic.js`: Rechenlogik ohne DOM, `app.js`: Oberfläche, `sw.js`: Offline-Speicher
- Tests: `node --test tests/*.test.js` (im Hauptordner)
- Nach jeder Änderung die Versionsnummer in `routine/sw.js` erhöhen, sonst bleibt auf dem iPhone die alte Version.
