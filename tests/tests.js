// Tests ohne Zusatzprogramme: tests/tests.html im Browser öffnen.
// Benutzt eine eigene Datenbank; die echte Bibliothek bleibt unberührt. Kein Internet nötig.
'use strict';
const App = { go() {}, refresh() {}, fillYears() {}, fillGaps() {}, fillCovers: async () => {} }; // sonst aus main.js
const tests = [];
const test = (name, run) => tests.push([name, run]);
const equal = (a, b, note = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${note} erwartet ${JSON.stringify(b)}, bekommen ${JSON.stringify(a)}`); };
const book = (id, props = {}) => ({ id, media: 'book', owner: 'me', title: id, author: '', shelves: [], createdAt: 1, ...props });
const clear = async () => { for (const t of ['items', 'personal', 'loans', 'shelves', 'locations', 'settings']) { const ids = Store.all(t).map((r) => r.id); if (ids.length) await Store.remove(t, ids); } };

test('ISBN prüfen und umrechnen', () => {
  equal(Isbn.to13('3-551-55167-7'), '9783551551672');
  equal(Isbn.to10('978-3-551-55167-2'), '3551551677');
  equal(Isbn.to13('0-8044-2957-X'), '9780804429573');
  equal(Isbn.to10('9780804429573'), '080442957X');
  equal(Isbn.to10('9791034304004').length, 0);
  equal([Isbn.valid('9783551551673'), Isbn.valid('4006381333931'), Isbn.valid('')], [false, false, false]);
});

test('Bausteine: verschachtelte Listen werden Elemente, Text bleibt Text', () => {
  const node = el('div', {}, [[el('i'), [el('b')]], null, false], '<img src=x>');
  equal([node.children.length, node.textContent], [2, '<img src=x>']);
});

test('Laufzeiten', () => {
  equal(['Online-Ressource 549 Min.', '6 CDs (ca. 7 Std. 30 Min.)', '2 CDs', '12 Stunden'].map(Books.runtimeOf), [549, 450, '', 720]);
  equal([Format.duration(750), Format.duration(45), Format.duration(120)], ['12 Std. 30 Min.', '45 Min.', '2 Std.']);
});

test('Links: nur echte Webadressen, Anbieter und ASIN', () => {
  equal([Format.webUrl('javascript:alert(1)'), Format.webUrl('data:text/html,x')], ['', '']);
  equal(Books.fromLink('https://www.audible.de/pd/Der-Hobbit-Hoerbuch/B00CZ9VKWO?ref=a').asin, 'B00CZ9VKWO');
  equal(Books.fromLink('https://open.spotify.com/album/1').provider, 'Spotify');
  equal(Books.fromLink('https://audible.example.com/x').provider, 'Sonstige');
  equal(Books.fromLink('kein Link'), null);
});

const marc = (leader, fields) => new DOMParser().parseFromString(`<record xmlns="http://www.loc.gov/MARC21/slim"><leader>${leader}</leader>${fields.map(([tag, sub, ind2 = ' ']) => `<datafield tag="${tag}" ind1=" " ind2="${ind2}">${sub.map(([c, v]) => `<subfield code="${c}">${v}</subfield>`).join('')}</datafield>`).join('')}</record>`, 'text/xml').documentElement;

test('Nationalbibliothek: gedrucktes Buch', () => {
  const d = Books.fromMarc(marc('00000pam a2200000 c 4500', [
    ['020', [['a', '9783426281550'], ['c', 'Festeinband : EUR 22.99 (DE)'], ['9', '978-3-426-28155-0']]], ['041', [['a', 'ger']]],
    ['100', [['a', 'Fitzek, Sebastian'], ['e', 'Verfasser'], ['4', 'aut']]], ['245', [['a', '&#152;Der&#156; Heimweg'], ['b', 'Psychothriller']]],
    ['264', [['b', 'Droemer'], ['c', 'Oktober 2020']], '1'], ['300', [['a', '392 Seiten']]], ['655', [['a', 'Krimis, Thriller, Spionage'], ['2', 'gatbeg']]]]));
  equal([d.media, d.title, d.subtitle, d.author, d.publisher, d.year, d.pages, d.language, d.binding, d.genre, d.isbns], ['book', 'Der Heimweg', 'Psychothriller', 'Sebastian Fitzek', 'Droemer', '2020', 392, 'Deutsch', 'Hardcover', 'Krimis, Thriller, Spionage', ['9783426281550']]);
});

test('Nationalbibliothek: Hörbuch und Band eines Gesamtwerks', () => {
  const a = Books.fromMarc(marc('00000nim a2200000 c 4500', [['100', [['a', 'Winkelmann, Andreas'], ['4', 'aut']]], ['245', [['a', 'Höllental'.normalize('NFD')]]], ['250', [['a', 'ungekürzte Lesung, ungek. Ausg.']]],
    ['300', [['a', 'Online-Ressource 549 Min.']]], ['700', [['a', 'Hölscher, Bernd'], ['4', 'nrt']]], ['700', [['a', 'Stark, Christian'], ['4', 'nrt']]]]));
  equal(a.title, 'Höllental'.normalize('NFC'));
  equal([a.media, a.author, a.narrator, a.narrators2, a.runtime, a.abridged, a.audioKind], ['audio', 'Andreas Winkelmann', 'Bernd Hölscher', 'Christian Stark', 549, 'Ungekürzt', 'Hörbuch']);
  const b = Books.fromMarc(marc('00000nam a2200000 c 4500', [['020', [['a', '9783608987010']]], ['020', [['a', '9783608939811'], ['9', '978-3-608-93981-1']]], ['245', [['a', 'Der Herr der Ringe'], ['n', 'Teil 1.'], ['p', 'Die Gefährten']]]]));
  equal([b.title, b.subtitle, b.isbns], ['Die Gefährten', 'Der Herr der Ringe, Teil 1', ['9783608939811']]);
});

// ---- Barcodes: gezeichnet, gedreht, unscharf, verrauscht
function draw(code, { unit = 3, angle = 0, blur = 0, noise = 0, contrast = 1, shade = 0, w = 1280, h = 720 } = {}) {
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h }), c = canvas.getContext('2d');
  c.fillStyle = '#b9a48c'; c.fillRect(0, 0, w, h);
  c.filter = blur ? `blur(${blur}px)` : 'none';
  c.translate(w / 2, h / 2); c.rotate(angle * Math.PI / 180);
  const dark = Math.round(255 * (1 - contrast) / 2 + 15), light = 255 - dark;
  c.fillStyle = `rgb(${light},${light},${light})`; c.fillRect(-60 * unit, -36 * unit, 120 * unit, 72 * unit);
  c.fillStyle = `rgb(${dark},${dark},${dark})`;
  let x = -47.5 * unit, black = true;
  const put = (widths) => { for (const n of widths) { if (black) c.fillRect(x, -30 * unit, n * unit, 55 * unit); x += n * unit; black = !black; } };
  put([1, 1, 1]);
  [...code.slice(1, 7)].forEach((d, i) => put(Barcode[Barcode.FIRST[code[0]][i]][d]));
  put([1, 1, 1, 1, 1]);
  [...code.slice(7)].forEach((d) => put(Barcode.L[d]));
  put([1, 1, 1]);
  c.setTransform(1, 0, 0, 1, 0, 0); c.filter = 'none';
  if (shade) { const g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, `rgba(0,0,0,${shade})`); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); }
  const image = c.getImageData(0, 0, w, h);
  let seed = 7;
  if (noise) for (let i = 0; i < image.data.length; i += 4) { seed = (seed * 16807) % 2147483647; const n = (seed / 2147483647 - 0.5) * noise; image.data[i] += n; image.data[i + 1] += n; image.data[i + 2] += n; }
  return image;
}
test('Barcode: gerade, gedreht, unscharf, verrauscht, im Schatten', () => {
  const cases = { gerade: {}, klein: { unit: 2 }, groß: { unit: 7 }, schräg: { angle: 12 }, 'auf dem Kopf': { angle: 180 }, hochkant: { angle: 90 }, unscharf: { blur: 1.6 }, verrauscht: { noise: 50 }, blass: { contrast: 0.45 }, Schatten: { shade: 0.6 }, alles: { angle: -6, blur: 1, noise: 30, shade: 0.4 } };
  const missed = [];
  for (const code of ['9783551551672', '9783426281550', '9780261102217', '9791034304004']) for (const [name, options] of Object.entries(cases)) {
    const got = Barcode.decode(draw(code, options));
    if (got !== code) missed.push(`${code} ${name}: ${got || 'nichts'}`);
  }
  equal(missed, []);
});
test('Barcode: nichts erfinden', () => {
  const image = draw('9783551551672', { noise: 60 });
  let seed = 3;
  for (let round = 0; round < 6; round++) {
    for (let y = 0, i = 0; y < image.height; y++) for (let x = 0; x < image.width; x++, i += 4) { if (!(x % 5)) seed = (seed * 16807) % 2147483647; image.data[i] = image.data[i + 1] = image.data[i + 2] = seed % 2 ? 20 : 235; }
    equal(Barcode.decode(image), '');
  }
});

test('Suche, Filter und Sortierung', async () => {
  await clear();
  await Store.save({ shelves: [{ id: 's1', name: 'Krimis' }], items: [
    book('a', { title: 'Der Heimweg', author: 'Sebastian Fitzek', genre: 'Krimi, Thriller', owner: 'mother', year: '2020', isbn13: '9783426281550', shelves: ['s1'], createdAt: 1 }),
    book('b', { title: 'Mörderhaus', author: 'Anna Ädler', genre: 'Krimi', owner: 'mother', year: '2010', createdAt: 2 }),
    book('c', { title: 'Der Hobbit', author: 'J. R. R. Tolkien', media: 'audio', narrator: 'Gert Heidenreich', runtime: 600, provider: 'Audible', createdAt: 3 })] });
  await Library.saveMine(Store.get('items', 'a'), { status: 'new' });
  await Library.saveMine(Store.get('items', 'b'), { status: 'done', rating: 4 });
  const ids = (f, s) => Library.list(f, s).map((i) => i.id);
  equal(ids({ genre: 'Krimi', owner: 'mother', status: 'new' }), ['a'], 'ungelesene Krimis der Mutter');
  equal(ids({ text: 'morder' }), ['b'], 'ohne Umlaut'); equal(ids({ text: 'heidenreich hobbit' }), ['c']); equal(ids({ text: '978-3-426' }), ['a']); equal(ids({ text: 'audible' }), ['c']);
  equal(ids({ shelf: 's1' }), ['a']); equal(ids({ rating: '4' }), ['b']); equal(ids({ yearFrom: '2015' }), ['a']);
  equal(ids({}, 'author'), ['b', 'a', 'c']); equal(ids({}, 'za')[0], 'b'); equal(ids({}, 'added'), ['c', 'b', 'a']); equal(ids({}, 'runtime')[0], 'c');
  equal(Library.counts(), { all: 3, books: 2, ebooks: 0, audio: 1, me: 1, mother: 2, shared: 0, read: 1, unread: 1, open: 1, now: 0, heard: 0, lent: 0, late: 0 });
  await Store.remove('shelves', ['s1']);
  equal(Library.shelvesOf(Store.get('items', 'a')), [], 'gelöschtes Regal'); equal(Library.list().length, 3);
});

const entry = (title, author, year, more = {}) => ({ title, author, year, language: 'Deutsch', ...more });
test('Erstveröffentlichung: ältester Eintrag desselben Werkes', () => {
  const want = { title: 'Tintenherz', author: 'Cornelia Funke' };
  equal(Books.earliest([entry('Tintenherz', 'Cornelia Funke', '2005'), entry('Tintenherz', 'Cornelia Funke', '2003'), entry('Tintenherz', 'Paul Anders', '1990'),
    entry('Tintenherz und mehr', 'Cornelia Funke', '1999'), entry('Tintenherz', 'Cornelia Funke', '2001', { language: 'Englisch' })], want).year, '2003');
  equal(Books.earliest([entry('Momo oder die seltsame Geschichte', 'Michael Ende', '1973')], { title: 'Momo', author: 'Michael Ende' }).year, '1973');
  equal(Books.earliest([], want).year, '');
  equal([Books.earliest([entry('Tintenherz', 'Cornelia Funke', '2002', { estimated: true }), entry('Tintenherz', 'Cornelia Funke', '2003')], want).year,
    Books.earliest([entry('Tintenherz', 'Cornelia Funke', '1990', { estimated: true }), entry('Tintenherz', 'Cornelia Funke', '2003')], want).year], ['2003', '1990'], 'geschätztes Jahr');
  const t = Books.fromMarc(marc('00000pam a2200000 c 4500', [['041', [['a', 'ger'], ['h', 'swe']]], ['100', [['a', 'Larsson, Stieg'], ['d', '1954-2004'], ['4', 'aut']]], ['245', [['a', 'Verblendung'], ['c', 'Stieg Larsson. Aus dem Schwed. von Wibke Kuhn']]],
    ['264', [['c', '2006']]], ['700', [['a', 'Larsson, Stieg'], ['t', 'Män som hatar kvinnor'], ['g', 'dt.']]]]));
  equal([t.translated, t.born, t.originalTitle, t.author], [true, 1954, 'Män som hatar kvinnor', 'Stieg Larsson']);
});

test('Erstveröffentlichung: nur derselbe Autor, keine Sammlungen', async () => {
  const pairs = [['J. K. Rowling', 'Joanne K. Rowling', true], ['Franz Kafka', 'Xaver Kafka', false], ['E.T.A. Hoffmann', 'Ernst Theodor Amadeus Hoffmann', true], ['Michael Ende', 'Michael Ender', false], ['', '', false]];
  for (const [a, b, want] of pairs) equal([Books.sameAuthor(a, b), Books.sameAuthor(b, a)], [want, want], `${a} / ${b}`);
  equal([Books.sameAuthor('Franz Kafka', 'Kafka'), Books.sameAuthor('Kafka', 'Xaver Kafka')], [true, false]);
  equal([await Books.firstYear({ title: 'Gedichte', author: 'Friedrich Schiller' }), await Books.firstYear({ title: 'Sämtliche Werke', author: 'Franz Kafka' })], ['', '']);
});

test('Zwei Tabs: Änderungen des anderen bleiben erhalten', async () => {
  await clear();
  await Store.save({ items: [book('a', { title: 'Alt', author: 'A' })] });
  await Library.saveMine(Store.get('items', 'a'), { notes: 'eins' });
  // Der andere Tab schreibt an der eigenen Kopie vorbei in die Datenbank.
  const raw = await new Promise((done) => { const r = indexedDB.open('our-little-library-test'); r.onsuccess = () => done(r.result); });
  const other = (table, id, changes) => new Promise((done) => { const tx = raw.transaction(table, 'readwrite'), s = tx.objectStore(table); s.get(id).onsuccess = (e) => s.put({ ...e.target.result, ...changes }); tx.oncomplete = done; });
  await other('personal', 'me:a', { notes: 'zwei', updatedAt: Date.now() + 5000 });
  await other('items', 'a', { workYear: '1995' });
  await Library.saveMine(Store.get('items', 'a'), { rating: 4 });
  await Store.save({ items: [{ ...Store.get('items', 'a'), title: 'Neu' }] });
  await Store.save({ items: [{ ...Store.get('items', 'a'), workYear: '1900' }] }, { keepTime: true });
  raw.close();
  await Store.reload();
  const own = Library.mine({ id: 'a' }), item = Store.get('items', 'a');
  equal([own.notes, own.rating, item.title, item.author], ['zwei', 4, 'Neu', 'A']);
});

test('Sicherung mit falschen Feldarten macht nichts kaputt', async () => {
  await clear();
  const updatedAt = Date.now() + 1000;
  await Store.restore({ app: 'our-little-library', version: 2, items: [{ id: 'k1', updatedAt, title: { a: 1 }, media: 'film', owner: 5, shelves: 'Krimis', pages: 'viele', author: ['x'] }],
    personal: [{ id: 'me:k1', itemId: 'k1', updatedAt, status: 'kaputt', quotes: 'nein', notes: 7 }], loans: [{ id: 'kl', itemId: 'k1', updatedAt }] });
  const item = Store.get('items', 'k1'), own = Library.mine(item);
  equal([item.title, item.media, item.owner, item.shelves, item.pages, item.author, own.status, own.quotes, own.notes], ['Ohne Titel', 'book', 'me', [], 0, '', 'new', [], '7']);
  equal([Library.loans().length, Library.borrowers()], [1, []]);
});

test('Erstveröffentlichung nachtragen: nur leere Felder, Zeitstempel bleibt', async () => {
  await clear();
  await Store.setMeta('yearTried', {});
  await Store.save({ items: [book('leer', { author: 'A' }), book('hand', { author: 'A', workYear: '1950' }), book('nichts', { author: 'A' }), book('ohne'), book('geleert', { author: 'A', noYear: true })] });
  const before = Store.get('items', 'leer').updatedAt, original = Books.firstYear, asked = [];
  Books.firstYear = async (item) => { asked.push(item.id); return item.id === 'leer' ? '1995' : ''; };
  try { equal(await Years.fill(0), 1); equal(await Years.fill(0), 0); } finally { Books.firstYear = original; }
  equal(asked, ['leer', 'nichts'], 'nur einmal gefragt');
  equal(['leer', 'hand', 'nichts', 'geleert'].map((id) => Store.get('items', id).workYear || ''), ['1995', '1950', '', '']);
  equal(Store.get('items', 'leer').updatedAt, before);
});

test('Filter: Erstveröffentlichung und Ausgabe getrennt', async () => {
  await clear();
  await Store.save({ items: [book('a', { workYear: '1995', year: '2009' }), book('b', { workYear: '2009', year: '2009' }), book('c', { year: '1995' })] });
  const ids = (f, s) => Library.list(f, s).map((i) => i.id).sort();
  equal([ids({ workFrom: '1990', workTo: '2000' }), ids({ yearTo: '2000' }), ids({ workFrom: '1990' }), ids({ workTo: '2020', yearFrom: '2000' })], [['a'], ['c'], ['a', 'b'], ['a', 'b']]);
  equal(Library.list({}, 'workYear').map((i) => i.id), ['b', 'a', 'c']);
});

test('E-Books: Regeln, Fortschritt, Links, Sicherung', async () => {
  await clear();
  await Store.save({ items: [book('p', { title: 'Momo', author: 'Michael Ende', pages: 300 }), book('e', { title: 'Momo', author: 'Michael Ende', media: 'ebook', provider: 'Kindle', asin: 'B00ABCDEFG' }),
    book('t', { title: 'Momo', author: 'Michael Ende', media: 'ebook', provider: 'Tolino' }), book('h', { title: 'Der Hobbit', media: 'audio' })] });
  const [p, e, t] = ['p', 'e', 't'].map((id) => Store.get('items', id)), ids = (list) => list.map((i) => i.id).sort();
  equal([ids(Library.related(p).format), ids(Library.related(e).format), ids(Library.related(e).edition), ids(Library.related(e).same)], [['e', 't'], ['p'], ['t'], []]);
  equal(Library.related({ ...e, id: 'neu', title: 'Anders' }).same.map((i) => i.id), ['e'], 'gleiche ASIN');
  await Library.saveMine(e, { status: 'now', percent: 42 }); await Library.saveMine(t, { status: 'done' });
  equal([Library.percent(e), Library.percent(t), Library.percent(p)], [42, 100, null]);
  const n = Library.counts();
  equal([n.books, n.ebooks, n.audio, n.read, n.unread, n.open], [1, 2, 1, 1, 0, 2]);
  equal([ids(Library.list({ media: 'ebook' })), ids(Library.list({ media: 'reading' })), ids(Library.list({ text: 'kindle' }))], [['e', 't'], ['e', 'p', 't'], ['e']]);
  equal(Books.fromLink('https://www.amazon.de/dp/B00ABCDEFG?ref=x', 'ebook'), { link: 'https://www.amazon.de/dp/B00ABCDEFG?ref=x', provider: 'Kindle', asin: 'B00ABCDEFG' });
  equal([Books.fromLink('https://www.amazon.de/dp/3551551677', 'ebook').asin, Books.fromLink('https://amazon.example.com/dp/B00ABCDEFG', 'ebook').provider], ['', 'Sonstige']);
  const file = JSON.parse(JSON.stringify(await Store.backup()));
  await Store.remove('items', ['e']);
  file.items = file.items.map((i) => ({ ...i, updatedAt: Date.now() + 1000 }));
  await Store.restore(file);
  equal([Store.get('items', 'e').media, Store.get('items', 'e').asin, file.version], ['ebook', 'B00ABCDEFG', 2]);
  equal((await Store.restore({ app: 'our-little-library', version: 1, items: [{ ...book(Store.newId()), updatedAt: 5 }] })).added, 1, 'alte Sicherung');
  const d = Books.fromMarc(marc('00000nam a2200000uc 4500', [['020', [['a', '9783426439838']]], ['245', [['a', 'Der Heimweg']]], ['300', [['a', 'Online-Ressource, 400 Seiten']]], ['338', [['b', 'cr']]]]));
  equal([d.media, d.pages], ['ebook', 400]);
  const converted = Books.asEbook({ ...d, media: 'book', binding: 'Hardcover', year: '2020', isbns: ['9783426281550'], covers: ['https://x'] });
  equal([converted.media, converted.isbn13, converted.year, converted.binding, converted.covers], ['ebook', '', undefined, undefined, []]);
});

test('Ausleihe: Filter, überfällig, Löschen und Sicherung', async () => {
  await clear();
  await Store.save({ items: ['a', 'b', 'c'].map((id) => book(id)).concat(book('e', { media: 'ebook' })),
    loans: [{ id: 'l1', itemId: 'a', to: 'Jana', since: '2020-01-01', due: '2020-02-01', returned: '' }, { id: 'l2', itemId: 'b', to: 'Tom', since: '2020-01-01', due: '2999-01-01', returned: '' }, { id: 'l3', itemId: 'c', to: 'Jana', since: '2020-01-01', due: '2020-02-01', returned: '2020-03-01' }] });
  const ids = (lent) => Library.list({ lent }).map((i) => i.id).sort();
  equal([ids('out'), ids('late'), ids('in')], [['a', 'b'], ['a'], ['c']]);
  equal([Library.counts().lent, Library.counts().late, Library.borrowers()], [2, 1, ['Jana', 'Tom']]);
  await Store.save({ loans: [{ id: 'l4', itemId: 'b', to: 'Eva', since: '2020-01-02', due: '2020-03-01', returned: '' }] });
  equal([Library.openLoans(Store.get('items', 'b')).map((l) => l.to), ids('late'), Library.counts().late], [['Eva', 'Tom'], ['a', 'b'], 2], 'zwei offene Ausleihen');
  await Store.remove('loans', ['l4']);
  const file = JSON.parse(JSON.stringify(await Store.backup()));
  const undo = await Library.remove([Store.get('items', 'a')]);
  equal([Library.loans().length, Store.get('loans', 'l1')], [2, undefined]);
  await undo();
  equal(Library.loanOf(Store.get('items', 'a')).to, 'Jana');
  equal(file.loans.filter((l) => !l.deleted).length, 3);
});

test('Sammeländerung: nur das geänderte Feld, Zwischenzeitliches bleibt, rückgängig', async () => {
  await clear();
  await Store.save({ items: [book('a', { location: 'l1' }), book('b', { owner: 'mother' }), book('c'), book('weg')] });
  const ids = ['a', 'b', 'c', 'weg'], untouched = Store.get('items', 'b').updatedAt;
  // Nach dem Öffnen des Fensters: Jahr und Cover kommen dazu, ein Buch wird gelöscht.
  await Store.save({ items: [{ ...Store.get('items', 'a'), workYear: '1990', cover: 'https://example.org/a.jpg' }] }, { keepTime: true });
  await Store.remove('items', ['weg']);
  const { count, undo } = await Library.changeAll(ids, () => ({ owner: 'mother' }));
  const a = Store.get('items', 'a');
  equal([count, a.owner, a.workYear, a.cover, a.location, Store.get('items', 'weg'), Store.get('items', 'b').updatedAt === untouched], [2, 'mother', '1990', 'https://example.org/a.jpg', 'l1', undefined, true]);
  await Store.save({ items: [{ ...Store.get('items', 'a'), genre: 'Krimi' }, { ...Store.get('items', 'c'), owner: 'shared' }] });
  await undo();
  equal([Store.get('items', 'a').owner, Store.get('items', 'a').genre, Store.get('items', 'b').owner, Store.get('items', 'c').owner], ['me', 'Krimi', 'mother', 'shared']);
  const shelves = await Library.changeAll(['a'], (i) => ({ shelves: [...i.shelves, 's1'] }));
  equal(Store.get('items', 'a').shelves, ['s1']);
  await shelves.undo();
  equal(Store.get('items', 'a').shelves, []);
});

test('Löschen und Rückgängig bringt den neuesten Stand zurück', async () => {
  await clear();
  await Store.save({ items: [book('a')] });
  const shown = Store.get('items', 'a');
  await Store.save({ items: [{ ...shown, shelves: ['s1'], location: 'l1' }] });
  await Library.saveMine(shown, { notes: 'Neu' });
  const undo = await Library.remove([shown]);
  equal([Store.get('items', 'a'), Store.get('personal', 'me:a')], [undefined, undefined]);
  await undo();
  equal([Store.get('items', 'a').shelves, Store.get('items', 'a').location, Library.mine(shown).notes], [['s1'], 'l1', 'Neu']);
});

test('Datenbank: Version 1 wird ohne Verlust erweitert', async () => {
  const name = `our-little-library-test-${Store.newId()}`;
  await new Promise((done, fail) => {
    const req = indexedDB.open(name, 1);
    req.onerror = fail;
    req.onupgradeneeded = () => { for (const t of ['items', 'personal', 'shelves', 'locations', 'settings', 'covers', 'meta']) req.result.createObjectStore(t, { keyPath: 'id' }); };
    req.onsuccess = () => { const tx = req.result.transaction('items', 'readwrite'); tx.objectStore('items').put({ ...book('alt', { title: 'Altes Buch' }), updatedAt: 1 }); tx.oncomplete = () => { req.result.close(); done(); }; };
  });
  try {
    await Store.open(name);
    equal(Library.list().map((i) => i.title), ['Altes Buch']);
    await Store.save({ loans: [{ id: 'x', itemId: 'alt', to: 'Jana', since: '2020-01-01' }] });
    equal(Library.counts().lent, 1);
  } finally { await Store.open('our-little-library-test'); indexedDB.deleteDatabase(name); }
});

test('Neu scannen: Gefundenes überschreibt, Persönliches bleibt', () => {
  const item = { ...book('r', { title: 'Der Heimweg', author: 'Sebastian Fitzek', publisher: 'Von Hand', genre: 'Mein Genre', isbn13: '9783426281550', isbn10: '3426281554', noYear: true }), shelves: ['s1'], location: 'l1', price: '5', owner: 'mother', edition: 'Alt' };
  const draft = { media: 'book', title: 'Der Heimweg', author: 'Sebastian Fitzek', publisher: 'Droemer', pages: 392, isbn13: '9783426281550', isbn10: '3426281554', workYear: '2020', owner: 'me', cover: '' };
  equal(Rescan.changes(item, draft).map(([key]) => key), ['workYear', 'publisher', 'pages']);
  const next = Rescan.apply(item, draft, ['workYear', 'publisher']);
  equal([next.workYear, next.noYear, next.publisher, next.pages, next.genre, next.edition, next.shelves, next.location, next.price, next.owner, next.id], ['2020', false, 'Droemer', undefined, 'Mein Genre', 'Alt', ['s1'], 'l1', '5', 'mother', 'r']);
  equal([Rescan.doubt(item, draft), Rescan.doubt({ ...item, title: 'Heimweg', author: 'S. Fitzek' }, draft)], ['', '']);
  equal([/andere/.test(Rescan.doubt(item, { ...draft, isbn13: '9783551551672' })), /anderen Buch/.test(Rescan.doubt(item, { ...draft, title: 'Momo' })), /anderen Buch/.test(Rescan.doubt(item, { ...draft, author: 'Michael Ende' }))], [true, true, true]);
});

test('Jahre nachtragen macht nach einer Sperre von selbst weiter', async () => {
  await clear();
  await Store.setMeta('yearTried', {});
  await Store.save({ items: ['s1', 's2', 's3', 's4'].map((id) => book(id, { author: 'A' })) });
  const original = Books.firstYear;
  let calls = 0;
  Books.firstYear = async () => { if (++calls <= 5) throw new Error('HTTP 429'); return '1990'; };
  try { equal(await Years.fill(0), 2); } finally { Books.firstYear = original; }
  equal([calls, Object.keys(Store.meta('yearTried')).length], [7, 2]);
});

test('Cover nachtragen: nur mit ISBN, nie Vorhandenes oder Entferntes', async () => {
  await clear();
  await Store.setMeta('coverTried', {});
  const isbn13 = '9783426281550';
  await Store.save({ items: [book('mit', { isbn13 }), book('zehn', { isbn10: '3426281554' }), book('ohne', { author: 'A' }), book('hat', { isbn13, cover: 'https://example.org/a.jpg' }), book('weg', { isbn13, noCover: true }), book('keins', { isbn13: '9783551551672' })] });
  const original = Books.coverByIsbn, asked = [], kept = [], before = Store.get('items', 'mit').updatedAt;
  let blocked = 1;
  Books.coverByIsbn = async (isbn) => { if (blocked-- > 0) throw new Error('HTTP 429'); asked.push(isbn); return isbn === isbn13 ? `https://example.org/isbn/${isbn}` : ''; };
  try { equal([await Covers.fill(0, (url) => kept.push(url)), await Covers.fill(0)], [2, 0]); } finally { Books.coverByIsbn = original; }
  equal([asked.sort(), kept.length], [[isbn13, isbn13, '9783551551672'], 2]);
  equal(['mit', 'zehn', 'ohne', 'hat', 'weg', 'keins'].map((id) => (Store.get('items', id).cover || '').slice(-6)), ['281550', '281550', '', '/a.jpg', '', '']);
  equal(Store.get('items', 'mit').updatedAt, before);
});

