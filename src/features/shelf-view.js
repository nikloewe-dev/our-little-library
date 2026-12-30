// Bibliothek und Hörbücher: Raster, Liste, Suche, Filter, Mehrfachauswahl.
// Global: ShelfView. Benutzt: Store, Library, Parts, Format, dom.js, App
'use strict';
const ShelfView = (() => {
  // Bleibt beim Wechsel zu einem Buch und zurück erhalten.
  const states = {};
  const fresh = () => ({ filter: {}, text: '', tab: '', limit: 120 });

  const AUDIO_TABS = () => ({ '': 'Alle', me: 'Meine', mother: Library.owners().mother, shared: 'Gemeinsam', new: 'Noch nicht gehört', now: 'Gerade am Hören', done: 'Fertig gehört' });
  const TABS = () => ({ '': 'Alle Medien', book: 'Gedruckte Bücher', ebook: 'E-Books', audio: 'Hörbücher', me: 'Meine Sammlung', mother: Library.collection('mother', 'Medien'), shared: 'Gemeinsame Sammlung', read: 'Gelesen', unread: 'Ungelesen' });

  function tabFilter(tab, audio) {
    if (['me', 'mother', 'shared'].includes(tab)) return { owner: tab };
    if (Format.MEDIA[tab]) return { media: tab };
    if (tab === 'read') return { media: 'reading', status: 'done' };
    if (tab === 'unread') return { media: 'reading', unread: true };
    return audio && tab ? { status: tab } : {};
  }

  function filterSheet(state, audio, changed) {
    const f = { ...state.filter };
    const pairs = (list) => Object.fromEntries(list.map((v) => [v, v]));
    const box = (key, label, options, none = 'Alle') => {
      if (!Object.keys(options).length) return null;
      const node = select(options, f[key] || '', none);
      node.onchange = () => { f[key] = node.value; };
      return field(label, node);
    };
    const yearBox = (key, label) => { const node = input({ inputMode: 'numeric', maxLength: 4, value: f[key] || '', 'aria-label': label }); node.oninput = () => { f[key] = node.value.trim(); }; return node; };
    const years = (label, from, to) => el('div', { className: 'field' }, el('span', { textContent: label }), el('div', { className: 'row unit' }, 'von', yearBox(from, `${label} von`), 'bis', yearBox(to, `${label} bis`)));
    const status = Object.fromEntries(Object.entries(Format.STATUS.book).map(([k, v]) => [k, `${v} / ${Format.STATUS.audio[k]}`]));
    const pick = (key) => pairs(Library.values((i) => [i[key]]));
    const close = sheet('Filter', [
      el('div', { className: 'form-grid' },
        box('owner', 'Besitzer', Library.owners()), !audio && box('media', 'Medienart', Format.MEDIA),
        box('status', audio ? 'Hörstatus' : 'Lese- oder Hörstatus', audio ? Format.STATUS.audio : status),
        box('genre', 'Genre', pairs(Library.values((i) => Library.split(i.genre)))),
        box('author', 'Autor', pairs(Library.values(Library.authors))), box('narrator', 'Sprecher', pairs(Library.values(Library.narrators))),
        box('publisher', 'Verlag', pick('publisher')), box('language', 'Sprache', pick('language')),
        years('Erstmals erschienen', 'workFrom', 'workTo'), years('Diese Ausgabe erschienen', 'yearFrom', 'yearTo'),
        box('rating', 'Bewertung', { 1: 'ab 1 Stern', 2: 'ab 2 Sternen', 3: 'ab 3 Sternen', 4: 'ab 4 Sternen', 5: '5 Sterne' }),
        !audio && box('lent', 'Ausleihe', LENT), !audio && box('condition', 'Buchzustand', pick('condition')), box('provider', 'Anbieter', pick('provider')),
        box('shelf', 'Regal', Object.fromEntries(Parts.shelves().map((s) => [s.id, s.name]))),
        !audio && box('location', 'Standort', Object.fromEntries(Parts.locations().map((l) => [l.id, Library.locationName(l)])))),
      el('div', { className: 'row end' }, button('Zurücksetzen', () => { state.filter = {}; close(); changed(); }),
        button('Anwenden', () => { state.filter = Object.fromEntries(Object.entries(f).filter(([, v]) => v)); close(); changed(); }, { kind: 'primary' }))]);
  }

  const LENT = { in: 'Verfügbar', out: 'Ausgeliehen', late: 'Überfällig' };
  function filterLabel(key, value) {
    const names = {
      owner: () => Library.owners()[value], media: () => Format.MEDIA[value], lent: () => LENT[value], status: () => Format.STATUS.book[value], shelf: () => Store.get('shelves', value)?.name,
      location: () => Library.locationName(Store.get('locations', value)), rating: () => `ab ${value} ★`, workFrom: () => `Erstmals ab ${value}`, workTo: () => `Erstmals bis ${value}`,
      yearFrom: () => `Ausgabe ab ${value}`, yearTo: () => `Ausgabe bis ${value}`,
    };
    return (names[key] ? names[key]() : value) || '?';
  }

  // Aktionen für mehrere ausgewählte Medien
  function bulkSheet(items, shelf, done) {
    const run = async (changes, message) => { await Store.save({ items: items.map((i) => ({ ...i, ...changes(i) })) }); close(); toast(message); done(); };
    const target = select(Object.fromEntries(Parts.shelves().filter((s) => s.id !== shelf).map((s) => [s.id, s.name])), '', 'Regal wählen');
    const withTarget = async (change, message) => { if (!target.value) return toast('Wähle zuerst ein Regal.'); await run(change, message); };
    const owner = select(Library.owners(), '', 'Besitzer wählen');
    owner.onchange = () => owner.value && run(() => ({ owner: owner.value }), 'Besitzer geändert.');
    const place = select(Object.fromEntries(Parts.locations().map((l) => [l.id, Library.locationName(l)])), '', 'Standort wählen');
    place.onchange = () => place.value && run((i) => (i.media === 'book' ? { location: place.value } : {}), 'Standort geändert.');
    const others = (i) => (i.shelves || []).filter((s) => s !== target.value && s !== shelf);
    const close = sheet(Format.count(items.length, 'Medium ausgewählt', 'Medien ausgewählt'), el('div', { className: 'stack' },
      field('Regal', target),
      button('Zum Regal hinzufügen', () => withTarget((i) => ({ shelves: [...new Set([...(i.shelves || []), target.value])] }), 'Zum Regal hinzugefügt.'), { icon: 'plus', kind: 'primary' }),
      button('Neues Regal anlegen', async () => { const id = await Parts.newShelf(); if (id) await run((i) => ({ shelves: [...new Set([...(i.shelves || []), id])] }), 'Zum neuen Regal hinzugefügt.'); }, { icon: 'shelf' }),
      shelf && button('In dieses Regal verschieben', () => withTarget((i) => ({ shelves: [...others(i), target.value] }), 'Verschoben.'), { icon: 'next' }),
      shelf && button('Aus diesem Regal entfernen', () => run((i) => ({ shelves: (i.shelves || []).filter((s) => s !== shelf) }), 'Aus dem Regal entfernt.'), { icon: 'close' }),
      field('Besitzer ändern', owner), Parts.locations().length > 0 && field('Standort ändern (gedruckte Bücher)', place)));
  }

  function view(arg, { audio = false, shelf = '' } = {}) {
    const key = shelf || (audio ? 'audio' : 'library');
    const state = states[key] ||= fresh();
    const searching = arg === 'search';
    if (arg && !searching && !shelf) { if (App.fresh) Object.assign(state, fresh(), { tab: arg }); }
    else if (!arg && App.fresh && !shelf) Object.assign(state, fresh());
    if (searching && App.fresh) Object.assign(state, fresh());

    let picked = null; // null: keine Auswahl; sonst die gewählten Kennungen
    const results = el('div'), info = el('p', { className: 'muted result-info' }), active = el('div', { className: 'chips' }), pickBar = el('div', { className: 'pick-bar', hidden: true });

    function current() {
      const tab = shelf ? {} : tabFilter(state.tab, audio);
      const { unread, ...rest } = tab;
      let items = Library.list({ ...state.filter, ...rest, ...(audio ? { media: 'audio' } : {}), ...(shelf ? { shelf } : {}), text: state.text }, Store.meta('sort', 'added'));
      // Ein Filter im gleichen Feld wie der Reiter schränkt zusätzlich ein.
      items = items.filter((i) => (!state.filter.owner || i.owner === state.filter.owner) && (!state.filter.media || i.media === state.filter.media)
        && (!state.filter.status || Library.mine(i).status === state.filter.status) && (!unread || ['new', 'want'].includes(Library.mine(i).status)));
      return items;
    }

    function draw() {
      const items = current(), grid = Store.meta('layout', 'grid') === 'grid';
      const total = audio ? items.reduce((sum, i) => sum + (Number(i.runtime) || 0), 0) : 0;
      info.textContent = Format.count(items.length, audio ? 'Hörbuch' : 'Medium', audio ? 'Hörbücher' : 'Medien') + (total ? ` · ${Format.duration(total)}` : '');
      const options = (item) => (picked ? { picked: picked.has(item.id), onpick: () => { if (!picked.delete(item.id)) picked.add(item.id); draw(); } } : {});
      results.className = grid ? 'grid' : 'lines';
      const more = items.length > state.limit && button('Mehr anzeigen', () => { state.limit += 120; draw(); }, { kind: 'wide' });
      if (items.length) results.replaceChildren(...items.slice(0, state.limit).map((i) => (grid ? Parts.card : Parts.row)(i, options(i))), ...(more ? [more] : []));
      else {
        results.className = '';
        const filtered = state.text || Object.keys(state.filter).length || state.tab;
        results.replaceChildren(filtered ? empty('Dazu wurde nichts gefunden.', button('Alles anzeigen', () => { Object.assign(state, fresh()); if (shelf) App.refresh(); else App.go(audio ? 'audio' : 'library'); }))
          : empty(shelf ? 'Dieses Regal ist noch leer. Öffne ein Buch oder wähle in der Bibliothek mehrere aus, um sie hier einzusortieren.' : audio ? 'Hier stehen bald deine Hörbücher.' : 'Eure Bibliothek ist noch leer.',
            shelf ? button('Zur Bibliothek', () => App.go('library')) : button(audio ? 'Hörbuch hinzufügen' : 'Buch hinzufügen', () => App.go(audio ? 'add/audio' : 'add/book'), { icon: 'plus', kind: 'primary' })));
      }
      active.replaceChildren(...Object.entries(state.filter).map(([k, v]) => el('button', { type: 'button', className: 'chip on', 'aria-label': `Filter ${filterLabel(k, v)} entfernen`, onclick: () => { delete state.filter[k]; draw(); } }, filterLabel(k, v), icon('close'))));
      filterButton.classList.toggle('on', Object.keys(state.filter).length > 0);
      pickBar.hidden = !picked;
      if (picked) pickBar.replaceChildren(el('span', { textContent: `${picked.size} ausgewählt` }),
        button('Alle', () => { picked = new Set(items.map((i) => i.id)); draw(); }), button('Ändern', () => {
          const chosen = [...picked].map((id) => Store.get('items', id)).filter(Boolean);
          if (!chosen.length) return toast('Tippe zuerst Bücher an.');
          bulkSheet(chosen, shelf, () => { picked = null; draw(); });
        }, { kind: 'primary' }), iconButton('close', 'Auswahl beenden', () => { picked = null; draw(); }));
    }

    const box = input({ type: 'search', value: state.text, placeholder: audio ? 'Titel, Autor, Sprecher …' : 'Titel, Autor, ISBN, Genre …', 'aria-label': 'Suche', enterKeyHint: 'search' });
    box.oninput = () => { state.text = box.value; state.limit = 120; draw(); };
    const filterButton = iconButton('filter', 'Filter', () => filterSheet(state, audio, draw));
    const layoutButton = iconButton(Store.meta('layout', 'grid') === 'grid' ? 'list' : 'grid', 'Raster oder Liste', async () => {
      const next = Store.meta('layout', 'grid') === 'grid' ? 'list' : 'grid';
      await Store.setMeta('layout', next);
      layoutButton.replaceChildren(icon(next === 'grid' ? 'list' : 'grid'));
      draw();
    });
    const sort = select(Library.SORTS, Store.meta('sort', 'added'));
    sort.setAttribute('aria-label', 'Sortierung');
    sort.onchange = async () => { await Store.setMeta('sort', sort.value); draw(); };
    const tabs = !shelf && el('nav', { className: 'tabs', 'aria-label': 'Bereiche' }, Object.entries(audio ? AUDIO_TABS() : TABS()).map(([value, text]) => el('button', {
      type: 'button', textContent: text, 'aria-current': value === state.tab ? 'true' : null,
      onclick: () => { state.tab = value; state.limit = 120; for (const b of tabs.children) b.removeAttribute('aria-current'); [...tabs.children].find((b) => b.textContent === text).setAttribute('aria-current', 'true'); draw(); },
    })));
    const node = el('div', {}, el('div', { className: 'search-bar' }, el('span', { className: 'search-box' }, icon('search'), box), filterButton, layoutButton), tabs, active,
      el('div', { className: 'result-head' }, info, sort, button('Auswählen', () => { picked = new Set(); draw(); }, { kind: 'quiet' })), results, pickBar);
    draw();
    return {
      title: shelf ? Store.get('shelves', shelf).name : audio ? 'Hörbücher' : 'Bibliothek', node, back: shelf ? 'shelves' : '',
      ready: () => { if (searching) box.focus(); tabs && tabs.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); },
    };
  }

  return { view };
})();
