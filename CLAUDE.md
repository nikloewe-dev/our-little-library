# Our Little Library: Hinweise für die Entwicklung

Private Bücherverwaltung für zwei Personen, Android-Handy und PC. HTML, CSS und JavaScript ohne
Framework, Pakete oder Bauschritt. Oberfläche und Kommentare auf Deutsch.

## Starten und testen
- Starten: `index.html` doppelklicken. Kamera und Offline-Betrieb brauchen https oder localhost.
- Tests: `tests/tests.html` im Browser öffnen (eigene Datenbank, kein Internet nötig). Nach jeder
  Änderung ausführen. Über einen Webserver prüfen sie auch die Dateilisten.
- Geänderte Bildschirme bei 390 px und ab 900 px Breite ansehen.

## Aufbau
    index.html            Rahmen; lädt die Skripte in der richtigen Reihenfolge
    sw.js                 Offline-Kopie (muss im Hauptordner bleiben)
    src/core/             isbn.js, format.js (Listen, Zahlen, Daten), dom.js (Bausteine, Icons), xlsx.js (Excel-Dateien schreiben)
    src/data/store.js     IndexedDB, Sicherung, Zusammenführen
    src/data/library.js   Regeln: Suche, Filter, Duplikate, Fortschritt (kein Bildschirm-Code)
    src/services/         books.js (Buchdaten), backfill.js (leere Felder im Hintergrund nachtragen), years.js (Erstveröffentlichung nachtragen), covers.js (Cover nachtragen, nur mit ISBN), barcode.js (EAN-13 aus Bildern)
    src/features/         eine Datei je Bildschirm; parts.js und cover.js sind gemeinsame Teile;
                          matchscan.js gibt vorhandenen Einträgen per Serien-Scan ISBN und Cover (Regeln: services/matching.js);
                          export.js: Bibliothek als Excel-Datei (nur zum Lesen; neue Felder dort als Spalte eintragen);
                          rescan.js überschreibt die Angaben eines vorhandenen Mediums
    src/main.js           Start, Navigation, App.go(), App.refresh()

- Klassische Skripte, keine ES-Module: `import` geht nicht mit `file://`.
- Ein Modul je Datei; der Kopfkommentar nennt sein Global und was es benutzt.
- Neue Datei: in `index.html` und in `sw.js` eintragen.
- Elemente mit `el()` bauen, nie Daten in `innerHTML`. Links vor dem Öffnen durch `Format.webUrl()`.
- Eine Ansicht gibt `{ title, node, back?, action?, ready?, leave? }` zurück.

## Daten
- `items`: Medien. `media` ist `book`, `ebook` oder `audio`, `owner` ist `me`, `mother` oder `shared`,
  `shelves` eine Liste von Kennungen, `cover` eine Webadresse oder der Schlüssel eines eigenen Bildes,
  `year` das Jahr der Ausgabe, `workYear` das der Erstveröffentlichung, `noYear` heißt: bewusst
  geleert, nicht automatisch ergänzen (ebenso `noCover` beim Cover), `runtime` in Minuten, `workId` verbindet von Hand verknüpfte Ausgaben.
- `personal`: Status, Fortschritt (`page`, `minutes` oder beim E-Book `percent`), Bewertung, Notizen, Zitate. Schlüssel `person:medium`.
  Personen sind `me` und `mother`, wie bei `owner`; die Kennungen bleiben, die Namen stehen in `Library.people()`.
  Für wen die Ansicht gilt (Einstellungen, voreingestellt `me`), steht in `meta` (`person`). Wer später speichert (Notizen, Formular), hält die
  Person beim Zeichnen fest (`from`: aus den Bücherlisten von dieser Person verschoben und seitdem unberührt) und gibt sie an `mine(medium, wer)` und `saveMine()` weiter.
  Status `''` (oder kein Eintrag) heißt: noch offen, etwa nach einem Import; zählt nicht als ungelesen.
- `loans`: Ausleihen gedruckter Bücher: `itemId`, `to`, `since`, `due`, `returned` (leer, solange
  verliehen), `notes`. Zurückgegebene bleiben als Historie stehen.
- `shelves`, `locations`, `settings` (Namen); `covers` (Bilder); `meta` (nur dieses Gerät: Person, Ansicht, letzte Auswahl der Vorschläge,
  Google-Schlüssel, Scan-Liste, Nachscan-Liste, vergebliche Jahres- und Coversuchen; nie in der Sicherung).
- Sicherung: Version 2 seit E-Books und Ausleihe; Version 1 wird weiter gelesen.

## Regeln
1. Gelöschtes bleibt als `deleted: true` stehen, sonst bringt eine alte Sicherung es zurück.
   Zurück kommt es nur auf Nachfrage: `Store.restore(datei, { revive: true })`, mit allem, was zum Medium gehört.
2. Änderungen immer über `Store.save()` (setzt den Zeitstempel für das Zusammenführen). Automatisch
   Ergänztes mit `keepTime`, damit es keine echte Änderung eines anderen Geräts verdrängt. `save()` schreibt nur geänderte
   Felder auf den Stand der Datenbank, weil mehrere Tabs offen sein können.
3. Datenbank nur mit neuer Versionsnummer ändern; vorhandene Daten müssen erhalten bleiben.
4. Nur Cover zur genauen Ausgabe übernehmen, also nie über Titel und Autor suchen (Niklas: lieber keins als ein falsches). Die Cover der Nationalbibliothek (portal.dnb.de) sind
   gegen automatische Abrufe geschützt: nicht benutzen und nicht umgehen.
5. `workYear` nie raten und nie überschreiben: `Books.firstYear()` verlangt gleichen Titel und Autor.
   Open Library ist dafür zu ungenau (Krabat: 1900).
   Wikidata sperrt bei vielen gleichzeitigen Anfragen, deshalb immer über `Years` (eine nach der anderen).
6. Keine kostenpflichtigen Dienste ohne Zustimmung. Google Books nur mit eigenem Schlüssel.

## Stand (Dezember 2026)
Stufe 1 ist gebaut, dazu E-Books, Jahr der Erstveröffentlichung und Ausleihe. Stufe 2 fehlt noch: Wunschliste, Empfehlungen an die andere Person,
Statistiken. Zwei Personen wechseln auf einem Gerät ohne Passwort. Später: Sync mit Anmeldung.
Noch nicht geprüft: Scannen mit einer echten Kamera und die Installation auf einem Handy.