test('Nachscannen: sicher zuordnen, sonst fragen, Eingetragenes bleibt', () => {
  const isbn = '9783426281550';
  const draft = { media: 'book', title: 'Der Heimweg', subtitle: 'Psychothriller', author: 'Sebastian Fitzek', publisher: 'Droemer', year: '2020', pages: 392, binding: 'Hardcover', language: 'Deutsch', isbn13: isbn };
  const a = book('a', { title: 'Der Heimweg', author: 'Sebastian Fitzek', binding: 'Hardcover', genre: 'Mein Genre' });
  const find = (items, drafts = [draft]) => { const f = Matching.find(isbn, drafts, items); return f.clear ? `=${f.clear.id}` : f.options.map((i) => i.id).join() || (f.known ? 'bekannt' : 'neu'); };
  equal(find([a, book('x', { title: 'Der Augensammler', author: 'Sebastian Fitzek' })]), '=a');
  equal(find([a, { ...a, id: 'b', owner: 'mother' }]), 'a,b', 'zwei Einträge: fragen');
  equal([find([{ ...a, binding: 'Taschenbuch' }]), find([{ ...a, language: 'Englisch' }]), find([{ ...a, year: '2022' }]), find([{ ...a, author: '' }])], ['a', 'a', 'a', 'a'], 'Widerspruch: fragen');
  equal([find([{ ...a, title: 'Der Heimwgeg' }]), find([{ ...a, title: 'Heimweg' }]), find([{ ...a, title: 'Der Heimweg - Psychothriller' }]), find([{ ...a, author: 'Sebastian Fitzeck' }])], ['a', 'a', '=a', 'a']);
  equal([find([{ ...a, title: 'Der Augensammler' }]), find([{ ...a, isbn13: '9783551551672' }]), find([{ ...a, media: 'audio' }]), find([], [])], ['neu', 'neu', 'neu', 'neu']);
  const faust = { ...draft, title: 'Faust', subtitle: 'der Tragödie zweiter Teil', author: 'Johann Wolfgang von Goethe' }, f1 = book('f1', { title: 'Faust', author: 'J. W. von Goethe' }), f2 = book('f2', { title: 'Faust II', author: 'J. W. von Goethe' });
  equal([find([f1], [faust]), find([f1, f2], [faust]), find([f1, f2], [{ ...faust, subtitle: '' }]), find([f2], [faust]), find([f1], [{ ...faust, subtitle: '' }])], ['f1', 'f1,f2', 'f1,f2', 'f2', '=f1'], 'anderer Band: fragen');
  equal([['Band 30'], ['Winnetou I'], ['Faust', 'zweiter Teil'], ['Teil 2: Rom'], ['1984'], ['Der dritte Mann'], ['Das Buch der Liebe'], ['Naruto', 'Nr. 7'], ['Die Saga; 2'], ['Naruto #7'], ['Die Saga', '3. Der Kampf'], ['Fahrenheit 451,5'], ['10 kleine Dinge']].map(([title, subtitle]) => Matching.volumeOf({ title, subtitle })), ['30', '1', '2', '2', '', '', '', '7', '2', '7', '3', '5', '']);
  equal([find([book('n', { title: 'Naruto', author: 'M. Kishimoto' })], [{ ...draft, title: 'Naruto', subtitle: 'Nr. 7', author: 'Masashi Kishimoto' }]), Matching.volumeOf({ title: 'Momo', edition: '3. Auflage' })], ['n', ''], 'Bandnummer ohne "Band"');
  equal(find([a], [{ ...draft, isbn13: '9783551551672' }]), 'a', 'Angaben zu anderer ISBN: fragen');
  equal(find([book('hp', { title: 'Harry Potter 1', author: 'J.K. Rowling' })], [{ ...draft, title: 'Harry Potter und der Stein der Weisen', author: 'J. K. Rowling' }]), 'hp');
  const done = { ...a, id: 'c', isbn13: isbn };
  equal([find([done]), find([done, a]), find([done, a], [])], ['bekannt', 'a', 'a'], 'weiteres Exemplar');
  const add = Matching.additions(isbn, draft, { ...a, publisher: 'Von Hand' }, 'https://example.org/c.jpg');
  equal([add.isbn13, add.isbn10, add.subtitle, add.pages, add.cover, 'publisher' in add, 'genre' in add, 'title' in add], [isbn, '3426281554', 'Psychothriller', 392, 'https://example.org/c.jpg', false, false, false]);
  equal(['cover' in Matching.additions(isbn, draft, { ...a, noCover: true }, 'x'), Object.keys(Matching.additions(isbn, { ...draft, isbn13: '9783551551672' }, a)).length], [false, 2]);
});

