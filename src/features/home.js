// Startseite. Global: Home. Benutzt: Library, Parts, Cover, Format, dom.js, App
'use strict';
const Home = (() => {
  function suggest() {
    let media = '', owner = '', genre = '', shelf = '', last;
    const box = el('div', { className: 'suggestion' });
    const draw = () => {
      const item = Library.suggestion({ media, owner, genre, shelf }, last);
      last = item?.id;
      box.replaceChildren(item
        ? el('a', { className: 'pick', href: `#item/${item.id}`, onclick: () => close() }, Cover.node(item), el('span', {}, el('strong', { textContent: item.title }),
          el('span', { className: 'muted', textContent: item.author || '' }), Parts.ownerTag(item)))
        : el('p', { className: 'muted', textContent: genre || shelf ? 'Zu dieser Auswahl gibt es nichts Ungelesenes oder Ungehörtes.' : 'Hier ist gerade nichts Ungelesenes oder Ungehörtes.' }));
    };
    const genres = Library.values((i) => Library.split(i.genre)), shelves = Object.fromEntries(Parts.shelves().map((s) => [s.id, s.name]));
    // Ohne Einträge bleibt das Feld sichtbar, aber gesperrt: So ist klar, dass es die Auswahl gibt.
    const pick = (options, all, none, onchange) => {
      const any = Object.keys(options).length > 0, node = select(options, '', any ? all : none);
      node.disabled = !any;
      node.onchange = () => { onchange(node.value); draw(); };
      return node;
    };
    const close = sheet('Was als Nächstes?', [
      choice('Medienart', { '': 'Alles', reading: 'Lesen', audio: 'Hören' }, media, (v) => { media = v; draw(); }),
      choice('Bibliothek', { '': 'Alle', ...Library.owners() }, owner, (v) => { owner = v; draw(); }),
      el('div', { className: 'pick-filter' }, field('Genre', pick(genres, 'Alle Genres', 'Noch keine', (v) => { genre = v; })), field('Regal', pick(shelves, 'Alle Regale', 'Noch keine', (v) => { shelf = v; }))),
      box, button('Noch ein Vorschlag', draw, { icon: 'dice', kind: 'primary wide' })]);
    draw();
  }

  function view() {
    const n = Library.counts(), name = Library.names().me;
    const now = Library.list({ status: 'now' }, 'edited').slice(0, 4);
    const saved = Store.meta('lastBackup', 0), remind = n.all >= 5 && Date.now() - saved > 30 * 86400000;
    const tile = (value, text, href) => value > 0 && el('a', { className: 'tile', href }, el('b', { textContent: Format.number(value) }), el('span', { textContent: text }));
    const quick = (name_, text, run) => el('button', { type: 'button', className: 'quick', onclick: run }, icon(name_), el('span', { textContent: text }));
    const node = el('div', {},
      el('div', { className: 'hero' }, el('p', { textContent: name ? `Hallo ${name},` : 'Schön, dass du da bist.' }),
        el('h1', { textContent: name ? 'willkommen in eurer kleinen Bibliothek.' : 'Willkommen in eurer kleinen Bibliothek.' })),
      el('div', { className: 'quicks' },
        quick('scan', 'Buch scannen', () => App.go('scan')), quick('plus', 'Buch hinzufügen', () => App.go('add/book')),
        quick('headphones', 'Hörbuch hinzufügen', () => App.go('add/audio')), quick('search', 'Durchsuchen', () => App.go('library/search'))),
      n.late > 0 && el('a', { className: 'notice warn', href: '#loans', textContent: `${Format.count(n.late, 'ausgeliehenes Buch ist', 'ausgeliehene Bücher sind')} überfällig.` }),
      remind && el('a', { className: 'notice', href: '#settings' }, el('strong', { textContent: saved ? `Letzte Sicherung: ${Format.date(saved)}` : 'Noch keine Sicherung' }), el('span', { textContent: 'Die Bibliothek liegt nur auf diesem Gerät. Speichere eine Kopie als Datei.' })),
      now.length > 0 && Parts.section('Gerade dabei', el('div', { className: 'now-list' }, now.map((item) => el('a', { className: 'now', href: `#item/${item.id}` },
        Cover.node(item), el('span', {}, el('strong', { textContent: item.title }), el('span', { className: 'muted', textContent: item.author || '' }),
          bar(Library.percent(item) || 0), el('span', { className: 'muted small', textContent: Parts.progressText(item) || 'Noch kein Fortschritt eingetragen' }))))),
        n.now > now.length && button(`Alle ${Format.number(n.now)} ansehen`, () => App.go('library/now'), { icon: 'next', kind: 'quiet' })),
      n.all === 0
        ? empty('Eure Regale sind noch leer. Scanne das erste Buch oder lade eine Sicherung.', button('Sicherung laden', () => App.go('settings')))
        : [
          el('button', { type: 'button', className: 'ask-next', onclick: suggest }, icon('dice'), el('span', {}, el('strong', { textContent: 'Was soll ich als Nächstes lesen oder hören?' }), el('span', { className: 'muted', textContent: 'Lass dir etwas aus der Bibliothek vorschlagen.' })), icon('next')),
          Parts.section('Zuletzt hinzugefügt', el('div', { className: 'shelf-row' }, Library.list({}, 'added').slice(0, 12).map((i) => Parts.card(i)))),
          Parts.section('Eure Bibliothek', el('div', { className: 'tiles' },
            tile(n.all, 'Medien insgesamt', '#library'), tile(n.books, 'Gedruckte Bücher', '#library/book'), tile(n.ebooks, 'E-Books', '#library/ebook'), tile(n.audio, 'Hörbücher', '#audio'),
            tile(n.me, Library.collection('me', 'Medien'), '#library/me'), tile(n.mother, Library.collection('mother', 'Medien'), '#library/mother'), tile(n.shared, Library.collection('shared', 'Medien'), '#library/shared'),
            tile(n.read, 'Gelesene Bücher', '#library/read'), tile(n.unread, 'Ungelesene Bücher', '#library/unread'), tile(n.open, 'Ohne Status', '#library/open'), tile(n.heard, 'Fertig gehört', '#audio/done'), tile(n.lent, 'Ausgeliehen', '#loans'))),
        ]);
    return { title: '', node };
  }

  return { view };
})();
