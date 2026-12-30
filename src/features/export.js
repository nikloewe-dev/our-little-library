// Bibliothek als Excel-Datei: zum Lesen, Sortieren und Drucken. Zum Übertragen auf andere Geräte dient die Sicherung.
// Global: ExcelExport. Benutzt: Store, Library, Format, Xlsx, dom.js
'use strict';
const ExcelExport = (() => {
  const day = (time) => (time ? Format.isoDay(new Date(time)) : '');
  // [Überschrift, Wert(medium, persönliches, offene Ausleihe), Breite, Art]. Leere Spalten fallen weg, die mit '!' bleiben immer.
  // '~' steht vor Persönlichem: Die Überschrift nennt die Person, die exportiert.
  const COLUMNS = [
    ['!Titel', (i) => i.title, 40], ['Untertitel', (i) => i.subtitle, 28], ['!Autor', (i) => i.author, 24], ['Weitere Autoren', (i) => i.authors2, 24],
    ['!Medium', (i) => Format.MEDIA[i.media], 17], ['!Besitzer', (i) => Library.owners()[i.owner], 13],
    ['!~Status', (i, own) => Format.STATUS[i.media][own.status], 18], ['!~Bewertung 1 bis 5', (i, own) => own.rating || '', 19, 'number'],
    ['!Regale', (i) => Library.shelvesOf(i).map((s) => s.name).join(', '), 22], ['!Standort', (i) => Library.locationOf(i), 26],
    ['!Erstmals erschienen', (i) => i.workYear, 20, 'number'], ['!Jahr dieser Ausgabe', (i) => i.year, 20, 'number'], ['Genre', (i) => i.genre, 20],
    ['!Verliehen an', (i, own, loan) => loan?.to, 16], ['Verliehen seit', (i, own, loan) => loan?.since, 14, 'date'], ['Rückgabe geplant', (i, own, loan) => loan?.due, 17, 'date'],
    ['Sprecher', (i) => Library.narrators(i).join(', '), 24], ['Laufzeit in Minuten', (i) => i.runtime || '', 19, 'number'], ['Verlag', (i) => i.publisher, 20], ['Auflage', (i) => i.edition, 14],
    ['Ausgabeart', (i) => i.binding, 14], ['Seiten', (i) => i.pages || '', 9, 'number'], ['Sprache', (i) => i.language, 13], ['!ISBN-13', (i) => i.isbn13, 16], ['ISBN-10', (i) => i.isbn10, 13],
    ['ASIN', (i) => i.asin, 13], ['Andere Nummer', (i) => i.otherId, 16], ['Originaltitel', (i) => i.originalTitle, 26], ['Fassung', (i) => i.abridged, 12], ['Art', (i) => i.audioKind, 11],
    ['Anbieter', (i) => i.provider, 16], ['Link', (i) => i.link, 24], ['~Begonnen am', (i, own) => own.started, 14, 'date'], ['~Abgeschlossen am', (i, own) => own.finished, 18, 'date'],
    ['~Fortschritt in %', (i, own) => Library.percent(i, own) ?? '', 16, 'number'], ['Gekauft am', (i) => i.purchaseDate, 13, 'date'], ['Kaufpreis in €', (i) => i.price, 15, 'money'], ['Zustand', (i) => i.condition, 12],
    ['~Notizen', (i, own) => own.notes, 40], ['Klappentext', (i) => i.blurb, 40], ['!Hinzugefügt am', (i) => day(i.createdAt), 16, 'date'],
  ];

  function table(name, columns, records) {
    const cells = columns.map(([title, value, width, type]) => ({ title: title.replace(/^!?(~?)(.*)/, (all, own, text) => (own ? `${text} (${Library.nameOf()})` : text)), always: title[0] === '!', width, type, values: records.map((r) => value(...r) ?? '') }))
      .filter((c) => c.always || c.values.some((v) => v !== ''));
    return { name, columns: cells, rows: records.map((_, n) => cells.map((c) => c.values[n])) };
  }

  // Ein Blatt mit einer Zeile je Medium; Ausleihen und Zitate bekommen eigene, wenn es welche gibt.
  function sheets(items) {
    const ids = new Set(items.map((i) => i.id));
    const loans = Library.loans().filter((l) => ids.has(l.itemId)).map((l) => [l, Store.get('items', l.itemId)]);
    const quotes = items.flatMap((i) => (Library.mine(i).quotes || []).map((q) => [q, i]));
    return [
      table('Bibliothek', COLUMNS, items.map((i) => [i, Library.mine(i), Library.loanOf(i)])),
      loans.length && table('Ausleihen', [['!Titel', (l, i) => i.title, 40], ['!Autor', (l, i) => i.author, 24], ['!Besitzer', (l, i) => Library.owners()[i.owner], 13], ['!Verliehen an', (l) => l.to, 18], ['!Verliehen am', (l) => l.since, 14, 'date'],
        ['!Rückgabe geplant', (l) => l.due, 17, 'date'], ['!Zurück am', (l) => l.returned, 13, 'date'], ['Notizen', (l) => l.notes, 40]], loans),
      quotes.length && table('Zitate', [['!Titel', (q, i) => i.title, 40], ['!Autor', (q, i) => i.author, 24], ['!Zitat', (q) => q.text, 60], ['!Stelle', (q) => q.where, 12], ['Kommentar', (q) => q.comment, 40]], quotes),
    ].filter(Boolean);
  }

  // ids: nur diese Medien, sonst alle nach Titel
  async function save(ids) {
    try {
      await Store.reload(); // Stand der anderen Tabs
      const items = ids ? ids.map((id) => Store.get('items', id)).filter(Boolean) : Library.list({}, 'az');
      if (!items.length) return toast('Es gibt noch nichts zum Exportieren.');
      saveFile(await Xlsx.build(sheets(items)), `our-little-library-${Format.today()}.xlsx`);
      toast(`Die Excel-Datei mit ${Format.count(items.length, 'Medium', 'Medien')} liegt bei deinen Downloads.`);
    } catch (error) { toast(`Export nicht möglich: ${error.message}`); }
  }

  return { save, sheets };
})();