test('Nachscannen am Bildschirm: zuordnen, doppelt tippen, rückgängig', async () => {
  await clear();
  for (const key of ['matchList', 'tray']) await Store.setMeta(key, []);
  const isbn = '9783257229530', cover = 'https://example.org/vorleser.jpg';
  await Store.save({ items: ['me', 'mother'].map((owner) => book(owner, { owner, title: 'Der Vorleser', author: 'Bernhard Schlink', publisher: 'Von Hand', shelves: ['s1'] })) });
  const original = [Books.byIsbn, Books.loads, Cover.keep];
  Books.byIsbn = async () => ({ drafts: [{ media: 'book', title: 'Der Vorleser', author: 'Bernhard Schlink', isbn13: isbn, pages: 207, covers: [cover] }] });
  Books.loads = () => new Promise((done) => setTimeout(() => done(true), 50));
  Cover.keep = () => {};
  const until = async (ready) => { for (let n = 0; n < 200; n++) { if (ready()) return; await new Promise((next) => setTimeout(next, 20)); } throw new Error('dauert zu lange'); };
  const state = () => Store.meta('matchList', [])[0]?.state, codes = () => ['me', 'mother'].map((id) => Store.get('items', id).isbn13 || '');
  try {
    $('stage').replaceChildren(MatchScan.view().node);
    const type = () => { $('stage').querySelector('.scan form input').value = isbn; $('stage').querySelector('.scan form').requestSubmit(); };
    const buttons = (text) => [...$('stage').querySelectorAll('.match button')].filter((b) => b.textContent.includes(text));
    type(); type();
    await until(() => state() === 'choose' && buttons('Der Vorleser').length === 2);
    equal(Store.meta('matchList').length, 1, 'nur einmal erfasst');
    const [first, second] = buttons('Der Vorleser');
    first.click(); second.click();
    await until(() => state() === 'done' && buttons('Rückgängig').length);
    const chosen = codes().indexOf(isbn), now = Store.get('items', ['me', 'mother'][chosen]);
    equal([codes().filter(Boolean).length, now.pages, now.cover, now.publisher, now.shelves], [1, 207, cover, 'Von Hand', ['s1']], 'nur ein Buch zugeordnet');
    const undo = buttons('Rückgängig')[0];
    undo.click(); undo.click();
    await until(() => state() === 'choose' && buttons('Der Vorleser').length === 2);
    equal([codes(), Store.get('items', now.id).cover, Store.get('items', now.id).pages, Store.get('items', now.id).publisher], [['', ''], '', '', 'Von Hand']);
    const add = buttons('Hinzufügen')[0];
    add.click(); add.click();
    await until(() => state() === 'added');
    await new Promise((next) => setTimeout(next, 200));
    equal(Store.meta('tray').length, 1, 'nur einmal vorgemerkt');
  } finally {
    [Books.byIsbn, Books.loads, Cover.keep] = original;
    $('stage').replaceChildren();
    for (const key of ['matchList', 'tray']) await Store.setMeta(key, []);
  }
});

