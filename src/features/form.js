// Formular zum Anlegen und Bearbeiten eines Mediums.
// Global: ItemForm. Benutzt: Store, Library, Parts, Cover, Books, Years, Isbn, Add, Format, dom.js, App
'use strict';
const ItemForm = (() => {
  const TEXTS = ['title', 'subtitle', 'author', 'authors2', 'narrator', 'narrators2', 'originalTitle', 'workYear', 'year', 'edition', 'publisher', 'isbn13', 'isbn10',
    'language', 'genre', 'blurb', 'blurbUrl', 'binding', 'asin', 'otherId', 'abridged', 'audioKind', 'provider', 'link', 'purchaseDate', 'price', 'condition', 'location', 'cover', 'workId'];

  // Aus einem Entwurf der Buchsuche wird ein Medium mit genau den bekannten Feldern.
  function toItem(draft, extra = {}) {
    const from = { ...draft, ...extra };
    const item = { id: from.id || Store.newId(), media: Format.MEDIA[from.media] ? from.media : 'book', owner: from.owner || Store.meta('owner', Library.person()), createdAt: from.createdAt || Date.now(),
      pages: Number(from.pages) || 0, runtime: Number(from.runtime) || 0, shelves: from.shelves || [], noYear: Boolean(from.noYear), noCover: Boolean(from.noCover) };
    for (const key of TEXTS) item[key] = String(from[key] ?? '').trim();
    return item;
  }

  // Meldung über schon Vorhandenes; null, wenn es nichts zu melden gibt
  function notice(item) {
    if (!item.title && !item.isbn13) return null;
    const { same, edition, format } = Library.related(item);
    const line = (text, items) => items.length > 0 && el('li', {}, `${text}: `, items.map((i, n) => [n ? ', ' : '', el('a', { href: `#item/${i.id}`, target: '_blank', textContent: `${i.title} (${Library.owners()[i.owner]}${i.year ? `, ${i.year}` : ''})` })]).flat());
    if (!same.length && !edition.length && !format.length) return null;
    const warn = same.length || edition.length;
    return el('div', { className: `notice ${warn ? 'warn' : ''}`, role: 'status' },
      el('strong', { textContent: same.length ? 'Diese Ausgabe ist schon in der Bibliothek.' : edition.length ? 'Dieses Werk ist schon in einer anderen Ausgabe da.' : `Dieses Werk ist schon als ${[...new Set(format.map((i) => (i.media === 'book' ? 'gedrucktes Buch' : Format.MEDIA[i.media])))].join(' und ')} da.` }),
      el('ul', {}, line('Gleiche Ausgabe', same), line('Andere Ausgabe', edition), Object.keys(Format.MEDIA).map((media) => line(Format.MEDIA[media], format.filter((i) => i.media === media)))),
      warn && el('span', { textContent: 'Beim Speichern wird ein weiteres Exemplar angelegt.' }));
  }

  // options: { item (vorhanden oder Entwurf), isNew, onsave(item, status, who), saveText }
  function build(source, { isNew, onsave, saveText = 'Speichern', withStatus = isNew, who = Library.person() }) {
    let item = toItem(source);
    const audio = item.media === 'audio', printed = item.media === 'book';
    const controls = {}; // der Anfangsstatus gilt für who: wer das Formular geöffnet oder das Buch gescannt hat
    const text = (key, label, props = {}, className = '') => {
      const node = props.rows ? el('textarea', { value: item[key], ...props }) : input({ value: item[key] || '', maxLength: 300, ...props });
      controls[key] = node;
      return field(label, node, className);
    };
    const pick = (key, label, options) => { controls[key] = select(options, item[key], 'Keine Angabe'); return field(label, controls[key]); };
    const suggest = (id, values) => el('datalist', { id }, [...new Set(values)].map((value) => el('option', { value })));
    const digits = { inputMode: 'numeric', maxLength: 6 };

    const hours = input({ ...digits, value: item.runtime ? Math.floor(item.runtime / 60) : '', 'aria-label': 'Stunden' });
    const minutes = input({ ...digits, value: item.runtime ? item.runtime % 60 : '', 'aria-label': 'Minuten' });
    const owner = choice('Besitzer', Library.owners(), item.owner);
    const status = select(Format.STATUS[item.media], source.status || 'new', 'Ohne Status');
    const shelves = Parts.shelfPicker(item.shelves);
    const location = Parts.locationPicker(item.location);
    let typed = false; // Jahr der Erstveröffentlichung von Hand geändert
    let removed = false; // Cover von Hand entfernt
    const coverBox = el('div', { className: 'form-cover' });
    const info = el('div');

    function read() {
      const next = { ...item, owner: owner.value, shelves: shelves.value, location: printed ? location.value : '' };
      for (const [key, node] of Object.entries(controls)) next[key] = node.value.trim();
      next.pages = Math.max(0, parseInt(next.pages, 10) || 0);
      // Bewusst geleert: Das Jahr wird nicht wieder automatisch ergänzt.
      next.noYear = !next.workYear && (typed || Boolean(item.noYear));
      next.noCover = !next.cover && (removed || Boolean(item.noCover));
      if (audio) next.runtime = Math.max(0, (parseInt(hours.value, 10) || 0) * 60 + (parseInt(minutes.value, 10) || 0));
      return next;
    }
    const drawCover = () => coverBox.replaceChildren(Cover.node(read()), button(item.cover ? 'Cover ändern' : 'Cover hinzufügen', () => Cover.choose({ ...source, ...read() }, (key) => { item.cover = key; removed = !key; drawCover(); }), { icon: 'camera' }));
    const drawNotice = () => { const n = isNew && notice(read()); info.replaceChildren(...(n ? [n] : [])); };

    const form = el('form', { className: 'item-form', noValidate: true },
      info, coverBox,
      text('title', 'Titel *', { required: true }), text('subtitle', 'Untertitel'),
      text('author', 'Autor oder Autorin', { list: 'known-authors' }), text('authors2', 'Weitere Autoren (mit Komma getrennt)'),
      audio && [text('narrator', 'Sprecher oder Sprecherin', { list: 'known-narrators' }), text('narrators2', 'Weitere Sprecher (mit Komma getrennt)'),
        el('div', { className: 'field' }, el('span', { textContent: 'Gesamtlaufzeit' }), el('div', { className: 'row unit' }, hours, 'Std.', minutes, 'Min.'))],
      el('div', { className: 'field' }, el('span', { textContent: 'Wem gehört es?' }), owner),
      withStatus && field(`${audio ? 'Hörstatus' : 'Lesestatus'} von ${Library.nameOf(who)}`, status),
      el('div', { className: 'field' }, el('span', { textContent: 'Regale' }), shelves),
      printed && el('div', { className: 'field' }, el('span', { textContent: 'Standort' }), location),
      !printed && [pick('provider', 'Anbieter', Format.PROVIDERS[item.media]), text('link', audio ? 'Link zum Hörbuch' : 'Link zum E-Book', { type: 'url', placeholder: 'https://', maxLength: 1000 })],
      el('details', { open: !isNew }, el('summary', { textContent: 'Angaben zur Ausgabe' }), el('div', { className: 'form-grid' },
        text('isbn13', 'ISBN-13', { inputMode: 'numeric', maxLength: 20 }), text('isbn10', 'ISBN-10', { maxLength: 15 }),
        !printed && [text('asin', 'ASIN', { maxLength: 20 }), text('otherId', 'Andere Nummer')],
        text('publisher', audio ? 'Hörbuchverlag' : 'Verlag', { list: 'known-publishers' }), text('year', 'Diese Ausgabe erschienen (Jahr)', { ...digits, maxLength: 4 }),
        text('edition', 'Auflage'), !audio && text('pages', 'Seitenzahl', { ...digits, value: item.pages || '' }),
        printed && pick('binding', 'Ausgabeart', Format.BINDINGS),
        audio && [pick('abridged', 'Fassung', ['Ungekürzt', 'Gekürzt']), pick('audioKind', 'Art', ['Hörbuch', 'Hörspiel'])],
        text('language', 'Sprache', { list: 'known-languages' }), text('genre', 'Genre (mit Komma getrennt)', { list: 'known-genres' }),
        text('originalTitle', 'Originaltitel'), text('workYear', 'Erstmals erschienen (Jahr)', { inputMode: 'numeric', maxLength: 5 }))),
      el('details', { open: Boolean(item.blurb) }, el('summary', { textContent: audio ? 'Beschreibung' : 'Klappentext' }), text('blurb', 'Text', { rows: 6, maxLength: 10000 })),
      el('details', {}, el('summary', { textContent: printed ? 'Kauf und Zustand' : 'Kauf' }), el('div', { className: 'form-grid' },
        text('purchaseDate', 'Gekauft am', { type: 'date' }), text('price', 'Kaufpreis in €', { inputMode: 'decimal', maxLength: 12 }), printed && pick('condition', 'Buchzustand', Format.CONDITIONS))),
      suggest('known-authors', Library.values(Library.authors)), suggest('known-narrators', Library.values(Library.narrators)),
      suggest('known-publishers', Library.values((i) => [i.publisher])), suggest('known-genres', [...Format.GENRES, ...Library.values((i) => Library.split(i.genre))]),
      suggest('known-languages', [...new Set(Object.values(Format.LANGUAGES))]),
      el('div', { className: 'save-bar' }, el('button', { className: 'button primary wide' }, icon('check'), el('span', { textContent: saveText }))));

    for (const key of ['title', 'author', 'isbn13', 'isbn10']) controls[key].addEventListener('change', () => { drawNotice(); drawCover(); });
    // Aus dem Link ergeben sich Anbieter und ASIN.
    controls.link?.addEventListener('change', () => {
      const known = Books.fromLink(controls.link.value, item.media);
      if (!known) return;
      if (!controls.provider.value && known.provider !== 'Sonstige') controls.provider.value = known.provider;
      if (!controls.asin.value) controls.asin.value = known.asin;
    });
    let saving = false;
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (saving) return;
      const next = read();
      const complain = (key, message) => { controls[key].closest('details')?.setAttribute('open', ''); controls[key].focus(); toast(message); };
      if (!next.title) return complain('title', 'Bitte gib einen Titel ein.');
      for (const key of ['isbn13', 'isbn10']) if (next[key] && !Isbn.valid(next[key])) return complain(key, 'Diese ISBN stimmt nicht. Prüfe die Ziffern oder lass das Feld leer.');
      const isbn = Isbn.of(next);
      if (isbn) Object.assign(next, { isbn13: isbn, isbn10: Isbn.to10(isbn) });
      if (next.link && !Format.webUrl(next.link)) return complain('link', 'Der Link muss mit https:// beginnen.');
      saving = true;
      try { await onsave(next, status.value, who); } catch (error) { saving = false; toast(`Nicht gespeichert: ${error.message}`); }
    };
    drawCover();
    drawNotice();
    // Nach dem Öffnen nachgetragenes Cover (Suche läuft im Hintergrund)
    form.offerCover = (url) => { if (!item.cover && !removed && url && form.isConnected) { item.cover = url; drawCover(); } };
    // Ebenso das Jahr der Erstveröffentlichung; Eingetragenes bleibt.
    controls.workYear.addEventListener('input', () => { typed = true; });
    form.offerYear = (year) => { if (!typed && !controls.workYear.value && form.isConnected) controls.workYear.value = year; };
    return form;
  }

  // Speichert ein Medium samt Anfangsstatus und merkt sich den Besitzer für das nächste.
  async function store(item, status, who = Library.person()) {
    const old = Store.get('items', item.id);
    // Ein über die ISBN gefundenes Cover gehört nicht mehr dazu, wenn die ISBN eine andere ist.
    const [before, after] = [old?.isbn13, item.isbn13].map((isbn) => Isbn.to13(isbn));
    if (before && before !== after && item.cover === old.cover && item.cover.includes(`/isbn/${before}`)) item = { ...item, cover: '' };
    const changes = { items: [item] };
    if (status) changes.personal = [Library.withStatus(item, Library.mine(item, who), status)];
    await Store.save(changes);
    if (!old) await Store.setMeta('owner', item.owner);
    if (old?.cover && old.cover !== item.cover) await Store.dropCover(old.cover);
    Cover.keep(item.cover);
    App.fillGaps();
  }

  function view(id) {
    const item = Store.get('items', id);
    if (!item) return { title: 'Bearbeiten', back: 'library', node: empty('Dieses Medium gibt es nicht mehr.') };
    return { title: 'Bearbeiten', back: `item/${id}`, node: build(item, { isNew: false, onsave: async (next) => {
      // Nur die geänderten Felder: Anderes kann inzwischen im Hintergrund oder in einem anderen Tab dazugekommen sein.
      const now = Store.get('items', id), before = toItem(item);
      if (!now) throw new Error('Dieses Medium wurde inzwischen gelöscht.');
      const changed = Object.entries(next).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(before[key]));
      await store({ ...now, ...Object.fromEntries(changed) }); toast('Gespeichert.'); App.replace(`item/${id}`); } }) };
  }

  // Neues Medium; der Entwurf kommt aus App.draft
  function viewNew(media) {
    const draft = App.draft || { media };
    const node = build(draft, { isNew: true, saveText: 'In die Bibliothek stellen', onsave: async (item, status, who) => {
      await store(item, status, who);
      App.draft = null;
      toast(`„${item.title}“ steht jetzt in der Bibliothek.`);
      App.replace(`item/${item.id}`);
    } });
    if (!draft.cover && !draft.noCover) Books.findCover(draft).then((url) => node.offerCover(url));
    if (!draft.workYear && !draft.noYear) Years.find(draft).then((year) => node.offerYear(year)).catch(() => {});
    return { title: Add.TITLES[draft.media], back: `add/${draft.media}`, node };
  }

  return { build, store, toItem, notice, view, viewNew };
})();
