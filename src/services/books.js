// Buchdaten aus dem Internet: Deutsche Nationalbibliothek (DNB), Open Library und,
// falls ein eigener Schlüssel eingetragen ist, Google Books. Kein Bildschirm-Code.
// Global: Books. Benutzt: Format, Isbn
// Ein "Entwurf" (draft) hat dieselben Felder wie ein Medium in der Datenbank.
'use strict';
const Books = (() => {
  const DNB = 'https://services.dnb.de/sru/dnb';
  const OL = 'https://openlibrary.org';
  const GOOGLE = 'https://www.googleapis.com/books/v1/volumes';

  async function get(url, type, wait = 15000) {
    const response = await fetch(url, { signal: AbortSignal.timeout(wait), credentials: 'omit' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response[type]();
  }
  const withParams = (url, params) => `${url}?${new URLSearchParams(params)}`;
  const year = (text) => String(text || '').match(/\b(1[4-9]|20)\d\d\b/)?.[0] || '';
  // Ohne leere Felder, damit sich Quellen ergänzen können.
  const tidy = (draft) => Object.fromEntries(Object.entries(draft).filter(([, v]) => v !== '' && v != null && !(Array.isArray(v) && !v.length)));

  // ---- Deutsche Nationalbibliothek (MARC 21)
  // NFC: Umlaute kommen dort zerlegt an (o + Punkte).
  const strip = (text) => String(text || '').normalize('NFC').replace(/[\u0098\u009c]/g, '').replace(/\s+/g, ' ').trim();
  // "Fitzek, Sebastian" -> "Sebastian Fitzek"
  const turnName = (name) => { const [last, first] = strip(name).split(/,\s*/); return first ? `${first} ${last}` : last; };

  function runtimeOf(text) {
    const hours = text.match(/(\d+)\s*(?:Std|Stunden|h\b)\.?/i), minutes = text.match(/(\d+)\s*(?:Min|min)/);
    return (hours ? hours[1] * 60 : 0) + (minutes ? Number(minutes[1]) : 0) || '';
  }

  function bindingOf(text) {
    if (/leinen|gewebe/i.test(text)) return 'Leinen';
    if (/festeinband|hardcover|hardback|\bpp\b|gebunden|\bgeb\b/i.test(text)) return 'Hardcover';
    if (/taschenbuch|softcover|softback|paperback|\bkart\b/i.test(text)) return 'Taschenbuch';
    return /brosch/i.test(text) ? 'Broschiert' : '';
  }

  function fromMarc(record) {
    const nodes = [...record.getElementsByTagNameNS('*', 'datafield')].map((node) => ({
      tag: node.getAttribute('tag'), ind2: node.getAttribute('ind2'),
      sub: [...node.children].map((s) => [s.getAttribute('code'), strip(s.textContent)]),
    }));
    const fields = (...tags) => nodes.filter((n) => tags.includes(n.tag));
    const values = (field, code) => (field ? field.sub.filter(([c]) => c === code).map(([, v]) => v) : []);
    const one = (field, code) => values(field, code)[0] || '';
    const texts = (code, ...tags) => fields(...tags).flatMap((f) => values(f, code));

    const type = record.getElementsByTagNameNS('*', 'leader')[0]?.textContent[6];
    const online = texts('b', '338').includes('cr') || texts('a', '300').some((t) => /online-ressource/i.test(t));
    const media = type === 'i' ? 'audio' : online ? 'ebook' : 'book';

    // Bei mehrbändigen Werken steht auch die Nummer des Gesamtwerks dabei; die eigene hat zusätzlich $9.
    const isbnFields = fields('020');
    const own = isbnFields.filter((f) => one(f, '9'));
    const isbns = [...new Set((own.length ? own : isbnFields).map((f) => Isbn.to13(one(f, 'a'))).filter(Boolean))];

    const heading = fields('245')[0];
    const part = strip(values(heading, 'n').join(' ')).replace(/\.$/, '');
    const partTitle = one(heading, 'p');
    let title = one(heading, 'a'), subtitle = one(heading, 'b');
    if (partTitle) [title, subtitle] = [partTitle, [title, part].filter(Boolean).join(', ')];
    else if (part) title = `${title} – ${part}`;

    const persons = fields('100', '700').map((f) => ({ name: turnName(one(f, 'a')), roles: [...values(f, '4'), ...values(f, 'e')].join(' ') }));
    const role = (pattern) => [...new Set(persons.filter((p) => pattern.test(p.roles)).map((p) => p.name))];
    const authors = role(/\baut\b|verfasser/i);
    const narrators = media === 'audio' ? role(/\b(nrt|spk|act)\b|erzähler|sprecher/i) : [];
    if (!authors.length && fields('100').length) authors.push(persons[0].name);

    // Lebensdaten und Übersetzung braucht nur firstYear().
    const born = Number(fields('100', '700').find((f) => turnName(one(f, 'a')) === authors[0] && /^\d{4}/.test(one(f, 'd')))?.sub.find(([c]) => c === 'd')[1].slice(0, 4)) || '';
    const translated = texts('h', '041').some((code) => code !== 'ger') || persons.some((p) => /\btrl\b|übersetz/i.test(p.roles))
      || /übers|übertr|\baus (dem|d\.) |\b(dt|deutsch)\.? von/i.test(one(heading, 'c')) || '';
    // Hier steht bei älteren Übersetzungen der Originaltitel: $t Män som hatar kvinnor $g dt.
    const uniform = fields('700').find((f) => one(f, 't') && /^dt|^deutsch/i.test(one(f, 'g')));

    // Bei Netzpublikationen steht hier manchmal nur die Bibliothek, die sie aufbewahrt.
    const imprints = fields('264', '260').filter((f) => !/deutsche nationalbibliothek/i.test(one(f, 'b')));
    const imprint = imprints.find((f) => f.ind2 === '1') || imprints[0];
    const extent = texts('a', '300').join(' ');
    const about = [...texts('a', '250', '500', '653'), ...texts('c', '020')].join(' | ');
    const isGenre = (t) => !/fiktionale darstellung|hörbuch|\bcd\b|download/i.test(t);
    const topics = fields('655').filter((f) => one(f, '2') === 'gatbeg').map((f) => one(f, 'a')).filter(isGenre);
    const forms = texts('a', '655').filter(isGenre);

    return tidy({
      media, title, subtitle, isbns,
      author: authors[0], authors2: authors.slice(1).join(', '),
      narrator: narrators[0], narrators2: narrators.slice(1).join(', '),
      originalTitle: one(fields('240')[0], 'a') || one(fields('765')[0], 't') || one(uniform, 't'), born, translated,
      publisher: one(imprint, 'b'), year: year(one(imprint, 'c')), estimated: /^\[/.test(one(imprint, 'c')) || '',
      edition: one(fields('250')[0], 'a'),
      pages: media !== 'audio' ? Number(extent.match(/(\d+)\s*(?:Seiten|S\.|ungezählte)/)?.[1]) || '' : '',
      runtime: media === 'audio' ? runtimeOf(extent) : '',
      language: Format.LANGUAGES[texts('a', '041')[0]] || '',
      genre: (topics.length ? topics : forms).slice(0, 2).join(', '),
      binding: media === 'book' ? bindingOf([...texts('c', '020'), ...texts('a', '653').filter((t) => t.startsWith('(Produktform'))].join(' ')) : '',
      abridged: media !== 'audio' ? '' : /ungekürzt|ungek\.|vollständige lesung/i.test(about) ? 'Ungekürzt' : /gekürzt|gek\./i.test(about) ? 'Gekürzt' : '',
      audioKind: media !== 'audio' ? '' : /hörspiel/i.test(`${about} ${title} ${subtitle}`) ? 'Hörspiel' : 'Hörbuch',
      blurbUrl: Format.webUrl(one(fields('856').find((f) => one(f, '3') === 'Inhaltstext'), 'u')),
      source: 'Deutsche Nationalbibliothek',
    });
  }

  async function dnb(query, maximumRecords = 20) {
    const text = await get(withParams(DNB, { version: '1.1', operation: 'searchRetrieve', recordSchema: 'MARC21-xml', maximumRecords, query }), 'text');
    const xml = new DOMParser().parseFromString(text, 'text/xml');
    if (xml.querySelector('parsererror')) throw new Error('unlesbare Antwort');
    return [...xml.getElementsByTagNameNS('*', 'record')].filter((r) => r.getElementsByTagNameNS('*', 'leader').length && !r.getElementsByTagNameNS('*', 'recordData').length)
      .map(fromMarc).filter((d) => d.title);
  }

  // ---- Open Library
  async function openLibrary(isbn) {
    const books = await get(withParams(`${OL}/api/books`, { bibkeys: `ISBN:${isbn}`, format: 'json', jscmd: 'data' }), 'json', 8000);
    const book = books[`ISBN:${isbn}`];
    if (!book) return [];
    const authors = (book.authors || []).map((a) => a.name);
    return [tidy({
      media: 'book', title: book.title, subtitle: book.subtitle, isbns: [isbn],
      author: authors[0], authors2: authors.slice(1).join(', '),
      publisher: book.publishers?.[0]?.name, year: year(book.publish_date), pages: book.number_of_pages,
      covers: book.cover?.large ? [book.cover.large] : [], source: 'Open Library',
    })];
  }

  async function openLibrarySearch({ title, author }) {
    const params = { limit: 12, fields: 'title,author_name,editions,editions.title,editions.subtitle,editions.isbn,editions.cover_i,editions.publisher,editions.publish_date,editions.language' };
    if (title) params.title = title;
    if (author) params.author = author;
    const found = await get(withParams(`${OL}/search.json`, params), 'json', 8000);
    return (found.docs || []).map((work) => {
      const book = work.editions?.docs?.[0] || {};
      const isbn = (book.isbn || []).map(Isbn.to13).find(Boolean);
      return tidy({
        media: 'book', title: book.title || work.title, subtitle: book.subtitle, isbns: isbn ? [isbn] : [],
        author: work.author_name?.[0], authors2: (work.author_name || []).slice(1, 4).join(', '),
        publisher: book.publisher?.[0], year: year(book.publish_date?.[0]),
        language: Format.LANGUAGES[book.language?.[0]] || '',
        covers: book.cover_i ? [`https://covers.openlibrary.org/b/id/${Number(book.cover_i)}-L.jpg`] : [], source: 'Open Library',
      });
    });
  }

  // ---- Google Books (nur mit eigenem Schlüssel; ohne ist das gemeinsame Tageslimit meist verbraucht)
  async function google(query, key, limit = 10) {
    const found = await get(withParams(GOOGLE, { q: query, key, maxResults: limit }), 'json');
    return (found.items || []).map(({ volumeInfo: v = {} }) => {
      const ids = (v.industryIdentifiers || []).map((i) => Isbn.to13(i.identifier)).filter(Boolean);
      const picture = v.imageLinks?.thumbnail?.replace(/^http:/, 'https:').replace('&edge=curl', '');
      return tidy({
        media: 'book', title: v.title, subtitle: v.subtitle, isbns: [...new Set(ids)],
        author: v.authors?.[0], authors2: (v.authors || []).slice(1).join(', '), publisher: v.publisher, year: year(v.publishedDate),
        pages: v.pageCount || '', language: Format.LANGUAGES[v.language] || '', genre: (v.categories || []).join(', '), blurb: v.description,
        covers: picture ? [picture] : [], source: 'Google Books',
      });
    }).filter((d) => d.title);
  }

  // ---- Zusammenführen
  function finish(draft) {
    const { isbns = [], ...rest } = draft;
    const isbn13 = rest.isbn13 || isbns[0] || '';
    return { ...rest, isbn13, isbn10: Isbn.to10(isbn13), covers: rest.covers || [] };
  }
  const merge = (first, ...others) => others.reduce((sum, d) => ({ ...d, ...sum, covers: [...(sum.covers || []), ...(d.covers || [])] }), first);

  // Wartet auf alle Quellen. Fällt eine aus, zählen die anderen.
  async function ask(sources) {
    const results = await Promise.allSettled(sources);
    if (results.every((r) => r.status === 'rejected')) {
      throw new Error(navigator.onLine === false
        ? 'Keine Internetverbindung. Du kannst es später erneut versuchen oder die Angaben selbst eintragen.'
        : 'Die Buchdatenbanken antworten gerade nicht. Versuche es gleich noch einmal oder trage die Angaben selbst ein.');
    }
    return { found: results.map((r) => (r.status === 'fulfilled' ? r.value : [])), incomplete: results.some((r) => r.status === 'rejected') };
  }

  // Alle passenden Ausgaben zu einer ISBN; meist genau eine. "incomplete": eine Quelle fiel aus.
  async function byIsbn(text, { googleKey } = {}) {
    const isbn = Isbn.to13(text);
    if (!isbn) throw new Error('Das ist keine gültige ISBN.');
    const { found: [german, open, more = []], incomplete } = await ask([dnb(`isbn=${isbn}`), openLibrary(isbn), ...(googleKey ? [google(`isbn:${isbn}`, googleKey)] : [])]);
    const exact = german.filter((d) => d.isbns?.includes(isbn));
    const others = [...open, ...more.filter((d) => d.isbns?.includes(isbn))];
    const own = (d) => finish({ ...d, isbn13: isbn });
    let drafts;
    if (exact.length > 1) drafts = exact.map(own);
    else if (exact.length) drafts = [own(exact[0].media === 'audio' ? exact[0] : merge(exact[0], ...others))];
    else if (others.length) drafts = [own(merge(...others))];
    else drafts = german.map(finish); // zum Beispiel die Bände eines Gesamtwerks
    return { drafts, incomplete };
  }

  const quote = (text) => `"${String(text).replace(/["\\]/g, ' ').trim()}"`;

  // Aus einem gedruckten Buch wird ein E-Book: Was nur zur gedruckten Ausgabe gehört, fällt weg.
  function asEbook({ title, subtitle, author, authors2, originalTitle, language, genre, blurb, blurbUrl, source }) {
    return finish({ media: 'ebook', title, subtitle, author, authors2, originalTitle, language, genre, blurb, blurbUrl, source });
  }

  async function search({ title, author, narrator, media }, { googleKey } = {}) {
    const query = [title && `tit=${quote(title)}`, author && `per=${quote(author)}`, narrator && `per=${quote(narrator)}`].filter(Boolean).join(' and ');
    if (!query) throw new Error('Gib einen Titel oder einen Namen ein.');
    const sources = media === 'audio'
      ? [dnb(query, 100), dnb(`${query} and WOE=lesung`, 50)]
      : media === 'ebook' ? [dnb(`${query} and mat=online`, 50)]
        : [dnb(`${query} and mat=books`, 30), openLibrarySearch({ title, author })];
    if (googleKey && media === 'book') sources.push(google([title && `intitle:${quote(title)}`, author && `inauthor:${quote(author)}`].filter(Boolean).join(' '), googleKey));
    const { found, incomplete } = await ask(sources);
    const seen = new Set();
    const drafts = found.flat().filter((d) => d.media === media).map(finish).filter((d) => {
      const key = d.isbn13 || [d.title, d.author, d.publisher, d.year, d.narrator].join('|');
      return !seen.has(key) && seen.add(key);
    });
    // Zuerst das Buch selbst, nicht Bücher darüber; dann Treffer mit dem gesuchten Titel, auf Deutsch, dann Englisch; sonst wie geliefert.
    const rank = (d) => (title && sameTitle(d.title, title) && (!author || Format.plain(`${d.author} ${d.authors2}`).includes(surname(author))) ? -8 : 0) + (title && !Format.plain(d.title).includes(Format.plain(title)) ? 4 : 0) + (d.language === 'Deutsch' ? 0 : d.language === 'Englisch' ? 1 : 2);
    return { drafts: drafts.sort((a, b) => rank(a) - rank(b)).slice(0, 40), incomplete };
  }

  // ---- Jahr, in dem das Werk zum ersten Mal erschien (nicht die Ausgabe)
  // Lieber kein Jahr als das eines anderen Werkes: Titel und Nachname müssen genau passen.
  const surname = (name) => Format.plain(String(name || '').trim().split(' ').at(-1));
  // Gleicher Nachname, und der erste Vorname oder sein Anfangsbuchstabe passt ("J. K." und "Joanne").
  // Nur wer allein nach dem Nachnamen sucht, bekommt jeden Vornamen: Wikidata nennt auch bloß "Kafka".
  function sameAuthor(found, wanted) {
    if (!surname(found) || surname(found) !== surname(wanted)) return false;
    const [x, y] = [found, wanted].map((name) => Format.plain(name)).map((name) => (name === surname(found) ? '' : name.split(' ')[0]));
    return !y || x === y || (x !== '' && (x.length === 1 || y.length === 1) && x[0] === y[0]);
  }
  // Unter diesen Titeln gibt es viele verschiedene Sammlungen; ein Jahr wäre geraten.
  const collected = (title) => /^(gesammelte|samtliche|ausgewahlte|die schonsten) |^(gedichte|marchen|erzahlungen|novellen|briefe|werke|dramen|balladen|essays|kurzgeschichten|tagebucher|geschichten)$/.test(Format.plain(title));
  const sameTitle = (a, b) => { const x = Format.plain(a), y = Format.plain(b); return x === y || x.startsWith(`${y} oder `); };

  // Wertet die ältesten Einträge der Nationalbibliothek aus. Sie sammelt alles, was seit 1913 in
  // Deutschland erschien; bei deutschen Originalen ist der älteste Eintrag also die Erstausgabe.
  function earliest(records, { title, author }) {
    const fits = records.filter((d) => d.year && sameTitle(d.title, title)
      && [d.author, ...(d.authors2 || '').split(', ')].some((name) => sameAuthor(name, author)) && (!d.language || d.language === 'Deutsch'));
    if (!fits.length) return { translated: false, year: '' };
    // Jahre in eckigen Klammern hat die Bibliothek geschätzt; ein sicheres kurz danach ist verlässlicher.
    const low = (list) => Math.min(...list.map((d) => Number(d.year)));
    const first = low(fits), certain = low(fits.filter((d) => !d.estimated));
    return { born: fits.find((d) => d.born && sameAuthor(d.author, author))?.born, translated: fits.some((d) => d.translated), year: String(certain - first <= 2 ? certain : first), originalTitle: fits.find((d) => d.translated && d.originalTitle)?.originalTitle };
  }

  const WIKIDATA = 'https://www.wikidata.org/w/api.php';
  const wikidata = (params) => get(withParams(WIKIDATA, { format: 'json', origin: '*', ...params }), 'json');

  async function wikidataYear(title, author) {
    const { search: hits = [] } = await wikidata({ action: 'wbsearchentities', type: 'item', language: 'de', limit: 10, search: title.normalize('NFC') });
    if (!hits.length) return '';
    const languages = 'de|en|mul';
    const { entities = {} } = await wikidata({ action: 'wbgetentities', props: 'claims|labels|aliases', languages, ids: hits.map((h) => h.id).join('|') });
    const values = (entity, property) => (entity.claims?.[property] || []).filter((c) => c.rank !== 'deprecated').map((c) => c.mainsnak?.datavalue?.value).filter(Boolean);
    const names = (entity) => [...Object.values(entity.labels || {}), ...Object.values(entity.aliases || {}).flat()].map((l) => l.value);
    // P50 Autor, P577 erschienen, P629 ist eine Ausgabe von, P57 Regie (Filme), P1476 Titel
    const works = Object.values(entities).filter((e) => values(e, 'P50').length && values(e, 'P577').length && !values(e, 'P629').length && !values(e, 'P57').length
      && [...names(e), ...values(e, 'P1476').map((t) => t.text)].some((name) => sameTitle(name, title)));
    const ids = [...new Set(works.flatMap((w) => values(w, 'P50').map((a) => a.id)))].slice(0, 50);
    if (!ids.length) return '';
    const { entities: authors = {} } = await wikidata({ action: 'wbgetentities', props: 'labels|aliases', languages, ids: ids.join('|') });
    const years = works.filter((w) => values(w, 'P50').some((a) => authors[a.id] && names(authors[a.id]).some((name) => sameAuthor(name, author))))
      .flatMap((w) => values(w, 'P577')).filter((t) => t.precision >= 9 && t.time.startsWith('+')).map((t) => Number(t.time.slice(1, 5))).filter(Boolean);
    return years.length ? String(Math.min(...years)) : '';
  }

  // Ergibt '' wenn nichts sicher passt. Wirft, wenn eine Quelle ausfiel, die es hätte wissen können.
  // Open Library zählt hier nicht: Dort steht oft das Jahr irgendeiner Ausgabe oder ein falsches.
  async function firstYear({ title, author, originalTitle, year: edition }) {
    if (!title || !author || collected(title)) return '';
    const german = earliest(await dnb(`tit=${quote(title)} and per=${quote(author)} and mat=books sortby jhr/sort.ascending`, 40), { title, author });
    // Ein Werk ist nie jünger als seine Ausgaben.
    const limit = Math.min(...[edition, german.year].filter(Boolean).map(Number), new Date().getFullYear());
    const ok = (y) => (y && Number(y) <= limit ? y : '');
    // Vor 1950 ist die Sammlung lückenhaft: zuerst Wikidata fragen. Wer vor 1890 geboren ist,
    // kann schon vor ihrem Beginn veröffentlicht haben; dann zählt sie gar nicht.
    const original = german.year && !german.translated;
    if (original && Number(german.year) >= 1950 && !(german.born < 1890)) return ok(german.year);
    for (const name of new Set([title, originalTitle, german.originalTitle].filter(Boolean))) {
      const found = ok(await wikidataYear(name, author));
      if (found) return found;
    }
    return original && german.born >= 1890 ? ok(german.year) : '';
  }

  // ---- Cover: nur Bilder, die zu genau dieser ISBN oder Ausgabe gehören
  // Die Cover der Nationalbibliothek sind für fremde Seiten gesperrt (Schutz gegen automatische Abrufe).
  const isbnCover = (isbn) => `https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg?default=false`;
  function coverUrls(draft) {
    const isbn = Isbn.to13(draft.isbn13) || Isbn.to13(draft.isbn10);
    return [...new Set([...(draft.covers || []), ...(isbn ? [isbnCover(isbn)] : [])])];
  }

  // '' wenn es sicher keins gibt; wirft, wenn die Quelle nicht antwortet oder sperrt.
  async function coverByIsbn(isbn) {
    const response = await fetch(isbnCover(isbn), { signal: AbortSignal.timeout(15000), credentials: 'omit' });
    if (response.status === 404) return '';
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await loads(isbnCover(isbn)) ? isbnCover(isbn) : '';
  }

  const loads = (url) => new Promise((resolve) => {
    const picture = new Image();
    const end = (ok) => { clearTimeout(timer); resolve(ok); };
    const timer = setTimeout(() => end(false), 12000);
    picture.onload = () => end(picture.naturalWidth > 20);
    picture.onerror = () => end(false);
    picture.src = url;
  });

  async function findCover(draft) {
    for (const url of coverUrls(draft)) if (await loads(url)) return url;
    return '';
  }

  // ---- Links von Hörbuch- und E-Book-Anbietern
  function fromLink(text, media = 'audio') {
    const link = Format.webUrl(text);
    if (!link) return null;
    const { hostname, pathname, searchParams } = new URL(link);
    if (media === 'ebook') {
      const shops = { Kindle: /(^|\.)amazon\.(com|[a-z]{2}|com?\.[a-z]{2})$/, Tolino: /(^|\.)(my)?tolino\.(com|de)$/, Kobo: /(^|\.)kobo\.com$/, 'Google Play Books': /(^|\.)play\.google\.com$/, 'Apple Books': /(^|\.)books\.apple\.com$/ };
      const shop = Object.keys(shops).find((name) => shops[name].test(hostname)) || 'Sonstige';
      const code = pathname.match(/\/(B0[A-Z0-9]{8})(?=\/|$)/)?.[1] || searchParams.get('asin') || '';
      return { link, provider: shop, asin: shop === 'Kindle' && /^B0[A-Z0-9]{8}$/.test(code) ? code : '' };
    }
    const hosts = { Audible: /(^|\.)audible\.(com|[a-z]{2}|com?\.[a-z]{2})$/, Spotify: /(^|\.)spotify\.com$/, BookBeat: /(^|\.)bookbeat\.(com|[a-z]{2})$/, Storytel: /(^|\.)storytel\.com$/, 'Apple Books': /(^|\.)(books|itunes)\.apple\.com$/, 'Google Play Books': /(^|\.)play\.google\.com$/ };
    const provider = Object.keys(hosts).find((name) => hosts[name].test(hostname)) || 'Sonstige';
    const asin = provider === 'Audible' ? pathname.match(/\/(B0[A-Z0-9]{8}|\d{9}[\dX])(?=\/|$)/)?.[1] || '' : '';
    return { link, provider, asin };
  }

  return { byIsbn, search, sameTitle, asEbook, firstYear, earliest, sameAuthor, coverUrls, coverByIsbn, findCover, loads, fromLink, fromMarc, runtimeOf };
})();