test('Status offen, Überschriften und viele Duplikate', async () => {
  const a = book('so1', { title: 'Zorn', author: 'Ohne Status' });
  await Store.save({ items: [a] });
  equal([Library.mine(a).status, Library.passes(a, { status: 'none' }), Library.passes(a, { unread: true }), Library.passes(a, { author: 'ohne st' })], ['', true, false, true]);
  await Library.saveMine(a, { rating: 3 });
  equal(Library.mine(a).status, '', 'Bewerten legt keinen Status fest');
  equal([['az', a], ['author', { author: 'Émile Änders' }], ['author', {}], ['az', { title: '1984' }], ['workYear', { workYear: '1984' }], ['added', a]].map(([s, i]) => Library.heading(i, s)), ['Z', 'A', 'Ohne Autor', '#', '1980er', '']);
  const many = Array.from({ length: 1500 }, (_, n) => book(`viel${n}`, { title: `Band ${n % 1490}`, author: 'Viel Schreiber' }));
  await Store.save({ items: many });
  const start = performance.now(), groups = Library.duplicates().filter((g) => g.items[0].author === 'Viel Schreiber').length, time = performance.now() - start;
  await Store.remove('items', [a, ...many].map((i) => i.id));
  equal([groups, time < 1500], [10, true], `${Math.round(time)} ms`);
});

