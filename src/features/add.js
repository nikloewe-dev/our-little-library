// Hinzufügen: nach ISBN, Titel oder Namen suchen, Link einfügen oder selbst eintragen.
// Global: Add. Benutzt: Store, Library, Books, Isbn, Format, dom.js, App
'use strict';
const Add = (() => {
  const options = () => ({ googleKey: Store.meta('googleKey', '') });
  const TITLES = { book: 'Buch hinzufügen', ebook: 'E-Book hinzufügen', audio: 'Hörbuch hinzufügen' };
  const open = (draft) => { App.draft = draft; App.go(`new/${draft.media}`); };

  const result = (draft, onpick) => el('button', { type: 'button', className: 'line', onclick: () => onpick(draft) },
    Cover.node({ ...draft, cover: draft.covers?.[0] || (draft.isbn13 ? Books.coverUrls(draft)[0] : '') }),
    el('span', { className: 'row-text' }, el('strong', { textContent: draft.title }), draft.subtitle && el('span', { className: 'muted small', textContent: draft.subtitle }),
      el('span', { className: 'muted', textContent: draft.media === 'audio' && draft.narrator ? `${draft.author || 'Unbekannt'} · gelesen von ${draft.narrator}` : draft.author || 'Unbekannt' }),
      el('span', { className: 'muted small', textContent: [draft.publisher, draft.year, draft.binding, draft.runtime && Format.duration(draft.runtime), draft.language].filter(Boolean).join(' · ') })), icon('next'));

  // Sucht eine ISBN und öffnet das Formular. target: Ort für Meldungen und Auswahl
  // onpick(entwurf): etwas anderes mit dem Ergebnis tun
  async function lookup(isbn, media, target, onpick = open) {
    target.replaceChildren(el('p', { className: 'loading', role: 'status', textContent: `Suche ISBN ${isbn} …` }));
    target.scrollIntoView({ block: 'start', behavior: 'smooth' });
    const manual = () => (onpick === open ? button('Selbst eintragen', () => open({ media, isbn13: Isbn.to13(isbn) }), { icon: 'edit' }) : '');
    const again = () => button('Erneut suchen', () => lookup(isbn, media, target, onpick), { icon: 'refresh', kind: 'primary' });
    try {
      const { drafts: found, incomplete } = await Books.byIsbn(isbn, options());
      const drafts = media === 'ebook' ? found.map((d) => (d.media === 'book' ? Books.asEbook(d) : d)) : found;
      if (!target.isConnected) return;
      if (drafts.length === 1) return await onpick(drafts[0]);
      if (drafts.length) target.replaceChildren(el('h2', { textContent: 'Welche Ausgabe ist es?' }), el('div', { className: 'lines' }, drafts.map((d) => result(d, onpick))), manual());
      else target.replaceChildren(empty(`Zur ISBN ${isbn} wurde nichts gefunden.${incomplete ? ' Eine der Buchdatenbanken hat nicht geantwortet.' : ''}`, again(), manual()));
    } catch (error) {
      if (target.isConnected) target.replaceChildren(empty(error.message, again(), manual()));
    }
  }

  function view(media = 'book') {
    const audio = media === 'audio', ebook = media === 'ebook';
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
        const wanted = { title: title.value.trim(), author: author.value.trim(), narrator: narrator.value.trim() };
        let { drafts, incomplete } = await Books.search({ ...wanted, media }, options());
        // Viele E-Books stehen in keiner freien Datenbank. Dann hilft das gedruckte Buch weiter.
        let printed = [];
        if (ebook && !drafts.some((d) => !wanted.title || Books.sameTitle(d.title, wanted.title))) {
          const other = await Books.search({ ...wanted, media: 'book' }, options()).catch((error) => { if (drafts.length) return { drafts: [], incomplete: true }; throw error; });
          const seen = new Set();
          printed = other.drafts.map(Books.asEbook).filter((d) => { const key = Library.workKey(d); return !seen.has(key) && seen.add(key); });
          incomplete ||= other.incomplete;
        }
        if (mine !== run) return;
        const lines = (list) => el('div', { className: 'lines' }, list.map((d) => result(d, open)));
        if (drafts.length || printed.length) target.replaceChildren(el('div', {},
          printed.length > 0 && [el('h2', { textContent: 'Als gedrucktes Buch gefunden' }), el('p', { className: 'muted small', textContent: 'Als E-Book ist dieser Titel nicht verzeichnet. Übernommen werden nur Angaben zum Werk, nicht zur gedruckten Ausgabe.' }), lines(printed.slice(0, 5))],
          drafts.length > 0 && [el('h2', { textContent: printed.length ? 'Andere E-Books' : `${drafts.length} Treffer` }), lines(drafts)]), manual());
        else target.replaceChildren(empty(`Dazu wurde nichts gefunden.${incomplete ? ' Eine der Buchdatenbanken hat nicht geantwortet.' : ''}`, manual()));
      } catch (error) { if (mine === run) target.replaceChildren(empty(error.message, manual())); }
    };

    const link = input({ type: 'text', inputMode: 'url', placeholder: 'https:// oder ASIN', maxLength: 1000 });
    const linkForm = el('form', {}, field('Link oder ASIN', link), el('button', { className: 'button', textContent: 'Übernehmen' }),
      el('p', { className: 'muted small', textContent: `Link, Anbieter und ASIN werden übernommen. ${audio ? 'Titel und Sprecher' : 'Titel und Autor'} ergänzt du selbst oder über die Suche oben, weil die Anbieter dafür keine freie Schnittstelle haben.` }));
    linkForm.onsubmit = (e) => {
      e.preventDefault();
      const asin = link.value.trim().toUpperCase();
      const found = /^B0[A-Z0-9]{8}$/.test(asin) ? { asin, provider: ebook ? 'Kindle' : 'Audible' } : Books.fromLink(link.value, media);
      if (!found) return toast('Das ist weder ein Link noch eine ASIN.');
      open({ media, ...found });
    };

    const node = el('div', { className: 'add' },
      choice('Medienart', { book: 'Buch', ebook: 'E-Book', audio: 'Hörbuch' }, media, (v) => App.replace(`add/${v}`)),
      !ebook && button(audio ? 'Barcode der Hörbuch-Hülle scannen' : 'Buch scannen', () => App.go(`scan/${media}`), { icon: 'scan', kind: 'primary wide big' }),
      !ebook && Parts.section('Mit ISBN', isbnForm), Parts.section(audio ? 'Nach Titel, Autor oder Sprecher' : 'Nach Titel und Autor', searchForm), target,
      ebook && Parts.section('Mit ISBN', isbnForm),
      (audio || ebook) && Parts.section('Mit Anbieterlink', linkForm),
      Parts.section('Ohne Suche', button('Alles selbst eintragen', () => open({ media }), { icon: 'edit', kind: 'wide' })));
    return { title: TITLES[media], back: 'home', node };
  }

  return { TITLES, view, lookup, open, options };
})();
