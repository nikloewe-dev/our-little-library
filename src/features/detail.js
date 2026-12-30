// Detailseite eines Mediums. Global: Detail. Benutzt: Store, Library, Parts, Cover, Loans, Format, dom.js, App
'use strict';
const Detail = (() => {
  // Änderungen nacheinander speichern, damit schnelle Eingaben sich nicht überholen.
  let queue = Promise.resolve();
  const saveMine = (id, changes, who) => {
    queue = queue.then(() => { const item = Store.get('items', id); return item && Library.saveMine(item, typeof changes === 'function' ? changes(Library.mine(item, who), item) : changes, who); })
      .catch((error) => toast(`Nicht gespeichert: ${error.message}`));
    return queue;
  };
  const saveItem = (id, changes) => {
    queue = queue.then(() => { const item = Store.get('items', id); return item && Store.save({ items: [{ ...item, ...changes }] }); })
      .catch((error) => toast(`Nicht gespeichert: ${error.message}`));
    return queue;
  };

  function progress(item, who) {
    const own = Library.mine(item, who), audio = item.media === 'audio', ebook = item.media === 'ebook';
    const show = el('div');
    const draw = () => {
      const now = Store.get('items', item.id);
      const percent = now && Library.percent(now);
      show.replaceChildren(...(percent == null ? [] : [bar(percent), el('p', { className: 'muted small', textContent: Parts.progressText(now) })]));
    };
    const number = (value, label) => input({ inputMode: 'numeric', maxLength: 6, value: value || '', 'aria-label': label });
    let fields;
    if (audio) {
      const hours = number(own.minutes && Math.floor(own.minutes / 60), 'Gehörte Stunden'), minutes = number(own.minutes && own.minutes % 60, 'Gehörte Minuten');
      hours.onchange = minutes.onchange = () => save({ minutes: (parseInt(hours.value, 10) || 0) * 60 + (parseInt(minutes.value, 10) || 0) }, item.runtime, 'minutes');
      fields = el('div', { className: 'row unit' }, 'Gehört:', hours, 'Std.', minutes, 'Min.', item.runtime > 0 && `von ${Format.duration(item.runtime)}`);
    } else if (ebook) {
      const read = number(own.percent, 'Gelesen in Prozent');
      read.onchange = () => save({ percent: parseInt(read.value, 10) || 0 }, 100, 'percent');
      fields = el('div', { className: 'row unit' }, 'Gelesen:', read, '%');
    } else {
      const page = number(own.page, 'Aktuelle Seite');
      page.onchange = () => save({ page: parseInt(page.value, 10) || 0 }, item.pages, 'page');
      fields = el('div', { className: 'row unit' }, 'Seite', page, item.pages ? `von ${Format.number(item.pages)}` : '');
    }
    async function save(changes, total, key) {
      const value = Math.max(0, total ? Math.min(total, changes[key]) : changes[key]);
      await saveMine(item.id, (now) => ({ ...(value && ['', 'new', 'want'].includes(now.status) ? Library.withStatus(item, now, 'now') : {}), [key]: value }), who);
      App.refresh();
    }
    draw();
    return el('div', { className: 'progress' }, fields, show, !ebook && !(audio ? item.runtime : item.pages) && el('p', { className: 'muted small', textContent: audio ? 'Trage unter „Bearbeiten“ die Gesamtlaufzeit ein, dann rechnet die App den Fortschritt aus.' : 'Trage unter „Bearbeiten“ die Seitenzahl ein, dann rechnet die App den Fortschritt aus.' }));
  }

  function quotes(item, who) {
    const list = Library.mine(item, who).quotes || [];
    const edit = (quote = {}) => {
      const text = el('textarea', { rows: 4, value: quote.text || '', maxLength: 5000 }), where = input({ value: quote.where || '', maxLength: 40 }), comment = el('textarea', { rows: 2, value: quote.comment || '', maxLength: 2000 });
      const set = async (change) => { await saveMine(item.id, (own) => ({ quotes: change(own.quotes || []) }), who); close(); App.refresh(); };
      const form = el('form', { onsubmit: (e) => {
        e.preventDefault();
        if (!text.value.trim()) return toast('Das Zitat ist noch leer.');
        const next = { id: quote.id || Store.newId(), text: text.value.trim(), where: where.value.trim(), comment: comment.value.trim() };
        set((all) => (quote.id ? all.map((q) => (q.id === quote.id ? next : q)) : [...all, next]));
      } }, field('Zitat', text), field({ audio: 'Zeitstempel', ebook: 'Stelle' }[item.media] || 'Seite', where), field('Kommentar', comment),
      el('div', { className: 'row end' }, quote.id && button('Löschen', () => set((all) => all.filter((q) => q.id !== quote.id)), { kind: 'danger' }), el('button', { className: 'button primary', textContent: 'Speichern' })));
      const close = sheet('Lieblingszitat', form);
    };
    return Parts.section(`Lieblingszitate von ${Library.nameOf(who)}`, list.map((q) => el('button', { type: 'button', className: 'quote', onclick: () => edit(q) }, el('q', { textContent: q.text }),
      q.where && el('span', { className: 'muted small', textContent: item.media !== 'book' ? q.where : `Seite ${q.where}` }), q.comment && el('span', { className: 'muted', textContent: q.comment }))),
    button('Zitat hinzufügen', () => edit(), { icon: 'quote', kind: 'quiet' }));
  }

  function linkSheet(item) {
    const list = el('div', { className: 'lines' }), box = input({ type: 'search', placeholder: 'Titel oder Autor', 'aria-label': 'Suche' });
    const known = Object.values(Library.related(item)).flat().map((i) => i.id);
    const draw = () => list.replaceChildren(...Library.list({ text: box.value }, 'az').filter((i) => i.id !== item.id && !known.includes(i.id)).slice(0, 30)
      .map((i) => Parts.row(i, { picked: false, onpick: async () => { await Library.linkWorks(Store.get('items', item.id), i); close(); toast('Verknüpft.'); App.refresh(); } })));
    box.oninput = draw;
    const close = sheet('Mit welchem Medium verknüpfen?', [el('p', { className: 'muted', textContent: 'Für gedruckte Bücher und Hörbücher desselben Werkes, auch wenn die Titel verschieden sind.' }), box, list]);
    draw();
  }

  function view(id) {
    const item = Store.get('items', id);
    if (!item) return { title: '', back: 'library', node: empty('Dieses Medium gibt es nicht mehr.', button('Zur Bibliothek', () => App.go('library'))) };
    // Eingaben gehören der Person, für die die Seite gezeichnet wurde, auch wenn inzwischen gewechselt wird.
    const who = Library.person(), name = Library.nameOf(who);
    const own = Library.mine(item, who), audio = item.media === 'audio';
    const others = Object.values(Library.related(item)).flat();
    const link = Format.webUrl(item.link), blurbUrl = Format.webUrl(item.blurbUrl);

    const status = el('div', { className: 'chips status' }, Object.entries(Format.STATUS[item.media]).map(([value, text]) => el('button', { type: 'button', className: 'chip', textContent: text, 'aria-pressed': String(own.status === value),
      onclick: async () => { await saveMine(id, (now) => Library.withStatus(item, now, now.status === value ? '' : value), who); App.refresh(); } })));
    const day = (key, label) => { const box = input({ type: 'date', value: own[key] || '' }); box.onchange = () => saveMine(id, { [key]: box.value }, who); return field(label, box); };
    const notes = el('textarea', { rows: 5, value: own.notes || '', maxLength: 20000, placeholder: 'Was dir dazu durch den Kopf geht …', 'aria-label': 'Notizen' });
    let timer;
    const saveNotes = () => { clearTimeout(timer); timer = null; saveMine(id, { notes: notes.value }, who); };
    notes.oninput = () => { clearTimeout(timer); timer = setTimeout(saveNotes, 600); };
    notes.onblur = () => { if (timer) saveNotes(); };

    const facts = [
      ['Erstmals erschienen', item.workYear || 'Noch nicht bekannt'], ['Diese Ausgabe erschienen', item.year],
      ['Originaltitel', item.originalTitle], ['Weitere Autoren', item.authors2], ['Sprecher', Library.narrators(item).join(', ')], ['Laufzeit', item.runtime && Format.duration(item.runtime)],
      ['Fassung', [item.audioKind, item.abridged].filter(Boolean).join(', ')], ['Anbieter', item.provider], [audio ? 'Hörbuchverlag' : 'Verlag', item.publisher], ['Auflage', item.edition],
      ['Seiten', item.pages && Format.number(item.pages)], ['Ausgabeart', item.binding], ['Sprache', item.language], ['Genre', item.genre], ['ISBN-13', item.isbn13], ['ISBN-10', item.isbn10], ['ASIN', item.asin], ['Andere Nummer', item.otherId],
      ['Zustand', item.condition], ['Gekauft am', Format.date(item.purchaseDate)], ['Kaufpreis', item.price && `${item.price} €`], ['Hinzugefügt am', Format.date(item.createdAt)], ['Zuletzt bearbeitet am', Format.date(Math.max(item.updatedAt, own.updatedAt || 0))],
    ].filter(([, value]) => value);

    const remove = async () => {
      if (!await ask('Löschen?', `„${item.title}“ wird aus der Bibliothek gelöscht, mit Status, Bewertung und Notizen von ${Object.values(Library.people()).join(' und ')}.`, 'Löschen', 'danger')) return;
      await queue; // erst die letzten Eingaben speichern
      const undo = await Library.remove([item]);
      App.go('library');
      toast('Gelöscht.', { text: 'Rückgängig', run: async () => { await undo(); App.refresh(); } });
    };

    const node = el('div', { className: 'detail' },
      el('div', { className: 'detail-top' }, Cover.node(item), el('div', {},
        el('h1', { textContent: item.title }), item.subtitle && el('p', { className: 'subtitle', textContent: item.subtitle }),
        el('p', { className: 'by' }, Library.authors(item).length ? Library.authors(item).flatMap((author, n) => [n > 0 && ', ', el('a', { href: `#library/author/${encodeURIComponent(author)}`, title: `Alles von ${author}`, textContent: author })]) : 'Autor unbekannt'),
        audio && item.narrator && el('p', { className: 'muted', textContent: `Gelesen von ${item.narrator}` }),
        el('p', { className: 'muted', textContent: [item.workYear && `Erstmals erschienen ${item.workYear}`, item.year && `diese Ausgabe ${item.year}`].filter(Boolean).join(' · ') }),
        el('div', { className: 'row' }, Parts.ownerTag(item), el('span', { className: 'badge' }, icon(Parts.mediaIcons[item.media]), Format.MEDIA[item.media]), Parts.lentTag(item)),
        link && el('a', { className: 'button primary', href: link, target: '_blank', rel: 'noopener noreferrer' }, icon('open'), 'Beim Anbieter öffnen'))),
      Parts.section(`${audio ? 'Hörstatus' : 'Lesestatus'} von ${name}`, status, !own.status && el('p', { className: 'muted small', textContent: 'Noch kein Status eingetragen. Tippe an, was stimmt.' }), progress(item, who), el('div', { className: 'form-grid' }, day('started', audio ? 'Begonnen am' : 'Lesebeginn'), day('finished', 'Abgeschlossen am'))),
      Parts.section(`Bewertung von ${name}`, stars(own.rating || 0, (rating) => saveMine(id, { rating }, who))),
      Parts.section(`Notizen von ${name}`, notes), quotes(item, who),
      Parts.section('Regale', Parts.shelfPicker(item.shelves, (shelves) => saveItem(id, { shelves }))),
      item.media === 'book' && Loans.section(item),
      item.media === 'book' && Parts.section('Standort', Parts.locationPicker(item.location, (location) => saveItem(id, { location }))),
      Parts.section('Weitere vorhandene Ausgaben', others.length ? el('div', { className: 'lines' }, others.map((i) => Parts.row(i))) : el('p', { className: 'muted', textContent: 'Keine weiteren Ausgaben in der Bibliothek.' }),
        el('div', { className: 'row' }, button('Verknüpfen', () => linkSheet(item), { icon: 'link', kind: 'quiet' }), item.workId && button('Verknüpfung lösen', async () => { await Library.unlink(Store.get('items', id)); App.refresh(); }, { kind: 'quiet' }))),
      (item.blurb || blurbUrl) && Parts.section(audio ? 'Beschreibung' : 'Klappentext', item.blurb && el('p', { className: 'blurb', textContent: item.blurb }),
        !item.blurb && el('a', { href: blurbUrl, target: '_blank', rel: 'noopener noreferrer', textContent: 'Bei der Deutschen Nationalbibliothek lesen' })),
      Parts.section('Angaben', el('dl', {}, facts.flatMap(([name, value]) => [el('dt', { textContent: name }), el('dd', { textContent: value })])),
        button('Neu scannen und überschreiben', () => App.go(`rescan/${id}`), { icon: 'scan', kind: 'quiet' })),
      el('div', { className: 'stack' }, button('Weiteres Exemplar hinzufügen', () => { const { id: _, createdAt, updatedAt, ...copy } = Store.get('items', id); App.draft = { ...copy, shelves: [], location: '', purchaseDate: '', price: '', condition: '' }; App.go(`new/${item.media}`); }, { icon: 'copy' }),
        button('Löschen', remove, { icon: 'trash', kind: 'danger' })));
    return { title: '', back: 'library', node, action: button('Bearbeiten', () => App.go(`edit/${id}`), { icon: 'edit', kind: 'quiet' }), leave: () => { if (timer) saveNotes(); } };
  }

  return { view };
})();
