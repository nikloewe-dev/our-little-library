# Our Little Library

Eine private Bibliothek für gedruckte Bücher und Hörbücher: scannen, suchen, einsortieren,
Lesestand, Bewertungen, Notizen und Zitate. Alles liegt nur auf dem Gerät.

## Am PC starten
`index.html` doppelklicken (Chrome oder Edge). Für die Buchsuche braucht es Internet.

## Auf dem Handy
Kamera und Installation brauchen eine Adresse mit https. Dafür muss die App erst
veröffentlicht werden, zum Beispiel wie Cardshelf über GitHub Pages. Danach in Chrome:
Menü, dann „App installieren“ oder „Zum Startbildschirm hinzufügen“.
Hochzuladen sind `index.html`, `sw.js`, `manifest.webmanifest`, `css`, `assets` und `src`.

## Bibliothek auf ein anderes Gerät bringen
Einstellungen, „Sicherung speichern“, Datei übertragen, dort „Sicherung laden“. Beim Laden
wird zusammengeführt: Bei jedem Eintrag gilt die neuere Fassung, nichts wird doppelt.
Die doppelt geklickte Datei und die Adresse im Internet haben getrennte Daten.

Speichere ab und zu eine Sicherung. Wer die Browserdaten löscht, löscht auch die Bibliothek.

## Woher die Buchdaten kommen
- Deutsche Nationalbibliothek und Open Library, ohne Anmeldung.
- Google Books nur mit eigenem Schlüssel (Einstellungen, Google Books).
- Cover kommen von Open Library und, mit Schlüssel, von Google Books. Fehlt eines, kann man
  das Buch fotografieren.

## Für die Entwicklung
Zuerst `CLAUDE.md` lesen.
