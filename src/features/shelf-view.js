// Bibliothek und Hörbücher: Raster, Liste, Suche, Filter, Mehrfachauswahl.
// Global: ShelfView. Benutzt: ExcelExport, Store, Library, Parts, Format, dom.js, App
'use strict';
const ShelfView = (() => {
  // Bleibt beim Wechsel zu einem Buch und zurück erhalten.
  const states = {};
  const fresh = () => ({ filter: {}, text: '', tab: '', limit: 60 });

  const AUDIO_TABS = () => ({ '': 'Alle', ...Library.owners(), new: 'Noch nicht gehört', now: 'Gerade am Hören', done: 'Fertig gehört' });
  const TABS = () => ({ '': 'Alle Medien', book: 'Gedruckte Bücher', ebook: 'E-Books', audio: 'Hörbücher', me: Library.collection('me', 'Medien'), mother: Library.collection('mother', 'Medien'), shared: 'Gemeinsame Sammlung', read: 'Gelesen', unread: 'Ungelesen', now: 'Angefangen', open: 'Ohne Status' });

  function tabFilter(tab, audio) {
    if (['me', 'mother', 'shared'].includes(tab)) return { owner: tab };
    if (Format.MEDIA[tab]) return { media: tab };
    if (tab === 'read') return { media: 'reading', status: 'done' };
    if (tab === 'unread') return { media: 'reading', unread: true };
    if (tab === 'open') return { status: 'none' };
    if (tab === 'now') return { status: 'now' };
    return audio && tab ? { status: tab } : {};
  }

  function filterSheet(state, audio, changed, preview) {
    const f = { ...state.filter };
    const pairs = (list) => Object.fromEntries(list.map((v) => [v, v]));
    const box = (key, label, options, none = 'Alle') => {
      if (!Object.keys(options).length) return null;
      const node = select(options, f[key] || '', none);
      node.onchange = () => { f[key] = node.value; count(); };
      return field(label, node);
    };
    // Hunderte Namen: tippen mit Vorschlägen statt einer endlosen Auswahl
    const typeBox = (key, label, values) => {
      if (!values.length) return null;
      const node = input({ type: 'search', value: f[key] || '', placeholder: 'Alle', list: `filter-${key}` });
      node.oninput = () => { f[key] = node.value.trim(); count(); };
      return [field(label, node), el('datalist', { id: `filter-${key}` }, values.map((value) => el('option', { value })))];
    };
    const chosen = () => Object.fromEntries(Object.entries(f).filter(([, v]) => v));
    const apply = button('Anwenden', () => { state.filter = chosen(); close(); changed(); }, { kind: 'primary' });
    const count = () => { apply.textContent = `${Format.count(preview(chosen()).length, 'Medium', 'Medien')} zeigen`; };
    const yearBox = (key, label) => { const node = input({ inputMode: 'numeric', maxLength: 4, value: f[key] || '', 'aria-label': label }); node.oninput = () => { f[key] = node.value.trim(); count(); }; return node; };
    const years = (label, from, to) => el('div', { className: 'field' }, el('span', { textContent: label }), el('div', { className: 'row unit' }, 'von', yearBox(from, `${label} von`), 'bis', yearBox(to, `${label} bis`)));
    const status = { none: 'Ohne Status', ...(audio ? Format.STATUS.audio : Object.fromEntries(Object.entries(Format.STATUS.book).map(([k, v]) => [k, v === Format.STATUS.audio[k] ? v : `${v} / ${Format.STATUS.audio[k]}`]))) };
    const pick = (key) => pairs(Library.values((i) => [i[key]]));
    const close = sheet('Filter', [
      el('div', { className: 'form-grid' },
        box('owner', 'Besitzer', Library.owners()), !audio && box('media', 'Medienart', Format.MEDIA),
        box('status', audio ? 'Hörstatus' : 'Lese- oder Hörstatus', status),
        box('genre', 'Genre', pairs(Library.values((i) => Library.split(i.genre)))),
        typeBox('author', 'Autor', Library.values(Library.authors)), typeBox('narrator', 'Sprecher', Library.values(Library.narrators)),
        typeBox('publisher', 'Verlag', Library.values((i) => [i.publisher])), box('language', 'Sprache', pick('language')),
        years('Erstmals erschienen', 'workFrom', 'workTo'), years('Diese Ausgabe erschienen', 'yearFrom', 'yearTo'),
        box('rating', 'Bewertung', { 1: 'ab 1 Stern', 2: 'ab 2 Sternen', 3: 'ab 3 Sternen', 4: 'ab 4 Sternen', 5: '5 Sterne' }),
        !audio && box('lent', 'Ausleihe', LENT), !audio && box('condition', 'Buchzustand', pick('condition')), box('provider', 'Anbieter', pick('provider')),
        box('shelf', 'Regal', Object.fromEntries(Parts.shelves().map((s) => [s.id, s.name]))),
        !audio && box('location', 'Standort', Object.fromEntries(Parts.locations().map((l) => [l.id, Library.locationName(l)])))),
      el('div', { className: 'row end save-bar' }, button('Zurücksetzen', () => { state.filter = {}; close(); changed(); }), apply)]);
    count();
  }

  const LENT = { in: 'Verfügbar', out: 'Ausgeliehen', late: 'Überfällig' };
  function filterLabel(key, value) {
    const names = {
      owner: () => Library.owners()[value], media: () => Format.MEDIA[value], lent: () => LENT[value], status: () => (value === 'none' ? 'Ohne Status' : Format.STATUS.book[value]), shelf: () => Store.get('shelves', value)?.name,
      location: () => Library.locationName(Store.get('locations', value)), rating: () => `ab ${value} ★`, workFrom: () => `Erstmals ab ${value}`, workTo: () => `Erstmals bis ${value}`,
      yearFrom: () => `Ausgabe ab ${value}`, yearTo: () => `Ausgabe bis ${value}`,
    };
    return (names[key] ? names[key]() : value) || '?';
  }

  // Aktionen für mehrere ausgewählte Medien
  function bulkSheet(items, shelf, done) {
    const ids = items.map((i) => i.id), books = items.filter((i) => i.media === 'book').map((i) => i.id);
    let saving = false;
    const run = async (changes, message, which = ids) => {
      if (saving) return;
      saving = true;
      let result;
      try { result = await Library.changeAll(which, changes); } catch (error) { saving = false; return toast(`Nicht gespeichert: ${error.message}`); }
      close(); done();
      if (!result.count) return toast('Das war schon überall so eingetragen.');
      toast(`${message} (${Format.count(result.count, 'Medium', 'Medien')})`, { text: 'Rückgängig', run: async () => {
        try { await result.undo(); } catch (error) { return toast(`Nicht gespeichert: ${error.message}`); }
        toast('Rückgängig gemacht.'); App.refresh();
      } });
    };
    const target = select(Object.fromEntries(Parts.shelves().filter((s) => s.id !== shelf).map((s) => [s.id, s.name])), '', 'Regal wählen');
    const withTarget = async (change, message) => { if (!target.value) return toast('Wähle zuerst ein Regal.'); await run(change, message); };
    // Auswählen allein ändert nichts, erst der Knopf darunter.
    const choose = (label, options, none, count, apply) => {
      const node = select(options, '', none), go = button(`Für ${Format.count(count, 'Medium', 'Medien')} ändern`, () => apply(node.value), { icon: 'check', kind: 'primary' });
      go.hidden = true;
      node.onchange = () => { go.hidden = !node.value; };
      return [field(label, node), go];
    };
    const removeAll = async () => {
      const count = Format.count(ids.length, 'Medium', 'Medien'), lent = items.filter((i) => Library.loanOf(i)).length;
      const text = [`${count} ${ids.length === 1 ? 'wird' : 'werden'} aus der Bibliothek gelöscht, nicht nur aus einem Regal, mit Status, Bewertung und Notizen von ${Object.values(Library.people()).join(' und ')}.`,
        lent && `${Format.number(lent)} davon ${lent === 1 ? 'ist' : 'sind'} gerade verliehen.`].filter(Boolean).join(' ');
      if (saving || !await ask(`${count} löschen?`, text, `${count} löschen`, 'danger') || saving) return;
      saving = true;
      let undo;
      try { undo = await Library.remove(items); } catch (error) { saving = false; return toast(`Nicht gelöscht: ${error.message}`); }
      close(); done();
      toast(`${count} gelöscht.`, { text: 'Rückgängig', run: async () => {
        try { await undo(); } catch (error) { return toast(`Nicht gespeichert: ${error.message}`); }
        toast('Rückgängig gemacht.'); App.refresh();
      } });
    };
    const others = (i) => (i.shelves || []).filter((s) => s !== target.value && s !== shelf);
    const close = sheet(Format.count(items.length, 'Medium ausgewählt', 'Medien ausgewählt'), el('div', { className: 'stack' },
      field('Regal', target),
      button('Zum Regal hinzufügen', () => withTarget((i) => ({ shelves: [...new Set([...(i.shelves || []), target.value])] }), 'Zum Regal hinzugefügt.'), { icon: 'plus', kind: 'primary' }),
      button('Neues Regal anlegen', async () => { const id = await Parts.newShelf(); if (id) await run((i) => ({ shelves: [...new Set([...(i.shelves || []), id])] }), 'Zum neuen Regal hinzugefügt.'); }, { icon: 'shelf' }),
      shelf && button('In dieses Regal verschieben', () => withTarget((i) => ({ shelves: [...others(i), target.value] }), 'Verschoben.'), { icon: 'next' }),
      shelf && button('Aus diesem Regal entfernen', () => run((i) => ({ shelves: (i.shelves || []).filter((s) => s !== shelf) }), 'Aus dem Regal entfernt.'), { icon: 'close' }),
      choose('Besitzer ändern', Library.owners(), 'Besitzer wählen', ids.length, (owner) => run(() => ({ owner }), 'Besitzer geändert.')),
      Parts.locations().length > 0 && books.length > 0 && choose('Standort ändern (gedruckte Bücher)', Object.fromEntries(Parts.locations().map((l) => [l.id, Library.locationName(l)])), 'Standort wählen', books.length,
        (location) => run(() => ({ location }), 'Standort geändert.', books)),
      button('Als Excel-Datei speichern', () => { close(); ExcelExport.save(ids); }, { icon: 'download' }),
      button(`${Format.count(ids.length, 'Medium', 'Medien')} löschen`, removeAll, { icon: 'trash', kind: 'danger' })));
  }

  // Wege von anderen Seiten: library/author/Name und library/place/Kennung
  const LINKS = { author: (name) => [{ author: name }, name], place: (id) => [{ location: id }, Library.locationName(Store.get('locations', id)) || 'Standort'] };
  const STEP = 60;

  function view(arg, { audio = false, shelf = '' } = {}) {
    const [kind, ...rest] = String(arg || '').split('/');
    const [linked, name] = LINKS[kind]?.(rest.join('/')) || [];
    const key = shelf || (audio ? 'audio' : linked ? arg : 'library');
    const state = states[key] ||= fresh();
    const searching = arg === 'search';
    if (App.fresh) Object.assign(state, fresh(), { filter: { ...linked }, tab: arg && !searching && !shelf && !linked ? arg : '' });

    let picked = null; // null: keine Auswahl; sonst die gewählten Kennungen
    let items = [], shown = 0, lastHead = '';
    const results = el('div'), info = el('p', { className: 'muted result-info' }), active = el('div', { className: 'chips' }), pickBar = el('div', { className: 'pick-bar', hidden: true });
    const letters = el('nav', { className: 'letters', 'aria-label': 'Springen zu' });
    const more = button('Mehr anzeigen', () => addMore(shown + STEP), { kind: 'wide more' });
    const sortKey = () => Store.meta('sort', 'added');
    const isGrid = () => Store.meta('layout', 'grid') === 'grid';

    // Reiter und Filter schränken beide ein.
    const current = (filter = state.filter) => {
      const tab = { ...(shelf ? { shelf } : tabFilter(state.tab, audio)), ...(audio ? { media: 'audio' } : {}), text: state.text };
      return Library.list(filter, sortKey()).filter((i) => Library.passes(i, tab));
    };

    // Hängt nur die nächsten Einträge an, damit lange Listen flüssig bleiben.
    function addMore(upTo) {
      const make = isGrid() ? Parts.card : Parts.row, nodes = [];
      for (const item of items.slice(shown, upTo)) {
        const head = Library.heading(item, sortKey());
        if (head && head !== lastHead) nodes.push(el('h2', { className: 'head', textContent: head }));
        lastHead = head;
        nodes.push(make(item, picked ? { picked: picked.has(item.id), onpick: (e) => {
          if (!picked.delete(item.id)) picked.add(item.id);
          e.currentTarget.setAttribute('aria-pressed', String(picked.has(item.id)));
          drawPickBar();
        } } : {}));
      }
      results.append(...nodes);
      shown = Math.min(items.length, Math.max(shown, upTo));
      state.limit = Math.max(STEP, shown);
      more.hidden = shown >= items.length;
      // Neu beobachten, sonst meldet sich der Knopf nicht, wenn er im Bild geblieben ist.
      watcher.unobserve(more);
      if (!more.hidden) watcher.observe(more);
    }
    const watcher = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) addMore(shown + STEP); }, { rootMargin: '1200px' });

    function jump(head) {
      const at = items.findIndex((i) => Library.heading(i, sortKey()) === head);
      if (at >= shown) addMore(at + STEP);
      [...results.querySelectorAll('.head')].find((h) => h.textContent === head)?.scrollIntoView();
    }

    function drawPickBar() {
      pickBar.hidden = !picked;
      if (picked) pickBar.replaceChildren(el('span', { textContent: `${Format.number(picked.size)} ausgewählt` }),
        button('Alle', () => { picked = new Set(items.map((i) => i.id)); draw(); }), button('Ändern', () => {
          const chosen = [...picked].map((id) => Store.get('items', id)).filter(Boolean);
          if (!chosen.length) return toast('Tippe zuerst Bücher an.');
          bulkSheet(chosen, shelf, () => { picked = null; draw(); });
        }, { kind: 'primary' }), iconButton('close', 'Auswahl beenden', () => { picked = null; draw(); }));
    }

    function draw() {
      items = current();
      const total = audio ? items.reduce((sum, i) => sum + (Number(i.runtime) || 0), 0) : 0;
      info.textContent = Format.count(items.length, audio ? 'Hörbuch' : 'Medium', audio ? 'Hörbücher' : 'Medien') + (total ? ` · ${Format.duration(total)}` : '');
      results.className = items.length ? (isGrid() ? 'grid' : 'lines') : '';
      results.replaceChildren();
      shown = 0; lastHead = '';
      addMore(Math.max(STEP, state.limit));
      const heads = items.length > 30 ? [...new Set(items.map((i) => Library.heading(i, sortKey())))].filter(Boolean) : [];
      letters.hidden = heads.length < 2;
      letters.replaceChildren(...heads.map((head) => el('button', { type: 'button', textContent: head, onclick: () => jump(head) })));
      if (!items.length) {
        const filtered = state.text || Object.keys(state.filter).length || state.tab;
        results.replaceChildren(filtered ? empty('Dazu wurde nichts gefunden.', button('Alles anzeigen', () => { Object.assign(state, fresh()); if (shelf) App.refresh(); else App.go(audio ? 'audio' : 'library'); }))
          : empty(shelf ? 'Dieses Regal ist noch leer. Öffne ein Buch oder wähle in der Bibliothek mehrere aus, um sie hier einzusortieren.' : audio ? 'Hier stehen bald eure Hörbücher.' : 'Eure Bibliothek ist noch leer.',
            shelf ? button('Zur Bibliothek', () => App.go('library')) : button(audio ? 'Hörbuch hinzufügen' : 'Buch hinzufügen', () => App.go(audio ? 'add/audio' : 'add/book'), { icon: 'plus', kind: 'primary' })));
      }
      active.replaceChildren(...Object.entries(state.filter).map(([k, v]) => el('button', { type: 'button', className: 'chip on', 'aria-label': `Filter ${filterLabel(k, v)} entfernen`, onclick: () => { delete state.filter[k]; restart(); } }, filterLabel(k, v), icon('close'))));
      filterButton.classList.toggle('on', Object.keys(state.filter).length > 0);
      drawPickBar();
    }
    // Neue Suche, neuer Filter: wieder von vorn
    const restart = () => { state.limit = STEP; draw(); };

    const box = input({ type: 'search', value: state.text, placeholder: audio ? 'Titel, Autor, Sprecher …' : 'Titel, Autor, ISBN, Genre …', 'aria-label': 'Suche', enterKeyHint: 'search' });
    box.oninput = () => { state.text = box.value; restart(); };
    const filterButton = iconButton('filter', 'Filter', () => filterSheet(state, audio, restart, current));
    const layoutButton = iconButton(Store.meta('layout', 'grid') === 'grid' ? 'list' : 'grid', 'Raster oder Liste', async () => {
      const next = Store.meta('layout', 'grid') === 'grid' ? 'list' : 'grid';
      await Store.setMeta('layout', next);
      layoutButton.replaceChildren(icon(next === 'grid' ? 'list' : 'grid'));
      draw();
    });
    const sort = select(Library.SORTS, Store.meta('sort', 'added'));
    sort.setAttribute('aria-label', 'Sortierung');
    sort.onchange = async () => { await Store.setMeta('sort', sort.value); restart(); };
    const tabs = !shelf && !linked && el('nav', { className: 'tabs', 'aria-label': 'Bereiche' }, Object.entries(audio ? AUDIO_TABS() : TABS()).map(([value, text]) => el('button', {
      type: 'button', textContent: text, 'aria-current': value === state.tab ? 'true' : null,
      onclick: () => { state.tab = value; for (const b of tabs.children) b.removeAttribute('aria-current'); [...tabs.children].find((b) => b.textContent === text).setAttribute('aria-current', 'true'); restart(); },
    })));
    const node = el('div', {}, el('div', { className: 'search-bar' }, el('span', { className: 'search-box' }, icon('search'), box), filterButton, layoutButton), tabs, active,
      el('div', { className: 'result-head' }, info, sort, button('Auswählen', () => { picked = new Set(); draw(); }, { kind: 'quiet' })), letters, results, more, pickBar);
    draw();
    return {
      title: shelf ? Store.get('shelves', shelf).name : linked ? name : audio ? 'Hörbücher' : 'Bibliothek', node, back: shelf ? 'shelves' : linked ? 'library' : '', leave: () => watcher.disconnect(),
      ready: () => { if (searching) box.focus(); const on = tabs && tabs.querySelector('[aria-current]'); if (on) tabs.scrollLeft = on.offsetLeft - (tabs.clientWidth - on.offsetWidth) / 2; if (!more.hidden) watcher.observe(more); },
    };
  }

  return { view };
})();