test('Vorschlag: nach Genre, Regal und Raum, nur Ungelesenes, nichts Verliehenes', async () => {
  await clear();
  await Store.save({ shelves: [{ id: 's1', name: 'Urlaub' }], items: [book('a', { genre: 'Krimi, Roman', shelves: ['s1'] }), book('b', { genre: 'Krimi' }), book('c', { genre: 'Fantasy', shelves: ['s1'] }), book('d', { genre: 'Krimi', shelves: ['s1'] }), book('h', { genre: 'Krimi', shelves: ['s1'], media: 'audio' })] });
  await Library.saveMine(Store.get('items', 'd'), { status: 'done' });
  const found = (f) => [...new Set(Array.from({ length: 200 }, () => Library.suggestion(f)?.id))].sort();
  equal([found({ genre: 'Krimi' }), found({ shelf: 's1' }), found({ genre: 'Krimi', shelf: 's1', media: 'reading' }), found({ genre: 'Lyrik' })], [['a', 'b', 'h'], ['a', 'c', 'h'], ['a'], [undefined]]);
  equal(Library.suggestion({ genre: 'Fantasy' }, 'c').id, 'c', 'einziger Treffer bleibt');
  await Store.save({ locations: [{ id: 'o1', room: 'Flur', bookcase: 'A' }, { id: 'o2', room: 'Flur', bookcase: 'B' }, { id: 'o3', room: 'Küche' }], items: [['a', 'o1'], ['b', 'o2'], ['c', 'o3']].map(([id, location]) => ({ ...Store.get('items', id), location })) });
  equal([found({ room: 'Flur' }), found({ room: 'Küche', genre: 'Krimi' })], [['a', 'b'], [undefined]], 'Raum über alle Bücherregale');
  await Store.save({ loans: [{ id: 'v', itemId: 'a', to: 'Jana', since: '2020-01-01', due: '', returned: '' }] });
  equal(found({ room: 'Flur' }), ['b'], 'Verliehenes fehlt');
  await Store.save({ loans: [{ ...Store.get('loans', 'v'), returned: '2020-02-01' }] });
  equal(found({ room: 'Flur' }), ['a', 'b'], 'nach der Rückgabe wieder dabei');
});

