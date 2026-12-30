// Nachscannen: Buch für Buch scannen und vorhandenen Einträgen ISBN, Cover und fehlende Angaben geben.
// Global: MatchScan. Benutzt: Store, Library, Books, Matching, Scan, Add, Parts, Cover, Isbn, Format, dom.js, App
'use strict';
const MatchScan = (() => {
  // Die Liste liegt in der Datenbank (nur dieses Gerät), damit sie einen Neustart übersteht. Neueste zuerst.
  // Eintrag: { id, isbn, state, drafts, options: [Kennungen], message, itemId, before, after }
  // state: search | done | choose | new | none | known | added | error
  const KEY = 'matchList';
  const list = () => Store.meta(KEY, []);
  let writing = Promise.resolve();
  const change = (edit) => { writing = writing.catch(() => {}).then(() => Store.setMeta(KEY, edit(list()))); return writing; };
  const update = (id, changes) => change((all) => all.map((e) => (e.id === id ? { ...e, ...changes } : e)));
  const entryOf = (id) => list().find((e) => e.id === id);
  const OPEN = ['choose', 'new', 'none', 'error'];
  const missing = () => Store.all('items').filter((i) => i.media === 'book' && !Matching.hasIsbn(i)).length;

  let redraw = () => {};
  // Eins nach dem anderen, damit derselbe Eintrag nie zweimal vergeben wird.
  let queue = Promise.resolve(), lookups = Promise.resolve();
  const searching = new Set();
  function inOrder(run) { const result = queue.then(run); queue = result.catch((error) => toast(`Nicht gespeichert: ${error.message}`)); return queue; }

  function resolve(id) {
    if (searching.has(id)) return;
    searching.add(id);
    // Die Suche im Netz wartet außerhalb der Reihe, damit Antippen in der Liste sofort wirkt.
    const lookup = lookups.then(() => { const entry = entryOf(id); return entry && Books.byIsbn(entry.isbn, Add.options()); });
    lookups = lookup.catch(() => {});
    return lookup.then((r) => ({ drafts: r?.drafts || [] }), (error) => ({ error })).then(({ drafts, error }) => inOrder(async () => {
      try {
        const entry = entryOf(id);
        if (!entry) return; // inzwischen aus der Liste genommen
        if (error) return await update(id, { state: 'error', message: error.message });
        const found = Matching.find(entry.isbn, drafts, Store.all('items'));
        if (found.clear) return await assign({ ...entry, drafts }, found.clear.id);
        const options = found.options.map((i) => i.id);
        const state = options.length ? 'choose' : found.known ? 'known' : drafts.length ? 'new' : 'none';
        await update(id, { state, drafts, options, itemId: found.known?.[0].id, message: found.reason || { known: 'Steht schon mit dieser ISBN in der Bibliothek.', new: 'Nicht in der Bibliothek gefunden.', none: 'Zu dieser ISBN gibt es keine Angaben.' }[state] || '' });
      } finally { searching.delete(id); redraw(); }
    }));
  }

  // Trägt ISBN, Cover und Fehlendes beim gewählten Medium ein und merkt sich den alten Stand.
  async function assign(entry, itemId) {
    const target = Store.get('items', itemId);
    if (!target) return toast('Dieses Medium gibt es nicht mehr.');
    const drafts = entry.drafts || [];
    const fitting = drafts.length > 1 ? drafts.filter((d) => Matching.rank(d, target) === 2) : drafts;
    const draft = fitting.length === 1 ? fitting[0] : null;
    let image = '';
    if (draft && !target.cover && !target.noCover) for (const url of draft.isbn13 === entry.isbn ? draft.covers || [] : []) if (await Books.loads(url)) { image = url; break; }
    // Während das Cover lud, kann sich der Eintrag geändert haben.
    const now = Store.get('items', itemId);
    if (!now || Matching.hasIsbn(now)) return toast('Dieser Eintrag hat inzwischen eine ISBN. Wähle einen anderen.');
    const after = Matching.additions(entry.isbn, draft, now, image);
    const before = Object.fromEntries(Object.keys(after).map((key) => [key, now[key] ?? '']));
    await Store.save({ items: [{ ...now, ...after }] });
    await update(entry.id, { state: 'done', itemId, before, after, drafts, message: '' });
    if (after.cover) Cover.keep(after.cover);
    App.fillYears();
    App.fillCovers().then(() => redraw());
  }

  async function undo(entry) {
    const now = Store.get('items', entry.itemId);
    if (now) {
      const next = { ...now };
      // Was seitdem von Hand geändert wurde, bleibt.
      for (const [key, value] of Object.entries(entry.after)) if (now[key] === value) next[key] = entry.before[key];
      // Ein danach über diese ISBN nachgetragenes Cover gehört auch dazu.
      if (next.isbn13 !== entry.isbn && next.cover?.includes(`/isbn/${entry.isbn}`)) next.cover = '';
      await Store.save({ items: [next] });
      if (now.cover && now.cover !== next.cover) await Store.dropCover(now.cover);
    }
    await update(entry.id, { state: 'choose', options: now ? [now.id] : [], itemId: '', before: null, after: null, message: 'Rückgängig gemacht. Wähle den richtigen Eintrag.' });
  }

  const act = (run) => () => inOrder(async () => { await run(); redraw(); });
  const drop = (entry) => act(() => change((all) => all.filter((e) => e.id !== entry.id)));

  // Von Hand suchen, wenn der passende Eintrag nicht vorgeschlagen wird
  function pickSheet(entry) {
    const results = el('div', { className: 'lines' }), box = input({ type: 'search', placeholder: 'Titel oder Autor', 'aria-label': 'Suche' });
    const draw = () => {
      const items = Library.list({ text: box.value, media: 'book' }, 'az').filter((i) => !Matching.hasIsbn(i));
      results.replaceChildren(...items.slice(0, 30).map((i) => option(entry, i, () => close())), ...(items.length ? [] : [el('p', { className: 'muted', textContent: 'Kein Buch ohne ISBN gefunden.' })]));
    };
    box.oninput = draw;
    const close = sheet('Welches Buch ist es?', [el('p', { className: 'muted', textContent: 'Zur Auswahl stehen alle gedruckten Bücher ohne ISBN.' }), box, results]);
    draw();
  }

  const option = (entry, item, before) => el('button', { type: 'button', className: 'line', onclick: () => { before?.(); act(() => assign(entryOf(entry.id) || entry, item.id))(); } },
    Cover.node(item), el('span', { className: 'row-text' }, el('strong', { textContent: item.title }), el('span', { className: 'muted', textContent: item.author || 'Unbekannt' }),
      el('span', { className: 'muted small', textContent: [item.binding, item.year, Library.locationOf(item)].filter(Boolean).join(' · ') })), Parts.ownerTag(item));

  function line(entry) {
    const draft = entry.drafts?.[0], item = entry.itemId && Store.get('items', entry.itemId);
    const shown = ['done', 'known'].includes(entry.state) && item ? item : draft || { title: `ISBN ${entry.isbn}` };
    const image = shown.cover || (draft?.isbn13 === entry.isbn && draft.covers?.[0]) || '';
    const text = { search: 'Suche …', done: item ? 'Zugeordnet' : 'Zugeordnet, inzwischen gelöscht', added: 'Liegt bei den neuen Büchern.' }[entry.state] || entry.message;
    const extra = entry.state === 'done' && item && Object.keys(entry.after).filter((key) => key !== 'isbn13' && key !== 'isbn10').length;
    const options = entry.state === 'choose' ? entry.options.map((id) => Store.get('items', id)).filter((i) => i && !Matching.hasIsbn(i)) : [];
    const add = async () => { await Scan.addToTray(entry.isbn, entry.drafts || []); await update(entry.id, { state: 'added' }); };
    return el('div', { className: `match ${entry.state}` },
      el('div', { className: 'match-head' }, Cover.node({ ...shown, cover: image }), el('div', { className: 'row-text' }, el('strong', { textContent: shown.title }),
        el('span', { className: 'muted', textContent: shown.author || (draft || item ? '' : entry.isbn) }),
        el('span', { className: `badge ${entry.state === 'done' ? 'good' : OPEN.includes(entry.state) ? 'warn' : ''}` }, entry.state === 'done' && icon('check'), text + (extra ? ` · ISBN und ${Format.count(extra, 'Angabe', 'Angaben')} ergänzt` : entry.state === 'done' && item ? ' · ISBN ergänzt' : ''))),
      ['done', 'known', 'added', 'error'].includes(entry.state) && iconButton('close', 'Aus der Liste nehmen', drop(entry))),
      options.length > 0 && el('div', { className: 'lines' }, options.map((i) => option(entry, i))),
      el('div', { className: 'row' },
        entry.state === 'done' && item && [button('Öffnen', () => App.go(`item/${item.id}`), { icon: 'open', kind: 'quiet' }), button('Rückgängig', act(() => undo(entryOf(entry.id) || entry)), { icon: 'refresh', kind: 'quiet' })],
        entry.state === 'error' && button('Erneut suchen', () => update(entry.id, { state: 'search' }).then(() => { resolve(entry.id); redraw(); }), { icon: 'refresh', kind: 'primary' }),
        ['choose', 'new', 'none'].includes(entry.state) && [button(options.length ? 'Anderes Buch' : 'Buch wählen', () => pickSheet(entry), { kind: options.length ? 'quiet' : '' }),
          button('Hinzufügen', act(add), { kind: options.length ? 'quiet' : '', label: 'Als neues Buch hinzufügen' }), button('Überspringen', drop(entry), { kind: 'quiet' })]));
  }

  function view() {
    const latest = el('div', { 'aria-live': 'polite' }), rest = el('div'), left = el('p', { className: 'muted small' });
    const scan = Scan.view('book', { below: latest, each: (isbn) => {
      const entry = { id: Store.newId(), isbn, state: 'search', drafts: [], options: [] };
      change((all) => [entry, ...all]).then(() => { redraw(); resolve(entry.id); }).catch((error) => toast(`Nicht gespeichert: ${error.message}`));
      return `${isbn} erfasst. Nächstes Buch bitte.`;
    } });
    const node = el('div', { className: 'match-page' }, el('p', { className: 'muted', textContent: 'Scanne ein Buch nach dem anderen. Passt es eindeutig zu einem Eintrag ohne ISBN, ergänzt die App ISBN, Cover und fehlende Angaben. Was schon eingetragen ist, bleibt.' }), left, scan.node, rest);
    const draw = () => {
      if (!node.isConnected && node.dataset.drawn) return;
      node.dataset.drawn = 'ja';
      const [first, ...others] = list();
      const open = others.filter((e) => OPEN.includes(e.state)), settled = others.filter((e) => !OPEN.includes(e.state));
      const fresh = Scan.trayCount();
      const done = list().filter((e) => e.state === 'done').length;
      left.textContent = `${Format.count(missing(), 'gedrucktes Buch hat', 'gedruckte Bücher haben')} noch keine ISBN.${done ? ` In dieser Liste zugeordnet: ${Format.number(done)}.` : ''}`;
      latest.replaceChildren(...(first ? [line(first)] : []));
      rest.replaceChildren(...[
        fresh > 0 && button(`${Format.count(fresh, 'neues Buch', 'neue Bücher')} prüfen und speichern`, () => App.go('tray'), { icon: 'plus', kind: 'primary wide' }),
        open.length > 0 && Parts.section(`Noch zu entscheiden (${Format.number(open.length)})`, open.map(line)),
        settled.length > 0 && Parts.section('Zuletzt gescannt', settled.slice(0, 50).map(line), settled.length > 50 && el('p', { className: 'muted small', textContent: `und ${Format.number(settled.length - 50)} weitere` })),
        list().some((e) => ['done', 'known', 'added'].includes(e.state)) && el('div', { className: 'row center' }, button('Erledigte aus der Liste nehmen', act(() => change((all) => all.filter((e) => !['done', 'known', 'added'].includes(e.state)))), { icon: 'check', kind: 'quiet' }))].filter(Boolean));
    };
    redraw = draw;
    draw();
    return { ...scan, title: 'Nachscannen', back: 'scan', node, ready: () => {
      scan.ready();
      // Nach einem Neustart unterbrochene Suchen wieder aufnehmen
      for (const e of [...list()].reverse()) if (e.state === 'search') resolve(e.id);
    } };
  }

  return { view, missing };
})();
