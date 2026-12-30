// Eigene Regale verwalten. Global: Shelves. Benutzt: Store, Library, Parts, ShelfView, Cover, Format, dom.js, App
'use strict';
const Shelves = (() => {
  const IDEAS = ['Romane', 'Krimis', 'Fantasy', 'Klassiker', 'Sachbücher', 'Biografien', 'Kochbücher', 'Kinderbücher', 'Lieblingsbücher'];

  function manage(shelf) {
    const close = sheet(shelf.name, el('div', { className: 'stack' },
      button('Umbenennen', async () => {
        close();
        const name = await askText('Regal umbenennen', 'Name des Regals', shelf.name);
        if (!name) return;
        await Store.save({ shelves: [{ ...shelf, name }] });
        App.refresh();
      }, { icon: 'edit' }),
      button('Regal löschen', async () => {
        close();
        if (!await ask('Regal löschen?', `Das Regal „${shelf.name}“ wird gelöscht. Die Bücher darin bleiben in der Bibliothek.`, 'Regal löschen', 'danger')) return;
        await Store.remove('shelves', [shelf.id]);
        toast('Regal gelöscht.', { text: 'Rückgängig', run: async () => { await Store.save({ shelves: [shelf] }); App.refresh(); } });
        App.go('shelves');
      }, { icon: 'trash', kind: 'danger' })));
  }

  function view(id) {
    if (id) {
      const shelf = Store.get('shelves', id);
      if (!shelf) return { title: 'Regal', back: 'shelves', node: empty('Dieses Regal gibt es nicht mehr.') };
      const result = ShelfView.view('', { shelf: id });
      return { ...result, action: iconButton('edit', 'Regal bearbeiten', () => manage(shelf)) };
    }
    const list = Parts.shelves();
    const add = async () => { if (await Parts.newShelf()) App.refresh(); };
    const missing = IDEAS.filter((name) => !list.some((s) => s.name === name));
    const places = Parts.locations().map((l) => [l, Library.list({ location: l.id }).length]);
    const node = el('div', {},
      list.length ? el('div', { className: 'shelf-list' }, list.map((shelf) => {
        const items = Library.list({ shelf: shelf.id }, 'added');
        return el('a', { className: 'shelf', href: `#shelves/${shelf.id}` },
          el('span', { className: 'spines' }, items.slice(0, 5).map((i) => Cover.node(i))),
          el('strong', { textContent: shelf.name }), el('span', { className: 'muted', textContent: Format.count(items.length, 'Medium', 'Medien') }));
      })) : empty('Sortiere Bücher und Hörbücher in eigene Regale. Ein Buch darf in mehreren stehen.'),
      el('div', { className: 'row center' }, button('Neues Regal', add, { icon: 'plus', kind: 'primary' })),
      places.length > 0 && Parts.section('Standorte', places.map(([l, count]) => el('a', { className: 'setting-line place', href: `#library/place/${l.id}` }, icon('pin'),
        el('span', { textContent: Library.locationName(l) }), el('span', { className: 'muted small', textContent: Format.count(count, 'Buch', 'Bücher') }), icon('next')))),
      missing.length > 0 && Parts.section('Vorschläge', el('div', { className: 'chips' }, missing.map((name) => el('button', { type: 'button', className: 'chip', onclick: async () => {
        await Store.save({ shelves: [{ id: Store.newId(), name, createdAt: Date.now() }] });
        App.refresh();
      } }, icon('plus'), name)))));
    return { title: 'Regale', node };
  }

  return { view };
})();
