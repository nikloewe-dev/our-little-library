// Hinzufügen: nach ISBN, Titel oder Namen suchen, Link einfügen oder selbst eintragen.
// Global: Add. Benutzt: Store, Books, Isbn, Format, dom.js, App
'use strict';
const Add = (() => {
  const options = () => ({ googleKey: Store.meta('googleKey', '') });
  const open = (draft) => { App.draft = draft; App.go(`new/${draft.media}`); };

  const result = (draft, onpick) => el('button', { type: 'button', className: 'line', onclick: () => onpick(draft) },
    Cover.node({ ...draft, cover: draft.covers?.[0] || (draft.isbn13 ? Books.coverUrls(draft)[0] : '') }),
    el('span', { className: 'row-text' }, el('strong', { textContent: draft.title }), draft.subtitle && el('span', { className: 'muted small', textContent: draft.subtitle }),
      el('span', { className: 'muted', textContent: draft.media === 'audio' && draft.narrator ? `${draft.author || 'Unbekannt'} · gelesen von ${draft.narrator}` : draft.author || 'Unbekannt' }),
      el('span', { className: 'muted small', textContent: [draft.publisher, draft.year, draft.binding, draft.runtime && Format.duration(draft.runtime), draft.language].filter(Boolean).join(' · ') })), icon('next'));

  // Sucht eine ISBN und öffnet das Formular. target: Ort für Meldungen und Auswahl
  async function lookup(isbn, media, target) {
    target.replaceChildren(el('p', { className: 'loading', role: 'status', textContent: `Suche ISBN ${isbn} …` }));
    target.scrollIntoView({ block: 'start', behavior: 'smooth' });
    const manual = () => button('Selbst eintragen', () => open({ media, isbn13: Isbn.to13(isbn) }), { icon: 'edit' });
    const again = () => button('Erneut suchen', () => lookup(isbn, media, target), { icon: 'refresh', kind: 'primary' });
    try {
      const { drafts, incomplete } = await Books.byIsbn(isbn, options());
      if (!target.isConnected) return;
      if (drafts.length === 1) return open(drafts[0]);
      if (drafts.length) target.replaceChildren(el('h2', { textContent: 'Welche Ausgabe ist es?' }), el('div', { className: 'lines' }, drafts.map((d) => result(d, open))), manual());
      else target.replaceChildren(empty(`Zur ISBN ${isbn} wurde nichts gefunden.${incomplete ? ' Eine der Buchdatenbanken hat nicht geantwortet.' : ''}`, again(), manual()));
    } catch (error) {
      if (target.isConnected) target.replaceChildren(empty(error.message, again(), manual()));
    }
  }

  function view(media = 'book') {
    const audio = media === 'audio';
    const target = el('div', { className: 'results', 'aria-live': 'polite' });
    const isbn = input({ inputMode: 'text', placeholder: '978…', maxLength: 20 });
    const isbnForm = el('form', {}, field('ISBN', isbn), el('button', { className: 'button primary', textContent: 'Suchen' }));
    isbnForm.onsubmit = (e) => {
      e.preventDefault();
      if (!Isbn.valid(isbn.value)) return toast('Das ist keine gültige ISBN. Sie hat 10 oder 13 Stellen.');
      lookup(Isbn.to13(isbn.value), media, target);
    };

    const title = input({ enterKeyHint: 'search' }), author = input({ enterKeyHint: 'search' }), narrator = input({ enterKeyHint: 'search' });
    const searchForm = el('form', {}, field('Titel', title), field('Autor oder Autorin', author), audio && field('Sprecher oder Sprecherin', narrator), el('button', { className: 'button primary', textContent: 'Suchen' }));
    let run = 0;
    const manual = () => button('Selbst eintragen', () => open({ media, title: title.value.trim(), author: author.value.trim(), narrator: narrator.value.trim() }), { icon: 'edit' });
    searchForm.onsubmit = async (e) => {
      e.preventDefault();
      const mine = ++run;
      target.replaceChildren(el('p', { className: 'loading', role: 'status', textContent: 'Suche …' }));
      target.scrollIntoView({ block: 'start', behavior: 'smooth' });
      try {
        const { drafts, incomplete } = await Books.search({ title: title.value.trim(), author: author.value.trim(), narrator: narrator.value.trim(), media }, options());
        if (mine !== run) return;
        if (drafts.length) target.replaceChildren(el('h2', { textContent: Format.count(drafts.length, 'Treffer', 'Treffer') }), el('div', { className: 'lines' }, drafts.map((d) => result(d, open))), manual());
        else target.replaceChildren(empty(`Dazu wurde nichts gefunden.${incomplete ? ' Eine der Buchdatenbanken hat nicht geantwortet.' : ''}`, manual()));
      } catch (error) { if (mine === run) target.replaceChildren(empty(error.message, manual())); }
    };

    const link = input({ type: 'text', inputMode: 'url', placeholder: 'https:// oder ASIN', maxLength: 1000 });
    const linkForm = el('form', {}, field('Link oder ASIN', link), el('button', { className: 'button', textContent: 'Übernehmen' }),
      el('p', { className: 'muted small', textContent: 'Link, Anbieter und ASIN werden übernommen. Titel und Sprecher ergänzt du selbst oder über die Suche oben, weil die Anbieter dafür keine freie Schnittstelle haben.' }));
    linkForm.onsubmit = (e) => {
      e.preventDefault();
      const asin = link.value.trim().toUpperCase();
      const found = /^B0[A-Z0-9]{8}$/.test(asin) ? { asin, provider: 'Audible' } : Books.fromLink(link.value);
      if (!found) return toast('Das ist weder ein Link noch eine ASIN.');
      open({ media, ...found });
    };

    const node = el('div', { className: 'add' },
      choice('Medienart', { book: 'Buch', audio: 'Hörbuch' }, media, (v) => App.replace(`add/${v}`)),
      button(audio ? 'Barcode der Hörbuch-Hülle scannen' : 'Buch scannen', () => App.go(`scan/${media}`), { icon: 'scan', kind: 'primary wide big' }),
      Parts.section('Mit ISBN', isbnForm), Parts.section(audio ? 'Nach Titel, Autor oder Sprecher' : 'Nach Titel und Autor', searchForm), target,
      audio && Parts.section('Mit Anbieterlink', linkForm),
      Parts.section('Ohne Suche', button('Alles selbst eintragen', () => open({ media }), { icon: 'edit', kind: 'wide' })));
    return { title: audio ? 'Hörbuch hinzufügen' : 'Buch hinzufügen', back: 'home', node };
  }

  return { view, lookup, open, options };
})();
