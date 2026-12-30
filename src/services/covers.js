// Trägt fehlende Cover nach, aber nur zur genauen Ausgabe: Ohne ISBN gibt es keins.
// Über Titel und Autor zu suchen wäre geraten; die meisten Werke haben viele Ausgaben.
// Global: Covers. Benutzt: Backfill, Isbn, Books
'use strict';
const Covers = (() => {
  // Open Library erlaubt etwa 100 Cover in fünf Minuten, daher die Pause.
  const fill = Backfill.create({
    field: 'cover', memo: 'coverTried', lock: 'our-little-library-covers', pause: 4000, patience: 8,
    missing: (item) => !item.cover && !item.noCover && Boolean(Isbn.of(item)),
    keyOf: (item) => Isbn.of(item),
    search: (item) => Books.coverByIsbn(Isbn.of(item)),
  });

  return { fill };
})();
