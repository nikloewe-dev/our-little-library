// Ordnet ein gescanntes Buch einem Eintrag zu, der noch keine ISBN hat (zum Beispiel aus einer importierten Liste).
// Global: Matching. Benutzt: Library, Books, Format, Isbn
'use strict';
const Matching = (() => {
  const { plain } = Format;
  const hasIsbn = (item) => Boolean(Isbn.of(item));

  // Ähnlichkeit zweier Texte von 0 bis 1 (Levenshtein), für Tippfehler in Listen
  function alike(a, b) {
    if (!a || !b) return 0;
    const long = Math.max(a.length, b.length);
    if (Math.abs(a.length - b.length) > long * 0.3) return 0;
    let row = Array.from({ length: b.length + 1 }, (_, n) => n);
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      row = next;
    }
    return 1 - row[b.length] / long;
  }

  // Nummer eines Bandes oder Teils: "Faust II", "zweiter Teil", "Band 30", "Bd. 5"; '' wenn keine dasteht
  const ROMAN = ['', 'i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii', 'xiii', 'xiv', 'xv'];
  const ORDINAL = ['', 'erst', 'zweit', 'dritt', 'viert', 'funft', 'sechst', 'siebt', 'acht', 'neunt', 'zehnt'];
  const numberOf = (word) => {
    const roman = ROMAN.indexOf(word), ordinal = ORDINAL.findIndex((o) => o && new RegExp(`^${o}e?[rsn]?$`).test(word));
    return /^\d{1,3}$/.test(word) ? String(Number(word)) : roman > 0 ? String(roman) : ordinal > 0 ? String(ordinal) : '';
  };
  const NUMBER = 'nr|no|nummer';
  const PART = 'teil|band|bd|buch|folge|volume|vol|part|book|tome';
  function volume(text, loose = true) {
    const words = plain(text), after = words.match(new RegExp(`\\b(?:${PART}|${NUMBER}) (\\w+)`)), before = words.match(new RegExp(`(\\w+) (?:${PART})\\b`));
    // Auch ohne Wort davor: "Die Saga; 2", "#7", "7. Der Kampf"
    const bare = loose && String(text || '').match(/(?:^|[;:,.(#]\s*)(\d{1,3})\s*(?:[;:,.)]|$)/);
    return (after && numberOf(after[1])) || (before && numberOf(before[1])) || (bare ? numberOf(bare[1]) : '');
  }
  const volumeOf = (x) => volume(x.title) || volume(x.subtitle) || volume(x.edition, false) || (/\s/.test(plain(x.title)) ? numberOf(plain(x.title).split(' ').at(-1)) : '');
  // "Harry Potter 1" -> "harry potter"
  const series = (title) => { const words = plain(title).split(' '); if (words.length > 1 && numberOf(words.at(-1))) words.pop(); return words.join(' ').replace(new RegExp(` (?:${PART}|${NUMBER})$`), ''); };

  // 2: gleicher Titel, 1: ähnlich oder Teil davon, 0.5: höchstens dieselbe Reihe, 0: anders
  function titleRank(draft, item) {
    const forms = (x) => [...new Set([plain(x.title), plain(`${x.title} ${x.subtitle || ''}`)])].filter(Boolean);
    let best = 0;
    for (const a of forms(draft)) for (const b of forms(item)) {
      if (a === b) return 2;
      const [short, long] = a.length < b.length ? [a, b] : [b, a];
      if ((short.length >= 4 && ` ${long} `.includes(` ${short} `)) || (short.length >= 5 && alike(a, b) >= 0.85)) best = 1;
    }
    if (best) return best;
    const [a, b] = [plain(draft.title), series(item.title)];
    return b.length >= 5 && b !== plain(item.title) && ` ${a} `.includes(` ${b} `) ? 0.5 : 0;
  }

  // 2: gleicher Autor, 1: ähnlich geschrieben oder nicht angegeben, 0: anders
  function authorRank(draft, item) {
    const known = Library.authors(draft), wanted = Library.authors(item);
    if (!known.length || !wanted.length) return 1;
    let best = 0;
    for (const a of known) for (const b of wanted) {
      if (Books.sameAuthor(a, b)) return 2;
      const [x, y] = [a, b].map((name) => plain(name).split(' '));
      if (x.some((word) => word.length >= 4 && y.some((other) => alike(word, other) >= 0.8))) best = 1;
    }
    return best;
  }

  // 2: sicher dasselbe Werk, 1 oder 0.5: möglich, 0: nein
  function rank(draft, item) {
    if (item.media !== draft.media) return 0;
    const title = titleRank(draft, item);
    if (!title) return 0;
    const author = authorRank(draft, item);
    if (title === 2) return author === 2 ? 2 : 1;
    return author === 2 || (author && title === 1) ? title : 0;
  }

  const cover = (binding) => (/hardcover|leinen/i.test(binding || '') ? 'Hardcover' : /taschenbuch|broschiert/i.test(binding || '') ? 'Taschenbuch' : '');
  // Was gegen diese Ausgabe spricht; '' wenn nichts
  function conflict(draft, item) {
    const differs = (a, b, same = (x, y) => x === y) => a && b && !same(plain(a), plain(b));
    const part = (x, y) => x.includes(y) || y.includes(x);
    if (volumeOf(draft) !== volumeOf(item)) return volumeOf(draft) ? `Gescannt wurde Band oder Teil ${volumeOf(draft)}.` : `Eingetragen ist Band oder Teil ${volumeOf(item)}.`;
    if (differs(cover(draft.binding), cover(item.binding))) return `Eingetragen ist ${cover(item.binding)}, gescannt wurde ${cover(draft.binding)}.`;
    if (differs(draft.language, item.language)) return `Eingetragen ist ${item.language}, gescannt wurde ${draft.language}.`;
    if (differs(draft.year, item.year)) return `Eingetragen ist eine Ausgabe von ${item.year}, gescannt wurde eine von ${draft.year}.`;
    if (differs(draft.publisher, item.publisher, part)) return `Eingetragen ist der Verlag ${item.publisher}, gescannt wurde ${draft.publisher}.`;
    if (differs(draft.subtitle, item.subtitle, part)) return 'Der Untertitel ist ein anderer.';
    return '';
  }

  // drafts: Ergebnisse zur ISBN. Ergibt { clear: Medium } oder { options: [Medien], reason }.
  function find(isbn, drafts, items) {
    const open = items.filter((i) => !hasIsbn(i));
    const known = items.filter((i) => Isbn.of(i) === isbn);
    // Ohne Treffer in den Datenbanken hilft das schon eingetragene Exemplar weiter.
    const sources = drafts.length ? drafts : known;
    const ranked = open.map((item) => ({ item, rank: Math.max(0, ...sources.map((d) => rank(d, item))) })).filter((r) => r.rank)
      .sort((a, b) => b.rank - a.rank);
    const strong = ranked.filter((r) => r.rank === 2).map((r) => r.item), options = ranked.slice(0, 6).map((r) => r.item);
    if (known.length) return { known, options: strong.slice(0, 6), reason: strong.length ? 'Diese ISBN ist schon eingetragen. Ist das ein weiteres Exemplar?' : '' };
    if (strong.length === 1) {
      const draft = sources.find((d) => rank(d, strong[0]) === 2), 
        near = ranked.some((r) => r.item !== strong[0] && sources.some((d) => titleRank(d, r.item) === 1 && authorRank(d, r.item) === 2));
      const reason = draft.isbn13 !== isbn ? 'Die gefundenen Angaben gehören zu einer anderen ISBN, zum Beispiel zu einem anderen Band.'
        : sources.length > 1 ? 'Zu dieser ISBN gibt es mehrere Angaben.' : conflict(draft, strong[0]) || (near ? 'Es gibt ähnliche Einträge.' : '');
      return reason ? { options, reason } : { clear: strong[0] };
    }
    return { options, reason: strong.length ? 'Mehrere Einträge passen.' : options.length ? 'Passt vielleicht hierzu.' : '' };
  }

  const FIELDS = ['subtitle', 'author', 'authors2', 'originalTitle', 'year', 'publisher', 'edition', 'pages', 'binding', 'language', 'genre', 'blurb', 'blurbUrl'];
  // Nur die Felder, die dazukommen: ISBN und Angaben, die bisher leer waren. Eingetragenes bleibt.
  function additions(isbn, draft, item, image = '') {
    const next = { isbn13: isbn, isbn10: Isbn.to10(isbn) };
    // Die Angaben müssen zu genau dieser ISBN gehören.
    const exact = draft && draft.isbn13 === isbn ? draft : {};
    for (const key of FIELDS) if (exact[key] && !item[key]) next[key] = exact[key];
    if (next.subtitle && ` ${plain(item.title)} `.includes(` ${plain(next.subtitle)} `)) delete next.subtitle;
    if (image && !item.cover && !item.noCover) next.cover = image;
    return next;
  }

  return { hasIsbn, volumeOf, alike, rank, conflict, find, additions };
})();
