// Ein vorhandenes Medium neu scannen und seine Angaben überschreiben.
// Global: Rescan. Benutzt: Store, Library, Books, Years, Scan, Add, ItemForm, Cover, Format, dom.js, App
// Persönliches (Status, Notizen, Regale, Standort, Ausleihe, Kaufdaten, Besitzer) bleibt immer unberührt.
'use strict';
const Rescan = (() => {
  const FIELDS = { title: 'Titel', subtitle: 'Untertitel', author: 'Autor', authors2: 'Weitere Autoren', narrator: 'Sprecher', narrators2: 'Weitere Sprecher', originalTitle: 'Originaltitel',
    workYear: 'Erstmals erschienen', year: 'Diese Ausgabe erschienen', publisher: 'Verlag', edition: 'Auflage', isbn13: 'ISBN', pages: 'Seiten', runtime: 'Laufzeit', binding: 'Ausgabeart',
    abridged: 'Fassung', audioKind: 'Art', language: 'Sprache', genre: 'Genre', blurb: 'Klappentext', blurbUrl: 'Link zum Klappentext', cover: 'Cover' };

  // Felder, zu denen etwas gefunden wurde und die sich unterscheiden: [[Feld, alt, neu], ...]
  function changes(item, draft) {
    const found = ItemForm.toItem(draft);
    return Object.keys(FIELDS).filter((key) => found[key] && String(found[key]) !== String(item[key] || '')).map((key) => [key, item[key], found[key]]);
  }

  function apply(item, draft, keys) {
    const found = ItemForm.toItem(draft), next = { ...item };
    for (const key of keys) next[key] = found[key];
    if (keys.includes('isbn13')) next.isbn10 = found.isbn10;
    if (keys.includes('workYear')) next.noYear = false;
    if (keys.includes('cover')) next.noCover = false;
    return next;
  }

  // Warnung, wenn der Barcode offenbar nicht zu diesem Buch gehört; sonst ''
  function doubt(item, draft) {
    // Auch "Heimweg" und "Der Heimweg" sind dasselbe Buch.
    const [a, b] = [draft.title, item.title].map((t) => ` ${Format.plain(t)} `);
    const title = a.includes(b) || b.includes(a);
    const author = !item.author || !draft.author || Books.sameAuthor(draft.author, item.author) || Books.sameAuthor(item.author, draft.author);
    if (!title || !author) return `Das sieht nach einem anderen Buch aus: „${draft.title}“${draft.author ? ` von ${draft.author}` : ''}. Übernimm die Angaben nur, wenn es wirklich dieses Buch ist.`;
    const isbn = Isbn.to13(item.isbn13 || item.isbn10);
    return isbn && draft.isbn13 && isbn !== draft.isbn13 ? 'Der Barcode gehört zu einer anderen Ausgabe als bisher eingetragen.' : '';
  }

  const show = (key, value, item) => {
    if (key === 'cover') return value ? Cover.node({ ...item, cover: value }) : 'leer';
    if (!value) return 'leer';
    const text = key === 'runtime' ? Format.duration(value) : String(value);
    return text.length > 160 ? `${text.slice(0, 160)} …` : text;
  };

  function preview(item, draft) {
    const list = changes(item, draft), warning = doubt(item, draft);
    if (!list.length) {
      toast('Alle gefundenen Angaben stehen schon so in der Bibliothek.');
      return App.replace(`item/${item.id}`);
    }
    const ownPhoto = item.cover && !Format.webUrl(item.cover);
    const boxes = list.map(([key]) => el('input', { type: 'checkbox', checked: true, value: key }));
    const save = async () => {
      const keys = boxes.filter((b) => b.checked).map((b) => b.value);
      if (!keys.length) return toast('Es ist nichts ausgewählt.');
      const now = Store.get('items', item.id);
      if (!now) return toast('Dieses Medium wurde inzwischen gelöscht.');
      try { await ItemForm.store(apply(now, draft, keys)); } catch (error) { return toast(`Nicht gespeichert: ${error.message}`); }
      close();
      App.replace(`item/${item.id}`);
      toast(`${Format.count(keys.length, 'Angabe', 'Angaben')} überschrieben.`);
    };
    const close = sheet('Diese Angaben überschreiben?', [
      warning && el('p', { className: 'notice warn', role: 'alert', textContent: warning }),
      el('p', { className: 'muted', textContent: 'Was du behalten möchtest, wählst du ab. Status, Notizen, Regale, Standort und Ausleihe bleiben immer erhalten.' }),
      el('div', { className: 'changes' }, list.map(([key, old, value], n) => el('label', { className: 'change' }, boxes[n], el('span', {},
        el('strong', { textContent: FIELDS[key] }),
        el('span', { className: 'change-values' }, el('span', { className: 'muted' }, 'Bisher: ', show(key, old, item)), el('span', {}, 'Neu: ', show(key, value, item))),
        key === 'cover' && ownPhoto && el('span', { className: 'muted small', textContent: 'Dein eigenes Foto wird dabei gelöscht.' }))))),
      el('div', { className: 'save-bar row end' }, button('Abbrechen', () => close()), button('Überschreiben', save, { icon: 'check', kind: 'primary' }))]);
  }

  const within = (promise, ms, fallback) => Promise.race([promise.catch(() => fallback), new Promise((done) => setTimeout(done, ms, fallback))]);

  function view(id) {
    const item = Store.get('items', id);
    if (!item) return { title: 'Neu scannen', back: 'library', node: empty('Dieses Medium gibt es nicht mehr.') };
    const lookup = (isbn, target) => Add.lookup(isbn, item.media, target, async (draft) => {
      if (draft.media !== item.media) {
        return target.replaceChildren(empty(`Zu dieser ISBN gehört ein anderes Medium (${Format.MEDIA[draft.media]}): „${draft.title}“. Füge es über „Hinzufügen“ neu hinzu.`));
      }
      target.replaceChildren(el('p', { className: 'loading', role: 'status', textContent: 'Suche Cover und Jahr der Erstveröffentlichung …' }));
      const [cover, workYear] = await Promise.all([within(Books.findCover(draft), 15000, ''), within(Years.find(draft), 15000, '')]);
      if (!target.isConnected) return;
      target.replaceChildren();
      preview(Store.get('items', id) || item, { ...draft, cover, workYear });
    });
    const scan = Scan.view(item.media, { lookup });
    return { ...scan, title: 'Neu scannen', back: `item/${id}`, node: el('div', {}, el('p', { className: 'muted', textContent: `„${item.title}“: Scanne den Barcode oder gib die ISBN ein. Bevor etwas überschrieben wird, siehst du die Änderungen.` }), scan.node) };
  }

  return { view, changes, apply, doubt };
})();