test('Zwei Personen: Namen, eigener Lesestand, Löschen und ältere Sicherung', async () => {
  await clear();
  await Store.setMeta('person', '');
  equal([Library.person(), Library.owners(), Library.collection('me'), Library.collection('mother', 'Medien'), Library.collection('shared')],
    ['me', { me: 'Ka', mother: 'Ani', shared: 'Gemeinsam' }, 'Bücher von Ka', 'Medien von Ani', 'Gemeinsame Bücher']);
  // Sicherung aus der Zeit vor den zwei Personen: alles unter 'me', dazu die alten Vorgaben als Namen
  const updatedAt = Date.now(), a = Store.newId(), b = Store.newId();
  const file = { app: 'our-little-library', version: 2, items: [{ ...book(a), updatedAt }, { ...book(b, { owner: 'mother' }), updatedAt }], personal: [{ id: `me:${a}`, itemId: a, person: 'me', status: 'done', rating: 5, updatedAt }], settings: [{ id: 'names', me: 'Ich', mother: 'Mutter', app: '', updatedAt: updatedAt + 1000 }] };
  const loaded = await Store.restore(file), one = Store.get('items', a), two = Store.get('items', b);
  equal([loaded.added, Library.owners()[one.owner], Library.owners()[two.owner], Library.mine(one).rating, Library.list({ owner: 'mother' }).length], [2, 'Ka', 'Ani', 5, 1]);
  const named = async (me) => { await Store.save({ settings: [{ id: 'names', me, mother: '', app: '' }] }); return Library.nameOf('me'); };
  equal([await named('K'), await named('Karla'), await named('')], ['Ka', 'Karla', 'Ka'], 'gespeicherter Name');
  await Library.usePerson('mother');
  equal([Library.nameOf(), Library.mine(one).status, Library.counts().read, Store.meta('owner')], ['Ani', '', 0, 'mother']);
  await Library.saveMine(one, { status: 'now', notes: 'Ani liest' });
  await Library.saveMine(one, { notes: 'K schreibt' }, 'me'); // eine Eingabe, die vor dem Wechsel begonnen hat
  equal([Library.mine(one).notes, Library.mine(one, 'me').notes, Library.mine(one, 'me').status, Library.list({ status: 'now' }).length], ['Ani liest', 'K schreibt', 'done', 1]);
  const copy = JSON.parse(JSON.stringify(await Store.backup()));
  equal([copy.personal.filter((p) => p.itemId === a && !p.deleted).length, 'meta' in copy], [2, false]);
  const undo = await Library.remove([one]);
  equal(Store.all('personal').length, 0, 'beide gelöscht');
  await undo();
  equal(Store.all('personal').length, 2, 'beide zurück');
  await Library.usePerson('me');
  equal([Library.mine(one).status, Library.counts().read], ['done', 1]);
  await Store.save({ settings: [{ id: 'names', me: 'Kim', mother: '', app: '' }] });
  equal([Library.owners().me, Library.owners().mother], ['Kim', 'Ani']);
  await Store.setMeta('person', ''); await Store.setMeta('owner', undefined);
});

test('Listeneinträge verschieben: nur unberührte, umkehrbar, auch mit alter Importdatei', async () => {
  await clear();
  const T = 1798650166928, tag = Store.newId(), id = (n) => `liste-bibliothek-${tag}${n}`;
  const own = (n, more) => ({ id: `me:${id(n)}`, itemId: id(n), person: 'me', status: 'new', notes: `Notiz ${n}`, updatedAt: T, ...more });
  const file = { app: 'our-little-library', version: 2, items: [1, 2, 3, 4, 5].map((n) => ({ ...book(id(n), { owner: n === 5 ? 'me' : 'mother' }), updatedAt: T })), personal: [1, 2, 3, 4, 5].map((n) => own(n)) };
  const load = async (options) => Store.restore(JSON.parse(JSON.stringify(file)), options);
  const item = (n) => Store.get('items', id(n)), note = (n, who) => Library.mine(item(n), who).notes || '';
  await load();
  await Library.saveMine(item(2), { notes: 'von K geändert' }, 'me');
  await Library.saveMine(item(3), { notes: 'von Ani' }, 'mother');
  equal(Library.misplaced().map((p) => p.itemId).sort(), [id(1), id(4)]);
  await Library.movePersonal();
  equal([[1, 2, 3, 4, 5].map((n) => note(n, 'mother')), [1, 2, 3, 4, 5].map((n) => note(n, 'me'))], [['Notiz 1', '', 'von Ani', 'Notiz 4', ''], ['', 'von K geändert', 'Notiz 3', '', 'Notiz 5']]);
  await load(); // dieselbe Importdatei noch einmal
  equal([note(1, 'me'), note(1, 'mother'), Library.misplaced().length, Library.moved().length], ['', 'Notiz 1', 0, 2], 'alte Datei ändert nichts');
  await Library.saveMine(item(4), { rating: 4 }, 'mother'); // ab jetzt Anis eigener Eintrag
  await Library.movePersonalBack();
  equal([note(1, 'me'), note(1, 'mother'), note(4, 'mother'), Library.misplaced().length, Library.moved().length], ['Notiz 1', '', 'Notiz 4', 1, 0], 'zurück');
  await Library.movePersonal();
  await Library.remove([1, 2, 3, 4, 5].map(item));
  await load({ revive: true });
  equal([note(1, 'me'), Library.misplaced().length], ['Notiz 1', 4], 'nach Löschen und Zurückholen wieder verschiebbar');
  await Library.movePersonal();
  equal([1, 2, 3, 4, 5].map((n) => note(n, 'mother')), ['Notiz 1', 'Notiz 2', 'Notiz 3', 'Notiz 4', '']);
});

