// Tests ohne Zusatzprogramme: tests/tests.html im Browser öffnen.
// Benutzt eine eigene Datenbank; die echte Bibliothek bleibt unberührt. Kein Internet nötig.
'use strict';
const tests = [];
const test = (name, run) => tests.push([name, run]);
const equal = (a, b, note = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${note} erwartet ${JSON.stringify(b)}, bekommen ${JSON.stringify(a)}`); };
const book = (id, props = {}) => ({ id, media: 'book', owner: 'me', title: id, author: '', shelves: [], createdAt: 1, ...props });
const clear = async () => { for (const t of ['items', 'personal', 'shelves', 'locations', 'settings']) { const ids = Store.all(t).map((r) => r.id); if (ids.length) await Store.remove(t, ids); } };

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
  await Library.saveMine(Store.get('items', 'b'), { status: 'done', rating: 4 });
  const ids = (f, s) => Library.list(f, s).map((i) => i.id);
  equal(ids({ genre: 'Krimi', owner: 'mother', status: 'new' }), ['a'], 'ungelesene Krimis der Mutter');
  equal(ids({ text: 'morder' }), ['b'], 'ohne Umlaut'); equal(ids({ text: 'heidenreich hobbit' }), ['c']); equal(ids({ text: '978-3-426' }), ['a']); equal(ids({ text: 'audible' }), ['c']);
  equal(ids({ shelf: 's1' }), ['a']); equal(ids({ rating: '4' }), ['b']); equal(ids({ yearFrom: '2015' }), ['a']);
  equal(ids({}, 'author'), ['b', 'a', 'c']); equal(ids({}, 'za')[0], 'b'); equal(ids({}, 'added'), ['c', 'b', 'a']); equal(ids({}, 'runtime')[0], 'c');
  equal(Library.counts(), { all: 3, books: 2, audio: 1, me: 1, mother: 2, shared: 0, read: 1, unread: 1, heard: 0 });
  await Store.remove('shelves', ['s1']);
  equal(Library.shelvesOf(Store.get('items', 'a')), [], 'gelöschtes Regal'); equal(Library.list().length, 3);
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
  equal(await Store.restore(file), { added: 0, updated: 0, removed: 0 });
  equal([Store.get('items', 'x').title, Store.get('items', 'y')], ['Neu', undefined]);
  const t = Date.now() + 1000;
  file.items = [{ ...book('x', { title: 'Vom Handy' }), updatedAt: t }, { ...book('n1'), updatedAt: t }, { id: 'z', deleted: true, updatedAt: t }, { id: 5 }, null];
  equal(await Store.restore(file), { added: 1, updated: 1, removed: 1 });
  await Store.reload();
  equal(Library.list({}, 'az').map((i) => i.title), ['n1', 'Vom Handy'], 'nach dem Neuladen');
  let message = '';
  try { await Store.restore({ hallo: 1 }); } catch (e) { message = e.message; }
  equal(message, 'Das ist keine Sicherungsdatei dieser App.');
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
