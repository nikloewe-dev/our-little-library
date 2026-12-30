# Our Little Library

Eine private Bibliothek für gedruckte Bücher, E-Books und Hörbücher: scannen, suchen, einsortieren,
Lesestand, Bewertungen, Notizen, Zitate und Ausleihe. Alles liegt nur auf dem Gerät.

Zwei Personen können sie benutzen: In den Einstellungen wechselt „Ansicht“. Status, Bewertung, Notizen und
Zitate hat jede für sich, Bücher, Regale und Ausleihen sind für beide gleich. Ein Passwort gibt es nicht.
Die Namen lassen sich in den Einstellungen ändern.

## Am PC starten
`index.html` doppelklicken (Chrome oder Edge). Für die Buchsuche braucht es Internet.

## Auf dem Handy
In Chrome https://nikloewe-dev.github.io/our-little-library/ öffnen, dann im Menü
„App installieren“ oder „Zum Startbildschirm hinzufügen“ wählen.

Die Adresse gehört zum öffentlichen Repository `nikloewe-dev/our-little-library` (GitHub Pages,
Branch `main`). Öffentlich ist nur der Programmcode, nicht die Bibliothek.

**Neue Version veröffentlichen:** Änderungen committen und `git push`. Einige Minuten später die
App auf dem Handy ganz schließen und neu öffnen.

## Bibliothek auf ein anderes Gerät bringen
Einstellungen, „Sicherung speichern“, Datei übertragen, dort „Sicherung laden“. Beim Laden
wird zusammengeführt: Bei jedem Eintrag gilt die neuere Fassung, nichts wird doppelt.
Stehen in der Datei Bücher, die auf diesem Gerät später gelöscht wurden, fragt die App, ob sie zurückkommen sollen.
Die doppelt geklickte Datei und die Adresse im Internet haben getrennte Daten.

„Als Excel-Datei speichern“ (Einstellungen, oder unter „Auswählen“ für einzelne Bücher) ergibt eine
Tabelle zum Lesen, Sortieren und Drucken. In die App zurückladen lässt sie sich nicht.

Speichere ab und zu eine Sicherung. Wer die Browserdaten löscht, löscht auch die Bibliothek.

## Woher die Buchdaten kommen
- Deutsche Nationalbibliothek und Open Library, ohne Anmeldung.
- Das Jahr der Erstveröffentlichung kommt von der Nationalbibliothek und Wikidata.
  Es wird im Hintergrund ergänzt, wenn das Feld leer ist. Bei alten Büchern kann es um ein Jahr abweichen.
- E-Books sucht die App über Titel und Autor. Die ASIN wird nur gespeichert, nicht gesucht.
- Auf der Seite eines Buches überschreibt „Neu scannen und überschreiben“ die Angaben mit frisch
  gesuchten. Vorher zeigt die App, was sich ändert.
- Nach Titel, Autor oder Erstveröffentlichung sortiert, hat die Bibliothek eine Leiste zum Springen.
  Ein Tipp auf den Autor zeigt alles von ihm, ein Standort unter „Regale“ alles, was dort steht.
- Fehlt ein Cover, sucht die App es im Hintergrund, aber nur bei Büchern mit ISBN. So passt es zur Ausgabe.
- „Nachscannen“ (unter „Buch scannen“) ordnet gescannte Bücher vorhandenen Einträgen ohne ISBN zu und
  ergänzt ISBN, Cover und leere Angaben. Ist die Zuordnung nicht eindeutig, fragt die App.
- Google Books nur mit eigenem Schlüssel (Einstellungen, Google Books).
- Cover kommen von Open Library und, mit Schlüssel, von Google Books. Fehlt eines, kann man
  das Buch fotografieren.

## Für die Entwicklung
Zuerst `CLAUDE.md` lesen.