test('Listeneinträge verschieben: leerer Status und zwei Geräte', async () => {
  const T = 1798650166929, tag = Store.newId(), id = (n) => `liste-bibliothek-${tag}${n}`, all = [1, 2, 3];
  // Die Datei mit den ISBNs: derselbe Eintrag, aber ohne Status und einen Schritt neuer
  const file = (updatedAt, status) => ({ app: 'our-little-library', version: 2, items: all.map((n) => ({ ...book(id(n), { owner: 'mother' }), updatedAt })), personal: all.map((n) => ({ id: `me:${id(n)}`, itemId: id(n), person: 'me', status, notes: `Notiz ${n}`, updatedAt })) });
  const notes = (who) => all.map((n) => Library.mine(Store.get('items', id(n)), who).notes || ''), copy = async () => JSON.parse(JSON.stringify(await Store.backup()));
  await clear();
  await Store.restore(file(T - 1, 'new'));
  await Library.movePersonal();
  const pc = await copy(); // verschoben, bevor die zweite Datei geladen wurde
  await Store.restore(file(T, ''));
  equal([notes('me'), notes('mother')], [['', '', ''], ['Notiz 1', 'Notiz 2', 'Notiz 3']], 'zweite Datei nach dem Verschieben');
  // Das Handy hat die zweite Datei; dort ändert K die Notiz 1 und Ani schreibt zu Buch 2 etwas Eigenes.
  await Store.open('our-little-library-test-2');
  try {
    await Store.restore(file(T - 1, 'new')); await Store.restore(file(T, ''));
    equal(Library.misplaced().length, 3, 'leerer Status');
    await Library.saveMine(Store.get('items', id(1)), { notes: 'K am Handy' }, 'me');
    await Library.saveMine(Store.get('items', id(2)), { notes: 'Ani am Handy' }, 'mother');
    await Store.restore(pc);
    equal([notes('me'), notes('mother')], [['K am Handy', '', ''], ['Notiz 1', 'Ani am Handy', 'Notiz 3']], 'Handy nach dem Austausch');
  } finally { await clear(); await Store.open('our-little-library-test'); }
});

test('Fortschritt', async () => {
  await clear();
  await Store.save({ items: [book('p', { pages: 400 }), book('h', { media: 'audio', runtime: 750 })] });
  const p = Store.get('items', 'p'), h = Store.get('items', 'h');
  equal(Library.percent(p), null);
  await Library.saveMine(p, { status: 'now', page: 100 }); await Library.saveMine(h, { status: 'now', minutes: 300 });
  equal([Library.percent(p), Library.percent(h)], [25, 40]);
  equal(Library.withStatus(p, Library.mine(p), 'done').finished, Format.today());
});

test('Duplikate und Ausgaben', async () => {
  await clear();
  const hobbit = { title: 'Der Hobbit', author: 'J. R. R. Tolkien' };
  await Store.save({ items: [book('1', { ...hobbit, isbn13: '9783423214124' }), book('2', { ...hobbit, isbn13: '9783608939774' }), book('3', { ...hobbit, media: 'audio' }), book('4', { title: 'The Hobbit', author: 'J. R. R. Tolkien' })] });
  const ids = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.map((i) => i.id)]));
  equal(ids(Library.related(book('neu', { ...hobbit, isbn10: Isbn.to10('9783423214124') }))), { same: ['1'], edition: ['2'], format: ['3'] });
  equal(Library.duplicates().map((g) => [g.items.length, g.sameEdition]), [[2, false]], 'Hörbuch ist kein Duplikat');
  await Library.linkWorks(Store.get('items', '4'), Store.get('items', '3'));
  equal(ids(Library.related(Store.get('items', '3'))).format, ['1', '2', '4']);
});

test('Sicherung: Neueres gilt, Gelöschtes bleibt gelöscht', async () => {
  await clear();
  await Store.save({ items: [book('x', { title: 'Alt' }), book('y'), book('z', { cover: 'own-1' })] });
  await Store.putCover('own-1', 'data:image/png;base64,AAAA');
  const file = JSON.parse(JSON.stringify(await Store.backup()));
  equal(file.covers.map((c) => c.id), ['own-1']); equal('meta' in file, false, 'Google-Schlüssel nicht in der Datei');
  await Store.save({ items: [{ ...Store.get('items', 'x'), title: 'Neu' }] });
  await Store.remove('items', ['y']);
  equal(await Store.restore(file), { added: 0, updated: 0, revived: 0, removed: 0, same: 2, deleted: 1, unreadable: 0 });
  equal([Store.get('items', 'x').title, Store.get('items', 'y')], ['Neu', undefined]);
  const t = Date.now() + 1000;
  file.items = [{ ...book('x', { title: 'Vom Handy' }), updatedAt: t }, { ...book(Store.newId(), { title: 'nagelneu' }), updatedAt: t }, { id: 'z', deleted: true, updatedAt: t }, { id: 5 }, null];
  equal(await Store.restore(file), { added: 1, updated: 1, revived: 0, removed: 1, same: 0, deleted: 0, unreadable: 2 });
  await Store.reload();
  equal(Library.list({}, 'az').map((i) => i.title), ['nagelneu', 'Vom Handy'], 'nach dem Neuladen');
  let message = '';
  try { await Store.restore({ hallo: 1 }); } catch (e) { message = e.message; }
  equal(message, 'Das ist keine Sicherungsdatei dieser App.');
});

