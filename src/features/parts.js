// Bausteine, die mehrere Seiten benutzen: Karten, Zeilen, Auswahl von Regal und Standort.
// Global: Parts. Benutzt: Store, Library, Cover, Format, dom.js
'use strict';
const Parts = (() => {
  const ownerTag = (item) => el('span', { className: `owner ${item.owner}`, textContent: Library.owners()[item.owner] || '' });
  const mediaIcons = { book: 'books', ebook: 'ebook', audio: 'headphones' };
  const mediaIcon = (item) => el('span', { className: 'media', title: Format.MEDIA[item.media] }, icon(mediaIcons[item.media]));
  const statusText = (item) => Format.STATUS[item.media][Library.mine(item).status] || '';

  function progressText(item) {
    const own = Library.mine(item), percent = Library.percent(item, own);
    if (percent == null) return '';
    if (item.media === 'audio') return `${percent} % · noch ${Format.duration((item.runtime || 0) * (1 - percent / 100))}`;
    if (item.media === 'ebook') return `${percent} %`;
    return own.page && item.pages ? `Seite ${Format.number(own.page)} von ${Format.number(item.pages)} · ${percent} %` : `${percent} %`;
  }

  const lentTag = (item) => { const loan = Library.loanOf(item); return loan && el('span', { className: 'badge warn', textContent: Library.isLate(loan) ? 'Überfällig' : 'Ausgeliehen' }); };

  // Ein Medium im Raster
  function card(item, { onpick, picked } = {}) {
    const own = Library.mine(item), percent = Library.percent(item, own);
    const body = [
      Cover.node(item, mediaIcon(item), own.status === 'done' && el('span', { className: 'done', title: statusText(item) }, icon('check'))),
      own.status === 'now' && percent != null && bar(percent),
      el('strong', { textContent: item.title }),
      el('span', { className: 'muted', textContent: item.author || 'Unbekannt' }),
      item.media === 'audio' && el('span', { className: 'muted small', textContent: [item.narrator, item.runtime && Format.duration(item.runtime)].filter(Boolean).join(' · ') }),
      el('span', { className: 'tags' }, ownerTag(item), lentTag(item)),
    ];
    if (onpick) return el('button', { type: 'button', className: 'card', 'aria-pressed': String(picked), onclick: onpick }, body);
    return el('a', { className: 'card', href: `#item/${item.id}` }, body);
  }

  // Ein Medium in der Liste
  function row(item, { onpick, picked } = {}) {
    const body = [Cover.node(item), el('span', { className: 'row-text' },
      el('strong', { textContent: item.title }),
      el('span', { className: 'muted', textContent: [item.author || 'Unbekannt', item.workYear].filter(Boolean).join(' · ') }),
      el('span', { className: 'muted small', textContent: [statusText(item), Library.locationOf(item)].filter(Boolean).join(' · ') }), lentTag(item)), mediaIcon(item), ownerTag(item)];
    if (onpick) return el('button', { type: 'button', className: 'line', 'aria-pressed': String(picked), onclick: onpick }, body);
    return el('a', { className: 'line', href: `#item/${item.id}` }, body);
  }

  const shelves = () => Store.all('shelves').sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const locations = () => Store.all('locations').sort((a, b) => Library.locationName(a).localeCompare(Library.locationName(b), 'de', { numeric: true }));

  async function newShelf() {
    const name = await askText('Neues Regal', 'Name des Regals');
    if (!name) return null;
    const same = shelves().find((s) => Format.plain(s.name) === Format.plain(name));
    if (same) { toast('Dieses Regal gibt es schon.'); return same.id; }
    const id = Store.newId();
    await Store.save({ shelves: [{ id, name, createdAt: Date.now() }] });
    return id;
  }

  // Regale an- und abwählen, mit "Neues Regal"
  function shelfPicker(chosen = [], onchange) {
    const node = el('div', { className: 'picker' });
    node.value = chosen.filter((id) => Store.get('shelves', id));
    const change = (value) => { node.value = value; onchange?.(value); };
    const draw = () => node.replaceChildren(chips(shelves().map((s) => [s.id, s.name]), node.value, change),
      button('Neues Regal', async () => { const id = await newShelf(); if (id) { change([...new Set([...node.value, id])]); draw(); } }, { icon: 'plus', kind: 'quiet' }));
    draw();
    return node;
  }

  // Fenster für einen Standort; ergibt die Kennung oder null
  function editLocation(location = {}) {
    return new Promise((resolve) => {
      let id = null;
      const box = (key, hint) => input({ value: location[key] || '', placeholder: hint, maxLength: 60 });
      const room = box('room', 'Wohnzimmer'), bookcase = box('bookcase', 'Regal 1'), compartment = box('compartment', 'Fach 3');
      const form = el('form', {}, field('Raum', room), field('Bücherregal', bookcase), field('Fach', compartment),
        el('div', { className: 'row end' }, el('button', { className: 'button primary', textContent: 'Speichern' })));
      form.onsubmit = async (e) => {
        e.preventDefault();
        const next = { id: location.id || Store.newId(), room: room.value.trim(), bookcase: bookcase.value.trim(), compartment: compartment.value.trim() };
        if (!Library.locationName(next)) return toast('Trage mindestens einen Raum ein.');
        const same = locations().find((l) => l.id !== next.id && Library.locationName(l) === Library.locationName(next));
        if (same) toast('Diesen Standort gibt es schon.');
        else await Store.save({ locations: [next] });
        id = same ? same.id : next.id;
        close();
      };
      const close = sheet(location.id ? 'Standort bearbeiten' : 'Neuer Standort', form, { onclose: () => resolve(id) });
    });
  }

  function locationPicker(value = '', onchange) {
    const node = el('div', { className: 'picker' });
    node.value = Store.get('locations', value) ? value : '';
    const draw = () => {
      const box = select(Object.fromEntries(locations().map((l) => [l.id, Library.locationName(l)])), node.value, 'Kein Standort');
      box.setAttribute('aria-label', 'Standort');
      box.onchange = () => { node.value = box.value; onchange?.(box.value); };
      node.replaceChildren(box, button('Neuer Standort', async () => { const id = await editLocation(); if (id) { node.value = id; onchange?.(id); draw(); } }, { icon: 'plus', kind: 'quiet' }));
    };
    draw();
    return node;
  }

  // Knopf für die Kopfzeile: zeigt, wer die App gerade benutzt, und wechselt
  const personButton = (onchange) => el('button', { type: 'button', className: `person ${Library.person()}`, title: 'Person wechseln', 'aria-label': `${Library.nameOf()} benutzt die App. Person wechseln`, textContent: Library.nameOf().charAt(0).toUpperCase(), onclick: () => choosePerson(onchange) });

  function choosePerson(onchange) {
    const close = sheet('Wer benutzt die App?', el('div', { className: 'stack' },
      Object.entries(Library.people()).map(([who, name]) => button(name, async () => { await Library.usePerson(who); close(); onchange(); }, { icon: who === Library.chosen() ? 'check' : '', kind: who === Library.chosen() ? 'primary' : '' })),
      el('p', { className: 'muted', textContent: 'Status, Bewertung, Notizen und Zitate speichert die App für jede Person getrennt. Bücher, Regale und Ausleihen sind für beide gleich.' })));
  }

  const section = (title, ...children) => el('section', { className: 'section' }, title && el('h2', { textContent: title }), children);

  return { ownerTag, lentTag, mediaIcon, mediaIcons, statusText, progressText, card, row, shelves, locations, newShelf, shelfPicker, editLocation, locationPicker, personButton, choosePerson, section };
})();