test('Sicherung: Gelöschtes kommt nur auf Nachfrage zurück, dann vollständig', async () => {
  await clear();
  const count = 1150, all = Array.from({ length: count }, (_, n) => book(`w${n}`, { shelves: ['wr'], location: 'wl' }));
  all[0].cover = 'own-w'; all[1].shelves = ['wr2'];
  await Store.save({ items: all, shelves: [{ id: 'wr', name: 'Krimis' }, { id: 'wr2', name: 'Romane' }, { id: 'wr3', name: 'Leer' }], locations: [{ id: 'wl', room: 'Flur' }], loans: [{ id: 'wa', itemId: 'w0', to: 'Jana', since: '2020-01-01', due: '', returned: '' }] });
  await Library.saveMine(all[0], { status: 'done', rating: 4, notes: 'Schön' });
  await Store.putCover('own-w', 'data:image/png;base64,AAAA');
  const file = JSON.parse(JSON.stringify(await Store.backup()));
  await Library.remove(all);
  await Store.remove('shelves', ['wr', 'wr2', 'wr3']); await Store.remove('locations', ['wl']);
  await Store.dropCover('own-w');
  const other = JSON.parse(JSON.stringify(await Store.backup())); // ein zweites Gerät, auf dem auch alles gelöscht ist
  const numbers = (r) => [r.added, r.updated, r.revived, r.removed, r.same, r.deleted];
  equal([numbers(await Store.restore(file)), Store.all('items').length, Store.all('personal').length, Store.hasCover('own-w')], [[0, 0, 0, 0, 0, count], 0, 0, false], 'ohne Nachfrage');
  const start = performance.now(), r = await Store.restore(file, { revive: true }), time = performance.now() - start;
  await Store.reload();
  const first = Store.get('items', 'w0');
  equal([numbers(r), Store.all('items').length], [[0, 0, count, 0, 0, 0], count]);
  equal([Library.mine(first).status, Library.mine(first).rating, Library.mine(first).notes, Library.loanOf(first).to, Store.hasCover('own-w')], ['done', 4, 'Schön', 'Jana', true]);
  equal([Store.all('shelves').map((s) => s.id).sort(), Library.locationName(Store.get('locations', 'wl')) !== '', Store.get('shelves', 'wr3')], [['wr', 'wr2'], true, undefined], 'nur benutzte Regale');
  // Austausch: Der alte Löschvermerk des zweiten Geräts verliert, und die neue Sicherung holt dort alles ohne Nachfrage zurück.
  equal([numbers(await Store.restore(other)), Store.all('items').length], [[0, 0, 0, 0, 0, 0], count]);
  const fresh = JSON.parse(JSON.stringify(await Store.backup()));
  equal(['items', 'personal', 'loans', 'shelves', 'locations'].every((t) => fresh[t].filter((row) => !row.deleted && /^(me:)?w/.test(row.id)).every((row) => row.updatedAt > other[t].find((o) => o.id === row.id).updatedAt)), true, 'neuer als jeder Löschvermerk');
  // Das zweite Gerät hat das Buch nach dem Löschen hier geändert: Dort gilt weiter die Änderung.
  const mark = other.items.find((o) => o.id === 'w5').updatedAt, back = fresh.items.find((i) => i.id === 'w5');
  await Store.save({ items: [{ ...back, title: 'Vom Handy' }] });
  equal([back.updatedAt > mark, back.updatedAt < Date.now(), (await Store.restore(fresh)).updated, Store.get('items', 'w5').title], [true, true, 0, 'Vom Handy']);
  // Medium in der Datei neuer als der Löschvermerk, das Persönliche aber älter: kommt trotzdem zusammen zurück.
  await Library.remove([first]);
  const mixed = { ...file, items: [{ ...file.items.find((i) => i.id === 'w0'), updatedAt: Date.now() + 1000 }] };
  equal([numbers(await Store.restore(mixed)), Library.mine(first).rating, Library.loanOf(first).to], [[0, 0, 1, 0, 0, 0], 4, 'Jana']);
  return `${count} Bücher in ${Math.round(time)} ms`;
});

test('Excel-Datei: Text bleibt Text, Daten und Zahlen sind echte', async () => {
  await clear();
  await Store.save({ shelves: [{ id: 's1', name: 'Küche & Bad' }], locations: [{ id: 'l1', room: 'Flur', bookcase: 'A' }], items: [
    book('a', { title: '=1+1', subtitle: 'Größe\u0001 <b>', isbn13: '9783426281550', isbn10: '0306406152', year: '2020', workYear: 'um 1900', pages: 392, price: '12,5', purchaseDate: '2024-02-29', shelves: ['s1'], location: 'l1', createdAt: new Date(2026, 11, 30, 0, 30).getTime() }),
    book('b', { title: 'Hörbuch', media: 'audio', owner: 'mother', runtime: 549 })],
  loans: [{ id: 'x', itemId: 'a', to: 'Jana', since: '2026-12-01', due: '', returned: '' }, { id: 'y', itemId: 'a', to: 'Tom', since: '2025-01-01', due: '', returned: '2025-02-01' }] });
  await Library.saveMine(Store.get('items', 'a'), { status: 'done', rating: 4, notes: 'Zeile 1\nZeile 2', quotes: [{ id: 'q', text: 'Zitat', where: '7', comment: '' }] });
  const sheets = ExcelExport.sheets(Library.list({}, 'az')), [main, loans, quotes] = sheets;
  equal([sheets.map((s) => [s.name, s.rows.length]), main.columns.some((c) => c.title === 'ASIN')], [[['Bibliothek', 2], ['Ausleihen', 2], ['Zitate', 1]], false]);
  const at = (title, row = main.rows.findIndex((r) => r[0] === '=1+1')) => main.rows[row][main.columns.findIndex((c) => c.title === title)];
  equal(['Status (Ka)', 'Bewertung 1 bis 5 (Ka)', 'Regale', 'Standort', 'Verliehen an', 'Verliehen seit', 'Hinzugefügt am', 'Besitzer'].map((t) => at(t)), ['Gelesen', 4, 'Küche & Bad', 'Flur · A', 'Jana', '2026-12-01', '2026-12-30', 'Ka']);
  const doc = new DOMParser().parseFromString(Xlsx.sheetXml(main), 'application/xml');
  equal(doc.querySelector('parsererror'), null);
  const line = [...doc.querySelectorAll('row')].find((r) => r.textContent.startsWith('=1+1'));
  const cell = (title) => { const n = main.columns.findIndex((c) => c.title === title); const c = [...line.children].find((x) => x.getAttribute('r').replace(/\d/g, '') === (n > 25 ? 'A' : '') + String.fromCharCode(65 + n % 26)); return [c.getAttribute('t') || 'n', c.textContent]; };
  equal(['Titel', 'Untertitel', 'ISBN-13', 'ISBN-10', 'Jahr dieser Ausgabe', 'Erstmals erschienen', 'Seiten', 'Kaufpreis in €', 'Gekauft am', 'Notizen (Ka)'].map(cell),
    [['inlineStr', '=1+1'], ['inlineStr', 'Größe <b>'], ['inlineStr', '9783426281550'], ['inlineStr', '0306406152'], ['n', '2020'], ['inlineStr', 'um 1900'], ['n', '392'], ['n', '12.5'], ['n', '45351'], ['inlineStr', 'Zeile 1\nZeile 2']]);
  equal([doc.querySelectorAll('f').length, Xlsx.serial('2024-02-30'), Xlsx.serial('1850-01-01'), Xlsx.serial('')], [0, null, null, null]);
  const file = new Uint8Array(await (await Xlsx.build(sheets)).arrayBuffer());
  equal([[...file.slice(0, 4)], new DataView(file.buffer).getUint16(file.length - 12, true)], [[80, 75, 3, 4], 8]);
});

test('Alle Dateien sind in index.html und sw.js eingetragen', async () => {
  if (!/^http/.test(location.protocol)) return 'nur über einen Webserver prüfbar';
  const [page, worker] = await Promise.all(['../index.html', '../sw.js'].map((f) => fetch(f).then((r) => r.text())));
  const scripts = [...page.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  const files = [...worker.matchAll(/^ {2}'(src\/[^']+)'/gm)].map((m) => m[1]);
  equal(files, scripts);
});

(async () => {
  let failed = 0;
  await Store.open('our-little-library-test');
  for (const [name, run] of tests) {
    const line = document.createElement('li');
    try { const note = await run(); line.textContent = `ok: ${name}${note ? ` (${note})` : ''}`; } catch (error) { failed++; line.className = 'bad'; line.textContent = `FEHLER: ${name}: ${error.message}`; }
    $('list').append(line);
  }
  await clear();
  $('result').textContent = failed ? `${failed} von ${tests.length} Tests fehlgeschlagen` : `Alle ${tests.length} Tests bestanden`;
})();
